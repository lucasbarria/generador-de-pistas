# UX M3: compara el KN5 exportado antes y después de usar el pincel de terreno (tools/ux_m3/pincel_pagina.js --exportar).
# 1) Camino: todo triángulo con sus tres vértices sobre lo que ocupa el camino (medio ancho + costado de ese lado) es idéntico: posición, UV, clase
#    física, material y, hasta el pie del costado, también normales y tangentes. 2) Terreno: cada punto de la grilla que cambió (eje.json) está en
#    las mallas del KN5 con la altura nueva, y con la misma en las que chocan (nombre «1GRASS»…) y en las que se ven.
# Uso: python3 tools/ux_m3/kn5_pincel.py antes/ despues/ [--json salida.json]
import sys, os, re, json, argparse
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'ux_m2'))
from kn5_lado import carpeta, comparar, superficies
import hashlib


def sobre(E, X, Y, resta=0.0):
    C = np.array(E['C']); T = np.array(E['T']); W = np.array(E['W']); xe = np.array(E['xe']); ok = np.empty(len(X), bool)
    for a in range(0, len(X), 4000):
        x = X[a:a + 4000, None]; y = Y[a:a + 4000, None]; D = (x - C[:, 0]) ** 2 + (y - C[:, 1]) ** 2; k = D.argmin(1); s = -(x[:, 0] - C[k, 0]) * T[k, 1] + (y[:, 0] - C[k, 1]) * T[k, 0]
        ok[a:a + 4000] = (np.abs(s) <= W[k] / 2 + np.where(s > 0, xe[k, 0], xe[k, 1]) - resta) & (D[np.arange(len(k)), k] < 3600)
    return ok


def camino(mallas, E, normales):
    H = []; fis = 0
    for nm, mat, vb, ix in mallas:
        if not len(ix): continue
        s = sobre(E, vb[:, 0].astype(float), -vb[:, 2].astype(float), 1.0 if normales else 0.0); t = ix[s[ix].all(1)]
        if not len(t): continue
        cols = list(range(11)) if normales else [0, 1, 2, 6, 7]; M = np.ascontiguousarray((vb[:, cols] + 0.0)[t].reshape(len(t), -1).astype('<f4')); w = M.shape[1] * 4; b = M.tobytes(); pre = (re.sub(r'[\d_]+', '#', nm) + '|' + re.sub(r'\d+', '#', mat) + '|').encode()
        H += [hashlib.blake2b(pre + b[i * w:(i + 1) * w], digest_size=12).digest() for i in range(len(M))]
        if re.match(r'^\d+[A-Z]', nm): fis += len(t)
    return H, fis


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('antes'); ap.add_argument('despues'); ap.add_argument('--json'); a = ap.parse_args()
    (ta, ma), ea, ia = carpeta(a.antes); (tb, mb), eb, ib = carpeta(a.despues); r = {'eje_igual': all(ea[k] == eb[k] for k in ('C', 'T', 'dist', 'W', 'xe')), 'superficies_iguales': superficies(ia) == superficies(ib), 'texturas_mismos_contenidos': sorted(ta.values()) == sorted(tb.values())}
    for n, nor in (('camino_posicion_uv', False), ('camino_con_normales', True)): (ha, fa), (hb, fb) = camino(ma, ea, nor), camino(mb, eb, nor); r[n] = {**comparar(ha, hb), 'fisicos': [fa, fb]}
    # terreno: nodos cambiados → altura en el KN5
    q = lambda x, y: (int(round(x * 100)), int(round(y * 100))); N = {q(x, y): (h, h0) for x, y, h, h0 in eb['terreno']}; vis, fis = {}, {}
    for nm, mat, vb, ix in mb:
        f = bool(re.match(r'^\d+[A-Z]', nm)); ter = f or mat.startswith('tc_') or 'GRASS' in nm
        if not ter: continue
        X = np.round(vb[:, 0].astype(float) * 100).astype(int); Y = np.round(-vb[:, 2].astype(float) * 100).astype(int)
        for x, y, z in zip(X.tolist(), Y.tolist(), vb[:, 1].tolist()):
            if (x, y) in N and abs(z - N[(x, y)][0]) < 1e-3: (fis if f else vis)[(x, y)] = nm
    r['terreno'] = {'nodos_cambiados': len(N), 'cambio_max_m': round(max([abs(h - h0) for h, h0 in N.values()] or [0]), 3), 'en_mallas_fisicas': len(fis), 'en_mallas_solo_visuales': len(vis), 'clases_fisicas': sorted({re.sub(r'\d+', '', v) for v in fis.values()})}
    r['ok'] = r['eje_igual'] and r['superficies_iguales'] and r['texturas_mismos_contenidos'] and all(not r[k]['menos'] and not r[k]['mas'] for k in ('camino_posicion_uv', 'camino_con_normales')) and len(N) > 0 and len(fis) == len(N)
    t = json.dumps(r, indent=1, ensure_ascii=False); print(t)
    if a.json: open(a.json, 'w', encoding='utf8').write(t)
    sys.exit(0 if r['ok'] else 1)


if __name__ == '__main__': main()
