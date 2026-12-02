"""Ronda 2 · completa materiales que fallaron en la ronda 1 (G2 costuras).

Ronda 1 (generar_entorno_bordes.py, seamless.tile_final) dejó tf_cuneta_fondo_v5
sin ningún candidato aprobado: los recortes de tierra atraviesan transiciones de
banda y la costura del tile quedó con saltos sostenidos que reparar_saltos no
cerró en 4 rondas (fichas en _descartados/20261124_*).

Esta ronda usa la OTRA variante permitida de la receta del piloto4 para el paso
de tileado — `tile_shift_v3.mincut_shift_tile` (desplazamiento de media imagen
con corte de mínimo error, camino cerrado por DP) — que alinea la costura por
fila/columna con el contenido, más un presupuesto mayor de reparación G2
(reparar_saltos, umbrales INTACTOS). El resto de la receta no cambia:
delight -> tile -> corrección de exposición sigma 110 -> variantes cíclicas ->
derive_maps. Recortes más angostos y dentro de una banda uniforme, elegidos con
el screening de la ronda 2 (predictor de perfil de bandas).

Escribe SOLO (si existe, aborta):
  assets_fuente/texturas_fotos/20261124_entorno_bordes/sets_pbr/<id>/   (si pasa)
  assets_fuente/texturas_fotos/20261124_entorno_bordes/_descartados/...
  docs/texturas/contact_sheets/20261124_entorno_bordes/contact_<id>_v5_3x3.png
  docs/texturas/20261124_entorno_bordes/COMPUERTAS_<id>_RONDA2.json
"""
from __future__ import annotations

import json
import shutil
import sys
import time
from datetime import datetime
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

AQUI = Path(__file__).resolve().parent
ROOT = Path("C:/Users/Lucas/generador-de-pistas")
sys.path.insert(0, str(AQUI))
sys.path.insert(0, str(ROOT / "tools" / "texturas"))
sys.path.insert(0, str(ROOT / "tools" / "texturas" / "20261123_piloto4"))

import compuertas as c  # noqa: E402
import detector_repeticion as rep  # noqa: E402
import dds_writer  # noqa: E402
import seamless  # noqa: E402
from pbr_pipeline import (_wrap_gaussian, color_stats, delight, derive_maps,  # noqa: E402
                          load_heic, resize, seam_metrics, sha256_file)
from tile_shift_v3 import mincut_shift_tile  # noqa: E402

import generar_entorno_bordes as geb  # noqa: E402  (reutiliza receta/utilidades)

HEIC = ROOT / "assets_fuente" / "fotos_parque_nacional" / "heic"
SETS = geb.SETS
SHEETS = geb.SHEETS
DOCS_R2 = ROOT / "docs" / "texturas" / "20261124_entorno_bordes"
LADO = 2048

# Screening ronda 2 (entorno_bordes_ronda2.json, TEMP): mae crudo + picos de
# perfil de bandas. Orden: mejor G0 con menos picos interiores.
CANDIDATOS_R2: dict[str, list[dict]] = {
    "tf_cuneta_fondo_v5": [
        {"foto": "IMG_7018", "caja": (0.15, 0.33, 0.85, 0.55), "delight": 0.40,
         "g0_crudo_mae": 0.1804, "picos_raw": 8, "nota": "tierra MEDIO lisa, picos interiores 13-24"},
        {"foto": "IMG_7018", "caja": (0.20, 0.28, 0.80, 0.58), "delight": 0.40,
         "g0_crudo_mae": 0.1746, "picos_raw": 7, "nota": "más ancho de banda, picos interiores 15"},
        {"foto": "IMG_7017", "caja": (0.15, 0.30, 0.85, 0.52), "delight": 0.40,
         "g0_crudo_mae": 0.1399, "picos_raw": 10, "nota": "tierra con más estructura"},
        {"foto": "IMG_7014", "caja": (0.15, 0.32, 0.85, 0.52), "delight": 0.40,
         "g0_crudo_mae": 0.1475, "picos_raw": 8, "nota": "picos interiores x 38-61 (riesgo G2)"},
        {"foto": "IMG_7011", "caja": (0.15, 0.36, 0.85, 0.60), "delight": 0.45,
         "g0_crudo_mae": 0.0991, "picos_raw": 3, "nota": "pocos picos pero G0 límite"},
    ],
    "tf_pasto_ralo_v5": [
        {"foto": "IMG_7032", "caja": (0.05, 0.08, 0.95, 0.55), "delight": 0.40,
         "g0_crudo_mae": 0.1710, "picos_raw": None, "nota": "ronda 1 cand0"},
        {"foto": "IMG_6968", "caja": (0.05, 0.08, 0.95, 0.60), "delight": 0.40,
         "g0_crudo_mae": 0.1223, "picos_raw": None, "nota": "pasto alto con dientes de león"},
        {"foto": "IMG_6983", "caja": (0.05, 0.10, 0.95, 0.75), "delight": 0.35,
         "g0_crudo_mae": 0.1161, "picos_raw": None, "nota": "pasto denso, G0 justo"},
        {"foto": "IMG_6975", "caja": (0.05, 0.05, 0.95, 0.45), "delight": 0.45,
         "g0_crudo_mae": 0.1165, "picos_raw": None, "nota": "pasto oscuro (rect oscuro en screening)"},
    ],
}


