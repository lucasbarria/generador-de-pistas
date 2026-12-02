"""Prueba rápida de quilting: costura y tiempo con 512 px."""

from __future__ import annotations

import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pbr_pipeline import seam_metrics, to_arr  # noqa: E402
from quilt import quilt_tile, variants  # noqa: E402

SRC = Path(
    "C:/Users/Lucas/generador-de-pistas/presets/pisos/ripio_rio_grande/"
    "fotos_referencia/IMG_6880.jpg"
)


def main() -> None:
    im = Image.open(SRC).convert("RGB")
    side = min(im.size)
    im = im.crop(((im.width - side) // 2, (im.height - side) // 2,
                  (im.width - side) // 2 + side, (im.height - side) // 2 + side))
    src = (to_arr(im) * 255).astype(np.uint8)
    for fix in (True, False):
        t0 = time.time()
        tile = quilt_tile(src, 512, candidates=48, passes=2, seed=3,
                          wrap_fix=fix)
        dt = time.time() - t0
        m = seam_metrics(tile.astype(np.float32) / 255)
        print(f"wrap_fix={fix}: {dt:.1f}s  seam X={m['seam_x_mae']}/"
              f"{m['seam_x_over_interior']:.2f}  Y={m['seam_y_mae']}/"
              f"{m['seam_y_over_interior']:.2f}  "
              f"vecino={m['interior_neighbour_mae']}  "
              f"variantes={len(variants(tile))}")


if __name__ == "__main__":
    main()
