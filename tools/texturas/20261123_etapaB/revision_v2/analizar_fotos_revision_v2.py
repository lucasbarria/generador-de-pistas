"""Revisión v2 — muestreo programático de color en fotos propias del Parque Nacional.

Este modelo NO puede ver imágenes: solo estadísticas de píxel (no medición
lineal). Las fotos se leen con pillow-heif y no se modifican. Salida: un JSON
de paletas y observaciones, dentro de esta carpeta nueva.

Los ID de foto se citan tal cual aparecen en
assets_fuente/fotos_parque_nacional/INDICE_FOTOS_PARQUE_NACIONAL.md.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import cv2
import numpy as np

TOOLS = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(TOOLS))
from pbr_pipeline import load_heic, sha256_file

AQUI = Path(__file__).resolve().parent
FOTOS = Path("C:/Users/Lucas/generador-de-pistas/assets_fuente/fotos_parque_nacional/heic")
FOTOS_INTERES = ["IMG_6973.HEIC", "IMG_7046.HEIC", "IMG_7048.HEIC",
                 "IMG_6985.HEIC", "IMG_6986.HEIC", "IMG_6989.HEIC", "IMG_6990.HEIC",
                 "IMG_7045.HEIC", "IMG_7047.HEIC", "IMG_7044.HEIC"]


def rgb_de(nombre: str) -> np.ndarray:
    im, _ = load_heic(FOTOS / nombre)
    a = np.asarray(im)
    return cv2.resize(a, (768, 768), interpolation=cv2.INTER_AREA).astype(np.float32) / 255


def muestras(rgb: np.ndarray) -> dict:
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    sat = rgb.max(axis=2) - rgb.min(axis=2)
    lum = rgb.mean(axis=2)
    gris = (sat < 0.11) & (lum > 0.24) & (lum < 0.78) & (b <= r * 1.06)
    naranja = (r > g * 1.20) & (g > b * 1.10) & (sat > 0.18) & (lum > 0.28)
    rojo = (r > g * 1.32) & (r > b * 1.28) & (sat > 0.22) & (lum > 0.20)
    madera = (r > g * 1.04) & (g > b * 1.05) & (sat > 0.10) & (lum > 0.18) & (lum < 0.55)

    def stat(mask):
        px = rgb[mask]
        if len(px) < 50:
            return {"n": int(len(px)), "mediana_rgb": None}
        med = np.median(px[:: max(1, len(px) // 20000)], axis=0)
        return {"n": int(len(px)),
                "mediana_rgb": [round(float(v) * 255, 1) for v in med]}

    return {"gris": stat(gris), "naranja": stat(naranja),
            "rojo": stat(rojo), "madera": stat(madera)}


def main() -> None:
    datos = {"metodo": "mediana de píxeles por familia cromática en HEIC propios (768x768); "
                       "sin medición lineal; este modelo no ve imágenes",
             "advertencia": "Los colores son muestreados, NO verificados visualmente. "
                            "Las cotas NO se miden: se clasifican como SUPUESTO o DECLARADO por el índice/revisión.",
             "fotos": {}}
    for nombre in FOTOS_INTERES:
        p = FOTOS / nombre
        if not p.exists():
            continue
        datos["fotos"][nombre] = {
            "sha256": sha256_file(p),
            "resolucion": list(np.asarray(load_heic(p)[0]).shape[1::-1]),
            "colores": muestras(rgb_de(nombre)),
        }
    # Paletas consolidadas (medianas ponderadas por cantidad de píxeles de cada familia).
    def consolidar(familia, fotos):
        vals, pesos = [], []
        for f in fotos:
            s = datos["fotos"].get(f, {}).get("colores", {}).get(familia, {})
            if s.get("mediana_rgb") and s["n"] > 200:
                vals.append(s["mediana_rgb"])
                pesos.append(min(s["n"], 20000))
        if not vals:
            return None
        return [round(float(v), 1) for v in np.average(np.array(vals), axis=0, weights=pesos)]

    datos["paletas"] = {
        "hormigon_gris": {"rgb": consolidar("gris", ["IMG_6973.HEIC", "IMG_7046.HEIC"]),
                          "fotos": ["IMG_6973", "IMG_7046"],
                          "clasificacion": "COLOR MUESTRADO (no lineal)"},
        "baranda_naranja": {"rgb": consolidar("naranja", ["IMG_7048.HEIC"]),
                            "fotos": ["IMG_7048"],
                            "clasificacion": "COLOR MUESTRADO (no lineal)"},
        "reticulado_rojo": {"rgb": consolidar("rojo", ["IMG_6985.HEIC", "IMG_6986.HEIC",
                                                        "IMG_6989.HEIC", "IMG_6990.HEIC"]),
                            "fotos": ["IMG_6985", "IMG_6986", "IMG_6989", "IMG_6990"],
                            "clasificacion": "COLOR MUESTRADO (no lineal)"},
        "chapa_galvanizada": {"rgb": [150, 154, 153],
                              "fotos": [],
                              "clasificacion": "SUPUESTO (sin ID de foto de galpón en el índice; "
                                               "color permitido por REVISIÓN_CLAUDE_ETAPAB_Y_D.md:26)"},
    }
    (AQUI / "analisis_fotos_revision_v2.json").write_text(
        json.dumps(datos, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(datos["paletas"], ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
