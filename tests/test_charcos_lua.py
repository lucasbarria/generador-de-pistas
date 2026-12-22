"""M4 (15/12/2026): el script de pista de los charcos (src/efectos_agua.js → extension/charcos.lua) se compila y se CORRE con
LuaJIT 2.1 (el motor de CSP) vía `lupa`, con una imitación de las APIs que la sonda P0 encontró en la PC (CSP 0.2.11:
docs/misiones/mision4_2026_12_15/sonda_p0/resultado_pc_2026_12_15.json). Comportamiento, no texto: direcciones por lado de rueda,
solo ruedas en agua, curvas con topes, estado acumulado con 3 autos, persistencia, red, límites del pool y audio.
Esto NO prueba el aspecto en Assetto Corsa (ver docs/misiones/mision4_2026_12_15/IMPLEMENTADO.md, plan de prueba)."""
import json
import math
import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
lupa = pytest.importorskip('lupa')
try:
    from lupa import luajit21 as LJ
except ImportError:  # pragma: no cover
    LJ = pytest.importorskip('lupa.luajit20')
if not shutil.which('node'):
    pytest.skip('sin node', allow_module_level=True)

DT = 1 / 60


def gen(cx, cz, nivel, r, h, tipo=1):
    """charco en coordenadas de AC (X, Z) → descriptor del generador [tipo, x, y, nivel, r, h] (y = −Z)"""
    return [tipo, cx, -cz, nivel, r, h]


def tira(z, x0=50, x1=54, h=0.06, tipo=1, r=0.3, nivel=100.0):
    return [gen(x0 + 0.5 * k, z, nivel, r, h, tipo) for k in range(int((x1 - x0) / 0.5) + 1)]


CHARCOS = tira(0.75)  # solo bajo las ruedas del lado +Z
_CACHE = {}


def _node(fn, charcos):
    k = (fn, json.dumps(charcos))
    if k not in _CACHE:
        js = f"const E=require(process.argv[1]);process.stdout.write(E.{fn}(JSON.parse(process.argv[2]),E.DEF))"
        _CACHE[k] = subprocess.run(['node', '-e', js, str(ROOT / 'src' / 'efectos_agua.js'), k[1]],
                                   capture_output=True, text=True, check=True).stdout
    return _CACHE[k]


def script(charcos):
    return _node('script', charcos)


def hash_js(charcos):
    return _node('hash', charcos)


