"""QA: mezcla envolvente de dos fotos propias para conservar la buena costura
de IMG_6872 y superar el test de repetición. Solo escribe en _testeos_repeticion.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image

TOOLS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(TOOLS))
from pbr_pipeline import seam_metrics, _wrap_gaussian

TMP = Path(__file__).resolve().parent / "_testeos_repeticion"
a = np.asarray(Image.open(TMP / "tile_IMG_6872.png"), dtype=np.float32) / 255
b = np.asarray(Image.open(TMP / "tile_IMG_6887.png"), dtype=np.float32) / 255
rng = np.random.default_rng(31415)
m = _wrap_gaussian(rng.random((2048, 2048), dtype=np.float32), 32)
m = np.clip((m - 0.5) * 2.4 + 0.5, 0, 1)[:, :, None]

for w in (0.25, 0.4, 0.5, 0.65):
    out = a * (1 - m * w) + b * (m * w)
    nombre = f"mix_fotos_w{str(w).replace('.','_')}"
    png = TMP / f"{nombre}.png"
    if not png.exists():
        Image.fromarray((out * 255 + 0.5).astype(np.uint8)).save(png)
    p = subprocess.run([sys.executable, str(TOOLS / "detector_repeticion.py"),
                        "--imagen", str(png), "--periodo-tile", "2048"],
                       capture_output=True, text=True)
    rep = json.loads(p.stdout[p.stdout.index("{"):])
    print(nombre, "costura", seam_metrics(out), "pasa", rep["pasa"],
          "pico", round(rep["autocorrelacion_2d"]["pico"], 3),
          "mae", round(rep["parches_desplazados"]["mae"], 3))
