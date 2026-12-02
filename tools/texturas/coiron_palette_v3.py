"""Paleta v3 del coirón: base verde grisácea + pajizo dorado/ocre.

MuESTRA las mismas fotos propias que el piloto v2 (IMG_6887, IMG_6891, IMG_6872)
pero separa tres familias de color en vez de una única escala pajiza. No descarga
ni usa assets de terceros. Solo escribe tools/texturas/coiron_palette_v3.json.
"""

from __future__ import annotations

import json
from pathlib import Path

import cv2
import numpy as np

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
FOTOS = ROOT / "presets" / "pisos" / "ripio_rio_grande" / "fotos_referencia"
OUT = ROOT / "tools" / "texturas" / "coiron_palette_v3.json"
NOMBRES = ["IMG_6887.jpg", "IMG_6891.jpg", "IMG_6872.jpg"]


def _rgb() -> np.ndarray:
    partes = []
    for nombre in NOMBRES:
        im = cv2.imread(str(FOTOS / nombre))
        if im is None:
            continue
        rgb = cv2.cvtColor(im, cv2.COLOR_BGR2RGB).reshape(-1, 3).astype(np.float32) / 255
        partes.append(rgb[::7])
    if not partes:
        raise RuntimeError("No se encontraron las fotos de referencia del coirón")
    return np.concatenate(partes)


def _cuantiles(sel: np.ndarray, qs=(25, 50, 75)) -> list[list[float]]:
    if len(sel) < 20:
        return []
    lum = sel.mean(axis=1)
    return [[round(float(v), 4) for v in sel[np.argmin(np.abs(lum - np.percentile(lum, q)))]]
            for q in qs]


def build() -> dict:
    rgb = _rgb()
    r, g, b = rgb[:, 0], rgb[:, 1], rgb[:, 2]
    sat = rgb.max(axis=1) - rgb.min(axis=1)
    lum = rgb.mean(axis=1)

    base = rgb[(g >= r * 0.92) & (b >= r * 0.70) & (b >= g * 0.78) &
               (lum > 0.16) & (lum < 0.47) & (sat < 0.24)]
    oro = rgb[(r > g * 1.03) & (g > b * 1.08) & (sat > 0.20) & (sat < 0.58) &
              (lum > 0.40) & (lum < 0.82)]
    ocre = rgb[(r > g * 1.02) & (g > b * 1.03) & (sat > 0.26) & (sat < 0.62) &
               (lum > 0.27) & (lum < 0.62)]

    grupos = {
        "base_verde_gris": _cuantiles(base),
        "pajizo_dorado": _cuantiles(oro),
        "ocre": _cuantiles(ocre),
    }
    # Fallback determinista si alguna foto no aportó suficientes píxeles.
    if not grupos["base_verde_gris"]:
        grupos["base_verde_gris"] = [[0.28, 0.30, 0.24], [0.36, 0.38, 0.30], [0.44, 0.45, 0.37]]
    if not grupos["pajizo_dorado"]:
        grupos["pajizo_dorado"] = [[0.58, 0.49, 0.28], [0.70, 0.60, 0.36], [0.80, 0.70, 0.45]]
    if not grupos["ocre"]:
        grupos["ocre"] = [[0.47, 0.36, 0.21], [0.57, 0.44, 0.26], [0.66, 0.52, 0.32]]

    plana = [c for grupo in grupos.values() for c in grupo]
    data = {
        "fuente": NOMBRES,
        "metodo": (
            "selección de píxeles por familia cromática en fotos propias de estepa: "
            "base verde grisácea (G>=0.92R, B>=0.78G, sat<0.24), pajizo dorado "
            "(R>1.03G>1.08B, sat 0.20-0.58) y ocre (R>G>B, sat 0.26-0.62); "
            "cuantiles 25/50/75 de luminancia por familia"
        ),
        "muestras": {k: int(v) for k, v in
                     (("base", len(base)), ("oro", len(oro)), ("ocre", len(ocre)))},
        "grupos": grupos,
        "palette": plana,
        "nota": "Solo fotos propias de Lucas. Sin assets de terceros.",
    }
    if OUT.exists():
        raise FileExistsError(f"No se sobrescribe paleta existente: {OUT}")
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    return data


if __name__ == "__main__":
    print(json.dumps(build(), ensure_ascii=False))
