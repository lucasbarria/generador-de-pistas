"""Etapa B — análisis programático de fotos candidatas a textura de pasto seco.

Este modelo no puede ver imágenes: la selección se hace con estadísticas de
color (familias cromáticas del coiron_palette_v3), nitidez y exclusión de cielo,
sobre la región de suelo de cada foto. El inventario (INVENTARIO_FOTOS.md)
aporta la descripción de cada toma. La revisión visual final la hace Claude
sobre las hojas de contacto.

Solo lee fotos de presets/pisos/ripio_rio_grande/fotos_referencia/ y escribe
el JSON de análisis dentro de tools/texturas/20261123_etapaB/.
"""
from __future__ import annotations

import json
from pathlib import Path

import cv2
import numpy as np

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
FOTOS = ROOT / "presets" / "pisos" / "ripio_rio_grande" / "fotos_referencia"
OUT = Path(__file__).resolve().parent / "analisis_fotos_pasto.json"

# Candidatas según INVENTARIO_FOTOS.md (vegetación / transiciones / suelo).
CANDIDATAS = [
    "IMG_6872.jpg", "IMG_6887.jpg", "IMG_6891.jpg", "IMG_6894.jpg",
    "IMG_6897.jpg", "IMG_6903.jpg", "IMG_6904.jpg", "IMG_6880.jpg",
    "IMG_6881.jpg", "IMG_6896.jpg",
]


def familias(rgb: np.ndarray) -> dict:
    r, g, b = rgb[:, 0], rgb[:, 1], rgb[:, 2]
    sat = rgb.max(axis=1) - rgb.min(axis=1)
    lum = rgb.mean(axis=1)
    base = (g >= r * 0.92) & (b >= r * 0.70) & (b >= g * 0.78) & \
           (lum > 0.16) & (lum < 0.47) & (sat < 0.24)
    oro = (r > g * 1.03) & (g > b * 1.08) & (sat > 0.20) & (sat < 0.58) & \
          (lum > 0.40) & (lum < 0.82)
    ocre = (r > g * 1.02) & (g > b * 1.03) & (sat > 0.26) & (sat < 0.62) & \
           (lum > 0.27) & (lum < 0.62)
    cielo = (b > r * 1.05) & (b > g * 1.02) & (lum > 0.55) & (sat < 0.30)
    n = len(rgb)
    return {
        "base_verde_gris_pct": round(float(base.mean()) * 100, 1),
        "pajizo_dorado_pct": round(float(oro.mean()) * 100, 1),
        "ocre_pct": round(float(ocre.mean()) * 100, 1),
        "vegetacion_seca_pct": round(float((oro | ocre).mean()) * 100, 1),
        "cielo_pct": round(float(cielo.mean()) * 100, 1),
        "n_px": n,
    }


def main() -> None:
    filas = []
    for nombre in CANDIDATAS:
        p = FOTOS / nombre
        if not p.exists():
            continue
        im = cv2.imread(str(p))
        rgb = cv2.cvtColor(im, cv2.COLOR_BGR2RGB)
        h, w = rgb.shape[:2]
        # Región de suelo: 55 % inferior (las tomas de transición tienen cielo arriba).
        suelo = rgb[int(h * 0.45):, :, :]
        small = cv2.resize(suelo, (512, 512), interpolation=cv2.INTER_AREA)
        px = small.reshape(-1, 3).astype(np.float32) / 255
        fam = familias(px)
        gray = cv2.cvtColor(small, cv2.COLOR_RGB2GRAY)
        nitidez = float(cv2.Laplacian(gray, cv2.CV_64F).var())
        mean = px.mean(axis=0)
        filas.append({
            "archivo": nombre, "resolucion": [w, h],
            "region": "45-100% inferior",
            "nitidez_laplaciano": round(nitidez, 1),
            "color_medio_rgb": [round(float(v) * 255, 1) for v in mean],
            **fam,
        })
    filas.sort(key=lambda f: f["vegetacion_seca_pct"], reverse=True)
    data = {
        "metodo": "familias cromáticas de coiron_palette_v3 sobre el 55% inferior; "
                  "nitidez Laplaciano; cielo = B>R, B>G, lum>0.55, sat<0.30",
        "nota": "selección programática (el modelo no ve imágenes); revisión visual de Claude pendiente",
        "candidatas": filas,
    }
    if OUT.exists():
        raise FileExistsError(OUT)
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(filas, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()