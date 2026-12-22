"""M5-I4: controla un ZIP (o la carpeta instalada) exportado con «Texturas compartidas entre sectores (CSP)».

Uso: python3 tools/m5_tex_compartidas.py <pista.zip | content/tracks/<slug>> [salida.json]
- Lee cada .kn5 de la pista (texturas: nombre y tamaño; materiales: ranura -> textura), extension/ext_config.ini y los .dds de
  extension/.
- Cada ranura de material que apunta a una textura «testigo» del KN5 (DDS de <= 512 B con el nombre de un archivo de extension/)
  tiene que estar cubierta por una sección [SHADER_REPLACEMENT_...] (MATERIALS + RESOURCE_n + RESOURCE_FILE_n) cuyo archivo exista.
- Informa bytes: KN5 (total y texturas), archivos compartidos en extension/, y las ranuras sin cubrir (si hay, sale con 1).
Solo lectura; lee los .kn5 en streaming (saltea los datos de las texturas).
"""
import json, os, re, struct, sys, zipfile


def kn5_texturas_materiales(f):
    def i32(): return struct.unpack('<i', f.read(4))[0]
    def s(): return f.read(i32()).decode('utf8', 'replace')
    assert f.read(6) == b'sc6969', 'no es un KN5'
    if i32() > 5: i32()
    tex = {}
    for _ in range(i32()):
        i32(); nm = s(); n = i32(); tex[nm] = n; f.seek(n, 1)
    mats = {}
    for _ in range(i32()):
        nm = s(); s(); f.read(2); i32()
        for _ in range(i32()): s(); f.seek(40, 1)
        mats[nm] = [(s(), i32(), s())[0::2] for _ in range(i32())]
    return tex, mats


def leer_ini(txt):
    secs, cur = [], None
    for l0 in txt.splitlines():
        l = re.sub(r';.*$', '', l0).strip()
        if not l: continue
        m = re.match(r'^\[(.+)\]$', l)
        if m: cur = {'_': m.group(1)}; secs.append(cur); continue
        kv = re.match(r'^([^=]+?)\s*=\s*(.*)$', l)
        if kv and cur is not None: cur[kv.group(1)] = kv.group(2)
    return secs


class Fuente:
    """Carpeta de la pista o ZIP (busca content/tracks/<slug>/ con un ext_config)."""
    def __init__(self, ruta):
        self.zip = zipfile.ZipFile(ruta) if zipfile.is_zipfile(ruta) else None
        if self.zip:
            nombres = self.zip.namelist()
            ext = [n for n in nombres if n.endswith('extension/ext_config.ini')]
            self.base = ext[0][:-len('extension/ext_config.ini')] if ext else ''
            self.archivos = {n[len(self.base):]: self.zip.getinfo(n).file_size for n in nombres if n.startswith(self.base) and not n.endswith('/')}
        else:
            self.base = ruta
            self.archivos = {}
            for r, _, fs in os.walk(ruta):
                for x in fs:
                    p = os.path.join(r, x); self.archivos[os.path.relpath(p, ruta).replace(os.sep, '/')] = os.path.getsize(p)

    def abrir(self, rel):
        return self.zip.open(self.base + rel) if self.zip else open(os.path.join(self.base, rel), 'rb')


def controlar(ruta):
    F = Fuente(ruta)
    kn5 = sorted(n for n in F.archivos if n.endswith('.kn5') and '/' not in n)
    ext_dds = {n.split('/', 1)[1]: b for n, b in F.archivos.items() if n.startswith('extension/') and n.lower().endswith('.dds') and n.count('/') == 1}
    ini = F.abrir('extension/ext_config.ini').read().decode('utf8', 'replace') if 'extension/ext_config.ini' in F.archivos else ''
    cubre = {}
    for sec in leer_ini(ini):
        if not sec['_'].startswith('SHADER_REPLACEMENT_') or 'MATERIALS' not in sec: continue
        mats = [x.strip() for x in sec['MATERIALS'].split(',')]
        i = 0
        while 'RESOURCE_%d' % i in sec:
            for m in mats: cubre[(m, sec['RESOURCE_%d' % i])] = sec.get('RESOURCE_FILE_%d' % i)
            i += 1
    filas, faltan, testigos_total = [], [], 0
    for n in kn5:
        with F.abrir(n) as f:
            tex, mats = kn5_texturas_materiales(f)
        testigos = 0
        for m, ranuras in mats.items():
            for slot, t in ranuras:
                if tex.get(t, 1 << 30) <= 512 and t in ext_dds:
                    testigos += 1
                    arch = cubre.get((m, slot))
                    if not arch or arch not in ext_dds: faltan.append({'kn5': n, 'material': m, 'ranura': slot, 'textura': t, 'archivo': arch})
        testigos_total += testigos
        filas.append({'kn5': n, 'bytes': F.archivos[n], 'texturas': len(tex), 'bytes_texturas': sum(tex.values()), 'ranuras_testigo': testigos})
    return {
        'pista': ruta, 'kn5': filas, 'kn5_bytes': sum(r['bytes'] for r in filas),
        'compartidas': {'archivos': len(ext_dds), 'bytes': sum(ext_dds.values())},
        'secciones_shader_replacement': sum(1 for s in leer_ini(ini) if s['_'].startswith('SHADER_REPLACEMENT_')),
        'ranuras_testigo': testigos_total, 'ranuras_sin_cubrir': faltan, 'ok': not faltan and testigos_total > 0,
    }


if __name__ == '__main__':
    r = controlar(sys.argv[1])
    txt = json.dumps(r, indent=1, ensure_ascii=False)
    if len(sys.argv) > 2: open(sys.argv[2], 'w', encoding='utf8').write(txt)
    print(json.dumps({k: v for k, v in r.items() if k != 'kn5'}, ensure_ascii=False)[:2000])
    for x in r['kn5']: print('  %-28s %8.1f MB  %4d texturas %8.1f MB  %4d ranuras testigo' % (x['kn5'], x['bytes'] / 1e6, x['texturas'], x['bytes_texturas'] / 1e6, x['ranuras_testigo']))
    sys.exit(0 if r['ok'] else 1)
