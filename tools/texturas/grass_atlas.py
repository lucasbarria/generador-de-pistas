"""Extracción provisional de tarjetas de pasto/coirón con alfa.

 Las fotos disponibles muestran vegetación en el borde, no ejemplares aislados
con fondo neutro. Por eso el atlas es **provisional**: sirve para probar el
formato (DXT5 + alpha, compatible con GrassFX y vegetación estática) pero debe
pasar revisión visual antes de considerarse aprobado.
"""

from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from dds_writer import write_dxt5
from pbr_pipeline import delight, load_heic, sha256_file, to_arr

ORIGINALES = Path("C:/Users/Lucas/Downloads/RIO_GRANDE_ANALISIS/ORIGINALES")
OUT = Path("C:/Users/Lucas/generador-de-pistas/assets_fuente/texturas_fotos/atlas")


def _card(im: Image.Image, rect_rel: tuple[float, float, float, float], size: int = 512) -> np.ndarray:
    w, h = im.size
    x0, y0, x1, y1 = rect_rel
    crop = im.crop((int(x0 * w), int(y0 * h), int(x1 * w), int(y1 * h)))
    crop = crop.resize((size, size), Image.Resampling.LANCZOS)
    bgr = cv2.cvtColor(np.asarray(crop, dtype=np.uint8), cv2.COLOR_RGB2BGR)

    mask = np.zeros((size, size), np.uint8)
    bgd = np.zeros((1, 65), np.float64)
    fgd = np.zeros((1, 65), np.float64)
    rect = (int(size * 0.06), int(size * 0.04), int(size * 0.88), int(size * 0.92))
    cv2.grabCut(bgr, mask, rect, bgd, fgd, 5, cv2.GC_INIT_WITH_RECT)
    alpha = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 1.0, 0.0).astype(np.float32)

    # limpieza de componentes pequeñas y plumas suave
    n, labels, stats, _ = cv2.connectedComponentsWithStats((alpha > 0).astype(np.uint8), 8)
    keep = np.zeros_like(alpha)
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] >= max(24, size * size // 900):
            keep[labels == i] = 1.0
    alpha = cv2.GaussianBlur(keep, (0, 0), sigmaX=2.0, sigmaY=2.0)
    alpha = np.clip(alpha, 0, 1)

    rgb = np.asarray(crop, dtype=np.float32) / 255
    rgb = delight(rgb, strength=0.35, sigma_frac=0.08)
    # "../" no se usa: se devuelve RGBA con color extendido bajo el alfa
    rgba = np.dstack([rgb, alpha])
    # relleno de color bajo zonas transparentes (evita halos en mipmaps)
    color = rgba[:, :, :3]
    ok = alpha > 0.02
    if ok.any() and (~ok).any():
        for _ in range(24):
            grow = cv2.dilate(ok.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
            if not (grow & ~ok).any():
                break
            color[grow & ~ok] = cv2.GaussianBlur(color, (0, 0), 2)[grow & ~ok]
            ok = grow
    return np.clip(rgba, 0, 1)


def build() -> dict:
    specs = [
        ("IMG_6887", (0.00, 0.42, 1.00, 1.00), "cuneta vegetada S3"),
        ("IMG_6887", (0.20, 0.30, 0.90, 0.95), "cuneta vegetada S3 detalle"),
        ("IMG_6891", (0.00, 0.35, 1.00, 1.00), "vegetación en calzada S5"),
        ("IMG_6872", (0.00, 0.40, 1.00, 1.00), "banquina S1"),
    ]
    cards = []
    manifest = []
    for idx, (name, rect, label) in enumerate(specs, 1):
        im, exif = load_heic(ORIGINALES / f"{name}.HEIC")
        card = _card(im, rect)
        card_path = OUT / f"card_pasto_{idx:02d}_{name}.png"
        Image.fromarray((card * 255 + 0.5).astype(np.uint8)).save(card_path)
        cards.append(card)
        manifest.append({
            "celda": idx,
            "fuente": f"{name}.HEIC",
            "recorte_rel": list(rect),
            "descripcion": label,
            "fecha_exif": exif.get("DateTimeOriginal") or exif.get("DateTime", ""),
            "gps": [exif.get("GPSLatitude"), exif.get("GPSLongitude")],
            "png": str(card_path),
            "sha256": sha256_file(card_path),
        })

    atlas2k = np.zeros((512, 512 * len(cards), 4), np.float32)
    for i, c in enumerate(cards):
        atlas2k[:, i * 512:(i + 1) * 512, :] = c
    atlas1k = cv2.resize(atlas2k, (256 * len(cards), 256), interpolation=cv2.INTER_AREA)

    out2 = OUT / "atlas_pasto_provisional_2k.png"
    out1 = OUT / "atlas_pasto_provisional_1k.png"
    Image.fromarray((atlas2k * 255 + 0.5).astype(np.uint8)).save(out2)
    Image.fromarray((atlas1k * 255 + 0.5).astype(np.uint8)).save(out1)
    dds2 = OUT / "atlas_pasto_provisional_2k.dds"
    dds1 = OUT / "atlas_pasto_provisional_1k.dds"
    info2 = write_dxt5((atlas2k * 255).astype(np.uint8), dds2)
    info1 = write_dxt5((atlas1k * 255).astype(np.uint8), dds1)

    return {
        "atlas": {
            "grid": f"{len(cards)}x1",
            "cell_size_2k": 512,
            "cell_size_1k": 256,
            "png_2k": str(out2), "png_1k": str(out1),
            "dds_2k": str(dds2), "dds_1k": str(dds1),
            "dds_info_2k": info2, "dds_info_1k": info1,
            "sha256_2k": sha256_file(out2), "sha256_1k": sha256_file(out1),
            "sha256_dds_2k": sha256_file(dds2), "sha256_dds_1k": sha256_file(dds1),
            "formato": "RGBA -> DXT5 con mipmaps (mismo esquema que rgbaToDDS de app.js)",
        },
        "cards": manifest,
        "alpha_stats": {
            "cobertura_media_pct": round(float(np.mean([c[:, :, 3] > 0.5 for c in cards])) * 100, 1),
            "nota": "GrabCut sobre vegetación de borde; revisar recortes en hoja de contacto.",
        },
    }


if __name__ == "__main__":
    import json
    print(json.dumps(build(), ensure_ascii=False, indent=2))
