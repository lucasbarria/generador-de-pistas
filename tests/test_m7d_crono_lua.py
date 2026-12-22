"""M7-D (16/12/2026): el script de cronometraje (src/m7_crono.js → extension/m7_crono.lua) se compila y se CORRE con LuaJIT 2.1
(el motor de CSP) vía `lupa`, con una imitación de las APIs de CSP. Autos sintéticos sobre un tramo recto generado con el código real
(core.js + m7_zonas.js + m7_crono.js). Comportamiento: estados, cuenta regresiva 30/10/5 s con pitidos y luces, cruce de línea
interpolado, falsa largada (fotocélula a 50 cm), décimas truncadas, «no largó», reinicio, registro en ac.storage, varios autos, modo
demostración, fuente del reloj de física y displays.
Esto NO prueba nada en Assetto Corsa: ExtraCanvas como textura, dwrite, audio y car.timestamp están marcados NO VERIFICADO EN LA PC."""
import json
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
GEN = r'''
global.window = global.window || {};
const [src, cfgTxt] = process.argv.slice(1);
const Core = require(src + '/core.js'), Z = require(src + '/m7_zonas.js'), M = require(src + '/m7_crono.js');
const PHYS = require(src + '/../config/parametros_fisicos.json');
const P = []; for (let x = 0; x <= 600; x += 2) P.push([x, 0]);
const ext = Z.extension({ preset: 'actual' }), E = Z.ejeRuta(P, ext, 'actual');
const r = Core.buildRoute({ pts: E.pts, closed: false, width: 7, hSmooth: 40, height: () => 100, ditch: 'auto', procAccess: false,
  bordes: { ...PHYS.costados.bordes_rio_grande, seed: 3 }, tal: { ...PHYS.costados.taludes, k: 1 }, surfaceAt: () => 'GRAVEL' });
r.zone = Z.zonaRes(r.total, ext, { modo: 'fia', metodo: E.metodo });
const c = JSON.parse(cfgTxt);
process.stdout.write(JSON.stringify({ lua: M.script(c, r), hash: M.hash(c, r), lineas: M.lineas(M.normalizar(c), r) }));
'''
_CACHE = {}


def generar(cfg):
    k = json.dumps(cfg, sort_keys=True)
    if k not in _CACHE:
        out = subprocess.run(['node', '-e', GEN, str(ROOT / 'src'), k], capture_output=True, text=True, check=True).stdout
        _CACHE[k] = json.loads(out)
    return _CACHE[k]


