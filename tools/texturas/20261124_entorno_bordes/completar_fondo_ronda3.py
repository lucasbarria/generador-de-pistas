"""Ronda 3 · tf_cuneta_fondo_v5 con normalización de exposición amplia + fuentes nuevas.

Diagnóstico de las rondas 1/2 (fichas en _descartados): los recortes de tierra
tienen una cuña de sombra ancha (~60-100 px a escala 512, hasta 0,19 de caída de
luminancia) que ni la corrección de exposición del piloto (clip 1,35) ni
reparar_saltos (decaimiento exponencial local) pueden aplanar; G2 marca saltos
de 20-36 niveles que se mueven al corregir.

Ronda 3:
  1. Fuentes NUEVAS del propio índice del parque ("Bordes, cunetas y talud":
     7005/7008/7033/7034/7035) elegidas con un screening que mide el perfil
     de bandas DESPUÉS de la normalización (predictor directo de G2):
     IMG_7034 (0.10,0.55,0.90,0.92) tiene 0 picos y mae crudo 0,183.
  2. Normalización de exposición de baja frecuencia ANTES del tileado con rango
     amplio (clip 0,55-1,8): es el mismo paso "corrección de exposición" de la
     receta del piloto4, con rango adaptado a las sombras duras de estas fotos
     (el piloto usaba tomas cenitales sin sombra). Ningún umbral de compuerta
     se toca.
  3. Tileado con seamless.tile_final (método primario del piloto4) y, si algún
     candidato no cierra G2, con tile_shift_v3.mincut_shift_tile (la otra
     variante permitida). Presupuesto de reparar_saltos: 6 rondas x 6.

Escribe SOLO (si existe, aborta):
  sets_pbr/tf_cuneta_fondo_v5/ (si pasa) · _descartados/... (si falla)
  docs/texturas/20261124_entorno_bordes/COMPUERTAS_tf_cuneta_fondo_v5_RONDA3.json
"""
from __future__ import annotations

import json
import shutil
import sys
import time
from datetime import datetime
from pathlib import Path

import numpy as np
from PIL import Image

AQUI = Path(__file__).resolve().parent
ROOT = Path("C:/Users/Lucas/generador-de-pistas")
sys.path.insert(0, str(AQUI))
sys.path.insert(0, str(ROOT / "tools" / "texturas"))
sys.path.insert(0, str(ROOT / "tools" / "texturas" / "20261123_piloto4"))

import compuertas as c  # noqa: E402
import detector_repeticion as rep  # noqa: E402
import seamless  # noqa: E402
from pbr_pipeline import _wrap_gaussian, delight, derive_maps  # noqa: E402
from tile_shift_v3 import mincut_shift_tile  # noqa: E402

import generar_entorno_bordes as geb  # noqa: E402

KEY = "tf_cuneta_fondo_v5"
LADO = 2048

CANDIDATOS_R3 = [
    {"foto": "IMG_7034", "caja": (0.10, 0.55, 0.90, 0.92), "delight": 0.40,
     "g0_crudo_mae": 0.1832, "picos_flat": 0, "metodo": "tile_final",
     "nota": "screening ronda 3: 0 picos tras flat-field, mae 0.183"},
    {"foto": "IMG_7033", "caja": (0.10, 0.45, 0.90, 0.80), "delight": 0.40,
     "g0_crudo_mae": 0.1474, "picos_flat": 2, "metodo": "tile_final",
     "nota": "sólo picos de borde (los maneja el tileado)"},
    {"foto": "IMG_7035", "caja": (0.10, 0.45, 0.90, 0.80), "delight": 0.40,
     "g0_crudo_mae": 0.1922, "picos_flat": 5, "metodo": "tile_final",
     "nota": "picos moderados (<=17)"},
    {"foto": "IMG_7005", "caja": (0.10, 0.55, 0.90, 0.92), "delight": 0.40,
     "g0_crudo_mae": 0.2024, "picos_flat": 3, "metodo": "tile_final",
     "nota": "canal encajonado (6968/6975/6982/7005-7008)"},
    {"foto": "IMG_7008", "caja": (0.10, 0.45, 0.90, 0.80), "delight": 0.40,
     "g0_crudo_mae": 0.2372, "picos_flat": 4, "metodo": "tile_final",
     "nota": "máximo margen G0 (0.237)"},
    {"foto": "IMG_7018", "caja": (0.15, 0.33, 0.85, 0.55), "delight": 0.40,
     "g0_crudo_mae": 0.1808, "picos_flat": 9, "metodo": "mincut",
     "nota": "mejor de las rondas 1/2, ahora con flat-field y mincut"},
]


