"""M7-E0 (16/12/2026): núcleo de superficie (src/superficie_nucleo.js) corriendo en LuaJIT 2.1 vía `lupa`, con el mismo `ac.*`
simulado que las pruebas de M4 (tests/test_charcos_lua.py, APIs de la sonda P0 en la PC).

1. Regresión M4: el agua migrada a familia del núcleo da EXACTAMENTE el mismo estado, las mismas gotas, el mismo audio, el mismo
   diagnóstico y lo mismo guardado que el script de M4 congelado (tests/fixtures/m4_efectos_agua_ref.js, 4e3f469), con y sin el núcleo
   activo.
2. Núcleo: pasadas por (auto, rueda, celda), cuatro ruedas, varias velocidades, varios autos, claves estables al regenerar,
   persistencia por sector con hash y tope, reinicio manual/automático, memoria acotada en tramos largos, marcas y partículas con tope,
   LOD por distancia, red y física apagadas.
Esto NO prueba nada en Assetto Corsa (aspecto, FPS reales, red real)."""
import json
import math
import re
import shutil
import subprocess
import time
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

from test_charcos_lua import MOCK, tira  # noqa: E402  (mismo ac.* simulado que M4)

DT = 1 / 60
SRC_NUEVO = str(ROOT / 'src' / 'efectos_agua.js')
SRC_REF = str(ROOT / 'tests' / 'fixtures' / 'm4_efectos_agua_ref.js')
SECCIONES = ['ROAD', 'GRAVEL', 'SNOW', 'ICE']
ROAD, GRAVEL, SNOW, ICE = 0, 1, 2, 3
_CACHE = {}

GEN = r'''
const a = JSON.parse(process.argv[3]);
const E = require(process.argv[1]);
let sup;
if (a.sup) { const N = require(process.argv[2]); sup = { ...a.sup, eje: N.ejeDesdeGenerador(a.sup.pts, { pre: a.sup.pre }) }; delete sup.pts; }
const c = a.agua === false ? { ...E.DEF, on: false } : E.DEF;
process.stdout.write(sup ? E.script(a.charcos, c, sup) : E.script(a.charcos, c));
'''


def generar(charcos, sup=None, agua=True, ref=False):
    arg = json.dumps({'charcos': charcos, 'sup': sup, 'agua': agua})
    k = (ref, arg)
    if k not in _CACHE:
        _CACHE[k] = subprocess.run(['node', '-e', GEN, SRC_REF if ref else SRC_NUEVO, str(ROOT / 'src' / 'superficie_nucleo.js'), arg],
                                   capture_output=True, text=True, check=True).stdout
    return _CACHE[k]


def recta(x0=-300.0, x1=3000.0, pre=300.0, familias=('nieve', 'hielo'), superficies=None, desvio=None):
    """eje recto sobre X de AC (Z = 0): s = X, t = Z. desvio(x) → y del generador (para editar un tramo)"""
    pts = []
    x = x0
    while x <= x1 + 1e-9:
        pts.append([x, desvio(x) if desvio else 0.0])
        x += 2.0
    return {'pts': pts, 'pre': pre, 'familias': list(familias), 'secciones': SECCIONES, 'superficies': superficies}


DUMP = r'''
function DUMP()
  local o = {}
  for gx = 150, 300 do for gz = -40, 40 do
    local id = M4.celda(gx * 0.25 + 0.125, gz * 0.25 + 0.125)
    if id then o[#o + 1] = string.format('%d,%d:%.12g,%.12g,%.12g,%.12g,%s', gx, gz, M4.agua(id), M4.barro(id), M4.lateral(id), M4.transito(id), tostring(M4.pasadas(id))) end
  end end
  local GX, GY, GZ, GVX, GVY, GVZ, GVIDA = M4.gotas()
  for i = 1, M4.maxg do o[#o + 1] = string.format('g%03d:%.12g,%.12g,%.12g,%.12g,%.12g', i, GX[i] or 0, GY[i] or 0, GZ[i] or 0, GVY[i] or 0, GVIDA[i] or 0) end
  for k, v in pairs(M4.estad) do o[#o + 1] = 'e.' .. k .. '=' .. tostring(v) end
  o[#o + 1] = 'nc=' .. M4.nc() .. ' np=' .. M4.np() .. ' vivas=' .. M4.vivas() .. ' modo=' .. M4.modoGotas()
  for k, v in pairs(M4.dibujo) do o[#o + 1] = 'd.' .. k .. '=' .. tostring(v) end
  table.sort(o)
  return table.concat(o, '\n')
end
'''


