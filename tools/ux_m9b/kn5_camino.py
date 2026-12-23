# UX M9-B: mide el ancho y el peralte de la calzada leyendo el KN5 exportado (la malla física que carga Assetto Corsa), no el control de la app.
# Corta los triángulos físicos (nombre que empieza con número) de las superficies de camino con planos perpendiculares al eje cada `--paso` m.
# Uso: python3 tools/ux_m9b/kn5_camino.py carpeta/   (con *.kn5 y eje.json, los deja tools/ux_m9b/pagina.js)
import sys, os, re, json, glob, argparse
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'ux_m2'))
from kn5_lado import leer
FUERA = r'WALL|STONE|GRASS|DITCH|SAND|TERR|WATER|PUDDLE|VERGE'


def main():
    a = argparse.ArgumentParser(); a.add_argument('dir'); a.add_argument('--paso', type=float, default=10); a = a.parse_args()
    E = json.load(open(os.path.join(a.dir, 'eje.json'))); C, T, D, W, SL = (np.array(E[k], float) for k in ('C', 'T', 'dist', 'W', 'SL')); hs = np.array(E['hs'], float)
    tri, nom = [], {}
    for f in glob.glob(os.path.join(a.dir, '*.kn5')):
        for nm, mat, vb, ix in leer(open(f, 'rb').read())[1]:
            if not re.match(r'^\d+[A-Z]', nm) or re.search(FUERA, nm) or not re.match(r'^(rs_|gravel|asphalt|clay|mud|snow|ice|wet|loose|powder)', mat) or not len(ix): continue
            p = np.stack([vb[:, 0], -vb[:, 2], vb[:, 1]], 1).astype(float); tri.append(p[ix]); k = re.sub(r'\d+', '#', nm) + '|' + re.sub(r'\d+', '#', mat); nom[k] = nom.get(k, 0) + len(ix)
    V = np.concatenate(tri); cen = V.mean(1); out = []
    for i in range(5, len(D) - 5, max(1, round(a.paso / 2))):
        c, t = C[i], T[i]; n = np.array([-t[1], t[0]]); near = np.hypot(cen[:, 0] - c[0], cen[:, 1] - c[1]) < 12
        q = V[near]; u = (q[:, :, 0] - c[0]) * t[0] + (q[:, :, 1] - c[1]) * t[1] + 1e-4; s = (q[:, :, 0] - c[0]) * n[0] + (q[:, :, 1] - c[1]) * n[1]; z = q[:, :, 2]; P = []
        for x, y in ((0, 1), (1, 2), (2, 0)):
            m = (u[:, x] > 0) != (u[:, y] > 0); w = u[m, x] / (u[m, x] - u[m, y]); P.append(np.stack([s[m, x] + (s[m, y] - s[m, x]) * w, z[m, x] + (z[m, y] - z[m, x]) * w], 1))
        P = np.concatenate(P); P = P[np.abs(P[:, 0]) < W[i] / 2 + 0.05]   # la banquina comparte clase con el camino: se mide hasta el borde de la calzada
        if len(P) < 4: out.append((D[i], 0, 0, W[i], 0)); continue
        L, R = P[P[:, 0].argmax()], P[P[:, 0].argmin()]; out.append((D[i], L[0] - R[0], np.degrees(np.arctan((L[1] - R[1]) / (L[0] - R[0]))), W[i], np.degrees(np.arctan(SL[i]))))
    O = np.array(out); r = {'cortes': len(O), 'anchoKn5': [round(float(x), 3) for x in (O[:, 1].min(), np.median(O[:, 1]), O[:, 1].max())], 'difAnchoMax': round(float(np.abs(O[:, 1] - O[:, 3]).max()), 3),
        'gradosKn5': [round(float(x), 2) for x in (O[:, 2].min(), O[:, 2].max())], 'difGradosMax': round(float(np.abs(O[:, 2] - O[:, 4]).max()), 3), 'mallas': dict(sorted(nom.items(), key=lambda q: -q[1])[:12])}
    print(json.dumps(r, indent=1, ensure_ascii=False))


main()
