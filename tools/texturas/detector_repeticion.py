"""Detector automático de repetición / estampado en texturas (QC de piloto v3).

Dos señales independientes, calculadas sobre una versión reducida de la imagen:

1. Pico de autocorrelación 2D **fuera del origen**. Se elimina la tendencia de
   baja frecuencia (para que no domine el color general) y se mide el mayor
   residuo normalizado. Un parche repetido en grilla produce un pico alto en el
   periodo de la grilla; una foto tileada por desplazamiento no lo produce.
2. Similitud de parches desplazados. Se comparan parches contra la imagen
   desplazada en varios desplazamientos, con MAE sobre RGB en [0, 1]. Un
   estampado hace que algún desplazamiento tenga MAE anómalamente bajo.

El detector FALLA si cualquiera de las dos señales supera su umbral. Para
mosaicos 3x3 se excluyen los desplazamientos múltiplos del periodo del tile,
que son repetición *esperada* de la teselación y no un defecto interno.

Uso:
  python tools/texturas/detector_repeticion.py --comparar \
      --manifiesto-v2 docs/texturas/MANIFIESTO_PILOTO_V2.json \
      --manifiesto-v3 docs/texturas/MANIFIESTO_PILOTO_V3.json \
      --out docs/texturas/RESULTADO_DETECTOR_REPETICION.json

  python tools/texturas/detector_repeticion.py --imagen RUTA.png --periodo-tile 256

Solo lectura de imágenes; escribe exclusivamente el JSON de salida indicado.
"""

from __future__ import annotations

import argparse
import json
import math
from datetime import datetime
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
VERSION = "1.0"

# Umbrales calibrados con el piloto v2 (rechazado) y el método de desplazamiento
# del piloto 1 (aceptado visualmente). Ver INFORME_PILOTO_V3.md, apartado 4.
UMBRALES = {
    "autocorr_pico_max": 0.23,
    "grilla_media_min": 0.33,
    "parche_mae_min": 0.115,
    "radio_exclusion_px": 6,
    "descartar_multiplos_tile": True,
}

SHIFTS = (8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 56, 64, 80, 96, 112)
NPAR = 160
PATCH = 24


def _blur_wrap(a: np.ndarray, sigma: float) -> np.ndarray:
    """Gaussian blur envolvente (-evita introducir un salto artificial en el borde)."""
    pad = int(round(sigma * 3)) + 1
    p = np.pad(a, pad, mode="wrap")
    # Separable con kernels 1D: numpy puro, sin depender de OpenCV aquí.
    x = np.arange(-3 * sigma, 3 * sigma + 1)
    k = np.exp(-(x * x) / (2 * sigma * sigma))
    k /= k.sum()
    tmp = np.apply_along_axis(lambda v: np.convolve(v, k, mode="same"), 0, p)
    out = np.apply_along_axis(lambda v: np.convolve(v, k, mode="same"), 1, tmp)
    return out[pad:-pad, pad:-pad]


def _load(path: Path, side: int) -> np.ndarray:
    im = Image.open(path).convert("RGB")
    if im.size[0] != side or im.size[1] != side:
        im = im.resize((side, side), Image.Resampling.LANCZOS)
    return np.asarray(im, dtype=np.float32) / 255.0


def _luma(a: np.ndarray) -> np.ndarray:
    return 0.299 * a[:, :, 0] + 0.587 * a[:, :, 1] + 0.114 * a[:, :, 2]


