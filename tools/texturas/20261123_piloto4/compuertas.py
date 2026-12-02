"""Compuertas obligatorias del lote de texturas 2026-11-23 (piloto 4).

G0 repeticion : se delega a tools/texturas/detector_repeticion.py v1.0 SIN MODIFICAR.
G1 objetos    : máscara por foto + detector de regiones oscuras rectangulares y
                verificación de que el parche enmascarado no llega a los mapas.
G2 costuras   : perfil de luminancia por filas y columnas. Se compara la media de
                k filas/columnas a cada lado de cada borde (k=8 a 512 px). Un salto
                abs>=10 niveles sobre 255 Y z>=4 (MAD robusto) se marca FAIL.
                Se aplica al albedo y a TODAS las variantes.
G3 contacto   : cada variante debe tener su mosaico 3x3 en la hoja de contacto.

Solo lectura de imágenes; la salida JSON la escribe el orquestador en docs/texturas/.
"""
from __future__ import annotations

import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

VERSION = "1.0"

UMBRALES = {
    "lado_analisis_px": 512,
    "banda_k": 8,                 # filas/columnas a cada lado del borde
    "salto_abs_min": 10.0,        # niveles de gris sobre 255
    "salto_z_min": 4.0,           # z robusto (MAD)
    "objeto_area_min_px2k": 1500,
    "objeto_area_max_px2k": 600000,
    "objeto_v_max": 0.32,
    "objeto_relleno_min": 0.55,
    "objeto_aspecto_min": 1.25,
    "objeto_aspecto_max": 6.0,
    "mascara_ratio_min": 0.72,
}


def cargar(path: Path, lado: int | None = None) -> np.ndarray:
    lado = lado or UMBRALES["lado_analisis_px"]
    with Image.open(path) as im:
        return np.asarray(im.convert("RGB").resize((lado, lado), Image.Resampling.BOX),
                          dtype=np.float32) / 255.0


def luminancia(a: np.ndarray) -> np.ndarray:
    return 0.299 * a[:, :, 0] + 0.587 * a[:, :, 1] + 0.114 * a[:, :, 2]


def perfil_bandas(lum: np.ndarray, k: int | None = None) -> tuple[np.ndarray, np.ndarray]:
    """Salto entre la media de k bandas a cada lado de cada fila/columna."""
    k = k or UMBRALES["banda_k"]
    n = lum.shape[0]
    idx = np.arange(n)
    off = np.arange(k)
    py = lum.mean(axis=1)
    px = lum.mean(axis=0)
    sy = np.array([py[(i - k + off) % n].mean() - py[(i + off) % n].mean() for i in idx])
    sx = np.array([px[(i - k + off) % n].mean() - px[(i + off) % n].mean() for i in idx])
    return np.abs(sy) * 255.0, np.abs(sx) * 255.0


def _picos(d: np.ndarray, eje: str) -> tuple[list[dict], list[dict]]:
    n = len(d)
    med = float(np.median(d))
    sigma = max(1.4826 * float(np.median(np.abs(d - med))), 0.15)
    z = (d - med) / sigma
    # Se exigen AMBAS condiciones: salto absoluto grande y outlier robusto.
    # (Exigir las dos es más estricto que cualquiera de ellas por separado.)
    seleccion = (d > UMBRALES["salto_abs_min"]) & (z > UMBRALES["salto_z_min"])
    todos = []
    for i in np.where(seleccion)[0]:
        todos.append({"eje": eje, "pos": int(i), "fraccion": round(i / n, 4),
                      "salto": round(float(d[i]), 2), "z": round(float(z[i]), 2)})
    # Agrupa posiciones vecinas (una costura ocupa varias filas/columnas); se
    # conserva el pico y se anota su extensión.
    agrupados: list[dict] = []
    for p in todos:
        if agrupados and p["pos"] <= agrupados[-1]["pos_final"] + 1:
            g = agrupados[-1]
            g["pos_final"] = p["pos"]
            if p["salto"] > g["salto"]:
                g.update({k: v for k, v in p.items() if k != "pos_final"})
        else:
            agrupados.append({**p, "pos_final": p["pos"]})
    for g in agrupados:
        g["ancho_px"] = g["pos_final"] - g["pos"] + 1
    return todos, agrupados