def generar_tile_mincut(cand: dict, tmp_png: Path) -> tuple[np.ndarray, dict]:
    """delight -> mincut_shift_tile 2048 -> corrección de exposición -> repair G2."""
    t0 = time.time()
    arr, _ = geb.cargar_fuente(cand["foto"], cand["caja"])
    lit = delight(arr, cand["delight"])
    u8, meta_corte = mincut_shift_tile((np.clip(lit, 0, 1) * 255).astype(np.uint8), LADO)
    tile = u8.astype(np.float32) / 255.0
    tile, meta_exp = geb.corregir_exposicion(tile)
    meta = {"metodo_tile": "tile_shift_v3.mincut_shift_tile (corte DP camino cerrado, sin plumado)",
            "corte": meta_corte, "correccion_exposicion": meta_exp,
            "segundos": round(time.time() - t0, 1)}
    reparaciones = 0
    # presupuesto mayor que la ronda 1: hasta 8 rondas de hasta 6 correcciones
    for _ in range(8):
        if tmp_png.exists():
            tmp_png.unlink()
        geb.guardar_png(tmp_png, tile)
        if c.analizar_costuras(tmp_png)["resultado"] == "PASS":
            break
        tile, hist = seamless.reparar_saltos(tile, max_iter=6)
        reparaciones += 1
        meta[f"reparar_saltos_r2_{reparaciones}"] = len(hist)
    meta["reparar_saltos_r2"] = reparaciones
    return tile, meta


