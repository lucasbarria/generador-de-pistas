"""Detección automática de artefactos e HUD en capturas (métricas + OCR).

No corrige ni rellena nada: solo mide y decide. Las reglas son conservadoras
y configurables desde un JSON pequeño dentro de ``tools/pipeline``.
"""
from __future__ import annotations

import hashlib
from pathlib import Path
from typing import Any, Iterable

import numpy as np
from PIL import Image

from .ocr import border_words, hud_words

DEFAULTS: dict[str, Any] = {
    'max_border_words': 0,
    'max_uniform_dark_ratio': 0.04,
    'max_uniform_bright_ratio': 0.04,
    'uniform_std_threshold': 6.0,
    'dark_threshold': 12,
    'bright_threshold': 246,
    'tile_px': 64,
    'seam_row_ratio': 0.55,
    'seam_gradient_threshold': 28.0,
    'min_sharpness': 8.0,
    'min_distinct_hamming': 4,
    # Defecto visible S2: >500 px 4-conectados de color casi negro (RGB <= 15)
    # en la cuneta derecha, FUERA del auto y su sombra. Umbral absoluto, no
    # recalibrado contra ningún candidato: v3 y la v4a rechazada FALLAN.
    # La ROI x>=0.73 excluye el pilar derecho de la cámara F5 (visible en todas
    # las capturas en x~0.70-0.72); y<=0.92 excluye la sombra/carrocería baja.
    'black_cluster_lum_max': 0.06,
    'black_cluster_min_area_px': 500,
    'black_cluster_x0': 0.73,
    'black_cluster_y0': 0.60,
    'black_cluster_y1': 0.92,
    'toast_corner_x0': 0.78,
    'toast_corner_y0': 0.78,
    'toast_dark_ratio_min': 0.25,
    'toast_edge_mean_min': 0.012,
    'toast_dark_lum_max': 0.15,
}


def load_config(path: Path | None = None) -> dict:
    cfg = dict(DEFAULTS)
    if path is not None:
        import json
        cfg.update(json.loads(Path(path).read_text(encoding='utf-8')))
    return cfg


def ahash(image: Image.Image, size: int = 16) -> str:
    g = np.asarray(image.convert('L').resize((size, size), Image.Resampling.LANCZOS), dtype=np.float32)
    bits = (g > g.mean()).flatten()
    return ''.join('1' if b else '0' for b in bits)


def hamming(a: str, b: str) -> int:
    return sum(x != y for x, y in zip(a, b))


def _largest_component(mask: np.ndarray) -> int:
    """Área del mayor componente 4-conectado; evita depender de SciPy."""
    h, w = mask.shape
    seen = np.zeros_like(mask, dtype=bool)
    best = 0
    ys, xs = np.nonzero(mask)
    for sy, sx in zip(ys, xs):
        if seen[sy, sx]:
            continue
        stack = [(int(sy), int(sx))]
        seen[sy, sx] = True
        area = 0
        while stack:
            y, x = stack.pop()
            area += 1
            for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True
                    stack.append((ny, nx))
        best = max(best, area)
    return best


