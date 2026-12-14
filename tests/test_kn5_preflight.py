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


def kn5(textures=None, mats=None, meshes=None, cortar=0, empties=()):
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
    i32(1); st('zz'); i32(len(meshes) + len(empties)); out.append(1); [f32(v) for v in (1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)]
    for mesh in meshes:
        n, vs, mid = mesh[:3]; radio = mesh[3] if len(mesh) > 3 else 1
        i32(2); st(n); i32(0); out.append(1); out.extend(b'\x01\x01\x00'); out.extend(struct.pack('<I', len(vs)))
        for x, y, z, nx, ny, nz, u, v in vs: [f32(a) for a in (x, y, z, nx, ny, nz, u, v, 1, 0, 0)]
        idx = [0, 1, 2, 0, 2, 3]; out.extend(struct.pack('<I', len(idx))); out.extend(struct.pack('<%dH' % len(idx), *idx))
        out.extend(struct.pack('<2I', mid, 0)); [f32(a) for a in (0, 0, 0.5, 0, 0.5, radio)]; out.append(1)
    for n in empties:  # puntos de AC (AC_START_0…): nodo vacío con matriz
        i32(1); st(n); i32(0); out.append(1); [f32(v) for v in (1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)]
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


# Fase 3 (preflight de test373/374 avisaba «falta nodo de AC: AC_START_0, AC_PIT_0, AC_HOTLAP_START_0» en el .kn5 grande):
# con layouts, src/app.js escribe el .kn5 grande con noEmpties y pone los puntos en <pista>_<layout>.kn5, que AC carga
# junto al grande por models_<layout>.ini. El preflight junta los nodos por layout.
SALIDA = ['AC_START_0', 'AC_PIT_0', 'AC_HOTLAP_START_0', 'AC_AB_START_L', 'AC_AB_START_R', 'AC_AB_FINISH_L', 'AC_AB_FINISH_R']
MODELS = '[MODEL_0]\r\nFILE=zz.kn5\r\nPOSITION=0,0,0\r\nROTATION=0,0,0\r\n\r\n[MODEL_1]\r\nFILE=zz_{0}.kn5\r\nPOSITION=0,0,0\r\nROTATION=0,0,0\r\n'


def zip_layouts(path, chicos):
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('zz/zz.kn5', kn5()); z.writestr('zz/data/surfaces.ini', '[SURFACE_0]\nKEY=ROAD\n')
        for lay, nodos in chicos.items():
            z.writestr(f'zz/models_{lay}.ini', MODELS.format(lay))
            if nodos is not None: z.writestr(f'zz/zz_{lay}.kn5', kn5(textures=[], mats=[], meshes=[], empties=nodos))


def test_kn5_suelto_sin_puntos_avisa(tmp_path):
    k = tmp_path / 'zz.kn5'; k.write_bytes(kn5())
    r = kn5_preflight.revisar(str(k))
    assert r['ok'] and r['kn5'][0]['avisos']['falta nodo de AC'] == ['AC_START_0', 'AC_PIT_0', 'AC_HOTLAP_START_0']


def test_layouts_traen_los_puntos_de_salida(tmp_path):
    z = tmp_path / 'zz.zip'; zip_layouts(z, {'ida': SALIDA, 'vuelta': SALIDA})
    r = kn5_preflight.revisar(str(z))
    assert r['ok'], r
    grande = next(k for k in r['kn5'] if k['archivo'] == 'zz/zz.kn5')
    assert 'falta nodo de AC' not in grande['avisos'] and 'falta cronometraje' not in grande['avisos'], grande['avisos']
    assert grande['info']['nodos_de_AC'] == 'en los .kn5 de los layouts: ida, vuelta'
    assert r['layouts']['ida'] == {'ini': 'zz/models_ida.ini', 'kn5': ['zz/zz.kn5', 'zz/zz_ida.kn5'], 'faltan_kn5': [], 'faltan_nodos': []}
    assert 'layout ida: zz.kn5, zz_ida.kn5' in correr(z).stdout


def test_layout_sin_pit_conserva_el_aviso(tmp_path):
    z = tmp_path / 'zz.zip'; zip_layouts(z, {'ida': SALIDA, 'vuelta': [n for n in SALIDA if n != 'AC_PIT_0']})
    r = kn5_preflight.revisar(str(z))
    assert r['ok'] and r['layouts']['vuelta']['faltan_nodos'] == ['AC_PIT_0']
    grande = next(k for k in r['kn5'] if k['archivo'] == 'zz/zz.kn5')
    assert 'falta nodo de AC' in grande['avisos'], 'un layout incompleto no puede tapar el aviso'


