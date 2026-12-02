"""Localiza el rectángulo del celular en IMG_6902 por luminancia + saturación.

Solo lectura de la foto; escribe el resultado en tools/texturas/20261123_piloto4/.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pbr_pipeline import crop_square, load_heic, to_arr

ORIGINALES = Path("C:/Users/Lucas/Downloads/RIO_GRANDE_ANALISIS/ORIGINALES")
OUT = Path(__file__).resolve().parent / "telefono_6902.json"


def main() -> None:
    im, _ = load_heic(ORIGINALES / "IMG_6902.HEIC")
    crop = to_arr(crop_square(im, 1.0))
    hsv = cv2.cvtColor((crop * 255).astype(np.uint8), cv2.COLOR_RGB2HSV)
    v = hsv[:, :, 2].astype(np.float32) / 255
    s = hsv[:, :, 1].astype(np.float32) / 255
    # Zona sospechosa detectada en la vista ASCII: x~29-39/64, y~33-51/64.
    x0, x1 = int(crop.shape[1] * 0.40), int(crop.shape[1] * 0.68)
    y0, y1 = int(crop.shape[0] * 0.45), int(crop.shape[0] * 0.87)
    region = ((v < 0.28) & (s > 0.22)).astype(np.uint8)
    region[:y0] = region[y1:] = 0
    region[:, :x0] = region[:, x1:] = 0
    region = cv2.morphologyEx(region, cv2.MORPH_CLOSE, np.ones((21, 21), np.uint8))
    region = cv2.morphologyEx(region, cv2.MORPH_OPEN, np.ones((9, 9), np.uint8))
    contours, _ = cv2.findContours(region, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    cands = []
    for c in contours:
        x, y, w, h = cv2.boundingRect(c)
        area = cv2.contourArea(c)
        if area < 3000:
            continue
        peri = cv2.arcLength(c, True)
        poly = cv2.approxPolyDP(c, 0.04 * peri, True)
        fill = area / max(1, w * h)
        cands.append({
            "bbox_xywh": [x, y, w, h],
            "area_px": int(area), "relleno": round(float(fill), 3),
            "lados_poligono": len(poly),
            "aspecto": round(w / h, 3),
            "v_medio": round(float(v[y:y + h, x:x + w].mean()), 3),
            "s_medio": round(float(s[y:y + h, x:x + w].mean()), 3),
        })
    cands.sort(key=lambda d: -d["area_px"])
    doc = {
        "foto": str(ORIGINALES / "IMG_6902.HEIC"),
        "recorte": {"lado_px": crop.shape[1], "origen": "crop_square(im,1.0) de 3024x4032"},
        "ventana_busqueda_xyxy": [x0, y0, x1, y1],
        "criterio": "V<0.28 y S>0.22, morfología close 21x21 / open 9x9, área>3000",
        "candidatos": cands[:10],
    }
    OUT.write_text(json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(doc, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
