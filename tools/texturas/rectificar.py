"""Rectificación por homografía de tomas en perspectiva de cuneta/talud.

Se aplica a la franja inferior de IMG_6896: se mapea un trapecio de suelo a un
cuadrado, de modo que el cielo/horizonte quede fuera del resultado. Incluye un
control objetivo para descartar la foto si todavía queda cielo en el encuadre.
"""

from __future__ import annotations

import cv2
import numpy as np


def rectify_lower_strip(arr: np.ndarray, out_size: int = 2048,
                        top_y: float = 0.58, bottom_y: float = 0.98,
                        top_inset: float = 0.22,
                        bottom_inset: float = 0.02) -> np.ndarray:
    """`arr` en RGB float 0..1. Devuelve la franja rectificada en RGB uint8."""
    h, w = arr.shape[:2]
    src = np.float32([
        [w * top_inset, h * top_y],
        [w * (1 - top_inset), h * top_y],
        [w * (1 - bottom_inset), h * bottom_y],
        [w * bottom_inset, h * bottom_y],
    ])
    dst = np.float32([
        [0, 0], [out_size - 1, 0],
        [out_size - 1, out_size - 1], [0, out_size - 1],
    ])
    m = cv2.getPerspectiveTransform(src, dst)
    bgr = cv2.cvtColor((np.clip(arr, 0, 1) * 255).astype(np.uint8),
                       cv2.COLOR_RGB2BGR)
    out = cv2.warpPerspective(bgr, m, (out_size, out_size),
                              flags=cv2.INTER_CUBIC,
                              borderMode=cv2.BORDER_REPLICATE)
    return cv2.cvtColor(out, cv2.COLOR_BGR2RGB)


def horizon_metrics(rgb: np.ndarray) -> dict:
    """Mide si queda cielo/horizonte en el cuadrado rectificado."""
    a = rgb.astype(np.float32) / 255
    h = a.shape[0]
    top = a[:h // 4]
    lum = 0.299 * top[:, :, 0] + 0.587 * top[:, :, 1] + 0.114 * top[:, :, 2]
    g = cv2.cvtColor((top * 255).astype(np.uint8), cv2.COLOR_RGB2GRAY)
    texture = cv2.GaussianBlur(g.astype(np.float32), (0, 0), 4)
    residual = np.abs(g.astype(np.float32) - texture)
    blue = (top[:, :, 2] > top[:, :, 0] + 0.03) & (lum > 0.55)
    return {
        "top_mean_lum_0_255": round(float(lum.mean() * 255), 1),
        "top_detail_sd_0_255": round(float(residual.mean()), 2),
        "blue_bright_fraction_pct": round(float(blue.mean() * 100), 2),
        "rechazar_por_horizonte": bool(
            (lum.mean() > 0.62 and residual.mean() < 12)
            or blue.mean() > 0.05
        ),
    }