def procesar(key: str) -> dict:
    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    tries, chosen = [], None
    for k, cand in enumerate(CANDIDATOS_R2[key]):
        tmp_png = geb.TMP / f"{key}_r2cand{k}_albedo_2k.png"
        if tmp_png.exists():
            tmp_png.unlink()
        tile, meta = generar_tile_mincut(cand, tmp_png)
        g = geb.gate_image(tmp_png, seed=geb.G0_SEED[key] + 10 + k)
        mae = g["G0_repeticion"]["parches"]["mae"]
        pico = g["G0_repeticion"]["autocorrelacion"]["pico"]
        print(f"  {key} r2cand{k} {cand['foto']} {cand['caja']} -> "
              f"G0={g['G0_repeticion']['pass']} (mae={mae} pico={pico}) "
              f"G1={g['G1_objetos']['pass']} G2={g['G2_costuras']['pass']} "
              f"[+{meta['reparar_saltos_r2']} rep] pasa={g['pasa']}")
        try_info = {"cand": k, "ronda": 2, "foto": cand["foto"], "caja": list(cand["caja"]),
                    "delight": cand["delight"], "g0_crudo_mae": cand["g0_crudo_mae"],
                    "g0_seed": geb.G0_SEED[key] + 10 + k, "pipeline": meta, "gates": g}
        if g["pasa"]:
            chosen = {"cand": cand, "k": k, "tile": tile, "gates": g, "meta": meta,
                      "tmp_png": tmp_png}
            tries.append(try_info)
            break
        motivo = ("G0_FAIL" if not g["G0_repeticion"]["pass"]
                  else "G1_FAIL" if not g["G1_objetos"]["pass"] else "G2_FAIL")
        try_info["descartado_motivo"] = motivo
        dest = geb.descartar([tmp_png], try_info, key, f"r2cand{k}_{motivo}")
        try_info["discarded_to"] = dest
        tries.append(try_info)

    if chosen is None:
        return {"id": key, "aprobado": False, "ronda": 2, "tries": tries, "archivos": {},
                "razon": "ningún candidato de la ronda 2 pasó G0/G1/G2"}

    seed = geb.SEEDS[key]
    carpeta = SETS / key
    prefix = carpeta / key
    tile = chosen["tile"]
    chosen["tmp_png"].unlink()

    vars_out, var_paths = [], []
    for iv, v in enumerate(geb.variantes_v4(tile, 1024, seed)):
        png = carpeta / f"{key}_{v['nombre']}_2k.png"
        geb.guardar_png(png, v["tile"])
        mpng = carpeta / f"{key}_{v['nombre']}_mascara_1k.png"
        geb.guardar_png(mpng, v["mascara"])
        vg = geb.gate_image(png, seed=950 + iv)
        vars_out.append({"nombre": v["nombre"], "png": str(png), "sha256": sha256_file(png),
                         "mascara": str(mpng), "gates": vg})
        var_paths.append((v["nombre"], png))
        print(f"    {v['nombre']}: pasa={vg['pasa']}")

    maps = derive_maps(tile)
    hp = tile - _wrap_gaussian(tile, 6.0)
    pico_det = max(float(np.abs(hp).max()), 1e-6)
    detail = np.clip(0.5 + hp / (2 * pico_det), 0, 1)

    archivos = {}
    for label, data, fmt in (("albedo", tile, "dxt1"), ("normal", maps["normal"], "dxt1"),
                             ("orm", maps["orm"], "bgra"), ("height", maps["height"], "dxt1")):
        archivos[label] = {"2k": geb.guardar_mapa(prefix, label, data, 2048, fmt),
                           "1k": geb.guardar_mapa(prefix, label, data, 1024, fmt)}
    archivos["detail"] = {"1k": geb.guardar_mapa(prefix, "detail", detail, 1024, "dxt1")}

    _, origin_crop = geb.cargar_fuente(chosen["cand"]["foto"], chosen["cand"]["caja"])
    hoja = geb.contact_sheet(key, Path(archivos["albedo"]["2k"]["png"]), origin_crop,
                             SHEETS / f"contact_{key}_v5_3x3.png", var_paths,
                             f"origen {chosen['cand']['foto']} {list(chosen['cand']['caja'])}")
    return {"id": key, "aprobado": True, "ronda": 2, "tries": tries,
            "elegido": {"cand": chosen["k"], "foto": chosen["cand"]["foto"],
                        "caja": list(chosen["cand"]["caja"]),
                        "delight": chosen["cand"]["delight"],
                        "pipeline": chosen["meta"], "gates": chosen["gates"],
                        "por_que": "ronda 2: mincut_shift_tile + recorte dentro de banda "
                                   "uniforme; screening con predictor de perfil de bandas"},
            "variantes": vars_out, "archivos": archivos, "hoja_contacto": hoja,
            "color": chosen["gates"]["color"]}


def main() -> int:
    materiales = sys.argv[1:] or ["tf_cuneta_fondo_v5"]
    if geb.TMP.exists():
        shutil.rmtree(geb.TMP)
    geb.TMP.mkdir(parents=True, exist_ok=True)
    DOCS_R2.mkdir(parents=True, exist_ok=True)
    print("== Ronda 2 · mincut + repair G2 presupuesto 8 · umbrales intactos ==")
    resultados = [procesar(k) for k in materiales]
    doc = {
        "tarea": "Entorno bordes v5 · ronda 2 (materiales que fallaron en la ronda 1)",
        "fecha": datetime.now().isoformat(timespec="seconds"),
        "ronda1": "docs/texturas/COMPUERTAS_ENTORNO_BORDES.json",
        "metodo": {
            "cambio_vs_ronda1": "tileado con tile_shift_v3.mincut_shift_tile (corte DP de "
                                "mínimo error, permitido por la receta del piloto4) en vez "
                                "de seamless.tile_final; recortes más angostos dentro de "
                                "una banda uniforme; presupuesto de reparar_saltos 8x6.",
            "screening_ronda2": "perfil de bandas (compuertas) sobre el recorte crudo como "
                                "predictor de G2 + G0 crudo; JSON temporal "
                                "entorno_bordes_ronda2.json (TEMP)",
        },
        "gates_umbrales": rep.UMBRALES,
        "resultados": resultados,
    }
    for r in resultados:
        out = DOCS_R2 / f"COMPUERTAS_{r['id']}_RONDA2.json"
        out.write_text(json.dumps({**doc, "resultados": [r]}, ensure_ascii=False, indent=2,
                                  default=geb._json_default), encoding="utf-8")
        print("JSON:", out)
    shutil.rmtree(geb.TMP, ignore_errors=True)
    for r in resultados:
        print(f"  {r['id']}: aprobado={r['aprobado']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
