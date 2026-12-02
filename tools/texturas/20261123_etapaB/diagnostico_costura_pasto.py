"""Diagnóstico (solo lectura de fotos, sin salidas de asset): compara la costura
del tile v3 para cada candidata y recorte seleccionado. Ayuda a decidir la foto
sin ver imágenes. Escribe solo un JSON de diagnóstico en esta carpeta.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import cv2
import numpy as np

TOOLS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(TOOLS))
from pbr_pipeline import load_heic, delight, seam_metrics, resize
from tile_shift_v3 import mincut_shift_tile

AQUI = Path(__file__).resolve().parent
HEIC_DIR = Path("C:/Users/Lucas/Downloads/RIO_GRANDE_ANALISIS/ORIGINALES")
sel = json.loads((AQUI / "seleccion_pasto.json").read_text(encoding="utf-8"))
out = []
for o in sel["opciones"]:
    im, _ = load_heic(HEIC_DIR / o["archivo"])
    arr = np.asarray(im)
    x, y, s = o["recorte"]["xy"]
    crop = arr[y:y + s, x:x + s]
    rgb = resize(crop.astype(np.float32) / 255, 2048)
    delit = delight(rgb, 0.65)
    tile, _ = mincut_shift_tile((delit * 255).astype(np.uint8), 2048)
    out.append({"archivo": o["archivo"], "seam": seam_metrics(tile.astype(np.float32) / 255),
                "recorte": o["recorte"]})
(AQUI / "diagnostico_costura_pasto.json").write_text(
    json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
for o in out:
    print(o["archivo"], o["seam"])
