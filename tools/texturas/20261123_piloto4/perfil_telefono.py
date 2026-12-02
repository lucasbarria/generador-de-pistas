"""Perfiles de luminancia para acotar el borde del celular en IMG_6902."""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pbr_pipeline import crop_square, load_heic, to_arr

ORIGINALES = Path("C:/Users/Lucas/Downloads/RIO_GRANDE_ANALISIS/ORIGINALES")
im, _ = load_heic(ORIGINALES / "IMG_6902.HEIC")
a = to_arr(crop_square(im, 1.0))
lum = 0.299 * a[:, :, 0] + 0.587 * a[:, :, 1] + 0.114 * a[:, :, 2]
hsv = cv2.cvtColor((a * 255).astype(np.uint8), cv2.COLOR_RGB2HSV)
sat = hsv[:, :, 1].astype(np.float32) / 255
n = a.shape[1]

print("Perfil por columna (x, lum media en y=1500..2500, sat media):")
for x in range(1200, 2101, 50):
    print(f"  {x:4d}  {lum[1500:2500, x:x+50].mean():.3f}  {sat[1500:2500, x:x+50].mean():.3f}")
print("Perfil por fila (y, lum media en x=1350..1900, sat media):")
for y in range(1300, 2701, 50):
    print(f"  {y:4d}  {lum[y:y+50, 1350:1900].mean():.3f}  {sat[y:y+50, 1350:1900].mean():.3f}")
print("Quantiles zona interior estimada:")
zone = lum[1550:2450, 1380:1880]
print("  lum", np.round(np.percentile(zone, [1, 5, 25, 50, 75, 95, 99]), 3))
print("  sat", np.round(np.percentile(sat[1550:2450, 1380:1880], [1, 5, 25, 50, 75, 95, 99]), 3))
print("Gradientes medios (bordes):")
gy = np.abs(np.diff(lum[:, 1380:1880].mean(axis=1)))
gx = np.abs(np.diff(lum[1550:2450, :].mean(axis=0)))
print("  filas con mayor |dL/dy|:", sorted([(round(float(gy[i]), 4), i) for i in range(1300, 2700)], reverse=True)[:12])
print("  columnas con mayor |dL/dx|:", sorted([(round(float(gx[i]), 4), i) for i in range(1200, 2100)], reverse=True)[:12])
