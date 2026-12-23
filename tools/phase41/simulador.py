"""PHASE41-B: reemplazo de AC para ensayar las herramientas en la nube (conducir_ac.py --simulado). Auto de juguete (bicicleta cinemática + 4 resortes)
sobre la malla física REAL del KN5 y extension/charcos.lua REAL corriendo en LuaJIT con ac.* imitado. Mezcla lo que el script pide sonar en
audio.wav. NO es evidencia de física, sonido ni aspecto en AC."""
import json
import math
import re
import sys
import time
import wave
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from kn5_fisica import Suelo, clave_de, leer_kn5, leer_surfaces  # noqa: E402

RAIZ = Path(__file__).resolve().parents[2]
MOCK = re.search(r"MOCK = r'''(.*?)'''", (RAIZ / 'tests' / 'test_charcos_lua.py').read_text(encoding='utf8'), re.S).group(1)
SR = 32000
BAT, TRO, RAD, MASA = 2.5, .75, .3, 1200.0


class MemoriaSim:
    def __init__(self, prueba, R, auto):
        from lupa import luajit21 as LJ
        d = Path(prueba) / R['pista']; S = leer_surfaces((d / R['layout'] / 'data' / 'surfaces.ini').read_text(encoding='utf8')); self.S = S
        ms = [m for f in sorted(d.glob('*.kn5')) for m in leer_kn5(f.read_bytes())]
        self.suelo = Suelo([(clave_de(m[0], S), m[2], m[3]) for m in ms if clave_de(m[0], S) not in (None, 'WALL')])
        self.R, self.auto, self.t, self.dt, self.n = R, auto, 0.0, 1 / 100, 0
        self.x, self.z, self.r, self.v, self.d = R['x'][12], R['z'][12], 0.0, 0.0, 0.0; self.u = (0, 1, 0); self.y = R['y'][12] + .5; self.vy = 0.0
        self.sus = [0.0] * 4; self.tele = None; self.con = [('', 0)] * 4; self._girar(12)
        ext = (d / 'extension' / 'ext_config.ini').read_text(encoding='utf8'); cfg = {k: float(v) for k, v in re.findall(r'(?m)^(\w+) = (-?[\d.]+)\s*$', ext.split('SCRIPT = charcos.lua')[1].split('[')[0])}
        self.L = LJ.LuaRuntime(unpack_returned_tuples=True); self.REG = self.L.execute(MOCK, self.L.table_from(cfg), self.L.table_from({}), False)
        self.L.execute('function ac.AudioEvent.fromFile(p) local e = { p = p, volume = 1, pitch = 1, playing = false, n = 0 } function e:isPlaying() return self.playing end function e:start() self.playing = true self.n = self.n + 1 self.ini = true return self end function e:stop() self.playing = false return self end function e:seek(t) self.sk = t end function e:setPosition(p) return self end function e:dispose() self.playing = false end EV[#EV + 1] = e return e end'.replace('function ac', 'EV = {} function ac', 1))
        self.L.execute((d / 'extension' / 'charcos.lua').read_text(encoding='utf8')); self.G = self.L.globals(); self.G.SIM.carsCount = auto + 1
        self.sfx = {}; self.voz = {}; self.mix = [np.zeros(0, np.float32)]; self.dir = d / 'extension' / 'sfx'; self.ep = time.time()

    def _girar(self, i): self.r = math.atan2(self.R['z'][i + 3] - self.R['z'][i], self.R['x'][i + 3] - self.R['x'][i])
    def ahora(self): return self.t
    def controles(self, g, b, u, tele=None, direc=None):
        self.u = (g, b, u)
        if tele: self.x, self.z, self.v, self.y, self.vy, self.r = tele[0], tele[2], 0.0, tele[1], 0.0, math.atan2(direc[2], direc[0])
    def dormir(self, s):
        for _ in range(max(1, round(s / self.dt))): self._paso()

    def _paso(self):
        g, b, u = self.u; dt = self.dt; self.t += dt; self.n += 1; self.d += max(-2 * dt, min(2 * dt, u * .6 - self.d))
        fr = sum(float(self.S.get(k, {}).get('DAMPING', 0) or 0) for k, _ in self.con); mu = np.mean([float(self.S.get(k, {}).get('FRICTION', 1) or 1) for k, _ in self.con])
        self.v = max(0, self.v + dt * (min(4.2 * g, 14 / max(self.v, 3) * 8 * g) - 9 * mu * b * (self.v > .05) - .15 - .0006 * self.v ** 2 - fr * self.v)); self.r += dt * self.v * math.tan(self.d) / BAT   # +volante = derecha: rumbo crece en XZ (Z al sur)
        fx, fz = math.cos(self.r), math.sin(self.r); self.x += self.v * fx * dt; self.z += self.v * fz * dt
        self.W, F = [], 0.0
        for w in range(4):
            e, l = (BAT / 2 if w < 2 else -BAT / 2), (TRO if w % 2 == 0 else -TRO); px, pz = self.x + fx * e + fz * l, self.z + fz * e - fx * l
            q = self.suelo.golpes(px, pz); q = [k for k in q if k[0] < self.y + 1.5]; cy, k = (q[0][0], q[0][1]) if q else (-1e3, ''); com = max(0, cy + RAD + .18 - self.y); ca = max(0, 42000 * com - (3500 * (self.vy) if com else 0)); F += ca
            self.W.append((px, min(self.y - .18 + com, self.y + .1), pz, cy, ca)); self.con[w] = (k, cy)
        self.vy += dt * (F / MASA - 9.81); self.vy *= 1 - 2 * dt; self.y += self.vy * dt
        G = self.G; G.ponerAuto(self.auto, self.x, self.z, self.r, self.v * 3.6, self.y - .3); c = G.CARS[self.auto]
        for w, (px, py, pz, cy, ca) in enumerate(self.W):
            q = c.wheels[w]; q.position.x, q.position.y, q.position.z = px, py, pz; q.contactPoint.x, q.contactPoint.y, q.contactPoint.z = px, cy, pz; q.loadK = ca / (MASA * 2.45)
        for i in range(self.auto): G.ponerAuto(i, -9e3, -9e3, 0, 0)
        G.SIM.cameraPosition = G.vec3(self.x - fx * 4, self.y + 1.5, self.z - fz * 4); G.script.update(dt); self._mezclar()

    def _mezclar(self):
        m = round(SR * self.dt); o = np.zeros(m, np.float32); E = self.G.EV
        for i in range(1, len(E) + 1):
            e = E[i]
            if not e.playing: self.voz.pop(i, None); continue
            n = Path(e.p.filename).name
            if n not in self.sfx:
                w = wave.open(str(self.dir / n)); self.sfx[n] = np.r_[np.frombuffer(w.readframes(w.getnframes()), '<i2') / 32768.0, 0].astype(np.float32)
            a = self.sfx[n]; L = len(a) - 1; V = self.voz.setdefault(i, [0.0, float(e.volume)])
            if e.sk is not None: V[0] = float(e.sk) * SR; e.sk = None
            p = V[0] + np.arange(m) * float(e.pitch)
            if e.p.loop: p = p % L
            elif p[0] >= L: e.playing = False; continue
            p = np.minimum(p, L - 1e-3); k = p.astype(int); f = p - k; o += (a[k] * (1 - f) + a[np.minimum(k + 1, L)] * f) * np.linspace(V[1], float(e.volume), m); V[0] = p[-1] + float(e.pitch); V[1] = float(e.volume)
        self.mix.append(o.astype(np.float32))

    def estado(self):
        fx, fz = math.cos(self.r), math.sin(self.r)
        if not hasattr(self, 'W'): self._paso()
        a = self.r + self.d; z = (0.0, 0.0, 0.0); r = [{'pos': (px, py, pz), 'con': (px, cy, pz), 'nor': (0, 1, 0), 'look': (math.cos(a), 0, math.sin(a)) if w < 2 else (fx, 0, fz), 'carga': ca, 'slip': 0.0, 'nd': 0.0} for w, (px, py, pz, cy, ca) in enumerate(self.W)]
        return {'id': self.n + 1, 'gas': self.u[0], 'freno': self.u[1], 'marcha': 2, 'kmh': self.v * 3.6, 'acc': z, 'look': (fx, 0, fz), 'up': (0, 1, 0), 'pos': (self.x, self.y, self.z), 'r': r, 'hondura_choque': 0.0, 'choques': 0, 'validas': 15}

    def charcos(self):
        m = self.REG.mmf
        return json.loads(m.texto) if m and m.texto else None

    def guardar(self, sal):
        x = np.concatenate(self.mix); w = wave.open(str(Path(sal) / 'audio.wav'), 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(x * .7, -1, 1) * 32767).astype('<i2').tobytes()); w.close()
        c = json.loads((Path(sal) / 'corrida.json').read_text()) if (Path(sal) / 'corrida.json').exists() else {}; (Path(sal) / 'audio.json').write_text(json.dumps({'inicio_epoca': c.get('inicio_epoca', self.ep), 'sr': SR, 'simulado': True}))
