"""Compara el guardado con/sin +0.5 y con max_iter 3/10."""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pbr_pipeline import crop_square, delight, load_heic, to_arr
sys.path.insert(0, str(Path(__file__).resolve().parent))
import compuertas as c
import seamless
from generar_piloto4 import ORIGINALES

OUT = Path(__file__).resolve().parent / "_prototipo"
im, _ = load_heic(ORIGINALES / "IMG_6880.HEIC")
lit = delight(to_arr(crop_square(im, 1.0)), 0.35)

orig = seamless.reparar_saltos
for iters in (3, 10):
    seamless.reparar_saltos = lambda a, max_iter=iters: orig(a, max_iter=max_iter)
    tile, rep = seamless.tile_final(lit)
    for nombre, redondeo in (("sin", 0), ("con", 0.5)):
        rgb = (np.clip(tile, 0, 1) * 255 + redondeo).astype(np.uint8)
        p = OUT / f"cmp_i{iters}_{nombre}.png"
        Image.fromarray(rgb).save(p)
        r = c.analizar_costuras(p)
        print(iters, nombre, "iters", rep["reparacion_iteraciones"], r["resultado"], r["costuras"])
