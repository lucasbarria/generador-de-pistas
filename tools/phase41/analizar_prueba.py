"""PHASE41-B: contrasta una corrida de conducir_ac.py con el KN5 (lo que debía tocar cada rueda) y con el audio grabado.

  python tools/phase41/analizar_prueba.py --prueba C:\\p41\\prueba --corrida C:\\p41\\corrida1 [--audio C:\\p41\\corrida1\\audio.wav] [--solo-agua]
--solo-agua: la grabación se hizo con motor, viento, gomas y demás en 0 (sesion_ac.py --solo-agua): se puede exigir silencio fuera del agua.
Escribe analisis.json y ANALISIS.md en la carpeta de la corrida. Cada criterio dice CUMPLE / NO CUMPLE / SIN DATOS; nada se da por bueno sin datos."""
import argparse
import csv
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from analizar_wav import leer as leer_wav  # noqa: E402
from kn5_fisica import Suelo, clave_de, leer_kn5, leer_surfaces  # noqa: E402

RUE = ('FL', 'FR', 'RL', 'RR')
r3 = lambda v: None if v is None or not np.isfinite(v) else round(float(v), 3)


def dilatar(m, k):
    c = np.convolve(m.astype(int), np.ones(2 * k + 1, int), 'same') if len(m) > 2 * k + 1 else m.astype(int)
    return c > 0


def cargar(corrida):
    R = list(csv.DictReader(open(corrida / 'telemetria.csv', encoding='utf8')))
    f = lambda k: np.array([float(q[k]) if q[k] not in ('', None) else np.nan for q in R])
    return {k: f(k) for k in R[0]}


