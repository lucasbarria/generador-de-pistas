"""M5-I2: compara el KN5 único con los KN5 de «Exportar por sectores» (el principal <slug>.kn5 + <slug>_sNN.kn5).

Uso: python3 tools/m5_comparar_sectores.py <carpeta> <slug> [salida.json]
- Suma de mallas: cada nodo malla (nombre, material por NOMBRE, sombras/visible/transparente, vértices, índices, LOD, esfera) del
  KN5 único tiene que estar exactamente una vez en el conjunto de sectores, y nada más.
- Uniones: posiciones (float32 exactas y a ≤ 1 mm) de las mallas físicas compartidas entre KN5 de sectores vecinos.
- Totales por KN5: mallas, vértices, triángulos, materiales, texturas y bytes de texturas.
Lee en streaming (saltea texturas con seek). Solo lectura.
"""
import glob, hashlib, json, os, re, struct, sys


def leer(ruta, con_pos=False):
    f = open(ruta, 'rb')
    def i32(): return struct.unpack('<i', f.read(4))[0]
    def s(): return f.read(i32()).decode('utf8', 'replace')
    assert f.read(6) == b'sc6969'
    if i32() > 5: i32()
    ntex = i32(); texb = 0; texn = []
    for _ in range(ntex): i32(); texn.append(s()); n = i32(); texb += n; f.seek(n, 1)
    mats = []
    for _ in range(i32()):
        nm = s(); s(); f.read(2); i32()
        for _ in range(i32()): s(); f.seek(40, 1)
        for _ in range(i32()): s(); i32(); s()
        mats.append(nm)
    mallas = {}; pos = {}
    def nodo():
        t = i32(); nm = s(); nch = i32(); f.read(1)
        if t == 1: f.seek(64, 1)
        else:
            fl = f.read(3); nv = i32(); vb = f.read(nv * 44); ni = i32(); ib = f.read(ni * 2); mid = i32(); tail = f.read(29)
            h = hashlib.sha256(b'|'.join([nm.encode(), mats[mid].encode(), fl, vb, ib, tail])).hexdigest()
            mallas[nm] = {'h': h, 'v': nv, 't': ni // 3, 'fis': bool(re.match(r'^\d', nm))}
            if con_pos and re.match(r'^\d', nm):
                pos[nm] = [struct.unpack_from('<3f', vb, k * 44) for k in range(nv)]
        for _ in range(nch): nodo()
    nodo()
    return {'mallas': mallas, 'materiales': len(mats), 'texturas': ntex, 'tex_mb': round(texb / 1048576, 2), 'tex_nombres': texn,
            'mb': round(os.path.getsize(ruta) / 1048576, 2), 'pos': pos}


def comparar(carpeta, slug):
    U = leer(os.path.join(carpeta, slug + '_unico.kn5'))
    secs = sorted(glob.glob(os.path.join(carpeta, slug + '_s[0-9][0-9].kn5')))
    partes = [os.path.join(carpeta, slug + '.kn5')] + secs
    L = {p: leer(p, con_pos=True) for p in partes}
    visto = {}; extra = []; dif = []
    for p, r in L.items():
        for nm, m in r['mallas'].items():
            if nm in visto: extra.append((nm, 'repetida en ' + os.path.basename(p)))
            visto[nm] = os.path.basename(p)
            if nm not in U['mallas']: extra.append((nm, 'no está en el único'))
            elif U['mallas'][nm]['h'] != m['h']: dif.append(nm)
    faltan = [nm for nm in U['mallas'] if nm not in visto]
    # uniones entre sectores vecinos: posiciones de mallas físicas que están en los dos KN5
    uniones = []
    for a, b in zip(secs, secs[1:]):
        PA = {v for vs in L[a]['pos'].values() for v in vs}; PB = {v for vs in L[b]['pos'].values() for v in vs}
        exactas = PA & PB
        # a ≤ 1 mm (grilla de 1 mm, vecinos incluidos)
        g = {}
        for v in PB: g.setdefault(tuple(round(c * 1000) for c in v), []).append(v)
        cerca = 0
        for v in PA:
            k = tuple(round(c * 1000) for c in v); ok = False
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    for dz in (-1, 0, 1):
                        for w in g.get((k[0] + dx, k[1] + dy, k[2] + dz), ()):
                            if max(abs(w[i] - v[i]) for i in range(3)) <= 0.001: ok = True
            cerca += ok
        uniones.append({'a': os.path.basename(a), 'b': os.path.basename(b), 'posiciones_fisicas_compartidas_exactas': len(exactas), 'a_1mm': cerca})
    tot = lambda r: {'mb': r['mb'], 'mallas': len(r['mallas']), 'vertices': sum(m['v'] for m in r['mallas'].values()), 'triangulos': sum(m['t'] for m in r['mallas'].values()),
                     'materiales': r['materiales'], 'texturas': r['texturas'], 'tex_mb': r['tex_mb']}
    tex_rep = {}
    for p in secs:
        for n in L[p]['tex_nombres']: tex_rep[n] = tex_rep.get(n, 0) + 1
    return {'unico': tot(U), 'partes': {os.path.basename(p): tot(r) for p, r in L.items()},
            'suma_partes': {k: round(sum(tot(r)[k] for r in L.values()), 2) for k in ('mb', 'mallas', 'vertices', 'triangulos', 'texturas', 'tex_mb')},
            'mallas_iguales': not (faltan or extra or dif), 'faltan': faltan[:20], 'extra': extra[:20], 'distintas': dif[:20], 'uniones': uniones,
            'texturas_repetidas_entre_sectores': sum(1 for v in tex_rep.values() if v > 1)}


if __name__ == '__main__':
    r = comparar(sys.argv[1], sys.argv[2])
    if len(sys.argv) > 3: json.dump(r, open(sys.argv[3], 'w'), indent=1, ensure_ascii=False)
    print(json.dumps(r, ensure_ascii=False, indent=1)[:6000])
