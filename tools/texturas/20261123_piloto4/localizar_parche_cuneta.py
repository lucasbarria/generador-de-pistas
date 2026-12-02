"""Localiza el parche rectangular de la cuneta en la fuente rectificada (solo lectura)."""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pbr_pipeline import crop_square, load_heic, to_arr
from rectificar import rectify_lower_strip
sys.path.insert(0, str(Path(__file__).resolve().parent))
import compuertas as c

ORIGINALES = Path("C:/Users/Lucas/Downloads/RIO_GRANDE_ANALISIS/ORIGINALES")
im, _ = load_heic(ORIGINALES / "IMG_6896.HEIC")
rgb = rectify_lower_strip(to_arr(im))
small = np.asarray(Image.fromarray((rgb*255).astype(np.uint8)).resize((512, 512), Image.Resampling.BOX),
                   dtype=np.float32)/255
lum = c.luminancia(small)
sy, sx = c.perfil_bandas(lum)
for eje, d in (("y", sy), ("x", sx)):
    med = float(np.median(d)); sig = max(1.4826*float(np.median(np.abs(d-med))), 0.15)
    tops = sorted(range(len(d)), key=lambda i: -d[i])[:10]
    print(eje, " ".join(f"{i}({i/512:.2f})={d[i]:.1f}/z{(d[i]-med)/sig:.1f}" for i in tops))