MOCK = r'''
local cfg, STORE, sinApi = ...
local REG = { log = {}, warn = {}, gotas = 0, capas = 0, capaVals = {}, blend = {}, humo = 0, chispas = 0, eventos = {}, enviados = {}, mmf = nil }
function vec2(x, y) return { x = x, y = y } end
function vec3(x, y, z) return { x = x or 0, y = y or 0, z = z or 0 } end
function vec4(x, y, z, w) return { x = x, y = y, z = z, w = w } end
function rgb(r, g, b) return { r = r, g = g, b = b } end
function rgbm(r, g, b, m) return { r = r, g = g, b = b, mult = m } end
__cfgSection__ = 'SCRIPT_1'
script = {}
ac = { FolderID = { ScriptOrigin = 1024 } }
function ac.log(...) local t = {} for i = 1, select('#', ...) do t[#t + 1] = tostring(select(i, ...)) end REG.log[#REG.log + 1] = table.concat(t, ' ') end
function ac.warn(m) REG.warn[#REG.warn + 1] = m end
function ac.getTrackConfig(sec, k, d) assert(sec == 'SCRIPT_1') local v = cfg[k] if v == nil then return d end return v end
function ac.getFolder(id) assert(id == 1024) return 'C:/AC/content/tracks/pista/extension' end
SIM = { carsCount = 1, fps = 90, isOnlineRace = false, isPaused = false, cameraPosition = vec3(0, 102, 0),
  lightColor = rgb(10, 10, 10), skyColor = rgb(2, 2, 2), lightDirection = vec3(0, 0.8, 0.6) }
CARS = {}
function ac.getSim() return SIM end
function ac.getCar(i) return CARS[i] end
if not sinApi then
  ac.Particles = { SmokeFlags = { FadeIn = 1, DisableCollisions = 256 } }
  function ac.Particles.Smoke(p) local o = {} function o:emit(pos, vel, n) REG.humo = REG.humo + n end return o end
  function ac.Particles.Sparks(p) local o = {} function o:emit(pos, vel, n) REG.chispas = REG.chispas + n end return o end
  render = { BlendMode = { AlphaBlend = 1, BlendMultiply = 5 }, DepthMode = { ReadOnlyLessEqual = 4 } }
  function render.setBlendMode(m) REG.blend[#REG.blend + 1] = m end
  function render.setDepthMode(m) end
  function render.shaderedQuad(p)
    if p.pos then REG.gotas = REG.gotas + 1 assert(p.values.gColor.mult >= 0 and p.width > 0)
    else
      REG.capas = REG.capas + 1
      local v, m = p.values, 1
      for r = 0, 3 do local q = v['gA' .. r] m = math.min(m, q.x, q.y, q.z, q.w) end
      REG.capaVals[#REG.capaVals + 1] = { a = m, y = p.p1.y, x = p.p1.x, z = p.p1.z }
    end
    return true
  end
  ac.storage = setmetatable({}, { __index = function(_, k) return STORE[k] end, __newindex = function(_, k, v) STORE[k] = v end })
  ac.StructItem = { string = function(n) return { s = n } end, key = function(k) return { key = k } end, uint32 = function() return { u = 32 } end }
  function ac.writeMemoryMappedFile(nombre, layout) REG.mmf = { nombre = nombre } return REG.mmf end
  function ac.OnlineEvent(layout, cb) REG.onlineCb = cb REG.layout = layout return function(msg) REG.enviados[#REG.enviados + 1] = { m4hash = msg.m4hash, m4datos = msg.m4datos } return true end end
  function ac.onRelease(cb) REG.release = cb end
  function ac.onSessionStart(cb) REG.sesion = cb end
end
ac.AudioEvent = {}
function ac.AudioEvent.fromFile(p, rev)
  local e = { p = p, volume = 1, pitch = 1, playing = false, starts = 0, stops = 0, disposed = false }
  function e:isValid() return true end
  function e:isPlaying() return self.playing end
  function e:start() self.playing = true self.starts = self.starts + 1 return self end
  function e:stop() self.playing = false self.stops = self.stops + 1 return self end
  function e:setPosition(pos) self.pos = pos return self end
  function e:dispose() self.disposed = true end
  REG.eventos[#REG.eventos + 1] = e
  return e
end
-- auto con rumbo th (rad) en el plano XZ: look = (cos, 0, sin), n = (−sin, 0, cos). Ruedas: 0 adelante +n, 1 adelante −n, 2/3 atrás.
function ponerAuto(i, x, z, th, kmh, y)
  y = y or 100.0
  local lx, lz, nx, nz = math.cos(th), math.sin(th), -math.sin(th), math.cos(th)
  local v = kmh / 3.6
  local c = CARS[i] or {}
  c.position, c.look, c.side, c.up = vec3(x, y + 0.3, z), vec3(lx, 0, lz), vec3(nx, 0, nz), vec3(0, 1, 0)
  c.velocity, c.speedKmh, c.isActive = vec3(lx * v, 0, lz * v), kmh, true
  c.wheels = c.wheels or {}
  for w = 0, 3 do
    local e = (w < 2) and 1.3 or -1.3
    local s = (w % 2 == 0) and 1 or -1
    local wx, wz = x + lx * e + nx * 0.75 * s, z + lz * e + nz * 0.75 * s
    local W = c.wheels[w] or { tyreWidth = 0.2, tyreRadius = 0.3, loadK = 1, waterThickness = 0 }
    W.position, W.contactPoint, W.outside = vec3(wx, y + 0.3, wz), vec3(wx, y - 0.02, wz), vec3(nx * s, 0, nz * s)
    c.wheels[w] = W
  end
  CARS[i] = c
end
return REG
'''


class Pista:
    def __init__(self, cfg=None, charcos=CHARCOS, store=None, sin_api=False, traza=True):
        self.L = LJ.LuaRuntime(unpack_returned_tuples=True)
        self.store = self.L.table_from(dict(store or {}))  # ac.storage: se copia entre corridas (cada corrida = un LuaRuntime)
        self.REG = self.L.execute(MOCK, self.L.table_from(cfg or {}), self.store, sin_api)
        if traza:
            self.L.execute('M4_TRAZA = {}')
        self.L.execute(script(charcos))
        G = self.L.globals()
        self.G, self.script, self.M4, self.SIM = G, G.script, G.M4, G.SIM

    def auto(self, i, x, z=0.0, th=0.0, kmh=60.0):
        self.G.ponerAuto(i, x, z, th, kmh)

    def paso(self, dibujar=True):
        self.script.update(DT)
        if dibujar:
            self.script.draw3D()

    def traza(self):
        T = self.G.M4_TRAZA
        return [T[i + 1] for i in range(len(T))] if T else []

    def limpiar_traza(self):
        self.L.execute('M4_TRAZA = {}')

    def pasada(self, kmh, x0=40.0, x1=70.0, z=0.0, th=0.0, i=0):
        """auto i en línea recta con rumbo th, desde x0 hasta x1 (distancia sobre el rumbo), corrido z hacia el costado"""
        v, s = kmh / 3.6, x0
        lx, lz, nx, nz = math.cos(th), math.sin(th), -math.sin(th), math.cos(th)
        while s < x1:
            self.auto(i, s * lx + z * nx, s * lz + z * nz, th, kmh)
            self.paso()
            s += v * DT

    def guardado(self):
        return {k: v for k, v in self.store.items()}

    def logs(self):
        return [self.REG.log[i + 1] for i in range(len(self.REG.log))]

    def eventos(self):
        return [self.REG.eventos[i + 1] for i in range(len(self.REG.eventos))]

    def celda(self, x, z):
        return self.M4.celda(x, z)


