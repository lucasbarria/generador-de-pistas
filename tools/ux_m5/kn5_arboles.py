# UX M5: compara el KN5 de antes y de después de editar árboles (tools/ux_m5/arboles_pagina.js --exportar). Triángulo por triángulo (posición, UV, normal,
# material y si choca), sin importar en qué malla quedó: lo que falta tiene que estar en el lugar original de un árbol tocado; lo nuevo, en el lugar nuevo de
# uno movido; TODO lo demás (camino, terreno, piedras y los otros árboles, con sus troncos) tiene que ser idéntico bit a bit.
# Uso: python3 tools/ux_m5/kn5_arboles.py antes/ despues/ [--iguales] [--radio 14] [--json salida.json]   (editados.json, en la carpeta de despues)
#   --iguales: las dos carpetas tienen que ser idénticas (después de guardar, abrir y generar)
import sys, os, re, json, glob, argparse
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'ux_m2'))
from kn5_lado import leer


def triangulos(d):  # { (material, choca, familia): matriz de triángulos (3 × 8 float32: x y z nx ny nz u v) }
    out = {}
    for f in sorted(glob.glob(os.path.join(d, '*.kn5'))):
        for nm, mat, vb, ix in leer(open(f, 'rb').read())[1]:
            v = np.asarray(vb, dtype='<f4')[:, :8]; t = np.asarray(ix, dtype=np.int64).reshape(-1, 3)
            fis = bool(re.match(r'^\d+[A-Z]', nm)); out.setdefault((mat, fis), []).append(v[t].reshape(len(t), 24))
    return {k: np.concatenate(v) for k, v in out.items()}


def multi(a):
    b = np.ascontiguousarray(a).view(np.dtype((np.void, a.shape[1] * 4))).ravel(); u, i, n = np.unique(b, return_index=True, return_counts=True); return u, i, n


def resta(A, B):  # filas de A que no están en B (con repetición)
    if A is None or not len(A): return np.zeros((0, 24), '<f4')
    if B is None or not len(B): return A
    ua, ia, na = multi(A); ub, ib, nb = multi(B); p = np.searchsorted(ub, ua); p[p == len(ub)] = 0; hay = np.where(ub[p] == ua, nb[p], 0); q = np.maximum(0, na - hay); return np.repeat(A[ia], q, axis=0)


def lejos(T, P, r):  # triángulos con algún vértice a más de r m (en planta) de todos los puntos P
    if not len(T): return 0
    X = T.reshape(len(T), 3, 8); c = np.stack([X[:, :, 0].mean(1), -X[:, :, 2].mean(1)], 1); d = np.full(len(T), np.inf)
    for x, y in P: d = np.minimum(d, np.hypot(c[:, 0] - x, c[:, 1] - y))
    return int((d > r).sum())


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('antes'); ap.add_argument('despues'); ap.add_argument('--iguales', action='store_true'); ap.add_argument('--radio', type=float, default=14); ap.add_argument('--json'); a = ap.parse_args()
    A, B = triangulos(a.antes), triangulos(a.despues); r = {'triangulos_antes': int(sum(map(len, A.values()))), 'triangulos_despues': int(sum(map(len, B.values()))), 'por_material': {}}; ok = True; faltan = nuevos = 0
    E = None if a.iguales else json.load(open(os.path.join(a.despues, 'editados.json') if os.path.exists(os.path.join(a.despues, 'editados.json')) else os.path.join(os.path.dirname(os.path.abspath(a.despues)), 'editados.json'), encoding='utf8'))
    de = [] if a.iguales else [m['de'] for m in E['movidos']] + E['quitados']; hacia = [] if a.iguales else [m['a'] for m in E['movidos']]
    for k in sorted(set(A) | set(B)):
        m, n = resta(A.get(k), B.get(k)), resta(B.get(k), A.get(k)); faltan += len(m); nuevos += len(n)
        if not len(m) and not len(n): continue
        q = {'faltan': len(m), 'nuevos': len(n), 'faltan_lejos_de_lo_editado': lejos(m, de, a.radio), 'nuevos_lejos_de_lo_editado': lejos(n, hacia, a.radio)}; r['por_material'][k[0] + (' (choca)' if k[1] else '')] = q
        ok &= not q['faltan_lejos_de_lo_editado'] and not q['nuevos_lejos_de_lo_editado']
    r['faltan'], r['nuevos'] = faltan, nuevos; r['identicos'] = r['triangulos_antes'] - faltan; troncos = {k: v for k, v in r['por_material'].items() if 'choca' in k}
    if a.iguales: ok = not faltan and not nuevos
    else: r['troncos_con_choque'] = {'quitados_o_movidos': len(de), 'cambios': troncos}; ok &= faltan > 0 and nuevos > 0 and all(k.startswith('bark') for k in troncos)
    r['ok'] = bool(ok); t = json.dumps(r, indent=1, ensure_ascii=False); print(t)
    if a.json: open(a.json, 'w', encoding='utf8').write(t)
    sys.exit(0 if ok else 1)


if __name__ == '__main__': main()
