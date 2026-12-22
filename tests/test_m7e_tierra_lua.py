"""M7-E (16/12/2026): familias «tierra» y «ripio» (src/superficie_tierra.js) sobre el núcleo de M7-E0, corriendo en LuaJIT 2.1 vía
`lupa` con el mismo `ac.*` simulado que M4/E0 (tests/test_charcos_lua.py). Comportamiento por pasadas (primera, segunda, varias),
cuatro ruedas, velocidades, seco/húmedo, varios autos, material desplazado, partículas, marcas, capa visual que sigue la geometría,
sonido, persistencia/reinicio y rendimiento con 8 autos.
Esto NO prueba nada en Assetto Corsa (aspecto, compilación del shader, FPS reales)."""
import json
import math
import time

import pytest

from test_m7e0_nucleo_lua import Nucleo, recta, DT  # noqa: E402  (mismo harness del núcleo)

SECC = ['ROAD', 'GRAVEL', 'CLAY', 'WET', 'SNOW']
ROAD, GRAVEL, CLAY, WET, SNOW = 0, 1, 2, 3, 4
# render que separa marcas del núcleo (46301) y capa de tierra/ripio (46310) del resto (gotas, capa del agua)
RENDER = r'''
QUADS = { nm = 0, capas = 0, tomar = false, marca = nil, ultCapa = nil }
local sq = render.shaderedQuad
function render.shaderedQuad(p)
  if p.cacheKey == 46301 then
    QUADS.nm = QUADS.nm + 1
    if QUADS.tomar then local c = p.values.gColor QUADS.marca = { c.r, c.g, c.b, c.mult } QUADS.tomar = false end
    return true
  end
  if p.cacheKey == 46310 then
    QUADS.capas = QUADS.capas + 1
    local u = QUADS.ultCapa or {}  -- sin crear tablas por quad (el costo del simulado no cuenta en las mediciones)
    u[1], u[2], u[3], u[4], u[5], u[6], u[7], u[8], u[9], u[10], u[11], u[12] = p.p1.x, p.p1.y, p.p1.z, p.p2.x, p.p2.y, p.p2.z, p.p3.x, p.p3.y, p.p3.z, p.p4.x, p.p4.y, p.p4.z
    QUADS.ultCapa = u
    return true
  end
  return sq(p)
end
'''
RAYO = r'''
physics = { raycastTrack = function(o, d, l) RAYOS = (RAYOS or 0) + 1 if o.y > 99.98 then return o.y - 99.98 end return -1 end }
'''


def sup_t(familias=('tierra', 'ripio'), **kw):
    s = recta(familias=familias, **kw)
    s['secciones'] = SECC
    return s


def hcel(key):
    return (key * 16807 % 2147483647) / 2147483647


class Tierra(Nucleo):
    def __init__(self, sup=None, cfg=None, store=None, antes='', **kw):
        super().__init__(sup=sup or sup_t(), cfg=cfg, store=store, prueba=False, antes=RENDER + antes, **kw)
        self.M = self.G.M7TIERRA
        self.Q = self.G.QUADS

    def fam(self, f):
        return self.M.fams[f]

    def campo(self, x, z, n):
        _, slot = self.p_de(x, z)
        return self.S.campo(slot, n) if slot else 0.0

    def clave(self, x, z):
        k = self.S.clave(x, z)
        return k[0] if isinstance(k, tuple) else k

    def seguir(self, kmh, x0, x1, sec, z=0.0, i=0):
        self.recorrer(kmh, x0, x1, z=z, i=i, sec=sec, cam=lambda s: s)

    def diag(self):
        for _ in range(40):  # el diagnóstico se publica cada 0,5 s
            self.paso()
        return json.loads(self.REG.mmf.texto)


def test_familias_completas_y_apagables():
    p = Tierra()
    assert p.S.activo is True
    for f in ('tierra', 'ripio'):
        F = p.fam(f)
        assert F.Q.activa == 1 and F.Q.nH > 0
    # agarre: ningún gancho de física (la física no cambia)
    assert p.L.eval("M7SUP.registrar({ id = 'tierra' }).agarre == nil and M7SUP.registrar({ id = 'ripio' }).agarre == nil")
    q = Tierra(cfg={'tierraActiva': 0})
    q.seguir(60, 0, 30, CLAY)
    assert q.p_de(15.0, 0.75)[0] == 2, 'apagada: el núcleo igual cuenta pasadas'
    assert q.campo(15.0, 0.75, 'H') == 0 and q.campo(15.0, 0.75, 'C') == 0
    assert q.campo(15.0, 0.25, 'L') == 0 and q.Q.capas == 0
    # solo ripio: tierra no está, ripio sí
    r = Tierra(sup=sup_t(familias=('ripio',)))
    assert r.M.fams.tierra is None and r.M.fams.ripio is not None


