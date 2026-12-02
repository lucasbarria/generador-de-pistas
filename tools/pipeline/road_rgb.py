"""Medición de color del ripio en capturas de AC (calibración v6).

No modifica las imágenes. Por defecto mide una franja central inferior del
cuadro, donde el piso ocupa la mayor parte de los píxeles con cualquier cámara
 base validada por el pipeline. El resultado se escribe en un JSON aparte.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image

TARGET = (138, 138, 132)
TOL = 8


def measure(path: Path, crop: tuple[float, float, float, float]) -> dict:
    img = Image.open(path).convert('RGB')
    w, h = img.size
    x0, y0, x1, y1 = crop
    box = (int(round(x0 * w)), int(round(y0 * h)),
           int(round(x1 * w)), int(round(y1 * h)))
    arr = np.asarray(img.crop(box), dtype=np.uint8).reshape(-1, 3)
    med = [int(v) for v in np.median(arr, axis=0)]
    mean = [round(float(v), 2) for v in arr.mean(axis=0)]
    passed = all(abs(m - t) <= TOL for m, t in zip(med, TARGET))
    return {
        'name': path.name, 'size': [w, h], 'crop_norm': list(crop),
        'crop_px': list(box), 'pixels': int(arr.shape[0]),
        'median_rgb': med, 'mean_rgb': mean, 'target_rgb': list(TARGET),
        'tol': TOL, 'ok': passed,
        'deltas': [m - t for m, t in zip(med, TARGET)],
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description='Mide mediana RGB del ripio en capturas AC')
    ap.add_argument('--images', nargs='+', type=Path, required=True)
    ap.add_argument('--out', type=Path, required=True)
    ap.add_argument('--crop', nargs=4, type=float, default=(0.25, 0.62, 0.75, 0.95),
                    metavar=('X0', 'Y0', 'X1', 'Y1'),
                    help='recorte normalizado 0..1 (por defecto franja central inferior)')
    args = ap.parse_args(argv)
    if not (0 <= args.crop[0] < args.crop[2] <= 1 and 0 <= args.crop[1] < args.crop[3] <= 1):
        ap.error('--crop debe cumplir 0 <= X0 < X1 <= 1 y 0 <= Y0 < Y1 <= 1')
    if args.out.exists():
        ap.error(f'La salida ya existe, no se sobrescribe: {args.out}')
    rows = [measure(p, tuple(args.crop)) for p in args.images]
    result = {'target_rgb': list(TARGET), 'tol': TOL, 'images': rows,
              'ok': all(r['ok'] for r in rows)}
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n',
                        encoding='utf-8')
    print(json.dumps({'ok': result['ok'], 'medians': [r['median_rgb'] for r in rows],
                      'out': str(args.out)}, ensure_ascii=False))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
