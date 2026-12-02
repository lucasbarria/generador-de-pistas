# -*- coding: utf-8 -*-
"""Lado a lado: captura de AC contra la foto de Lucas, con B-R medido.

Para docs/evidence/integracion_20261124/ (Tarea J): cada captura al lado de su
foto de referencia, y sobre cada panel la medición numérica que detecta el
violeta: B-R del cielo (banda superior) y de las lomas (banda baja).
Referencias del spec §5: cielo nublado real B-R ≈ +25..+38; campo brumoso
B-R ≈ -26 (cálido). El bug v10: cielo B-R +58..+71 y lomas +4 (mauve).
"""
from __future__ import annotations

import argparse
import json
from datetime import datetime
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(r"C:\Users\Lucas\generador-de-pistas")


def _load(p: Path) -> Image.Image:
    p = Path(p)
    if p.suffix.lower() in (".heic", ".heif"):
        import pillow_heif
        pillow_heif.register_heif_opener()
    im = Image.open(p)
    im.load()
    return im.convert("RGB")


def br_band(arr: np.ndarray, y0: float, y1: float) -> tuple[float, list[float]]:
    """B-R mediano de una banda horizontal (y0..y1 en fracción de alto)."""
    h = arr.shape[0]
    band = arr[int(h * y0):max(int(h * y1), int(h * y0) + 1)]
    if band.size == 0:
        return 0.0, [0, 0, 0]
    med = np.median(band.reshape(-1, 3), axis=0)
    br = float(med[2] - med[0])
    return br, [round(float(v), 1) for v in med]


def panel(cap: Path, foto: Path, out: Path, title: str = "") -> dict:
    W = 860
    cap_im = _load(cap)
    foto_im = _load(foto)
    cap_a = np.asarray(cap_im, dtype=np.float32)
    foto_a = np.asarray(foto_im, dtype=np.float32)

    def resize_w(im, w):
        r = w / im.width
        return im.resize((w, max(1, int(im.height * r))), Image.Resampling.LANCZOS)

    cap_s, foto_s = resize_w(cap_im, W), resize_w(foto_im, W)
    H = max(cap_s.height, foto_s.height) + 74
    sheet = Image.new("RGB", (W * 2 + 30, H), (24, 24, 24))
    d = ImageDraw.Draw(sheet)
    sheet.paste(cap_s, (0, 46))
    sheet.paste(foto_s, (W + 30, 46))

    def stats_text(a: np.ndarray) -> str:
        br_sky, med_sky = br_band(a, 0.02, 0.16)
        br_hill, med_hill = br_band(a, 0.38, 0.55)
        return (f"cielo B-R {br_sky:+.0f} {med_sky}  |  bajo horizonte B-R {br_hill:+.0f} {med_hill}")

    try:
        fnt = ImageDraw.ImageDraw  # placeholder; usar default si no hay ttf
    except Exception:
        pass
    from pbr_pipeline import _font  # type: ignore
    import sys
    sys.path.insert(0, str(ROOT / "tools" / "texturas"))
    f14 = _font(15)
    d.text((8, 8), f"{title or Path(cap).stem} — AC (clima nuevo)", fill=(240, 240, 240), font=f14)
    d.text((W + 38, 8), f"{Path(foto).stem} — foto de Lucas", fill=(240, 240, 240), font=f14)
    d.text((8, 28), stats_text(cap_a), fill=(210, 210, 120), font=f14)
    d.text((W + 38, 28), stats_text(foto_a), fill=(210, 210, 120), font=f14)
    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out, quality=90)
    br_sky_cap, med_sky_cap = br_band(cap_a, 0.02, 0.16)
    br_hill_cap, med_hill_cap = br_band(cap_a, 0.38, 0.55)
    br_sky_f, med_sky_f = br_band(foto_a, 0.02, 0.16)
    br_hill_f, med_hill_f = br_band(foto_a, 0.38, 0.55)
    return {"cap": str(cap), "foto": str(foto), "out": str(out),
            "cap_cielo_br": round(br_sky_cap, 1), "cap_cielo_rgb": med_sky_cap,
            "cap_lomas_br": round(br_hill_cap, 1), "cap_lomas_rgb": med_hill_cap,
            "foto_cielo_br": round(br_sky_f, 1), "foto_cielo_rgb": med_sky_f,
            "foto_lomas_br": round(br_hill_f, 1), "foto_lomas_rgb": med_hill_f}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--cap", required=True)
    ap.add_argument("--foto", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--title", default="")
    args = ap.parse_args()
    r = panel(Path(args.cap), Path(args.foto), Path(args.out), args.title)
    r["generado"] = datetime.now().isoformat(timespec="seconds")
    print(json.dumps(r, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
