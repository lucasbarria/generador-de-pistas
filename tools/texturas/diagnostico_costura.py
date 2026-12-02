"""Diagnóstico rápido de costuras por etapa (sin escribir archivos)."""

from __future__ import annotations

import json
from pathlib import Path

from pbr_pipeline import (
    crop_square,
    delight,
    load_heic,
    make_tileable,
    resize,
    seam_metrics,
    to_arr,
)

SRC = Path("C:/Users/Lucas/Downloads/RIO_GRANDE_ANALISIS/ORIGINALES/IMG_6896.HEIC")


def _ratio(m: dict) -> str:
    return f"X={m['seam_x_over_interior']:.2f} Y={m['seam_y_over_interior']:.2f}"


def main() -> None:
    im, _ = load_heic(SRC)
    arr = to_arr(crop_square(im, 0.90))
    tiled = make_tileable(arr)
    lit = delight(tiled, 0.55)
    small = resize(lit, 2048)
    print(json.dumps({
        "original": _ratio(seam_metrics(arr)),
        "tileado": _ratio(seam_metrics(tiled)),
        "tras_delight": _ratio(seam_metrics(lit)),
        "tras_resize_2k": _ratio(seam_metrics(small)),
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