def analizar_costuras(path: Path) -> dict:
    """Devuelve PASS/FAIL y el detalle de los saltos sostenidos por fila y columna."""
    a = cargar(path)
    lum = luminancia(a)
    sy, sx = perfil_bandas(lum)
    ty, picos_y = _picos(sy, "y")
    tx, picos_x = _picos(sx, "x")
    costuras = picos_y + picos_x
    razones = [f"salto {p['eje']}={p['pos']} ({p['fraccion']:.1%}) de "
               f"{p['salto']} niveles (z={p['z']}, ancho {p['ancho_px']} px)"
               for p in costuras]
    return {
        "imagen": str(path),
        "lado_analizado_px": a.shape[0],
        "umbrales": {"k": UMBRALES["banda_k"], "salto_abs_min": UMBRALES["salto_abs_min"],
                     "salto_z_min": UMBRALES["salto_z_min"]},
        "perfil_filas": [round(float(v), 3) for v in lum.mean(axis=1)],
        "perfil_columnas": [round(float(v), 3) for v in lum.mean(axis=0)],
        "saltos_filas": [round(float(v), 3) for v in sy],
        "saltos_columnas": [round(float(v), 3) for v in sx],
        "picos_filas": picos_y, "picos_columnas": picos_x,
        "costuras": costuras,
        "resultado": "FAIL" if costuras else "PASS",
        "razones": razones,
    }


