"""Depura el perfil de gradientes alrededor de los picos detectados."""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import compuertas as c

BASE = Path("C:/Users/Lucas/generador-de-pistas/assets_fuente/texturas_fotos/20261123_piloto4/antes_v3_reconstruido")
for f in sorted(BASE.glob("*.png")):
    a = c.cargar(f)
    lum = c.luminancia(a)
    jy, jx = c.perfil_saltos(lum.mean(axis=1)), c.perfil_saltos(lum.mean(axis=0))
    gy = np.abs(np.diff(lum, axis=0)).mean(axis=1)
    gx = np.abs(np.diff(lum, axis=1)).mean(axis=0)
    print("\n", f.name)
    print("  jy median/max", round(float(np.median(jy)), 2), round(float(jy.max()), 2),
          "gy median/max", round(float(np.median(gy)), 4), round(float(gy.max()), 4))
    print("  jx median/max", round(float(np.median(jx)), 2), round(float(jx.max()), 2),
          "gx median/max", round(float(np.median(gx)), 4), round(float(gx.max()), 4))
    for eje, j, g in (("y", jy, gy), ("x", jx, gx)):
        top = sorted(range(len(j)), key=lambda i: -j[i])[:5]
        print("  ", eje, "tops:", [(i, round(float(j[i]), 2), round(float(g[i]), 4),
                                    round(float(g[i] / max(np.median(g), 1e-6)), 2)) for i in top])
