"""PHASE41-B: maneja un auto en AC por la ruta de preparar_prueba_ac.py (pozos, piedras, huellas, banquina y charcos) a varias velocidades y
registra TODO en un CSV: por rueda contacto, carga, recorrido de suspensión y deslizamiento; y el estado del script de charcos.

Control: «Custom AI» de CSP, documentado en la wiki oficial (Other Things – Custom AI): un programa externo escribe acelerador, freno y volante en
memoria compartida y lee el estado del auto a 333 Hz. Necesita la copia hecha por preparar_prueba_ac.py y [CUSTOM_AI] ENABLED=1 (lo pone
sesion_ac.py en el perfil aislado). No simula teclas, no toca controls.ini.

  python tools/phase41/conducir_ac.py --prueba C:\\p41\\prueba --salida C:\\p41\\corrida1 [--auto 1] [--velocidades 25,45,70]
  python tools/phase41/conducir_ac.py --prueba … --salida … --solo-medir     # la IA de AC maneja (fast_lane.ai.ruta puesta como fast_lane.ai)
  python3 tools/phase41/conducir_ac.py --prueba … --salida … --simulado       # sin AC (nube): auto de juguete + charcos.lua real en LuaJIT

--simulado prueba el control, el CSV, el script y el análisis. NO es evidencia de AC."""
from __future__ import annotations

import argparse
import csv
import json
import math
import os
import struct
import sys
import time
from pathlib import Path

PRE = 'AcTools.CSP.NewBehaviour.CustomAI.'
M4 = 'AcTools.CSP.Limited.GenPistas.M4Charcos'
RUE = ('FL', 'FR', 'RL', 'RR')
# cai_car_data (672 B) y cai_car_controls (72 B): tamaños iguales a los del ejemplo en C# de la wiki
CAR = struct.Struct('<i6f i 2f 3f3f3f3f3f3f3f f5f' + ('3f3f3f3f3f3f12f' * 4) + '3f 3?x 2I 2f f 2I')
CTL = struct.Struct('<5f 24B 3f3f ?3x')
assert CAR.size == 672 and CTL.size == 72


def desarmar(b):
    v = CAR.unpack(b); i = 0
    def t(n=1):
        nonlocal i
        q = v[i:i + n]; i += n
        return q[0] if n == 1 else q
    c = {'id': t()}
    c.update(zip(('gas', 'freno', 'embrague', 'volante', 'mano', 'nafta'), t(6)))
    c['marcha'], c['rpm'], c['kmh'] = t(), t(), t()
    for k in ('vel', 'acc', 'look', 'up', 'pos', 'vloc', 'wloc'): c[k] = t(3)
    c['cg'], c['dano'] = t(), t(5); c['r'] = []
    for _ in range(4):
        w = {k: t(3) for k in ('pos', 'con', 'nor', 'look', 'side', 'vel')}
        w.update(zip(('slip_ratio', 'carga', 'presion', 'w', 'desgaste', 'sucio', 'temp', 'camber', 'disco', 'slip', 'slip_ang', 'nd'), t(12))); c['r'].append(w)
    c['turbo'], c['ff'], c['ffp'] = t(3); t(3); t(2); t(); c['spline'] = t(); c['hondura_choque'] = t(); c['choques'] = t(); c['validas'] = t()
    return c


class MemoriaAC:
    """memorias compartidas de CSP y del script (sólo Windows)"""

    def __init__(self, auto, controlar=True):
        import ctypes
        import mmap
        from ctypes import wintypes as W
        self.c, self.k = ctypes, ctypes.windll.kernel32
        self.k.OpenFileMappingW.argtypes = [W.DWORD, W.BOOL, W.LPCWSTR]; self.k.OpenFileMappingW.restype = W.HANDLE
        self.k.MapViewOfFile.argtypes = [W.HANDLE, W.DWORD, W.DWORD, W.DWORD, ctypes.c_size_t]; self.k.MapViewOfFile.restype = ctypes.c_void_p
        self.auto, self.v, self.ctl = auto, {}, None
        if controlar:   # la crea el programa externo, en cero (wiki); con freno puesto hasta tomar el control
            self.ctl = mmap.mmap(-1, CTL.size, tagname=f'{PRE}CarControls{auto}.v0')
            self.controles(0, 1, 0)

    def _leer(self, nombre, n):   # abre, nunca crea: si CSP todavía no la hizo devuelve None
        if nombre not in self.v:
            h = self.k.OpenFileMappingW(4, False, nombre)
            if not h: return None
            p = self.k.MapViewOfFile(h, 4, 0, 0, n)
            if not p: return None
            self.v[nombre] = p
        return self.c.string_at(self.v[nombre], n)

    def estado(self):
        n = f'{PRE}Car{self.auto}.v0'
        for _ in range(4):   # dos lecturas con el mismo packet_id = foto entera
            a = self._leer(n, CAR.size)
            if a is None: return None
            b = self._leer(n, CAR.size)
            if a[:4] == b[:4]: return desarmar(b)
        return desarmar(b)

    def charcos(self):
        b = self._leer(M4, 16000)
        if not b: return None
        try: return json.loads(b.split(b'\0', 1)[0].decode('utf8'))
        except ValueError: return None   # leído a medio escribir

    def controles(self, gas, freno, volante, tele=None, direc=None):
        b = [0] * 24; b[21] = b[22] = b[23] = 1   # embrague y golpe de gas automáticos
        if tele: b[20] = 2
        self.ctl[:] = CTL.pack(gas, freno, 1.0, volante, 0.0, *b, *(tele or (0, 0, 0)), *(direc or (0, 0, 0)), True)

    def ahora(self): return time.perf_counter()
    def dormir(self, s): time.sleep(s)


