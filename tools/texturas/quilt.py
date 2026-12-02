"""Síntesis por image quilting: teselado sin plumado y sin grilla visible.

En lugar de desplazar media imagen y difuminar una cruz, se colocan parches
recortados de la propia foto con cortes de mínimo error (Efros–Leung). El corte
es duro: no se suaviza el albedo, se conservan contraste y nitidez. El grid de
parches se rellena de forma estocástica y se evalúa de nuevo para que los
vecinos de cada parche sean compatibles.
"""

from __future__ import annotations

import numpy as np

PATCH = 320
OVERLAP = 64
STEP = PATCH - OVERLAP  # 256; 2048 / 256 = 8 celdas exactas
COST_STRIDE = 4


def _cut_mask(err: np.ndarray) -> np.ndarray:
    """Máscara del corte de mínimo error. True = tomar el píxel nuevo."""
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


def _candidates(src: np.ndarray, count: int, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    h, w = src.shape[:2]
    out = np.empty((count, PATCH, PATCH, 3), dtype=np.uint8)
    for i in range(count):
        x = int(rng.integers(0, max(1, w - PATCH)))
        y = int(rng.integers(0, max(1, h - PATCH)))
        p = src[y:y + PATCH, x:x + PATCH]
        k = int(rng.integers(0, 4))
        p = np.rot90(p, k)
        if rng.random() < 0.5:
            p = np.fliplr(p)
        out[i] = p
    return out


def _neighbour_cost(cands: np.ndarray, nb: np.ndarray, side: str) -> np.ndarray:
    """Coste de cada candidato contra un vecino ya colocado."""
    s = slice(None, None, COST_STRIDE)
    c = cands[:, s, s, :].astype(np.int16)
    n = nb[s, s, :].astype(np.int16)
    if side == "left":
        a, b = c[:, :, :OVERLAP // COST_STRIDE, :], n[:, :OVERLAP // COST_STRIDE, :]
    elif side == "right":
        a, b = c[:, :, -OVERLAP // COST_STRIDE:, :], n[:, -OVERLAP // COST_STRIDE:, :]
    elif side == "top":
        a, b = c[:, :OVERLAP // COST_STRIDE, :, :], n[:OVERLAP // COST_STRIDE, :, :]
    else:
        a, b = c[:, -OVERLAP // COST_STRIDE:, :, :], n[-OVERLAP // COST_STRIDE:, :, :]
    d = a.astype(np.int32) - b.astype(np.int32)
    return (d * d).sum(axis=(1, 2, 3), dtype=np.int64)


def quilt_tile(src: np.ndarray, out_size: int = 2048, candidates: int = 96,
               passes: int = 2, seed: int = 0, wrap_fix: bool = True) -> np.ndarray:
    """Devuelve un tile RGB de `out_size` px sin cortes visibles ni plumado."""
    if out_size % STEP:
        raise ValueError("out_size debe ser múltiplo de 256")
    g = out_size // STEP
    cands = _candidates(src, candidates, seed)
    rng = np.random.default_rng(seed + 991)
    grid = rng.integers(0, candidates, size=(g, g))

    for _ in range(passes):
        for r in rng.permutation(g):
            for c in rng.permutation(g):
                costs = np.zeros(candidates, dtype=np.int64)
                for dr, dc, side in ((-1, 0, "top"), (1, 0, "bottom"),
                                     (0, -1, "left"), (0, 1, "right")):
                    nb = cands[grid[(r + dr) % g, (c + dc) % g]]
                    costs += _neighbour_cost(cands, nb, side)
                grid[r, c] = int(np.argmin(costs))

    # Composición con un anillo de celdas (-1 .. g). La celda -1 es la misma
    # que la g-1 y la celda g la misma que la 0 (grid periódico), así que el
    # borde del tile recortado también queda resuelto por cortes mínimos.
    offset = PATCH
    canvas = np.zeros((out_size + 2 * PATCH, out_size + 2 * PATCH, 3), np.uint8)
    for r in range(-1, g + 1):
        for c in range(-1, g + 1):
            p = cands[grid[r % g, c % g]].copy()
            y0, x0 = offset + r * STEP, offset + c * STEP
            if c > -1:
                left = canvas[y0:y0 + PATCH, x0:x0 + OVERLAP]
                err = ((p[:, :OVERLAP].astype(np.int16) -
                        left.astype(np.int16)) ** 2).sum(axis=2)
                p[:, :OVERLAP] = np.where(_cut_mask(err)[:, :, None],
                                          p[:, :OVERLAP], left)
            if r > -1:
                top = canvas[y0:y0 + OVERLAP, x0:x0 + PATCH]
                err = ((p[:OVERLAP, :].astype(np.int16) -
                        top.astype(np.int16)) ** 2).sum(axis=2)
                p[:OVERLAP, :] = np.where(_cut_mask(err.T).T[:, :, None],
                                          p[:OVERLAP, :], top)
            canvas[y0:y0 + PATCH, x0:x0 + PATCH] = p

    return canvas[offset:offset + out_size, offset:offset + out_size].copy()


def variants(tile: np.ndarray) -> list[tuple[str, np.ndarray]]:
    """4 variantes sin grilla: mismos parches con fase/rotación distinta."""
    n = tile.shape[0]
    shifts = [(0, 0), (n // 2, 0), (0, n // 2), (n // 2, n // 2)]
    out = []
    for i, (dy, dx) in enumerate(shifts, 1):
        v = np.roll(np.roll(tile, dy, axis=0), dx, axis=1)
        if i == 3:
            v = np.fliplr(v)
        if i == 4:
            v = np.rot90(v, 1)
        out.append((f"var{i}", v.copy()))
    return out


def stochastic_mask(size: int = 2048, seed: int = 7) -> np.ndarray:
    """Máscara de baja frecuencia para mezclar variantes en shader/máscara."""
    from pbr_pipeline import _wrap_gaussian
    rng = np.random.default_rng(seed)
    noise = rng.random((size, size), dtype=np.float32)
    return _wrap_gaussian(noise, max(6.0, size * 0.01))
