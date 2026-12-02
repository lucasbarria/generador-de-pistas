"""Diagnóstico de las dos fallas de compuerta (G1 foto, G2 compactado)."""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pbr_pipeline import crop_square, delight, load_heic, to_arr, to_img
sys.path.insert(0, str(Path(__file__).resolve().parent))
import compuertas as c
import seamless
from generar_piloto4 import ORIGINALES

OUT = Path(__file__).resolve().parent / "_prototipo"
OUT.mkdir(exist_ok=True)


def candidatos(a: np.ndarray) -> list[dict]:
    hsv = cv2.cvtColor((a * 255).astype(np.uint8), cv2.COLOR_RGB2HSV)
    v = hsv[:, :, 2].astype(np.float32) / 255
    s = hsv[:, :, 1].astype(np.float32) / 255
    m = ((v < 0.30) | ((s < 0.34) & (v < 0.50))).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    salida = []
    for q in cs:
        x, y, w, h = cv2.boundingRect(q)
        area = cv2.contourArea(q)
        if area < 1500:
            continue
        relleno = area / (w * h)
        aspecto = max(w / h, h / w)
        lados = len(cv2.approxPolyDP(q, 0.045 * cv2.arcLength(q, True), True))
        vm = float(v[y:y+h, x:x+w].mean())
        sm = float(s[y:y+h, x:x+w].mean())
        salida.append({"bbox": [x, y, w, h], "area": round(area), "relleno": round(relleno, 2),
                       "aspecto": round(aspecto, 2), "lados": lados,
                       "v": round(vm, 2), "s": round(sm, 2)})
    return sorted(salida, key=lambda d: -d["area"])


im, _ = load_heic(ORIGINALES / "IMG_6902.HEIC")
foto = to_arr(crop_square(im, 1.0))
foto1024 = np.asarray(Image.fromarray((foto * 255).astype(np.uint8)).resize(
    (1024, 1024), Image.Resampling.BOX), dtype=np.float32) / 255
print("G1 foto candidatos:", candidatos(foto1024)[:6])

# G2: compactado con más iteraciones de reparación.
im, _ = load_heic(ORIGINALES / "IMG_6880.HEIC")
lit = delight(to_arr(crop_square(im, 1.0)), 0.35)
orig = seamless.reparar_saltos

def many(a, max_iter=10):
    return orig(a, max_iter=max_iter)

seamless.reparar_saltos = many
tile, rep = seamless.tile_final(lit)
p = OUT / "compactado_iter10.png"
to_img(tile).save(p)
r = c.analizar_costuras(p)
print("G2 compactado iter10:", r["resultado"], r["costuras"], "iters", rep["reparacion_iteraciones"])
