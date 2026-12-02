"""Etapa B / E4 — texturas propias y procedurales para los modelos de Blender.

Nada descargado: se generan con numpy/PIL a partir de ruido determinista y
paletas declaradas. El tono de tierra/manchas se muestrea de fotos propias de
Lucas (IMG_6887/6891/6872, ya usadas en coiron_palette_v4.json); madera,
hormigón, chapa y acero son supuestos de diseño documentados (sin foto
verificable de esos materiales en el inventario). Textos genéricos sin marcas.

Escribe PNG + DDS con la convención del repo (DXT1 color/normal/altura,
BGRA ORM) en assets_fuente/texturas_fotos/20261123_etapaB/texturas_objetos/.
No sobrescribe nada.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

TOOLS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(TOOLS))
from pbr_pipeline import sha256_file, _wrap_gaussian
from dds_writer import write_dxt1, write_bgra

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
AQUI = Path(__file__).resolve().parent
OUT = ROOT / "assets_fuente" / "texturas_fotos" / "20261123_etapaB" / "texturas_objetos"
FOTOS = ROOT / "presets" / "pisos" / "ripio_rio_grande" / "fotos_referencia"
SEED = 20261123
SIZE = 512


def nuevo(p: Path) -> Path:
    if p.exists():
        raise FileExistsError(f"No se sobrescribe: {p}")
    p.parent.mkdir(parents=True, exist_ok=True)
    return p


def rng2d(shape, sigma, seed):
    r = np.random.default_rng(seed)
    a = r.random(shape, dtype=np.float32)
    return _wrap_gaussian(a, sigma)


def tono_suelo() -> list[float]:
    """Color medio del suelo de fotos propias (para manchas y tierras)."""
    cols = []
    for name in ["IMG_6887.jpg", "IMG_6891.jpg", "IMG_6872.jpg"]:
        im = cv2.imread(str(FOTOS / name))
        if im is None:
            continue
        rgb = cv2.cvtColor(im, cv2.COLOR_BGR2RGB).astype(np.float32) / 255
        h = rgb.shape[0]
        cols.append(rgb[int(h * 0.6):].reshape(-1, 3).mean(axis=0))
    return [round(float(v), 3) for v in np.mean(cols, axis=0)]


def ruido_fbm(seed, octavos=4, base=96):
    out = np.zeros((SIZE, SIZE), np.float32)
    amp = 1.0
    for i in range(octavos):
        out += amp * (rng2d((SIZE, SIZE), base / (2 ** i), seed + i * 31) - 0.5)
        amp *= 0.55
    return out / max(1e-6, out.std())


def textura(tipo: str, suelo: list[float]) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Devuelve albedo, normal (OpenGL) y ORM en [0,1]."""
    # hash() de str es aleatorio entre procesos: semilla determinista propia.
    semilla = SEED + sum(ord(c) * (i + 1) for i, c in enumerate(tipo))
    n = ruido_fbm(semilla)
    x = np.linspace(0, 1, SIZE, dtype=np.float32)[None, :]
    y = np.linspace(0, 1, SIZE, dtype=np.float32)[:, None]

    if tipo == "madera":
        # Veta longitudinal con ondulación de baja frecuencia.
        veta = np.sin((x * 26 + 0.55 * np.sin(y * 7.3) + 0.18 * n) * 2 * np.pi)
        grano = 0.5 + 0.5 * veta
        base = np.array([0.36, 0.28, 0.19], np.float32)
        claro = np.array([0.53, 0.43, 0.29], np.float32)
        albedo = base[None, None, :] + (claro - base)[None, None, :] * grano[:, :, None]
        albedo += (n[:, :, None] * 0.028)
        tallo = 0.55 + 0.25 * np.abs(veta) + 0.10 * n
    elif tipo == "hormigon":
        mancha = np.clip(rng2d((SIZE, SIZE), 38, SEED + 7) * 1.6 - 0.25, 0, 1)
        grano = np.clip(0.5 + 0.35 * n, 0, 1)
        base = np.array([0.62, 0.61, 0.56], np.float32)
        sucio = np.array(suelo, np.float32)
        albedo = base[None, None, :] * grano[:, :, None] + sucio[None, None, :] * mancha[:, :, None] * 0.28
        albedo = np.clip(albedo, 0.18, 0.88)
        tallo = 0.5 + 0.35 * n
    elif tipo == "chapa":
        # Acanalado sinusoidal (chapa 25): 12 canales por textura.
        corr = np.cos(x * 12 * 2 * np.pi)
        sombra = 0.72 + 0.22 * corr
        oxid = np.clip(rng2d((SIZE, SIZE), 22, SEED + 11) * 1.8 - 0.45, 0, 1)
        oxid *= np.clip(y * 1.3, 0, 1)  # más óxido abajo
        base = np.array([0.47, 0.50, 0.50], np.float32) * sombra[:, :, None]
        ox = np.array([0.38, 0.20, 0.12], np.float32)
        albedo = base * (1 - oxid[:, :, None] * 0.65) + ox[None, None, :] * oxid[:, :, None] * 0.55
        # x tiene forma (1, SIZE): difundir a 2D antes de derivar normal/ORM.
        tallo = np.broadcast_to(0.45 + 0.30 * np.abs(np.sin(x * 12 * 2 * np.pi)),
                                (SIZE, SIZE)).copy()
    elif tipo == "acero":
        grano = np.clip(0.55 + 0.22 * n, 0, 1)
        oxid = np.clip(rng2d((SIZE, SIZE), 30, SEED + 13) * 1.5 - 0.4, 0, 1)
        base = np.array([0.36, 0.39, 0.40], np.float32) * grano[:, :, None]
        ox = np.array([0.34, 0.19, 0.11], np.float32)
        albedo = base * (1 - oxid[:, :, None] * 0.5) + ox[None, None, :] * oxid[:, :, None] * 0.5
        tallo = 0.52 + 0.25 * n
    elif tipo == "piedra":
        grano = np.clip(0.5 + 0.30 * n, 0, 1)
        base = np.array([0.55, 0.54, 0.49], np.float32)
        sucio = np.array(suelo, np.float32)
        albedo = base[None, None, :] * grano[:, :, None] + sucio[None, None, :] * 0.12
        tallo = 0.5 + 0.30 * n
    else:
        raise ValueError(tipo)

    albedo = np.clip(albedo, 0, 1)
    h = np.clip(tallo, 0, 1)
    sx = cv2.Sobel(h, cv2.CV_32F, 1, 0, ksize=3)
    sy = cv2.Sobel(h, cv2.CV_32F, 0, 1, ksize=3)
    nx, ny, nz = -sx * 4.0, sy * 4.0, np.ones_like(sx)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    normal = np.stack([nx / ln, ny / ln, nz / ln], axis=2) * 0.5 + 0.5
    ao = np.clip(1.0 - np.clip(_wrap_gaussian(h, 20) - h, 0, 1) * 1.4, 0.55, 1)
    rough = np.clip(0.78 + 0.15 * (1 - h), 0.6, 0.95)
    orm = np.stack([ao, rough, h], axis=2)
    return albedo, normal, orm