class Pista:
    def __init__(self, src, cfg=None, store=None, sin_api=False, antes=None):
        self.L = LJ.LuaRuntime(unpack_returned_tuples=True)
        self.store = self.L.table_from(dict(store or {}))
        self.REG = self.L.execute(MOCK, self.L.table_from(cfg or {}), self.store, sin_api)
        if antes:
            self.L.execute(antes)
        self.L.execute('M4_TRAZA = {}')
        self.L.execute(src)
        self.L.execute(DUMP)
        self.G = self.L.globals()
        self.SIM, self.script = self.G.SIM, self.G.script

    def auto(self, i, x, z=0.0, th=0.0, kmh=60.0, sec=None):
        self.G.ponerAuto(i, x, z, th, kmh)
        if sec is not None:
            ws = self.G.CARS[i].wheels
            for w in range(4):
                ws[w].surfaceSectionIndex = sec

    def paso(self, dibujar=True, dt=DT):
        self.script.update(dt)
        if dibujar:
            self.script.draw3D()

    def pasada(self, kmh, x0=40.0, x1=70.0, z=0.0, i=0, sec=None, otros=()):
        v, s = kmh / 3.6, x0
        while s < x1:
            for (j, xj, zj) in otros:
                self.auto(j, xj, zj, kmh=0, sec=sec)
            self.auto(i, s, z, 0.0, kmh, sec=sec)
            self.paso()
            s += v * DT

    def lista(self, t):
        return [t[i + 1] for i in range(len(t))] if t else []

    def huella(self):
        R = self.REG
        ev = self.lista(R.eventos)
        sin_linea = lambda x: re.sub(r'\]:\d+:', ']:N:', x)  # los mensajes de error de Lua llevan el número de línea del script
        return {'dump': sin_linea(self.G.DUMP()), 'gotas': R.gotas, 'capas': R.capas, 'humo': R.humo, 'chispas': R.chispas,
                'eventos': [(e.p.filename, round(e.volume, 12), round(e.pitch, 12), e.starts, e.stops, e.disposed) for e in ev],
                'log': self.lista(R.log), 'warn': [sin_linea(w) for w in self.lista(R.warn)], 'mmf': json.loads(R.mmf.texto) if R.mmf and R.mmf.texto else None,
                'enviados': [(m.m4hash, m.m4datos) for m in self.lista(R.enviados)], 'store': dict(self.store.items()),
                'blend': self.lista(R.blend)}


def _sin_audio(h):
    """PHASE41-B: el sonido del agua se rehízo (dos loops por auto, golpes leve/hondo): se prueba en test_charcos_lua.py. El resto sigue igual a M4"""
    h.pop('eventos', None)
    if h['mmf']:
        h['mmf'].pop('audio', None)
        for c in h['mmf'].get('contactos') or []:
            c.pop('fina', None)
            c.pop('honda', None)
    return h


def _sin_nucleo(h):
    """el diagnóstico del núcleo (clave «nucleo») es lo único que se agrega cuando el núcleo está activo"""
    if h['mmf']:
        h['mmf'].pop('nucleo', None)
    h['log'] = [s for s in h['log'] if 'núcleo de superficie' not in s]
    h['store'] = {k: v for k, v in h['store'].items() if not k.startswith('m7s_')}
    return h


