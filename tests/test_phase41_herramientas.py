"""PHASE41-B: herramientas de la validación en AC (tools/phase41), sin AC: estructuras de la memoria de CSP, reglas de superficie de AC, conductor,
línea de IA, app sonda en LuaJIT y análisis. NO es una prueba de manejo."""
import importlib.util
import json
import math
import struct
import sys
from pathlib import Path

import numpy as np
import pytest

T = Path(__file__).resolve().parents[1] / 'tools' / 'phase41'
sys.path.insert(0, str(T))


def mod(n):
    sp = importlib.util.spec_from_file_location(n, T / f'{n}.py'); m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m); return m


K, C, P = mod('kn5_fisica'), mod('conducir_ac'), mod('preparar_prueba_ac')


def test_clave_de_superficie_como_ac():
    ks = ['GRAVEL', 'GR_AV_EL_N', 'PUDDLE']
    assert K.clave_de('12GRAVEL', ks) == 'GRAVEL' and K.clave_de('9610PUDDLE', ks) == 'PUDDLE'
    assert K.clave_de('OBJECTS_AGUA_POZO', ks) is None and K.clave_de('0GRAVEL', ks) is None, 'sin número (o 0) no es física'
    assert K.clave_de('3NADA', ks) == '' and K.clave_de('3ROADGRASS', ks) == '', 'ninguna o dos claves: superficie sin nombre'
    assert K.clave_de('4WALL', ks) == 'WALL', 'WALL existe aunque la pista no la defina'


def test_numeros_de_malla_repetidos_se_marcan():
    rep, com = mod('auditar_fisica').numeros_repetidos([('1GRAVEL', 'GRAVEL'), ('1DIRT', 'DIRT'), ('9610PUDDLE', 'PUDDLE'), ('9610PUDDLE_2', 'PUDDLE'), ('2GRAVEL', 'GRAVEL')])
    assert rep == {'9610PUDDLE': ['9610PUDDLE', '9610PUDDLE_2']} and com == 1, 'el mismo número en otra superficie es lo habitual'


def test_rayo_vertical_toma_lo_mas_alto():
    q = lambda z: np.array([[0, z, 0], [4, z, 0], [0, z, 4], [4, z, 4]], float); ix = np.array([[0, 1, 2], [1, 3, 2]])
    s = K.Suelo([('piso', q(1.0), ix), ('agua', q(1.003), ix)])
    assert [e for _, e in s.golpes(1, 1)] == ['agua', 'piso'] and s.golpes(1, 1)[0][0] == pytest.approx(1.003) and s.golpes(9, 9) == []


def test_memoria_custom_ai_igual_a_la_wiki():
    """posiciones del ejemplo en C# de la wiki de CSP: Gear 28, SpeedKmh 36, Velocity 40, Look 64, Up 76, Position 88; 672 B"""
    b = bytearray(672); struct.pack_into('<i', b, 0, 7); struct.pack_into('<i', b, 28, 3); struct.pack_into('<f', b, 36, 55.5)
    for o, v in ((40, 1), (64, 2), (76, 3), (88, 4)): struct.pack_into('<3f', b, o, v, v + .5, v + .25)
    for w in range(4): struct.pack_into('<3f', b, 148 + 120 * w + 12, w, 10 + w, 20 + w); struct.pack_into('<f', b, 148 + 120 * w + 76, 1000 + w)
    struct.pack_into('<I', b, 664, 9); struct.pack_into('<I', b, 668, 15)
    c = C.desarmar(bytes(b))
    assert (c['id'], c['marcha'], c['kmh']) == (7, 3, 55.5) and c['vel'][0] == 1 and c['look'][0] == 2 and c['up'][0] == 3 and c['pos'] == (4, 4.5, 4.25)
    assert [w['con'] for w in c['r']] == [(w, 10 + w, 20 + w) for w in range(4)] and [w['carga'] for w in c['r']] == [1000, 1001, 1002, 1003] and c['choques'] == 9 and c['validas'] == 15
    M = C.MemoriaAC.__new__(C.MemoriaAC); M.ctl = bytearray(72); M.controles(.5, .25, -.75, (1, 2, 3), (0, 0, 1))
    assert struct.unpack_from('<5f', M.ctl) == (.5, .25, 1, -.75, 0) and M.ctl[40] == 2 and M.ctl[41:44] == b'\1\1\1' and struct.unpack_from('<6f', M.ctl, 44) == (1, 2, 3, 0, 0, 1) and M.ctl[68] == 1