def estado_shm(p, pos):
    """memoria compartida de Kunos (auto 0: acpmf_physics + acpmf_graphic) → mismo formato que Custom AI. El rumbo sale de los puntos de contacto y el
    recorrido de suspensión es el que publica AC. Sin contador de choques: queda 0."""
    con = [tuple(q) for q in p.tyreContactPoint]; m = lambda a, b: [(con[a][j] + con[b][j]) / 2 for j in range(3)]; f, t = m(0, 1), m(2, 3); L = math.hypot(f[0] - t[0], f[2] - t[2]) or 1; look = ((f[0] - t[0]) / L, 0.0, (f[2] - t[2]) / L)
    r = [{'pos': (con[w][0], pos[1] + p.suspensionTravel[w], con[w][2]), 'con': con[w], 'nor': tuple(p.tyreContactNormal[w]), 'look': look, 'carga': p.wheelLoad[w], 'slip': p.wheelSlip[w], 'nd': 0.0} for w in range(4)]
    for q in r: q['pos'] = (q['pos'][0], q['pos'][1], q['pos'][2])
    return {'id': p.packetId, 'gas': p.gas, 'freno': p.brake, 'marcha': p.gear, 'kmh': p.speedKmh, 'acc': tuple(p.accG), 'look': look, 'up': (0.0, 1.0, 0.0), 'pos': tuple(pos), 'r': r, 'hondura_choque': 0.0, 'choques': 0, 'validas': 0}


class MemoriaKunos(MemoriaAC):
    """modo «linea»: maneja la IA de AC (auto 0) y sólo se mide; no necesita Custom AI"""

    def __init__(self):
        super().__init__(0, controlar=False); sys.path.insert(0, str(Path(__file__).resolve().parents[2])); from tools.pipeline.ac_shared_memory import SharedMemory
        self.sm = SharedMemory()

    def estado(self):
        try: p, g = self.sm.physics(), self.sm.graphic()
        except (OSError, FileNotFoundError): return None
        return estado_shm(p, tuple(g.carCoordinates)) if p.packetId > 0 and any(g.carCoordinates) else None