MOCK = r'''
local cfg, STORE, opc = ...
local REG = { warn = {}, log = {}, sonidos = {}, textos = {}, luces = {}, mallas = {}, mmf = nil }
function vec2(x, y) return { x = x, y = y } end
function vec3(x, y, z) return { x = x or 0, y = y or 0, z = z or 0 } end
function rgbm(r, g, b, m) return { r = r, g = g, b = b, mult = m } end
__cfgSection__ = 'SCRIPT_2'
script = {}
ac = { FolderID = { ScriptOrigin = 1024 } }
function ac.log(...) local t = {} for i = 1, select('#', ...) do t[#t + 1] = tostring(select(i, ...)) end REG.log[#REG.log + 1] = table.concat(t, ' ') end
function ac.warn(m) REG.warn[#REG.warn + 1] = m end
function ac.getTrackConfig(sec, k, d) assert(sec == 'SCRIPT_2') local v = cfg[k] if v == nil then return d end return v end
function ac.getFolder(id) return 'C:/AC/content/tracks/pista/extension' end
function ac.getDriverName(i) return 'Piloto ' .. i end
SIM = { carsCount = 1, focusedCar = 0, isPaused = false, isReplayActive = false, cameraPosition = vec3(60, 101, 0), time = 0, timeHours = 14, timeMinutes = 30, timeSeconds = 0 }
CARS = {}
function ac.getSim() return SIM end
function ac.getCar(i) return CARS[i] end
ac.storage = setmetatable({}, { __index = function(_, k) return STORE[k] end, __newindex = function(_, k, v) STORE[k] = v end })
ac.StructItem = { string = function(n) return { s = n } end }
function ac.writeMemoryMappedFile(nombre, layout) REG.mmf = { nombre = nombre } return REG.mmf end
ac.AudioEvent = {}
function ac.AudioEvent.fromFile(p, rev)
  local e = { p = p }
  function e:setPosition(pos) self.pos = pos end
  function e:stop() end
  function e:start() REG.sonidos[#REG.sonidos + 1] = { (p.filename:match('m7_pitido_(%a+)')), SIM.time } end
  return e
end
local CANVAS_ACTUAL = nil
if not opc.sinDisplays then
  function ac.findMeshes(nombre)
    local m = { nombre = nombre, unico = false, tex = nil }
    function m:size() return 1 end
    function m:ensureUniqueMaterials() self.unico = true end
    function m:setMaterialTexture(slot, cv) self.slot = slot self.tex = cv end
    REG.mallas[nombre] = m
    return m
  end
end
ui = { Alignment = { Center = 1 } }
function ui.ExtraCanvas(size)
  local cv = { size = size, nombre = nil }
  function cv:clear(c) REG.textos[self] = {} REG.luces[self] = {} end
  function cv:update(fn) CANVAS_ACTUAL = self fn() CANVAS_ACTUAL = nil end
  return cv
end
function ui.setCursor(p) end
function ui.dwriteTextAligned(txt, size, h, v, area, wrap, col) local t = REG.textos[CANVAS_ACTUAL] or {} REG.textos[CANVAS_ACTUAL] = t t[#t + 1] = txt end
function ui.drawCircleFilled(c, r, col, seg) local t = REG.luces[CANVAS_ACTUAL] or {} REG.luces[CANVAS_ACTUAL] = t t[#t + 1] = col end
-- auto sobre el eje X de AC (rumbo +X): centro en x, frente de las ruedas delanteras a x + 1,3
function ponerAuto(i, x, kmh, z, conTs)
  z = z or 0
  local c = CARS[i] or {}
  c.position, c.look, c.isActive, c.speedKmh = vec3(x, 100.3, z), vec3(1, 0, 0), true, kmh
  c.wheels = { [0] = { position = vec3(x + 1.3, 100.3, z + 0.75) }, [1] = { position = vec3(x + 1.3, 100.3, z - 0.75) } }
  if conTs ~= false then c.timestamp = SIM.time end
  if i == SIM.focusedCar then SIM.cameraPosition = vec3(x - 3, 101.5, z) end -- cámara de persecución del auto enfocado
  CARS[i] = c
end
return REG
'''


class Pista:
    """script generado + mocks; t en ms (reloj de física simulado = SIM.time = car.timestamp)"""

    def __init__(self, cfg=None, ext=None, store=None, sin_displays=False):
        g = generar({'on': True, **(cfg or {})})
        self.lineas, self.hash = g['lineas'], g['hash']
        self.lua = LJ.LuaRuntime(unpack_returned_tuples=True)
        self.store = store if store is not None else {}
        st = self.lua.table_from(self.store)
        self.st = st
        self.reg = self.lua.execute(MOCK, self.lua.table_from(ext or {}), st, self.lua.table_from({'sinDisplays': sin_displays}))
        f = self.lua.eval('function(s) local f, e = loadstring(s, "m7_crono") if not f then error(e) end return f end')(g['lua'])
        f()
        self.G = self.lua.globals()
        self.M = self.G.M7C
        self.t = 0.0
        # los primeros 30 cuadros el script elige el reloj de física y no cronometra: auto lejos, quieto
        for _ in range(31):
            self.auto(0, -900, 0)
            self.frame()

    def frame(self, dt=DT):
        self.t += dt * 1000
        self.G.SIM.time = self.t
        self.G.script.update(dt)

    def auto(self, i, x, kmh, z=0.0, ts=True):
        self.G.SIM.time = self.t
        self.G.ponerAuto(i, x, kmh, z, ts)

    def estado(self, i=0):
        a = self.M.autos[i]
        return a.est if a else None

    def registro(self):
        return [self.M.reg[k] for k in range(1, len(self.M.reg) + 1)]

    def textos(self, malla):
        m = self.reg.mallas[malla]
        t = self.reg.textos[m.tex] if m and m.tex else None
        return [t[k] for k in range(1, len(t) + 1)] if t else []

    def sonidos(self):
        s = self.reg.sonidos
        return [(s[k][1], s[k][2]) for k in range(1, len(s) + 1)]


def x_frente(xc):
    return xc + 1.3 + 0.8  # ruedas delanteras + voladizo (0,8 m)


def esperar_quieto(P, xc, seg, i=0):
    for _ in range(int(round(seg / DT))):
        P.auto(i, xc, 0)
        P.frame()