def analizar(prueba, corrida, audio=None, solo_agua=False, sonda=None):
    prueba, corrida = Path(prueba), Path(corrida); R = json.loads((prueba / 'ruta.json').read_text(encoding='utf8')); I = json.loads((corrida / 'corrida.json').read_text(encoding='utf8')); T = cargar(corrida); n = len(T['t'])
    d = prueba / R['pista']; S = leer_surfaces((d / R['layout'] / 'data' / 'surfaces.ini').read_text(encoding='utf8')); ms = [m for f in sorted(d.glob('*.kn5')) for m in leer_kn5(f.read_bytes())]
    fis = Suelo([((clave_de(m[0], S), m[1] == 'stone'), m[2], m[3]) for m in ms if clave_de(m[0], S) is not None]); agua = Suelo([(m[0], m[2], m[3]) for m in ms if m[1] in ('puddle', 'puddle_barro') and m[4]])
    G = [json.loads(q) for q in open(corrida / 'golpes.jsonl', encoding='utf8')]; O = {'simulado': I['simulado'], 'filas': n, 'hz': r3(1 / np.median(np.diff(T['t']))), 'pasadas': I['pasadas']}; C = []
    crit = lambda nom, ok, det: C.append({'criterio': nom, 'resultado': 'SIN DATOS' if ok is None else 'CUMPLE' if ok else 'NO CUMPLE', 'detalle': det})
    # ---- lo que el KN5 dice que hay bajo cada rueda
    dh, prof, key, pied, aire = np.full((n, 4), np.nan), np.zeros((n, 4)), np.full((n, 4), '', object), np.zeros((n, 4), bool), np.zeros((n, 4), bool)
    for j, w in enumerate(RUE):
        cx, cy, cz, ca = (T[f'{k}_{w}'] for k in ('cx', 'cy', 'cz', 'carga')); aire[:, j] = ~(ca > 5)
        for i in range(n):
            g = [q for q in fis.golpes(cx[i], cz[i]) if q[0] < cy[i] + .6]
            if not g: continue
            dh[i, j] = cy[i] - g[0][0]; key[i, j], pied[i, j] = g[0][1]
            a = [q[0] for q in agua.golpes(cx[i], cz[i]) if abs(q[0] - cy[i]) < .6]
            if a: prof[i, j] = max(0, max(a) - g[0][0])
    ap = ~aire & np.isfinite(dh); q = dh[ap]; O['contacto_menos_malla_m_p1_50_99'] = [r3(x) for x in np.percentile(q, [1, 50, 99])] if len(q) else None
    sinh = max(float(s.get('SIN_HEIGHT', 0) or 0) for s in S.values())
    crit('la rueda toca la malla física del KN5', None if len(q) < 500 else bool(np.percentile(np.abs(q), 95) < .02 + 2 * sinh), f'|contacto − malla| p95 = {r3(np.percentile(np.abs(q), 95)) if len(q) else None} m (SIN_HEIGHT puede bajar el contacto hasta {2 * sinh:.3f} m)')
    u, k = np.unique(key[ap], return_counts=True); O['superficie_por_rueda_%'] = {str(a): r3(100 * b / k.sum()) for a, b in sorted(zip(u, k), key=lambda q: -q[1])}; O['en_el_aire_%'] = r3(100 * aire.mean())
    # ---- agua: KN5 contra lo que dijo charcos.lua
    H = np.stack([T[f'h_{w}'] for w in RUE], 1); hay = np.isfinite(H).any(); v = T['kmh']; moj = (prof > .004) & ap; m1, k5 = moj.any(1), max(2, int(.12 * (O['hz'] or 50)))
    if hay:
        s = np.nan_to_num(H) > .001; det = [dilatar(s[:, j], k5)[moj[:, j]].mean() for j in range(4) if moj[:, j].sum() > 30]; fal = [(s[:, j] & ~dilatar((prof[:, j] > .0005), k5)).sum() / max(1, s[:, j].sum()) for j in range(4)]
        crit('el script ve el agua que pisa cada rueda', None if not det else bool(min(det) > .9), f'detectada por rueda: {[r3(x) for x in det]}'); crit('el script no ve agua donde la rueda está seca', None if not s.any() else bool(max(fal) < .1), f'cuadros con agua sin agua debajo, por rueda: {[r3(x) for x in fal]}')
        a = (np.nan_to_num(H) > .003) & (prof > .003); O['hondura_script_menos_kn5_m_p5_50_95'] = [r3(x) for x in np.percentile((H - prof)[a], [5, 50, 95])] if a.sum() > 30 else None
    else: crit('el script ve el agua que pisa cada rueda', None, 'sin memoria compartida de charcos.lua (¿diagnostico = 1?, ¿CSP cargó el script? Buscar «[charcos]» en el log)')
    fuera = ~dilatar((prof > .0005).any(1), int(.5 * (O['hz'] or 50))); lo = np.nan_to_num(T['fina']) + np.nan_to_num(T['honda'])
    crit('loops en silencio fuera del agua', None if not hay or fuera.sum() < 100 else bool((lo[fuera] > .02).mean() < .005), f'{r3(100 * (lo[fuera] > .02).mean()) if fuera.any() else None} % de los cuadros secos con loop > 0,02')
    crit('parado o casi parado no suena', None if not hay or (v < 4).sum() < 50 else bool((lo[v < 4] > .05).mean() < .02), f'v < 4 km/h: {int((v < 4).sum())} cuadros')
    # ---- golpes
    if G:
        t0 = I['inicio_epoca']; te = np.array([g['epoca_lectura'] - t0 for g in G]); ent = dilatar(m1, int(.35 * (O['hz'] or 50))); i = np.clip(np.searchsorted(T['t'], te), 0, n - 1); sin = [g for g, k in zip(G, i) if not ent[k] and g['cat'] != 'salida']
        O['golpes'] = {c: sum(g['cat'] == c for g in G) for c in ('leve', 'hondo', 'salida')}; rep = sum(a['cat'] == b['cat'] and a['var'] == b['var'] for c in O['golpes'] for q in [[g for g in G if g['cat'] == c]] for a, b in zip(q, q[1:]))
        tt = np.diff(np.sort([g['t'] for g in G if g['cat'] != 'salida'])); crit('cada golpe tiene una rueda entrando al agua', bool(len(sin) <= .03 * len(G)), f'{len(sin)} de {len(G)} sin agua cerca'); crit('sin ametralladora ni repetición', bool(rep == 0 and (tt.min() if len(tt) else 1) > .08), f'variante repetida {rep} veces; intervalo mínimo {r3(tt.min()) if len(tt) else None} s')
        O['golpe_volumen_por_velocidad'] = {f'{a}-{b} km/h': r3(np.median(q)) for a, b in ((0, 30), (30, 50), (50, 75), (75, 200)) if len(q := [g['vol'] for g in G if a <= g['v'] * 3.6 < b and g['cat'] != 'salida']) > 3}
    # ---- objetivos: ¿la suspensión y la carga responden?
    ev = []
    for ip, P in enumerate(I['pasadas']):
        z = np.where(T['pasada'] == ip)[0]
        if len(z) < 100: continue
        s = T['s'][z]; ref = {}
        for j, w in enumerate(RUE):   # reposo: ventanas de 2 m sin objetivos cerca
            lej = np.ones(len(z), bool)
            for e in R['eventos']: lej &= ~((s > e['s0'] - 4) & (s < e['s1'] + 6))
            b = (s // 2).astype(int); y = [np.ptp(T[f'susp_{w}'][z][(b == k) & lej]) for k in np.unique(b[lej]) if ((b == k) & lej).sum() > 4]; ref[w] = np.median(y) if len(y) > 8 else np.nan
        for e in R['eventos']:
            m = (s > e['s0'] - .8) & (s < e['s1'] + 3.3)   # delantera y trasera
            if m.sum() < 4: continue
            q = z[m]; rs = [0, 2] if e['rueda'] == 'izq' else [1, 3]; w2 = [RUE[j] for j in rs]; rg = max(np.ptp(T[f'susp_{w}'][q]) for w in w2); rr = np.nanmean([ref[w] for w in w2])
            ev.append({**{k: e[k] for k in ('tipo', 's0', 'rueda')}, 'vmax': P['vmax'], 'kmh': r3(v[q].mean()), 'pedido_m': e.get('hondura_m', e.get('alto_m')), 'pisado': bool(pied[q][:, rs].any()) if e['tipo'] == 'piedra' else bool((prof[q][:, rs] > .004).any()) if e['tipo'] == 'charco' else True,
                       'agua_max_m': r3(prof[q][:, rs].max()), 'susp_mm': r3(1000 * rg), 'susp_contra_reposo': r3(rg / rr) if rr > 0 else None, 'carga_max_N': r3(max(T[f'carga_{w}'][q].max() for w in w2)), 'superficies': sorted({str(k) for k in key[q][:, rs].ravel() if k}), 'dv_kmh': r3(v[q[-1]] - v[q[0]])})
    O['objetivos'] = ev
    for t, minimo in (('pozo', 1.8), ('piedra', 1.2), ('banquina', None), ('charco', None)):
        q = [e for e in ev if e['tipo'] == t and e['pisado']]; tot = sum(e['tipo'] == t for e in ev)
        if minimo: med = np.median([e['susp_contra_reposo'] for e in q if e['susp_contra_reposo']]) if q else np.nan; crit(f'{t}: la suspensión responde', None if len(q) < 3 else bool(med >= minimo), f'pisados {len(q)} de {tot}; recorrido mediano {r3(med)} × el del ripio normal (se pide ≥ {minimo})')
        elif t == 'charco': x = {k for e in q for k in e['superficies']}; crit('charco: la rueda encuentra superficie de agua', None if len(q) < 3 else bool(x & {'PUDDLE', 'POOL'}), f'pisados {len(q)} de {tot}; superficies {sorted(x)}')
        else: x = {k for e in q for k in e['superficies']}; crit('banquina: transición sin golpe ni choque', None if not q else bool(max(e['susp_contra_reposo'] or 0 for e in q) < 6 and np.nanmax(T['choques']) == np.nanmin(T['choques'])), f'{len(q)} salidas; superficies {sorted(x)}; recorrido máx. {r3(max([e["susp_contra_reposo"] or 0 for e in q], default=0))} × reposo')
    # freno del agua: desaceleración con el acelerador suelto o parejo, misma velocidad, seco contra charco (regresión: a = −Σ DAMPING·v en AC)
    dt = np.gradient(T['t']); a = np.gradient(np.convolve(v / 3.6, np.ones(9) / 9, 'same')) / dt; D = np.vectorize(lambda k: float(S.get(k, {}).get('DAMPING', 0) or 0))(key).sum(1); ok = (v > 15) & ap.all(1) & (T['freno'] == 0) & np.isfinite(a)
    if ok.sum() > 500 and D[ok].std() > 1e-4:
        X = np.c_[np.ones(ok.sum()), T['gas'][ok], T['gas'][ok] / np.maximum(v[ok], 5), (v[ok] / 3.6) ** 2, np.gradient(T['y'])[ok] / np.maximum(1e-3, np.hypot(np.gradient(T['x']), np.gradient(T['z']))[ok]), -D[ok] * v[ok] / 3.6]; b, *_ = np.linalg.lstsq(X, a[ok], rcond=None); O['freno_DAMPING_medido_contra_formula'] = r3(b[-1])   # 1 = AC aplica −DAMPING·v por rueda
    # ---- app p41_sonda: el agarre que AC aplica de verdad contra el FRICTION de la malla que tiene debajo
    if sonda:
        q = [f for f in csv.DictReader(open(sonda, encoding='utf8')) if f['auto'] == str(I['auto'])]; par = {}
        for f in q[::5]:
            for w in RUE:
                if not f[f'surfaceGrip_{w}'] or not f[f'cx_{w}'] or (f[f'load_{w}'] and float(f[f'load_{w}']) < 5): continue
                g = [k for k in fis.golpes(float(f[f'cx_{w}']), float(f[f'cz_{w}'])) if k[0] < float(f[f'cy_{w}']) + .1]
                if g: par.setdefault(g[0][1][0], []).append(float(f[f'surfaceGrip_{w}']))
        O['agarre_aplicado'] = {k: {'medido_p50': r3(np.median(v_)), 'FRICTION': r3(float(S[k]['FRICTION'])) if k in S else None, 'n': len(v_)} for k, v_ in par.items()}
        x = [abs(e['medido_p50'] - e['FRICTION']) for e in O['agarre_aplicado'].values() if e['FRICTION'] and e['n'] > 30]; crit('AC aplica el agarre de surfaces.ini en cada superficie', None if len(x) < 2 else bool(max(x) < .03), json.dumps(O['agarre_aplicado']))
    # ---- audio
    if audio:
        x, sr = leer_wav(audio); J = json.loads(Path(audio).with_suffix('.json').read_text(encoding='utf8')) if Path(audio).with_suffix('.json').exists() else {}; h = int(.02 * sr); m = len(x) // h; f = np.fft.rfftfreq(h, 1 / sr); E = np.abs(np.fft.rfft(x[:m * h].reshape(m, h) * np.hanning(h), axis=1)) ** 2; ta = np.arange(m) * .02 + J.get('inicio_epoca', I['inicio_epoca']) - I['inicio_epoca']
        db = lambda a, b: 10 * np.log10(E[:, (f >= a) & (f < b)].sum(1) + 1e-9); B = {'grave_80-900': db(80, 900), 'medio_0,9-4k': db(900, 4000), 'agudo_4-12k': db(4000, 12000)}
        ex = lo.copy()
        for g in G: ex += np.where((T['t'] >= g['epoca_lectura'] - I['inicio_epoca']) & (T['t'] < g['epoca_lectura'] - I['inicio_epoca'] + .25), g['vol'], 0)
        best = (-1, 0)
        for o in np.arange(-1.5, 1.501, .02):   # el reloj de la grabación arranca con un error: se alinea con lo que el script pidió
            y = np.interp(ta, T['t'] + o, ex, 0, 0); c = np.corrcoef(y, B['medio_0,9-4k'])[0, 1] if y.std() > 0 else np.nan
            if c > best[0]: best = (c, o)
        O['audio'] = {'desfase_s': r3(best[1]), 'correlacion_con_lo_pedido': r3(best[0]), 'sr': sr, 'dur_s': r3(len(x) / sr)}; tt = T['t'] + best[1]; idx = np.clip(np.searchsorted(tt, ta), 0, n - 1); dentro = (ta > tt[0]) & (ta < tt[-1])
        pa = prof.max(1)[idx]; va = v[idx]; hum = dentro & (pa > .005) & (va > 12); sec = dentro & fuera[idx] & (va > 12); hon = hum & (pa > .03); lev = hum & (pa < .02)
        if hum.sum() > 50 and sec.sum() > 50:
            r = {}
            for k, q in B.items():
                dif = [np.median(q[hum & z]) - np.median(q[sec & z]) for a_, b_ in ((12, 30), (30, 50), (50, 80), (80, 200)) for z in [(va >= a_) & (va < b_)] if (hum & z).sum() > 20 and (sec & z).sum() > 20]; r[k] = r3(np.mean(dif)) if dif else None
            O['audio']['agua_menos_seco_dB_misma_velocidad'] = r; piso = np.percentile(B['medio_0,9-4k'][dentro], 2)
            crit('se escucha el agua por encima de lo demás', bool(max(q for q in r.values() if q is not None) >= (12 if solo_agua else 3)), f'dB agua − seco a igual velocidad: {r}')
            if solo_agua: y = B['medio_0,9-4k']; crit('grabación «sólo agua»: silencio fuera del agua', bool(np.percentile(y[sec], 95) < np.percentile(y[hum], 60) - 10), f'seco p95 {r3(np.percentile(y[sec], 95))} dB · agua p60 {r3(np.percentile(y[hum], 60))} dB · piso {r3(piso)} dB')
            if hon.sum() > 20 and lev.sum() > 20: g_ = B['grave_80-900'] - B['agudo_4-12k']; z = r3(np.median(g_[hon]) - np.median(g_[lev])); crit('lo hondo suena más grave que lo leve', bool(z > 2), f'{z} dB más de grave contra agudo')
        W = []   # parecido entre golpes: correlación máxima de la forma de onda (1 = el mismo sonido)
        for g in [g for g in G if g['cat'] != 'salida' and g['vol'] > .1][:60]:
            i0 = int((g['epoca_lectura'] - I['inicio_epoca'] + best[1] - (ta[0] - 0)) * sr) - int(.1 * sr); q = x[i0:i0 + int(.45 * sr)] if i0 >= 0 else []
            if len(q) == int(.45 * sr) and np.abs(q).max() > 1e-4: W.append(np.fft.rfft(q / np.linalg.norm(q), 2 * len(q)))
        if len(W) >= 6: q = np.array([np.fft.irfft(W[a_] * np.conj(W[b_])).max() for a_ in range(len(W)) for b_ in range(a_)]); O['audio']['parecido_entre_golpes_p50_95'] = [r3(np.median(q)), r3(np.percentile(q, 95))]; crit('los golpes no son siempre el mismo sonido', bool(np.percentile(q, 95) < .85), f'parecido p95 = {r3(np.percentile(q, 95))} (1 = idéntico)')
        crit('la grabación sigue a los eventos', bool(best[0] > (.5 if solo_agua else .2)), f'correlación {r3(best[0])} con desfase {r3(best[1])} s')
        crit('sin saturar', bool(np.mean(np.abs(x) > .985) < 1e-4), f'{100 * np.mean(np.abs(x) > .985):.4f} % de las muestras al tope')
    O['criterios'] = C; (corrida / 'analisis.json').write_text(json.dumps(O, ensure_ascii=False, indent=1), encoding='utf8')
    L = ['# Análisis de la corrida ' + corrida.name, '', '**SIMULADO en la nube: no es evidencia de AC.**' if I['simulado'] else 'Datos de Assetto Corsa.', '', '| Criterio | Resultado | Detalle |', '|---|---|---|'] + [f"| {c['criterio']} | {c['resultado']} | {c['detalle']} |" for c in C]
    L += ['', '## Objetivos', '', '| s (m) | Tipo | Rueda | km/h | Pedido (m) | Pisado | Agua (m) | Suspensión (mm) | × ripio normal | Superficies |', '|---|---|---|---|---|---|---|---|---|---|'] + [f"| {e['s0']} | {e['tipo']} | {e['rueda']} | {e['kmh']} | {e['pedido_m']} | {'sí' if e['pisado'] else 'no'} | {e['agua_max_m']} | {e['susp_mm']} | {e['susp_contra_reposo']} | {', '.join(e['superficies'])} |" for e in ev]
    (corrida / 'ANALISIS.md').write_text('\n'.join(L) + '\n', encoding='utf8'); return O


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); p.add_argument('--prueba', required=True); p.add_argument('--corrida', required=True); p.add_argument('--audio'); p.add_argument('--sonda', help='CSV de la app p41_sonda'); p.add_argument('--solo-agua', action='store_true'); a = p.parse_args()
    O = analizar(a.prueba, a.corrida, a.audio, a.solo_agua, a.sonda); print(json.dumps({k: v for k, v in O.items() if k != 'objetivos'}, ensure_ascii=False, indent=1))
