"""Escritor DDS mínimo, compatible con el formato que usa el exportador de AC.

Se reproduce literalmente la convención de `src/app.js` (funciones `canvasToDDS`
y `rgbaToDDS`): DXT1 para mapas sin alfa, DXT5 para atlas con alfa y BGRA sin
comprimir para mapas de canales exactos (máscaras/ORM). Incluye mipmaps.

Solo lectura de `src/app.js`; este módulo no modifica el exportador.
"""

from __future__ import annotations

import struct
from pathlib import Path

import numpy as np

DDPF_ALPHAPIXELS = 0x1
DDPF_ALPHA = 0x2
DDPF_FOURCC = 0x4
DDPF_RGB = 0x40
CAPS_TEXTURE = 0x1000
CAPS_MIPMAP = 0x400000
CAPS_COMPLEX = 0x8


def _to565(r: int, g: int, b: int) -> int:
    return ((int(r) >> 3) << 11) | ((int(g) >> 2) << 5) | (int(b) >> 3)


def _from565(c: int) -> tuple[float, float, float]:
    return (
        ((c >> 11) & 31) * 255 / 31,
        ((c >> 5) & 63) * 255 / 63,
        (c & 31) * 255 / 31,
    )


def _pad_block(img: np.ndarray, by: int, bx: int) -> np.ndarray:
    """Bloque 4x4 con borde repetido, igual que app.js (x/y clamp)."""
    h, w = img.shape[:2]
    out = np.zeros((4, 4, img.shape[2]), dtype=np.float32)
    for k in range(16):
        x = min(w - 1, bx * 4 + (k & 3))
        y = min(h - 1, by * 4 + (k >> 2))
        out[k >> 2, k & 3] = img[y, x]
    return out


def _bc_color(block: np.ndarray) -> tuple[int, int, np.ndarray]:
    """Paleta BC1/BC3 de 4 colores e índices por bloque."""
    px = block.reshape(-1, 3)
    mn = np.min(px, axis=0)
    mx = np.max(px, axis=0)
    c0 = _to565(*mx)
    c1 = _to565(*mn)
    if c0 < c1:
        c0, c1 = c1, c0
    if c0 == c1:
        if c0 < 0xFFFF:
            c0 += 1
        else:
            c1 -= 1
    p0 = np.array(_from565(c0), dtype=np.float32)
    p1 = np.array(_from565(c1), dtype=np.float32)
    pal = np.stack(
        [p0, p1, (2 * p0 + p1) / 3, (p0 + 2 * p1) / 3]
    )
    idx = np.argmin(
        ((px[:, None, :] - pal[None, :, :]) ** 2).sum(axis=2), axis=1
    )
    return c0, c1, idx.astype(np.uint8)


def _dxt1_encode(rgb: np.ndarray) -> bytes:
    img = rgb.astype(np.float32)
    h, w = img.shape[:2]
    bw, bh = max(1, (w + 3) >> 2), max(1, (h + 3) >> 2)
    out = bytearray()
    for by in range(bh):
        for bx in range(bw):
            c0, c1, idx = _bc_color(_pad_block(img, by, bx))
            bits = int(np.dot(idx.astype(np.uint32), 1 << np.arange(16, dtype=np.uint32)))
            out += struct.pack("<HHI", c0, c1, bits & 0xFFFFFFFF)
    return bytes(out)


def _dxt5_encode(rgba: np.ndarray) -> bytes:
    img = rgba.astype(np.float32)
    h, w = img.shape[:2]
    bw, bh = max(1, (w + 3) >> 2), max(1, (h + 3) >> 2)
    out = bytearray()
    for by in range(bh):
        for bx in range(bw):
            block = _pad_block(img, by, bx)
            alphas = block[:, :, 3].reshape(-1)
            a0 = int(alphas.max())
            a1 = int(alphas.min())
            if a0 == a1:
                if a0 == 255:
                    a1 = 254
                else:
                    a0 = min(255, a1 + 1)
            levels = [float(a0), float(a1)]
            for k in range(1, 7):
                levels.append(((7 - k) * a0 + k * a1) / 7)
            avals = np.array(levels, dtype=np.float32)
            aidx = np.argmin(np.abs(alphas[:, None] - avals[None, :]), axis=1).astype(np.uint64)
            abits = int(np.dot(aidx, 1 << np.arange(16, dtype=np.uint64)))
            out += struct.pack("<BB6B", a0, a1, *[(abits >> (8 * b)) & 255 for b in range(6)])
            c0, c1, idx = _bc_color(block[:, :, :3])
            bits = int(np.dot(idx.astype(np.uint32), 1 << np.arange(16, dtype=np.uint32)))
            out += struct.pack("<HHI", c0, c1, bits & 0xFFFFFFFF)
    return bytes(out)


