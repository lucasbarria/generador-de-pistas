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


def _node(fn, charcos, extra='{}'):
    k = (fn, json.dumps(charcos), extra)
    if k not in _CACHE:
        js = f"const E=require(process.argv[1]);process.stdout.write(E.{fn}(JSON.parse(process.argv[2]),{{...E.DEF,...{extra}}}))"
        _CACHE[k] = subprocess.run(['node', '-e', js, str(ROOT / 'src' / 'efectos_agua.js'), k[1]],
                                   capture_output=True, text=True, check=True).stdout
    return _CACHE[k]


def script(charcos, fondo_real=False):
    return _node('script', charcos, '{fondoReal:true}' if fondo_real else '{}')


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
    def __init__(self, cfg=None, charcos=CHARCOS, store=None, sin_api=False, traza=True, fondo_real=False):
        self.L = LJ.LuaRuntime(unpack_returned_tuples=True)
        self.store = self.L.table_from(dict(store or {}))  # ac.storage: se copia entre corridas (cada corrida = un LuaRuntime)
        self.REG = self.L.execute(MOCK, self.L.table_from(cfg or {}), self.store, sin_api)
        if traza:
            self.L.execute('M4_TRAZA = {}')
        self.L.execute(script(charcos, fondo_real))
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


def _ancho(h=0.06, x0=50, n=9, tipo=1, nivel=100.0):
    return [gen(x0 + 0.5 * i, -1 + 0.5 * j, nivel, 0.4, h, tipo) for i in range(n) for j in range(5)]


def _golpes(p, cat=None):
    return [e for e in p.eventos() if not e.p.loop and (cat is None or f'agua_{cat}_' in e.p.filename)]


def _loops(p, n):
    return [e for e in p.eventos() if e.p.loop and e.p.filename.endswith(f'agua_{n}.wav')]


def test_audio_golpe_por_eje_dos_loops_por_auto_y_corte_al_salir():
    p = Pista(charcos=_ancho())
    p.SIM.cameraPosition = p.G.vec3(70, 102, 0)
    loops = [e for e in p.eventos() if e.p.loop]
    assert len(loops) == 6 and all(e.volume == 0 for e in loops), '3 autos × (fina + honda)'
    for k in range(28):
        p.auto(0, 46 + k * (60 / 3.6) * DT, kmh=60)
        p.paso()
    g = _golpes(p)
    assert len(g) == 2, '4 ruedas en el agua: un golpe del eje delantero y otro del trasero, no uno por rueda'
    assert all(re.search(r'/sfx/agua_hondo_[1-4]\.wav$', e.p.filename) for e in g) and g[0].p.filename != g[1].p.filename
    assert g[1].volume < 0.8 * g[0].volume, 'la trasera pasa por agua ya corrida y pegada al primer golpe: más bajo'
    son = [e for e in loops if e.playing]
    assert len(son) == 2 and _loops(p, 'honda')[0].volume > 0.2 and _loops(p, 'fina')[0].volume > 0.1
    for k in range(int(0.75 / DT)):
        p.auto(0, 80 + k * 0.3, kmh=60)
        p.paso()
    assert not any(e.playing for e in loops), 'fuera del agua los loops se cortan'
    assert len(_golpes(p, 'salida')) == 1, 'al salir de agua honda caen gotas, una sola vez'
    q = Pista(charcos=_ancho())
    q.SIM.carsCount = 6
    for k in range(30):
        for i in range(6):
            q.auto(i, 47 + k * (40 / 3.6) * DT + 0.2 * i, z=-0.3 + 0.12 * i, kmh=40)
        q.paso()
        assert len(q.M4.golpes) <= 5
        assert sum(1 for e in q.eventos() if e.p.loop and e.playing) <= 6


def _nivel(kmh, h, charcos=None, z=0.0, **kw):
    """volumen máximo de cada loop y del primer golpe en una pasada recta"""
    p = Pista(charcos=charcos or _ancho(h, n=60), **kw)
    v, x, f, hd = kmh / 3.6, 46.0, 0, 0
    while x < 86:
        p.auto(0, x, z, kmh=kmh)
        p.paso(dibujar=False)
        f, hd = max(f, _loops(p, 'fina')[0].volume), max(hd, _loops(p, 'honda')[0].volume)
        x += v * DT
    g = _golpes(p, 'leve') + _golpes(p, 'hondo')
    return f, hd, (g[0].volume if g else 0), p