def texto_canvas(fondo, lineas, font_size=64):
    im = Image.new("RGB", (SIZE, SIZE), tuple(int(v * 255) for v in fondo))
    d = ImageDraw.Draw(im)
    try:
        f = ImageFont.truetype("C:\\Windows\\Fonts\\arialbd.ttf", font_size)
        f2 = ImageFont.truetype("C:\\Windows\\Fonts\\arial.ttf", font_size // 2)
    except OSError:
        f = ImageFont.load_default()
        f2 = f
    y = SIZE // 2 - (len(lineas) * font_size) // 2
    for i, (txt, small) in enumerate(lineas):
        font = f2 if small else f
        w = d.textlength(txt, font=font)
        d.text(((SIZE - w) / 2, y + i * font_size), txt, fill=(22, 22, 20), font=font)
    return np.asarray(im, np.float32) / 255


def main() -> None:
    if OUT.exists() and any(OUT.iterdir()):
        raise FileExistsError(f"Salida existente: {OUT}")
    OUT.mkdir(parents=True, exist_ok=True)
    suelo = tono_suelo()
    registro = []
    tipos = ["madera", "hormigon", "chapa", "acero", "piedra"]

    for tipo in tipos:
        alb, nor, orm = textura(tipo, suelo)
        for nombre, arr, fmt in [("albedo", alb, "dxt1"), ("normal", nor, "dxt1"), ("orm", orm, "bgra")]:
            png = OUT / f"obj_{tipo}_{nombre}.png"
            dds = OUT / f"obj_{tipo}_{nombre}.dds"
            u8 = (np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)
            Image.fromarray(u8).save(nuevo(png))
            if fmt == "bgra":
                info = write_bgra(np.dstack([u8, np.full(u8.shape[:2], 255, np.uint8)]), nuevo(dds))
            else:
                info = write_dxt1(u8, nuevo(dds))
            registro.append({"nombre": f"obj_{tipo}_{nombre}", "png": str(png),
                             "sha256_png": sha256_file(png), "dds": str(dds),
                             "sha256_dds": sha256_file(dds), "formato": fmt,
                             "resolucion": [SIZE, SIZE], "info": info})

    # Cartel de ripio: texto genérico, sin marcas registradas.
    cartel = texto_canvas((0.88, 0.80, 0.24), [("RIPIO", False), ("CAMINO DE RIPIO", True), ("DESPACIO", True)])
    # Mojón: hormigón claro con número de km pintado.
    mbase, _, _ = textura("hormigon", suelo)
    mojon = np.asarray(Image.fromarray((mbase * 255).astype(np.uint8)).convert("RGB"), np.float32) / 255
    d = ImageDraw.Draw(Image.fromarray((mojon * 255).astype(np.uint8)))
    try:
        f = ImageFont.truetype("C:\\Windows\\Fonts\\arialbd.ttf", 96)
    except OSError:
        f = ImageFont.load_default()
    img = Image.fromarray((mojon * 255).astype(np.uint8))
    d = ImageDraw.Draw(img)
    d.text((90, 190), "KM 12", fill=(24, 26, 24), font=f)
    d.text((150, 300), "RIO GRANDE", fill=(24, 26, 24), font=ImageFont.load_default())
    mojon = np.asarray(img, np.float32) / 255
    for name, arr in [("cartel_ripio", cartel), ("mojon_km", mojon)]:
        png = OUT / f"obj_{name}_albedo.png"
        dds = OUT / f"obj_{name}_albedo.dds"
        u8 = (np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)
        Image.fromarray(u8).save(nuevo(png))
        info = write_dxt1(u8, nuevo(dds))
        registro.append({"nombre": f"obj_{name}_albedo", "png": str(png),
                         "sha256_png": sha256_file(png), "dds": str(dds),
                         "sha256_dds": sha256_file(dds), "formato": "dxt1",
                         "resolucion": [SIZE, SIZE], "info": info})

    frag = {
        "origen": "procedural (ruido determinista + paletas declaradas); textos genéricos dibujados con fuentes de Windows",
        "semilla": SEED,
        "color_tierra_muestreado_de_fotos_propias": suelo,
        "fotos_referencia": ["IMG_6887.jpg", "IMG_6891.jpg", "IMG_6872.jpg"],
        "supuestos": "madera/hormigón/chapa/acero/piedra: colores base supuestos de diseño, SIN foto verificable en el inventario (declarado, no medido)",
        "textos": "RIPIO / CAMINO DE RIPIO / DESPACIO / KM 12 / RIO GRANDE — genéricos, sin marcas registradas",
        "convencion_dds": "DXT1 albedo y normal; BGRA sin comprimir ORM (R=AO, G=rugosidad, B=altura relativa)",
        "archivos": registro,
        "licencia": "propia — Lucas Barria (generadas por script del proyecto, sin assets de terceros)",
    }
    (AQUI / "frag_texturas_objetos.json").write_text(
        json.dumps(frag, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"texturas": len(registro), "suelo_rgb": suelo}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()