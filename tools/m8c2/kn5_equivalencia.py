#!/usr/bin/env python3
"""M8-C2 (20/12/2026): equivalencia de dos exportaciones (ZIP) de la misma pista, arquitectura 1 vs 2, sin descomprimir a disco.

Ya no son iguales byte a byte (nombres y cortes por bloque); se compara lo que importa:
- funcional: lista de archivos, surfaces.ini y demás archivos de texto (IA, cámaras, ui, ext_config) byte a byte; por clave de superficie
  de AC (KEY de surfaces.ini dentro del nombre de una malla que empieza con número, como AC) cantidad de mallas, triángulos y ÁREA;
- geométrico: altura de la superficie física en una grilla de 0,5 m (centro de cada triángulo físico, máx. por celda) en las celdas
  que tienen las dos: diferencias de altura y celdas que solo tiene una;
- visual: área por material y por textura difusa, y las mismas cuentas de las mallas visuales (SIDEVIS/DECAL/STONES…).
Uso: python3 -I tools/m8c2/kn5_equivalencia.py A.zip B.zip [--json salida.json]
"""
import io, json, re, struct, sys, zipfile, collections
import numpy as np


def leer(b):
    p = 6
    def i32():
        nonlocal p; v = struct.unpack_from('<i', b, p)[0]; p += 4; return v
    def s():
        nonlocal p; n = i32(); v = b[p:p + n].decode('utf8', 'replace'); p += n; return v
    if i32() > 5: i32()
    for _ in range(i32()): i32(); s(); n = i32(); p += n
    mats = []
    for _ in range(i32()):
        nm = s(); s(); p += 2; i32()
        for _ in range(i32()): s(); p += 40
        slots = {}
        for _ in range(i32()): sn = s(); i32(); slots[sn] = s()
        mats.append((nm, slots.get('txDiffuse', '')))
    mallas = []
    def nodo():
        nonlocal p
        t = i32(); nm = s(); nch = i32(); p += 1
        if t == 1: p += 64
        elif t == 2:
            p += 3; nv = i32(); vb = np.frombuffer(b, dtype='<f4', count=nv * 11, offset=p).reshape(nv, 11); p += nv * 44
            ni = i32(); idx = np.frombuffer(b, dtype='<u2', count=ni, offset=p).reshape(-1, 3).astype(np.int64); p += ni * 2
            mid = i32(); i32(); p += 8 + 16 + 1
            mallas.append((nm, mid, vb[:, :3].astype(np.float64), idx))
        for _ in range(nch): nodo()
    nodo()
    return mats, mallas


def stats(zf, kn5, keys):
    mats, mallas = leer(zf.read(kn5))
    por_clave, por_mat, vis = collections.defaultdict(lambda: [0, 0, 0.0]), collections.defaultdict(float), collections.defaultdict(lambda: [0, 0, 0.0])
    grilla = {}
    for nm, mid, P, F in mallas:
        if not len(F): continue
        A, B, C = P[F[:, 0]], P[F[:, 1]], P[F[:, 2]]
        ar = 0.5 * np.linalg.norm(np.cross(B - A, C - A), axis=1); area = float(ar.sum())
        mat, tex = mats[mid] if mid < len(mats) else ('?', '')
        por_mat[mat + '|' + tex] += area
        k = None
        if re.match(r'^\d', nm):
            for q in keys:
                if q in nm: k = q if k is None or len(q) > len(k) else k
        if k:
            e = por_clave[k]; e[0] += 1; e[1] += len(F); e[2] += area
            cen = (A + B + C) / 3; gx = np.floor(cen[:, 0] / 0.5).astype(np.int64); gz = np.floor(cen[:, 2] / 0.5).astype(np.int64)
            for x, z, y in zip(gx.tolist(), gz.tolist(), cen[:, 1].tolist()):
                c = (x, z); v = grilla.get(c)
                if v is None or y > v: grilla[c] = y
        else:
            fam = re.sub(r'[\d_]+', '#', nm.split('__')[0]); fam = re.sub(r'#+', '#', fam); e = vis[fam]; e[0] += 1; e[1] += len(F); e[2] += area
    return por_clave, por_mat, vis, grilla, len(mallas)


