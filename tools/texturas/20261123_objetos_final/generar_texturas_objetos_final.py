"""objetos_final — texturas PBR nuevas (PNG + DDS) para los 12 objetos.

Colores: base muestreada de fotos propias cuando es posible (ver analisis_fotos.json);
señalización con corrección de categoría declarada (RGB exacto SUPUESTO).
Escribe SOLO en assets_fuente/texturas_fotos/20261123_objetos_final/texturas/.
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
TOOLS = ROOT / "tools" / "texturas"
sys.path.insert(0, str(TOOLS))
from pbr_pipeline import sha256_file, _wrap_gaussian  # noqa: E402
from dds_writer import write_dxt1, write_bgra  # noqa: E402

OUT = ROOT / "assets_fuente" / "texturas_fotos" / "20261123_objetos_final" / "texturas"
ANALISIS = json.loads((AQUI / "analisis_fotos.json").read_text(encoding="utf-8"))
PAL = ANALISIS["paletas"]
SIZE, SEED = 512, 20261123


def nuevo(p: Path) -> Path:
    if p.exists():
        raise FileExistsError(f"No se sobrescribe: {p}")
    p.parent.mkdir(parents=True, exist_ok=True)
    return p


def ruido(seed: int, sigma: float) -> np.ndarray:
    r = np.random.default_rng(seed)
    return _wrap_gaussian(r.random((SIZE, SIZE), dtype=np.float32), sigma)


def generar(nombre: str, rgb: list[float], tipo: str, semilla: int) -> dict:
    n = ruido(semilla, 16)
    x = np.linspace(0, 1, SIZE, dtype=np.float32)[None, :]
    y = np.linspace(0, 1, SIZE, dtype=np.float32)[:, None]
    base = np.array(rgb, np.float32) / 255
    if tipo == "chapa":  # chapa acanalada: ondulación regular + veta metálica
        corr = np.cos(x * 14 * 2 * np.pi)
        h = np.broadcast_to(0.5 + 0.28 * corr, (SIZE, SIZE)).copy()
        alb = base[None, None, :] * (0.86 + 0.18 * corr[:, :, None]) + (n[:, :, None] - 0.5) * 0.02
    elif tipo == "hormigon":  # gris uniforme, varianza BAJA (sin camuflaje)
        h = 0.5 + 0.10 * ruido(semilla + 1, 5) + 0.04 * n
        alb = base[None, None, :] * (0.96 + 0.05 * h[:, :, None])
        # poros finitos
        poro = ruido(semilla + 7, 1.2) < 0.06
        alb[poro] *= 0.88
    elif tipo == "madera":
        veta = 0.5 + 0.5 * np.sin((x * 22 + 0.4 * np.sin(y * 6) + 0.12 * n) * 2 * np.pi)
        h = 0.45 + 0.18 * veta + 0.05 * n
        alb = base[None, None, :] * (0.78 + 0.30 * veta[:, :, None])
    elif tipo == "acero":
        h = 0.5 + 0.05 * ruido(semilla + 3, 3) + 0.03 * n
        alb = base[None, None, :] * (0.91 + 0.11 * h[:, :, None])
    else:  # pintura / señalización / tierra
        h = 0.5 + 0.09 * ruido(semilla + 2, 6) + 0.03 * n
        alb = np.broadcast_to(base, (SIZE, SIZE, 3)).copy() * (0.94 + 0.09 * h[:, :, None])

    alb, h = np.clip(alb, 0, 1), np.clip(h, 0, 1)
    sx, sy = cv2.Sobel(h, cv2.CV_32F, 1, 0, ksize=3), cv2.Sobel(h, cv2.CV_32F, 0, 1, ksize=3)
    nx, ny, nz = -sx * 3.5, sy * 3.5, np.ones_like(sx)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    nor = np.stack([nx / ln, ny / ln, nz / ln], axis=2) * 0.5 + 0.5
    ao = np.clip(1.0 - np.clip(_wrap_gaussian(h, 16) - h, 0, 1) * 1.1, 0.65, 1)
    rough = np.clip((0.55 if tipo in ("chapa", "pintura", "acero") else 0.88) + 0.08 * (1 - h), 0.45, 0.95)
    orm = np.stack([ao, rough, h], axis=2)

    salida = {"nombre": nombre, "rgb": rgb, "tipo": tipo, "archivos": {}}
    for mapa, arr, fmt in [("albedo", alb, "dxt1"), ("normal", nor, "dxt1"), ("orm", orm, "bgra")]:
        u8 = (np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)
        png = OUT / f"of_{nombre}_{mapa}.png"
        dds = OUT / f"of_{nombre}_{mapa}.dds"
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
    definiciones = [
        ("hormigon_gris", PAL["hormigon_gris"]["rgb"], "hormigon",
         "COLOR MUESTRADO de IMG_6973+IMG_7046; varianza baja, sin camuflaje", ["IMG_6973", "IMG_7046"]),
        ("baranda_naranja", [220, 105, 35], "pintura",
         "Categoría naranja de IMG_7048; RGB exacto SUPUESTO (la mediana programática "
         "queda sesgada por tierra: [133,100,81])", ["IMG_7048"]),
        ("reticulado_rojo", [178, 52, 43], "pintura",
         "Categoría roja de IMG_6985/6986/6989/6990; RGB exacto SUPUESTO "
         "(mediana programática [139,78,73])", ["IMG_6985", "IMG_6986", "IMG_6989", "IMG_6990"]),
        ("defensa_blanca", [235, 234, 228], "pintura",
         "Defensas rojo/blanco declaradas por revisión; RGB SUPUESTO",
         ["IMG_6985", "IMG_6986", "IMG_6989", "IMG_6990"]),
        ("madera_tablero", PAL["madera"]["rgb"], "madera",
         "COLOR MUESTRADO de tableros/fondos en fotos Bailey; veta procedural",
         ["IMG_6985", "IMG_6986", "IMG_6989", "IMG_6990"]),
        ("chapa_galvanizada", PAL["chapa_galvanizada"]["rgb"], "chapa",
         "SUPUESTO: sin ID de foto de galpón en el índice; gris permitido por revisión", []),
        ("tierra_rampa", [104, 98, 80], "pintura",
         "SUPUESTO: terraplén declarado en IMG_6985/6986", ["IMG_6985", "IMG_6986"]),
        ("acero_cano", [126, 131, 130], "acero",
         "SUPUESTO: caños metálicos de guardaganado (IMG_7045/7047), tono de acero",
         ["IMG_7045", "IMG_7047"]),
        ("alambre_oxidado", [70, 68, 62], "acero",
         "SUPUESTO: alambre de tranquera/postes, sin ID de foto alambrado", []),
        ("cartel_amarillo", [226, 186, 48], "pintura",
         "SUPUESTO: cartel vial amarillo declarado en índice IMG_6997 (no en este lote)",
         ["IMG_6997"]),
        ("mojon_placa", [232, 231, 222], "pintura",
         "SUPUESTO: placa clara de mojón; texto genérico KM 12", []),
    ]
    regs = []
    for i, (nombre, rgb, tipo, clasif, fotos) in enumerate(definiciones, start=1):
        r = generar(nombre, rgb, tipo, SEED + i * 97)
        r["clasificacion_color"] = clasif
        r["fotos_citadas"] = fotos
        regs.append(r)
    frag = {
        "id": "texturas_objetos_final",
        "metodo": "ruido determinista + colores muestreados/categorizados de fotos propias",
        "semilla": SEED, "resolucion": [SIZE, SIZE],
        "convencion_dds": "DXT1 albedo/normal; BGRA sin comprimir ORM (R=AO, G=rugosidad, B=altura)",
        "advertencia": ANALISIS["limitacion_visual"],
        "texturas": regs,
        "licencia": "propia — Lucas Barria; fotos propias; sin descargas",
    }
    (AQUI / "frag_texturas.json").write_text(
        json.dumps(frag, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"texturas": len(regs), "hormigon": regs[0]["rgb"]},
                     ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
