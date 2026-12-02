"""Multi-foto Efros-Freeman image quilting for Tarea F v3.

Extends the single-source quilt idea in tools/texturas/quilt.py: candidates are
sampled from several source photos, so the synthesized tile mixes patches from
multiple real captures. Minimum-error boundary cuts are kept (no blur seam).

Outputs are evaluated by existing G0/G1/G2 gates; nothing is declared approved
if any gate fails.
"""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
import json
import math
import shutil
import sys

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(r"C:\Users\Lucas\generador-de-pistas")
sys.path.insert(0, str(ROOT / "tools" / "texturas"))
sys.path.insert(0, str(ROOT / "tools" / "texturas" / "20261123_piloto4"))

import compuertas as c  # noqa: E402
import dds_writer  # noqa: E402
import detector_repeticion as rep  # noqa: E402
from pbr_pipeline import _wrap_gaussian, color_stats, seam_metrics  # noqa: E402

PATCH = 320
OVERLAP = 64
STEP = PATCH - OVERLAP  # 256
COST_STRIDE = 4


def _cut_mask(err: np.ndarray) -> np.ndarray:
    h, w = err.shape
    dp = err.astype(np.float32).copy()
    step = np.zeros((h, w), dtype=np.int8)
    idx = np.arange(w)
    for y in range(1, h):
        left = np.empty(w, np.float32)
        left[0] = dp[y - 1, 0]
        left[1:] = dp[y - 1, :-1]
        right = np.empty(w, np.float32)
        right[-1] = dp[y - 1, -1]
        right[:-1] = dp[y - 1, 1:]
        opts = np.stack((left, dp[y - 1], right))
        which = np.argmin(opts, axis=0)
        step[y] = which.astype(np.int8) - 1
        dp[y] = err[y] + opts[which, idx]
    x = int(np.argmin(dp[-1]))
    mask = np.zeros((h, w), dtype=bool)
    for y in range(h - 1, -1, -1):
        mask[y, x:] = True
        x = int(np.clip(x + int(step[y, x]), 0, w - 1))
    return mask


def _prep_source(arr: np.ndarray) -> np.ndarray:
    # light high-pass to reduce large illumination gradients while keeping detail
    low = _wrap_gaussian(arr.astype(np.float32), 48.0)
    out = np.clip(arr.astype(np.float32) - 0.35 * (low - float(np.median(0.299*arr[...,0]+0.587*arr[...,1]+0.114*arr[...,2]))), 0, 1)
    return (out * 255 + 0.5).astype(np.uint8)


def build_candidates(sources: list[np.ndarray], count: int, seed: int) -> tuple[np.ndarray, np.ndarray]:
    """Return (candidates uint8[N,P,P,3], source_ids uint8[N])."""
    rng = np.random.default_rng(seed)
    prepped = [_prep_source(s) for s in sources]
    out = np.empty((count, PATCH, PATCH, 3), dtype=np.uint8)
    src_ids = np.empty(count, dtype=np.uint8)
    for i in range(count):
        sid = int(rng.integers(0, len(prepped)))
        src = prepped[sid]
        h, w = src.shape[:2]
        if h < PATCH or w < PATCH:
            src = cv2.resize(src, (max(w, PATCH), max(h, PATCH)), interpolation=cv2.INTER_CUBIC)
            h, w = src.shape[:2]
        y = int(rng.integers(0, h - PATCH + 1))
        x = int(rng.integers(0, w - PATCH + 1))
        p = src[y:y + PATCH, x:x + PATCH].copy()
        k = int(rng.integers(0, 4))
        p = np.rot90(p, k).copy()
        if rng.random() < 0.5:
            p = np.fliplr(p).copy()
        # small per-patch jitter to avoid exact duplicates dominating
        jitter = 1.0 + rng.normal(0, 0.015, size=(1, 1, 3)).astype(np.float32)
        p = np.clip(p.astype(np.float32) * jitter, 0, 255).astype(np.uint8)
        out[i] = p
        src_ids[i] = sid
    return out, src_ids


