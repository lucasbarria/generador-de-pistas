# Auditoría de laterales (fase A): tools/laterales_medir_kn5.py sobre KN5 sintéticos (mismo formato que buildKN5).
# Mide cada KN5 suelto, guarda la calzada de uno y la usa para la distancia del otro, y junta: clasificación por grupo,
# texturas repetidas entre KN5 y con distinto nombre (hash), materiales/shaders.
import os, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
sys.path.insert(0, os.path.join(ROOT, 'tests'))
import laterales_medir_kn5 as L  # noqa: E402
from test_kn5_preflight import kn5, dds  # noqa: E402

TOOL = os.path.join(ROOT, 'tools', 'laterales_medir_kn5.py')


def quad(x0):
    return [(x0, 0, 0, 0, 1, 0, 0, 0), (x0 + 1, 0, 0, 0, 1, 0, 1, 0), (x0 + 1, 0, 1, 0, 1, 0, 1, 1), (x0, 0, 1, 0, 1, 0, 0, 1)]


def test_medir_y_juntar(tmp_path):
    a = tmp_path / 'a.kn5'; b = tmp_path / 'b.kn5'
    # a: calzada (#GRAVEL, rs_0) + banquina física; b: gravilla visual a 20 m y una textura igual a la de a con otro nombre
    a.write_bytes(kn5(textures=[('loose.dds', dds(64, 64, 0x11)), ('verge.dds', dds(64, 64, 0x22))],
                      mats=[('rs_0', ['loose.dds']), ('verge', ['verge.dds'])],
                      meshes=[('1GRAVEL', quad(0), 0), ('2BANQ', quad(2), 1)]))
    b.write_bytes(kn5(textures=[('stone.dds', dds(64, 64, 0x11)), ('sb_L_0.dds', dds(64, 256, 0x33))],
                      mats=[('stone', ['stone.dds']), ('sb_L_0', ['sb_L_0.dds'])],
                      meshes=[('STONES_0', quad(20), 0), ('SIDEVIS_L_0', quad(3), 1)]))
    cam = tmp_path / 'cam_a.npy'
    ma = L.medir(str(a), guardar_camino=str(cam))
    assert [m['nombre'] for m in ma['mallas']] == ['1GRAVEL', '2BANQ']
    assert ma['mats'][0]['shader'] == 'ksPerPixel' and ma['mats'][0]['tex'] == {'txDiffuse': 'loose.dds'}
    assert ma['tex'][0]['fmt'] == 'DXT1' and ma['tex'][0]['w'] == 64
    mb = L.medir(str(b), camino_npy=[str(cam)])  # b no tiene calzada: usa la de a
    st = {m['nombre']: m for m in mb['mallas']}
    assert st['STONES_0']['dist_min'] >= 18 and st['STONES_0']['bandas_v'][1] == 4  # 15–50 m del camino
    assert st['SIDEVIS_L_0']['bandas_v'][0] == 4 and st['SIDEVIS_L_0']['dup'] == 0
    import json
    ja, jb = tmp_path / 'a.json', tmp_path / 'b.json'
    ja.write_text(json.dumps(ma)); jb.write_text(json.dumps(mb))
    o = L.juntar([str(ja), str(jb)], 1.0)
    grupos = {k for k in o['cat_m']}
    assert ('calzada', 'físico calzada (rs_* / mud, clay, snow, ice)') in grupos
    assert any(g == 'piedras sueltas' for g, _ in grupos) and any(g == 'banquinas/cunetas' for g, _ in grupos)
    assert o['tex_nombres'] == 4 and o['tex_md5'] == 3  # loose.dds y stone.dds: mismo contenido
    assert o['tex_dup_md5'][0][1] == ['loose.dds', 'stone.dds']
    assert o['mats_unicos'] == 4 and sum(o['shaders'].values()) == 4


def test_cli(tmp_path):
    k = tmp_path / 'zz.kn5'; k.write_bytes(kn5()); j = tmp_path / 'zz.json'; md = tmp_path / 'zz.md'
    r = subprocess.run([sys.executable, TOOL, 'medir', str(k), '--json', str(j)], capture_output=True, text=True)
    assert r.returncode == 0, r.stderr; assert '1 mallas' in r.stdout
    r = subprocess.run([sys.executable, TOOL, 'juntar', str(j), '--km', '1', '--md', str(md)], capture_output=True, text=True)
    assert r.returncode == 0, r.stderr; assert '**total**' in md.read_text(encoding='utf8')


def test_clasificacion_nombres_reales():
    assert L.cat_malla('10189LOOSE', 'stone')[0] == 'piedras sueltas'  # piedra física, no calzada
    assert L.cat_malla('9610GR_AV_EL_N', 'rs_3')[0] == 'calzada'
    assert L.cat_malla('500MUD', 'mud')[0] == 'calzada'
    assert L.cat_malla('12BANQ', 'verge')[0] == 'banquinas/cunetas'
    assert L.cat_malla('SIDEVIS_R_7__2', 'sb_R_7')[1].startswith('banda visual SIDEVIS_[LR]_n__k')
    assert L.cat_malla('OBJECTS_1_BARRO_SURCO', 'mud')[0] == 'huellas/transiciones'
    assert L.cat_tex('sb_L_12.dds')[0] == 'banquinas/cunetas' and L.cat_tex('tc_0_0.dds')[0] == 'terreno cercano'
