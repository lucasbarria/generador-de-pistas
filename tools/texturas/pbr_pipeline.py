"""Pipeline local de texturas propias a partir de las fotos HEIC de Lucas.

Sin descargas, sin IA externa, sin tocar archivos del generador. Las operaciones
son: conversión HEIC->RGB, recorte cuadrado, tileado periódico, delight suave,
derivación de altura/normal/rugosidad/AO y exportación PNG + DDS.
"""

from __future__ import annotations

import json
import math
from pathlib import Path

import cv2
import numpy as np
import pillow_heif
from PIL import Image, ImageDraw, ImageFont

pillow_heif.register_heif_opener()

EXIF_TAGS = {
    306: "DateTime",
    36867: "DateTimeOriginal",
    36868: "DateTimeDigitized",
    37386: "FocalLength",
    41989: "FocalLengthIn35mmFilm",
    272: "Make",
    271: "Model",
}


def load_heic(path: str | Path) -> tuple[Image.Image, dict]:
    """Devuelve imagen RGB y EXIF útil (fecha, GPS, cámara, focal)."""
    im = Image.open(path)
    im.load()
    ex = im.getexif()
    info = {}
    for tag, name in EXIF_TAGS.items():
        if tag in ex:
            info[name] = str(ex[tag])
    gps = ex.get_ifd(34853) if hasattr(ex, "get_ifd") else None
    if gps:
        def dec(v):
            return float(v[0]) + float(v[1]) / 60 + float(v[2]) / 3600
        try:
            lat = dec(gps[2])
            if gps[1] == "S":
                lat = -lat
            lon = dec(gps[4])
            if gps[3] == "W":
                lon = -lon
            info["GPSLatitude"] = round(lat, 6)
            info["GPSLongitude"] = round(lon, 6)
            if 6 in gps:
                info["GPSAltitude"] = float(gps[6])
        except (KeyError, TypeError, ValueError):
            pass
    return im.convert("RGB"), info


def crop_square(im: Image.Image, fraction: float = 1.0, anchor: str = "center") -> Image.Image:
    w, h = im.size
    side = int(min(w, h) * fraction)
    x = (w - side) // 2
    y = (h - side) // 2
    if anchor == "top":
        y = 0
    elif anchor == "bottom":
        y = h - side
    return im.crop((x, y, x + side, y + side))


def to_arr(im: Image.Image | np.ndarray) -> np.ndarray:
    a = np.asarray(im, dtype=np.float32)
    if a.max() > 1.0:
        a /= 255.0
    return a


def to_img(arr: np.ndarray) -> Image.Image:
    return Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8))


def _smoothstep(t: np.ndarray) -> np.ndarray:
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def _wrap_gaussian(a: np.ndarray, sigma: float) -> np.ndarray:
    """Gaussian blur respetando periodicidad (OpenCV no admite BORDER_WRAP aquí)."""
    pad = int(round(sigma * 3)) + 1
    p = cv2.copyMakeBorder(a, pad, pad, pad, pad, cv2.BORDER_WRAP)
    b = cv2.GaussianBlur(p, (0, 0), sigmaX=sigma, sigmaY=sigma,
                         borderType=cv2.BORDER_CONSTANT)
    return b[pad:-pad, pad:-pad]


def _best_split(arr: np.ndarray, axis: int) -> int:
    """Índice central cuyos vecinos son más parecidos (corte sin salto)."""
    n = arr.shape[axis]
    lo, hi = n // 4, (3 * n) // 4
    best_k, best_v = n // 2, float("inf")
    for k in range(lo, hi):
        if axis == 0:
            v = float(np.abs(arr[k] - arr[k - 1]).mean())
        else:
            v = float(np.abs(arr[:, k] - arr[:, k - 1]).mean())
        if v < best_v:
            best_v, best_k = v, k
    return best_k


def make_tileable(arr: np.ndarray, feather_frac: float = 0.22) -> np.ndarray:
    """Hace periódica la imagen desplazando el corte y plumando los bordes.

    En los bordes el resultado es `roll(arr, corte)`, de modo que el último píxel
    y el primero pasan a ser vecinos del original. El corte se elige entre el
    25 % y el 75 % central buscando la fila/columna con menor salto, para no
    caer sobre un horizonte o franja de sombra. El centro de la foto se deja
    intacto para conservar detalle y coloración.
    """
    h, w = arr.shape[:2]
    # np.roll positivo: resultado[i] = original[i - shift]. Para que el borde
    # caiga sobre el par (k-1, k), el desplazamiento debe ser n - k.
    ox, oy = w - _best_split(arr, 1), h - _best_split(arr, 0)
    shifted = np.roll(np.roll(arr, ox, axis=1), oy, axis=0)

    def edge_weight(n: int) -> np.ndarray:
        t = np.linspace(0, 1, n, dtype=np.float32)
        d = np.abs(t - 0.5) * 2  # 0 en el centro, 1 en el borde
        inner = max(0.0, 1 - 2 * feather_frac)
        return _smoothstep((d - inner) / max(1e-6, 1 - inner))[:, None]

    wx = edge_weight(w)[None, :]  # (1, w, 1)
    wy = edge_weight(h)[:, None]  # (h, 1, 1)
    mask = np.maximum(wx, wy)
    return np.clip(arr * (1 - mask) + shifted * mask, 0, 1)


