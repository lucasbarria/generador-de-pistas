"""Aísla periodizar+aplanado, sin el bucle de reparación."""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pbr_pipeline import _wrap_gaussian, crop_square, delight, load_heic, to_arr, to_img
sys.path.insert(0, str(Path(__file__).resolve().parent))
import compuertas as c
import seamless
from generar_piloto4 import ORIGINALES, rellenar_telefono

OUT = Path(__file__).resolve().parent / "_prototipo"
im, _ = load_heic(ORIGINALES / "IMG_6902.HEIC")
sin, _, _ = rellenar_telefono(to_arr(crop_square(im, 1.0)))
lit = delight(sin, 0.35)
src = np.asarray(Image.fromarray((lit*255).astype(np.uint8)).resize((2048, 2048), Image.Resampling.BOX),
                 dtype=np.float32)/255
per = seamless.periodizar(src, sigma_frac=0.06, blend_frac=0.02)
res = []
for strength in (0.0, 0.5, 0.85):
    low = _wrap_gaussian(per, 2048*0.08)
    a = np.clip(per - strength*(low-float(np.median(low))), 0, 1)
    p = OUT / f"sinrep_{strength}.png"
    to_img(a).save(p)
    r = c.analizar_costuras(p)
    res.append({"strength": strength, "resultado": r["resultado"],
                "picos": r["costuras"], "max": round(max(r["saltos_filas"]+r["saltos_columnas"]),2),
                "objetos": c.detectar_rectangulo_oscuro(p)["resultado"]})
print(json.dumps(res, ensure_ascii=False, indent=2))
