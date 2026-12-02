"""Perfil de salto entre bandas (k filas/columnas a cada lado) para detectar costuras de exposición."""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import compuertas as c

BASE = Path("C:/Users/Lucas/generador-de-pistas/assets_fuente/texturas_fotos/20261123_piloto4/antes_v3_reconstruido")


def bandas(lum: np.ndarray, k: int, eje: str) -> np.ndarray:
    n = lum.shape[0]
    if eje == "y":
        p = lum.mean(axis=1)
    else:
        p = lum.mean(axis=0)
    # media circular de k muestras a cada lado del borde i (borde entre i-1 e i)
    idx = np.arange(n)
    above = np.array([p[(i - k + np.arange(k)) % n].mean() for i in idx])
    below = np.array([p[(i + np.arange(k)) % n].mean() for i in idx])
    return np.abs(above - below) * 255.0


if __name__ == "__main__":
    for f in sorted(BASE.glob("*.png")):
        lum = c.luminancia(c.cargar(f, lado=512))
        print(f"\n== {f.name} ==")
        for k in (4, 8, 16):
            parts = []
            for eje in ("y", "x"):
                d = bandas(lum, k, eje)
                med, sig = float(np.median(d)), max(float(1.4826*np.median(np.abs(d-np.median(d)))), 0.15)
                top = int(np.argmax(d))
                parts.append(f"{eje}: max={d.max():5.2f}@{top/512:.2f} z={(d[top]-med)/sig:4.1f} med={med:4.2f}")
            print(f"  k={k:2d}  " + "  ".join(parts))
