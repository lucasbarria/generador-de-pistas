"""Prototipo rápido: comprueba que el pipeline v4 pasa las compuertas G1/G2."""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pbr_pipeline import crop_square, delight, load_heic, to_arr
sys.path.insert(0, str(Path(__file__).resolve().parent))
import compuertas as c
import seamless
from generar_piloto4 import ORIGINALES, rellenar_telefono

OUT = Path(__file__).resolve().parent / "_prototipo"
OUT.mkdir(exist_ok=True)

im, _ = load_heic(ORIGINALES / "IMG_6902.HEIC")
arr = to_arr(crop_square(im, 1.0))
sin_phone, mask, info = rellenar_telefono(arr)
lit = delight(sin_phone, 0.35)
tile, rep = seamless.tile_final(lit)
p = OUT / "proto_pedregoso.png"
c.cargar  # noqa
from pbr_pipeline import to_img
to_img(tile).save(p)
r1 = c.analizar_costuras(p)
r2 = c.detectar_rectangulo_oscuro(p)
print(json.dumps({
    "telefono": info,
    "reparacion": rep,
    "costuras": {"resultado": r1["resultado"], "costuras": r1["costuras"][:6],
                 "max_f": max(r1["saltos_filas"]), "max_c": max(r1["saltos_columnas"])},
    "objetos": {"resultado": r2["resultado"], "candidatos": r2["candidatos"][:5]},
}, ensure_ascii=False, indent=2))
