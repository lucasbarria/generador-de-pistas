"""Barrido de parámetros del coirón v3 (solo sondeo; escribe en _descartados).

Corre Blender 5.3 en background varias veces con configuraciones distintas y
mide, sobre las tarjetas renderizadas, la fracción de píxeles alfa en el tercio
inferior y la cobertura alfa media. No toca ningún asset vigente.
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
TOOLS = ROOT / "tools" / "texturas"
DESCARTES = ROOT / "assets_fuente" / "texturas_fotos" / "_descartados" / "piloto_v3_descartes" / "barrido_coiron"
BLENDER = Path("C:/Program Files/Blender Foundation/Blender 5.3/blender.exe")

CONFIGS = [
    ("a_baseline", 112, 142, "0.55,0.31,0.14", 0.0022, 0.0044, 1.12),
    ("b_medio", 135, 165, "0.60,0.28,0.12", 0.0026, 0.0050, 1.14),
    ("c_medio_denso", 150, 180, "0.60,0.28,0.12", 0.0026, 0.0050, 1.14),
    ("d_corto_ancho", 135, 165, "0.62,0.27,0.11", 0.0028, 0.0052, 1.15),
    ("e_corto_denso", 150, 180, "0.65,0.25,0.10", 0.0028, 0.0052, 1.15),
    ("f_fino", 120, 150, "0.60,0.28,0.12", 0.0022, 0.0044, 1.12),
]


def medir(carpeta: Path, prefijo: str) -> dict:
    bajos = todos = cobertura = 0
    n = 0
    for p in sorted(carpeta.glob(f"{prefijo}_*.png")):
        a = np.asarray(Image.open(p).convert("RGBA"), dtype=np.float32) / 255
        alfa = a[:, :, 3] > 0.5
        h = alfa.shape[0]
        bajos += int(alfa[int(h * 0.6):, :].sum())
        todos += int(alfa.sum())
        cobertura += float(alfa.mean())
        n += 1
    return {
        "masa_tercio_inferior_pct": round(bajos / max(1, todos) * 100, 1),
        "cobertura_media_pct": round(cobertura / max(1, n) * 100, 2),
        "tarjetas": n,
    }


def main() -> None:
    DESCARTES.mkdir(parents=True, exist_ok=True)
    resultados = []
    for nombre, nmin, nmax, pesos, amin, amax, ref in CONFIGS:
        out = DESCARTES / nombre
        prefijo = "sonda"
        cmd = [str(BLENDER), "--background", "--python",
               str(TOOLS / "blender_coiron_v3.py"), "--", "--out", str(out),
               "--palette", str(TOOLS / "coiron_palette_v3.json"),
               "--count", "2", "--seed", "67", "--size", "256",
               "--prefix", prefijo, "--n-min", str(nmin), "--n-max", str(nmax),
               "--pesos", pesos, "--ancho-min", str(amin), "--ancho-max", str(amax),
               "--refuerzo-corto", str(ref)]
        proc = subprocess.run(cmd, capture_output=True, text=True, cwd=str(ROOT))
        if proc.returncode:
            print(f"FALLÓ {nombre}: {proc.stderr[-800:]}")
            continue
        m = medir(out, prefijo)
        m.update({"config": nombre, "n": [nmin, nmax], "pesos": pesos,
                  "ancho": [amin, amax], "refuerzo_corto": ref,
                  "cumple_masa": 60 <= m["masa_tercio_inferior_pct"] <= 70})
        resultados.append(m)
        print(json.dumps(m, ensure_ascii=False))
    destino = DESCARTES / "barrido_coiron_resultados.json"
    if destino.exists():
        raise FileExistsError(destino)
    destino.write_text(json.dumps(resultados, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"resultado: {destino}")


if __name__ == "__main__":
    main()
