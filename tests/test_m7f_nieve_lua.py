"""M7-F (16/12/2026): nieve y hielo dinámicos (src/superficie_nieve.js) sobre el núcleo de M7-E0, corriendo en LuaJIT 2.1 vía `lupa`
con el `ac.*` simulado de M4 (tests/test_charcos_lua.py: APIs de la sonda P0 en la PC).

Comportamiento: primera, segunda y varias pasadas; cuatro ruedas; velocidades; varios autos en la misma celda; la nieve no se vuelve
hielo; pulido, rayado, nieve arrastrada y agua sobre el hielo; partículas, sonido y parches con tope; recuperación; configuración;
persistencia y reinicio; red (pasada sin rueda); rendimiento (referencia de la nube). Solo visual: ningún test toca la física.
Esto NO prueba nada en Assetto Corsa (aspecto, FPS reales)."""
import json
import time

import pytest

pytest.importorskip('lupa')
from test_m7e0_nucleo_lua import DT, ICE, ROAD, SNOW, Nucleo, recta  # noqa: E402  (mismo ac.* simulado y mismo eje recto)

# el mock de M4 cuenta como «capa» todo quad sin pos y lee gA0..gA3: las marcas del núcleo no los tienen → se cuentan aparte
MARCAS = r'''
local q0 = render.shaderedQuad
function render.shaderedQuad(p)
  if p.values and p.values.gA0 == nil and not p.pos then MARCAS_DIB = (MARCAS_DIB or 0) + 1 return true end
  if p.values and p.values.gW0 then PARCHES_DIB = (PARCHES_DIB or 0) + 1 PARCHE_SH = p.shader end
  return q0(p)
end
'''
CAPTURA_RED = r'''
function ac.OnlineEvent(layout, cb) CAP_CB = cb return function(msg) return true end end
'''


class Pista(Nucleo):
    def __init__(self, cfg=None, store=None, sup=None, antes=''):
        super().__init__(sup=sup or recta(), cfg=cfg, store=store, prueba=False, antes=MARCAS + antes)
        self.N = self.G.M7NIEVE

    def correr(self, kmh, x0, x1, sec=lambda x: SNOW, i=0, z=0.0, slip=None, agua=None, cam=True, quietos=()):
        """auto i de x0 a x1; sec(x) da la sección bajo CADA rueda según su posición (bordes nieve/hielo)"""
        v, s = kmh / 3.6, x0
        while s < x1:
            for j, xj in quietos:
                self.auto(j, xj, 30.0, kmh=0, sec=ROAD)
            self.G.ponerAuto(i, s, z, 0.0, kmh)
            ws = self.G.CARS[i].wheels
            for w in range(4):
                ws[w].surfaceSectionIndex = sec(ws[w].contactPoint.x)
                if slip is not None:
                    ws[w].ndSlip = slip
                if agua is not None:
                    ws[w].waterThickness = agua
            if cam:
                self.SIM.cameraPosition = self.G.vec3(s, 101, 0)
            self.paso()
            s += v * DT

    def celda(self, x, z):
        n, slot = self.p_de(x, z)
        return {k: self.S.campo(slot, k) for k in 'PCRLHSA'} if slot else None

    def est(self):
        return dict(self.N.est.items())


def todos_los_s(p, x0, x1):
    """máximo de S en todas las celdas de la franja (±8 m)"""
    m = 0.0
    x = x0
    while x < x1:
        z = -7.875
        while z < 8:
            _, slot = p.p_de(x, z)
            if slot:
                m = max(m, p.S.campo(slot, 'S'))
            z += 0.25
        x += 0.25
    return m


