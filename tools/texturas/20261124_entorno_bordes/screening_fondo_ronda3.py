"""Ronda 3 screening: fotos de bordes/cunetas aún no probadas para el FONDO.

El índice del parque (assets_fuente/fotos_parque_nacional/INDICE_FOTOS_PARQUE_NACIONAL.md)
lista como 'Bordes, cunetas y talud': 6968, 6975-6977, 6982, 6983, 7005-7009,
7013-7018, 7032-7035, 7022. La ronda 1/2 usó 7011/7014/7017/7018/7039/7042/6982.
Quedan sin probar para el fondo: 7005, 7008, 7009, 7013, 7015, 7016, 7022,
7033, 7034, 7035 (7006/7007 tienen celular de escala).

Predictores por recorte (sin tilear):
  - G0 crudo (detector_repeticion side=256)
  - perfil de bandas TRAS flat-field amplio (clip 0.55-1.8, como lo hará la
    ronda 3) + delight: cuenta los picos que G2 marcaría después de la
    normalización.
Imprime ranking; escribe JSON temporal fuera del repo.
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
OUT = Path("C:/Users/Lucas/AppData/Local/Temp/opencode/entorno_bordes_ronda3.json")

CANDS = []
for f in ["IMG_7005", "IMG_7008", "IMG_7009", "IMG_7013", "IMG_7015",
          "IMG_7016", "IMG_7022", "IMG_7033", "IMG_7034", "IMG_7035"]:
    CANDS.append((f, (0.10, 0.45, 0.90, 0.80), 0.40))
    CANDS.append((f, (0.10, 0.55, 0.90, 0.92), 0.40))
# repetir los mejores de antes con el predictor nuevo (flat-field amplio)
CANDS += [
    ("IMG_7018", (0.15, 0.33, 0.85, 0.55), 0.40),
    ("IMG_7014", (0.15, 0.32, 0.85, 0.52), 0.40),
    ("IMG_7017", (0.15, 0.30, 0.85, 0.52), 0.40),
    ("IMG_7011", (0.15, 0.36, 0.85, 0.60), 0.45),
]


def flatfield(lit: np.ndarray, sigma_frac: float = 0.09,
              lo: float = 0.55, hi: float = 1.8) -> np.ndarray:
    """Normalización de baja frecuencia con rango amplio (para sombras duras)."""
    n = lit.shape[1]
    lum = 0.299 * lit[..., 0] + 0.587 * lit[..., 1] + 0.114 * lit[..., 2]
    base = _wrap_gaussian(lum, max(12.0, n * sigma_frac))
    corr = np.clip(float(np.median(base)) / np.maximum(base, 1e-4), lo, hi)
    out = np.clip(lit * corr[:, :, None], 0, 1)
    # re-anclar la mediana de luminancia
    l2 = 0.299 * out[..., 0] + 0.587 * out[..., 1] + 0.114 * out[..., 2]
    out *= (float(np.median(lum)) + 1e-4) / (float(np.median(l2)) + 1e-4)
    return np.clip(out, 0, 1)


def main() -> int:
    TMP.mkdir(parents=True, exist_ok=True)
    filas = []
    for i, (nombre, caja, dl) in enumerate(CANDS):
        try:
            im = load_heic(HEIC / f"{nombre}.HEIC")[0]
        except FileNotFoundError:
            print(i, nombre, "SIN HEIC")
            continue
        w, h = im.size
        px = (int(caja[0] * w), int(caja[1] * h), int(caja[2] * w), int(caja[3] * h))
        crop = im.crop(px).convert("RGB")
        p256 = TMP / "r3_256.png"
        if p256.exists():
            p256.unlink()
        crop.resize((256, 256), Image.Resampling.LANCZOS).save(p256)
        g0 = rep.analizar_imagen(p256, side=256, periodo_tile=None, seed=3100 + i)

        arr = np.asarray(crop.resize((512, 512), Image.Resampling.BOX), dtype=np.float32) / 255.0
        lit = delight(arr, dl)
        lit = flatfield(lit)
        sy, sx = c.perfil_bandas(c.luminancia(lit))
        _, py = c._picos(sy, "y")
        _, pxx = c._picos(sx, "x")
        picos = [f"{p['eje']}{p['pos']}:{p['salto']}" for p in py + pxx][:6]
        mx = float(np.maximum(sy, sx).max())
        fila = {"i": i, "foto": nombre, "caja": list(caja), "delight": dl,
                "g0_mae": g0["parches_desplazados"]["mae"],
                "g0_pico": g0["autocorrelacion_2d"]["pico"],
                "g0_pasa": g0["pasa"],
                "picos_flat": len(py) + len(pxx), "max_salto_flat": round(mx, 1),
                "picos": picos}
        filas.append(fila)
        print(f"{i:2d} {nombre} {caja} mae={fila['g0_mae']} pico={fila['g0_pico']} "
              f"g0={fila['g0_pasa']} picos_flat={fila['picos_flat']} "
              f"max={fila['max_salto_flat']} {picos}")
    OUT.write_text(json.dumps(filas, indent=1), encoding="utf-8")
    print("OK", OUT)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
