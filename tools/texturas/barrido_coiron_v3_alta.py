"""Segundo barrido del coirón: maximizar cobertura manteniendo 60-70 % de masa."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
TOOLS = ROOT / "tools" / "texturas"
DESCARTES = (ROOT / "assets_fuente" / "texturas_fotos" / "_descartados"
             / "piloto_v3_descartes" / "barrido_coiron_alta")
BLENDER = Path("C:/Program Files/Blender Foundation/Blender 5.3/blender.exe")

CONFIGS = [
    ("g", 260, 320, "0.70,0.23,0.07", 0.0034, 0.0060, 1.15),
    ("h", 300, 360, "0.72,0.22,0.06", 0.0034, 0.0060, 1.15),
    ("i", 260, 320, "0.75,0.20,0.05", 0.0036, 0.0062, 1.18),
    ("j", 220, 280, "0.70,0.23,0.07", 0.0036, 0.0062, 1.18),
]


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
        bajos = todos = 0
        cobertura = 0.0
        n = 0
        for p in sorted(out.glob(f"{prefijo}_*.png")):
            a = np.asarray(Image.open(p).convert("RGBA"), dtype=np.float32) / 255
            alfa = a[:, :, 3] > 0.5
            bajos += int(alfa[int(alfa.shape[0] * 0.6):, :].sum())
            todos += int(alfa.sum())
            cobertura += float(alfa.mean())
            n += 1
        m = {
            "config": nombre, "n": [nmin, nmax], "pesos": pesos,
            "ancho": [amin, amax], "refuerzo_corto": ref,
            "masa_tercio_inferior_pct": round(bajos / max(1, todos) * 100, 1),
            "cobertura_media_pct": round(cobertura / max(1, n) * 100, 2),
        }
        m["cumple"] = 60 <= m["masa_tercio_inferior_pct"] <= 70
        resultados.append(m)
        print(json.dumps(m, ensure_ascii=False))
    destino = DESCARTES / "barrido_coiron_alta_resultados.json"
    if destino.exists():
        raise FileExistsError(destino)
    destino.write_text(json.dumps(resultados, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"resultado: {destino}")


if __name__ == "__main__":
    main()