def largar_y_correr(P, xc0, a=5.0, vmax=30.0, hasta=None, i=0):
    """arranca con aceleración a hasta vmax y sigue; devuelve la trayectoria analítica x(t) (t en s desde el arranque)"""
    v, x, t = 0.0, xc0, 0.0
    hasta = hasta if hasta is not None else P.lineas['stop']['x'] + 40
    while x < hasta:
        P.auto(i, x, v * 3.6)
        P.frame()
        t += DT
        v = min(vmax, a * t)
        tv = vmax / a
        x = xc0 + (0.5 * a * t * t if t <= tv else 0.5 * a * tv * tv + vmax * (t - tv))
    return t


def tiempo_hasta(xc0, xobj, a=5.0, vmax=30.0):
    """segundos desde el arranque hasta que el frente llega a xobj (cinemática exacta)"""
    d = xobj - x_frente(xc0)
    tv, dv = vmax / a, 0.5 * a * (vmax / a) ** 2
    return (2 * d / a) ** 0.5 if d <= dv else tv + (d - dv) / vmax


# --------------------------------------------------------------------------------------------------------------------------------

def test_compila_y_datos_coherentes():
    P = Pista()
    L = P.lineas
    assert L['largada']['x'] < L['llegada']['x'] < L['stop']['x']
    assert abs(L['llegada']['x'] - L['largada']['x'] - 600) < 2.1  # distancia cronometrada (estación de 2 m como AC_AB_*)
    assert abs(L['largada']['tx'] - 1) < 1e-6 and abs(L['largada']['tz']) < 1e-6
    assert P.estado() == 'PREVIO' and P.M.fuente == 'timestamp'
    # los tres displays por defecto se encontraron, se hicieron únicos y recibieron un canvas
    for m in ('M7_RELOJ_LARGADA', 'M7_RELOJ_LLEGADA', 'M7_RELOJ_STOP'):
        assert P.reg.mallas[m].unico and P.reg.mallas[m].slot == 'txDiffuse'


def test_cuenta_regresiva_estados_pitidos_luces_y_tiempo_desde_el_go():
    P = Pista()
    xs = P.lineas['largada']['x']
    xc0 = xs - 5  # centro en AC_START_0 (5 m antes): frente a 2,9 m de la línea
    assert P.M.fuente == 'timestamp'  # decidido en los primeros 30 cuadros (car.timestamp avanza como dt)
    esperar_quieto(P, xc0, 1.1)
    assert P.estado() == 'CUENTA'
    A = P.M.autos[0]
    go = A.go
    assert 31000 <= go - A.quietoDesde <= 31000 + 1000 / 60 + 1e-6  # 1 s detenido en la línea + 30 s de cuenta
    esperar_quieto(P, xc0, 0.2)  # el display se redibuja a 10 Hz con la cuenta en marcha
    tx = P.textos('M7_RELOJ_LARGADA')
    assert '14:30:00' in tx and ('30' in tx or '29' in tx)
    # esperar hasta 0,5 s después del GO mirando luces y pitidos
    luces = set()
    while P.t < go + 500:
        P.auto(0, xc0, 0)
        P.frame()
        c = P.M.contenido(P.M.DISPLAYS[1], P.t, 0, 0)
        luces.add((round((go - P.t) / 1000), c.luz))
    son = P.sonidos()
    assert [s for s, _ in son] == ['corto'] * 6 + ['largo'], son
    tiempos = [round((go - t) / 1000, 1) for _, t in son]
    assert tiempos == [10.0, 5.0, 4.0, 3.0, 2.0, 1.0, 0.0] or all(abs(a - b) <= 0.02 for a, b in zip(tiempos, [10, 5, 4, 3, 2, 1, 0]))
    assert (20, 'rojo') in luces and (3, 'amarillo') in luces and (0, 'verde') in luces
    assert 'GO' in P.textos('M7_RELOJ_LARGADA')
    # sale 0,5 s después del GO: el tiempo corre desde el GO (reglamentario)
    t_salida = P.t
    largar_y_correr(P, xc0)
    reg = P.registro()
    assert len(reg) == 1
    ci, nombre, t0, ms, falsa, sincuenta, modo = reg[0].split('|')
    assert (ci, nombre, falsa, sincuenta, modo) == ('0', 'Piloto 0', '0', '0', 'reglamentario')
    esperado = (t_salida - go) + tiempo_hasta(xc0, P.lineas['llegada']['x']) * 1000
    assert abs(int(ms) - esperado) <= 2, (ms, esperado)  # interpolación entre cuadros a 60 FPS
    assert P.estado() in ('STOP', 'PREVIO')
    assert P.M.fmtTiempo(int(ms)) in P.textos('M7_RELOJ_STOP') or P.M.fmtTiempo(int(ms)) in P.textos('M7_RELOJ_LLEGADA')
    # STOP: se detiene cerca de la línea del STOP
    P2 = Pista()
    P2.auto(0, xc0, 0)
    esperar_quieto(P2, xc0, 1.2)
    while P2.t < P2.M.autos[0].go + 10:
        P2.auto(0, xc0, 0)
        P2.frame()
    largar_y_correr(P2, xc0, hasta=P2.lineas['stop']['x'] - 4)
    esperar_quieto(P2, P2.lineas['stop']['x'] - 4, 0.5)
    assert P2.estado() == 'STOP'