# ------------------------------------------------------------------------------------------------ nieve
def test_nieve_primera_segunda_y_varias_pasadas():
    p = Pista()
    hist = []
    for k in range(1, 11):
        p.correr(60, 0, 40)
        if k in (1, 2, 5, 10):
            hist.append((k, p.celda(20, 0.75), p.celda(20, 1.125), p.celda(20, 0.25)))
    (_, r1, e1, m1), (_, r2, e2, m2), (_, r5, e5, _), (_, r10, e10, _) = hist
    # 1.ª pasada: huella nueva marcada, nieve suelta desplazada (cordón exterior y camellón entre las ruedas), todavía poco compacta
    assert r1['P'] == 2 and r1['H'] > 0.5 and 0.2 < r1['C'] < 0.45 and 0.4 < r1['R'] < 0.65
    assert e1['P'] == 0 and e1['L'] > 0.2 and m1['L'] > 0.2 and e1['H'] == 0 and e1['C'] == 0
    # 2.ª: más compacta, menos suelta en la rodada (R sube), la huella crece MENOS que en la primera, más nieve al costado
    assert r2['C'] > r1['C'] and r2['R'] > r1['R'] and (r2['H'] - r1['H']) < r1['H'] and e2['L'] > e1['L']
    # varias: rodada compactada y removida, la diferencia dentro/fuera de la trayectoria se mantiene
    assert r5['C'] > 0.8 and r5['R'] > 0.95 and r10['C'] > 0.95 and r10['R'] > 0.99
    assert e10['C'] == 0 and e10['H'] == 0 and e10['L'] >= e5['L'] > 0
    assert all(c['S'] == 0 for c in (r1, r2, r5, r10, e10))
    # nada fuera de la rodada ni del costado inmediato
    assert p.celda(20, 3.0) is None and p.celda(20, -3.0) is None


def test_nieve_no_se_vuelve_hielo_con_50_pasadas():
    p = Pista()
    for _ in range(50):
        p.correr(90, 0, 25)
    r = p.celda(12, 0.75)
    assert r['P'] == 100 and 0.99 < r['C'] <= 1 and r['H'] <= 1
    assert todos_los_s(p, 0, 25) == 0, 'la nieve nunca escribe S (pulido)'
    assert p.est()['hielo'] == 0


def test_cuatro_ruedas_delantera_y_trasera_y_los_dos_lados():
    p = Pista()
    p.correr(60, 0, 40)
    for z in (0.75, -0.75):
        c = p.celda(20, z)
        assert c['P'] == 2 and c['H'] > 0.5
    # solo las delanteras en nieve (traseras en asfalto, x < 0): una pasada de rueda por celda
    q = Pista()
    q.correr(60, 20.0, 21.3, sec=lambda x: SNOW if x >= 21.0 else ROAD)
    c = q.celda(21.5, 0.75)
    assert c['P'] == 1
    assert abs(c['H'] - min(1, 0.55 * 1.0)) < 1e-9, 'primera pasada de rueda sobre nieve intacta: huella 0,55 (d = 1 a 60 km/h)'


def test_intensidad_y_polvo_crecen_con_la_velocidad():
    H, C, polvo = [], [], []
    for kmh in (20, 60, 120):
        p = Pista()
        p.correr(kmh, 0, 60)
        c = p.celda(30, 0.75)
        H.append(c['H'])
        C.append(c['C'])
        polvo.append(p.est()['polvo'] / (60 / (kmh / 3.6)))  # por segundo
    assert H[0] < H[1] <= H[2] + 1e-12 and C[0] < C[1] and abs(C[1] - C[2]) < 1e-12, (H, C)
    assert polvo[0] < polvo[1] < polvo[2], polvo
    q = Pista()
    q.correr(8, 0, 10)  # < 3 m/s: sin polvo
    assert q.est()['polvo'] == 0


