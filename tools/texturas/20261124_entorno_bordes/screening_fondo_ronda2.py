"""Ronda 2 de screening para tf_cuneta_fondo_v5 (tras G2_FAIL de la ronda 1).

La ronda 1 falló la compuerta G2 con recortes anchos que atraviesan transiciones
de banda (sombra/tierra/ripio) del contenido: saltos sostenidos de luminancia
por fila/columna, tanto en la costura del tile como dentro del contenido.

Esta ronda mide DOS predictores baratos sobre el recorte crudo (sin tilear):
  1. G0 crudo (detector_repeticion, como la ronda 1) — diversidad de parches.
  2. Perfil de bandas (compuertas.perfil_bandas sobre el recorte tras delight +
     corrección de exposición) — cuenta los picos de salto sostenido que
     G2 marcaría: es el predictor directo de la compuerta G2.

NO genera tiles ni escribe en el repo: imprime un ranking por consola y un
JSON temporal fuera del repo para elegir los candidatos de la ronda 2.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
sys.path.insert(0, str(ROOT / "tools" / "texturas"))
sys.path.insert(0, str(ROOT / "tools" / "texturas" / "20261123_piloto4"))

import compuertas as c  # noqa: E402
import detector_repeticion as rep  # noqa: E402
from pbr_pipeline import _wrap_gaussian, delight, load_heic  # noqa: E402

HEIC = ROOT / "assets_fuente" / "fotos_parque_nacional" / "heic"
TMP = Path("C:/Users/Lucas/AppData/Local/Temp/opencode/entorno_bordes_tmp")
OUT = Path("C:/Users/Lucas/AppData/Local/Temp/opencode/entorno_bordes_ronda2.json")

# recortes más angostos y DENTRO de una banda uniforme (sin transiciones)
CANDIDATOS = [
    ("IMG_7018", (0.15, 0.33, 0.85, 0.55), 0.40),
    ("IMG_7014", (0.15, 0.32, 0.85, 0.52), 0.40),
    ("IMG_7017", (0.15, 0.30, 0.85, 0.52), 0.40),
    ("IMG_7011", (0.15, 0.36, 0.85, 0.60), 0.45),
    ("IMG_6982", (0.10, 0.45, 0.90, 0.80), 0.40),
    ("IMG_7039", (0.15, 0.58, 0.85, 0.75), 0.45),
    ("IMG_7042", (0.15, 0.58, 0.85, 0.75), 0.45),
    ("IMG_7018", (0.20, 0.28, 0.80, 0.58), 0.40),  # angosto (ronda 1 repite)
]

_cache = {}


def foto(nombre):
    if nombre not in _cache:
        _cache[nombre] = load_heic(HEIC / f"{nombre}.HEIC")[0]
    return _cache[nombre]


def main() -> int:
    TMP.mkdir(parents=True, exist_ok=True)
    filas = []
    for i, (nombre, caja, dl) in enumerate(CANDIDATOS):
        im = foto(nombre)
        w, h = im.size
        px = (int(caja[0] * w), int(caja[1] * h), int(caja[2] * w), int(caja[3] * h))
        crop = im.crop(px).convert("RGB")

        # G0 crudo
        p256 = TMP / "r2_256.png"
        crop.resize((256, 256), Image.Resampling.LANCZOS).save(p256)
        g0 = rep.analizar_imagen(p256, side=256, periodo_tile=None, seed=2100 + i)

        # G2 predictor: perfil de bandas tras delight + corrección de exposición
        arr = np.asarray(crop.resize((512, 512), Image.Resampling.BOX),
                         dtype=np.float32) / 255.0
        lit = delight(arr, dl)
        lum = 0.299 * lit[..., 0] + 0.587 * lit[..., 1] + 0.114 * lit[..., 2]
        base = _wrap_gaussian(lum, 27.5)  # sigma 110 a escala 512
        corr = np.clip(float(np.median(base)) / np.maximum(base, 1e-4), 0.72, 1.35)
        lit = np.clip(lit * corr[:, :, None], 0, 1)
        sy, sx = c.perfil_bandas(c.luminancia(lit))
        _, py = c._picos(sy, "y")
        _, pxx = c._picos(sx, "x")
        n_picos = len(py) + len(pxx)
        max_salto = max([p["salto"] for p in py + pxx], default=0.0)

        fila = {"i": i, "foto": nombre, "caja": list(caja), "delight": dl,
                "g0_crudo_mae": g0["parches_desplazados"]["mae"],
                "g0_crudo_pico": g0["autocorrelacion_2d"]["pico"],
                "g0_crudo_pasa": g0["pasa"],
                "picos_bandas_raw": n_picos, "max_salto_raw": round(max_salto, 1),
                "picos": [f"{p['eje']}{p['pos']}:{p['salto']}" for p in py + pxx][:8]}
        filas.append(fila)
        print(f"{i} {nombre} {caja} mae={fila['g0_crudo_mae']} pico={fila['g0_crudo_pico']} "
              f"g0={fila['g0_crudo_pasa']} picos_raw={n_picos} max_salto={fila['max_salto_raw']} "
              f"{fila['picos']}")
    OUT.write_text(json.dumps(filas, indent=1), encoding="utf-8")
    print("OK", OUT)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