def test_falsa_largada_por_fotocelula_y_tiempo_igual_desde_el_go():
    P = Pista()
    xs = P.lineas['largada']['x']
    xc0 = xs - 5
    esperar_quieto(P, xc0, 1.2)
    go = P.M.autos[0].go
    while P.t < go - 3000:  # sale 3 s antes del GO
        P.auto(0, xc0, 0)
        P.frame()
    largar_y_correr(P, xc0, hasta=xs + 30)
    A = P.M.autos[0]
    assert A.falsa and A.est == 'EN_TRAMO' and A.t0 == go
    assert any(e.que == 'falsa' for e in (P.M.eventos[k] for k in range(1, len(P.M.eventos) + 1)))
    assert any('FALSA' in t for t in P.textos('M7_RELOJ_LARGADA'))


def test_quieto_detras_de_la_linea_no_es_falsa_y_moverse_antes_de_la_fotocelula_tampoco():
    P = Pista()
    xs = P.lineas['largada']['x']
    xc0 = xs - 5
    esperar_quieto(P, xc0, 1.2)
    go = P.M.autos[0].go
    # avanza hasta dejar el frente 30 cm DESPUÉS de la línea (antes de la fotocélula de 50 cm) y frena: no es falsa largada
    xc1 = xs - 2.1 + 0.3
    pasos = 30
    for k in range(pasos + 1):
        P.auto(0, xc0 + (xc1 - xc0) * k / pasos, 3.0)
        P.frame()
    A = P.M.autos[0]
    assert not A.falsa
    # (el cruce de la línea antes del GO ya lo pasó a EN_TRAMO con t0 = GO)
    assert A.est == 'EN_TRAMO' and A.t0 == go


def test_modo_linea_el_tiempo_corre_desde_el_cruce():
    P = Pista(ext={'inicio': 0})
    xs = P.lineas['largada']['x']
    xc0 = xs - 5
    esperar_quieto(P, xc0, 1.2)
    go = P.M.autos[0].go
    while P.t < go + 2000:
        P.auto(0, xc0, 0)
        P.frame()
    t_salida = P.t
    largar_y_correr(P, xc0, hasta=P.lineas['llegada']['x'] + 10)
    ms = int(P.registro()[0].split('|')[3])
    esperado = (tiempo_hasta(xc0, P.lineas['llegada']['x']) - tiempo_hasta(xc0, xs)) * 1000
    assert abs(ms - esperado) <= 2, (ms, esperado)
    assert P.registro()[0].endswith('|linea')
    assert t_salida > go


def test_largada_lanzada_sin_cuenta_y_interpolacion_a_333_hz():
    """auto que viene andando (sin detenerse): tiempo desde el cruce, marcado «sin cuenta». A velocidad constante la
    interpolación es exacta; a 333 Hz (paso de física de AC) y a 60 FPS el error es < 1 ms."""
    for dt in (1 / 333, 1 / 60):
        P = Pista()
        xs, xl = P.lineas['largada']['x'], P.lineas['llegada']['x']
        v = 27.7
        x = xs - 60
        while x < xl + 20:
            P.auto(0, x, v * 3.6)
            P.frame(dt)
            x += v * dt
        ms = int(P.registro()[0].split('|')[3])
        esperado = (xl - xs) / v * 1000
        assert abs(ms - esperado) <= 1.0, (dt, ms, esperado)
        assert P.registro()[0].split('|')[5] == '1'