def test_varios_autos_en_la_misma_celda_igual_que_un_auto_dos_veces():
    a = Pista()
    a.SIM.carsCount = 2
    a.correr(60, 0, 40, i=0, quietos=[(1, -100.0)])
    a.correr(60, 0, 40, i=1, quietos=[(0, -100.0)])
    b = Pista()
    b.correr(60, 0, 40)
    b.correr(60, 0, 40)
    for x, z in ((15, 0.75), (25, -0.75), (20, 1.125), (20, 0.25)):
        ca, cb = a.celda(x, z), b.celda(x, z)
        assert ca['P'] == cb['P']
        for k in 'CRLH':
            assert abs(ca[k] - cb[k]) < 1e-9, (x, z, k)
    assert a.celda(15, 0.75)['P'] == 4


def test_polvo_terrones_con_nieve_suelta_y_menos_con_compactada():
    p = Pista()
    p.correr(110, 0, 100)
    e1 = p.est()
    assert e1['polvo'] > 0 and e1['terrones'] > 0 and p.REG.humo == e1['polvo']
    for _ in range(8):
        p.correr(110, 0, 100)
    antes = p.est()
    p.correr(110, 0, 100)
    d = {k: p.est()[k] - antes[k] for k in ('polvo', 'terrones')}
    assert d['polvo'] < e1['polvo'] and d['terrones'] < e1['terrones'], (e1, d)


def test_sonido_crujido_por_auto_con_tope_y_solo_en_nieve():
    p = Pista()
    p.correr(60, 0, 10, sec=lambda x: ROAD)
    assert len(p.lista(p.REG.eventos)) == 0, 'sin nieve no se crea audio'
    p.SIM.carsCount = 4
    vols = []
    v, s = 60 / 3.6, 0.0
    while s < 30:
        for i in range(4):
            p.G.ponerAuto(i, s + 6 * i, (i % 2) * 2.0 - 1.0, 0.0, 60)
            for w in range(4):
                p.G.CARS[i].wheels[w].surfaceSectionIndex = SNOW
        p.SIM.cameraPosition = p.G.vec3(s, 101, 0)
        p.paso()
        vols.append(max(e.volume for e in p.lista(p.REG.eventos)))
        s += v * DT
    ev = p.lista(p.REG.eventos)
    assert len(ev) == 2, 'máximo 2 loops (nunca uno por rueda ni por auto)'
    assert all('nieve_crujido.wav' in e.p.filename and e.p.loop for e in ev)
    assert max(vols) > 0.2 and any(e.starts > 0 for e in ev)
    s0 = Pista(cfg={'nieveSonido': 0})
    s0.correr(60, 0, 20)
    assert len(s0.lista(s0.REG.eventos)) == 0


# ------------------------------------------------------------------------------------------------ hielo
def test_hielo_pulido_progresivo_y_mas_con_patinamiento():
    p = Pista()
    S = []
    for k in range(1, 11):
        p.correr(60, 0, 40, sec=lambda x: ICE)
        S.append(p.celda(20, 0.75)['S'])
    assert 0 < S[0] < S[1] < S[4] < S[9] < 1 and S[0] < 0.25 and S[9] > 0.85, S
    c = p.celda(20, 0.75)
    assert c['C'] == 0 and c['H'] == 0 and c['R'] == 0, 'sin clavos no hay rayado; el hielo no usa compactación ni huella'
    assert p.celda(20, 1.125) is None, 'el hielo no desplaza material'
    q = Pista()
    q.correr(60, 0, 40, sec=lambda x: ICE, slip=0.6)
    assert q.celda(20, 0.75)['S'] > S[0] * 1.5
    k = Pista(cfg={'hieloClavos': 1})
    k.correr(60, 0, 40, sec=lambda x: ICE)
    assert k.celda(20, 0.75)['R'] > 0.2 and k.est()['cristales'] > 0