def test_compila_en_luajit_y_registra_la_carga():
    L = LJ.LuaRuntime()
    assert L.eval('function(s) local f, e = loadstring(s) return f ~= nil, e end')(script(CHARCOS))[0]
    p = Pista()
    h = hash_js(CHARCOS)
    assert re.fullmatch(r'[0-9a-f]{8}', h)
    assert any('cargado: 9 puntos de charco' in s and 'hash ' + h in s and 'memoria compartida true' in s for s in p.logs()), p.logs()


def test_solo_las_ruedas_en_agua_salpican_hacia_su_lado_y_atras_con_cualquier_rumbo():
    v = 60 / 3.6
    for th in (0.0, math.pi / 2, 2.4):
        lx, lz, nx, nz = math.cos(th), math.sin(th), -math.sin(th), math.cos(th)
        ch = [gen(s * lx + 0.75 * nx, s * lz + 0.75 * nz, 100.0, 0.3, 0.06) for s in [50 + 0.5 * k for k in range(9)]]
        p = Pista(charcos=ch)
        p.pasada(60, th=th)
        T = p.traza()
        assert len(T) > 40, len(T)
        for d in T:
            assert d.cx * nx + d.cz * nz > 0, 'solo las ruedas del lado +n (las que pisan el agua)'
            assert (d.x - d.cx) * nx + (d.z - d.cz) * nz > 0.1, 'nace afuera de la cubierta'
            assert d.vx * nx + d.vz * nz > 0, 'sale hacia afuera'
            assert (d.vx - lx * v) * lx + (d.vz - lz * v) * lz < 0, 'hacia atrás respecto del auto'
            assert d.vy > 0
        lat = [d.vx * nx + d.vz * nz for d in T]
        assert max(lat) > 1.6 * min(lat), 'abanico irregular'


def test_delanteras_primero_y_traseras_mas_hacia_atras_con_tres_tamanos():
    p = Pista()
    p.pasada(70)
    T = p.traza()
    del_ = [d for d in T if not d.trasera]
    tra = [d for d in T if d.trasera]
    assert del_ and tra
    assert not T[0].trasera, 'la primera expulsión es de la rueda delantera'
    v = 70 / 3.6
    atras = lambda L: sum(v * 0.3 - d.vx for d in L) / len(L)
    assert atras(tra) > atras(del_)
    assert {d.cls for d in T} == {1, 2, 3}


def _medir(kmh, h=0.06):
    q = Pista(charcos=tira(0.75, h=h))
    q.pasada(kmh)
    T = q.traza()
    return len(T), sum(d.vz for d in T) / max(1, len(T)), sum(d.vy for d in T) / max(1, len(T))


def test_curvas_de_velocidad_y_profundidad_crecen_con_topes():
    C = Pista().M4.curvas
    vs = [0, 3, 8, 15, 25, 40, 80, 200]
    lat = [C.lat(C.vel(v), 1) for v in vs]
    assert all(b >= a for a, b in zip(lat, lat[1:])) and lat[-1] <= 6.0001
    assert max(C.arriba(C.vel(v), 9) for v in vs) <= 3.2001
    assert max(C.atras(v, True) for v in vs) <= 3.5 * 1.25 + 1e-6
    assert C.prof(0.5) == pytest.approx(1.6) and C.prof(0.0005) == pytest.approx(0.12)
    assert C.cantidad(C.vel(500), C.prof(1)) <= 9.0001
    n20, l20, _ = _medir(20)
    n60, l60, _ = _medir(60)
    n120, l120, _ = _medir(120)
    n300, l300, _ = _medir(300)
    assert l20 < l60 < l120 and l300 < 6.0 * 1.15 * 1.15 + 0.3 * 300 / 3.6
    # gotas por segundo mojado: crecen con la velocidad
    assert n120 * 120 > 1.5 * n20 * 20 and n20 > 0
    nb, lb, ub = _medir(60, h=0.008)
    nh, lh, uh = _medir(60, h=0.08)
    assert nh > 1.5 * nb and uh > 1.2 * ub and lh > lb, ((nb, lb, ub), (nh, lh, uh))
    quieto = Pista()
    for _ in range(60):
        quieto.auto(0, 52 - 1.3, kmh=5)
        quieto.paso()
    assert quieto.traza() == [], 'casi parado (< 8 km/h) no salpica'


