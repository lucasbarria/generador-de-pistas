# UX M4: comprueba que el serrucho llegó al KN5 exportado (tools/ux_m4/serrucho_pagina.js --exportar).
# 1) Cada vértice de la calzada adentro de un serrucho (eje.json, «puntos») está en las mallas FÍSICAS del KN5 (nombre «1GRAVEL»…) con esa altura (±1 mm).
# 2) Con --lado R|L (un solo serrucho de ese lado entre las dos carpetas): los triángulos del otro lado son idénticos (tools/ux_m2/kn5_lado.py).
# Uso: python3 tools/ux_m4/kn5_serrucho.py despues/ [--antes antes/ --lado R] [--json salida.json]
import sys, os, re, json, argparse
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'ux_m2'))
from kn5_lado import carpeta, comparar, partes


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('despues'); ap.add_argument('--antes'); ap.add_argument('--lado'); ap.add_argument('--json'); a = ap.parse_args()
    (tb, mb), E, ib = carpeta(a.despues); P = E['puntos']; q = lambda x, y: (int(round(x * 1000)), int(round(y * 1000))); hay = {}
    for nm, mat, vb, ix in mb:
        if not re.match(r'^\d+[A-Z]', nm): continue
        for x, y, z in zip(vb[:, 0].tolist(), (-vb[:, 2]).tolist(), vb[:, 1].tolist()): hay.setdefault(q(x, y), []).append((z, re.sub(r'\d+', '', nm)))
    ok = 0; mx = 0.0; clases = set()
    for x, y, z, z0 in P:
        k = q(x, y); c = [v for i in (-1, 0, 1) for j in (-1, 0, 1) for v in hay.get((k[0] + i, k[1] + j), []) if abs(v[0] - z) < 1e-3]
        if c: ok += 1; mx = max(mx, abs(c[0][0] - z0)); clases.add(c[0][1])
    r = {'serruchos': E['serruchos'], 'vertices': len(P), 'en_malla_fisica': ok, 'ola_max_m': round(mx, 4), 'clases_fisicas': sorted(clases)}; r['ok'] = ok == len(P) > 0
    if a.antes and a.lado:
        (ta, ma), ea, ia = carpeta(a.antes); otro = 'L' if a.lado == 'R' else 'R'
        for n, nor in (('posicion_uv', False), ('con_normales', True)):
            A, B = partes(ma, ea, nor), partes(mb, E, nor); A = A[0] if isinstance(A, tuple) else A; B = B[0] if isinstance(B, tuple) else B; r['otro_lado_' + n] = comparar(A[otro], B[otro]); r['lado_editado_' + n] = comparar(A[a.lado], B[a.lado]); r['ok'] = r['ok'] and not r['otro_lado_' + n]['menos'] and not r['otro_lado_' + n]['mas']
    t = json.dumps(r, indent=1, ensure_ascii=False); print(t)
    if a.json: open(a.json, 'w', encoding='utf8').write(t)
    sys.exit(0 if r['ok'] else 1)


if __name__ == '__main__': main()
