# M5-I8: tools/pipeline/m5_empaquetar.py sobre una pista armada en carpeta (como la deja el orquestador por sectores) con KN5
# sintéticos mínimos (los de test_kn5_preflight.py): ZIP con la misma estructura, preflight (ZIP y carpeta), instalación con
# install_zip y desde la carpeta, nunca sobrescribe, y un models_<layout>.ini que pide un .kn5 que no está hace fallar todo.
import json, os, sys, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'pipeline'))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import m5_empaquetar as E  # noqa: E402
from test_kn5_preflight import kn5, QUAD  # noqa: E402

SALIDA = ('AC_START_0', 'AC_PIT_0', 'AC_HOTLAP_START_0', 'AC_AB_START_L', 'AC_AB_START_R', 'AC_AB_FINISH_L', 'AC_AB_FINISH_R')


def models(files):
    return '\r\n'.join(f'[MODEL_{i}]\r\nFILE={f}\r\nPOSITION=0,0,0\r\nROTATION=0,0,0\r\n' for i, f in enumerate(files))


def pista(base, sectores=2, falta=None):
    tr = base / 'content' / 'tracks' / 'zz'
    (tr / 'data').mkdir(parents=True)
    (tr / 'data' / 'surfaces.ini').write_text('[SURFACE_0]\nKEY=ROAD\n')
    (tr / 'data' / 'sectores.json').write_text(json.dumps({'n': sectores}))
    (tr / 'extension').mkdir()
    (tr / 'extension' / 'ext_config.ini').write_text('[GRASS_FX]\r\n')
    (tr / 'zz.kn5').write_bytes(kn5(meshes=[('far_terreno', QUAD, 0)]))
    nombres = [f'zz_s{k + 1:02d}.kn5' for k in range(sectores)]
    for k, n in enumerate(nombres):
        if n != falta:
            (tr / n).write_bytes(kn5(meshes=[(f'{k + 1}ROAD', QUAD, 0)]))
    (tr / 'zz_ida.kn5').write_bytes(kn5(meshes=[], empties=SALIDA))
    (tr / 'models_ida.ini').write_text(models(['zz.kn5', *nombres, 'zz_ida.kn5']))
    (tr / 'ida' / 'data').mkdir(parents=True)
    (tr / 'ida' / 'data' / 'surfaces.ini').write_text('[SURFACE_0]\nKEY=ROAD\n')
    (tr / 'zz_s01.kn5.part').write_bytes(b'resto de una escritura cortada')
    (base / 'LEEME.txt').write_text('hola')
    return tr


def test_zip_preflight_e_instalacion(tmp_path):
    base = tmp_path / 'pista'; pista(base)
    z, tracks, res = tmp_path / 'zz.zip', tmp_path / 'ac' / 'content' / 'tracks', tmp_path / 'r.json'
    assert E.main(['--carpeta', str(base), '--zip', str(z), '--preflight', '--instalar', str(tracks), '--json', str(res)]) == 0
    with zipfile.ZipFile(z) as f:
        n = set(f.namelist())
        assert f.testzip() is None
    assert {'content/tracks/zz/zz.kn5', 'content/tracks/zz/zz_s01.kn5', 'content/tracks/zz/zz_s02.kn5', 'content/tracks/zz/models_ida.ini',
            'content/tracks/zz/extension/ext_config.ini', 'content/tracks/zz/ida/data/surfaces.ini', 'LEEME.txt'} <= n
    assert not any(x.endswith('.part') for x in n), 'sin restos de escrituras cortadas'
    r = json.loads(res.read_text('utf8'))
    assert r['ok'] and r['preflight']['ok'] and r['preflight']['layouts']['ida']['kn5'] == 4
    assert (tracks / 'zz' / 'zz_s02.kn5').read_bytes() == (base / 'content' / 'tracks' / 'zz' / 'zz_s02.kn5').read_bytes()
    # nunca sobrescribe
    assert E.main(['--carpeta', str(base), '--zip', str(tmp_path / 'otra.zip'), '--instalar', str(tracks)]) == 1


def test_carpeta_sin_zip_preflight_e_instalacion(tmp_path):
    base = tmp_path / 'pista'; pista(base, sectores=3)
    tracks = tmp_path / 'tracks'
    assert E.main(['--carpeta', str(base), '--preflight', '--instalar', str(tracks)]) == 0
    assert sorted(p.name for p in (tracks / 'zz').glob('*.kn5')) == ['zz.kn5', 'zz_ida.kn5', 'zz_s01.kn5', 'zz_s02.kn5', 'zz_s03.kn5']
    assert (base / 'content' / 'tracks' / 'zz' / 'zz.kn5').exists(), 'copiar deja la carpeta de trabajo'
    assert not list(tracks.glob('*.pipeline_tmp_*'))
    tracks2 = tmp_path / 'tracks2'
    assert E.main(['--carpeta', str(base), '--instalar', str(tracks2), '--instalar-modo', 'mover']) == 0
    assert (tracks2 / 'zz' / 'zz_s03.kn5').exists() and not (base / 'content' / 'tracks' / 'zz').exists()


def test_falta_un_kn5_de_sector_no_se_instala(tmp_path):
    base = tmp_path / 'pista'; pista(base, sectores=2, falta='zz_s02.kn5')
    r = E.preflight_carpeta(base)
    assert not r['ok'] and r['layouts']['ida']['faltan_kn5'] == ['content/tracks/zz/zz_s02.kn5']
    tracks = tmp_path / 'tracks'
    assert E.main(['--carpeta', str(base), '--zip', str(tmp_path / 'zz.zip'), '--preflight', '--instalar', str(tracks)]) == 1
    assert not (tracks / 'zz').exists()