def test_estado_acumulado_entre_tres_autos_no_lineal_y_compartido():
    p = Pista(charcos=tira(0.75) + tira(4.0))  # segunda tira a 4 m del recorrido: nadie la pisa
    p.SIM.carsCount = 3
    agua, salp, barro = [], [], []
    for i in range(3):
        for j in range(3):
            p.auto(j, -200.0 - 20 * j, kmh=0)  # los otros, lejos y quietos
        p.limpiar_traza()
        p.pasada(60, i=i)
        p.auto(i, 300.0, kmh=0)
        c = p.celda(52.0, 0.75)
        assert c is not None
        agua.append(p.M4.agua(c))
        barro.append(p.M4.barro(c))
        salp.append(len(p.traza()))
    assert 1 > agua[0] > agua[1] > agua[2] > 0, agua
    assert (1 - agua[0]) > (agua[0] - agua[1]) > (agua[1] - agua[2]), ('cada pasada saca menos agua (no lineal)', agua)
    assert 0 < barro[0] < barro[1] < barro[2] < 1
    assert salp[2] < salp[0], ('el tercer auto encuentra menos agua y salpica menos', salp)
    afuera = p.celda(52.0, 0.75 + 0.45)
    assert afuera is not None and p.M4.lateral(afuera) > 0, 'agua corrida hacia afuera de la rueda'
    assert p.celda(52.0, 4.0) is None, 'la tira que nadie pisó sigue intacta'


def test_una_rueda_casi_quieta_no_cuenta_pasadas_por_cuadro():
    p = Pista()
    for _ in range(3):
        p.auto(0, 52 - 1.3, kmh=3)
        p.paso()
    c = p.celda(52, 0.75)
    t0 = p.M4.transito(c)
    for _ in range(300):
        p.auto(0, 52 - 1.3, kmh=3)
        p.paso()
    assert t0 > 0 and p.M4.transito(c) == t0


def test_persistencia_etapa_persistente_y_restablecer():
    h = hash_js(CHARCOS)
    clave = 'm4e_' + h
    p = Pista()
    p.pasada(60)
    p.REG.release()
    assert p.store[clave] is None, 'modo etapa: nada en disco'
    assert p.celda(52, 0.75) is not None
    p.REG.sesion(0, True)
    assert p.celda(52, 0.75) is None, 'sesión reiniciada en modo etapa: pista intacta'
    q = Pista({'persistencia': 1})
    q.pasada(60)
    q.REG.release()
    s = q.store[clave]
    assert s and s.startswith('M4E1|9|') and (len(s) - len('M4E1|9|')) % 18 == 0
    a0 = q.M4.agua(q.celda(52, 0.75))
    r = Pista({'persistencia': 1}, store=q.guardado())
    c = r.celda(52, 0.75)
    assert c is not None and abs(r.M4.agua(c) - a0) < 1 / 255 + 1e-9 and r.M4.per.cargadas > 0
    z = Pista({'persistencia': 1, 'restablecer': 1}, store=q.guardado())
    assert z.celda(52, 0.75) is None and z.store[clave] == ''
    otra = tira(0.75, h=0.05)
    assert hash_js(otra) != h
    w = Pista({'persistencia': 1}, charcos=otra, store=r.guardado())
    assert w.celda(52, 0.75) is None, 'otra tabla de charcos no hereda el estado'
    g = Pista({'persistencia': 1})
    g.pasada(60)
    for _ in range(int(31 / DT)):
        g.paso(dibujar=False)
    assert g.store[clave] and g.M4.per.motivo == 'cada 30 s'


def test_pool_de_particulas_con_limite_fijo_y_sin_fugas():
    ancho = [gen(40 + 0.5 * i, -6 + 0.5 * j, 100.0, 0.4, 0.12) for i in range(60) for j in range(25)]
    p = Pista(charcos=ancho, traza=False)
    n = 12
    p.SIM.carsCount = n
    maxg = p.M4.maxg
    assert maxg == 160
    pico = 0
    for k in range(90):
        for i in range(n):
            p.auto(i, 42 + k * (200 / 3.6) * DT, z=-5 + i, kmh=200)
        p.paso()
        pico = max(pico, p.M4.vivas())
        assert p.M4.vivas() <= maxg
    assert pico == maxg and p.M4.estad.descartadas > 0
    for i in range(n):
        p.auto(i, 500, z=i, kmh=0)
    for _ in range(int(2 / DT)):
        p.paso()
    assert p.M4.vivas() == 0, 'las gotas mueren (vida o suelo) y vuelven al pool'
    assert Pista({'cantidad': 2}, traza=False).M4.maxg == 320 and Pista({'cantidad': 0.25}, traza=False).M4.maxg == 40