def test_regla_exacta_primera_segunda_y_varias_pasadas_tierra():
    cfg = {'tierraPasadasHuella': 2, 'tierraPasadasCompacta': 4}
    p = Tierra(cfg=cfg)
    x, z = 20.0, 0.75
    key = p.clave(x, z)
    fH, fC = 1 - 0.1 ** (1 / 4), 1 - 0.1 ** (1 / 8)
    dk = 1 * (0.85 + 0.3 * hcel(key))  # 60 km/h y loadK = 1 → d = 1
    H = C = 0.0
    estados = []
    for n in range(1, 7):
        p.seguir(60, 0, 40, CLAY)
        for _ in range(2):  # delantera y trasera del mismo lado = 2 pasadas de rueda por pasada de auto
            H += (1 - H) * min(1, fH * dk)
            C += (1 - C) * min(1, fC * dk)
        _, slot = p.p_de(x, z)
        assert p.S.campo(slot, 'P') == 2 * n
        assert abs(p.S.campo(slot, 'H') - H) < 1e-9 and abs(p.S.campo(slot, 'C') - C) < 1e-9, n
        estados.append(p.fam('tierra').estadoCelda(slot))
    # 1.ª pasada: marcada; con las pasadas configuradas llega a huella y después a compactada; nunca retrocede sin recuperación
    assert estados[0] == 1 and 2 in estados and estados[-1] == 3
    assert estados == sorted(estados)
    lleg = p.fam('tierra').est.llegaron
    assert lleg[1] > 0 and lleg[2] > 0 and lleg[3] > 0


def test_cuatro_ruedas_dos_rodadas_y_material_a_los_costados():
    p = Tierra()
    p.seguir(60, 0, 40, CLAY)
    for z in (0.75, -0.75):  # las dos líneas de ruedas: rodadas con huella y compactación
        assert p.p_de(20.0, z)[0] == 2 and p.campo(20.0, z, 'H') > 0 and p.campo(20.0, z, 'C') > 0
    # cordones: a los dos lados de cada línea (afuera y en el medio del auto), sin pasadas propias
    for z in (1.25, 0.25, -0.25, -1.25):
        assert p.p_de(20.0, z)[0] == 0 and p.campo(20.0, z, 'L') > 0, z
    assert p.campo(20.0, 3.0, 'L') == 0
    # el material sale de la rodada (R) y lo desplazado se cuenta
    assert p.campo(20.0, 0.75, 'R') > 0 and p.fam('tierra').est.desplazado > 0
    # varias pasadas: el cordón crece y la rodada suelta cada vez menos material (compactada)
    l1, r1 = p.campo(20.0, 1.25, 'L'), p.campo(20.0, 0.75, 'R')
    for _ in range(4):
        p.seguir(60, 0, 40, CLAY)
    l5, r5 = p.campo(20.0, 1.25, 'L'), p.campo(20.0, 0.75, 'R')
    assert l5 > l1 and r5 > r1 and (r5 - r1) / 4 < r1, 'cada pasada saca menos que la primera'


def test_cordon_pisado_se_aplasta_y_sigue_hacia_afuera():
    p = Tierra()
    p.seguir(60, 0, 40, CLAY)
    l0 = p.campo(20.0, 1.25, 'L')
    p.seguir(60, 0, 40, CLAY, z=0.5)  # ahora la rueda izquierda pasa sobre el cordón exterior (t ≈ 1,25)
    assert p.campo(20.0, 1.25, 'L') < l0 and p.campo(20.0, 1.75, 'L') > 0