def escenario(src, cfg=None, store=None, sin_api=False, fps=90, online=False, demo=False):
    p = Pista(src, cfg, store, sin_api)
    p.SIM.fps, p.SIM.isOnlineRace, p.SIM.carsCount = fps, online, 3
    p.SIM.cameraPosition = p.G.vec3(52, 102, 1)
    if demo:
        for _ in range(int(6 / DT)):
            p.auto(0, 52 - 1.3, 0.0, 0.0, 0)
            p.auto(1, -200, 0, kmh=0)
            p.auto(2, -220, 0, kmh=0)
            p.paso()
    else:
        for i, kmh in enumerate((60, 95, 130)):
            p.pasada(kmh, i=i, sec=ROAD, otros=[(j, -200.0 - 20 * j, 0.0) for j in range(3) if j != i])
            p.auto(i, 300.0 + 10 * i, kmh=0, sec=ROAD)
        for _ in range(40):
            p.paso()
    if p.REG.release:
        p.REG.release()
    return p


ESCENARIOS = {
    'tres_autos': ({}, {}),
    'persistente_y_red': ({'persistencia': 1, 'red': 1}, {'online': True}),
    'demo': ({'demoKmh': 40, 'demoPasadaSeg': 1}, {'demo': True}),
    'chispas_y_pocos_fps': ({'gotasPropias': 0}, {'fps': 30}),
    'sin_api': ({}, {'sin_api': True}),
}
CH2 = tira(0.75) + tira(4.0) + tira(-0.75, h=0.012, tipo=2)


@pytest.mark.parametrize('nombre', list(ESCENARIOS))
def test_agua_migrada_al_nucleo_igual_a_m4(nombre):
    cfg, kw = ESCENARIOS[nombre]
    ref = _sin_audio(escenario(generar(CH2, ref=True), cfg, **kw).huella())
    nuevo = _sin_audio(escenario(generar(CH2), cfg, **kw).huella())
    for k in ref:
        assert nuevo[k] == ref[k], (nombre, k)
    # con el núcleo ACTIVO (eje + familias) y las ruedas sobre ROAD el agua tampoco cambia
    activo = _sin_nucleo(_sin_audio(escenario(generar(CH2, sup=recta()), cfg, **kw).huella()))
    for k in ref:
        assert activo[k] == ref[k], (nombre, 'núcleo activo', k)


def test_estado_guardado_por_m4_se_carga_igual_en_el_nucleo():
    p = escenario(generar(CH2, ref=True), {'persistencia': 1})
    st = p.huella()['store']
    assert any(k.startswith('m4e_') and len(v) > 100 for k, v in st.items())
    a = Pista(generar(CH2, ref=True), {'persistencia': 1}, st)
    b = Pista(generar(CH2), {'persistencia': 1}, st)
    assert a.G.DUMP() == b.G.DUMP() and b.G.M4.per.cargadas == a.G.M4.per.cargadas > 0


# ---------------------------------------------------------------- núcleo
PRUEBA = r'''
PRUEBA = { d = {}, part = 0, recup = 0 }
M7SUP.registrar({ id = 'prueba', num = 9, claves = { 'GRAVEL' }, campos = { 'P', 'C', 'R', 'L' }, marca = { 0.6, 0.55, 0.5, 0.7 },
  pasada = function(slot, d, R, C)
    PRUEBA.d[#PRUEBA.d + 1] = d
    C.sumar(slot, 'C', (1 - C.get(slot, 'C')) * 0.3 * d)
    local quita = C.get(slot, 'R') < 1 and 0.2 * d or 0
    C.sumar(slot, 'R', quita)
    local _, t = C.centro(slot)
    local v = C.vecina(slot, t >= 0 and 0.5 or -0.5, true)  -- material removido → cordón hacia afuera
    if v then C.sumar(v, 'L', quita) end
  end,
  recuperar = function(slot, seg, C) PRUEBA.recup = PRUEBA.recup + 1 end,
  particulas = function(R, wh, v, C, presupuesto, slot) local n = math.min(presupuesto, 3) PRUEBA.part = PRUEBA.part + n return n end })
'''