def test_audio_un_golpe_por_auto_no_por_rueda_y_corte_al_salir():
    ancho = [gen(50 + 0.5 * i, -1 + 0.5 * j, 100.0, 0.4, 0.06) for i in range(9) for j in range(5)]
    p = Pista(charcos=ancho)
    loops = [e for e in p.eventos() if e.p.loop]
    assert len(loops) == 3 and all(e.volume == 0 for e in loops)
    for k in range(40):
        p.auto(0, 46 + k * (60 / 3.6) * DT, kmh=60)
        p.paso()
    golpes = [e for e in p.eventos() if not e.p.loop]
    assert len(golpes) == 1, 'las 4 ruedas en el agua: un solo golpe'
    assert re.search(r'/sfx/agua_golpe_[123]\.wav$', golpes[0].p.filename)
    sonando = [e for e in loops if e.playing]
    assert len(sonando) == 1 and sonando[0].volume > 0.1
    for k in range(int(0.3 / DT)):
        p.auto(0, 80 + k * 0.3, kmh=60)
        p.paso()
    assert not any(e.playing for e in loops), 'el loop se corta antes de 0,3 s fuera del agua'
    q = Pista(charcos=ancho)
    q.SIM.carsCount = 6
    for k in range(30):
        for i in range(6):
            q.auto(i, 47 + k * (40 / 3.6) * DT + 0.2 * i, z=-0.3 + 0.12 * i, kmh=40)
        q.paso()
        assert len(q.M4.golpes) <= 4
        assert sum(1 for e in q.eventos() if e.p.loop and e.playing) <= 3


def test_diagnostico_en_memoria_compartida():
    p = Pista()
    p.pasada(60, x1=53)
    for _ in range(40):
        p.paso()
    mmf = p.REG.mmf
    assert mmf.nombre == 'AcTools.CSP.Limited.GenPistas.M4Charcos'
    D = json.loads(mmf.texto)
    assert D['v'] == 'm4-charcos-1' and D['hash'] == hash_js(CHARCOS) and D['fps'] == 90
    assert D['celdas'] > 0 and D['pool'] == 160 and 'vivas' in D and D['part']['emitidas'] > 0
    assert len(D['contactos']) == 1 and len(D['contactos'][0]['h']) == 4
    assert D['charcos'] and D['charcos'][0]['agua'] < 1 and D['charcos'][0]['tipo'] == 1
    assert Pista({'diagnostico': 0}).REG.mmf is None


def test_capa_visual_en_vivo_solo_cerca_y_multiplicando():
    p = Pista()
    p.SIM.cameraPosition = p.G.vec3(52, 102, 0)
    p.pasada(60)
    p.REG.capas = 0
    p.script.draw3D()
    assert p.REG.capas > 0
    vals = [p.REG.capaVals[i + 1] for i in range(len(p.REG.capaVals))]
    assert min(v.a for v in vals) < 0.95, 'agua desplazada en la capa'
    assert all(abs(v.y - 100.004) < 1e-6 for v in vals), 'al nivel del agua (+4 mm), sin geometría nueva'
    B = [p.REG.blend[i + 1] for i in range(len(p.REG.blend))]
    assert 5 in B and B[-1] == 1, 'multiplica y vuelve a mezcla alfa'
    p.SIM.cameraPosition = p.G.vec3(300, 102, 0)
    p.REG.capas = 0
    p.script.draw3D()
    assert p.REG.capas == 0, 'lejos de la cámara no se dibuja'


