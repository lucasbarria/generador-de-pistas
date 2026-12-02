"""Mide coherencia espacial de saltos: fila/columna con salto sostenido en toda la línea."""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import compuertas as c

BASE = Path("C:/Users/Lucas/generador-de-pistas/assets_fuente/texturas_fotos/20261123_piloto4/antes_v3_reconstruido")


def coherencia(lum: np.ndarray, eje: str, factor: float = 2.5, win: int = 32) -> np.ndarray:
    n = lum.shape[0]
    if eje == "y":
        dif = np.abs(np.diff(lum, axis=0))          # (n-1, n) salto entre filas
        out = np.zeros(n)
        for i in range(1, n - 1):
            ref = np.median(dif[max(0, i-win):min(n-1, i+win), :], axis=0)
            out[i] = np.mean(dif[i-1, :] > factor * ref + 0.004)
        return out
    dif = np.abs(np.diff(lum, axis=1))              # (n, n-1) salto entre columnas
    out = np.zeros(n)
    for i in range(1, n - 1):
        ref = np.median(dif[:, max(0, i-win):min(n-1, i+win)], axis=1)
        out[i] = np.mean(dif[:, i-1] > factor * ref + 0.004)
    return out


if __name__ == "__main__":
    for f in sorted(BASE.glob("*.png")):
        a = c.cargar(f, lado=512)
        lum = c.luminancia(a)
        print(f"\n== {f.name} ==")
        for eje in ("y", "x"):
            coh = coherencia(lum, eje)
            tops = sorted(range(len(coh)), key=lambda i: -coh[i])[:6]
            print(f"  {eje}: max={coh.max():.3f}  tops=" +
                  ", ".join(f"{i}({i/512:.2f})={coh[i]:.2f}" for i in tops))