def test_audio_leve_y_hondo_son_sonidos_distintos():
    f1, h1, g1, p1 = _nivel(60, 0.008)
    f2, h2, g2, p2 = _nivel(60, 0.10)
    assert h1 == 0 and f1 > 0.2, 'pocos milímetros: sólo chispeo'
    assert h2 > f2 and h2 > 0.4, 'agua honda: manda el cuerpo grave'
    assert _golpes(p1, 'leve') and not _golpes(p1, 'hondo') and not _golpes(p1, 'salida')
    assert _golpes(p2, 'hondo') and not _golpes(p2, 'leve')
    assert g2 > 2 * g1 > 0


def test_audio_sube_con_velocidad_ruedas_y_hondura_con_tope():
    r = [_nivel(k, 0.06)[:3] for k in (10, 30, 60, 100, 200)]
    for j in range(2):
        assert all(b[j] >= a[j] * 0.8 for a, b in zip(r, r[1:])), r
    assert r[0][1] < 0.45 * r[2][1] and r[0][2] < 0.35 * r[2][2], ('despacio, casi nada', r)
    assert all(x[0] ** 2 + x[1] ** 2 < 1.45 and x[2] < 1.6 for x in r), ('suma acotada', r)
    una = [gen(50 + 0.5 * i, 0.75, 100.0, 0.3, 0.06) for i in range(60)]
    f1, h1, g1, _ = _nivel(60, 0.06, una)
    f4, h4, g4, _ = _nivel(60, 0.06)
    assert h1 < h4 < 2 * h1 and g1 < g4 < 2 * g1, 'dos ruedas de un lado suenan menos que cuatro, sin sumar volúmenes'


def test_audio_nada_con_piso_solo_humedo_ni_en_el_aire_ni_parado():
    p = Pista(charcos=[gen(500, 500, 100, 0.3, 0.05)])
    for k in range(90):
        p.auto(0, 40 + k * (80 / 3.6) * DT, kmh=80)
        for w in range(4):
            p.G.CARS[0].wheels[w].waterThickness = 0.004
        p.paso()
    assert len(p.traza()) > 0, 'la película de lluvia de RainFX salpica'
    assert not any(e.playing or e.starts for e in p.eventos()), 'pero no hay sonido de charco sobre piso sólo húmedo'
    a = Pista(charcos=_ancho())
    for k in range(60):
        a.auto(0, 46 + k * (80 / 3.6) * DT, kmh=80)
        for w in range(4):
            W = a.G.CARS[0].wheels[w]
            W.position.y = 100.0 + 0.3 + 0.35  # salto: el rayo de AC toca el charco 35 cm más abajo de la rueda
        a.paso()
    assert a.traza() == [] and not any(e.starts for e in a.eventos()) and a.M4.nc() == 0, 'en el aire no hay contacto'
    q = Pista(charcos=_ancho())
    for _ in range(90):
        q.auto(0, 52.0, kmh=0)
        q.paso()
    assert not any(e.starts for e in q.eventos()), 'parado en el charco: silencio'


def test_audio_charco_largo_no_repite_golpe_y_fila_de_charquitos_no_ametralla():
    largo = _ancho(0.05, n=240)
    p = Pista(charcos=largo)
    vols = []
    for k in range(int(5 / DT)):
        p.auto(0, 48 + k * (60 / 3.6) * DT, kmh=60)
        p.paso(dibujar=False)
        if k > 60:
            vols.append(_loops(p, 'honda')[0].volume)
    assert len(_golpes(p)) == 2, 'charco de 120 m: sólo los golpes de entrada'
    m = sum(vols) / len(vols)
    assert max(vols) > 1.12 * m > 0 and min(vols) < 0.9 * m, 'el paso largo respira, no es un tono parejo'
    assert _loops(p, 'honda')[0].starts == 1
    fila = [c for i in range(16) for c in [gen(50 + 3 * i, z, 100.0, 0.15, 0.012, 2) for z in (-0.75, 0.75)]]
    q = Pista(charcos=fila)
    q.pasada(70, x0=46, x1=100)
    g = _golpes(q)
    dur = 48 / (70 / 3.6)
    assert 3 <= len(g) <= dur / 0.1 + 1, len(g)
    assert g[-1].volume < 0.75 * g[0].volume, 'golpes seguidos: cada vez más bajos'
    nom = [e.p.filename for e in g]
    assert all(a != b for a, b in zip(nom, nom[1:])), 'nunca la misma variante dos veces seguidas'
    assert len({round(e.pitch, 4) for e in g}) == len(g), 'tono distinto en cada golpe'