@pytest.mark.parametrize('signo,tope', [(1, .6), (-1, .45)])
def test_conductor_sigue_la_ruta_aunque_el_volante_gire_al_reves(signo, tope):
    """auto de juguete: el conductor aprende solo cuánto y para qué lado giran las ruedas"""
    n = 400; a = np.cumsum(np.r_[0, np.full(99, 0), np.full(100, 1 / 40), np.full(100, 0), np.full(100, -1 / 35)]); x, z = np.cumsum(np.cos(a)), np.cumsum(np.sin(a))
    R = {'x': x.tolist(), 'z': z.tolist(), 'paso_m': 1.0, 'vmax_curva_kmh': [45.0] * n}; D = C.Conductor(R, 40); px, pz, r, v, d, err = x[2], z[2] + .5, 0.0, 0.0, 0.0, []
    for _ in range(4500):
        fx, fz = math.cos(r), math.sin(r); q = [{'pos': (px + fx * e, 0, pz + fz * e), 'look': (math.cos(r + (d if e > 0 else 0)), 0, math.sin(r + (d if e > 0 else 0)))} for e in (1.25, 1.25, -1.25, -1.25)]
        g, b, u, s, e, vt = D.paso({'pos': (px, 0, pz), 'kmh': v * 3.6, 'look': (fx, 0, fz), 'r': q}, .01)
        d += max(-.02, min(.02, signo * u * tope - d)); v = max(0, v + .01 * (5 * g - 8 * b - .2)); r += .01 * v * math.tan(d) / 2.5; px += .01 * v * math.cos(r); pz += .01 * v * math.sin(r); err.append(abs(e))
        if s > 380: break
    assert s > 380, s
    assert max(err[len(err) // 2:]) < .35 and v * 3.6 < 42, max(err[len(err) // 2:])


def test_linea_de_ia_v7_ida_y_vuelta():
    n = 50; p = np.c_[np.arange(n) * 2., np.zeros(n), np.zeros(n)]
    b = struct.pack('<4i', 7, n, 0, 0) + b''.join(struct.pack('<4fi', *p[i], 2. * i, i) for i in range(n)) + struct.pack('<i', n) + b''.join(struct.pack('<18f', 20, 1, 0, 0, 0, 3, 3, *[0] * 11) for _ in range(n)) + struct.pack('<i', 0)
    q = p + [0, .1, .4]; o = P.escribir_linea(b, q, np.full(n, 12.5)); assert len(o) == len(b)
    a, d, li, ld = P.leer_linea(o); assert np.allclose(a, q) and d[-1] == pytest.approx(98) and li[0] == 3 and ld[0] == 3 and struct.unpack_from('<f', o, 16 + 20 * n + 4)[0] == 12.5


def test_app_sonda_en_luajit(tmp_path):
    lupa = pytest.importorskip('lupa'); from lupa import luajit21 as LJ
    L = LJ.LuaRuntime(unpack_returned_tuples=True); (tmp_path / 'logs').mkdir()
    L.execute('''ac = { FolderID = { ScriptOrigin = 1 }, getFolder = function() return ... end, log = function(m) LOG = m end } ac.getFolder = function() return DIR end script = {} io.createDir = function() end
      ac.getCar = function(i) if i > 0 then return nil end local w = { surfaceGrip = 0.81, load = 3000, contactPoint = { x = 1, y = 2, z = 3 } } return { speedKmh = 50, splinePosition = 0.5, wheels = { [0] = w, w, w, w } } end'''.replace("getFolder = function() return ... end, ", ''))
    L.globals().DIR = str(tmp_path); L.execute((T / 'ac_apps' / 'p41_sonda' / 'p41_sonda.lua').read_text(encoding='utf8'))
    for _ in range(12): L.globals().script.update(.0167)
    L.execute('collectgarbage()'); L.eval("(function() for i = 1, 400 do script.update(0.021) end end)()"); f = next((tmp_path / 'logs').glob('*.csv')).read_text().splitlines()
    assert f[0].count(',') == f[1].count(',') and 'surfaceGrip_FL' in f[0] and '0.81000' in f[1] and 'waterThickness' in L.globals().LOG


def test_grabador_sin_sintaxis_nueva_de_csharp():
    s = (T / 'grabar_audio.ps1').read_text(encoding='utf8'); assert '$"' not in s.split("@'")[1].split("'@")[0] and '?.' not in s.split("@'")[1].split("'@")[0], 'PowerShell 5.1 compila C# 5'


def test_estado_desde_la_memoria_de_kunos():
    sys.path.insert(0, str(T.parents[1])); from tools.pipeline.ac_shared_memory import SPageFilePhysics
    p = SPageFilePhysics(); p.packetId, p.speedKmh, p.gear = 5, 42, 3
    for w, (x, z) in enumerate(((12, 1), (12, -1), (9.5, 1), (9.5, -1))):
        p.tyreContactPoint[w][:] = [x, 100, z]; p.suspensionTravel[w] = .03 + .01 * w; p.wheelLoad[w] = 3000 + w
    c = C.estado_shm(p, (10.7, 100.4, 0)); assert c['look'] == (1, 0, 0) and c['kmh'] == 42 and c['r'][3]['carga'] == 3003
    f = dict(zip(C.COL, C.fila(c, None, {'t': 0, 'epoca': 0, 'pasada': 0, 'vmax': 0, 's': 0, 'e': 0, 'vt': 0, 'u': 0, 'auto': 0}))); assert f['susp_FR'] == pytest.approx(.04, abs=1e-4) and f['cx_RL'] == 9.5 and len(C.COL) == len(f)


def test_sesion_espera_pc_quieta_y_corta_si_vuelve_el_usuario():
    S = mod('sesion_ac'); t = [0.0]; dormir = lambda s: t.__setitem__(0, t[0] + s); reloj = lambda: t[0]
    # la última tecla fue en t = 100 s y la cuenta de 32 bits da la vuelta en el medio
    base = 2 ** 32 - 200_000; leer = lambda: ((base + int(min(t[0], 100) * 1000)) & 0xFFFFFFFF, (base + int(t[0] * 1000)) & 0xFFFFFFFF)
    m = S.esperar_ocio(6, 60, leer, dormir, reloj); assert 460 <= t[0] <= 466 and m == leer()[0]
    t[0] = 0
    with pytest.raises(S.UsuarioVolvio): S.esperar_ocio(6, 10, lambda: (int(t[0] * 1000), int(t[0] * 1000)), dormir, reloj)

    class Proc:
        returncode, muerto = 0, False
        def __init__(self, fin): self.fin = fin
        def poll(self): return 0 if t[0] >= self.fin or self.muerto else None
        def kill(self): self.muerto = True
        def wait(self): pass
    t[0] = 0; assert S.vigilar(Proc(30), 5, 100, lambda: (5, 0), dormir, reloj) == 0
    t[0] = 0; p = Proc(30)
    with pytest.raises(S.UsuarioVolvio): S.vigilar(p, 5, 100, lambda: (5 if t[0] < 10 else 6, 0), dormir, reloj)
    assert p.muerto and t[0] < 11
    t[0] = 0
    with pytest.raises(TimeoutError): S.vigilar(Proc(999), 5, 20, lambda: (5, 0), dormir, reloj)
