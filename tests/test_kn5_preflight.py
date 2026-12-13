# AC-02 / SEG-11: la compuerta tools/kn5_preflight.py sobre un KN5 sintético mínimo (mismo formato que buildKN5 de src/app.js)
# y su ZIP. Una versión sana pasa; cada defecto inyectado (NaN, UV rota, textura faltante o de relleno 4×4, material
# duplicado, KN5 cortado, ZIP con CRC roto) la hace fallar. Todo en carpeta temporal.
import math, os, struct, subprocess, sys, zipfile
import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import kn5_preflight  # noqa: E402

PF = os.path.join(ROOT, 'tools', 'kn5_preflight.py')


def dds(w, h, relleno=0x55):
    hdr = bytearray(128); hdr[0:4] = b'DDS '; struct.pack_into('<I', hdr, 4, 124); struct.pack_into('<2I', hdr, 12, h, w)
    struct.pack_into('<I', hdr, 28, 1); hdr[84:88] = b'DXT1'
    return bytes(hdr) + bytes([relleno]) * (max(1, w // 4) * max(1, h // 4) * 8)


def kn5(textures=None, mats=None, meshes=None, cortar=0):
    """textures: [(nombre, bytes)]; mats: [(nombre, [texturas])]; meshes: [(nombre, vertices[(x,y,z,nx,ny,nz,u,v)], material)]"""
    out = bytearray(b'sc6969'); i32 = lambda v: out.extend(struct.pack('<i', v)); f32 = lambda v: out.extend(struct.pack('<f', v))
    def st(s): b = s.encode(); i32(len(b)); out.extend(b)
    textures = textures if textures is not None else [('zz.dds', dds(64, 64))]
    mats = mats if mats is not None else [('zz', ['zz.dds'])]
    quad = [(0, 0, 0, 0, 1, 0, 0, 0), (1, 0, 0, 0, 1, 0, 1, 0), (1, 0, 1, 0, 1, 0, 1, 1), (0, 0, 1, 0, 1, 0, 0, 1)]
    meshes = meshes if meshes is not None else [('ZZ_1', quad, 0)]
    i32(5); i32(len(textures))
    for n, b in textures: i32(1); st(n); out.extend(struct.pack('<I', len(b))); out.extend(b)
    i32(len(mats))
    for n, maps in mats:
        st(n); st('ksPerPixel'); out.append(0); out.append(0); i32(0); i32(1); st('ksDiffuse'); f32(0.4); [f32(0) for _ in range(9)]
        i32(len(maps))
        for k, t in enumerate(maps): st('txDiffuse'); i32(k); st(t)
    i32(1); st('zz'); i32(len(meshes)); out.append(1); [f32(v) for v in (1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)]
    for n, vs, mid in meshes:
        i32(2); st(n); i32(0); out.append(1); out.extend(b'\x01\x01\x00'); out.extend(struct.pack('<I', len(vs)))
        for x, y, z, nx, ny, nz, u, v in vs: [f32(a) for a in (x, y, z, nx, ny, nz, u, v, 1, 0, 0)]
        idx = [0, 1, 2, 0, 2, 3]; out.extend(struct.pack('<I', len(idx))); out.extend(struct.pack('<%dH' % len(idx), *idx))
        out.extend(struct.pack('<2I', mid, 0)); [f32(a) for a in (0, 0, 0.5, 0, 0.5, 1)]; out.append(1)
    return bytes(out[:len(out) - cortar] if cortar else out)


def escribir_zip(path, datos_kn5, surfaces='[SURFACE_0]\nKEY=ROAD\n'):
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('zz/zz.kn5', datos_kn5); z.writestr('zz/data/surfaces.ini', surfaces)


def correr(path):
    return subprocess.run([sys.executable, PF, str(path)], capture_output=True, text=True)


def test_sano_pasa_kn5_y_zip(tmp_path):
    k = tmp_path / 'zz.kn5'; k.write_bytes(kn5())
    r = correr(k); assert r.returncode == 0, r.stdout + r.stderr; assert 'PREFLIGHT: OK' in r.stdout
    z = tmp_path / 'zz.zip'; escribir_zip(z, kn5())
    r = correr(z); assert r.returncode == 0, r.stdout + r.stderr; assert 'CRC ok' in r.stdout


QUAD = [(0, 0, 0, 0, 1, 0, 0, 0), (1, 0, 0, 0, 1, 0, 1, 0), (1, 0, 1, 0, 1, 0, 1, 1), (0, 0, 1, 0, 1, 0, 0, 1)]
def _con(i, campo, valor):
    q = [list(v) for v in QUAD]; q[i][campo] = valor; return [tuple(v) for v in q]


@pytest.mark.parametrize('datos,motivo', [
    (kn5(meshes=[('3ROAD_NAN', _con(1, 1, math.nan), 0)]), 'valores NaN/inf'),
    (kn5(meshes=[('ZZ_NORM', _con(2, 4, math.inf), 0)]), 'valores NaN/inf'),
    (kn5(meshes=[('ZZ_UV', _con(3, 6, 3e7), 0)]), 'UV fuera de rango'),
    (kn5(mats=[('zz', ['no_esta.dds'])]), 'textura faltante'),
    (kn5(textures=[('zz.dds', dds(4, 4, 0))]), 'textura en uso de 4×4 (relleno)'),
    (kn5(mats=[('zz', ['zz.dds']), ('zz', ['zz.dds'])]), 'material duplicado'),
    (kn5(meshes=[('ZZ_MAT', QUAD, 7)]), 'material inválido'),
    (kn5(cortar=9), 'KN5 ilegible'),
])
def test_defectos_bloquean(tmp_path, datos, motivo):
    k = tmp_path / 'malo.kn5'; k.write_bytes(datos)
    r = kn5_preflight.revisar(str(k))
    assert not r['ok']
    assert motivo in r['kn5'][0]['bloqueantes'], r['kn5'][0]
    assert correr(k).returncode == 1


def test_textura_4x4_legitima_no_bloquea(tmp_path):
    # ml_mask (roja) y ml_black (negro a propósito) son 4×4 reales de buildKN5: no son relleno
    k = tmp_path / 'ok.kn5'
    k.write_bytes(kn5(textures=[('ml_mask.dds', dds(4, 4, 0xF8)), ('ml_black.dds', dds(4, 4, 0))], mats=[('zz', ['ml_mask.dds', 'ml_black.dds'])]))
    assert kn5_preflight.revisar(str(k))['ok']


def test_zip_con_crc_roto_bloquea(tmp_path):
    z = tmp_path / 'zz.zip'
    with zipfile.ZipFile(z, 'w', zipfile.ZIP_STORED) as zf: zf.writestr('zz/zz.kn5', kn5())
    b = bytearray(z.read_bytes()); i = b.index(b'sc6969'); b[i + 40] ^= 0xFF; z.write_bytes(bytes(b))
    r = kn5_preflight.revisar(str(z))
    assert not r['ok'] and r['zip']['crc_malo'] == 'zz/zz.kn5'


def test_zip_sin_kn5_bloquea(tmp_path):
    z = tmp_path / 'vacio.zip'
    with zipfile.ZipFile(z, 'w') as zf: zf.writestr('zz/data/surfaces.ini', '')
    assert not kn5_preflight.revisar(str(z))['ok']


def test_superficie_sin_key_es_aviso(tmp_path):
    z = tmp_path / 'zz.zip'; escribir_zip(z, kn5(meshes=[('1GRAVEL', QUAD, 0)]))
    r = kn5_preflight.revisar(str(z))
    assert r['ok'] and 'superficie sin KEY en surfaces.ini' in r['kn5'][0]['avisos']


def test_salida_no_se_corta_con_consola_cp1252():
    # 13/12 test372: en Windows (cp1252) el preflight se caía al imprimir '→' en los avisos
    import subprocess, sys, os
    code = ("import importlib.util as u, sys; s=u.spec_from_file_location('p','tools/kn5_preflight.py'); m=u.module_from_spec(s); "
            "s.loader.exec_module(m)\ntry:\n m.main(['kn5_preflight.py'])\nexcept SystemExit: pass\nprint('\u2192 ok')")
    r = subprocess.run([sys.executable, '-c', code], env=dict(os.environ, PYTHONIOENCODING='cp1252'), capture_output=True)
    assert r.returncode == 0, r.stderr.decode('utf-8', 'replace')