def test_velocidad_polvo_y_humedad():
    polvo, H = [], []
    for kmh in (10, 30, 90):
        p = Tierra()
        p.seguir(kmh, 0, 60, CLAY)
        polvo.append(p.fam('tierra').est.polvo)
        H.append(p.campo(30.0, 0.75, 'H'))
    assert polvo[0] == 0 < polvo[1] < polvo[2], polvo
    assert H[0] < H[1] <= H[2] + 1e-12, 'intensidad: crece con la velocidad y satura (curva de M4)'
    # húmedo (WET): sin polvo, huella más profunda, menos compactación, terrones con el pool común
    s, w = Tierra(), Tierra()
    s.seguir(90, 0, 60, CLAY)
    w.seguir(90, 0, 60, WET)
    assert w.fam('tierra').est.polvo == 0 and s.fam('tierra').est.polvo > 0
    assert w.campo(30.0, 0.75, 'H') > s.campo(30.0, 0.75, 'H') and w.campo(30.0, 0.75, 'C') < s.campo(30.0, 0.75, 'C')
    assert w.fam('tierra').est.terrones > 0 and s.fam('tierra').est.terrones == 0 and w.REG.gotas > 0
    # humedad global configurable para CLAY
    h = Tierra(cfg={'tierraHumedad': 1})
    h.seguir(90, 0, 60, CLAY)
    assert h.fam('tierra').est.polvo == 0


def test_ripio_piedras_polvo_bordes_y_agotamiento_del_material_suelto():
    p = Tierra()
    p.seguir(80, 0, 60, GRAVEL)
    R = p.fam('ripio').est
    assert R.piedras > 0 and R.polvo > 0 and R.terrones == 0 and p.REG.humo > 0
    assert p.campo(30.0, 0.75, 'R') > p.campo(30.0, 0.75, 'C') * 0 and p.campo(30.0, 1.25, 'L') > 0
    assert p.p_de(30.0, 0.75)[0] == 2
    # ripio suelta más material que la tierra por pasada (piedra suelta)
    t = Tierra()
    t.seguir(80, 0, 60, CLAY)
    assert p.campo(30.0, 1.25, 'L') > t.campo(30.0, 1.25, 'L')
    # varias pasadas: la rodada queda sin piedra suelta (R alto, compactada) → menos piedras por pasada
    primera = R.piedras
    for _ in range(10):
        p.seguir(80, 0, 60, GRAVEL)
    despues = (R.piedras - primera) / 10
    assert despues < primera, (primera, despues)
    assert p.campo(30.0, 0.75, 'R') > 0.5


def test_varios_autos_contribuyen_a_las_mismas_celdas():
    a = Tierra()
    a.SIM.carsCount = 2
    a.recorrer(60, 0, 40, i=0, sec=CLAY, quietos=[(1, -100.0)], cam=lambda s: s)
    a.recorrer(60, 0, 40, i=1, sec=CLAY, quietos=[(0, -100.0)], cam=lambda s: s)
    b = Tierra()
    b.seguir(60, 0, 40, CLAY)
    b.seguir(60, 0, 40, CLAY)
    for z in (0.75, -0.75):
        assert a.p_de(20.0, z)[0] == 4
        for n in ('H', 'C', 'R'):
            assert abs(a.campo(20.0, z, n) - b.campo(20.0, z, n)) < 1e-12, 'dos autos = un auto dos veces'
    # sonido: un loop por auto cercano, como mucho 3 por familia
    assert len(a.fam('tierra').loops) == 3


def test_marcas_cambian_con_el_estado_y_tienen_tope():
    p = Tierra(cfg={'perfilSuperficie': 1})
    p.seguir(60, 0, 40, CLAY)
    p.G.QUADS.tomar = True
    p.paso()
    m1 = [p.Q.marca[i] for i in (1, 2, 3, 4)]
    for _ in range(8):
        p.seguir(60, 0, 40, CLAY)
    p.G.QUADS.tomar = True
    p.paso()
    m9 = [p.Q.marca[i] for i in (1, 2, 3, 4)]
    assert m9[0] < m1[0] and m9[1] < m1[1], ('huella marcada: marca más oscura', m1, m9)
    assert 0 < p.S.marcasVivas() <= 512
    # sin marcas por configuración
    q = Tierra(cfg={'tierraMarcas': 0})
    q.seguir(60, 0, 40, CLAY)
    assert q.Q.nm == 0 and q.S.marcasVivas() == 0