def test_red_experimental_eventos_compactos_y_sin_doble_conteo():
    h = hash_js(CHARCOS)
    a = Pista({'red': 1})
    a.SIM.isOnlineRace = True
    a.pasada(60)
    for _ in range(30):
        a.paso()
    env = [a.REG.enviados[i + 1] for i in range(len(a.REG.enviados))]
    assert env and all(e.m4hash == int(h, 16) and len(e.m4datos) <= 156 and len(e.m4datos) % 13 == 0 for e in env)
    b = Pista({'red': 1})
    b.SIM.isOnlineRace = True
    sender = b.L.table_from({'index': 2})
    for e in env:
        b.REG.onlineCb(sender, b.L.table_from({'m4hash': e.m4hash, 'm4datos': e.m4datos}))
    c = b.celda(52, 0.75)
    assert c is not None and abs(b.M4.agua(c) - a.M4.agua(a.celda(52, 0.75))) < 0.01
    n0 = b.M4.red.aplicados
    assert n0 > 0
    b.REG.onlineCb(b.L.table_from({'index': 0}), b.L.table_from({'m4hash': env[0].m4hash, 'm4datos': env[0].m4datos}))
    b.REG.onlineCb(sender, b.L.table_from({'m4hash': 1, 'm4datos': env[0].m4datos}))
    assert b.M4.red.aplicados == n0, 'propios y de otra pista: ignorados'
    b.SIM.carsCount = 3
    a2 = b.M4.agua(c)
    b.auto(0, -300, kmh=0)
    b.auto(1, -320, kmh=0)
    b.pasada(60, i=2)
    assert b.M4.agua(c) == a2, 'el auto remoto que anuncia por red no se cuenta dos veces'
    s = Pista()
    s.SIM.isOnlineRace = True
    s.pasada(60)
    assert s.REG.onlineCb is None and len(s.REG.enviados) == 0, 'sin red por defecto'


def test_lluvia_de_rainfx_salpica_sin_cambiar_el_estado():
    p = Pista(charcos=[gen(500, 500, 100, 0.3, 0.05)])
    for k in range(60):
        p.auto(0, 40 + k * (60 / 3.6) * DT, kmh=60)
        for w in range(4):
            p.G.CARS[0].wheels[w].waterThickness = 0.003
        p.paso()
    assert len(p.traza()) > 0 and p.M4.nc() == 0


def test_opciones_apagadas_y_sin_api():
    p = Pista({'salpicaduras': 0, 'sonido': 0, 'degradacion': 0, 'diagnostico': 0})
    p.pasada(60)
    assert p.traza() == [] and len(p.eventos()) == 0 and p.M4.nc() == 0 and p.REG.gotas == 0 and p.logs() == []
    q = Pista(sin_api=True)
    q.pasada(60)
    assert q.M4.nc() > 0
    r = Pista({'gotasPropias': 0})
    r.pasada(60)
    assert r.M4.modoGotas() == 'chispas' and r.REG.chispas > 0 and r.REG.gotas == 0


def test_usa_solo_api_de_csp_verificada():
    src = subprocess.run(['node', '-e', "process.stdout.write(require(process.argv[1]).LUA)", str(ROOT / 'src' / 'efectos_agua.js')],
                         capture_output=True, text=True, check=True).stdout
    usados = set(re.findall(r'\b(?:ac|render)\.[A-Za-z0-9_.]+', src))
    # sonda P0 en la PC (resultado_pc_2026_12_15.json: apis) + SDK acc-lua-sdk (APIS_CSP_VERIFICADAS.md)
    ok = {'ac.getCar', 'ac.getSim', 'ac.log', 'ac.warn', 'ac.getTrackConfig', 'ac.getFolder', 'ac.FolderID.ScriptOrigin',
          'ac.Particles.Smoke', 'ac.Particles.Sparks', 'ac.Particles.SmokeFlags.DisableCollisions', 'ac.AudioEvent.fromFile',
          'ac.storage', 'ac.writeMemoryMappedFile', 'ac.StructItem.string', 'ac.StructItem.key', 'ac.StructItem.uint32',
          'ac.OnlineEvent', 'ac.onRelease', 'ac.onSessionStart', 'render.shaderedQuad', 'render.setBlendMode', 'render.setDepthMode',
          'render.BlendMode.BlendMultiply', 'render.BlendMode.AlphaBlend', 'render.DepthMode.ReadOnlyLessEqual'}
    assert usados <= ok, usados - ok


def test_lector_externo_del_diagnostico(tmp_path):
    if not (Path(__file__).resolve().parents[1] / 'docs/misiones/mision4_2026_12_15/leer_diag_m4.py').exists():
        pytest.skip('lector de diagnóstico de M4 no versionado')
    p = Pista()
    p.pasada(60, x1=56)
    for _ in range(40):
        p.paso()
    mem = tmp_path / 'mem.bin'
    mem.write_bytes(p.REG.mmf.texto.encode('utf-8') + b'\0')
    out = tmp_path / 'diag.json'
    import os
    env = dict(os.environ, M4_SIM_FILE=str(mem))
    r = subprocess.run([shutil.which('python3') or 'python3', str(ROOT / 'docs' / 'misiones' / 'mision4_2026_12_15' / 'leer_diag_m4.py'),
                        '--salida', str(out), '--segundos', '0.6', '--intervalo', '0.1'], env=env, capture_output=True, text=True, timeout=30)
    assert r.returncode == 0, r.stderr
    R = json.loads(out.read_text(encoding='utf-8'))
    assert R['estado'] == 'ok' and R['serie'] and R['serie'][0]['celdas'] > 0 and R['serie'][0]['aguaMin'] < 1


