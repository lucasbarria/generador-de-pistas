"""Hoja de contacto comparativa v3/v5/v6/RBR (o cualquier set de 4 imágenes)."""
from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

THUMB = (640, 360)
LABEL_H = 30
COLS = 2


def _font():
    try:
        return ImageFont.truetype('arial.ttf', 16)
    except OSError:
        return ImageFont.load_default()


def build(items: list[tuple[str, Path]], out: Path) -> dict:
    if out.exists():
        raise FileExistsError(f'La salida ya existe: {out}')
    thumbnails = []
    for label, path in items:
        img = Image.open(path).convert('RGB')
        img.thumbnail(THUMB, Image.Resampling.LANCZOS)
        canvas = Image.new('RGB', THUMB, (18, 18, 18))
        canvas.paste(img, ((THUMB[0] - img.width) // 2, (THUMB[1] - img.height) // 2))
        d = ImageDraw.Draw(canvas)
        d.rectangle((0, 0, THUMB[0], LABEL_H), fill=(12, 12, 12))
        d.text((8, 6), label, fill=(255, 255, 255), font=_font())
        thumbnails.append(canvas)
    rows = (len(thumbnails) + COLS - 1) // COLS
    sheet = Image.new('RGB', (COLS * THUMB[0], rows * (THUMB[1] + 8)), (8, 8, 8))
    for i, thumb in enumerate(thumbnails):
        x = (i % COLS) * THUMB[0]
        y = (i // COLS) * (THUMB[1] + 8)
        sheet.paste(thumb, (x, y))
    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out)
    return {'out': str(out), 'images': [str(p) for _, p in items], 'size': list(sheet.size)}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument('--item', nargs=2, action='append', required=True,
                    metavar=('ETIQUETA', 'IMAGEN'), help='par etiqueta/ruta (repetible)')
    ap.add_argument('--out', type=Path, required=True)
    args = ap.parse_args()
    items = [(label, Path(path)) for label, path in args.item]
    missing = [str(p) for _, p in items if not p.is_file()]
    if missing:
        ap.error('No existen: ' + ', '.join(missing))
    print(build(items, args.out))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