def test_capa_sigue_el_eje_y_la_pendiente_con_tope_por_perfil():
    p = Tierra()
    # cuesta del 10 % y peralte: la altura del contacto cambia con x
    v = 60 / 3.6
    s = 0.0
    while s < 40:
        p.G.ponerAuto(0, s, 0.0, 0.0, 60, 100 + 0.1 * s)
        for w in range(4):
            W = p.G.CARS[0].wheels[w]
            W.surfaceSectionIndex = CLAY
            W.contactPoint.y = 100 - 0.02 + 0.1 * W.contactPoint.x  # cada rueda sobre la cuesta
        p.SIM.cameraPosition = p.G.vec3(s, 102 + 0.1 * s, 0)
        p.paso()
        s += v * DT
    u = p.Q.ultCapa
    pts = [(u[i], u[i + 1], u[i + 2]) for i in (1, 4, 7, 10)]
    for (x, y, z) in pts:
        assert abs(y - (100 - 0.02 + 0.1 * x + 0.012)) < 0.01, ('el parche se apoya en la pendiente', x, y)
    assert p.fam('tierra').est.dibujados <= p.M.pcapa.parches
    # perfil bajo: menos parches y radio menor
    b = Tierra(cfg={'perfilSuperficie': 1})
    b.SIM.cameraPosition = b.G.vec3(0, 102, 0)
    b.recorrer(60, 0, 200, sec=CLAY, cam=lambda s: s)
    assert 0 < b.fam('tierra').est.dibujados <= 120 and b.M.pcapa.radio == 40
    # cámara lejos: nada dibujado, el estado sigue
    f = Tierra()
    f.recorrer(60, 0, 40, sec=CLAY, cam=lambda s: s + 500)
    assert f.Q.capas == 0 and f.campo(20.0, 0.75, 'H') > 0


def test_capa_en_curva_sigue_el_eje():
    pts = [[150 * math.sin(a / 150), 150 - 150 * math.cos(a / 150)] for a in [k * 2.0 for k in range(-150, 300)]]
    sup = {'pts': pts, 'pre': 300, 'familias': ['tierra'], 'secciones': SECC}
    p = Tierra(sup=sup)
    # el auto sobre el eje (en AC: Z = −y del generador)
    for k in range(0, 200):
        a = k * 0.3 / 150
        x, z = 150 * math.sin(a), -(150 - 150 * math.cos(a))
        p.G.ponerAuto(0, x, z, -a, 60)
        for w in range(4):
            p.G.CARS[0].wheels[w].surfaceSectionIndex = CLAY
        p.SIM.cameraPosition = p.G.vec3(x, 102, z)
        p.paso()
    u = p.Q.ultCapa
    assert u is not None
    # las 4 esquinas del parche están a la distancia del eje esperada (radio 150 ± t), no en una grilla de mundo
    rs = sorted(round(math.hypot(u[i], u[i + 2] + 150), 1) for i in (1, 4, 7, 10))
    assert all(abs(r - round(r)) < 0.06 for r in rs) and rs[-1] - rs[0] == pytest.approx(1.0, abs=0.06), rs


def test_recuperacion_configurable():
    p = Tierra(cfg={'tierraRecuperacion': 0.5})
    p.seguir(60, 0, 40, CLAY)
    h1 = p.campo(20.0, 0.75, 'H')
    p.auto(0, -300.0, 0.0, kmh=0, sec=ROAD)
    for _ in range(2):
        p.script.update(3600.0)  # dos horas sin tránsito
    p.seguir(60, 0, 40, CLAY)
    key = p.clave(20.0, 0.75)
    fH, dk = 1 - 0.1 ** (1 / 12), 0.85 + 0.3 * hcel(key)
    hr = h1 * 0.25  # (1 − 0,5)^2
    for _ in range(2):
        hr += (1 - hr) * fH * dk
    assert abs(p.campo(20.0, 0.75, 'H') - hr) < 2e-4  # (la recuperación también cuenta los segundos de manejo entre pasadas)
    sin = Tierra()
    sin.seguir(60, 0, 40, CLAY)
    sin.auto(0, -300.0, 0.0, kmh=0, sec=ROAD)
    sin.script.update(7200.0)
    sin.seguir(60, 0, 40, CLAY)
    assert sin.campo(20.0, 0.75, 'H') > p.campo(20.0, 0.75, 'H'), 'por defecto la pista no se recupera'