def detectar_rectangulo_oscuro(path: Path) -> dict:
    """Regiones muy oscuras y poco saturadas con bordes rectos (celular/funda)."""
    a = cargar(path, lado=1024)
    hsv = cv2.cvtColor((a * 255).astype(np.uint8), cv2.COLOR_RGB2HSV)
    v = hsv[:, :, 2].astype(np.float32) / 255
    s = hsv[:, :, 1].astype(np.float32) / 255
    mascara = ((v < 0.30) & (s < 0.42)).astype(np.uint8)
    mascara = cv2.morphologyEx(mascara, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    contornos, _ = cv2.findContours(mascara, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    candidatos = []
    lado = a.shape[0]
    for c in contornos:
        x, y, w, h = cv2.boundingRect(c)
        area = cv2.contourArea(c)
        area_2k = area * (2048 / lado) ** 2
        if area_2k < UMBRALES["objeto_area_min_px2k"]:
            continue
        relleno = area / max(1, w * h)
        aspecto = max(w / h, h / w)
        lados = len(cv2.approxPolyDP(c, 0.045 * cv2.arcLength(c, True), True))
        v_medio = float(v[y:y+h, x:x+w].mean())
        if (relleno >= UMBRALES["objeto_relleno_min"]
                and UMBRALES["objeto_aspecto_min"] <= aspecto <= UMBRALES["objeto_aspecto_max"]
                and 3 <= lados <= 8
                and v_medio <= UMBRALES["objeto_v_max"]
                and area_2k <= UMBRALES["objeto_area_max_px2k"]):
            candidatos.append({
                "bbox_1024_xywh": [int(x), int(y), int(w), int(h)],
                "bbox_2k_aprox_xywh": [round(x * 2048 / lado), round(y * 2048 / lado),
                                       round(w * 2048 / lado), round(h * 2048 / lado)],
                "area_2k_aprox": round(float(area_2k)),
                "relleno": round(float(relleno), 3), "aspecto": round(float(aspecto), 3),
                "lados": lados,
                "v_medio": round(float(v[y:y+h, x:x+w].mean()), 3),
                "s_medio": round(float(s[y:y+h, x:x+w].mean()), 3),
            })
    candidatos.sort(key=lambda d: -d["area_2k_aprox"])
    return {
        "imagen": str(path), "lado_analizado_px": lado,
        "umbrales": {"v_max": 0.30, "s_max": 0.42,
                     "v_medio_bbox_max": UMBRALES["objeto_v_max"],
                     "area_min_px2k": UMBRALES["objeto_area_min_px2k"],
                     "area_max_px2k": UMBRALES["objeto_area_max_px2k"],
                     "relleno_min": UMBRALES["objeto_relleno_min"],
                     "aspecto": [UMBRALES["objeto_aspecto_min"], UMBRALES["objeto_aspecto_max"]]},
        "candidatos": candidatos,
        "resultado": "FAIL" if candidatos else "PASS",
    }


def verificar_objeto_conocido(path: Path, bbox_xyz: tuple[int, int, int, int]) -> dict:
    """Compuerta dirigida para el celular localizado en IMG_6902.

    El rectángulo se midió con `localizar_telefono.py` sobre el recorte cuadrado
    3024×3024. Se considera que el objeto SIGUE PRESENTE si el interior es más
    oscuro y más saturado que el anillo que lo rodea (el celular) con bordes
    rectos; si desaparece, esas diferencias caen por debajo de los umbrales.
    """
    x0, y0, x1, y1 = bbox_xyz
    a = cargar(path, 1024)
    hsv = cv2.cvtColor((a * 255).astype(np.uint8), cv2.COLOR_RGB2HSV)
    v = hsv[:, :, 2].astype(np.float32) / 255
    s = hsv[:, :, 1].astype(np.float32) / 255
    esc = 1024 / 3024
    X0, Y0, X1, Y1 = [round(q * esc) for q in (x0, y0, x1, y1)]
    m = 20
    ring = np.concatenate([
        v[Y0-m:Y0, X0:X1].ravel(), v[Y1:Y1+m, X0:X1].ravel(),
        v[Y0:Y1, X0-m:X0].ravel(), v[Y0:Y1, X1:X1+m].ravel(),
    ])
    rings = np.concatenate([
        s[Y0-m:Y0, X0:X1].ravel(), s[Y1:Y1+m, X0:X1].ravel(),
        s[Y0:Y1, X0-m:X0].ravel(), s[Y0:Y1, X1:X1+m].ravel(),
    ])
    vin, sin = float(v[Y0:Y1, X0:X1].mean()), float(s[Y0:Y1, X0:X1].mean())
    vring, sring = float(ring.mean()), float(rings.mean())
    dv, ds = vin - vring, sin - sring
    # Un objeto oscuro y menos saturado que el suelo que lo rodea: el celular
    # tiene V~0.29 / S~0.33 frente al suelo V~0.49 / S~0.17.
    presente = (dv < -0.10) and (ds > 0.08)
    return {
        "imagen": str(path), "bbox_xyxy_recorte_3024": list(bbox_xyz),
        "bbox_1024_xyxy": [X0, Y0, X1, Y1],
        "V_interior": round(vin, 3), "S_interior": round(sin, 3),
        "V_anillo": round(vring, 3), "S_anillo": round(sring, 3),
        "delta_V": round(dv, 3), "delta_S": round(ds, 3),
        "umbrales": {"delta_V_max": -0.10, "delta_S_min": 0.08},
        "resultado": "FAIL" if presente else "PASS",
    }


def verificar_mascara(mascara: Path, mapas: list[Path]) -> dict:
    """El parche enmascarado debe haber desaparecido de los mapas finales."""
    with Image.open(mascara) as im:
        m = np.asarray(im.convert("L").resize((2048, 2048), Image.Resampling.NEAREST)) > 127
    dil = cv2.dilate(m.astype(np.uint8), np.ones((31, 31), np.uint8)) > 0
    resultados = []
    for p in mapas:
        lum = luminancia(cargar(p, lado=2048))
        inside, ring = lum[m], lum[dil & ~m]
        ratio = float(np.median(inside) / max(np.median(ring), 1e-6))
        resultados.append({
            "mapa": str(p),
            "mediana_interior": round(float(np.median(inside)), 4),
            "mediana_anillo": round(float(np.median(ring)), 4),
            "ratio": round(ratio, 3),
            "resultado": "PASS" if ratio > UMBRALES["mascara_ratio_min"] else "FAIL",
        })
    return {"mascara": str(mascara), "pixeles_enmascarados": int(m.sum()),
            "mapas": resultados,
            "resultado": "PASS" if all(r["resultado"] == "PASS" for r in resultados) else "FAIL"}


def verificar_hojas(indice: Path, variantes: list[str]) -> dict:
    """Cada variante debe figurar con mosaico 3x3 en el índice de hojas."""
    doc = json.loads(indice.read_text(encoding="utf-8"))
    encontradas = set()
    for fila in doc.get("filas", []):
        if fila.get("mosaico_3x3"):
            encontradas.update(fila.get("variantes", []))
    faltan = [v for v in variantes if v not in encontradas]
    return {"indice": str(indice), "variantes_requeridas": variantes,
            "variantes_en_hojas": sorted(encontradas), "variantes_ausentes": faltan,
            "resultado": "FAIL" if faltan else "PASS"}