def delight(arr: np.ndarray, strength: float = 0.65, sigma_frac: float = 0.06) -> np.ndarray:
    """Quita iluminación horneada suave (sombras/brillos direccionales)."""
    h, w = arr.shape[:2]
    lum = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
    sigma = max(12.0, min(w, h) * sigma_frac)
    # El borde reflejado introduce un salto artificial entre la primera y la
    # última fila/columna; el padding envolvente conserva la periodicidad.
    blur = _wrap_gaussian(lum, sigma)
    base = float(np.median(blur)) + 1e-4
    corr = np.power((blur + 1e-4) / base, strength)
    out = arr / corr[:, :, None]
    out_lum = 0.299 * out[:, :, 0] + 0.587 * out[:, :, 1] + 0.114 * out[:, :, 2]
    out *= (float(np.median(lum)) + 1e-4) / (float(np.median(out_lum)) + 1e-4)
    return np.clip(out, 0, 1)


def derive_maps(albedo: np.ndarray, normal_strength: float = 5.0) -> dict[str, np.ndarray]:
    """Deriva altura relativa, normal (Y+ arriba / OpenGL), rugosidad y AO."""
    h, w = albedo.shape[:2]
    gray = 0.299 * albedo[:, :, 0] + 0.587 * albedo[:, :, 1] + 0.114 * albedo[:, :, 2]
    base = _wrap_gaussian(gray, max(8.0, w * 0.012))
    detail = gray - base
    height = 0.55 * detail + 0.45 * base
    lo, hi = np.percentile(height, (2, 98))
    height = np.clip((height - lo) / max(1e-6, hi - lo), 0, 1).astype(np.float32)

    sx = cv2.Sobel(height, cv2.CV_32F, 1, 0, ksize=3)
    sy = cv2.Sobel(height, cv2.CV_32F, 0, 1, ksize=3)
    nx = -sx * normal_strength
    ny = sy * normal_strength  # Y+ hacia arriba de la imagen
    nz = np.ones_like(nx)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    normal = np.stack([nx / norm, ny / norm, nz / norm], axis=2) * 0.5 + 0.5

    rough = 0.84 + 0.10 * (1 - height) + 0.04 * (1 - gray)
    rough = np.clip(rough, 0.68, 0.99)

    cavity = _wrap_gaussian(height, max(8.0, w * 0.01)) - height
    ao = np.clip(1.0 - cavity * 2.2, 0.45, 1.0)

    orm = np.stack([ao, rough, height], axis=2)
    return {"height": height, "normal": normal, "rough": rough, "ao": ao, "orm": orm }


def resize(arr: np.ndarray, size: int) -> np.ndarray:
    return cv2.resize(arr, (size, size), interpolation=cv2.INTER_AREA)


def estimate_scale_m(exif: dict, crop_fraction: float = 1.0, camera_height_m: float = 1.5) -> dict:
    """Escala tentativa suponiendo toma cenital con iPhone 13 gran angular."""
    focal = exif.get("FocalLengthIn35mmFilm")
    try:
        focal = float(str(focal).split("/")[0]) if focal else 26.0
    except ValueError:
        focal = 26.0
    focal = focal if 15 <= focal <= 50 else 26.0
    hfov = 2 * math.atan(36.0 / (2 * focal))
    width = 2 * camera_height_m * math.tan(hfov / 2) * crop_fraction
    return {
        "metres_per_tile": round(width, 2),
        "focal_equiv_mm": focal,
        "assumed_camera_height_m": camera_height_m,
        "method": "FOV de 35 mm equivalente + altura cenital supuesta; sin regla ni carta en cuadro",
    }