def test_persistencia_reinicio_y_capa_de_lo_cargado():
    cfg = {'persistenciaSuperficie': 1}
    p = Tierra(cfg=cfg)
    # cortos: el núcleo guarda como mucho 2 272 celdas por sector (50 kB) y prioriza las de más pasadas (los cordones tienen 0)
    p.seguir(60, 0, 20, CLAY)
    p.seguir(80, 100, 120, GRAVEL)
    vals = {n: p.campo(10.0, 0.75, n) for n in ('H', 'C', 'R')}
    lr = p.campo(110.0, 1.25, 'L')
    p.REG.release()
    st = dict(p.store.items())
    q = Tierra(cfg=cfg, store=st, antes=RAYO)
    for n, v in vals.items():
        assert abs(q.campo(10.0, 0.75, n) - v) <= 1 / 255 + 1e-9, n
    assert lr > 0 and abs(q.campo(110.0, 1.25, 'L') - lr) <= 1 / 255 + 1e-9
    assert q.fam('tierra').est.pasadas == 0 and q.M.fams.tierra.parches() == 0
    # un auto quieto cerca: la exploración descubre los parches cargados y se dibujan con la altura del rayo
    for _ in range(160):
        q.auto(0, 10.0, 5.0, kmh=0, sec=ROAD)
        q.SIM.cameraPosition = q.G.vec3(10, 102, 0)
        q.paso()
    assert q.fam('tierra').est.descubiertos > 0 and q.Q.capas > 0 and q.G.RAYOS > 0
    # reinicio manual: nada cargado, nada dibujado
    m = Tierra(cfg={'persistenciaSuperficie': 1, 'restablecerSuperficie': 1}, store=st)
    for _ in range(160):
        m.auto(0, 20.0, 5.0, kmh=0, sec=ROAD)
        m.paso()
    assert m.S.ncel() == 0 and m.Q.capas == 0
    # etapa (defecto): sesión nueva → pista intacta y la lista de parches se vacía sola
    e = Tierra()
    e.seguir(60, 0, 40, CLAY)
    assert e.M.fams.tierra.parches() > 0
    e.REG.sesion(0, True)
    for _ in range(40):
        e.paso()
    assert e.S.ncel() == 0 and e.M.fams.tierra.parches() == 0


def test_sonido_por_auto_y_diagnostico():
    p = Tierra()
    p.seguir(80, 0, 40, GRAVEL)
    loops = p.fam('ripio').loops
    assert loops[1].ev.starts >= 1 and loops[1].vol > 0.01
    d = p.diag()
    assert d['ripio']['pasadas'] > 0 and d['ripio']['piedras'] > 0 and d['ripio']['sonido'] >= 1
    # detenido lejos: el loop baja a 0 y se detiene
    for _ in range(120):
        p.auto(0, 300.0, 0.0, kmh=0, sec=ROAD)
        p.paso()
    assert loops[1].vol < 0.01 and loops[1].ev.playing is False
    q = Tierra(cfg={'ripioSonido': 0})
    assert len(q.fam('ripio').loops) == 0


def test_presupuesto_de_particulas_compartido():
    p = Tierra(cfg={'perfilSuperficie': 1})  # bajo: 16 partículas nuevas por cuadro entre todos
    p.SIM.carsCount = 8
    for _ in range(60):
        antes = p.fam('ripio').est.polvo + p.fam('ripio').est.piedras
        for i in range(8):
            p.auto(i, 10.0 + 2 * i, (i % 3) - 1.0, kmh=120, sec=GRAVEL)
        p.SIM.cameraPosition = p.G.vec3(15, 102, 0)
        p.paso()
        despues = p.fam('ripio').est.polvo + p.fam('ripio').est.piedras
        assert despues - antes <= 16


def test_rendimiento_8_autos_tierra_y_ripio_en_luajit():
    p = Tierra(cfg={'diagnostico': 0})
    p.SIM.carsCount = 8

    def mover(k):
        for i in range(8):
            p.auto(i, 10.0 + 8 * i + 25 * k * DT, (i % 3) - 1.0, kmh=90, sec=GRAVEL if i % 2 else CLAY)
        p.SIM.cameraPosition = p.G.vec3(40 + 25 * k * DT, 102, 0)

    mover(0)
    p.paso()
    n = 300
    t0 = time.perf_counter()
    for k in range(1, n + 1):
        mover(k)
        p.paso()
    ms = (time.perf_counter() - t0) / n * 1000
    # referencia de la nube (incluye mover los autos desde Python y el dibujo simulado); la PC se mide en AC
    assert ms < 5.0, ms
    assert p.fam('tierra').est.dibujados > 0 and p.fam('ripio').est.dibujados > 0
