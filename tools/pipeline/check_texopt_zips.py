# Integridad de exportaciones con texturas optimizadas: referencias, placeholders, mipmaps y consistencia con el original.
# Uso: python3 tools/pipeline/check_texopt_zips.py original.zip variante1.zip [variante2.zip ...]
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kn5_texturas import analizar
orig = analizar(sys.argv[1]); base_ph = set(orig['integridad']['refs_a_placeholder_4x4'])  # 4×4 que ya existen en el original (ml_mask, ml_flat_nm)
otex = {t['nombre']: t for t in orig['texturas']}; ok_all = True
for z in sys.argv[2:]:
    a = analizar(z); I = a['integridad']; tex = {t['nombre']: t for t in a['texturas']}
    errs = []
    if I['refs_faltantes']: errs.append('referencias faltantes: %s' % I['refs_faltantes'])
    nuevos_ph = set(I['refs_a_placeholder_4x4']) - base_ph
    if nuevos_ph: errs.append('materiales apuntando a un placeholder: %s' % sorted(nuevos_ph))
    if I['sin_mipmaps_completos']: errs.append('sin mipmaps: %s' % I['sin_mipmaps_completos'])
    if a['n_materiales'] != orig['n_materiales']: errs.append('cantidad de materiales distinta')
    if a['n_texturas'] != orig['n_texturas']: errs.append('cantidad de texturas distinta')
    if a['nodos_md5'] != orig['nodos_md5']: errs.append('la geometría (sección de nodos del KN5) cambió')
    cambiadas = sorted(n for n, t in tex.items() if n in otex and t['md5'] != otex[n]['md5'])
    print(json.dumps({'variante': os.path.basename(z), 'ok': not errs, 'errores': errs, 'texturas_cambiadas': cambiadas,
                      'zip_MB': round(a['zip']['zip_bytes'] / 1e6, 2), 'kn5_MB': round(a['kn5_bytes'] / 1e6, 2), 'texturas_MB': round(a['texturas_bytes'] / 1e6, 2)}, ensure_ascii=False))
    ok_all &= not errs
sys.exit(0 if ok_all else 1)