def main(a, b, out=None):
    ZA, ZB = zipfile.ZipFile(a), zipfile.ZipFile(b)
    na, nb = {i.filename: i for i in ZA.infolist()}, {i.filename: i for i in ZB.infolist()}
    R = {'solo_A': sorted(set(na) - set(nb)), 'solo_B': sorted(set(nb) - set(na)), 'texto_distinto': [], 'binario_distinto': []}
    for f in sorted(set(na) & set(nb)):
        if f.endswith('.kn5'): continue
        if ZA.read(f) != ZB.read(f): (R['texto_distinto'] if re.search(r'\.(ini|json|txt|lua|csv)$', f) else R['binario_distinto']).append(f)
    ini = [f for f in na if f.endswith('/data/surfaces.ini')]
    keys = re.findall(r'^KEY=(.*)$', ZA.read(ini[0]).decode('utf8', 'replace'), re.M) if ini else []
    R['surfaces_ini_igual'] = bool(ini) and ZA.read(ini[0]) == ZB.read(ini[0])
    R['kn5'] = {}
    for f in sorted(x for x in set(na) & set(nb) if x.endswith('.kn5')):
        ca, ma, va, ga, nA = stats(ZA, f, keys); cb, mb, vb, gb, nB = stats(ZB, f, keys)
        comunes = set(ga) & set(gb); dz = np.array([gb[c] - ga[c] for c in comunes]) if comunes else np.zeros(1)
        rel = lambda x, y: abs(x - y) / max(1e-9, max(abs(x), abs(y)))
        R['kn5'][f] = {
            'mallas': [nA, nB],
            'claves': {k: {'A': [ca[k][0], ca[k][1], round(ca[k][2], 3)] if k in ca else None, 'B': [cb[k][0], cb[k][1], round(cb[k][2], 3)] if k in cb else None,
                           'dif_area_rel': round(rel(ca.get(k, [0, 0, 0])[2], cb.get(k, [0, 0, 0])[2]), 6)} for k in sorted(set(ca) | set(cb))},
            'materiales_peor_dif_area_rel': sorted(((round(rel(ma.get(k, 0), mb.get(k, 0)), 6), k, round(ma.get(k, 0), 2), round(mb.get(k, 0), 2)) for k in set(ma) | set(mb)), reverse=True)[:12],
            'area_total_material': [round(sum(ma.values()), 2), round(sum(mb.values()), 2)],
            'visuales': {k: {'A': va.get(k), 'B': vb.get(k)} for k in sorted(set(va) | set(vb))},
            'altura_fisica_0_5m': {'celdas_A': len(ga), 'celdas_B': len(gb), 'comunes': len(comunes), 'dz_abs_max': round(float(np.abs(dz).max()), 5),
                                   'dz_abs_p99': round(float(np.percentile(np.abs(dz), 99)), 5), 'dz_abs_media': round(float(np.abs(dz).mean()), 6), 'celdas_dz_mayor_1cm': int((np.abs(dz) > 0.01).sum())}}
    if out: json.dump(R, open(out, 'w'), indent=1, ensure_ascii=False, default=str)
    return R


if __name__ == '__main__':
    o = sys.argv[sys.argv.index('--json') + 1] if '--json' in sys.argv else None
    r = main(sys.argv[1], sys.argv[2], o)
    print(json.dumps({k: v for k, v in r.items() if k != 'kn5'}, ensure_ascii=False))
    for f, q in r['kn5'].items():
        print(f, 'mallas', q['mallas'], 'área total', q['area_total_material'], 'altura física', q['altura_fisica_0_5m'])
        for k, v in q['claves'].items(): print('  ', k, v)
