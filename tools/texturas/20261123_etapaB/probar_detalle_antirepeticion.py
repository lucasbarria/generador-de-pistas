"""QA: prueba agregar microdetalle envolvente al tile IMG_6872 para superar el
test de parches desplazados sin romper la costura. Solo escribe en _testeos_repeticion.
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
final = Path("C:/Users/Lucas/generador-de-pistas/assets_fuente/texturas_fotos/20261123_etapaB/pasto_estepa_seca_etapaB/pasto_estepa_seca_etapaB_albedo_2k.png")
tile = np.asarray(Image.open(final), dtype=np.float32) / 255
rng = np.random.default_rng(90210)
ruido = _wrap_gaussian(rng.standard_normal((2048, 2048), dtype=np.float32), 1.1)
ruido = ruido / max(1e-6, ruido.std())

for sigma, amp in [(1.1, 0.010), (1.1, 0.020), (1.1, 0.035), (2.5, 0.025)]:
    r = ruido if sigma == 1.1 else _wrap_gaussian(
        rng.standard_normal((2048, 2048), dtype=np.float32), sigma)
    r = r / max(1e-6, r.std())
    out = np.clip(tile + r[:, :, None] * amp, 0, 1)
    nombre = f"detalle_s{str(sigma).replace('.','_')}_a{str(amp).replace('.','_')}"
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