def metrics(image: Image.Image, cfg: dict) -> dict:
    rgb = np.asarray(image.convert('RGB'), dtype=np.int16)
    gray = np.asarray(image.convert('L'), dtype=np.float32)
    h, w = gray.shape
    tile = int(cfg['tile_px'])
    dark = bright = tiles = 0
    for y in range(0, h, tile):
        for x in range(0, w, tile):
            block = rgb[y:y + tile, x:x + tile]
            if block.size == 0:
                continue
            tiles += 1
            sd = float(block.std())
            mean = float(block.mean())
            if sd <= cfg['uniform_std_threshold'] and mean <= cfg['dark_threshold']:
                dark += 1
            if sd <= cfg['uniform_std_threshold'] and mean >= cfg['bright_threshold']:
                bright += 1
    # Costuras: columnas donde gran parte de las filas tiene gradiente horizontal fuerte.
    grad = np.abs(np.diff(gray, axis=1))
    strong = grad > float(cfg['seam_gradient_threshold'])
    seam_cols = int(np.sum(np.mean(strong, axis=0) >= float(cfg['seam_row_ratio'])))
    # Nitidez (varianza del laplaciano discreto).
    lap = (gray[:-2, 1:-1] + gray[2:, 1:-1] + gray[1:-1, :-2] + gray[1:-1, 2:]
           - 4 * gray[1:-1, 1:-1])
    sharp = float(lap.var())
    # Clusters casi negros en la cuneta/borde derecho (S2), fuera del auto y su sombra.
    band = np.zeros_like(gray, dtype=bool)
    band[int(h * float(cfg['black_cluster_y0'])):int(h * float(cfg['black_cluster_y1'])),
         int(w * float(cfg['black_cluster_x0'])):] = True
    blk = (gray / 255.0 < float(cfg['black_cluster_lum_max'])) & band
    black_area_px = _largest_component(blk)
    # Notificación/toast en la esquina inferior derecha: panel oscuro con bordes nítidos.
    corner = gray[int(h * float(cfg['toast_corner_y0'])):, int(w * float(cfg['toast_corner_x0'])):]
    toast_dark = float(np.mean(corner / 255.0 < float(cfg['toast_dark_lum_max'])))
    toast_edge = float(np.abs(np.diff(corner / 255.0, axis=1)).mean()) if corner.size > 1 else 0.0
    return {'width': w, 'height': h, 'tiles': tiles,
            'uniform_dark_ratio': dark / max(1, tiles),
            'uniform_bright_ratio': bright / max(1, tiles),
            'seam_columns': seam_cols, 'sharpness': sharp, 'ahash': ahash(image),
            'black_cluster_area_px': black_area_px,
            'black_cluster_area_ratio': black_area_px / max(1, h * w),
            'toast_dark_ratio': toast_dark, 'toast_edge_mean': toast_edge}


def audit(image_path: Path | str, words: list[dict], *, cfg: dict | None = None,
          previous_hashes: Iterable[str] = ()) -> dict:
    cfg = cfg or DEFAULTS
    with Image.open(image_path) as im:
        im.load()
        m = metrics(im, cfg)
    hw = hud_words(words)
    bw = border_words(words, int(m['width']), int(m['height']))
    reasons: list[str] = []
    if hw:
        reasons.append('HUD detectado por OCR: ' + ', '.join(sorted(set(hw))))
    if len(bw) > int(cfg['max_border_words']):
        reasons.append(f'texto en bordes: {len(bw)} palabras > {cfg["max_border_words"]}')
    if m['black_cluster_area_px'] > int(cfg['black_cluster_min_area_px']):
        reasons.append(f'cluster casi negro S2: {m["black_cluster_area_px"]} px '
                       f'> {int(cfg["black_cluster_min_area_px"])} px')
    if (m['toast_dark_ratio'] > float(cfg['toast_dark_ratio_min'])
            and m['toast_edge_mean'] > float(cfg['toast_edge_mean_min'])):
        reasons.append(f'toast esquina inferior derecha: dark={m["toast_dark_ratio"]:.3f} edge={m["toast_edge_mean"]:.4f}')
    if m['uniform_dark_ratio'] > float(cfg['max_uniform_dark_ratio']):
        reasons.append(f'bloques negros uniformes: {m["uniform_dark_ratio"]:.3f}')
    if m['uniform_bright_ratio'] > float(cfg['max_uniform_bright_ratio']):
        reasons.append(f'bloques blancos uniformes: {m["uniform_bright_ratio"]:.3f}')
    if m['seam_columns'] > 0:
        reasons.append(f'costuras longitudinales: {m["seam_columns"]} columnas')
    if m['sharpness'] < float(cfg['min_sharpness']):
        reasons.append(f'imagen borrosa o vacía: sharpness={m["sharpness"]:.1f}')
    for prev in previous_hashes:
        if hamming(m['ahash'], prev) < int(cfg['min_distinct_hamming']):
            reasons.append('captura repetida (hash casi idéntico al anterior)')
            break
    return {'ok': not reasons, 'reasons': reasons, 'metrics': m,
            'ocr_hud_words': sorted(set(hw)), 'ocr_border_words': [w.get('text') for w in bw]}