def test_borde_nieve_hielo_nieve_arrastrada_y_agua():
    p = Pista()
    p.correr(60, 60, 140, sec=lambda x: SNOW if x < 100 else ICE)
    L = [p.celda(x, 0.75)['L'] for x in (100.6, 103, 106, 112)]
    assert L[0] > L[1] > L[2] > 0 and L[3] == 0, L
    assert p.celda(95, 0.75)['S'] == 0 and p.celda(105, 0.75)['S'] > 0
    # pasadas sin venir de la nieve van gastando la nieve arrastrada
    l0 = p.celda(103, 0.75)['L']
    p.correr(60, 101, 140, sec=lambda x: ICE)
    assert p.celda(103, 0.75)['L'] < l0
    # agua bajo la rueda (wheel.waterThickness: campo visto en la PC) → película de agua y gotas
    p.correr(60, 101, 140, sec=lambda x: ICE, agua=0.004)
    assert p.celda(120, 0.75)['A'] == 1 and p.est()['gotas'] > 0
    p.correr(60, 101, 140, sec=lambda x: ICE, agua=0.0)
    assert 0.5 < p.celda(120, 0.75)['A'] < 1, 'el tránsito sin agua nueva la va secando'


def test_clima_solo_visual_y_solo_si_csp_lo_da():
    p = Pista()
    p.correr(60, 0, 20, sec=lambda x: ICE)
    assert p.celda(10, 0.75)['A'] == 0 and p.N.clima.lluvia == 0
    p.SIM.rainWetness = 1
    p.paso(dt=1.0)  # el clima se lee una vez por segundo
    p.correr(60, 0, 20, sec=lambda x: ICE)
    assert p.celda(10, 0.75)['A'] > 0.5
    t = Pista()
    t.SIM.ambientTemperature = 6
    t.correr(60, 0, 20, sec=lambda x: SNOW if x < 10 else ICE)
    assert t.N.clima.hum == 1 and t.celda(15, 0.75)['A'] >= 0.5
    n = Pista(cfg={'nieveClima': 0})
    n.SIM.rainWetness = 1
    n.correr(60, 0, 20, sec=lambda x: ICE)
    assert n.celda(10, 0.75)['A'] == 0


# ------------------------------------------------------------------------------------------------ configuración
def test_reglas_configurables():
    base = Pista()
    base.correr(60, 0, 40)
    c0 = base.celda(20, 0.75)
    fuerte = Pista(cfg={'nieveIntensidad': 2})
    fuerte.correr(60, 0, 40)
    assert fuerte.celda(20, 0.75)['C'] > c0['C']
    rapido = Pista(cfg={'nievePasadas': 4})  # 4 pasadas de rueda (2 autos) para compactar al 95 %
    for _ in range(2):
        rapido.correr(60, 0, 40)
    assert rapido.celda(20, 0.75)['C'] >= 0.95 - 1e-9
    apagado = Pista(cfg={'nieveDinamica': 0})
    apagado.correr(60, 0, 40)
    c = apagado.celda(20, 0.75)
    assert c['P'] == 2 and c['C'] == c['H'] == c['R'] == 0 and apagado.est()['polvo'] == 0
    assert apagado.G.MARCAS_DIB is None, 'sin reglas tampoco hay marcas'
    sin_huellas = Pista(cfg={'nieveHuellas': 0, 'nieveCapa': 0})
    sin_huellas.correr(60, 0, 40)
    assert sin_huellas.G.MARCAS_DIB is None and sin_huellas.G.PARCHES_DIB is None and sin_huellas.celda(20, 0.75)['C'] > 0


def test_recuperacion_configurable():
    def con(rec):
        p = Pista(cfg={'nieveRecuperacion': rec})
        p.correr(60, 0, 40)
        h1 = p.celda(20, 0.75)['H']
        pk = p.N.parche(p.S.clave(20, 0.75)[0])
        v1 = p.N.recalcular(pk).A[4 * 2 + 3 + 1] if pk else None
        for _ in range(120):  # 2 minutos sin tránsito
            p.paso(dt=1.0)
        v2 = p.N.recalcular(pk).A[4 * 2 + 3 + 1] if pk else None
        p.correr(60, 0, 40)
        return h1, p.celda(20, 0.75)['H'], v1, v2
    h1, h2, v1, v2 = con(0)
    r1, r2, w1, w2 = con(0.5)
    assert abs(h1 - r1) < 0.01 and r2 < h2 - 0.05, 'con recuperación la huella se rellena entre pasadas'
    assert v1 == v2 and w2 < w1, 'y el parche visible también se va rellenando sin pasadas'