def _autocorr_pico(rgb: np.ndarray, radio: int, periodo: int | None) -> dict:
    n = rgb.shape[0]
    g = _luma(rgb)
    # High-pass suave: quita gradientes de iluminación, deja grano y parches.
    g = g - _blur_wrap(g, max(2.0, n / 32.0))
    g = g - float(g.mean())
    f = np.fft.rfft2(g)
    power = (f * f.conj()).real
    ac = np.fft.irfft2(power, s=g.shape)
    ac = np.fft.fftshift(ac)
    ac /= max(float(ac[n // 2, n // 2]), 1e-12)

    yy, xx = np.mgrid[0:n, 0:n]
    dy, dx = yy - n // 2, xx - n // 2
    dist = np.hypot(dx, dy)
    allowed = dist > radio
    excluded_multiples = []
    if periodo and UMBRALES["descartar_multiplos_tile"]:
        # En un mosaico 3x3 la retícula de tiles se repite en ambos ejes: eso es
        # teselación legítima, no estampado. Se excluye toda la retícula.
        rx = np.abs(dx) % periodo
        ry = np.abs(dy) % periodo
        tol = 3  # el remuestreo a 768 px desfasa el periodo 256 en ±1 px
        cerca_x = np.minimum(rx, periodo - rx) <= tol
        cerca_y = np.minimum(ry, periodo - ry) <= tol
        en_retícula = cerca_x & cerca_y
        allowed &= ~en_retícula
        excluded_multiples.append("retícula de tiles (múltiplos en ambos ejes, ±3 px)")

    m = np.where(allowed, ac, -np.inf)
    idx = int(np.argmax(m))
    py, px = np.unravel_index(idx, m.shape)

    # Un pico aislado puede venir de una veta de la foto. El estampado es un
    # pico que se REPITE en múltiplos de un periodo y en diagonales: se mide la
    # media de autocorrelación en esa grilla de desplazamientos.
    grilla_media, grilla_periodo = 0.0, None
    def _es_multiplo_tile(v: int) -> bool:
        if not periodo:
            return False
        r = v % periodo
        return min(r, periodo - r) <= 3

    for p in range(8, max(9, n // 3)):
        if _es_multiplo_tile(p):
            continue
        vals = []
        for dx, dy in ((p, 0), (-p, 0), (0, p), (0, -p),
                       (p, p), (-p, p), (p, -p), (-p, -p)):
            vals.append(float(ac[(n // 2 + dy) % n, (n // 2 + dx) % n]))
        if 2 * p < n // 2 and not _es_multiplo_tile(2 * p):
            for dx, dy in ((2 * p, 0), (0, 2 * p), (2 * p, 2 * p), (-2 * p, 2 * p)):
                vals.append(float(ac[(n // 2 + dy) % n, (n // 2 + dx) % n]))
        v = float(np.mean(vals))
        if v > grilla_media:
            grilla_media, grilla_periodo = v, p

    pico = float(m[py, px])
    pasa = not (pico > UMBRALES["autocorr_pico_max"]
                and grilla_media >= UMBRALES["grilla_media_min"])
    return {
        "pico": round(pico, 4),
        "desplazamiento_px": [int(px - n // 2), int(py - n // 2)],
        "radio_px": round(float(dist[py, px]), 2),
        "umbral_pico": UMBRALES["autocorr_pico_max"],
        "grilla_media": round(grilla_media, 4),
        "grilla_periodo_px": grilla_periodo,
        "umbral_grilla": UMBRALES["grilla_media_min"],
        "multiplos_tile_excluidos": excluded_multiples,
        "pasa": bool(pasa),
    }


def _parche_mae(rgb: np.ndarray, periodo: int | None, seed: int) -> dict:
    n = rgb.shape[0]
    g = _luma(rgb)
    rng = np.random.default_rng(seed)
    best = {"mae": 2.0, "desplazamiento_px": None, "eje": None}
    excluded = []
    for d in SHIFTS:
        if d >= n // 2 - PATCH:
            continue
        if periodo and UMBRALES["descartar_multiplos_tile"] and abs(d - periodo) <= 3:
            excluded.append(d)
            continue
        errs = []
        for _ in range(NPAR):
            y = int(rng.integers(0, n - PATCH))
            x = int(rng.integers(0, n - PATCH))
            a = g[y:y + PATCH, x:x + PATCH]
            for eje in (1, 0):
                if eje == 1:
                    b = np.roll(g[y:y + PATCH], -d, axis=1)[:, x:x + PATCH]
                else:
                    b = np.roll(g[:, x:x + PATCH], -d, axis=0)[y:y + PATCH, :]
                errs.append(float(np.abs(a - b).mean()))
        v = float(np.mean(errs))
        if v < best["mae"]:
            eje = "x" if len(errs) % 2 == 0 else "x"  # se registra el mínimo real abajo
            best = {"mae": round(v, 4), "desplazamiento_px": d, "eje": eje}
    # Recalcular sólo para etiquetar el eje ganador (misma semilla, determinista).
    if best["desplazamiento_px"] is not None:
        d = best["desplazamiento_px"]
        rng = np.random.default_rng(seed)
        per_axis = {1: [], 0: []}
        for _ in range(NPAR):
            y = int(rng.integers(0, n - PATCH))
            x = int(rng.integers(0, n - PATCH))
            a = g[y:y + PATCH, x:x + PATCH]
            for eje in (1, 0):
                if eje == 1:
                    b = np.roll(g[y:y + PATCH], -d, axis=1)[:, x:x + PATCH]
                else:
                    b = np.roll(g[:, x:x + PATCH], -d, axis=0)[y:y + PATCH, :]
                per_axis[eje].append(float(np.abs(a - b).mean()))
        best["eje"] = "x" if np.mean(per_axis[1]) <= np.mean(per_axis[0]) else "y"
    best["umbral"] = UMBRALES["parche_mae_min"]
    best["multiplos_tile_excluidos"] = excluded
    best["pasa"] = bool(best["mae"] >= UMBRALES["parche_mae_min"])
    return best


def analizar_imagen(path: Path, side: int | None = None, periodo_tile: int | None = None,
                    seed: int = 1234) -> dict:
    """Analiza una imagen. `periodo_tile` se da en píxeles de la imagen reducida."""
    path = Path(path)
    if not path.is_file():
        raise FileNotFoundError(path)
    with Image.open(path) as im:
        original_side = min(im.size)
    side = side or max(128, original_side // 8)
    rgb = _load(path, side)
    auto = _autocorr_pico(rgb, UMBRALES["radio_exclusion_px"], periodo_tile)
    par = _parche_mae(rgb, periodo_tile, seed)
    razones = []
    if not auto["pasa"]:
        razones.append(
            f"pico de autocorrelación {auto['pico']} > {auto['umbral_pico']} "
            f"con media de grilla {auto['grilla_media']} >= {auto['umbral_grilla']}"
        )
    if not par["pasa"]:
        razones.append(f"MAE de parche desplazado {par['mae']} < {par['umbral']}")
    return {
        "imagen": str(path),
        "lado_original_px": original_side,
        "lado_analizado_px": side,
        "periodo_tile_excluido_px": periodo_tile,
        "autocorrelacion_2d": auto,
        "parches_desplazados": par,
        "pasa": not razones,
        "razones": razones,
    }


def analizar_lote(manifiesto: Path, etiqueta: str) -> dict:
    manifiesto = Path(manifiesto)
    m = json.loads(manifiesto.read_text(encoding="utf-8"))
    materiales = []
    mosaicos = []
    for i, mat in enumerate(m.get("materiales", [])):
        p = Path(mat["archivos"]["albedo"]["2k"]["png"])
        # Albedo 2K => lado reducido 256; el grano del piloto v2 cae en 32 px.
        materiales.append(analizar_imagen(p, side=256, periodo_tile=None, seed=1234 + i))
        # Mosaico 3x3 en memoria, sin escribir archivos: periodo del tile = 256 px reducidos.
        arr = _load(p, 256)
        mosaico = np.tile(arr, (3, 3, 1))
        side = 768
        big = np.asarray(
            Image.fromarray((np.clip(mosaico, 0, 1) * 255 + 0.5).astype(np.uint8))
            .resize((side, side), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0
        auto = _autocorr_pico(big, UMBRALES["radio_exclusion_px"], periodo=256)
        par = _parche_mae(big, periodo=256, seed=7000 + i)
        razones = []
        if not auto["pasa"]:
            razones.append(
                f"pico de autocorrelación {auto['pico']} > {auto['umbral_pico']} "
                f"con media de grilla {auto['grilla_media']} >= {auto['umbral_grilla']}"
            )
        if not par["pasa"]:
            razones.append(f"MAE de parche desplazado {par['mae']} < {par['umbral']}")
        mosaicos.append({
            "material": mat["id"],
            "origen": str(p),
            "lado_analizado_px": side,
            "periodo_tile_excluido_px": 256,
            "autocorrelacion_2d": auto,
            "parches_desplazados": par,
            "pasa": not razones,
            "razones": razones,
        })
    todo = materiales + mosaicos
    return {
        "manifiesto": str(manifiesto),
        "resultado": "PASS" if all(x["pasa"] for x in todo) else "FAIL",
        "materiales": materiales,
        "mosaicos_3x3": mosaicos,
    }


def comparar(v2: Path, v3: Path, out: Path) -> dict:
    a = analizar_lote(v2, "piloto_v2")
    b = analizar_lote(v3, "piloto_v3")
    doc = {
        "generado": datetime.now().isoformat(timespec="seconds"),
        "version_detector": VERSION,
        "metodo": (
            "autocorrelación 2D con high-pass y exclusión del origen, más similitud de "
            "parches desplazados. En mosaicos 3x3 se excluyen los múltiplos del periodo "
            "del tile (repetición esperada de la teselación)."
        ),
        "umbrales": UMBRALES,
        "piloto_v2": a,
        "piloto_v3": b,
        "resumen": {
            "piloto_v2": a["resultado"],
            "piloto_v3": b["resultado"],
            "detector_discrimina": a["resultado"] == "FAIL" and b["resultado"] == "PASS",
        },
    }
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    if out.exists():
        raise FileExistsError(f"No se sobrescribe salida existente: {out}")
    out.write_text(json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf-8")
    return doc


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--comparar", action="store_true", help="Evalúa v2 y v3 y escribe un JSON")
    ap.add_argument("--manifiesto-v2", type=Path)
    ap.add_argument("--manifiesto-v3", type=Path)
    ap.add_argument("--out", type=Path)
    ap.add_argument("--imagen", type=Path, help="Evalúa una sola imagen (modo inspección)")
    ap.add_argument("--lado", type=int, default=None)
    ap.add_argument("--periodo-tile", type=int, default=None)
    args = ap.parse_args()

    if args.comparar:
        if not (args.manifiesto_v2 and args.manifiesto_v3 and args.out):
            ap.error("--comparar requiere --manifiesto-v2, --manifiesto-v3 y --out")
        doc = comparar(args.manifiesto_v2, args.manifiesto_v3, args.out)
        print(json.dumps({
            "salida": str(args.out),
            "resumen": doc["resumen"],
            "v2": [{"m": x.get("material", x.get("imagen")), "auto": x["autocorrelacion_2d"]["pico"],
                    "mae": x["parches_desplazados"]["mae"], "pasa": x["pasa"]}
                   for x in doc["piloto_v2"]["materiales"] + doc["piloto_v2"]["mosaicos_3x3"]],
            "v3": [{"m": x.get("material", x.get("imagen")), "auto": x["autocorrelacion_2d"]["pico"],
                    "mae": x["parches_desplazados"]["mae"], "pasa": x["pasa"]}
                   for x in doc["piloto_v3"]["materiales"] + doc["piloto_v3"]["mosaicos_3x3"]],
        }, ensure_ascii=False, indent=2))
        return 0 if doc["resumen"]["detector_discrimina"] else 2

    if args.imagen:
        print(json.dumps(analizar_imagen(args.imagen, args.lado, args.periodo_tile),
                         ensure_ascii=False, indent=2))
        return 0

    ap.error("indicar --comparar o --imagen")
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
