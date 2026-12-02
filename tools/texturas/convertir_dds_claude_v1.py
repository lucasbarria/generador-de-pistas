# -*- coding: utf-8 -*-
"""Convierte las texturas APROBADAS de Claude (claude_v1) a los DDS 1k que
build.py incrusta en el generador (TF_PHOTOS). Los DDS de la Tarea F v1/v2/v3
fueron rechazados y viven solo en _descartados; estos nuevos salen de:
docs/arboles/claude_v1/ (cordon_ripio_7040, cuneta_tierra_ramitas_7013,
pasto_verde_7022) y del atlas GrassFX v4 (coiron). Tarea J, 24/11/2026.
"""
import sys
import numpy as np
from pathlib import Path
from PIL import Image

sys.path.insert(0, r'C:\Users\Lucas\generador-de-pistas\tools\texturas')
from dds_writer import write_dxt1

ROOT = Path(r'C:\Users\Lucas\generador-de-pistas')
SRC = ROOT / 'docs' / 'arboles' / 'claude_v1'
DST = ROOT / 'assets_fuente' / 'texturas_fotos' / '20261123_tarea_f_cunetas'

jobs = [
    ('tf_cordon_ripio_1k.dds', SRC / 'cordon_ripio_7040_albedo.png'),
    ('tf_cuneta_fondo_1k.dds', SRC / 'cuneta_tierra_ramitas_7013_albedo.png'),
    ('tf_cuneta_pared_1k.dds', SRC / 'cuneta_tierra_ramitas_7013_albedo.png'),
    ('tf_pasto_ralo_1k.dds', SRC / 'pasto_verde_7022_albedo.png'),
    ('tf_coiron_1k.dds', ROOT / 'assets_fuente' / 'texturas_fotos' / '20261123_piloto4'
     / 'atlas' / 'coiron_procedural_v4' / 'atlas_coiron_procedural_v4_1k.png'),
]

DST.mkdir(parents=True, exist_ok=True)
for out_name, src in jobs:
    dst = DST / out_name
    if dst.exists():
        print('YA EXISTE (no se sobrescribe):', out_name)
        continue
    im = Image.open(src).convert('RGB')
    im = im.resize((1024, 1024), Image.Resampling.LANCZOS)
    rgb = np.asarray(im, dtype=np.uint8)
    write_dxt1(rgb, dst)
    print(out_name, '<-', src.name)

readme = DST / 'PROCEDENCIA_20261124.md'
if not readme.exists():
    readme.write_text(
        '# DDS 1k de bordes — procedencia claude_v1 (Tarea J, 24/11/2026)\n\n'
        'Los DDS de la Tarea F v1/v2/v3 fueron RECHAZADOS y viven solo en `_descartados/`.\n'
        'Estos DDS nuevos se derivan de las texturas APROBADAS de Claude:\n\n'
        '- `tf_cordon_ripio_1k.dds` <- `docs/arboles/claude_v1/cordon_ripio_7040_albedo.png`\n'
        '- `tf_cuneta_fondo_1k.dds` y `tf_cuneta_pared_1k.dds` <- `cuneta_tierra_ramitas_7013_albedo.png`\n'
        '- `tf_pasto_ralo_1k.dds` <- `pasto_verde_7022_albedo.png`\n'
        '- `tf_coiron_1k.dds` <- atlas GrassFX v4 (coiron_procedural_v4_1k)\n\n'
        'Referencia: docs/TAREA_INTEGRACION_GENERADOR_20261124.md punto B y\n'
        'docs/texturas/REVISION_CLAUDE_ENTORNO_Y_HORIZONTE_20261124.md (v5 rechazada).\n',
        encoding='utf-8')
    print('README escrito')