def seam_metrics(arr: np.ndarray) -> dict:
    a = (np.clip(arr, 0, 1) * 255).astype(np.int16)
    dx = np.abs(a[:, -1, :] - a[:, 0, :]).mean()
    dy = np.abs(a[-1, :, :] - a[0, :, :]).mean()
    # métrica de referencia: diferencia media entre columnas vecinas interiores
    ref = np.abs(a[:, 1:, :] - a[:, :-1, :]).mean()
    return {
        "seam_x_mae": round(float(dx), 2),
        "seam_y_mae": round(float(dy), 2),
        "interior_neighbour_mae": round(float(ref), 2),
        "seam_x_over_interior": round(float(dx / max(ref, 1e-6)), 2),
        "seam_y_over_interior": round(float(dy / max(ref, 1e-6)), 2),
    }


def lowfreq_std(arr: np.ndarray) -> float:
    h, w = arr.shape[:2]
    lum = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
    blur = _wrap_gaussian(lum, max(20.0, w * 0.06))
    return round(float(blur.std()), 2)


def color_stats(arr: np.ndarray) -> dict:
    a = (np.clip(arr, 0, 1) * 255)
    hsv = cv2.cvtColor(a.astype(np.uint8), cv2.COLOR_RGB2HSV)
    return {
        "mean_r": round(float(a[:, :, 0].mean()), 1),
        "mean_g": round(float(a[:, :, 1].mean()), 1),
        "mean_b": round(float(a[:, :, 2].mean()), 1),
        "sat_mean": round(float(hsv[:, :, 1].mean() / 255), 3),
        "lum_p50": round(float(np.percentile(0.299*a[:,:,0]+0.587*a[:,:,1]+0.114*a[:,:,2], 50)), 1),
    }


def mosaic(arr: np.ndarray, n: int = 3) -> np.ndarray:
    return np.tile(arr, (n, n, 1))


def _font(size: int):
    candidates = [
        "C:\\Windows\\Fonts\\segoeui.ttf",
        "C:\\Windows\\Fonts\\arial.ttf",
    ]
    for p in candidates:
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def contact_sheet(rows: list[dict], out_path: str | Path, panel: int = 420) -> dict:
    """Hoja de contacto: albedo | mosaico 3x3 | foto de origen por fila."""
    label_h = 34
    cols = 3
    sheet = Image.new(
        "RGB", (cols * panel, len(rows) * (panel + label_h)), (245, 245, 245)
    )
    draw = ImageDraw.Draw(sheet)
    font = _font(18)
    small = _font(14)
    for i, row in enumerate(rows):
        y = i * (panel + label_h)
        panels = [
            to_img(row["albedo"]).resize((panel, panel), Image.Resampling.LANCZOS),
            to_img(mosaic(row["albedo"], 3)).resize((panel, panel), Image.Resampling.LANCZOS),
            row["source"].convert("RGB").resize((panel, panel), Image.Resampling.LANCZOS),
        ]
        for j, p in enumerate(panels):
            sheet.paste(p, (j * panel, y + label_h))
        draw.text((8, y + 6), row["title"], fill=(10, 10, 10), font=font)
        draw.text((panel + 8, y + 8), "mosaico 3x3 (sin costuras visibles = OK)", fill=(10, 10, 10), font=small)
        draw.text((2 * panel + 8, y + 8), row["source_label"], fill=(10, 10, 10), font=small)
    Path(out_path).parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path, quality=92)
    return {"path": str(out_path), "rows": len(rows), "bytes": Path(out_path).stat().st_size}


def maps_sheet(rows: list[dict], out_path: str | Path, panel: int = 300) -> dict:
    """Hoja de contacto de mapas derivados: albedo | normal | ORM | altura."""
    label_h = 30
    cols = 4
    sheet = Image.new("RGB", (cols * panel, len(rows) * (panel + label_h)), (245, 245, 245))
    draw = ImageDraw.Draw(sheet)
    font = _font(16)
    for i, row in enumerate(rows):
        y = i * (panel + label_h)
        maps = [row["albedo"], row["normal"], row["orm"], row["height"]]
        for j, m in enumerate(maps):
            sheet.paste(to_img(m).resize((panel, panel), Image.Resampling.LANCZOS), (j * panel, y + label_h))
        draw.text((8, y + 5), row["title"], fill=(10, 10, 10), font=font)
        for j, name in enumerate(["albedo", "normal", "ORM R=AO G=rough B=height", "altura relativa"]):
            draw.text((j * panel + 8, y + label_h + 6), name, fill=(20, 20, 20), font=font)
    Path(out_path).parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path, quality=92)
    return {"path": str(out_path), "rows": len(rows), "bytes": Path(out_path).stat().st_size}


def sha256_file(path: str | Path) -> str:
    import hashlib
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()
