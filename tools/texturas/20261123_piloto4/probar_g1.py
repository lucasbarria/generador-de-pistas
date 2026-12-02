"""Prueba de detección dirigida del celular en la foto fuente vs albedo final."""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import compuertas as c

BBOX = (1270, 1520, 1820, 2520)
BASE = Path("C:/Users/Lucas/generador-de-pistas")
FOTO = BASE / "assets_fuente/texturas_fotos/20261123_piloto4/fotos_origen/" \
                 "piso_ripio_pedregoso_este_v4_fuente_recorte.png"
ALB = BASE / "assets_fuente/texturas_fotos/20261123_piloto4/sets_pbr/" \
              "piso_ripio_pedregoso_este_v4/piso_ripio_pedregoso_este_v4_albedo_2k.png"


def stats(path: Path) -> dict:
    a = c.cargar(path, 1024)
    hsv = cv2.cvtColor((a * 255).astype(np.uint8), cv2.COLOR_RGB2HSV)
    v = hsv[:, :, 2].astype(np.float32) / 255
    s = hsv[:, :, 1].astype(np.float32) / 255
    x0, y0, x1, y1 = [round(q * 1024 / 3024) for q in BBOX]
    m = 20
    inner_v = float(v[y0:y1, x0:x1].mean())
    inner_s = float(s[y0:y1, x0:x1].mean())
    ring_v = float(np.concatenate([v[y0-m:y0, x0:x1].ravel(), v[y1:y1+m, x0:x1].ravel(),
                                   v[y0:y1, x0-m:x0].ravel(), v[y0:y1, x1:x1+m].ravel()]).mean())
    ring_s = float(np.concatenate([s[y0-m:y0, x0:x1].ravel(), s[y1:y1+m, x0:x1].ravel(),
                                   s[y0:y1, x0-m:x0].ravel(), s[y0:y1, x1:x1+m].ravel()]).mean())
    # Contraste de borde: diferencia media entre la franja interior y la exterior.
    b = 8
    bordes = [abs(float(v[y0:y0+b, x0:x1].mean() - v[y0-b:y0, x0:x1].mean())),
              abs(float(v[y1-b:y1, x0:x1].mean() - v[y1:y1+b, x0:x1].mean())),
              abs(float(v[y0:y1, x0:x0+b].mean() - v[y0:y1, x0-b:x0].mean())),
              abs(float(v[y0:y1, x1-b:x1].mean() - v[y0:y1, x1:x1+b].mean()))]
    return {"bbox1024": [x0, y0, x1, y1], "V_interior": round(inner_v, 3),
            "S_interior": round(inner_s, 3), "V_anillo": round(ring_v, 3),
            "S_anillo": round(ring_s, 3), "bordes": [round(x, 3) for x in bordes]}


for p in (FOTO, ALB):
    print(p.name, stats(p))
