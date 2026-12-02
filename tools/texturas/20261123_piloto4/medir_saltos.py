"""Mide saltos de luminancia por fila/columna con sostenimiento espacial (solo lectura)."""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import compuertas as c

BASE = Path("C:/Users/Lucas/generador-de-pistas/assets_fuente/texturas_fotos/20261123_piloto4/antes_v3_reconstruido")


def analyze(path: Path) -> None:
    a = c.cargar(path, lado=512)
    lum = c.luminancia(a)
    py = c.perfil_saltos(lum.mean(axis=1))
    px = c.perfil_saltos(lum.mean(axis=0))
    print(f"\n== {path.name} ==")
    for eje, j in (("y(filas)", py), ("x(columnas)", px)):
        med = float(np.median(j))
        mad = float(np.median(np.abs(j - med)))
        sig = max(1.4826 * mad, 0.15)
        tops = sorted(range(len(j)), key=lambda i: -j[i])[:8]
        print(f"  {eje}: med={med:.2f} mad_sigma={sig:.2f} max={j.max():.2f}")
        for i in tops:
            print(f"    pos={i:3d} frac={i/512:.3f} salto={j[i]:5.2f} z={(j[i]-med)/sig:5.2f}")


if __name__ == "__main__":
    for f in sorted(BASE.glob("*.png")):
        analyze(f)