# ------------------------------------------------------------------------------------------------ dibujo
def test_parches_con_tope_lod_y_modo_multiplicar():
    p = Pista(cfg={'perfilSuperficie': 1})  # bajo: 96 parches dibujados por cuadro
    p.correr(80, 0, 400)
    assert p.N.nParches() > 96 and p.N.dibujo.parches <= 96 and p.N.topeDib == 96
    assert p.G.PARCHES_DIB > 0 and p.G.MARCAS_DIB > 0
    bl = p.lista(p.REG.blend)
    assert 5 in bl and bl[-1] == 1, 'multiplicar para los parches y vuelta a AlphaBlend'
    # cámara lejos de todo (> lodParches): nada
    p.SIM.cameraPosition = p.G.vec3(3000, 101, 0)
    p.paso()
    assert p.N.dibujo.parches == 0
    # los valores del parche son los de las celdas (nieve: H, C, L, R)
    q = Pista()
    q.correr(60, 0, 40)
    key = q.S.clave(20, 0.75)[0]
    V = q.N.recalcular(q.N.parche(key))
    vals = [V.A[i + 1] for i in range(16)]
    assert max(vals) == pytest.approx(max(q.celda(20 + dx * 0.25, 0.75)['H'] for dx in range(-4, 5)), abs=0.2) and max(vals) > 0.5


# ------------------------------------------------------------------------------------------------ persistencia, red, inerte
def test_persistencia_reinicio_y_lo_guardado_se_ve_al_cargar():
    cfg = {'persistenciaSuperficie': 1}
    p = Pista(cfg=cfg)
    for _ in range(3):
        p.correr(60, 0, 40)
    p.correr(60, 100, 140, sec=lambda x: ICE)
    p.REG.release()
    st = dict(p.store.items())
    q = Pista(cfg=cfg, store=st)
    for x, z in ((20, 0.75), (20, 1.125), (120, 0.75)):
        a, b = p.celda(x, z), q.celda(x, z)
        for k in 'PCRLHS':
            assert abs(a[k] - b[k]) <= 1 / 255 + 1e-9, (x, z, k)
    assert q.N.nParches() == 0
    q.SIM.cameraPosition = q.G.vec3(20, 101, 0)
    for _ in range(60):  # el escaneo cerca de la cámara encuentra lo cargado (2 filas de 1 m por cuadro)
        q.paso()
    assert q.N.nParches() > 0 and q.G.PARCHES_DIB > 0 and q.N.est.escaneadas > 0
    # etapa (defecto): sesión nueva → pista intacta (celdas y parches)
    e = Pista()
    e.correr(60, 0, 40)
    e.REG.sesion(0, True)
    e.paso()
    assert e.S.ncel() == 0 and e.N.nParches() == 0 and e.N.dibujo.parches == 0


def test_pasada_por_red_sin_rueda_no_falla():
    p = Pista(cfg={'redSuperficie': 1}, antes=CAPTURA_RED)
    msg = ''
    for x, sec_num in ((20, 5), (30, 6)):
        k = p.S.clave(x, 0.75)[0]
        msg += '%07x%x%02x' % (k, sec_num, 255)
    p.G.CAP_CB(p.L.table_from({'index': 2}), p.L.table_from({'m7datos': msg}))
    assert p.S.red.aplicados == 2
    assert p.celda(20, 0.75)['C'] > 0 and p.celda(30, 0.75)['S'] > 0
    assert not p.lista(p.REG.warn)


