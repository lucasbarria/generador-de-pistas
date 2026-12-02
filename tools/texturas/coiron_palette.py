"""Paleta pajiza muestreada de las fotos de estepa de Lucas (solo lectura)."""

from __future__ import annotations

import json
from pathlib import Path

import cv2
import numpy as np

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
FOTOS = ROOT / "presets" / "pisos" / "ripio_rio_grande" / "fotos_referencia"
OUT = ROOT / "tools" / "texturas" / "coiron_palette.json"
NOMBRES = ["IMG_6887.jpg", "IMG_6891.jpg", "IMG_6872.jpg"]


def build() -> dict:
    pix = []
    for name in NOMBRES:
        im = cv2.imread(str(FOTOS / name))
        if im is None:
            continue
        rgb = cv2.cvtColor(im, cv2.COLOR_BGR2RGB).reshape(-1, 3).astype(np.float32) / 255
        # franjas pajizas/tierra seca: rojo >= verde >= azul, saturación moderada
        ok = ((rgb[:, 0] >= rgb[:, 1] - 0.02) &
              (rgb[:, 1] >= rgb[:, 2] - 0.02) &
              ((rgb.max(1) - rgb.min(1)) > 0.06) &
              ((rgb.max(1) - rgb.min(1)) < 0.45) &
              (rgb.mean(1) > 0.22) & (rgb.mean(1) < 0.85))
        sample = rgb[ok]
        if len(sample):
            idx = np.random.default_rng(41).choice(len(sample), min(12000, len(sample)), replace=False)
            pix.append(sample[idx])
    allpix = np.concatenate(pix)
    lum = allpix.mean(1)
    palette = []
    for q in (20, 35, 50, 65, 80, 92):
        c = allpix[np.argmin(np.abs(lum - np.percentile(lum, q)))]
        palette.append([round(float(v), 4) for v in c])
    data = {
        "fuente": NOMBRES,
        "metodo": "selección de píxeles pajizos (R>=G>=B, saturación 0.06-0.45) y cuantiles de luminancia",
        "palette": palette,
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    return data


if __name__ == "__main__":
    print(json.dumps(build(), ensure_ascii=False))