# ---------- MODO DEMO (solo ext_config: demoKmh / demoPasadaSeg) ----------
def _quieto_en_charco(p, segundos):
    """auto 0 parado (speedKmh 0) con las ruedas del lado +Z (0 y 2) sobre la tira de agua y las del lado −Z en seco"""
    for _ in range(int(round(segundos / DT))):
        p.auto(0, 52.0, kmh=0)
        p.paso()


def test_demo_rueda_en_agua_salpica_hacia_su_lado_y_las_pasadas_se_acumulan():
    p = Pista({'demoKmh': 60, 'demoPasadaSeg': 2})
    p.SIM.cameraPosition = p.G.vec3(52, 102, 0)
    _quieto_en_charco(p, 1.0)
    T = p.traza()
    assert len(T) > 20, len(T)
    for d in T:
        assert d.cz > 0, 'solo las ruedas del lado +Z (en agua) salpican'
        assert d.vz > 0, 'hacia su lado (afuera)'
        assert d.vx < 60 / 3.6, 'hacia atrás respecto de la velocidad virtual'
    assert sum(d.vx for d in T) / len(T) < 60 / 3.6 * 0.3
    assert any('MODO DEMO' in s for s in p.logs())
    c = p.celda(52.0 + 1.3, 0.75)
    assert c is not None
    serie = {}
    for objetivo in (1, 3, 5, 10):
        while p.M4.demo().pasadas < objetivo:
            _quieto_en_charco(p, 0.5)
        serie[objetivo] = (p.M4.pasadas(c), p.M4.agua(c), p.M4.barro(c))
    assert [serie[k][0] for k in (1, 3, 5, 10)] == [1, 3, 5, 10], serie
    ag = [serie[k][1] for k in (1, 3, 5, 10)]
    ba = [serie[k][2] for k in (1, 3, 5, 10)]
    assert 1 > ag[0] > ag[1] > ag[2] > ag[3] > 0 and 0 < ba[0] < ba[1] < ba[2] < ba[3] < 1, (ag, ba)
    assert p.celda(52.0 + 1.3, -0.75) is None, 'las ruedas en seco no cuentan pasadas'
    # ~20 s → 10 pasadas (cada 2 s, la primera al empezar)
    q = Pista({'demoKmh': 60, 'demoPasadaSeg': 2})
    _quieto_en_charco(q, 19.0)
    assert q.M4.demo().pasadas == 10
    for _ in range(40):
        p.paso()
    D = json.loads(p.REG.mmf.texto)
    assert D['demo']['activo'] is True and D['demo']['kmh'] == 60 and D['demo']['pasadas'] >= 10
    ch = D['charcos'][0]
    assert ch['pasadas'] >= 10 and ch['agua'] < 1 and ch['barro'] > 0 and ch['aguaMin'] < ch['agua'] + 1e-9
    assert any(e.playing for e in p.eventos()), 'audio con la velocidad virtual'


def test_sin_demo_nada_cambia():
    a = Pista()
    b = Pista({'demoKmh': 0, 'demoPasadaSeg': 2})
    for p in (a, b):
        p.SIM.cameraPosition = p.G.vec3(52, 102, 0)
        _quieto_en_charco(p, 3.0)
        p.pasada(60)
        for _ in range(40):
            p.paso()
    assert a.M4.demo() is None and b.M4.demo() is None
    assert [(d.x, d.vz) for d in a.traza()] == [(d.x, d.vz) for d in b.traza()]
    assert a.M4.nc() == b.M4.nc() and a.REG.mmf.texto == b.REG.mmf.texto
    D = json.loads(b.REG.mmf.texto)
    assert 'demo' not in D and 'pasadas' not in D['charcos'][0]
    q = Pista()
    _quieto_en_charco(q, 3.0)
    assert q.traza() == [], 'parado sin demo: sin salpicaduras'


# ---------- M4-VIS (evidencia en AC 15/12: gotas blancas, nube de «rocío» hacia adelante en demo) ----------
def _colores_vivos(p):
    GX, GY, GZ, GVX, GVY, GVZ, GVIDA, GCLS, R, G, B, A, E = p.M4.gotas()
    return [(R[i], G[i], B[i], A[i], E[i]) for i in range(1, p.M4.maxg + 1) if GVIDA[i] > 0]