def test_inerte_sin_nieve_ni_hielo():
    p = Pista()
    p.correr(60, 0, 40, sec=lambda x: ROAD)
    assert p.N.usado is False and p.S.ncel() == 0 and p.N.nParches() == 0
    assert not p.lista(p.REG.eventos) and p.REG.humo == 0 and p.G.PARCHES_DIB is None
    mmf = json.loads(p.REG.mmf.texto)
    assert 'nieve' not in mmf
    p.correr(60, 0, 40)
    d = json.loads(p.REG.mmf.texto)
    assert d['nieve']['est']['nieve'] > 0 and d['nieve']['parches'] > 0, 'el diagnóstico aparece al pisar nieve'


# ------------------------------------------------------------------------------------------------ rendimiento
def test_rendimiento_8_autos_en_nieve_y_hielo_con_dibujo():
    p = Pista(cfg={'diagnostico': 0})
    p.SIM.carsCount = 8
    sec = lambda x: SNOW if (x // 50) % 2 == 0 else ICE
    def poner(k):
        for i in range(8):
            p.G.ponerAuto(i, 10.0 + 8 * i + 25 * k * DT, (i % 3) - 1.0, 0.0, 90)
            for w in range(4):
                ws = p.G.CARS[i].wheels[w]
                ws.surfaceSectionIndex = sec(ws.contactPoint.x)
        p.SIM.cameraPosition = p.G.vec3(40 + 25 * k * DT, 101, 0)
    for k in range(60):
        poner(k)
        p.paso()
    t0 = time.perf_counter()
    n = 300
    for k in range(60, 60 + n):
        poner(k)
        p.paso()
    ms = (time.perf_counter() - t0) / n * 1000
    # referencia de la nube (incluye ponerAuto desde Python y el dibujo simulado); la PC se mide en AC (PLAN_DE_TESTS.md §6)
    assert ms < 8.0, ms
    assert p.N.dibujo.parches <= p.N.topeDib and p.est()['nieve'] > 0 and p.est()['hielo'] > 0


# ------------------------------------------------------------------------------------------------ convivencia con M7-E
def test_tierra_ripio_nieve_y_hielo_en_el_mismo_lua():
    """las cuatro familias activas en un solo script (M7-E + M7-F): cada superficie aplica solo sus reglas, sin errores"""
    pytest.importorskip('test_m7e_tierra_lua')
    sup = recta(familias=('tierra', 'ripio', 'nieve', 'hielo'))
    sup['secciones'] = ['ROAD', 'GRAVEL', 'CLAY', 'SNOW', 'ICE']
    G_, C_, S_, I_ = 1, 2, 3, 4
    p = Pista(sup=sup)
    assert p.G.M7TIERRA is not None and p.G.M7NIEVE is not None
    fams = list(p.S.diag().familias.values())
    assert fams == ['tierra', 'ripio', 'nieve', 'hielo'], fams
    tramos = lambda x: C_ if x < 50 else (G_ if x < 100 else (S_ if x < 150 else I_))
    for _ in range(3):
        p.correr(60, 0, 200, sec=tramos)
    assert not p.lista(p.REG.warn), p.lista(p.REG.warn)
    tierra, ripio, nieve, hielo = (p.celda(x, 0.75) for x in (25, 75, 125, 175))
    assert all(c and c['P'] == 6 for c in (tierra, ripio, nieve, hielo))
    assert tierra['C'] > 0 and nieve['C'] > 0 and nieve['H'] > 0 and hielo['S'] > 0
    assert nieve['S'] == 0 and tierra['S'] == 0 and ripio['S'] == 0 and hielo['C'] == 0
    e = p.est()
    assert e['nieve'] > 0 and e['hielo'] > 0
    # las pasadas de nieve/hielo solo cuentan en sus tramos (las de tierra/ripio no pasan por las reglas de M7-F)
    q = Pista(sup=sup)
    q.correr(60, 0, 95, sec=tramos)  # las delanteras llegan hasta 96,3 m: solo tierra y ripio
    assert q.est()['nieve'] == 0 and q.est()['hielo'] == 0 and q.N.nParches() == 0
