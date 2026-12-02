"""Vista ASCII de luminancia/saturación de fotos (no es revisión visual, ayuda a ubicar zonas)."""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pbr_pipeline import crop_square, load_heic, to_arr

ORIGINALES = Path("C:/Users/Lucas/Downloads/RIO_GRANDE_ANALISIS/ORIGINALES")
RAMP = " .:-=+*#%@"


def main() -> None:
    name = sys.argv[1] if len(sys.argv) > 1 else "IMG_6902.HEIC"
    n = int(sys.argv[2]) if len(sys.argv) > 2 else 76
    im, _ = load_heic(ORIGINALES / name)
    a = to_arr(crop_square(im, 1.0))
    small = cv2.resize(a, (n, n), interpolation=cv2.INTER_AREA)
    lum = 0.299 * small[:, :, 0] + 0.587 * small[:, :, 1] + 0.114 * small[:, :, 2]
    hsv = cv2.cvtColor((small * 255).astype(np.uint8), cv2.COLOR_RGB2HSV)
    sat = hsv[:, :, 1].astype(np.float32) / 255
    print(f"{name} recorte {a.shape[1]}px -> {n}x{n}; rampa {RAMP!r} (espacio=oscuro)")
    for y in range(n):
        line = "".join(RAMP[min(len(RAMP) - 1, int(lum[y, x] * len(RAMP)))]
                       for x in range(n))
        print(f"{y:02d}|{line}|")
    print("Saturación (espacio=baja sat):")
    for y in range(n):
        line = "".join(RAMP[min(len(RAMP) - 1, int(sat[y, x] * len(RAMP)))]
                       for x in range(n))
        print(f"{y:02d}|{line}|")


if __name__ == "__main__":
    main()