def _lum(c):
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def test_vis_color_de_las_gotas_segun_el_tipo_de_charco_nunca_blanco_ni_opaco():
    barro = Pista()  # tipo 1 = surco del barro
    barro.pasada(60, x1=53)
    cb = _colores_vivos(barro)
    pozo = Pista(charcos=tira(0.75, tipo=4))  # el de la prueba en AC
    pozo.pasada(60, x1=53)
    cp = _colores_vivos(pozo)
    limpia = Pista(charcos=[gen(500, 500, 100, 0.3, 0.05)])  # agua de lluvia de RainFX = agua limpia
    for k in range(30):
        limpia.auto(0, 40 + k * (60 / 3.6) * DT, kmh=60)
        for w in range(4):
            limpia.G.CARS[0].wheels[w].waterThickness = 0.003
        limpia.paso()
    cl = _colores_vivos(limpia)
    assert cb and cp and cl
    for c in cb + cp:  # agua sucia: terrosa (r > g > b), oscura, semitransparente, brillo leve
        assert _lum(c) < 0.42 and c[0] > c[1] > c[2] and c[0] - c[2] > 0.1, c
        assert 0.3 < c[3] < 0.8 and c[4] <= 0.05, c
    for c in cl:  # agua limpia: casi neutra, oscura y muy translúcida (nunca blanca)
        assert _lum(c) < 0.4 and max(c[:3]) - min(c[:3]) < 0.05 and c[3] < 0.35, c
    assert sum(map(_lum, cb)) / len(cb) < sum(map(_lum, cl)) / len(cl) + 0.05
    assert sum(c[3] for c in cb) / len(cb) > sum(c[3] for c in cl) / len(cl) + 0.2, 'barro más opaco que agua limpia'
    # el shader se ilumina con la luz de la escena (no emisivo) y aplica la niebla
    src = subprocess.run(['node', '-e', "process.stdout.write(require(process.argv[1]).LUA)", str(ROOT / 'src' / 'efectos_agua.js')],
                         capture_output=True, text=True, check=True).stdout
    sh = src[src.index('local SH_GOTA'):src.index('local SH_CAPA')]
    assert 'gAmbientColor' in sh and 'gLightColor' in sh and 'ApplyFog' in sh and 'gLuz' not in sh


def test_vis_sin_rocio_a_velocidad_normal_y_con_tope_bajo_a_alta_velocidad():
    for kmh in (40, 60, 90):
        p = Pista(charcos=tira(0.75, h=0.1, x1=60))
        p.pasada(kmh, x1=62)
        assert p.REG.humo == 0 and p.M4.estad.rocio == 0, kmh
    d = Pista({'demoKmh': 60})
    d.SIM.cameraPosition = d.G.vec3(52, 102, 0)
    _quieto_en_charco(d, 3.0)
    assert d.REG.humo == 0, 'demo a 60 km/h: sin nube'
    p = Pista(charcos=tira(0.75, h=0.1, x0=40, x1=80))
    v, t = 140 / 3.6, 0.0
    p.pasada(140, x0=38, x1=82)
    t = (82 - 38) / v
    assert 0 < p.REG.humo <= p.M4.rocioTope * (t + 1), (p.REG.humo, t)


def test_vis_demo_sin_herencia_y_en_marcha_relativo_al_auto_atras_y_afuera():
    d = Pista({'demoKmh': 60})
    d.SIM.cameraPosition = d.G.vec3(52, 102, 0)
    _quieto_en_charco(d, 2.0)
    T = d.traza()
    assert len(T) > 20
    for g in T:  # look = +X, afuera = +Z: el auto está quieto, las gotas no van hacia adelante
        assert g.vx < 0 and g.vz > 0, (g.vx, g.vz)
    for th in (0.0, 1.1, -2.5):
        lx, lz, nx, nz = math.cos(th), math.sin(th), -math.sin(th), math.cos(th)
        ch = [gen(s * lx + 0.75 * nx, s * lz + 0.75 * nz, 100.0, 0.3, 0.06) for s in [50 + 0.5 * k for k in range(9)]]
        p = Pista(charcos=ch)
        p.pasada(70, th=th)
        v = 70 / 3.6
        T = p.traza()
        assert T and {g.trasera for g in T} == {False, True}
        for g in T:
            rx, rz = g.vx - lx * v, g.vz - lz * v  # velocidad relativa al auto
            assert rx * lx + rz * lz < -0.5 * v, 'hacia atrás del auto'
            assert rx * nx + rz * nz > 0, 'al lado de la rueda (afuera)'
            assert (g.vx * lx + g.vz * lz) < 0.31 * v, 'hereda a lo sumo 0,3 de la velocidad del auto'