def flatfield(lit: np.ndarray, sigma_frac: float = 0.09,
              lo: float = 0.55, hi: float = 1.8) -> tuple[np.ndarray, dict]:
    """Normalización de baja frecuencia con rango amplio (receta: exposición)."""
    n = lit.shape[1]
    lum = 0.299 * lit[..., 0] + 0.587 * lit[..., 1] + 0.114 * lit[..., 2]
    base = _wrap_gaussian(lum, max(12.0, n * sigma_frac))
    med = float(np.median(base))
    corr = np.clip(med / np.maximum(base, 1e-4), lo, hi)
    out = np.clip(lit * corr[:, :, None], 0, 1)
    l2 = 0.299 * out[..., 0] + 0.587 * out[..., 1] + 0.114 * out[..., 2]
    out *= (float(np.median(lum)) + 1e-4) / (float(np.median(l2)) + 1e-4)
    return np.clip(out, 0, 1), {"sigma_frac": sigma_frac, "rango": [lo, hi],
                                "mediana_lum": round(med, 4)}


def generar_tile_r3(cand: dict, tmp_png: Path) -> tuple[np.ndarray, dict]:
    t0 = time.time()
    arr, _ = geb.cargar_fuente(cand["foto"], cand["caja"])
    lit = delight(arr, cand["delight"])
    lit, meta_ff = flatfield(lit)
    meta = {"metodo_tile": ("seamless.tile_final" if cand["metodo"] == "tile_final"
                            else "tile_shift_v3.mincut_shift_tile"),
            "flatfield_pre_tile": meta_ff,
            "razon": "sombras duras de las fotos de cuneta: clip 1,35 del piloto no "
                     "alcanza para cuñas de 0,19 de caída; rango 0,55-1,8"}
    if cand["metodo"] == "tile_final":
        tile, meta_tile = seamless.tile_final(lit, lado=LADO)
    else:
        u8, meta_tile = mincut_shift_tile((np.clip(lit, 0, 1) * 255).astype(np.uint8), LADO)
        tile = u8.astype(np.float32) / 255.0
    meta["corte"] = meta_tile
    tile, meta_exp = geb.corregir_exposicion(tile)
    meta["correccion_exposicion"] = meta_exp
    meta["segundos"] = round(time.time() - t0, 1)
    reparaciones = 0
    for _ in range(6):
        if tmp_png.exists():
            tmp_png.unlink()
        geb.guardar_png(tmp_png, tile)
        if c.analizar_costuras(tmp_png)["resultado"] == "PASS":
            break
        tile, hist = seamless.reparar_saltos(tile, max_iter=6)
        reparaciones += 1
        meta[f"reparar_saltos_r3_{reparaciones}"] = len(hist)
    meta["reparar_saltos_r3"] = reparaciones
    return tile, meta


