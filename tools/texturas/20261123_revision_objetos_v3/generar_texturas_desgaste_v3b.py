"""Revisión v3 de objetos — texturas con desgaste/AO y parche FOTOGRÁFICO propio.

Novedad frente a `20261123_objetos_final/texturas` (albedos casi planos):
el albedo se construye a partir de un recorte real de una foto propia de Lucas,
elegido programáticamente por densidad de color (sin inspección visual),
normalizado al color mediano medido y con desgaste/AO determinista encima.

Escribe SOLO en
assets_fuente/texturas_fotos/20261123_revision_objetos_v3/texturas/.
No sobrescribe nada. Licencia: propia — Lucas Barria.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "tools" / "texturas"))
from pbr_pipeline import sha256_file, _wrap_gaussian  # noqa: E402
from dds_writer import write_dxt1, write_bgra  # noqa: E402

FOTOS = ROOT / "assets_fuente" / "texturas_fotos" / "20261123_revision_objetos_v3" / "fotos_png"
OUT = ROOT / "assets_fuente" / "texturas_fotos" / "20261123_revision_objetos_v3" / "texturas_v3b"
REG = AQUI / "frag_texturas_v3b.json"
SIZE, SEED = 512, 20261123

# nombre -> (RGB objetivo, fotos, tolerancia, tipo, intensidad desgaste, clasificación, nota)
DEFS = {
    "hormigon_manchado": ([164, 162, 157], ["IMG_6973", "IMG_7046"], 42, "concreto", 0.85,
        "COLOR MUESTRADO + FOTO", "Hormigón de 6973/7046 con manchas de agua y poros."),
    "hormigon_cabezal": ([158, 156, 148], ["IMG_6973"], 42, "concreto", 1.0,
        "COLOR MUESTRADO + FOTO", "Cabezal de alcantarilla: mismo hormigón, más suciedad de talud."),
    "madera_gris": ([140, 134, 119], ["IMG_6989", "IMG_6990", "IMG_6985", "IMG_6986"], 58, "madera", 0.9,
        "COLOR MUESTRADO + FOTO", "Tableros Bailey gris gastado por sol (revisión: no marrón rojizo uniforme)."),
    "acero_oxido": ([126, 131, 130], ["IMG_7045", "IMG_7047"], 46, "metal", 0.8,
        "COLOR MUESTRADO + FOTO", "Caños metálicos del guardaganado con brillo y óxido."),
    "chapa_oxido": ([150, 154, 153], ["IMG_7045", "IMG_7047", "IMG_6989"], 50, "metal", 1.0,
        "FOTO PARCIAL", "Sin foto propia de galpón: gris de estructuras metálicas propias + óxido de Bailey."),
    "rojo_desgastado": ([178, 52, 43], ["IMG_6985", "IMG_6986", "IMG_6989", "IMG_6990"], 62, "pintura", 0.9,
        "COLOR MUESTRADO + FOTO", "Reticulado Bailey: rojo con pintura gastada y tierra."),
    "naranja_desgastado": ([220, 105, 35], ["IMG_7048", "IMG_6998", "IMG_6999", "IMG_7001"], 68, "pintura", 0.85,
        "CATEGORÍA FOTOGRÁFICA", "RGB exacto SUPUESTO; parche y desgaste de barandas/guardarraíles propios."),
    "blanco_desgastado": ([235, 234, 228], ["IMG_6985", "IMG_6986", "IMG_6989", "IMG_6990"], 60, "pintura", 0.8,
        "CATEGORÍA FOTOGRÁFICA", "Defensas rojo/blanco de las entradas Bailey; RGB exacto SUPUESTO."),
    "amarillo_6997": ([226, 186, 48], ["IMG_6997"], 70, "pintura", 0.7,
        "FOTO DIRECTA", "Cartel vial amarillo de IMG_6997 (por fin convertida en este lote)."),
    "tierra_talud": ([110, 102, 82], ["IMG_6973", "IMG_7045"], 55, "tierra", 0.9,
        "COLOR MUESTRADO + FOTO", "Talud y terraplén junto al cabezal."),
    "alambre_oxido": ([78, 74, 66], ["IMG_7045", "IMG_7047"], 46, "metal", 0.8,
        "COLOR MUESTRADO + FOTO", "Alambre de las fotos de guardaganado."),
    "boca_oscura": ([42, 40, 35], ["IMG_6973"], 34, "oscuro", 0.5,
        "COLOR MUESTRADO + FOTO", "Interior de la boca de IMG_6973; NO es un rectángulo negro plano."),
    "placa_mojon": ([232, 231, 222], ["IMG_7046"], 42, "pintura", 0.5,
        "FOTO PARCIAL + TEXTO PROCEDURAL", "Placa clara con 'KM 12' dibujado localmente (sin fuente de terceros)."),
}


def nuevo(p: Path) -> Path:
    if p.exists():
        raise FileExistsError(f"No se sobrescribe: {p}")
    p.parent.mkdir(parents=True, exist_ok=True)
    return p


def _candidato(img: np.ndarray, target: np.ndarray, tol: float, modo: str, rng: np.random.Generator):
    """Devuelve (recorte RGB, mediana del recorte, desviación) del mejor parche."""
    h, w = img.shape[:2]
    _small = cv2.resize(img, (min(300, w), min(400, h)), interpolation=cv2.INTER_AREA)
    sh, sw = _small.shape[:2]
    if modo == "oscuro":
        lum = cv2.cvtColor(_small, cv2.COLOR_RGB2GRAY).astype(np.float32)
        mask = (lum < 95).astype(np.float32)
    else:
        dist = np.max(np.abs(_small.astype(np.float32) - target[None, None, :]), axis=2)
        mask = (dist < tol).astype(np.float32)
    if mask.sum() < 40:
        return None
    win = max(36, min(sw, sh) // 4)
    integ = cv2.integral(mask)
    area = lambda y0, x0, y1, x1: (integ[y1, x1] - integ[y0, x1] -
                                   integ[y1, x0] + integ[y0, x0])
    mejor, mejor_score = None, -1.0
    for _ in range(220):
        y0 = int(rng.integers(0, max(1, sh - win)))
        x0 = int(rng.integers(0, max(1, sw - win)))
        y1, x1 = min(sh, y0 + win), min(sw, x0 + win)
        dens = area(y0, x0, y1, x1) / max(1, (y1 - y0) * (x1 - x0))
        yy0, xx0 = y0 / sh, x0 / sw
        # Se prefieren parches interiores (evita esquinas con cielo/marca de agua).
        centro = 1.0 - min(1.0, abs(yy0 - 0.4) + abs(xx0 - 0.35))
        score = dens + 0.06 * centro
        if score > mejor_score:
            mejor_score, mejor = score, (y0, x0, y1, x1)
    if mejor is None:
        return None
    y0, x0, y1, x1 = mejor
    sx, sy = w / sw, h / sh
    xa, xb = int(x0 * sx), int(x1 * sx)
    ya, yb = int(y0 * sy), int(y1 * sy)
    lado = min(xb - xa, yb - ya)
    if lado < 60:
        return None
    cx, cy = (xa + xb) // 2, (ya + yb) // 2
    x0, y0 = max(0, cx - lado // 2), max(0, cy - lado // 2)
    crop = img[y0:min(h, y0 + lado), x0:min(w, x0 + lado)]
    if crop.shape[0] < 60 or crop.shape[1] < 60:
        return None
    return crop


def _tile(crop: np.ndarray) -> np.ndarray:
    a = crop
    b = np.concatenate([a, a[:, ::-1]], axis=1)
    m = np.concatenate([b, b[::-1, :]], axis=0)
    if m.shape[0] < SIZE or m.shape[1] < SIZE:
        m = np.tile(m, (int(np.ceil(SIZE / m.shape[0])), int(np.ceil(SIZE / m.shape[1])), 1))
    return m[:SIZE, :SIZE].astype(np.float32)


def _texto_placa(alb: np.ndarray) -> np.ndarray:
    """KM 12 con PIL (fuentes del sistema, sin asset de terceros embebido)."""
    from PIL import ImageDraw, ImageFont
    im = Image.fromarray(np.clip(alb, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    try:
        f = ImageFont.truetype("C:\\Windows\\Fonts\\arialbd.ttf", 150)
        fs = ImageFont.truetype("C:\\Windows\\Fonts\\arialbd.ttf", 62)
    except OSError:
        f = fs = ImageFont.load_default()
    d.text((128, 150), "KM 12", fill=(36, 36, 34), font=f, stroke_width=2,
           stroke_fill=(230, 228, 218))
    d.text((186, 315), "RIO GRANDE", fill=(52, 50, 46), font=fs)
    return np.asarray(im).astype(np.float32)


def generar(nombre: str, cfg: tuple, semilla: int) -> dict:
    target, ids, tol, tipo, desgaste, clasif, nota = cfg
    target = np.asarray(target, np.float32)
    rng = np.random.default_rng(semilla)
    mejor, mejor_dens = None, -1
    usadas = []
    for idf in ids:
        p = FOTOS / f"{idf}.png"
        if not p.is_file():
            raise FileNotFoundError(f"Falta copia PNG: {p}")
        img = np.asarray(Image.open(p).convert("RGB"))
        c = _candidato(img, target, tol, "oscuro" if tipo == "oscuro" else "color", rng)
        usadas.append(idf)
        if c is not None:
            dens = float(np.mean(np.max(np.abs(c.astype(np.float32) - target), axis=2) < tol))
            if dens > mejor_dens:
                mejor_dens, mejor = dens, c
    if mejor is None:
        raise RuntimeError(f"No se encontró parche fotográfico para {nombre}")
    base = _tile(mejor)
    # Normalización iterativa al color medido: conserva el detalle fotográfico
    # pero evita que un parche con tierra/sombra arrastre el material al marrón.
    alb = base.copy()
    for _ in range(3):
        med = np.median(alb.reshape(-1, 3), axis=0) + 1e-3
        gan = np.clip(target / med, 0.45, 2.4)
        alb *= (0.9 * gan[None, None, :] + 0.1)
        alb = alb * 0.96 + target[None, None, :] * 0.04

    x = np.linspace(0, 1, SIZE, dtype=np.float32)[None, :]
    y = np.linspace(0, 1, SIZE, dtype=np.float32)[:, None]
    n1 = _wrap_gaussian(rng.random((SIZE, SIZE), dtype=np.float32), 7)
    n2 = _wrap_gaussian(rng.random((SIZE, SIZE), dtype=np.float32), 28)
    n3 = _wrap_gaussian(rng.random((SIZE, SIZE), dtype=np.float32), 2)

    if tipo == "concreto":
        mancha = np.clip((n2 - 0.56) * 3.0, 0, 1)
        veta = np.clip((np.sin((x * 7 + 0.35 * n2) * 2 * np.pi) + 1) * 0.5, 0, 1)
        alb *= (1.0 - desgaste * (0.20 * mancha + 0.06 * veta * mancha))[:, :, None]
        poro = n3 < 0.045
        alb[poro] *= 0.80
    elif tipo == "madera":
        grano = 0.5 + 0.5 * np.sin((x * 19 + 0.55 * np.sin(y * 5) + 0.35 * n1) * 2 * np.pi)
        alb *= (0.86 + 0.20 * grano)[:, :, None]
        grieta = np.clip((n2 - 0.66) * 4, 0, 1)
        alb *= (1 - 0.32 * grieta)[:, :, None]
    elif tipo == "metal":
        oxido = np.clip((n2 - 0.55) * 3.2, 0, 1)
        tono_ox = np.array([126, 67, 38], np.float32)
        alb = alb * (1 - 0.45 * oxido)[:, :, None] + tono_ox[None, None, :] * (0.45 * oxido)[:, :, None]
        alb *= (0.92 + 0.14 * np.sin(x * 26 * 2 * np.pi))[:, :, None]
    elif tipo == "pintura":
        desc = np.clip((n2 - 0.62) * 4, 0, 1)
        alb *= (1 - 0.28 * desc)[:, :, None]
        chip = n3 < 0.02
        alb[chip] *= 0.62
    elif tipo == "tierra":
        grumo = np.clip((n2 - 0.5) * 2.6, 0, 1)
        alb *= (0.82 + 0.32 * grumo)[:, :, None]
    elif tipo == "oscuro":
        alb *= (0.88 + 0.16 * n1)[:, :, None]

    if nombre == "placa_mojon":
        alb = _texto_placa(alb)
    alb = np.clip(alb, 4, 252)

    lum = np.dot(alb, np.array([0.299, 0.587, 0.114], np.float32)) / 255
    h = np.clip(0.5 + (lum - np.median(lum)) * 0.9 + (n1 - 0.5) * 0.16, 0, 1)
    sx = cv2.Sobel(h, cv2.CV_32F, 1, 0, ksize=3)
    sy = cv2.Sobel(h, cv2.CV_32F, 0, 1, ksize=3)
    nx, ny, nz = -sx * 3.2, sy * 3.2, np.ones_like(sx)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    nor = np.stack([nx / ln, ny / ln, nz / ln], 2) * 0.5 + 0.5
    ao = np.clip(1.0 - np.clip(_wrap_gaussian(h, 14) - h, 0, 1) * 1.25, 0.55, 1)
    rough = np.clip((0.55 if tipo in ("metal", "pintura") else 0.88) + 0.13 * (1 - h), 0.42, 0.98)
    orm = np.stack([ao, rough, h], 2)

    salida = {"nombre": nombre, "rgb_objetivo": target.tolist(), "fotos": usadas,
              "parche_elegido": mejor.shape[:2], "densidad_color_parche": round(mejor_dens, 3),
              "clasificacion": clasif, "nota": nota, "archivos": {}}
    for mapa, arr, fmt in [("albedo", alb, "dxt1"), ("normal", nor, "dxt1"), ("orm", orm, "bgra")]:
        u8 = (np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8) if mapa != "albedo" else alb.astype(np.uint8)
        png = OUT / f"v3b_{nombre}_{mapa}.png"
        dds = OUT / f"v3b_{nombre}_{mapa}.dds"
        Image.fromarray(u8).save(nuevo(png))
        if fmt == "bgra":
            info = write_bgra(np.dstack([u8, np.full(u8.shape[:2], 255, np.uint8)]), nuevo(dds))
        else:
            info = write_dxt1(u8, nuevo(dds))
        salida["archivos"][mapa] = {"png": str(png), "sha256_png": sha256_file(png),
                                    "dds": str(dds), "sha256_dds": sha256_file(dds),
                                    "formato": fmt, "info": info}
    return salida


def main() -> None:
    if OUT.exists() and any(OUT.iterdir()):
        raise FileExistsError(f"Ya existe salida no vacía: {OUT}")
    if REG.exists():
        raise FileExistsError(f"No se sobrescribe: {REG}")
    OUT.mkdir(parents=True, exist_ok=True)
    regs = []
    for i, (nombre, cfg) in enumerate(DEFS.items(), start=1):
        regs.append(generar(nombre, cfg, SEED + i * 137))
        print(f"[texturas_v3] {nombre}", flush=True)
    frag = {
        "id": "texturas_revision_objetos_v3b",
        "metodo": "recorte fotográfico elegido por densidad de color en copias PNG de fotos propias "
                  "→ mosaico espejo 512² → normalización al color medido → desgaste/AO determinista",
        "resolucion": [SIZE, SIZE], "semilla": SEED,
        "convencion_dds": "DXT1 albedo/normal; BGRA sin comprimir ORM (R=AO, G=rugosidad, B=altura)",
        "limitacion_visual": "Este modelo NO puede ver imágenes: el recorte se eligió por métrica de color, "
                             "no por inspección. Claude debe revisar las hojas de contacto.",
        "licencia": "propia — Lucas Barria; sin assets de terceros ni fuentes externas",
        "texturas": regs,
    }
    REG.write_text(json.dumps(frag, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[texturas_v3] {len(regs)} materiales", flush=True)


if __name__ == "__main__":
    main()