def _mipmaps(img: np.ndarray, levels: int | None = None) -> list[np.ndarray]:
    out = [img]
    h, w = img.shape[:2]
    while (w > 1 or h > 1) and (levels is None or len(out) < levels):
        prev = out[-1]
        ph, pw = prev.shape[:2]
        # borde repetido para dimensiones impares (app.js usa x0/x1 clamp)
        pad = np.pad(prev, ((0, ph % 2), (0, pw % 2), (0, 0)), mode="edge")
        # fix test28b (Claude 30/11): la suma de los 4 vecinos en uint8 desbordaba
        # (4x199 = 796 -> 28) y todos los mips quedaban casi negros: en AC la calzada
        # se veia negra a partir de unos metros. Se promueve a uint32 antes de sumar.
        small = (
            pad[0::2, 0::2].astype(np.uint32) + pad[0::2, 1::2]
            + pad[1::2, 0::2] + pad[1::2, 1::2]
        ) // 4
        out.append(small.astype(img.dtype))
        h, w = max(1, ph >> 1), max(1, pw >> 1)
    return out


def _header(width: int, height: int, mips: int, fmt: str) -> bytearray:
    head = bytearray(128)
    struct.pack_into("<I", head, 0, 0x20534444)  # 'DDS '
    struct.pack_into("<I", head, 4, 124)
    if fmt == "DXT1":
        flags = 0x1 | 0x2 | 0x4 | 0x1000 | 0x20000 | 0x80000
        pitch = max(1, (width + 3) >> 2) * max(1, (height + 3) >> 2) * 8
    elif fmt == "DXT5":
        flags = 0x1 | 0x2 | 0x4 | 0x1000 | 0x20000 | 0x80000
        pitch = max(1, (width + 3) >> 2) * max(1, (height + 3) >> 2) * 16
    elif fmt == "BGRA":
        flags = 0x1 | 0x2 | 0x4 | 0x8 | 0x1000 | 0x20000
        pitch = width * 4
    else:
        raise ValueError(fmt)
    struct.pack_into("<I", head, 8, flags)
    struct.pack_into("<I", head, 12, height)
    struct.pack_into("<I", head, 16, width)
    struct.pack_into("<I", head, 20, pitch)
    struct.pack_into("<I", head, 28, mips)
    struct.pack_into("<I", head, 76, 32)
    if fmt in ("DXT1", "DXT5"):
        struct.pack_into("<I", head, 80, DDPF_FOURCC)
        struct.pack_into("<4s", head, 84, fmt.encode("ascii"))
    else:
        struct.pack_into("<I", head, 80, DDPF_RGB | DDPF_ALPHAPIXELS)
        struct.pack_into("<I", head, 88, 32)
        struct.pack_into("<I", head, 92, 0x00FF0000)
        struct.pack_into("<I", head, 96, 0x0000FF00)
        struct.pack_into("<I", head, 100, 0x000000FF)
        struct.pack_into("<I", head, 104, 0xFF000000)
    struct.pack_into("<I", head, 108, CAPS_TEXTURE | CAPS_MIPMAP | CAPS_COMPLEX)
    return head


def _write(path: str | Path, img: np.ndarray, fmt: str) -> dict:
    img = np.asarray(img)
    if img.ndim != 3 or img.shape[2] not in (3, 4):
        raise ValueError("se espera RGB o RGBA")
    if img.shape[0] < 4 or img.shape[1] < 4:
        raise ValueError("la textura debe ser >= 4x4")
    if (img.shape[0] & (img.shape[0] - 1)) or (img.shape[1] & (img.shape[1] - 1)):
        raise ValueError("ancho y alto deben ser potencias de dos")
    if fmt == "DXT5" and img.shape[2] != 4:
        raise ValueError("DXT5 requiere RGBA")
    levels = _mipmaps(img)
    payload = bytearray()
    for lv in levels:
        if fmt == "DXT1":
            payload += _dxt1_encode(lv[:, :, :3])
        elif fmt == "DXT5":
            payload += _dxt5_encode(lv[:, :, :4])
        else:
            rgba = np.zeros((lv.shape[0], lv.shape[1], 4), dtype=np.uint8)
            rgba[:, :, :3] = lv[:, :, :3].astype(np.uint8)
            if lv.shape[2] == 4:
                rgba[:, :, 3] = lv[:, :, 3].astype(np.uint8)
            else:
                rgba[:, :, 3] = 255
            bgra = rgba[:, :, [2, 1, 0, 3]]
            payload += bgra.astype(np.uint8).tobytes()
    h, w = img.shape[:2]
    out = bytes(_header(w, h, len(levels), fmt)) + bytes(payload)
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    Path(path).write_bytes(out)
    return {"format": fmt, "width": w, "height": h, "mips": len(levels), "bytes": len(out)}


def write_dxt1(rgb: np.ndarray, path: str | Path) -> dict:
    return _write(path, rgb, "DXT1")


def write_dxt5(rgba: np.ndarray, path: str | Path) -> dict:
    return _write(path, rgba, "DXT5")


def write_bgra(rgba: np.ndarray, path: str | Path) -> dict:
    return _write(path, rgba, "BGRA")