def test_layout_con_kn5_faltante_bloquea(tmp_path):
    z = tmp_path / 'zz.zip'; zip_layouts(z, {'ida': SALIDA, 'vuelta': None})
    r = kn5_preflight.revisar(str(z))
    assert not r['ok'] and r['layouts']['vuelta']['faltan_kn5'] == ['zz/zz_vuelta.kn5']
    out = correr(z); assert out.returncode == 1 and 'BLOQUEA  .kn5 del layout' in out.stdout


def test_horizonte_far_no_es_aviso_pero_otra_malla_gigante_si(tmp_path):
    # far_terreno (entorno.js) mide ~21 km de radio a propósito: se informa, no se avisa. Cualquier otra malla visible > 1,5 km sí avisa.
    k = tmp_path / 'zz.kn5'; k.write_bytes(kn5(meshes=[('far_terreno', QUAD, 0, 21000.0), ('ZZ_GRANDE', QUAD, 0, 3000.0)]))
    r = kn5_preflight.revisar(str(k))['kn5'][0]
    assert r['info']['horizonte'] == ['far_terreno r=21000m']
    assert r['avisos']['mallas visibles muy extendidas (no se descartan fuera de cámara)'] == ['ZZ_GRANDE r=3000m']


def _zip_con_repetido(path, segundo):
    import warnings
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')  # zipfile avisa «Duplicate name»: es justo lo que se prueba
        with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as z:
            z.writestr('zz/zz.kn5', kn5()); z.writestr('zz/data/surfaces.ini', '[SURFACE_0]\nKEY=ROAD\n')
            z.writestr('biblioteca/roca_albedo.png', b'PNG-uno'); z.writestr('biblioteca/roca_albedo.png', segundo)


def test_err_e2e_03_nombre_repetido_mismo_contenido_avisa(tmp_path):
    z = tmp_path / 'dup.zip'; _zip_con_repetido(z, b'PNG-uno')
    r = kn5_preflight.revisar(str(z))
    assert r['ok'], r
    assert r['zip']['duplicados'] == [{'nombre': 'biblioteca/roca_albedo.png', 'veces': 2, 'distinto': False}]
    s = correr(z); assert s.returncode == 0 and 'nombres repetidos (mismo contenido)' in s.stdout, s.stdout


def test_err_e2e_03_nombre_repetido_con_otro_contenido_bloquea(tmp_path):
    z = tmp_path / 'dup2.zip'; _zip_con_repetido(z, b'PNG-otro-distinto')
    r = kn5_preflight.revisar(str(z))
    assert not r['ok'] and r['zip']['duplicados'][0]['distinto']
    s = correr(z); assert s.returncode == 1 and 'BLOQUEA  nombres repetidos con OTRO contenido' in s.stdout, s.stdout


def test_zip_sin_repetidos_no_informa(tmp_path):
    z = tmp_path / 'zz.zip'; escribir_zip(z, kn5())
    assert 'duplicados' not in kn5_preflight.revisar(str(z))['zip']


# AC-08 (14/12): el preflight mide la geometría de colisión (mallas <número><CLAVE>): triángulos, triángulos por km con el
# largo de ui_track.json y caras físicas chicas (arista mayor < 10 cm). Solo informa: no hay umbral aprobado.
def _quad(esc):
    return [(x * esc, y * esc, z * esc, nx, ny, nz, u, v) for x, y, z, nx, ny, nz, u, v in
            [(0, 0, 0, 0, 1, 0, 0, 0), (1, 0, 0, 0, 1, 0, 1, 0), (1, 0, 1, 0, 1, 0, 1, 1), (0, 0, 1, 0, 1, 0, 0, 1)]]


def test_ac08_fisica_triangulos_por_km_y_caras_chicas(tmp_path):
    datos = kn5(meshes=[('1ROAD', _quad(1), 0), ('2ROAD', _quad(0.05), 0), ('ZZ_1', _quad(0.01), 0)])
    z = tmp_path / 'zz.zip'
    with zipfile.ZipFile(z, 'w') as zf:
        zf.writestr('zz/zz.kn5', datos); zf.writestr('zz/data/surfaces.ini', '[SURFACE_0]\nKEY=ROAD\n')
        zf.writestr('zz/ui/ui_track.json', '{"name": "zz", "length": "500m"}')
    r = kn5_preflight.revisar(str(z))
    f = r['kn5'][0]['info']['fisica']
    assert f['mallas'] == 2 and f['triangulos'] == 4          # la malla visual ZZ_1 no cuenta
    assert f['largo_m'] == 500 and f['triangulos_por_km'] == 8
    assert f['caras_menores_10cm'] == 2                         # los dos triángulos de la piedra de 5 cm
    assert math.isclose(f['arista_min_m'], 0.05 * math.sqrt(2), rel_tol=1e-3)
    assert f['mallas_con_caras_chicas'] == ['2ROAD']
    assert r['ok']                                              # informa, no bloquea
    out = correr(z).stdout
    assert 'física   2 mallas · 4 triángulos (8/km) · 2 caras < 10 cm' in out
