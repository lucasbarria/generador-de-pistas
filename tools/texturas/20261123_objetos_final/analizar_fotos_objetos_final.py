"""objetos_final — análisis PROGRAMÁTICO de las fotos (sin visión por modelo).

Lee las copias PNG hechas por convertir_fotos_objetos_final.py. Extrae
estadísticas de color por familia cromática; NO extrae medidas lineales.
El EXIF de estas fotos no incluye focal (se verifica y se registra), por lo que
no hay base para una cota CALCULADA con IMG_7047.

Salida: tools/texturas/20261123_objetos_final/analisis_fotos.json
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
AQUI = Path(__file__).resolve().parent
PNG = ROOT / "assets_fuente" / "texturas_fotos" / "20261123_objetos_final" / "fotos_png"
CONV = json.loads((AQUI / "fotos_convertidas.json").read_text(encoding="utf-8"))
LADO = 900


def pix(idf: str) -> np.ndarray:
    im = Image.open(PNG / f"{idf}.png").convert("RGB")
    im.thumbnail((LADO, LADO), Image.Resampling.LANCZOS)
    return np.asarray(im, dtype=np.float32) / 255.0


def stat(rgb: np.ndarray, mask: np.ndarray) -> dict:
    px = rgb[mask]
    if len(px) < 40:
        return {"n": int(len(px)), "mediana_rgb": None}
    paso = max(1, len(px) // 20000)
    px = px[::paso]
    med = np.median(px, axis=0)
    q25, q75 = np.percentile(px, [25, 75], axis=0)
    return {"n": int(len(px)),
            "mediana_rgb": [round(float(v) * 255, 1) for v in med],
            "iqr_rgb": [round(float(v) * 255, 1) for v in (q75 - q25)]}


def familias(rgb: np.ndarray) -> dict:
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    sat = rgb.max(axis=2) - rgb.min(axis=2)
    lum = rgb.mean(axis=2)
    return {
        "gris": (sat < 0.10) & (lum > 0.25) & (lum < 0.80) & (b <= r * 1.06),
        "naranja": (r > g * 1.18) & (g > b * 1.08) & (sat > 0.16) & (lum > 0.28),
        "rojo": (r > g * 1.30) & (r > b * 1.25) & (sat > 0.20) & (lum > 0.18),
        "madera": (r > g * 1.04) & (g > b * 1.05) & (sat > 0.09) & (lum > 0.16) & (lum < 0.58),
        "verde": (g > r * 1.05) & (g > b * 1.02) & (lum > 0.15),
    }


def agg(datos: dict, familias_nom: list[str], fotos: list[str]) -> dict:
    vals, pesos = [], []
    for f in fotos:
        for fam in familias_nom:
            s = datos["fotos"].get(f, {}).get("colores", {}).get(fam, {})
            if s.get("mediana_rgb") and s["n"] > 150:
                vals.append(s["mediana_rgb"])
                pesos.append(min(s["n"], 20000))
    if not vals:
        return None
    return [round(float(v), 1) for v in np.average(np.array(vals), axis=0, weights=pesos)]


def main() -> None:
    out = {
        "metodo": "mediana de píxeles por familia cromática en copias PNG (lado <=900 px) "
                  "de fotos propias; sin medición lineal",
        "limitacion_visual": "Este modelo NO puede ver imágenes. La herramienta de lectura de "
                             "imágenes devolvió 'this model does not support image input' para el "
                             "montaje y para IMG_7047. Las copias PNG se generaron igual y quedan "
                             "disponibles para revisión humana; NO se declaró inspección visual.",
        "escala_7047": {
            "funda_declarada_mm": [149.5, 74.5],
            "fuente": "assets_fuente/fotos_parque_nacional/INDICE_FOTOS_PARQUE_NACIONAL.md:13",
            "exif_focal_presente": any("Focal" in k for k in
                                       CONV["fotos"]["IMG_7047"]["exif"]),
            "clasificacion": "SUPUESTO",
            "razon": "Sin visión de imagen y sin focal en EXIF; no se midieron píxeles de la funda "
                     "ni de los caños. No se inventa ninguna cota. Queda para revisión humana.",
        },
        "fotos": {},
    }
    for idf in CONV["fotos"]:
        rgb = pix(idf)
        out["fotos"][idf] = {"color": "COLOR MUESTRADO (no lineal)", "colores": {}}
        for nom, mask in familias(rgb).items():
            out["fotos"][idf]["colores"][nom] = stat(rgb, mask)

    out["paletas"] = {
        "hormigon_gris": {
            "rgb": agg(out, ["gris"], ["IMG_6973", "IMG_7046"]),
            "fotos": ["IMG_6973", "IMG_7046"],
            "clasificacion": "COLOR MUESTRADO (no lineal); cotas SUPUESTO"},
        "baranda_naranja": {
            "rgb": agg(out, ["naranja"], ["IMG_7048"]),
            "fotos": ["IMG_7048"],
            "clasificacion": "COLOR MUESTRADO (no lineal); RGB exacto con incertidumbre IQR"},
        "reticulado_rojo": {
            "rgb": agg(out, ["rojo"], ["IMG_6985", "IMG_6986", "IMG_6989", "IMG_6990"]),
            "fotos": ["IMG_6985", "IMG_6986", "IMG_6989", "IMG_6990"],
            "clasificacion": "COLOR MUESTRADO (no lineal)"},
        "madera": {
            "rgb": agg(out, ["madera"], ["IMG_6985", "IMG_6986", "IMG_6989", "IMG_6990"]),
            "fotos": ["IMG_6985", "IMG_6986", "IMG_6989", "IMG_6990"],
            "clasificacion": "COLOR MUESTRADO (no lineal)"},
        "pasto_verde": {
            "rgb": agg(out, ["verde"], ["IMG_6990", "IMG_7045", "IMG_7047"]),
            "fotos": ["IMG_6990", "IMG_7045", "IMG_7047"],
            "clasificacion": "COLOR MUESTRADO (no lineal)"},
        "chapa_galvanizada": {
            "rgb": [150, 154, 153], "fotos": [],
            "clasificacion": "SUPUESTO (sin ID de foto de galpón en el índice)"},
    }
    (AQUI / "analisis_fotos.json").write_text(
        json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(out["paletas"], ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
