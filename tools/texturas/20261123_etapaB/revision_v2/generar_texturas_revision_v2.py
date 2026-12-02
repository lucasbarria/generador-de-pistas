"""Revisión v2 — texturas nuevas para los modelos corregidos.

Colores de categoría tomados de fotos propias del Parque Nacional (índice de
Claude) y de la tabla de revisión. El RGB exacto de los colores de señalización
se declara como SUPUESTO de diseño: este modelo no ve imágenes y NO midió
longitudes ni colors exactos. El hormigón usa la mediana muestreada de
IMG_6973 + IMG_7046, con varianza baja a propósito (el v1 parecía camuflaje).

Escribe solo en assets_fuente/texturas_fotos/20261123_etapaB/revision_v2/texturas_v2/.
No sobrescribe nada.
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
TOOLS = AQUI.parents[1]
sys.path.insert(0, str(TOOLS))
from pbr_pipeline import sha256_file, _wrap_gaussian
from dds_writer import write_dxt1, write_bgra

OUT = ROOT / "assets_fuente" / "texturas_fotos" / "20261123_etapaB" / "revision_v2" / "texturas_v2"
SIZE = 512
SEED = 20261123
ANALISIS = json.loads((AQUI / "analisis_fotos_revision_v2.json").read_text(encoding="utf-8"))


def nuevo(p: Path) -> Path:
    if p.exists():
        raise FileExistsError(f"No se sobrescribe: {p}")
    p.parent.mkdir(parents=True, exist_ok=True)
    return p


def ruido(seed: int, sigma: float) -> np.ndarray:
    r = np.random.default_rng(seed)
    return _wrap_gaussian(r.random((SIZE, SIZE), dtype=np.float32), sigma)


def generar(nombre: str, rgb: list[float], tipo: str, semilla: int) -> dict:
    n = ruido(semilla, 18)
    x = np.linspace(0, 1, SIZE, dtype=np.float32)[None, :]
    y = np.linspace(0, 1, SIZE, dtype=np.float32)[:, None]
    base = np.array(rgb, np.float32) / 255

    if tipo == "chapa":
        corr = np.cos(x * 14 * 2 * np.pi)
        light = 0.88 + 0.16 * corr
        h = np.broadcast_to(0.5 + 0.28 * corr, (SIZE, SIZE)).copy()
        alb = base[None, None, :] * light[:, :, None] + (n[:, :, None] - 0.5) * 0.02
    elif tipo == "hormigon":
        # Gris uniforme: varianza BAJA (el fallo v1 fue alto contraste).
        h = 0.5 + 0.10 * ruido(semilla + 1, 5) + 0.04 * n
        alb = base[None, None, :] * (0.96 + 0.05 * h[:, :, None])
    elif tipo == "madera":
        veta = 0.5 + 0.5 * np.sin((x * 22 + 0.4 * np.sin(y * 6) + 0.12 * n) * 2 * np.pi)
        h = 0.45 + 0.18 * veta + 0.05 * n
        alb = base[None, None, :] * (0.78 + 0.30 * veta[:, :, None])
    else:  # pintura metálica (rojo, naranja, blanco, tierra)
        h = 0.5 + 0.09 * ruido(semilla + 2, 6) + 0.03 * n
        alb = np.broadcast_to(base, (SIZE, SIZE, 3)).copy() * (0.94 + 0.09 * h[:, :, None])

    alb = np.clip(alb, 0, 1)
    h = np.clip(h, 0, 1)
    sx, sy = cv2.Sobel(h, cv2.CV_32F, 1, 0, ksize=3), cv2.Sobel(h, cv2.CV_32F, 0, 1, ksize=3)
    nx, ny, nz = -sx * 3.5, sy * 3.5, np.ones_like(sx)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    nor = np.stack([nx / ln, ny / ln, nz / ln], axis=2) * 0.5 + 0.5
    ao = np.clip(1.0 - np.clip(_wrap_gaussian(h, 16) - h, 0, 1) * 1.1, 0.65, 1)
    rough = np.clip((0.55 if tipo in ("chapa", "pintura") else 0.86) + 0.10 * (1 - h), 0.45, 0.95)
    orm = np.stack([ao, rough, h], axis=2)

    salida = {"nombre": nombre, "rgb": rgb, "tipo": tipo, "archivos": {}}
    for mapa, arr, fmt in [("albedo", alb, "dxt1"), ("normal", nor, "dxt1"), ("orm", orm, "bgra")]:
        png = OUT / f"obj_v2_{nombre}_{mapa}.png"
        dds = OUT / f"obj_v2_{nombre}_{mapa}.dds"
        u8 = (np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)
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
        raise FileExistsError(f"Salida existente: {OUT}")
    OUT.mkdir(parents=True, exist_ok=True)
    pal = ANALISIS["paletas"]
    definiciones = [
        ("hormigon_gris", pal["hormigon_gris"]["rgb"], "hormigon", 1,
         "COLOR MUESTRADO: mediana de píxeles grises de IMG_6973 e IMG_7046 (índice: cabezal y marco).",
         ["IMG_6973", "IMG_7046"]),
        ("baranda_naranja", [225, 110, 35], "pintura", 2,
         "Categoría naranja declarada por IMG_7048 e índice. RGB exacto SUPUESTO de diseño (no medido).",
         ["IMG_7048"]),
        ("reticulado_rojo", [180, 45, 40], "pintura", 3,
         "Categoría roja declarada por IMG_6985/6986/6989/6990. RGB exacto SUPUESTO de diseño (no medido).",
         ["IMG_6985", "IMG_6986", "IMG_6989", "IMG_6990"]),
        ("defensa_blanca", [235, 235, 230], "pintura", 4,
         "Blanco de las defensas rojo/blanco declarado en REVISIÓN_CLAUDE_ETAPAB_Y_D.md:23. RGB exacto SUPUESTO.",
         ["IMG_6985", "IMG_6986", "IMG_6989", "IMG_6990"]),
        ("chapa_galvanizada", pal["chapa_galvanizada"]["rgb"], "chapa", 5,
         "SUPUESTO: sin ID de foto de galpón en el índice; gris galvanizado permitido por revisión.",
         []),
        ("madera_tablero", [112, 88, 56], "madera", 6,
         "SUPUESTO: tablones declarados en IMG_6985/6986/6989/6990 e índice; tono propio del lote v1.",
         ["IMG_6985", "IMG_6986", "IMG_6989", "IMG_6990"]),
        ("tierra_rampa", [104, 98, 80], "pintura", 7,
         "SUPUESTO: terraplén de tierra declarado en IMG_6985/6986; tono propio del lote v1.",
         ["IMG_6985", "IMG_6986"]),
    ]
    regs = []
    for nombre, rgb, tipo, sem, clasif, fotos in definiciones:
        r = generar(nombre, rgb, tipo, SEED + sem * 97)
        r["clasificacion_color"] = clasif
        r["fotos_citadas"] = fotos
        regs.append(r)
    frag = {
        "id": "texturas_revision_v2",
        "metodo": "ruido determinista + mediana de color de fotos propias; sin assets de terceros",
        "semilla": SEED,
        "resolucion": [SIZE, SIZE],
        "convencion_dds": "DXT1 albedo/normal; BGRA sin comprimir ORM (R=AO, G=rugosidad, B=altura relativa)",
        "advertencia": "Este modelo no ve imágenes: los colores de categoría se citan de fotos/revisión; "
                       "el RGB exacto de señalización y todas las cotas siguen siendo SUPUESTO.",
        "analisis_fotos": str(AQUI / "analisis_fotos_revision_v2.json"),
        "texturas": regs,
        "licencia": "propia — Lucas Barria (scripts del proyecto; fotos propias; sin descargas)",
    }
    (AQUI / "frag_texturas_revision_v2.json").write_text(
        json.dumps(frag, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"texturas": len(regs),
                      "hormigon": regs[0]["rgb"], "naranja": regs[1]["rgb"],
                      "rojo": regs[2]["rgb"]}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