def test_decimas_truncadas_y_formatos():
    P = Pista()
    M = P.M
    assert M.fmtTiempo(83456.9) == '01:23.4'
    assert M.fmtTiempo(59999) == '00:59.9'
    assert M.fmtTiempo(60000) == '01:00.0'
    assert M.fmtTiempo(3600000) == '1:00:00.0'
    assert M.fmtTiempo(-5) == '00:00.0'
    assert M.fmtMs(83456.4) == '01:23.456'
    assert M.fmtHora(14 * 3600 + 5 * 60 + 9.9) == '14:05:09'
    assert M.fmtCuenta(29.99) == '30' and M.fmtCuenta(0.01) == '1' and M.fmtCuenta(0) == 'GO'
    assert [M.pitido(10.02, 9.99), M.pitido(9.0, 8.0), M.pitido(5.01, 4.99), M.pitido(0.01, -0.01)] == ['corto', None, 'corto', 'largo']
    assert [M.fase(30), M.fase(7), M.fase(4), M.fase(-3), M.fase(-25)] == ['rojo', 'rojo', 'amarillo', 'verde', 'fin']


@pytest.mark.parametrize('cuenta', [30, 10, 5])
def test_cuenta_configurable(cuenta):
    P = Pista(ext={'cuenta': cuenta})
    xc0 = P.lineas['largada']['x'] - 5
    esperar_quieto(P, xc0, 1.05)
    A = P.M.autos[0]
    assert A.est == 'CUENTA' and abs((A.go - P.t) / 1000 - cuenta) < 0.1
    while P.t < A.go + 100:
        P.auto(0, xc0, 0)
        P.frame()
    n = sum(1 for s, _ in P.sonidos() if s == 'corto')
    assert n == (6 if cuenta >= 10 else 5) and P.sonidos()[-1][0] == 'largo'


def test_no_largo_en_20_s_vuelve_al_estado_previo_sin_registro():
    P = Pista(ext={'cuenta': 5})
    xc0 = P.lineas['largada']['x'] - 5
    esperar_quieto(P, xc0, 1.1)
    go = P.M.autos[0].go
    while P.t < go + 20500:
        P.auto(0, xc0, 0)
        P.frame()
    assert P.estado() == 'PREVIO' and P.M.autos[0].ultimo.nolargo and P.registro() == []


def test_reinicio_teletransporte_descarta_la_pasada():
    P = Pista(ext={'cuenta': 5})
    xs = P.lineas['largada']['x']
    xc0 = xs - 5
    esperar_quieto(P, xc0, 1.1)
    while P.t < P.M.autos[0].go:
        P.auto(0, xc0, 0)
        P.frame()
    largar_y_correr(P, xc0, hasta=xs + 200)
    assert P.estado() == 'EN_TRAMO'
    P.auto(0, xc0, 0)  # vuelve a boxes / reinicia
    P.frame()
    assert P.estado() == 'PREVIO' and P.registro() == []


def test_registro_persistente_con_tope_y_varios_autos():
    store = {}
    P = Pista(store=store)
    xs, xl = P.lineas['largada']['x'], P.lineas['llegada']['x']
    P.G.SIM.carsCount = 2
    for i, v in ((0, 30.0), (1, 25.0)):
        P.auto(i, xs - 50 - 10 * i, v * 3.6, z=1.0 * i)
    x = [xs - 50, xs - 60]
    while x[1] < xl + 10:
        for i, v in ((0, 30.0), (1, 25.0)):
            P.auto(i, x[i], v * 3.6, z=1.0 * i)
            x[i] += v * DT
        P.frame()
    reg = P.registro()
    assert sorted(r.split('|')[0] for r in reg) == ['0', '1']
    clave = 'm7c_' + P.hash
    assert P.st[clave] == '\n'.join(reg)
    # nueva sesión con el mismo almacenamiento: carga lo guardado
    P2 = Pista(store={clave: P.st[clave]})
    assert len(P2.registro()) == 2
    # tope de 200 pasadas
    for k in range(250):
        P2.M.registrar(0, 'x', 0, 1000 + k, False, False)
    assert len(P2.registro()) == 200 and P2.registro()[-1].split('|')[3] == str(1249)
    # registro apagado: no escribe en ac.storage
    P3 = Pista(ext={'registro': 0}, store={})
    P3.M.registrar(0, 'x', 0, 1000, False, False)
    assert P3.st['m7c_' + P3.hash] is None