class Nucleo(Pista):
    def __init__(self, sup=None, cfg=None, store=None, prueba=True, charcos=(), agua=False, antes=None):
        super().__init__(generar(list(charcos), sup=sup or recta(), agua=agua), cfg, store, antes=antes)
        if prueba:
            self.L.execute(PRUEBA)
        self.S = self.G.M7SUP

    def p_de(self, x, z):
        k = self.S.clave(x, z)
        k = k[0] if isinstance(k, tuple) else k
        slot = self.S.celda(k) if k is not None else None
        return (self.S.campo(slot, 'P') if slot else 0), slot

    def recorrer(self, kmh, x0, x1, z=0.0, i=0, sec=GRAVEL, cam=None, quietos=()):
        v, s = kmh / 3.6, x0
        while s < x1:
            for j, xj in quietos:
                self.auto(j, xj, 30.0, kmh=0, sec=ROAD)
            self.auto(i, s, z, 0.0, kmh, sec=sec)
            if cam is not None:
                self.SIM.cameraPosition = self.G.vec3(cam(s), 102, 0)
            self.paso()
            s += v * DT


def test_nucleo_inactivo_por_defecto_y_sin_tabla_de_secciones():
    p = Pista(generar(tira(0.75)))
    assert p.G.M7SUP.activo is False and p.G.M7SUP.ncel() == 0
    sup = recta()
    sup['secciones'] = []
    q = Pista(generar([], sup=sup, agua=False))
    assert q.G.M7SUP.activo is False
    assert any('sin tabla de secciones' in q.REG.warn[i + 1] for i in range(len(q.REG.warn)))
    r = Nucleo()
    assert r.S.activo is True and r.S.ne > 600
    assert any('núcleo de superficie: ' in s and 'perfil medio' in s for s in r.lista(r.REG.log))


def test_primera_segunda_y_varias_pasadas_una_por_auto_rueda_celda_en_las_cuatro_ruedas():
    p = Nucleo()
    p.recorrer(60, 0, 40)
    # delantera y trasera de cada lado pisan la misma línea: 2 pasadas por celda en t = ±0,75, nada en el medio
    assert p.p_de(20.0, 0.75)[0] == 2 and p.p_de(20.0, -0.75)[0] == 2
    assert p.p_de(20.0, 0.0)[0] == 0 and p.p_de(20.0, 2.0)[0] == 0
    c1 = p.S.campo(p.p_de(20.0, 0.75)[1], 'C')
    p.recorrer(60, 0, 40)
    c2 = p.S.campo(p.p_de(20.0, 0.75)[1], 'C')
    for _ in range(3):
        p.recorrer(60, 0, 40)
    c5 = p.S.campo(p.p_de(20.0, 0.75)[1], 'C')
    assert p.p_de(20.0, 0.75)[0] == 10
    assert 0 < c1 < c2 < c5 < 1 and (c2 - c1) < c1, 'compactación progresiva y no lineal (regla de la familia de prueba)'
    # material removido va al costado exterior (cordón)
    _, afuera = p.p_de(20.0, 1.25)
    assert afuera and p.S.campo(afuera, 'L') > 0
    # quieto: no suma pasadas cuadro a cuadro
    n0 = p.p_de(20.0, 0.75)[0]
    for _ in range(120):
        p.auto(0, 20.0, 0.0, kmh=0, sec=GRAVEL)
        p.paso()
    assert p.p_de(20.0 + 1.3, 0.75)[0] == n0


def test_intensidad_monotona_con_la_velocidad():
    # curva de M4: d = clamp(v / 12 m/s, 0,15, 1) · √loadK → crece hasta ~43 km/h y después satura (tope)
    med = []
    for kmh in (10, 20, 35, 60, 120):
        p = Nucleo()
        p.recorrer(kmh, 0, 30)
        d = p.lista(p.G.PRUEBA.d)
        med.append(sum(d) / len(d))
    assert med[0] < med[1] < med[2] < med[3] == med[4] <= 1.0001, med


