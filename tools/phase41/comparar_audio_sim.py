"""PHASE41-B: antes/después del sonido del agua con dos corridas SIMULADAS sobre la misma ruta (conducir_ac.py --simulado). No es AC.
  python3 tools/phase41/comparar_audio_sim.py prueba_antes corrida_antes prueba_despues corrida_despues"""
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from analizar_prueba import cargar, dilatar  # noqa: E402
from analizar_wav import leer as wav  # noqa: E402
from kn5_fisica import Suelo, clave_de, leer_kn5, leer_surfaces  # noqa: E402


def medir(prueba, corrida):
    prueba, corrida = Path(prueba), Path(corrida); R = json.loads((prueba / 'ruta.json').read_text()); T = cargar(corrida); n = len(T['t']); d = prueba / R['pista']; S = leer_surfaces((d / R['layout'] / 'data' / 'surfaces.ini').read_text())
    ms = [m for f in sorted(d.glob('*.kn5')) for m in leer_kn5(f.read_bytes())]; piso = Suelo([(0, m[2], m[3]) for m in ms if clave_de(m[0], S) not in (None, 'WALL', 'PUDDLE', 'POOL') and m[1] != 'stone']); ag = Suelo([(0, m[2], m[3]) for m in ms if m[1] == 'puddle' and m[4]])
    h = np.zeros(n)
    for w in ('FL', 'FR', 'RL', 'RR'):
        for i in range(n):
            if T[f'carga_{w}'][i] < 5: continue
            y = T[f'cy_{w}'][i]; a = [q[0] for q in ag.golpes(T[f'cx_{w}'][i], T[f'cz_{w}'][i]) if abs(q[0] - y) < .4]; p = [q[0] for q in piso.golpes(T[f'cx_{w}'][i], T[f'cz_{w}'][i]) if q[0] < y + .3]
            if a and p: h[i] = max(h[i], max(a) - p[0])
    x, sr = wav(corrida / 'audio.wav'); m = int(sr * .02); E = np.sqrt((x[:len(x) // m * m].reshape(-1, m) ** 2).mean(1)); f = np.fft.rfftfreq(m, 1 / sr); Q = np.abs(np.fft.rfft(x[:len(x) // m * m].reshape(-1, m), axis=1)) ** 2; e = np.interp(T['t'], np.arange(len(E)) * .02, E); g = np.interp(T['t'], np.arange(len(E)) * .02, 10 * np.log10((Q[:, f < 900].sum(1) + 1e-9) / (Q[:, f > 3000].sum(1) + 1e-9)))
    seco = ~dilatar(h > .0005, 120) & (T['kmh'] > 10); lev, hon = (h > .004) & (h < .015), h > .04; s = e > .003
    return {'cuadros_a_mas_de_1,2_s_del_agua_con_sonido_%': round(100 * s[seco].mean(), 1), 'cuadros_en_agua_con_sonido_%': round(100 * s[(h > .005) & (T['kmh'] > 10)].mean(), 1), 'nivel_hondo_menos_leve_dB': round(20 * np.log10(np.median(e[hon]) / max(1e-6, np.median(e[lev]))), 1), 'grave_contra_agudo_hondo_menos_leve_dB': round(float(np.median(g[hon & s]) - np.median(g[lev & s])), 1)}


if __name__ == '__main__':
    print(json.dumps({'antes': medir(*sys.argv[1:3]), 'despues': medir(*sys.argv[3:5])}, indent=1, ensure_ascii=False))