def main() -> int:
    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    if geb.TMP.exists():
        shutil.rmtree(geb.TMP)
    geb.TMP.mkdir(parents=True, exist_ok=True)
    DOCS_R3 = ROOT / "docs" / "texturas" / "20261124_entorno_bordes"
    print("== Ronda 3 · fondo · flat-field amplio + fuentes 7005/7008/7033/7034/7035 ==")
    tries, chosen = [], None
    for k, cand in enumerate(CANDIDATOS_R3):
        tmp_png = geb.TMP / f"{KEY}_r3cand{k}_albedo_2k.png"
        if tmp_png.exists():
            tmp_png.unlink()
        tile, meta = generar_tile_r3(cand, tmp_png)
        g = geb.gate_image(tmp_png, seed=geb.G0_SEED[KEY] + 20 + k)
        mae = g["G0_repeticion"]["parches"]["mae"]
        pico = g["G0_repeticion"]["autocorrelacion"]["pico"]
        print(f"  r3cand{k} {cand['foto']} {cand['caja']} [{cand['metodo']}] -> "
              f"G0={g['G0_repeticion']['pass']} (mae={mae} pico={pico}) "
              f"G1={g['G1_objetos']['pass']} G2={g['G2_costuras']['pass']} "
              f"[+{meta['reparar_saltos_r3']} rep] pasa={g['pasa']}")
        try_info = {"cand": k, "ronda": 3, "foto": cand["foto"], "caja": list(cand["caja"]),
                    "delight": cand["delight"], "g0_crudo_mae": cand["g0_crudo_mae"],
                    "picos_flat": cand["picos_flat"], "nota": cand["nota"],
                    "g0_seed": geb.G0_SEED[KEY] + 20 + k, "pipeline": meta, "gates": g}
        if g["pasa"]:
            chosen = {"cand": cand, "k": k, "tile": tile, "gates": g, "meta": meta,
                      "tmp_png": tmp_png}
            tries.append(try_info)
            break
        motivo = ("G0_FAIL" if not g["G0_repeticion"]["pass"]
                  else "G1_FAIL" if not g["G1_objetos"]["pass"] else "G2_FAIL")
        try_info["descartado_motivo"] = motivo
        try_info["discarded_to"] = geb.descartar([tmp_png], try_info, KEY, f"r3cand{k}_{motivo}")
        tries.append(try_info)

    resultado = {"id": KEY, "ronda": 3, "tries": tries, "aprobado": chosen is not None}
    if chosen is not None:
        seed = geb.SEEDS[KEY]
        carpeta = geb.SETS / KEY
        prefix = carpeta / KEY
        tile = chosen["tile"]
        chosen["tmp_png"].unlink()
        vars_out, var_paths = [], []
        for iv, v in enumerate(geb.variantes_v4(tile, 1024, seed)):
            png = carpeta / f"{KEY}_{v['nombre']}_2k.png"
            geb.guardar_png(png, v["tile"])
            mpng = carpeta / f"{KEY}_{v['nombre']}_mascara_1k.png"
            geb.guardar_png(mpng, v["mascara"])
            vg = geb.gate_image(png, seed=975 + iv)
            vars_out.append({"nombre": v["nombre"], "png": str(png),
                             "sha256": geb.sha256_file(png), "mascara": str(mpng),
                             "gates": vg})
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
        hoja = geb.contact_sheet(KEY, Path(archivos["albedo"]["2k"]["png"]), origin_crop,
                                 geb.SHEETS / f"contact_{KEY}_v5_3x3.png", var_paths,
                                 f"origen {chosen['cand']['foto']} {list(chosen['cand']['caja'])}")
        resultado.update({
            "elegido": {"cand": chosen["k"], "foto": chosen["cand"]["foto"],
                        "caja": list(chosen["cand"]["caja"]),
                        "delight": chosen["cand"]["delight"],
                        "pipeline": chosen["meta"], "gates": chosen["gates"],
                        "por_que": "screening ronda 3: mejor combinación de margen G0 "
                                   "y cero picos de perfil de bandas tras la normalización"},
            "variantes": vars_out, "archivos": archivos, "hoja_contacto": hoja,
            "color": chosen["gates"]["color"],
        })

    doc = {
        "tarea": "Entorno bordes v5 · ronda 3 · tf_cuneta_fondo_v5",
        "fecha": datetime.now().isoformat(timespec="seconds"),
        "rondas_previas": ["docs/texturas/COMPUERTAS_ENTORNO_BORDES.json (ronda 1)",
                           "docs/texturas/20261124_entorno_bordes/COMPUERTAS_tf_cuneta_fondo_v5_RONDA2.json"],
        "metodo": {
            "cambio": "normalización de exposición de baja frecuencia PRE-tile con rango "
                      "amplio (clip 0,55-1,8; el piloto usaba 0,72-1,35 para tomas cenitales "
                      "sin sombra): las fotos de cuneta tienen cuñas de sombra de hasta "
                      "0,19 que G2 marca y que reparar_saltos no puede cerrar localmente. "
                      "Ningún umbral de compuerta se modifica.",
            "screening": "fotos 'Bordes, cunetas y talud' del índice del parque aún no "
                         "probadas (7005/7008/7033/7034/7035) + predictor de perfil de "
                         "bandas tras la normalización (JSON temporal entorno_bordes_ronda3.json)",
        },
        "gates_umbrales": rep.UMBRALES,
        "resultados": [resultado],
    }
    out = DOCS_R3 / f"COMPUERTAS_{KEY}_RONDA3.json"
    out.write_text(json.dumps(doc, ensure_ascii=False, indent=2, default=geb._json_default),
                   encoding="utf-8")
    shutil.rmtree(geb.TMP, ignore_errors=True)
    print("JSON:", out)
    print(f"{KEY}: aprobado={resultado['aprobado']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