def test_varios_autos_suman_en_las_mismas_celdas_y_solo_en_la_superficie_de_la_familia():
    p = Nucleo()
    p.SIM.carsCount = 2
    p.recorrer(60, 0, 40, i=0, quietos=[(1, -100.0)])
    p.recorrer(80, 0, 40, i=1, quietos=[(0, -100.0)])
    assert p.p_de(15.0, 0.75)[0] == 4
    n = p.S.ncel()
    p.recorrer(60, 100, 140, sec=ROAD)  # asfalto: sin estado
    p.recorrer(60, 200, 240, sec=SNOW)  # nieve: desde M7-F con reglas propias (src/superficie_nieve.js); nunca escribe S
    assert p.p_de(120.0, 0.75)[0] == 0 and p.p_de(220.0, 0.75)[0] == 2
    assert p.S.campo(p.p_de(220.0, 0.75)[1], 'C') > 0 and p.S.campo(p.p_de(220.0, 0.75)[1], 'S') == 0
    assert p.S.ncel() > n


def test_claves_estables_al_regenerar_con_otra_extension_de_largada():
    a = Nucleo(sup=recta(x0=-300, pre=300))
    b = Nucleo(sup=recta(x0=-500, pre=500))  # 200 m más de zona previa: misma largada (X = 0)
    for p in (a, b):
        p.recorrer(60, 600, 640)
    for x in (605.0, 620.0, 633.3):
        for z in (0.75, -0.75, 1.25):
            pa, pb = a.p_de(x, z), b.p_de(x, z)
            assert pa[0] == pb[0]
            assert a.S.clave(x, z) == b.S.clave(x, z) and pa[0] == (2 if abs(z) == 0.75 else 0)
    assert a.S.ncel() == b.S.ncel()


def test_persistencia_por_sector_tope_reinicio_manual_y_automatico():
    sup = recta(familias=('nieve',))
    p = Nucleo(sup=sup, cfg={'persistenciaSuperficie': 1}, prueba=False)
    p.recorrer(60, 100, 140, sec=SNOW)        # sector 0  (s + 1000 < 1200)
    p.recorrer(60, 1300, 1340, sec=SNOW)      # sector 1
    p.recorrer(60, 1300, 1340, sec=SNOW)
    p.REG.release()
    st = dict(p.store.items())
    assert set(k for k in st if k.startswith('m7s_')) >= {'m7s_0', 'm7s_1'}
    assert st['m7s_1'].startswith('M7S1|') and len(st['m7s_1']) < 50000 + 64
    q = Nucleo(sup=sup, cfg={'persistenciaSuperficie': 1}, store=st, prueba=False)
    assert q.p_de(120.0, 0.75)[0] == 2 and q.p_de(1320.0, 0.75)[0] == 4
    # etapa (defecto): no lee ni escribe nada
    e = Nucleo(sup=sup, store=st, prueba=False)
    assert e.p_de(1320.0, 0.75)[0] == 0
    e.recorrer(60, 100, 120, sec=SNOW)
    e.REG.sesion(0, True)
    assert e.S.ncel() == 0, 'sesión nueva en modo etapa: pista intacta'
    # el usuario editó el sector 1 (otra geometría): solo ese sector empieza intacto
    sup2 = recta(familias=('nieve',), desvio=lambda x: 0.3 * math.sin(x / 7) if 1250 < x < 1400 else 0.0)
    r = Nucleo(sup=sup2, cfg={'persistenciaSuperficie': 1}, store=st, prueba=False)
    assert r.p_de(120.0, 0.75)[0] == 2 and r.p_de(1320.0, 0.75)[0] == 0
    assert any(str(x).startswith('1:hash') for x in r.lista(r.S.reiniciados))
    # la firma de superficies también invalida su sector
    sup3 = recta(familias=('nieve',), superficies=['', 'nieve->hielo'])
    s3 = Nucleo(sup=sup3, cfg={'persistenciaSuperficie': 1}, store=st, prueba=False)
    assert s3.p_de(120.0, 0.75)[0] == 2 and s3.p_de(1320.0, 0.75)[0] == 0
    # reinicio manual: borra todo lo guardado de la pista
    m = Nucleo(sup=sup, cfg={'persistenciaSuperficie': 1, 'restablecerSuperficie': 1}, store=st, prueba=False)
    assert m.S.ncel() == 0 and all(v == '' for k, v in m.store.items() if k.startswith('m7s_'))
    # caducidad: un estado guardado hace más de caducidadHoras se descarta
    viejo = dict(st)
    viejo['m7s_0'] = viejo['m7s_0'].split('|')[0] + '|' + viejo['m7s_0'].split('|')[1] + '|1000|' + viejo['m7s_0'].split('|', 3)[3]
    c = Nucleo(sup=sup, cfg={'persistenciaSuperficie': 1, 'caducidadHoras': 1}, store=viejo, prueba=False)
    assert c.p_de(120.0, 0.75)[0] == 0 and c.p_de(1320.0, 0.75)[0] == 4


