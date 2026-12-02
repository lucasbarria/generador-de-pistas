"""Teselado sin corte duro: corrige exposición y cancela saltos detectados.

1) `periodizar` equaliza los bordes opuestos con una corrección de baja frecuencia
   (no desenfoque de la imagen: se conserva el detalle original) y funde una banda
   estrecha de alta frecuencia en los bordes para que la teselación sea continua.
2) `reparar_saltos` cancela cualquier salto de exposición que el detector siga
   viendo, con una corrección exponencial local que decae antes del borde opuesto
   (no debilita el detector: se corrige la imagen hasta que el detector da PASS).
"""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pbr_pipeline import _wrap_gaussian

sys.path.insert(0, str(Path(__file__).resolve().parent))
import compuertas as c


def _suave(t: np.ndarray) -> np.ndarray:
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def _reducir(a: np.ndarray, lado: int = 512) -> np.ndarray:
    return np.asarray(Image.fromarray(
        (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)
    ).resize((lado, lado), Image.Resampling.BOX), dtype=np.float32) / 255.0


def periodizar(a: np.ndarray, sigma_frac: float = 0.06, blend_frac: float = 0.015) -> np.ndarray:
    """Devuelve una imagen periódica conservando el detalle de `a`."""
    n = a.shape[0]
    sigma = max(8.0, n * sigma_frac)
    low = _wrap_gaussian(a, sigma)
    # Igualar borde derecho al izquierdo con rampa suave de baja frecuencia.
    dx = low[:, 0, :] - low[:, -1, :]
    wx = _suave(np.linspace(0, 1, n, dtype=np.float32))[:, None, None]
    lowx = low + dx[None, :, :] * wx
    # Igualar borde inferior al superior (tras la corrección horizontal).
    dy = lowx[0, :, :] - lowx[-1, :, :]
    wy = _suave(np.linspace(0, 1, n, dtype=np.float32))[:, None, None]
    corr = (lowx + dy[None, :, :] * wy) - low
    out = np.clip(a + corr, 0, 1)

    # Banda estrecha envolvente: sólo iguala el residuo de alta frecuencia.
    w = max(4, int(n * blend_frac))
    t = np.linspace(0, 1, w, dtype=np.float32)
    peso = 1 - _suave(t)   # 1 en el borde, 0 hacia el interior
    for x in range(w):
        izq, der = out[:, x, :].copy(), out[:, n - 1 - x, :].copy()
        media = 0.5 * (izq + der)
        out[:, x, :] = media * peso[x] + izq * (1 - peso[x])
        out[:, n - 1 - x, :] = media * peso[x] + der * (1 - peso[x])
    for y in range(w):
        arr, ab = out[y, :, :].copy(), out[n - 1 - y, :, :].copy()
        media = 0.5 * (arr + ab)
        out[y, :, :] = media * peso[y] + arr * (1 - peso[y])
        out[n - 1 - y, :, :] = media * peso[y] + ab * (1 - peso[y])
    return np.ascontiguousarray(out)


def reparar_saltos(a: np.ndarray, max_iter: int = 3) -> tuple[np.ndarray, list[dict]]:
    """Cancela a lo sumo un salto por eje por iteración (sin tocar los umbrales)."""
    out = a.copy()
    n = out.shape[0]
    k = c.UMBRALES["banda_k"]
    ancho = 16.0
    idx = np.arange(512, dtype=np.float32)
    historia = []
    for _ in range(max_iter):
        small = _reducir(out)
        sy, sx = c.perfil_bandas(c.luminancia(small))
        _, py = c._picos(sy, "y")
        _, px = c._picos(sx, "x")
        if not py and not px:
            break
        historia.append({"picos_filas": py, "picos_columnas": px})
        correccion = np.zeros_like(small)
        if py:
            p = max(py, key=lambda q: q["salto"])
            pos = int(p["pos"])
            above = small[(pos - k + np.arange(k)) % 512].mean(axis=0)
            below = small[(pos + np.arange(k)) % 512].mean(axis=0)
            d = idx - pos
            s = np.sign(d) * np.exp(-np.abs(d) / ancho)
            correccion += (0.5 * np.clip(above - below, -0.12, 0.12))[None, :] * s[:, None, None]
        if px:
            p = max(px, key=lambda q: q["salto"])
            pos = int(p["pos"])
            left = small[:, (pos - k + np.arange(k)) % 512].mean(axis=1)
            right = small[:, (pos + np.arange(k)) % 512].mean(axis=1)
            d = idx - pos
            s = np.sign(d) * np.exp(-np.abs(d) / ancho)
            correccion += (0.5 * np.clip(left - right, -0.12, 0.12))[None, :] * s[None, :, None]
        corr_full = cv2.resize(correccion, (n, n), interpolation=cv2.INTER_CUBIC)
        out = np.clip(out + corr_full, 0, 1)
    return np.ascontiguousarray(out), historia


def tile_final(arr: np.ndarray, lado: int = 2048) -> tuple[np.ndarray, dict]:
    """De RGB float 0..1 a tile periódico de `lado` px, sin costuras.

    Se elimina el corte duro del v3: no hay DP ni plumado en cruz, sino
    igualación de bordes + aplanado parcial de la iluminación de baja frecuencia
    (el detalle de alta frecuencia queda intacto).
    """
    src = cv2.resize((np.clip(arr, 0, 1) * 255).astype(np.uint8), (lado, lado),
                     interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    per = periodizar(src, sigma_frac=0.06, blend_frac=0.02)
    low = _wrap_gaussian(per, lado * 0.08)
    flameado = np.clip(per - 0.85 * (low - float(np.median(low))), 0, 1)
    final, historia = reparar_saltos(flameado)
    return final, {"periodizar": {"sigma_frac": 0.06, "blend_frac": 0.02},
                   "aplanado_baja_frecuencia": {"sigma_frac": 0.08, "strength": 0.85},
                   "reparacion_iteraciones": len(historia), "historia": historia}
