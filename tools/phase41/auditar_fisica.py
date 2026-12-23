"""PHASE41-B: ¿lo que se ve es lo que toca la rueda? Audita un ZIP exportado (o una carpeta de pista) SIN abrir AC.
Uso: python3 tools/phase41/auditar_fisica.py pista.zip [--eje eje.json] [--json salida.json]
eje.json (lo deja tools/phase41/exportar_zip.js) agrega pozos y piedras por rodada. Nada de esto es una prueba de manejo."""
import argparse
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from kn5_fisica import KEYS_SISTEMA, Suelo, abrir_pista, charcos_de, clave_de  # noqa: E402

TIPO = {1: 'surco de barro', 2: 'huella', 3: 'cuneta', 4: 'pozo / a mano'}
INT32 = 2147483647   # AC lee el número del nombre como entero de 32 bits: uno mayor cierra el juego al cargar (19965d9)
AGUA = ('puddle', 'puddle_barro')


def numeros_repetidos(nombres_clave):
    """[(nombre, clave)] → (repetidos, compartidos). Repetidos: el MISMO número con la MISMA superficie en más de una malla (en cualquier .kn5 de la
    pista): es la marca que hay que mirar. Compartidos: un número usado por superficies distintas (1GRAVEL y 1DIRT), lo habitual en cualquier pista."""
    g, n = defaultdict(list), defaultdict(set)
    for nm, k in nombres_clave:
        i = int(re.match(r'\d+', nm).group()); g[i, k].append(nm); n[i].add(k)
    return {f'{i}{k}': v for (i, k), v in sorted(g.items()) if len(v) > 1}, sum(1 for v in n.values() if len(v) > 1)


q3 = lambda v: [round(float(x), 4) for x in np.percentile(v, [5, 50, 95])] if len(v) else None


