"""LAT-D: tools/lat_d_kn5.py sobre KN5 sintéticos chicos (escritos acá con el mismo formato que buildKN5)."""
import importlib.util, os, struct, sys

import numpy as np

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location('lat_d_kn5', os.path.join(RAIZ, 'tools', 'lat_d_kn5.py'))
L = importlib.util.module_from_spec(spec); spec.loader.exec_module(L)


def _s(t): b = t.encode('utf8'); return struct.pack('<i', len(b)) + b


def kn5(path, mallas, mats=('m0',)):
    """mallas: [(nombre, mat_idx, vértices (n,3), caras (k,3), vis, lodIn, lodOut)]"""
    out = [b'sc6969', struct.pack('<i', 5), struct.pack('<i', 0), struct.pack('<i', len(mats))]
    for m in mats: out += [_s(m), _s('ksPerPixel'), b'\0\0', struct.pack('<i', 0), struct.pack('<i', 0), struct.pack('<i', 0)]
    out += [struct.pack('<i', 1), _s('raiz'), struct.pack('<i', len(mallas)), b'\1', struct.pack('<16f', *np.eye(4).ravel())]
    for nm, mi, V, F, vis, l0, l1 in mallas:
        V = np.asarray(V, '<f4'); F = np.asarray(F, '<u2')
        vb = np.zeros((len(V), 11), '<f4'); vb[:, :3] = V
        c = (V.min(0) + V.max(0)) / 2; r = float(np.linalg.norm(V - c, axis=1).max())
        out += [struct.pack('<i', 2), _s(nm), struct.pack('<i', 0), b'\1', bytes([1, vis, 0]), struct.pack('<i', len(V)), vb.tobytes(),
                struct.pack('<i', F.size), F.tobytes(), struct.pack('<ii', mi, 0), struct.pack('<2f', l0, l1), struct.pack('<4f', *c, r), b'\1']
    open(path, 'wb').write(b''.join(out))


TRI = [[0, 0, 0], [1, 0, 0], [0, 0, 1], [5, 0, 5], [6, 0, 5], [5, 0, 6], [9, 0, 0], [9, 0, 1], [10, 0, 0]]


def test_fisica_igual_con_otra_particion_y_distinta_si_se_mueve_un_vertice(tmp_path):
    a, b, c = str(tmp_path / 'a.kn5'), str(tmp_path / 'b.kn5'), str(tmp_path / 'c.kn5')
    kn5(a, [('1BANQ', 0, TRI[:6], [[0, 1, 2], [3, 4, 5]], 0, 0, 0), ('2BANQ', 0, TRI[6:], [[0, 1, 2]], 0, 0, 0), ('SIDEVIS_X', 0, TRI[:3], [[0, 1, 2]], 1, 0, 0)])
    # una sola malla, otro nombre, otro orden de caras y cada triángulo empezando por otro vértice (mismo sentido)
    kn5(b, [('7BANQ', 0, TRI[6:] + TRI[:6], [[1, 2, 0], [4, 5, 3], [8, 6, 7]], 0, 0, 0)])
    T = [list(v) for v in TRI]; T[4][1] = 0.001
    kn5(c, [('1BANQ', 0, T, [[0, 1, 2], [3, 4, 5], [6, 7, 8]], 0, 0, 0)])
    r = L.fisica(a, b); assert r['igual'] and r['mallas_fisicas'] == [2, 1] and r['invisibles'] == [2, 1]
    r = L.fisica(a, c); assert not r['igual'] and r['claves'][0]['tri_a'] == r['claves'][0]['tri_b'] == 3
    # el sentido de la cara también cuenta (AC descarta caras por sentido)
    d = str(tmp_path / 'd.kn5'); kn5(d, [('1BANQ', 0, TRI, [[0, 2, 1], [3, 4, 5], [6, 7, 8]], 0, 0, 0)])
    assert not L.fisica(a, d)['igual']
    assert L.main(['fisica', a, b]) == 0 and L.main(['fisica', a, c]) == 1
    assert L.huella(a) == L.huella(b) != L.huella(c) and L.huella(a)['BANQ'][0] == 3


def test_camaras_cuenta_lod_por_centro_y_detecta_calco_sobre_talud_oculto(tmp_path):
    p = str(tmp_path / 'p.kn5')
    road = [[x, 0, z] for x in range(0, 401, 2) for z in (-3, 3)]
    rf = [[2 * i, 2 * i + 1, 2 * i + 2] for i in range(len(road) // 2 - 1)] + [[2 * i + 1, 2 * i + 3, 2 * i + 2] for i in range(len(road) // 2 - 1)]
    fino = [[x, 0.05, z] for x in range(150, 191, 2) for z in (6, 7)]; ff = [[2 * i, 2 * i + 1, 2 * i + 2] for i in range(len(fino) // 2 - 1)]
    cinta = [[x, 0.0, z] for x in range(150, 191, 2) for z in (6, 7)]
    calco = [[x + 0.1, 0.075, 6.5] for x in range(150, 191, 8)] + [[150, 0.075, 6.9]]; cf = [[0, 1, 2]]
    kn5(p, [('9601ROAD', 1, road, rf, 1, 0, 0), ('SIDEVIS_TALUD_L_4', 0, fino, ff, 1, 0, 40), ('SIDEVIS_L_1', 2, cinta, ff, 1, 0, 0),
            ('TREES_tufts_suelo_3', 3, calco, cf, 1, 0, 120), ('STONES_9', 0, [[390, 0, 0], [391, 0, 0], [390, 0, 1]], [[0, 1, 2]], 1, 0, 25)],
        mats=('grass', 'rs_0', 'sb_L_1', 'fade_mata'))
    r = L.camaras(p, paso=10)
    assert r['camaras'] > 50 and r['draw_calls']['max'] <= 5 and r['draw_calls']['media'] >= 2
    fam = r['draw_calls_por_familia_media']; assert fam['calzada'] > 0.9 and 0 < fam['gravilla <4 cm'] < fam['talud fino'] < 1
    fl = r['flotantes']['calcos de matas']
    # el calco (lodOut 120) sigue cuando el talud fino (lodOut 40) ya no se dibuja: flota 7,5 cm sobre la cinta
    assert fl['casos_soporte_oculto'] > 0 and fl['dist_m_min'] >= 40 - 25 and 0 < fl['px_max'] < 7.5e-2 * L.PX_RAD / 15
    res = L.resumen(p); assert res['mallas'] == 5 and res['materiales_rs'] == 1 and res['familias']['talud fino']['lod'] == {'0-40': 1}
