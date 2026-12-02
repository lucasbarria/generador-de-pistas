"""QA (solo lectura de fotos): genera tiles temporales de candidatas y mide
costura + repetición para decidir si el tile final de IMG_6872 se conserva.
Escribe solamente en tools/texturas/20261123_etapaB/_testeos_repeticion/.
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
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pbr_pipeline import load_heic, delight, resize, seam_metrics
from tile_shift_v3 import mincut_shift_tile

AQUI = Path(__file__).resolve().parent
TMP = AQUI / "_testeos_repeticion"
TMP.mkdir(exist_ok=True)
HEIC = Path("C:/Users/Lucas/Downloads/RIO_GRANDE_ANALISIS/ORIGINALES")
DETECTOR = TOOLS / "detector_repeticion.py"
sel = json.loads((AQUI / "seleccion_pasto_final.json").read_text(encoding="utf-8"))

for op in sel["opciones"]:
    nombre = op["archivo"]
    im, _ = load_heic(HEIC / nombre)
    arr = np.asarray(im)
    x, y, s = op["recorte"]["xy"]
    crop = arr[y:y + s, x:x + s]
    rgb = resize(crop.astype(np.float32) / 255, 2048)
    tile, _ = mincut_shift_tile((delight(rgb, 0.65) * 255).astype(np.uint8), 2048)
    png = TMP / f"tile_{Path(nombre).stem}.png"
    if not png.exists():
        Image.fromarray(tile).save(png)
    out = TMP / f"repeticion_{Path(nombre).stem}.json"
    if not out.exists():
        p = subprocess.run([sys.executable, str(DETECTOR), "--imagen", str(png),
                            "--periodo-tile", "2048"],
                           capture_output=True, text=True, check=False)
        txt = p.stdout
        rep = json.loads(txt[txt.index("{"):])
        out.write_text(json.dumps(rep, ensure_ascii=False, indent=2), encoding="utf-8")
    rep = json.loads(out.read_text(encoding="utf-8"))
    print(nombre, "costura", seam_metrics(tile.astype(np.float32) / 255),
          "detector_pasa", rep["pasa"])