def _overlap_err(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    d = a.astype(np.int16) - b.astype(np.int16)
    return (d * d).sum(axis=2).astype(np.float32)


def _pick_candidate(cands: np.ndarray, src_ids: np.ndarray, left=None, top=None, rng=None,
                    avoid_same_source=True, left_sid=None, top_sid=None) -> int:
    n = len(cands)
    costs = np.zeros(n, dtype=np.float64)
    if left is not None:
        e = ((cands[:, :, :OVERLAP, :].astype(np.int16) - left[None, :, :OVERLAP, :].astype(np.int16)) ** 2)
        costs += e.reshape(n, -1).mean(axis=1)
    if top is not None:
        e = ((cands[:, :OVERLAP, :, :].astype(np.int16) - top[None, :OVERLAP, :, :].astype(np.int16)) ** 2)
        costs += e.reshape(n, -1).mean(axis=1)
    # encourage source diversity
    if avoid_same_source:
        if left_sid is not None:
            costs[src_ids == left_sid] *= 1.08
        if top_sid is not None:
            costs[src_ids == top_sid] *= 1.08
    k = min(8, n)
    best = np.argpartition(costs, k - 1)[:k]
    # stochastic pick among near-best
    weights = np.exp(-(costs[best] - costs[best].min()) / max(1.0, costs[best].std() * 2 + 1e-6))
    weights = weights / weights.sum()
    return int(rng.choice(best, p=weights))


def quilt_multi(sources: list[np.ndarray], out_size: int = 2048, candidates: int = 180,
                passes: int = 2, seed: int = 0) -> tuple[np.ndarray, dict]:
    if out_size % STEP:
        raise ValueError("out_size must be multiple of 256")
    g = out_size // STEP
    cands, src_ids = build_candidates(sources, candidates, seed)
    rng = np.random.default_rng(seed + 17)
    grid = np.full((g, g), -1, dtype=np.int32)

    # initial placement: scanline with source-aware selection
    for r in range(g):
        for ccol in range(g):
            left = cands[grid[r, ccol - 1]] if ccol > 0 else None
            top = cands[grid[r - 1, ccol]] if r > 0 else None
            left_sid = int(src_ids[grid[r, ccol - 1]]) if ccol > 0 else None
            top_sid = int(src_ids[grid[r - 1, ccol]]) if r > 0 else None
            grid[r, ccol] = _pick_candidate(cands, src_ids, left, top, rng, left_sid=left_sid, top_sid=top_sid)

    # refinement passes: optimize each cell given neighbors
    for _ in range(passes):
        coords = [(r, ccol) for r in range(g) for ccol in range(g)]
        rng.shuffle(coords)
        for r, ccol in coords:
            costs = np.zeros(candidates, dtype=np.float64)
            for dr, dc, side in ((-1,0,'top'),(1,0,'bottom'),(0,-1,'left'),(0,1,'right')):
                nr, nc = (r + dr) % g, (ccol + dc) % g
                nb = cands[grid[nr, nc]]
                if side == 'left':
                    a = cands[:, :, :OVERLAP, :].astype(np.int16); b = nb[None, :, :OVERLAP, :].astype(np.int16)
                elif side == 'right':
                    a = cands[:, :, -OVERLAP:, :].astype(np.int16); b = nb[None, :, -OVERLAP:, :].astype(np.int16)
                elif side == 'top':
                    a = cands[:, :OVERLAP, :, :].astype(np.int16); b = nb[None, :OVERLAP, :, :].astype(np.int16)
                else:
                    a = cands[:, -OVERLAP:, :, :].astype(np.int16); b = nb[None, -OVERLAP:, :, :].astype(np.int16)
                costs += ((a-b)**2).reshape(candidates, -1).mean(axis=1)
            # penalize same source as direct neighbors
            for dr, dc in ((-1,0),(1,0),(0,-1),(0,1)):
                nr, nc = (r + dr) % g, (ccol + dc) % g
                sid = src_ids[grid[nr, nc]]
                costs[src_ids == sid] *= 1.05
            k = min(6, candidates)
            best = np.argpartition(costs, k-1)[:k]
            grid[r, ccol] = int(best[np.argmin(costs[best])])

    # composition with periodic ring
    offset = PATCH
    canvas = np.zeros((out_size + 2 * PATCH, out_size + 2 * PATCH, 3), np.uint8)
    for r in range(-1, g + 1):
        for ccol in range(-1, g + 1):
            p = cands[grid[r % g, ccol % g]].copy()
            y0, x0 = offset + r * STEP, offset + ccol * STEP
            if ccol > -1:
                left = canvas[y0:y0 + PATCH, x0:x0 + OVERLAP]
                err = _overlap_err(p[:, :OVERLAP], left)
                m = _cut_mask(err)[:, :, None]
                p[:, :OVERLAP] = np.where(m, p[:, :OVERLAP], left)
            if r > -1:
                top = canvas[y0:y0 + OVERLAP, x0:x0 + PATCH]
                err = _overlap_err(p[:OVERLAP, :], top)
                m = _cut_mask(err.T).T[:, :, None]
                p[:OVERLAP, :] = np.where(m, p[:OVERLAP, :], top)
            canvas[y0:y0 + PATCH, x0:x0 + PATCH] = p
    tile = canvas[offset:offset + out_size, offset:offset + out_size].copy()
    meta = {
        'algorithm': 'Efros-Freeman min-error-cut quilting, multi-source candidates',
        'out_size': out_size, 'patch': PATCH, 'overlap': OVERLAP, 'step': STEP,
        'candidates': candidates, 'passes': passes, 'seed': seed,
        'source_count': len(sources), 'grid': g,
    }
    return tile, meta


def make_variants(tile: np.ndarray, seeds: list[int]) -> list[tuple[str, np.ndarray, dict]]:
    out = []
    n = tile.shape[0]
    for i, s in enumerate(seeds, 1):
        rng = np.random.default_rng(s)
        dy = int(rng.integers(0, n))
        dx = int(rng.integers(0, n))
        v = np.roll(np.roll(tile, dy, axis=0), dx, axis=1).copy()
        # mild non-periodic-safe micro variation in value only through wrap gaussian? No, keep periodicity.
        # Apply periodic-safe low-freq modulation to vary macro appearance while preserving tiling.
        noise = rng.random((n, n), dtype=np.float32)
        mod = _wrap_gaussian(noise, n * 0.08)
        mod = (mod - mod.min()) / max(1e-6, mod.max() - mod.min())
        mod = 0.96 + 0.08 * mod
        vf = np.clip(v.astype(np.float32) * mod[..., None], 0, 255).astype(np.uint8)
        out.append((f'var{i}', vf, {'seed': s, 'shift_yx': [dy, dx], 'macro_mod': 'wrap_gaussian periodic-safe'}))
    return out