class Conductor:
    def __init__(self, R, vmax, auto_giro=0.55):
        self.x, self.z, self.n, self.p = R['x'], R['z'], len(R['x']), R['paso_m']
        v = [min(vmax, q) / 3.6 for q in R['vmax_curva_kmh']]
        for i in range(self.n - 2, -1, -1): v[i] = min(v[i], math.sqrt(v[i + 1] ** 2 + 2 * 2.2 * self.p))
        self.v, self.i, self.int, self.giro, self.sg, self.u, self.votos = v, None, 0.0, auto_giro, 1, 0.0, 0

    def ubicar(self, x, z):
        g = range(self.n) if self.i is None else range(max(0, self.i - 5), min(self.n, self.i + 25))
        self.i = min(g, key=lambda k: (self.x[k] - x) ** 2 + (self.z[k] - z) ** 2)
        a, b = max(0, self.i - 1), min(self.n - 1, self.i + 1); tx, tz = self.x[b] - self.x[a], self.z[b] - self.z[a]; L = math.hypot(tx, tz) or 1
        dx, dz = x - self.x[self.i], z - self.z[self.i]
        return self.i * self.p + (dx * tx + dz * tz) / L, (dx * tz - dz * tx) / L   # s, error lateral (+ izquierda)

    def paso(self, c, dt):
        x, z = c['pos'][0], c['pos'][2]; s, e = self.ubicar(x, z); v = c['kmh'] / 3.6
        lx, lz = c['look'][0], c['look'][2]; L = math.hypot(lx, lz) or 1; lx, lz = lx / L, lz / L
        r = c['r']; bat = math.hypot((r[0]['pos'][0] + r[1]['pos'][0] - r[2]['pos'][0] - r[3]['pos'][0]) / 2, (r[0]['pos'][2] + r[1]['pos'][2] - r[2]['pos'][2] - r[3]['pos'][2]) / 2) or 2.5
        bx, bz = (r[2]['pos'][0] + r[3]['pos'][0]) / 2, (r[2]['pos'][2] + r[3]['pos'][2]) / 2   # persecución pura desde el eje trasero
        la = min(11, max(3.2, .42 * v + 2)) + bat / 2; k = min(self.n - 1, int((s + la) / self.p)); dx, dz = self.x[k] - bx, self.z[k] - bz
        ang = math.atan2(dx * lz - dz * lx, dx * lx + dz * lz); q = math.hypot(dx, dz) or 1
        d = math.atan(2 * bat * math.sin(ang) / q)   # ángulo de rueda pedido (+ izquierda)
        # ángulo real de las ruedas delanteras: calibra solo cuánto gira este auto y para qué lado
        wx, wz = r[0]['look'][0] + r[1]['look'][0], r[0]['look'][2] + r[1]['look'][2]; real = math.atan2(wx * lz - wz * lx, wx * lx + wz * lz)
        if abs(self.u) > .06 and abs(real) > .01 and v > 1:
            g = -real / self.u
            self.votos = max(-60, min(60, self.votos + (1 if g * self.sg > 0 else -1)))
            if self.votos <= -40: self.sg, self.votos = -self.sg, 0
            if g * self.sg > 0: self.giro += .02 * (min(1.2, max(.15, abs(g))) - self.giro)
        u = max(-1, min(1, -self.sg * d / self.giro)); m = 3.5 * dt; self.u += max(-m, min(m, u - self.u))   # AC: volante + = derecha
        vt = self.v[min(self.n - 1, self.i + int(max(1, v * .35 / self.p)))]; ev = vt - v
        self.int = max(-.3, min(.6, self.int + ev * dt * .08)); a = .22 * ev + self.int + .12
        return max(0, min(1, a)), (min(.8, -.16 * (ev + .8)) if ev < -.8 else 0), self.u, s, e, vt


COL = ['t', 'epoca', 'pasada', 'vmax', 's', 'err', 'kmh', 'kmh_obj', 'gas', 'freno', 'volante', 'marcha', 'ax', 'ay', 'az', 'x', 'y', 'z', 'choque', 'choques', 'validas', 'm4_t', 'mojadas', 'fina', 'honda', 'golpes', 'salidas'] + \
    [f'{k}_{w}' for w in RUE for k in ('cx', 'cy', 'cz', 'ny', 'susp', 'carga', 'slip', 'nd', 'h')]


def fila(c, C, extra):
    A = (C or {}).get('audio') or {}; K = ((C or {}).get('contactos') or [])
    k = next((q for q in K if q.get('auto') == extra['auto']), {}); h = k.get('h') or [''] * 4; up = c['up']; r3 = lambda v: round(v, 4)
    f = [r3(extra['t']), round(extra['epoca'], 4), extra['pasada'], extra['vmax'], r3(extra['s']), r3(extra['e']), r3(c['kmh']), r3(extra['vt'] * 3.6), r3(c['gas']), r3(c['freno']), r3(extra['u']), c['marcha'], *map(r3, c['acc']), *map(r3, c['pos']), r3(c['hondura_choque']), c['choques'], c['validas'],
         (C or {}).get('t', ''), k.get('mojadas', ''), k.get('fina', 0) if k else '', k.get('honda', 0) if k else '', A.get('total', ''), A.get('salidas', '')]
    for w, q in enumerate(c['r']): f += [*map(r3, q['con']), r3(q['nor'][1]), r3(sum((q['pos'][j] - c['pos'][j]) * up[j] for j in range(3))), round(q['carga'], 1), r3(q['slip']), r3(q['nd']), h[w]]
    return f


