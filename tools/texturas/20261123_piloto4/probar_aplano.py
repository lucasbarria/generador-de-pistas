"""Prueba cuánto aplanado de baja frecuencia hace falta para pasar G2."""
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
OUT.mkdir(exist_ok=True)
im, _ = load_heic(ORIGINALES / "IMG_6902.HEIC")
arr = to_arr(crop_square(im, 1.0))
sin, _, _ = rellenar_telefono(arr)
lit = delight(sin, 0.35)
per = seamless.periodizar(np.asarray(
    Image.fromarray((lit*255).astype(np.uint8)).resize((2048, 2048), Image.Resampling.BOX),
    dtype=np.float32)/255)

res = []
for strength in (0.5, 0.7, 0.85, 0.95):
    low = _wrap_gaussian(per, 164.0)
    a = np.clip(per - strength * (low - float(np.median(low))), 0, 1)
    p = OUT / f"aplano_{strength}.png"
    to_img(a).save(p)
    r = c.analizar_costuras(p)
    mx = max(r["saltos_filas"] + r["saltos_columnas"])
    res.append({"strength": strength, "resultado": r["resultado"], "max_salto": round(mx, 2),
                "n_picos": len(r["costuras"])})
print(json.dumps(res, ensure_ascii=False, indent=2))