def test_modo_simulado_demo_no_mide_ni_registra():
    P = Pista(cfg={'modo': 'simulado'})
    xs, xl = P.lineas['largada']['x'], P.lineas['llegada']['x']
    x = xs - 20
    while x < xl + 10:
        P.auto(0, x, 100)
        P.frame()
        x += 27.7 * DT
    assert P.registro() == [] and P.estado() is None
    D = P.M.DISPLAYS[1]
    c0, c25, c40 = (P.M.contenido(D, t * 1000, 0, 0) for t in (0, 25.5, 40))
    assert c0.textos.cuenta == '30' and c25.textos.cuenta == '5' and c25.luz == 'amarillo' and c40.luz == 'verde'
    assert 'DEMO' in c0.textos.etiqueta and P.sonidos() == []


def test_fuente_del_reloj_y_sin_displays():
    # sin car.timestamp: sim.time
    class SinTs(Pista):
        def auto(self, i, x, kmh, z=0.0, ts=True):
            super().auto(i, x, kmh, z, False)
            self.G.CARS[i].timestamp = None
    assert SinTs().M.fuente == 'simtime'

    class TsEnSegundos(Pista):  # otra unidad: no se usa; sim.time sí
        def auto(self, i, x, kmh, z=0.0, ts=True):
            super().auto(i, x, kmh, z, False)
            self.G.CARS[i].timestamp = self.t / 1000
    assert TsEnSegundos().M.fuente == 'simtime'

    class SinNada(SinTs):  # ni timestamp ni sim.time: suma de dt
        def frame(self, dt=DT):
            self.t += dt * 1000
            self.G.SIM.time = None
            self.G.script.update(dt)
    assert SinNada().M.fuente == 'dt'
    # sin findMeshes: avisa y el cronometraje sigue
    P = Pista(sin_displays=True)
    xs, xl = P.lineas['largada']['x'], P.lineas['llegada']['x']
    x = xs - 30
    while x < xl + 5:
        P.auto(0, x, 90)
        P.frame()
        x += 25 * DT
    assert len(P.registro()) == 1 and any('display' in P.reg.warn[k] for k in range(1, len(P.reg.warn) + 1))


def test_sesion_de_carrera_sigue_la_largada_de_ac():
    P = Pista()
    P.G.SIM.raceSessionType = 3
    P.G.SIM.isSessionStarted = False
    P.G.SIM.timeToSessionStart = 12
    xc0 = P.lineas['largada']['x'] - 5
    esperar_quieto(P, xc0, 1.05)
    A = P.M.autos[0]
    assert A.est == 'CUENTA' and abs((A.go - P.t) / 1000 - 12) < 0.1


def test_diagnostico_en_memoria_compartida():
    P = Pista(ext={'diagnostico': 1})
    for _ in range(40):
        P.auto(0, 0, 0)
        P.frame()
    assert P.reg.mmf.nombre == 'AcTools.CSP.Limited.GenPistas.M7Crono'
    d = json.loads(P.reg.mmf.texto)
    assert d['hash'] == P.hash and d['fuente'] == 'timestamp' and d['foco'] == 0


def test_lector_de_diagnostico_tools(tmp_path):
    """tools/m7_leer_crono.py lee lo que publica el script (memoria simulada con un archivo) y anota la pasada"""
    P = Pista(ext={'diagnostico': 1})
    xs, xl = P.lineas['largada']['x'], P.lineas['llegada']['x']
    x = xs - 30
    while x < xl + 5:
        P.auto(0, x, 90)
        P.frame()
        x += 25 * DT
    for _ in range(40):
        P.auto(0, x, 0)
        P.frame()
    mem = tmp_path / 'mmf.bin'
    mem.write_bytes(P.reg.mmf.texto.encode('utf-8') + b'\0')
    out = tmp_path / 'crono.json'
    env = {**__import__('os').environ, 'M7_SIM_FILE': str(mem)}
    subprocess.run(['python3', str(ROOT / 'tools' / 'm7_leer_crono.py'), '--salida', str(out), '--segundos', '0.3', '--intervalo', '0.1'], env=env, check=True, capture_output=True)
    d = json.loads(out.read_text(encoding='utf-8'))
    assert d['lecturas'] >= 1 and d['pasadas'][0]['nombre'] == 'Piloto 0' and d['pasadas'][0]['tiempo_ms'] == int(P.registro()[0].split('|')[3])
