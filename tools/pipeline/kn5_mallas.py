"""Mallas de un KN5 instalado: nombre, material, triángulos y clave de surfaces.ini (solo lectura).

Lee el archivo en streaming (saltea las texturas con seek), así sirve para KN5 de más de 1 GB.
Uso: python -m tools.pipeline.kn5_mallas <pista.kn5> <surfaces.ini> <salida.json>
AC asigna la superficie buscando cada KEY de surfaces.ini dentro del nombre de la malla (solo mallas cuyo
nombre empieza con un número). Se informan las mallas sin clave y las que coinciden con más de una.
"""
import collections, json, re, struct, sys


def leer(kn5, ini_path):
    keys = [k.strip() for k in re.findall(r'^KEY=(.*)$', open(ini_path, encoding='utf-8', errors='replace').read(), re.M)]
    f = open(kn5, 'rb')
    def i32(): return struct.unpack('<i', f.read(4))[0]
    def u8(): return f.read(1)[0]
    def s(): return f.read(i32()).decode('utf8', 'replace')
    assert f.read(6) == b'sc6969'
    if i32() > 5: i32()
    for _ in range(i32()): i32(); s(); f.seek(i32(), 1)
    mats = []
    for _ in range(i32()):
        nm = s(); sh = s(); u8(); u8(); i32()
        for _ in range(i32()): s(); f.seek(40, 1)
        samp = []
        for _ in range(i32()): sn = s(); i32(); samp.append((sn, s()))
        mats.append({'nombre': nm, 'shader': sh, 'texturas': samp})
    mallas = []
    def nodo():
        t = i32(); nm = s(); nch = i32(); u8()
        if t == 1: f.seek(64, 1)
        else:
            u8(); u8(); u8(); nv = i32(); f.seek(nv * 44, 1); ni = i32(); f.seek(ni * 2, 1); mid = i32(); f.seek(29, 1)
            fis = bool(re.match(r'^\d', nm)); hit = [k for k in keys if k in nm] if fis else []
            mallas.append({'malla': nm, 'material': mats[mid]['nombre'], 'triangulos': ni // 3, 'fisica': fis, 'claves': hit})
        for _ in range(nch): nodo()
    nodo()
    por_clave = collections.defaultdict(lambda: {'mallas': 0, 'triangulos': 0, 'materiales': collections.Counter()})
    for m in mallas:
        if not m['fisica']: continue
        k = '|'.join(m['claves']) or '(sin clave)'; p = por_clave[k]; p['mallas'] += 1; p['triangulos'] += m['triangulos']; p['materiales'][m['material']] += 1
    return {'kn5': kn5, 'claves_ini': keys, 'n_mallas': len(mallas), 'n_fisicas': sum(m['fisica'] for m in mallas),
            'sin_clave': [m['malla'] for m in mallas if m['fisica'] and not m['claves']],
            'ambiguas': [(m['malla'], m['claves']) for m in mallas if len(m['claves']) > 1],
            'por_clave': {k: {**v, 'materiales': dict(v['materiales'])} for k, v in sorted(por_clave.items())},
            'materiales': mats, 'mallas': mallas}


if __name__ == '__main__':
    r = leer(sys.argv[1], sys.argv[2])
    json.dump(r, open(sys.argv[3], 'w', encoding='utf8'), ensure_ascii=False, indent=0)
    print(json.dumps({k: r[k] for k in ('n_mallas', 'n_fisicas', 'sin_clave', 'ambiguas')}, ensure_ascii=False)[:2000])
