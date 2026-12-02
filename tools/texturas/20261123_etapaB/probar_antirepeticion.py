"""QA: prueba mezclas estocásticas envolventes sobre el tile IMG_6872 para
romper la repetición local detectada sin degradar la costura. Solo escribe en
tools/texturas/20261123_etapaB/_testeos_repeticion/.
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

AQUI = Path(__file__).resolve().parent
TMP = AQUI / "_testeos_repeticion"
final = ROOT = Path("C:/Users/Lucas/generador-de-pistas/assets_fuente/texturas_fotos/20261123_etapaB/pasto_estepa_seca_etapaB/pasto_estepa_seca_etapaB_albedo_2k.png")
tile = np.asarray(Image.open(final), dtype=np.float32) / 255
rng = np.random.default_rng(77123)
mask0 = _wrap_gaussian(rng.random((2048, 2048), dtype=np.float32), 24)
mask0 = (mask0 - mask0.min()) / max(1e-6, mask0.max() - mask0.min())

for nombre, shift, amp in [("mezcla_a", (37, -19), 0.42),
                           ("mezcla_b", (53, 31), 0.55),
                           ("mezcla_c", (91, -47), 0.62)]:
    m = np.clip((mask0 - 0.5) * 2 * amp + 0.5, 0, 1)[:, :, None]
    otro = np.roll(tile, shift=shift, axis=(0, 1))
    mix = tile * (1 - m) + otro * m
    png = TMP / f"{nombre}.png"
    if not png.exists():
        Image.fromarray((mix * 255 + 0.5).astype(np.uint8)).save(png)
    p = subprocess.run([sys.executable, str(TOOLS / "detector_repeticion.py"),
                        "--imagen", str(png), "--periodo-tile", "2048"],
                       capture_output=True, text=True)
    txt = p.stdout
    rep = json.loads(txt[txt.index("{"):])
    print(nombre, "costura", seam_metrics(mix), "pasa", rep["pasa"])