def auditar(pista, eje=None):
    mallas, S, lua = abrir_pista(pista)
    K = list(S)
    fis = [(nm, mat, vb, ix, vis, clave_de(nm, K)) for nm, mat, vb, ix, vis in mallas if clave_de(nm, K) is not None]
    R = {'mallas': len(mallas), 'fisicas': len(fis), 'fisicas_invisibles': sum(1 for f in fis if not f[4]),
         'sin_superficie': [f[0] for f in fis if f[5] == ''][:20],
         'numero_mayor_a_int32_(AC_se_cierra)': [f[0] for f in fis if int(re.match(r'\d+', f[0]).group()) > INT32]}
    rep, com = numeros_repetidos([(f[0], f[5]) for f in fis])
    R['NUMEROS_DE_MALLA_REPETIDOS'] = {'marca': '‼ HAY REPETIDOS' if rep else 'ninguno', 'casos': len(rep), 'ejemplos': dict(list(rep.items())[:20]), 'numeros_compartidos_entre_superficies_distintas_(normal)': com}
    c = defaultdict(lambda: [0, 0, set()])
    for nm, mat, vb, ix, vis, k in fis:
        c[k][0] += 1; c[k][1] += len(ix); c[k][2].add(re.sub(r'\d+', '#', mat) + ('' if vis else ' (invisible)'))
    R['por_clave'] = {k: {'mallas': v[0], 'triangulos': v[1], 'materiales': sorted(v[2]), **{q: S[k].get(q) for q in ('FRICTION', 'DAMPING', 'SIN_HEIGHT', 'SIN_LENGTH') if k in S}} for k, v in sorted(c.items())}
    # AC: solo la WALL propia del juego tiene categoría «pared»; si surfaces.ini define KEY=WALL pasa a ser suelo (la carrocería la atraviesa)
    R['wall_redefinida'] = 'WALL' in S
    R['wall_mallas'] = c['WALL'][0] if 'WALL' in c else 0
    # piso (sin piedras) / piedras / agua física
    esp = lambda f: f[1] == 'stone'
    piso = Suelo([((f[5], f[0]), f[2], f[3]) for f in fis if not esp(f) and f[5] not in ('WALL', 'PUDDLE', 'POOL') and f[1] not in AGUA])
    todo = Suelo([((f[5], f[0]), f[2], f[3]) for f in fis if f[5] != 'WALL'])
    agua_v = Suelo([(nm, vb, ix) for nm, mat, vb, ix, vis in mallas if mat in AGUA and vis])
    R['agua_visible_mallas'] = Counter(re.sub(r'\d+$', '', e) for e in agua_v.etiquetas)
    # ---- charcos: nivel visible, fondo físico y superficie que toca la rueda en el centro de cada descriptor
    D = charcos_de(lua)
    ch = {}
    for t in sorted(set(D[:, 0].astype(int))):
        q = D[D[:, 0] == t]
        if len(q) > 1500:
            q = q[np.linspace(0, len(q) - 1, 1500).astype(int)]
        prof, desc, claves, flota, sinpiso, vis = [], [], Counter(), 0, 0, 0
        for _, x, y, z, r, h in q:
            g = [w for w in todo.golpes(x, z) if w[0] < y + 0.6]
            p = [w for w in piso.golpes(x, z) if w[0] < y + 0.6]
            if not g or not p:
                sinpiso += 1; continue
            claves[g[0][1][0]] += 1
            prof.append(y - p[0][0]); desc.append(h)
            if g[0][0] > p[0][0] + 0.012:
                flota += 1      # la rueda apoya en la lámina, más de 12 mm arriba del fondo
            v = agua_v.golpes(x, z)
            vis += any(abs(w[0] - y) < 0.02 for w in v)
        n = max(1, len(prof))
        ch[TIPO[t]] = {'descriptores': int((D[:, 0] == t).sum()), 'muestras': len(prof), 'clave_que_toca_la_rueda': dict(claves), 'profundidad_real_m_p5_50_95': q3(prof),
                       'hondura_declarada_m_p5_50_95': q3(desc), 'dif_declarada_menos_real_m_p5_50_95': q3(np.array(desc) - np.array(prof)) if prof else None,
                       'agua_enterrada_bajo_el_piso_%': round(100 * float((np.array(prof) < -.004).sum()) / n, 1), 'rueda_apoya_sobre_el_agua_%': round(100 * flota / n, 1), 'agua_visible_en_el_lugar_%': round(100 * vis / n, 1), 'sin_piso': sinpiso}
    R['charcos'] = ch
    if eje:
        E = json.loads(Path(eje).read_text())
        C, T, dist, W = (np.array(E[k], float) for k in ('C', 'T', 'dist', 'W'))
        def en(d, s):
            i = min(len(dist) - 2, max(0, int(np.searchsorted(dist, d)) - 1)); u = (d - dist[i]) / max(1e-6, dist[i + 1] - dist[i])
            p = C[i, :2] * (1 - u) + C[i + 1, :2] * u; t = T[i, :2] * (1 - u) + T[i + 1, :2] * u; t = t / np.hypot(*t)
            return p[0] - t[1] * s, -(p[1] + t[0] * s)
        # pozos: hundimiento medido en la malla FÍSICA (centro contra el borde, a lo ancho) y en la VISIBLE
        visp = Suelo([(nm, vb, ix) for nm, mat, vb, ix, vis in mallas if vis and re.match(r'^(rs_|gravel|loose|clay|mud|asphalt|snow|ice|wet|powder)', mat)])
        P = []
        for p in E.get('POZOS', []):
            i = int(np.searchsorted(dist, p['d']))
            if not 2 < i < len(dist) - 3: continue
            hw = W[i] / 2; s = max(-hw + .4, min(hw - .4, p['s'])); r = p['r']
            f = lambda S_, d, q: (lambda g: g[0][0] if g else np.nan)(S_.golpes(*en(d, q)))
            zc, bo = f(piso, p['d'], s), np.nanmean([f(piso, p['d'], s + e * (r + .15)) for e in (-1, 1) if abs(s + e * (r + .15)) < hw - .02] or [np.nan])
            vc = f(visp, p['d'], s)
            P.append((p['dep'], bo - zc, abs(vc - zc), r, r * p['el']))
        P = np.array(P).reshape(-1, 5)
        ok = np.isfinite(P).all(1)
        R['pozos'] = {'n': len(P), 'profundidad_pedida_m': q3(P[ok, 0]), 'profundidad_en_malla_fisica_m': q3(P[ok, 1]), 'dif_visual_fisica_max_m': round(float(P[ok, 2].max()), 5) if ok.any() else None,
                      'semilargo_mayor_a_2m_(cortados)': int((P[:, 4] > 2).sum())}
        # ¿una lámina de agua FÍSICA tapa el pozo? (la rueda pasa por arriba y no cae)
        tap = [0, 0]
        for p in E.get('POZOS', []):
            i = int(np.searchsorted(dist, p['d']))
            if not 2 < i < len(dist) - 3: continue
            hw = W[i] / 2; x, z = en(p['d'], max(-hw + .4, min(hw - .4, p['s']))); a_, b_ = todo.golpes(x, z), piso.golpes(x, z)
            if a_ and b_: tap[0] += 1; tap[1] += a_[0][0] - b_[0][0] > .012 and a_[0][1][0] in ('PUDDLE', 'POOL')
        R['pozos']['tapados_por_agua_fisica'] = tap[1]
        # objetos SÓLO visuales con alto de obstáculo: se ven, se atraviesan
        def solo_visual(rx, tope=4000):
            H = []
            for nm, mat, vb, ix, vis in mallas:
                if not vis or not re.match(rx, nm): continue
                lab = np.arange(len(vb))
                for _ in range(8): m = lab[ix].min(1); np.minimum.at(lab, ix.ravel(), np.repeat(m, 3)); lab = lab[lab]
                for l in np.unique(lab)[:tope]:
                    q = vb[lab == l][:, :3]; c0 = q.mean(0); g = [w for w in piso.golpes(c0[0], c0[2]) if abs(w[0] - c0[1]) < 1.5]
                    if not g: continue
                    j = int(np.argmin((C[:, 0] - c0[0]) ** 2 + (C[:, 1] + c0[2]) ** 2)); H.append((q[:, 1].max() - g[0][0], np.hypot(C[j, 0] - c0[0], C[j, 1] + c0[2]) - W[j] / 2))
            H = np.array(H).reshape(-1, 2)
            return {'n': len(H), 'alto_m_p5_50_95': q3(H[:, 0]), 'mas_de_10cm': int((H[:, 0] > .1).sum()), 'mas_de_10cm_a_menos_de_1m_del_borde': int(((H[:, 0] > .1) & (H[:, 1] < 1)).sum())}
        R['solo_visual'] = {'piedras_costado': solo_visual(r'^ROCKS'), 'monticulos': solo_visual(r'^OBJECTS_monticulos'), 'gravilla': solo_visual(r'^STONES')}
        # piedras: alto de la malla física sobre el piso y cuántas pisa una rueda que sigue la rodada (rayo puntual)
        pied = [f for f in fis if esp(f)]
        alt, rad = [], []
        for nm, mat, vb, ix, vis, k in pied:
            # componentes: índices de vértices contiguos conectados
            lab = np.arange(len(vb))
            for _ in range(6):
                m = lab[ix].min(1); np.minimum.at(lab, ix.ravel(), np.repeat(m, 3)); lab = lab[lab]
            for l in np.unique(lab):
                q = vb[lab == l][:, :3]; c0 = q.mean(0); g = piso.golpes(c0[0], c0[2])
                g = [w for w in g if abs(w[0] - c0[1]) < .5]
                if g: alt.append(q[:, 1].max() - g[0][0]); rad.append(np.hypot(q[:, 0] - c0[0], q[:, 2] - c0[2]).max())
        SP = Suelo([(f[0], f[2], f[3]) for f in pied], 1.0)
        L = dist[-1]; pasos = np.arange(2, L - 2, 0.02); G = []
        for s0 in (-.8, .8, -.5, .5):
            den, golpes_, hmax = False, 0, []
            for d in pasos:
                x, z = en(d, s0); g = SP.golpes(x, z)
                if g:
                    p = piso.golpes(x, z); h = g[0][0] - (p[0][0] if p else g[0][0])
                    if h > 0.002:
                        if not den: golpes_ += 1; hmax.append(h)
                        else: hmax[-1] = max(hmax[-1], h)
                        den = True; continue
                den = False
            G.append({'s_m': s0, 'piedras_pisadas_por_km': round(golpes_ / L * 1000, 1), 'alto_pisado_m': q3(hmax)})
        R['piedras'] = {'fisicas': len(alt), 'por_km': round(len(alt) / L * 1000), 'alto_m_p5_50_95': q3(alt), 'alto_max_m': round(max(alt), 3) if alt else None, 'radio_m_p5_50_95': q3(rad), 'rueda': G}
    return R


if __name__ == '__main__':
    a = argparse.ArgumentParser(); a.add_argument('pista'); a.add_argument('--eje'); a.add_argument('--json'); a = a.parse_args()
    R = auditar(a.pista, a.eje); t = json.dumps(R, ensure_ascii=False, indent=1, default=lambda o: dict(o) if isinstance(o, Counter) else str(o))
    if a.json: Path(a.json).write_text(t, encoding='utf-8')
    print(t)
    rep = R['NUMEROS_DE_MALLA_REPETIDOS']
    print(f"\n{'‼ NÚMEROS DE MALLA REPETIDOS: ' + str(rep['casos']) + ' → ' + str(list(rep['ejemplos'].items())[:5]) if rep['casos'] else 'Números de malla: ninguno repetido.'}", file=sys.stderr)
