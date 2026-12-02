"""QA: busca un recorte de IMG_6887 que pase el detector de repetición y
minimice la costura. Solo escribe en _testeos_repeticion/.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

TOOLS = Path(__file__).resolve().parents[1]
AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(TOOLS))
sys.path.insert(0, str(AQUI))
from pbr_pipeline import load_heic, delight, resize, seam_metrics
from tile_shift_v3 import mincut_shift_tile
from generar_pasto_etapaB import score_region

TMP = AQUI / "_testeos_repeticion"
HEIC = Path("C:/Users/Lucas/Downloads/RIO_GRANDE_ANALISIS/ORIGINALES/IMG_6887.HEIC")
im, _ = load_heic(HEIC)
rgb = np.asarray(im)
h, w = rgb.shape[:2]
small = cv2.resize(rgb, (w // 4, h // 4), interpolation=cv2.INTER_AREA)
sh, sw = small.shape[:2]
side = int(sw * 0.62)
cands = []
for y in range(int(sh * 0.38), sh - side + 1, max(1, side // 8)):
    for x in range(0, sw - side + 1, max(1, side // 6)):
        win = small[y:y + side, x:x + side]
        px = win.reshape(-1, 3).astype(np.float32) / 255
        sc = score_region(px[::3])
        cands.append((sc["score"], x * 4, y * 4, side * 4))
cands.sort(reverse=True)

resultados = []
for score, x, y, s in cands[:8]:
    s = min(s, w - x, h - y)
    crop = rgb[y:y + s, x:x + s]
    tile, _ = mincut_shift_tile((delight(resize(crop.astype(np.float32) / 255, 2048), 0.65) * 255).astype(np.uint8), 2048)
    tag = f"opt_6887_x{x}_y{y}"
    png = TMP / f"{tag}.png"
    if not png.exists():
        Image.fromarray(tile).save(png)
    p = subprocess.run([sys.executable, str(TOOLS / "detector_repeticion.py"),
                        "--imagen", str(png), "--periodo-tile", "2048"],
                       capture_output=True, text=True)
    rep = json.loads(p.stdout[p.stdout.index("{"):])
    seam = seam_metrics(tile.astype(np.float32) / 255)
    resultados.append({"tag": tag, "xy": [x, y], "score": round(score, 3),
                       "seam": seam, "pasa": rep["pasa"]})
    print(tag, "pasa", rep["pasa"], "seam", seam["seam_x_over_interior"], seam["seam_y_over_interior"])
(TMP / "optimo_recorte_6887.json").write_text(
    json.dumps(resultados, ensure_ascii=False, indent=2), encoding="utf-8")
