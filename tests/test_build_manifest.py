# SEG-04: build.py valida config/build_manifest.json antes de escribir index.html.
# Arma una copia mínima del repo en un directorio temporal. Los recursos NO versionados que no
# estén en este entorno (nube) se reemplazan por archivos de relleno SOLO dentro de la copia temporal.
import json, os, shutil, subprocess, sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = json.loads((ROOT / 'config' / 'build_manifest.json').read_text(encoding='utf8'))
RBR_DDS = 'assets_fuente/texturas_rbr/det_ripio_T_tierra_8m_test33.dds'


def _fixture(dest):
    (dest / 'config').mkdir(parents=True)
    shutil.copy2(ROOT / 'build.py', dest / 'build.py')
    shutil.copytree(ROOT / 'src', dest / 'src')
    shutil.copytree(ROOT / 'tools' / 'rbr', dest / 'tools' / 'rbr', ignore=shutil.ignore_patterns('__pycache__'))
    shutil.copy2(ROOT / 'config' / 'build_manifest.json', dest / 'config' / 'build_manifest.json')
    for r in MANIFEST['recursos']:
        src, dst = ROOT / r['ruta'], dest / r['ruta']
        dst.parent.mkdir(parents=True, exist_ok=True)
        if src.exists():
            shutil.copy2(src, dst)
        else:
            assert not r['versionado'], 'falta un recurso versionado en el repo: ' + r['ruta']
            dst.write_bytes(b'RELLENO-TEST ' + r['ruta'].encode() + bytes(512))
    return dest


def _build(dest, *args):
    env = dict(os.environ, BUILD_NO_GIT='1')
    return subprocess.run([sys.executable, 'build.py', *args], cwd=dest, env=env, capture_output=True, text=True, timeout=300)


@pytest.fixture
def repo(tmp_path):
    return _fixture(tmp_path / 'repo')


def test_manifiesto_coherente_con_git():
    rutas = [r['ruta'] for r in MANIFEST['recursos']]
    assert len(rutas) == len(set(rutas))
    for r in MANIFEST['recursos']:
        assert r['min_bytes'] > 0
        # 13/12 (SUP-01): los .json de config son fuente editable → versionados sin sha256; los binarios versionados llevan sha256
        if r['ruta'].endswith('.json'):
            assert 'sha256' not in r and r['versionado'], r['ruta']
        else:
            assert ('sha256' in r) == bool(r['versionado']), r['ruta']


def test_build_normal_ok_y_resumen(repo):
    r = _build(repo)
    assert r.returncode == 0, r.stderr + r.stdout
    assert (repo / 'index.html').exists()
    assert 'Recursos del build' in r.stdout
    assert RBR_DDS in r.stdout and 'sha256 ok' in r.stdout
    html = (repo / 'index.html').read_text(encoding='utf8')
    assert '/*RBR_PHOTO_DDS*/' not in html and '/*TF_PHOTOS*/' not in html


@pytest.mark.parametrize('rel', [RBR_DDS, 'config/parametros_fisicos.json'])
def test_falta_obligatorio_aborta_y_no_escribe(repo, rel):
    (repo / rel).unlink()
    r = _build(repo)
    assert r.returncode != 0
    assert rel in r.stderr
    assert 'no se escribió index.html' in r.stderr
    assert not (repo / 'index.html').exists()
    assert not (repo / 'version.json').exists()


def test_index_previo_no_se_pisa_si_falla(repo):
    (repo / 'index.html').write_text('VIEJO', encoding='utf8')
    (repo / RBR_DDS).unlink()
    assert _build(repo).returncode != 0
    assert (repo / 'index.html').read_text(encoding='utf8') == 'VIEJO'


def test_permitir_faltantes_solo_no_versionados(repo):
    (repo / RBR_DDS).unlink()
    r = _build(repo, '--permitir-faltantes')
    assert r.returncode == 0, r.stderr + r.stdout
    assert 'AVISO build' in r.stdout and RBR_DDS in r.stdout
    assert 'const RBR_PHOTO_DDS = null;' in (repo / 'index.html').read_text(encoding='utf8')
    # lo versionado en git no se puede saltear ni con el flag
    (repo / 'index.html').unlink()
    (repo / 'config' / 'parametros_fisicos.json').unlink()
    r = _build(repo, '--permitir-faltantes')
    assert r.returncode != 0 and 'config/parametros_fisicos.json' in r.stderr
    assert not (repo / 'index.html').exists()


def test_opcional_faltante_avisa_y_sigue(repo):
    rel = next(x['ruta'] for x in MANIFEST['recursos'] if x['marcador'] == 'CUNETA_DDS')
    (repo / rel).unlink()
    r = _build(repo)
    assert r.returncode == 0, r.stderr
    assert 'AVISO build' in r.stdout and rel in r.stdout
    assert 'const CUNETA_DDS = null;' in (repo / 'index.html').read_text(encoding='utf8')


def test_sha256_distinto_aborta(repo):
    p = repo / 'assets_fuente' / 'pisos' / 'hielo.jpg'  # binario aprobado y versionado
    p.write_bytes(p.read_bytes() + b' ')
    r = _build(repo)
    assert r.returncode != 0 and 'sha256' in r.stderr and 'hielo.jpg' in r.stderr
    assert not (repo / 'index.html').exists()


def test_json_con_crlf_pasa_el_sha256(repo):
    p = repo / 'config' / 'parametros_fisicos.json'
    p.write_bytes(p.read_bytes().replace(b'\n', b'\r\n'))
    assert _build(repo).returncode == 0


def test_argumento_desconocido(repo):
    r = _build(repo, '--otra-cosa')
    assert r.returncode != 0 and '--otra-cosa' in r.stderr
