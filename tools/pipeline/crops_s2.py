"""Recortes/contacto S2 para revisión visual humana (v3 vs v4a rechazada).

Usa la MISMA regla vigente de ``image_audit`` (luminancia < 0.06, componente
4-conectado > 500 px, ROI x>=0.73, 0.60<=y<=0.92). No recalibra nada: solo
localiza y recorta los clusters ya detectados para que se vean a ojo.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from .image_audit import DEFAULTS, metrics


def _largest_component_bbox(mask: np.ndarray):
    """Área y bbox (x0, y0, x1, y1) del mayor componente 4-conectado."""
    h, w = mask.shape
    seen = np.zeros_like(mask, dtype=bool)
    best = (0, None)
    ys, xs = np.nonzero(mask)
    for sy, sx in zip(ys, xs):
        if seen[sy, sx]:
            continue
        stack = [(int(sy), int(sx))]
        seen[sy, sx] = True
        area = 0
        x0 = x1 = int(sx)
        y0 = y1 = int(sy)
        while stack:
            y, x = stack.pop()
            area += 1
            x0 = min(x0, x); x1 = max(x1, x)
            y0 = min(y0, y); y1 = max(y1, y)
            for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True
                    stack.append((ny, nx))
        if area > best[0]:
            best = (area, (x0, y0, x1, y1))
    return best


def roi_and_cluster(path: Path, cfg: dict):
    with Image.open(path) as im:
        im = im.convert('RGB')
        w, h = im.size
        gray = np.asarray(im.convert('L'), dtype=np.float32)
        rx0, ry0, ry1 = int(w * cfg['black_cluster_x0']), int(h * cfg['black_cluster_y0']), int(h * cfg['black_cluster_y1'])
        band = gray[ry0:ry1, rx0:] / 255.0 < cfg['black_cluster_lum_max']
        area, bbox = _largest_component_bbox(band)
        crop = im.crop((rx0, ry0, w, ry1))
        if bbox:
            bx0, by0, bx1, by1 = bbox
            draw = ImageDraw.Draw(crop)
            draw.rectangle((bx0, by0, bx1, by1), outline=(255, 0, 0), width=3)
        return crop, area, (rx0, ry0, w, ry1)


def label(text: str, width: int) -> Image.Image:
    img = Image.new('RGB', (width, 28), (24, 24, 24))
    d = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype('arial.ttf', 16)
    except OSError:
        font = ImageFont.load_default()
    d.text((6, 5), text, fill=(255, 255, 255), font=font)
    return img


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument('--v3', type=Path, required=True)
    ap.add_argument('--v4a', type=Path, required=True)
    ap.add_argument('--out', type=Path, required=True)
    ap.add_argument('--label-a', default='v3', help='etiqueta de la columna izquierda')
    ap.add_argument('--label-b', default='v4a', help='etiqueta de la columna derecha')
    args = ap.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    cfg = DEFAULTS
    names = sorted(p.name for p in args.v3.glob('*.png') if 'rechazado' not in p.name)
    rows = []
    metricas = {}
    for name in names:
        p3, p4 = args.v3 / name, args.v4a / name
        if not p4.is_file():
            continue
        c3, a3, _ = roi_and_cluster(p3, cfg)
        c4, a4, _ = roi_and_cluster(p4, cfg)
        metricas[name] = {'v3_px': a3, 'v4a_px': a4,
                          'v3_fail': a3 > cfg['black_cluster_min_area_px'],
                          'v4a_fail': a4 > cfg['black_cluster_min_area_px']}
        if not (a3 > cfg['black_cluster_min_area_px'] or a4 > cfg['black_cluster_min_area_px']):
            continue
        # igualar alto de ambos crops
        h = max(c3.height, c4.height)
        def pad(c):
            if c.height == h:
                return c
            out = Image.new('RGB', (c.width, h), (0, 0, 0))
            out.paste(c, (0, 0))
            return out
        c3, c4 = pad(c3), pad(c4)
        width = max(c3.width, c4.width)
        def padw(c):
            if c.width == width:
                return c
            out = Image.new('RGB', (width, h), (0, 0, 0))
            out.paste(c, (0, 0))
            return out
        c3, c4 = padw(c3), padw(c4)
        l3 = label(f'{args.label_a} {name}  S2={a3}px', width)
        l4 = label(f'{args.label_b} {name}  S2={a4}px', width)
        pair = Image.new('RGB', (width * 2 + 12, h + 28), (12, 12, 12))
        pair.paste(l3, (0, 0)); pair.paste(c3, (0, 28))
        pair.paste(l4, (width + 12, 0)); pair.paste(c4, (width + 12, 28))
        pair.save(args.out / f'par_{name}')
        rows.append(pair)
    if rows:
        W = max(r.width for r in rows)
        H = sum(r.height + 8 for r in rows)
        sheet = Image.new('RGB', (W, H), (8, 8, 8))
        y = 0
        for r in rows:
            sheet.paste(r, (0, y)); y += r.height + 8
        sheet.save(args.out / 'contacto_s2.png')
    (args.out / 'metricas_s2.json').write_text(
        json.dumps({'regla': {k: cfg[k] for k in ('black_cluster_lum_max', 'black_cluster_min_area_px',
                                                'black_cluster_x0', 'black_cluster_y0', 'black_cluster_y1')},
                    'por_captura': metricas}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'pares={len(rows)} metricas={args.out / "metricas_s2.json"}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
