"""Diagnóstico de fotos de origen para el lote 20261123 (solo lectura).

Detecta candidatos a objetos extraños por luminancia/saturación y rectangularidad,
y los reporta en coordenadas de la foto original y del recorte cuadrado central.
No escribe nada fuera de tools/texturas/20261123_piloto4/.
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
OUT = Path(__file__).resolve().parent / "diagnostico_fotos.json"


def candidatos(rgb: np.ndarray, ratio: float) -> list[dict]:
    hsv = cv2.cvtColor((np.clip(rgb, 0, 1) * 255).astype(np.uint8), cv2.COLOR_RGB2HSV)
    v = hsv[:, :, 2].astype(np.float32) / 255
    s = hsv[:, :, 1].astype(np.float32) / 255
    mask = ((v < 0.32) & (s < 0.30)).astype(np.uint8)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    n, lab, stats, cents = cv2.connectedComponentsWithStats(mask, 8)
    out = []
    for i in range(1, n):
        x, y, w, h, area = stats[i]
        if area < 500:
            continue
        fill = area / max(1, w * h)
        per = cv2.contourArea(cv2.findContours((lab == i).astype(np.uint8),
                                               cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0][0])
        rect = per / max(1, w * h)
        out.append({
            "bbox_xywh": [int(x), int(y), int(w), int(h)],
            "area_px": int(area), "area_pct": round(100 * area / mask.size, 3),
            "relleno": round(float(fill), 3), "rectangularidad": round(float(rect), 3),
            "v_medio": round(float(v[lab == i].mean()), 3),
            "s_medio": round(float(s[lab == i].mean()), 3),
            "escala": ratio,
        })
    return sorted(out, key=lambda d: -d["area_px"])[:20]


def main() -> None:
    doc = {}
    for name in ("IMG_6880.HEIC", "IMG_6896.HEIC", "IMG_6902.HEIC"):
        im, exif = load_heic(ORIGINALES / name)
        arr = to_arr(im)
        crop = to_arr(crop_square(im, 1.0))
        ratio = arr.shape[1] / crop.shape[1]
        doc[name] = {
            "tamano": list(im.size),
            "exif": {k: exif.get(k) for k in ("DateTimeOriginal", "Model", "FocalLengthIn35mmFilm")},
            "recorte": {"lado": crop.shape[1], "escala_origen_a_recorte": round(ratio, 4)},
            "candidatos_origen": candidatos(arr, 1.0),
            "candidatos_recorte": candidatos(crop, ratio),
        }
    OUT.write_text(json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({
        "salida": str(OUT),
        "resumen": {k: {"tamano": v["tamano"],
                        "top": v["candidatos_recorte"][:6]}
                    for k, v in doc.items()},
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