def test_hondura_real_en_el_punto_de_contacto():
    """pozo (tipo 4, lámina visual): lo que cuenta es nivel − altura del contacto, no la hondura máxima declarada"""
    ch = _ancho(0.12, tipo=4)
    def corre(y, **kw):
        p = Pista(charcos=ch, **kw)
        x = 46.0
        while x < 53:
            p.auto(0, x, kmh=60)
            for w in range(4):
                p.G.CARS[0].wheels[w].contactPoint.y, p.G.CARS[0].wheels[w].position.y = y, y + 0.3
            p.paso(dibujar=False)
            x += 60 / 3.6 * DT
        return p
    hondo, orilla, seco = corre(99.90), corre(99.99, fondo_real=True), corre(100.02)
    assert _golpes(hondo, 'hondo') and _loops(hondo, 'honda')[0].volume > 0.3
    assert _golpes(orilla, 'leve') and not _golpes(orilla, 'hondo') and _loops(orilla, 'honda')[0].volume == 0, 'orilla del mismo charco: 1 cm de agua'
    assert not _golpes(seco) and seco.traza() == [], 'la rueda pasa por arriba del nivel del agua: seca'
    f = hondo.M4.honduraReal
    assert f(4, 100, 99.9, 0.12) == pytest.approx(0.1) and f(1, 100, 99.9, 0.12) is None and f(2, 100, 99.99, 0.01) is None
    assert f(2, 100, 100.02, 0.01) == 0 and f(2, 100, 100.002, 0.01) is None, 'huella: el agua quedó enterrada bajo el piso → seca (antes salpicaba y sonaba igual)'
    assert f(4, 100, 100.004, 0.12) is None and f(4, 100, 99.985, 0.12) is None, 'charco a mano de un proyecto viejo (lámina física): hondura declarada'
    n = Pista(charcos=ch, fondo_real=True).M4.honduraReal
    assert n(2, 100, 99.99, 0.01) == pytest.approx(0.01) and n(4, 100, 100.004, 0.12) == 0 and n(1, 100, 99.9, 0.1) is None


def test_audio_sigue_al_auto_y_diagnostico_de_validacion():
    p = Pista({'diagHz': 30}, charcos=_ancho())
    for k in range(40):
        p.auto(0, 46 + k * (72 / 3.6) * DT, kmh=72)
        p.paso(dibujar=False)
    g = _golpes(p)[0]
    assert abs(g.pos.x - p.G.CARS[0].position.x) < 3, 'el golpe viaja con el auto (antes quedaba atrás)'
    D = json.loads(p.REG.mmf.texto)
    assert p.G.SIM and D['t'] > 40 * DT - 2 / 30 and D['audio']['total'] == 2 and D['audio']['honda'] > 0
    u = D['audio']['ultimos'][-1]
    assert u['cat'] == 'hondo' and u['n'] == 1 and u['v'] == pytest.approx(20, abs=0.1) and u['h'] == pytest.approx(0.06, abs=0.01)
    for k in range(int(3 / DT)):
        p.auto(0, 200, kmh=0)
        p.paso(dibujar=False)
    assert all(e.disposed for e in _golpes(p)) and len(p.M4.golpes) == 0, 'los golpes terminados se liberan'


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


def test_tabla_grande_de_charcos_carga_en_luajit():
    """pista larga con lluvia: la tabla de puntos (90 000 números) carga y la herramienta de auditoría la lee entera"""
    n = 15000
    src = subprocess.run(['node', '-e', f"const E=require(process.argv[1]);const c=[];for(let i=0;i<{n};i++)c.push([4,1000+i*0.37,i*0.53,100+i*0.0013,0.15,0.02+(i%97)*0.001]);process.stdout.write(E.script(c,E.DEF))", str(ROOT / 'src' / 'efectos_agua.js')],
                         capture_output=True, text=True, check=True).stdout
    L = LJ.LuaRuntime(unpack_returned_tuples=True)
    L.execute(MOCK, L.table_from({}), L.table_from({}), False)
    L.execute(src)
    assert L.eval('M4 ~= nil')
    assert L.eval('M4.honduraReal(4, 100, 99.9, 0.12)') is not None
    import sys
    sys.path.insert(0, str(ROOT / 'tools' / 'phase41'))
    from kn5_fisica import charcos_de
    D = charcos_de(src)
    assert D.shape == (n, 6) and D[-1][1] == pytest.approx(1000 + (n - 1) * 0.37, abs=0.01)
    assert charcos_de(script(CHARCOS)).shape == (9, 6)