def test_campos_guardados_con_8_bits_y_tope_de_celdas_guardadas():
    sup = recta(familias=('nieve',))
    # nieveDinamica = 0 (M7-F): nieve sin reglas, 16 celdas/m como cuando se escribió el test (con reglas, los cordones suman celdas)
    p = Nucleo(sup=sup, cfg={'persistenciaSuperficie': 1, 'perfilSuperficie': 1, 'nieveDinamica': 0}, prueba=False)
    p.recorrer(60, 100, 600, sec=SNOW)
    slot = p.p_de(300.0, 0.75)[1]
    C = p.S.C
    C.set(slot, 'P', 200)  # la más transitada: entra seguro en el tope
    C.set(slot, 'C', 0.5)
    C.set(slot, 'S', 0.25)
    assert p.S.guardarTodo() >= 1
    q = Nucleo(sup=sup, cfg={'persistenciaSuperficie': 1, 'perfilSuperficie': 1, 'nieveDinamica': 0}, store=dict(p.store.items()), prueba=False)
    s2 = q.p_de(300.0, 0.75)[1]
    assert q.S.campo(s2, 'P') == 200 and abs(q.S.campo(s2, 'C') - 0.5) < 1 / 255 + 1e-9 and abs(q.S.campo(s2, 'S') - 0.25) < 1 / 255 + 1e-9
    # tope del perfil bajo: 2000 celdas guardadas en total (500 m × 2 líneas × 3 carriles ≈ 12 000 celdas tocadas)
    total = sum((len(v.split('|', 3)[3]) // 22) for k, v in p.store.items() if k.startswith('m7s_') and v)
    assert p.S.ncel() > 2000 and total <= 2000


def test_memoria_acotada_en_un_tramo_largo_y_ventana_alrededor_del_auto():
    sup = recta(x1=9000.0, familias=('nieve',))
    p = Nucleo(sup=sup, cfg={'perfilSuperficie': 1}, prueba=False)   # bajo: 8000 celdas
    p.SIM.fps = 200
    p.recorrer(200, 0, 8000, sec=SNOW, cam=lambda s: s)
    assert p.S.ncel() <= 8000 and p.S.est.liberadas > 0 and p.S.est.rechazadas == 0
    assert p.p_de(7990.0, 0.75)[0] > 0, 'lo reciente (cerca del auto) sigue'
    assert p.p_de(100.0, 0.75)[0] == 0, 'lo viejo y lejano se liberó'
    assert p.S.diag().ranuras <= 8000 + 1, 'las ranuras se reutilizan (no crece con los km)'


def test_marcas_y_particulas_con_tope_y_lod_por_distancia():
    p = Nucleo(cfg={'perfilSuperficie': 1})  # bajo: 512 marcas, 300 dibujadas, 16 partículas por cuadro
    p.SIM.cameraPosition = p.G.vec3(0, 102, 0)
    p.recorrer(100, 0, 300, cam=lambda s: s)
    assert 0 < p.S.marcasVivas() <= 512 and p.S.est.marcas > 512
    assert p.S.dibujo.marcas <= 300
    assert p.G.PRUEBA.part > 0
    # cámara lejos (> 80 m del auto, perfil bajo): sin partículas nuevas ni marcas dibujadas, pero el estado sigue (cada 4 cuadros)
    q = Nucleo(cfg={'perfilSuperficie': 1})
    q.recorrer(100, 0, 60, cam=lambda s: s + 500)
    assert q.G.PRUEBA.part == 0 and q.S.dibujo.marcas == 0
    cerca = Nucleo(cfg={'perfilSuperficie': 1})
    cerca.recorrer(100, 0, 60, cam=lambda s: s)
    for x in (10.0, 25.0, 40.0, 55.0):
        assert q.p_de(x, 0.75)[0] == cerca.p_de(x, 0.75)[0] == 2, ('el barrido cubre los cuadros salteados', x)
    # presupuesto compartido: nunca más partículas por cuadro que el perfil
    r = Nucleo(cfg={'perfilSuperficie': 1})
    r.recorrer(100, 0, 2, cam=lambda s: s)
    n0 = r.G.PRUEBA.part
    r.auto(0, 3.0, 0.0, kmh=100, sec=GRAVEL)
    r.paso()
    assert r.G.PRUEBA.part - n0 <= 16


def test_red_y_fisica_apagadas_por_defecto_y_red_experimental_compacta():
    p = Nucleo()
    p.SIM.isOnlineRace = True
    p.recorrer(60, 0, 20)
    assert p.S.red.activa is False and p.REG.layout is None and len(p.lista(p.REG.enviados)) == 0
    assert p.S.diag().fisica is False
    f = Nucleo(cfg={'fisicaExperimental': 1})
    assert any('fisicaExperimental: sin conectar' in s for s in f.lista(f.REG.warn))
    CAPTURA = r'''
ENVIADOS_SUP = {}
function ac.OnlineEvent(layout, cb) CAP_LAYOUT = layout CAP_CB = cb return function(msg) ENVIADOS_SUP[#ENVIADOS_SUP + 1] = msg.m7datos return true end end
'''
    r = Nucleo(cfg={'redSuperficie': 1}, antes=CAPTURA)
    r.SIM.isOnlineRace = True
    r.recorrer(60, 0, 20)
    env = r.lista(r.G.ENVIADOS_SUP)
    assert env and all(len(m) % 10 == 0 and len(m) <= 150 for m in env)
    assert r.G.CAP_LAYOUT.m7clave.key == 'GenPistasM7Sup'
    # otro cliente aplica los eventos en las mismas celdas
    o = Nucleo()
    o2 = Nucleo(cfg={'redSuperficie': 1}, antes=CAPTURA)
    for m in env:
        o2.G.CAP_CB(o2.L.table_from({'index': 3}), o2.L.table_from({'m7datos': m}))
    assert o2.S.red.aplicados > 0 and o2.S.ncel() > 0 and o2.p_de(1.5, 0.75)[0] > 0
    assert o.S.ncel() == 0


def test_rendimiento_del_nucleo_8_autos_por_4_ruedas_en_luajit():
    p = Nucleo(cfg={'diagnostico': 0})
    p.SIM.carsCount = 8
    for i in range(8):
        p.auto(i, 10.0 + 8 * i, (i % 3) - 1.0, kmh=90, sec=GRAVEL if i % 2 else SNOW)
    p.paso()
    t0 = time.perf_counter()
    n = 300
    for k in range(n):
        for i in range(8):
            p.auto(i, 10.0 + 8 * i + 25 * k * DT, (i % 3) - 1.0, kmh=90, sec=GRAVEL if i % 2 else SNOW)
        p.script.update(DT)
    ms = (time.perf_counter() - t0) / n * 1000
    # referencia de la nube (incluye ponerAuto desde Python); la PC se mide en AC (PLAN_DE_TESTS.md §6)
    assert ms < 5.0, ms
    assert p.S.ncel() > 0