def correr(M, R, a, sal):
    sal.mkdir(parents=True, exist_ok=True); t0 = M.ahora(); ep0 = time.time() - (0 if a.simulado else 0); ult, eventos = -1, []
    print('esperando a CSP (Custom AI)…', flush=True)
    while (c := M.estado()) is None or (c['id'] == 0 and c['kmh'] == 0 and not any(c['pos'])):
        if M.ahora() - t0 > a.espera: raise SystemExit('CSP no publicó el estado del auto: ver PLAN_VALIDACION_AC.md §«Si no arranca» (¿ENABLED=1?, ¿la copia es la de preparar_prueba_ac.py?, ¿índice de auto?)')
        M.dormir(.2)
    F = open(sal / 'telemetria.csv', 'w', newline=''); W = csv.writer(F); W.writerow(COL); E = open(sal / 'golpes.jsonl', 'w'); res = []
    vs = [float(q) for q in a.velocidades.split(',')] if not a.solo_medir else [0]
    for ip, vm in enumerate(vs):
        D = Conductor(R, vm or 999)
        if not a.solo_medir:   # cada pasada empieza en el mismo punto: teletransporte propio de Custom AI
            i0 = 12; h = R['y'][i0] + .6; dr = [R['x'][i0 + 4] - R['x'][i0], 0, R['z'][i0 + 4] - R['z'][i0]]; L = math.hypot(dr[0], dr[2]); dr = [q / L for q in dr]
            # la dirección del teletransporte tuvo el signo cambiado en CSP < 0.1.79 (wiki): se comprueba y se corrige
            for sg in (1, -1):
                for _ in range(20): M.controles(0, 1, 0, (R['x'][i0], h, R['z'][i0]), tuple(sg * q for q in dr)); M.dormir(.02)
                for _ in range(80): M.controles(0, 1, 0); M.dormir(.02)
                c = M.estado()
                if c['look'][0] * dr[0] + c['look'][2] * dr[2] > 0: break
            if math.hypot(c['pos'][0] - R['x'][i0], c['pos'][2] - R['z'][i0]) > 8: raise SystemExit(f'el auto no se teletransportó a la largada (está en {c["pos"]})')
        tp = M.ahora(); idp = None; quieto = 0; tl = tp; C = None; tc = -1; fin = 'tiempo'; dmax = 0
        while M.ahora() - tp < a.tope:
            c = M.estado(); t = M.ahora()
            if c['id'] == idp: M.dormir(.001); continue
            idp = c['id']; dt = min(.1, t - tl); tl = t
            if t - tc > .02:
                q = M.charcos(); C = q or C; tc = t
                for g in reversed(((q or {}).get('audio') or {}).get('ultimos') or []):
                    if g['n'] > ult: ult = g['n']; g['epoca_lectura'] = ep0 + t - t0; g['pasada'] = ip; E.write(json.dumps(g) + '\n'); eventos.append(g)
            g_, b_, u_, s, e, vt = D.paso(c, dt)
            if not a.solo_medir: M.controles(g_, b_, u_)
            W.writerow(fila(c, C, {'t': t - t0, 'epoca': ep0 + t - t0, 'pasada': ip, 'vmax': vm, 's': s, 'e': e, 'vt': vt, 'u': u_, 'auto': a.auto})); dmax = max(dmax, abs(e) if s > 30 else 0)
            quieto = quieto + dt if c['kmh'] < 2 and t - tp > 8 else 0
            if s > R['largo_m'] - 25: fin = 'llegó'; break
            if quieto > 12: fin = f'parado en s={s:.0f}'; break
            if abs(e) > 6 and not a.solo_medir: fin = f'fuera de la ruta en s={s:.0f} ({e:.1f} m)'; break
            M.dormir(max(0, 1 / a.hz - (M.ahora() - t)))
        res.append({'pasada': ip, 'vmax': vm, 'fin': fin, 's': round(s), 'dur_s': round(M.ahora() - tp, 1), 'desvio_max_m': round(float(dmax), 2), 'giro_rueda_rad': round(D.giro, 3)}); print(res[-1], flush=True); F.flush()
        if not a.solo_medir:
            for _ in range(60): M.controles(0, 1, 0); M.dormir(.02)
    F.close(); E.close(); (sal / 'corrida.json').write_text(json.dumps({'simulado': bool(a.simulado), 'inicio_epoca': ep0, 'auto': a.auto, 'pasadas': res, 'golpes': len(eventos), 'ruta': str(a.prueba)}, indent=1), encoding='utf8'); return res


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('--prueba', required=True); p.add_argument('--salida', required=True); p.add_argument('--auto', type=int, default=1); p.add_argument('--velocidades', default='25,45,70'); p.add_argument('--hz', type=float, default=100)
    p.add_argument('--espera', type=float, default=240); p.add_argument('--tope', type=float, default=1200); p.add_argument('--solo-medir', action='store_true'); p.add_argument('--simulado', action='store_true'); a = p.parse_args()
    if a.solo_medir: a.auto = 0
    R = json.loads((Path(a.prueba) / 'ruta.json').read_text(encoding='utf8')); sal = Path(a.salida)
    if (sal / 'telemetria.csv').exists(): raise SystemExit(f'{sal} ya tiene una corrida')
    if a.simulado:
        sys.path.insert(0, str(Path(__file__).resolve().parent)); from simulador import MemoriaSim
        M = MemoriaSim(a.prueba, R, a.auto)
    elif os.name != 'nt': raise SystemExit('sólo en Windows con AC abierto (o --simulado)')
    else: M = MemoriaKunos() if a.solo_medir else MemoriaAC(a.auto)
    try: correr(M, R, a, sal)
    finally:
        if a.simulado: M.guardar(sal)
        elif M.ctl: M.controles(0, 1, 0)
