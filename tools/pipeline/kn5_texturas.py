# Analiza un ZIP/KN5 exportado: texturas (dimensiones, formato DDS, mipmaps, bytes, hash), materiales que las usan
# (por slot), mallas/vértices por material y uso compartido. Uso: python3 tools/pipeline/kn5_texturas.py <zip|kn5> [salida.json]
import sys, json, struct, zipfile, hashlib, io, collections

def leer(path):
    if path.endswith('.zip'):
        z = zipfile.ZipFile(path); n = [i for i in z.namelist() if i.endswith('.kn5')][0]
        info = z.getinfo(n); zipinfo = {'zip_bytes': __import__('os').path.getsize(path), 'kn5_comprimido': info.compress_size, 'kn5_descomprimido': info.file_size,
            'zip_descomprimido_total': sum(i.file_size for i in z.infolist()), 'archivos': len(z.infolist())}
        return z.read(n), zipinfo
    return open(path, 'rb').read(), {}

class R:
    def __init__(s, b): s.b, s.p = b, 0
    def i32(s): v = struct.unpack_from('<i', s.b, s.p)[0]; s.p += 4; return v
    def u8(s): v = s.b[s.p]; s.p += 1; return v
    def f32(s): v = struct.unpack_from('<f', s.b, s.p)[0]; s.p += 4; return v
    def str(s): n = s.i32(); v = s.b[s.p:s.p + n].decode('utf8', 'replace'); s.p += n; return v
    def raw(s, n): v = s.b[s.p:s.p + n]; s.p += n; return v

def dds(b):
    if b[:4] != b'DDS ': return {'formato': 'no-DDS'}
    h, w = struct.unpack_from('<I', b, 12)[0], struct.unpack_from('<I', b, 16)[0]; mips = max(1, struct.unpack_from('<I', b, 28)[0])
    fcc = b[84:88].decode('latin1'); bpp = struct.unpack_from('<I', b, 88)[0]
    fmt = fcc if fcc in ('DXT1', 'DXT3', 'DXT5') else ('BGRA32' if bpp == 32 else 'otro')
    return {'w': w, 'h': h, 'formato': fmt, 'mipmaps': mips}

def analizar(path):
    b, zi = leer(path); r = R(b); assert r.raw(6) == b'sc6969'; ver = r.i32()
    if ver > 5: r.i32()
    tex = []
    for _ in range(r.i32()):
        r.i32(); nm = r.str(); n = r.i32(); data = r.raw(n); d = dds(data); d.update(nombre=nm, bytes=n, md5=hashlib.md5(data).hexdigest()[:12]); tex.append(d)
    mats = []
    for _ in range(r.i32()):
        nm = r.str(); sh = r.str(); r.u8(); r.u8(); r.i32(); props = {}
        for _ in range(r.i32()): pn = r.str(); props[pn] = r.f32(); r.raw(36)
        samp = []
        for _ in range(r.i32()): sn = r.str(); r.i32(); samp.append((sn, r.str()))
        mats.append({'nombre': nm, 'shader': sh, 'samplers': samp})
    nodos_md5 = hashlib.md5(b[r.p:]).hexdigest()  # geometría + jerarquía (todo lo que sigue a los materiales)
    uso = collections.defaultdict(lambda: {'mallas': 0, 'vertices': 0, 'triangulos': 0})
    def nodo():
        t = r.i32(); nm = r.str(); nch = r.i32(); r.u8()
        if t == 1: r.raw(64)
        elif t == 2:
            r.u8(); r.u8(); r.u8(); nv = r.i32(); r.raw(nv * 44); ni = r.i32(); r.raw(ni * 2); mid = r.i32(); r.i32(); r.f32(); r.f32(); r.raw(16); r.u8()
            u = uso[mats[mid]['nombre']]; u['mallas'] += 1; u['vertices'] += nv; u['triangulos'] += ni // 3
        else: raise ValueError('nodo tipo %d' % t)
        for _ in range(nch): nodo()
    try: nodo(); nodos_ok = True
    except Exception as e: nodos_ok = 'no se pudo leer: %s' % e
    por_tex = collections.defaultdict(list)
    for m in mats:
        for sn, tn in m['samplers']: por_tex[tn].append(m['nombre'] + ':' + sn)
    dup = collections.defaultdict(list)
    for t in tex: dup[t['md5']].append(t['nombre'])
    total_tex = sum(t['bytes'] for t in tex)
    for t in tex:
        t['materiales'] = por_tex.get(t['nombre'], []); t['pct_texturas'] = round(100 * t['bytes'] / total_tex, 2)
        mm = [x.split(':')[0] for x in t['materiales']]; t['mallas'] = sum(uso[m]['mallas'] for m in mm); t['triangulos'] = sum(uso[m]['triangulos'] for m in mm)
        t['identica_a'] = [n for n in dup[t['md5']] if n != t['nombre']]
    nombres = {t['nombre']: t for t in tex}
    refs = {tn for m in mats for _, tn in m['samplers']}
    integridad = {'refs_faltantes': sorted(r for r in refs if r not in nombres), 'refs_a_placeholder_4x4': sorted(r for r in refs if r in nombres and nombres[r].get('w') == 4 and nombres[r].get('h') == 4),
                  'placeholders_sin_uso': sorted(n for n, t in nombres.items() if t.get('w') == 4 and t.get('h') == 4 and n not in refs),
                  'sin_mipmaps_completos': sorted(n for n, t in nombres.items() if t.get('mipmaps', 0) < 2 and t.get('w', 0) > 4)}
    tex.sort(key=lambda t: -t['bytes'])
    acum, top90 = 0, []
    for t in tex:
        if acum < 0.9 * total_tex: top90.append(t['nombre'])
        acum += t['bytes']
    return {'archivo': path, 'kn5_version': ver, 'kn5_bytes': len(b), 'texturas_bytes': total_tex, 'resto_bytes': len(b) - total_tex, 'n_texturas': len(tex), 'n_materiales': len(mats),
            'nodos_leidos': nodos_ok, 'nodos_md5': nodos_md5, 'integridad': integridad, 'zip': zi, 'top90': top90, 'duplicadas': {k: v for k, v in dup.items() if len(v) > 1}, 'texturas': tex}

if __name__ == '__main__':
    a = analizar(sys.argv[1]); out = sys.argv[2] if len(sys.argv) > 2 else None
    if out: json.dump(a, open(out, 'w'), ensure_ascii=False, indent=1)
    print(json.dumps({k: v for k, v in a.items() if k not in ('texturas',)}, ensure_ascii=False)[:3000])
    for t in a['texturas'][:30]: print(f"{t['bytes']/1e6:7.2f} MB {t['pct_texturas']:5.1f}% {t.get('w')}x{t.get('h')} {t['formato']} {t.get('mipmaps')}mips {t['nombre']} mats={len(t['materiales'])} mallas={t['mallas']} dup={len(t['identica_a'])}")
