"""Tileado del piloto v3: desplazamiento de media imagen con corte duro mínimo.

Vuelve al método del piloto v1 (desplazar la imagen para que el borde caiga en
una zona de bajo contraste), pero **sin el plumado en cruz** que Claude rechazó.
El corte se busca con programación dinámica dentro de la franja central 25–75 %
y se aplica como corte duro:

  * primer corte vertical -> camino de mínima energía por fila;
  * segundo corte horizontal -> camino de mínima energía por columna;
  * ambos caminos se cierran sobre sí mismos (empiezan y terminan en el mismo
    índice), así que la salida sigue siendo periódica en los cuatro bordes.

La búsqueda se hace en 256 px y el camino se reescala al tamaño final. No hay
mezcla de píxeles: se conservan el contraste y la nitidez de la foto.
"""

from __future__ import annotations

import numpy as np
from PIL import Image

from pbr_pipeline import _wrap_gaussian


def _energia(a: np.ndarray, eje: int) -> np.ndarray:
    """Coste cuadrado entre vecinos. eje=1: corte vertical; eje=0: corte horizontal."""
    x = a.astype(np.float32) / 255.0
    if eje == 1:
        d = x[:, 1:, :] - x[:, :-1, :]
        e = (d * d).sum(axis=2)
        return np.pad(e, ((0, 0), (1, 0)))
    d = x[1:, :, :] - x[:-1, :, :]
    e = (d * d).sum(axis=2)
    return np.pad(e, ((1, 0), (0, 0)))


def _camino_cerrado(energy: np.ndarray) -> np.ndarray:
    """Camino de mínima energía que empieza y termina en el mismo índice.

    Se mantiene un DP explícito por cada inicio Candidato y un puntero hacia
    atrás por celda, para que la reconstrucción respete exactamente el destino
    final. Las versiones anteriores reconstruían con un argmin local y podían
    terminar en otra columna, dejando la costura abierta (~3x la referencia).
    """
    n = energy.shape[0]
    lo, hi = n // 4, (3 * n) // 4
    starts = np.arange(lo, hi)
    S = len(starts)
    inf = np.float32(1e12)
    columnas = np.arange(n)

    dp = np.full((n, S, n), inf, np.float32)
    back = np.zeros((n, S, n), dtype=np.int16)
    dp[0, np.arange(S), starts] = energy[0, starts]

    for y in range(1, n):
        anterior = dp[y - 1]
        izq = np.full_like(anterior, inf)
        izq[:, lo + 1:hi] = anterior[:, lo:hi - 1]
        der = np.full_like(anterior, inf)
        der[:, lo:hi - 1] = anterior[:, lo + 1:hi]
        candidatos = np.stack((izq, anterior, der))
        cual = np.argmin(candidatos, axis=0)
        mejor = np.take_along_axis(candidatos, cual[None, :, :], axis=0)[0]
        dp[y] = mejor + energy[y][None, :]
        back[y] = np.where(cual == 0, columnas[None, :] - 1,
                           np.where(cual == 1, columnas[None, :],
                                    columnas[None, :] + 1))

    s = int(np.argmin(dp[n - 1, np.arange(S), starts]))
    x = int(starts[s])
    path = np.zeros(n, dtype=np.int32)
    path[n - 1] = x
    for y in range(n - 1, 0, -1):
        x = int(back[y, s, x])
        path[y - 1] = x
    if path[0] != starts[s]:
        raise AssertionError(f"camino no cerrado: {path[0]} != {starts[s]}")
    return path


def mincut_shift_tile(arr: np.ndarray, out_size: int | None = None) -> tuple[np.ndarray, dict]:
    """Devuelve (tile RGB de `out_size`, información del corte), sin plumado."""
    arr = np.asarray(arr)
    if arr.ndim != 3 or arr.shape[2] != 3:
        raise ValueError("se espera RGB")
    out = int(out_size or arr.shape[0])
    if arr.shape[:2] != (out, out):
        import cv2
        arr = cv2.resize(arr, (out, out), interpolation=cv2.INTER_AREA)
    n = 256
    small = np.asarray(
        Image.fromarray(arr).resize((n, n), Image.Resampling.BOX), dtype=np.uint8)

    # 1) corte vertical: kx[y]
    kx256 = _camino_cerrado(_energia(small, 1))
    kx = np.repeat(kx256, out // n).astype(np.int64)
    A = np.empty_like(arr)
    for y in range(out):
        A[y] = np.roll(arr[y], int(kx[y] % out), axis=0)

    # 2) corte horizontal: ky[x], calculado sobre A para que la costura de cierre
    #    quede minimizada en la imagen ya desplazada.
    smallA = np.asarray(
        Image.fromarray(A).resize((n, n), Image.Resampling.BOX), dtype=np.uint8)
    ky256 = _camino_cerrado(_energia(smallA, 0))
    ky = np.repeat(ky256, out // n).astype(np.int64)
    xs = np.arange(out)[None, :]
    ys = (np.arange(out)[:, None] + ky[None, :]) % out
    tile = A[ys, np.broadcast_to(xs, (out, out))]

    info = {
        "corte_vertical_px": [int(v * out / n) for v in (kx256.min(), kx256.max())],
        "corte_horizontal_px": [int(v * out / n) for v in (ky256.min(), ky256.max())],
        "metodo": "desplazamiento de media imagen + corte duro DP (sin plumado)",
    }
    return np.ascontiguousarray(tile), info


def variantes(tile: np.ndarray, size: int, seed: int) -> list[dict]:
    """4 variantes con fase/rotación distinta y su máscara estocástica envolvente."""
    n = tile.shape[0]
    configs = (
        ("var1", 0, 0, False, False),
        ("var2", n // 2, 0, True, False),
        ("var3", 0, n // 2, False, True),
        ("var4", n // 2, n // 2, False, False),
    )
    out = []
    for i, (name, dy, dx, flipud, rot) in enumerate(configs):
        v = np.roll(np.roll(tile, dy, axis=0), dx, axis=1)
        if flipud:
            v = np.flipud(v)
        if rot:
            v = np.rot90(v, 1)
        mask = mascara_estocastica(size, seed + 17 * (i + 1))
        out.append({"nombre": name, "tile": np.ascontiguousarray(v), "mascara": mask})
    return out


def mascara_estocastica(size: int, seed: int) -> np.ndarray:
    """Máscara de baja frecuencia envolvente para mezclar variantes."""
    rng = np.random.default_rng(seed)
    ruido = rng.random((size, size), dtype=np.float32)
    m = _wrap_gaussian(ruido, max(6.0, size * 0.012))
    lo, hi = float(m.min()), float(m.max())
    return np.clip((m - lo) / max(1e-6, hi - lo), 0, 1)
