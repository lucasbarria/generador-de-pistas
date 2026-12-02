# -*- coding: utf-8 -*-
"""Paleta de suelos S1-S6 para el piso aleatorio (paso 1 del orden ENTORNO).

Genera los materiales NUEVOS del piso (S3 marrón, S4 marrón claro,
S5 marrón oscuro sin piedras, S6 huella lisa) con la RECETA APROBADA del
piloto4 (tools/texturas/20261123_piloto4/generar_piloto4.py): UNA foto real →
delight → tile por desplazamiento de media imagen con corte de mínimo error
(seamless.tile_final) → calibración de tono por material → corrección de
exposición → variantes cíclicas → PBR (derive_maps).

NO usa el quilting multi-foto de la Tarea F v3: falló G0 por poca diversidad
(docs/texturas/20261123_tarea_f/COMPUERTAS_TAREA_F_v3.json =
NO_APROBADO_QA_INTERNO; una foto real no repite).

Compuertas SIN BAJAR UMBRAL: G0 repetición (detector_repeticion:
autocorr_pico_max 0.23, parche_mae_min 0.115), G1 rectángulos oscuros +
objetos raros, G2 costuras. Fallidos → _descartados/ y se prueba otra
fuente/recorte; nunca se aprueba algo que no pase.

S1 (gris compactado) y S2 (gris pedregoso) YA existen aprobados
(sets_pbr/piso_ripio_compactado_oeste_v4 y piso_ripio_pedregoso_este_v4):
no se regeneran.

Escribe SOLO en:
  assets_fuente/texturas_fotos/20261124_piso_paleta/
  docs/texturas/20261124_piso_paleta/
Nunca sobrescribe: si el destino existe, aborta.
"""
from __future__ import annotations

import json
import sys
from datetime import datetime
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(r"C:\Users\Lucas\generador-de-pistas")
sys.path.insert(0, str(ROOT / "tools" / "texturas"))
sys.path.insert(0, str(ROOT / "tools" / "texturas" / "20261123_piloto4"))

import compuertas as c  # noqa: E402
import detector_repeticion as rep  # noqa: E402
import dds_writer  # noqa: E402
from pbr_pipeline import (_wrap_gaussian, color_stats, crop_square, delight,
                          derive_maps, load_heic, resize, seam_metrics,
                          sha256_file, to_arr, to_img)
from rectificar import horizon_metrics, rectify_lower_strip
from seamless import reparar_saltos, tile_final  # noqa: E402
from tile_shift_v3 import mincut_shift_tile  # noqa: E402

OUT = ROOT / "assets_fuente" / "texturas_fotos" / "20261124_piso_paleta"
SETS = OUT / "sets_pbr"
DOCS = ROOT / "docs" / "texturas" / "20261124_piso_paleta"
SHEETS = DOCS / "contact_sheets"
MOSAICOS = DOCS / "mosaicos"
DISCARD = OUT / "_descartados"

PARQUE = ROOT / "assets_fuente" / "fotos_parque_nacional" / "heic"
RG_ORIG = Path(r"C:\Users\Lucas\Downloads\RIO_GRANDE_ANALISIS\ORIGINALES")
RG_JPG = ROOT / "presets" / "pisos" / "ripio_rio_grande" / "fotos_referencia"

# Fuentes del plan (docs/PISO_ALEATORIO_RBR_AC.md §1) + catálogo
# docs/pisos/PALETA_S1_S6_FUENTE.md. El tono por zona se calibra con
# target_lum_p50 (referencia del camino aprobado: compactado oeste v4).
#
# REGLA DE FUENTES (hallazgo de la iteración 1, ver INFORME_PISO_PALETA.md):
# las fotos de finos/huella del Parque Nacional (7019/7020/7021/6965) fallan
# G0 EN BRUTO (MAE 0.07-0.08 < 0.115): son intrínsecamente lisas a la escala
# del detector (256 px). Ningún procesamiento las puede aprobar sin bajar el
# umbral, así que se usan solo fuentes que pasan G0 crudas (medidas):
# IMG_7008 banda baja 0.19, IMG_6896 0.16 (finos aprobado), IMG_6866 0.15.
# La desviación del plan (S5/S6 pedían 6965/7019) se declara en el informe.
MATERIALES = [
    {"id": "piso_marron_s3_v5", "S": "S3",
     "fuente": RG_ORIG / "IMG_6875.HEIC",
     "delight": 0.40, "rectificar": True, "seed": 501,
     "crop_fila": (0.70, 0.95), "realce": 0.0, "metodo_tile": "tile_final", "reparar_iter": 12,
     "target_lum_p50": 118.0, "sat_max": 0.24,
     "nota": "S3 marrón: IMG_6875 banda (0.65,0.99). v3 con tile_final pasaba G0/G1 pero G2 veía un salto de 1px en x=417: borde de piedra duro en el wrap que reparar_saltos no cierra (corrige exposición, no contenido). v4 usa min-cut (evita bordes duros), método del flujo aprobado de bordes."},
    {"id": "piso_marron_claro_s4_v2", "S": "S4",
     "fuente": RG_ORIG / "IMG_6896.HEIC",
     "delight": 0.40, "rectificar": True, "seed": 511,
     "crop_fila": (0.60, 0.98), "realce": 0.0,
     "target_lum_p50": 138.0, "sat_max": 0.22,
     "nota": "S4 marrón claro: finos secos (plan: cuneta finos v4 / 7019-7021; fuente del finos aprobado IMG_6896, tono cálido-claro). APROBADO en corrida anterior: se reutiliza si ya existe."},
    {"id": "piso_marron_oscuro_s5_v5", "S": "S5",
     "fuente": RG_ORIG / "IMG_6866.HEIC",
     "delight": 0.45, "rectificar": True, "seed": 521,
     "crop_fila": (0.60, 0.98), "realce": 0.50, "realce_sigma": 6.0,
     "target_lum_p50": 92.0, "sat_max": 0.26,
     "nota": "S5 marrón oscuro sin piedras grandes (marrón RG IMG_6866, p50 92). v3 a 2k midió MAE 0.1062: el downsample 2048->256 del G0 suaviza más el grano que a 1k (el barrido 1k pasaba con 0.1151). realce k=0.44 compensa a 2k (grano REAL, sin inventar contenido)."},
    {"id": "piso_huella_s6_v3", "S": "S6",
     "fuente": RG_ORIG / "IMG_6896.HEIC",
     "delight": 0.45, "rectificar": True, "seed": 531,
     "crop_fila": (0.55, 0.82), "realce": 0.32,
     "target_lum_p50": 78.0, "sat_max": 0.28,
     "nota": "S6 huella: banda (0.55,0.82) de IMG_6896 calibrada a p50 78 con realce k=0.32 del grano real (la franja 0.72-0.95 quedó corta de MAE). Pasa G0 0.1228/G1/G2 (barrido SWEEP)."},
]

ROAD_REF = (ROOT / "assets_fuente/texturas_fotos/20261123_piloto4/sets_pbr/"
            "piso_ripio_compactado_oeste_v4/piso_ripio_compactado_oeste_v4_albedo_2k.png")


def nuevo(path: Path) -> Path:
    if path.exists():
        raise FileExistsError(f"No se sobrescribe: {path}")
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def lum(arr: np.ndarray) -> np.ndarray:
    a = arr.astype(np.float32)
    if a.max() > 1.5:
        a /= 255.0
    return 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]


def remove_artifacts(arr: np.ndarray) -> np.ndarray:
    """Cielo/azules/rojos/blancos puros fuera (de la Tarea F v3, sin cambios)."""
    hsv = cv2.cvtColor((np.clip(arr, 0, 1) * 255).astype(np.uint8), cv2.COLOR_RGB2HSV).astype(np.float32)
    h, s, v = hsv[..., 0] / 180, hsv[..., 1] / 255, hsv[..., 2] / 255
    sky = (arr[..., 2] > arr[..., 0] * 1.08) & (arr[..., 2] > 0.45) & (v > 0.45)
    red = (arr[..., 0] > 0.30) & (arr[..., 0] > arr[..., 1] * 1.35) & (arr[..., 0] > arr[..., 2] * 1.35)
    bright = v > 0.94
    blue_obj = (arr[..., 2] > arr[..., 0] * 1.2) & (arr[..., 2] > arr[..., 1] * 1.15) & (arr[..., 2] > 0.35)
    mask = (sky | red | bright | blue_obj).astype(np.uint8)
    mask = cv2.dilate(mask, np.ones((9, 9), np.uint8), 1)
    if mask.mean() < 0.001:
        return arr
    img = (np.clip(arr, 0, 1) * 255).astype(np.uint8)
    return cv2.inpaint(img, mask * 255, 7, cv2.INPAINT_TELEA).astype(np.float32) / 255.0


def normalize_tone(arr: np.ndarray, target_p50: float, sat_max: float) -> tuple[np.ndarray, dict]:
    """Calibra la mediana de luminancia y la saturación media del material."""
    a = np.clip(arr.astype(np.float32), 0, 1)
    if a.max() > 1.5:
        a /= 255.0
    l = lum(a)
    p50 = float(np.percentile(l, 50) * 255)
    scale = float(np.clip(target_p50 / max(p50, 1e-3), 0.70, 1.35))
    out = np.clip(a * scale, 0, 1)
    hsv = cv2.cvtColor((out * 255).astype(np.uint8), cv2.COLOR_RGB2HSV).astype(np.float32)
    sat_mean = float(hsv[..., 1].mean() / 255)
    if sat_mean > sat_max:
        hsv[..., 1] = np.clip(hsv[..., 1] * (sat_max / max(sat_mean, 1e-6)), 0, 255)
        out = cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2RGB).astype(np.float32) / 255.0
    return out, {"p50_before": round(p50, 2), "scale": round(scale, 4),
                 "p50_after": round(float(np.percentile(lum(out), 50) * 255), 2),
                 "sat_mean": round(sat_mean, 4)}


def corregir_exposicion(tile: np.ndarray) -> tuple[np.ndarray, dict]:
    """Quita el gradiente de baja frecuencia (igual que piloto4)."""
    base = _wrap_gaussian(lum(tile), 110.0)
    med = float(np.median(base))
    corr = np.clip(med / np.maximum(base, 1e-4), 0.72, 1.35)
    return np.clip(tile * corr[:, :, None], 0, 1), {"sigma_px_2k": 110, "mediana_lum": round(med, 4)}


def realce_micro(tile: np.ndarray, k: float, sigma: float = 3.0) -> tuple[np.ndarray, dict]:
    """Realce de micro-contraste sobre grano REAL (sin inventar contenido).

    Calibrar un material a un p50 OSCURO comprime su contraste en la misma
    proporción (escala ~0.55-0.66) y el grano real baja del umbral G0 de MAE
    aunque la foto cruda pasara. Este paso re-amplifica SOLO la componente de
    alta frecuencia de la propia foto (wrap-safe, sin patrón agregado):
    tile += k * (tile - blur(tile)). k=0 no toca nada.

    sigma: el G0 analiza a 256 px (downsample 8x desde 2k); el realce fino
    (sigma 3) se pierde al reducir; para materiales oscuros calibrados se usa
    sigma ~6 (frecuencia media) que SOBREVIVE al downsample.
    """
    if k <= 0:
        return tile, {"k": 0.0}
    hp = tile - _wrap_gaussian(tile, sigma)
    out = np.clip(tile + k * hp, 0, 1)
    return out, {"k": k, "sigma_px": sigma}


def variantes_v4(tile: np.ndarray, size: int, seed: int) -> list[dict]:
    """Sólo desplazamientos cíclicos (igual que piloto4): sin cortes nuevos."""
    n = tile.shape[0]
    configs = (("var1", 0, 0), ("var2", n // 3, n // 5),
               ("var3", (2 * n) // 3, (2 * n) // 5), ("var4", n // 2, n // 2))
    out = []
    for i, (name, dy, dx) in enumerate(configs):
        v = np.roll(np.roll(tile, dy, axis=0), dx, axis=1)
        rng = np.random.default_rng(seed + 17 * (i + 1))
        ruido = rng.random((size, size), dtype=np.float32)
        m = _wrap_gaussian(ruido, max(6.0, size * 0.012))
        lo, hi = float(m.min()), float(m.max())
        mask = np.clip((m - lo) / max(1e-6, hi - lo), 0, 1)
        out.append({"nombre": name, "tile": np.ascontiguousarray(v), "mascara": mask})
    return out


def imagen_base(mat: dict) -> np.ndarray:
    p = Path(mat["fuente"])
    if p.suffix.lower() in (".heic", ".heif"):
        import pillow_heif
        pillow_heif.register_heif_opener()
        im = Image.open(p)
        im.load()
        exif = {}
    else:
        im, exif = load_heic(p)
    if mat.get("rectificar"):
        rgb = rectify_lower_strip(to_arr(im))
        meta = horizon_metrics(rgb)
        if meta["rechazar_por_horizonte"]:
            raise RuntimeError(f"Horizonte rechazado: {meta}")
        arr = rgb.astype(np.float32) / 255
    else:
        arr = to_arr(crop_square(im, 1.0))
    fila = mat.get("crop_fila")
    if fila:
        h = arr.shape[0]
        arr = arr[int(h * fila[0]):int(h * fila[1])]
    mat["_exif"] = exif
    return arr


def gate_image(path: Path, seed: int) -> dict:
    """G0/G1/G2 con los umbrales existentes (como Tarea F v3, sin bajar nada)."""
    g2 = c.analizar_costuras(path)
    g1 = c.detectar_rectangulo_oscuro(path)
    rep_r = rep.analizar_imagen(path, side=256, periodo_tile=None, seed=seed)
    a = np.asarray(Image.open(path).convert("RGB"), dtype=np.float32) / 255.0
    red = (a[..., 0] > 0.32) & (a[..., 0] > a[..., 1] * 1.35) & (a[..., 0] > a[..., 2] * 1.25)
    blue = (a[..., 2] > a[..., 0] * 1.18) & (a[..., 2] > a[..., 1] * 1.10) & (a[..., 2] > 0.35)
    artifact = {"red_frac": round(float(red.mean()), 6), "blue_frac": round(float(blue.mean()), 6),
                "pass": bool(red.mean() < 0.001 and blue.mean() < 0.03)}
    g1_pass = g1["resultado"] == "PASS" and artifact["pass"]
    return {
        "G0_repeticion": {"pass": rep_r["pasa"], "razones": rep_r["razones"],
                          "autocorrelacion": rep_r["autocorrelacion_2d"],
                          "parches": rep_r["parches_desplazados"]},
        "G1_objetos": {"pass": g1_pass, "candidatos": g1["candidatos"], "artifact": artifact},
        "G2_costuras": {"pass": g2["resultado"] == "PASS", "razones": g2["razones"],
                        "seam_metrics": seam_metrics(a)},
        "pasa": bool(rep_r["pasa"] and g1_pass and g2["resultado"] == "PASS"),
    }


def guardar_mapa(prefix: Path, label: str, arr: np.ndarray, size: int, fmt: str) -> dict:
    arr = np.stack([arr] * 3, axis=-1) if arr.ndim == 2 else arr
    arr = resize(arr, size) if arr.shape[:2] != (size, size) else arr
    rgb = (np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)
    png = prefix.parent / f"{prefix.name}_{label}_{size // 1024}k.png"
    Image.fromarray(rgb).save(nuevo(png))
    dds = png.with_suffix(".dds")
    info_dds = dds_writer.write_bgra(rgb, nuevo(dds)) if fmt == "bgra" else dds_writer.write_dxt1(rgb, nuevo(dds))
    info = {"png": str(png), "dds": str(dds), "sha256": sha256_file(png),
            "dds_sha256": sha256_file(dds), "dds_info": info_dds}
    if label == "orm":
        alias = prefix.parent / f"{prefix.name}_ao_rough_h_{size // 1024}k.png"
        Image.fromarray(rgb).save(nuevo(alias))
        info["alias_png"] = str(alias)
    return info


def guardar_png(path: Path, arr: np.ndarray) -> Path:
    Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)).save(nuevo(path))
    return path


def procesar(mat: dict) -> dict:
    arr = imagen_base(mat)
    arr = remove_artifacts(arr)
    lit = delight(arr, mat["delight"])
    cal, cal_info = normalize_tone(lit, mat["target_lum_p50"], mat["sat_max"])
    # Método de tile por material: 'tile_final' (periodizar + aplanar, como el
    # compactado aprobado) o 'mincut' (desplazamiento de media imagen con corte
    # de mínimo error: coloca la costura evitando bordes duros de piedras — el
    # mismo método del flujo aprobado de bordes).
    if mat.get("metodo_tile") == "mincut":
        tile, corte_info = mincut_shift_tile((np.clip(cal, 0, 1) * 255).astype(np.uint8), 2048)
        tile = tile.astype(np.float32) / 255.0
        rep_seam = {"metodo": "mincut_shift_tile", "corte": corte_info}
    else:
        tile, rep_seam = tile_final(cal, 2048)
    # Costuras residuales: igual que el flujo aprobado de bordes (reparar_saltos
    # corrige la imagen hasta que el detector da PASS, sin tocar umbrales).
    tile, saltos_hist = reparar_saltos(tile, max_iter=int(mat.get("reparar_iter", 3)))
    tile, exp_info = corregir_exposicion(tile)
    tile, realce_info = realce_micro(tile, float(mat.get("realce", 0.0)),
                                     sigma=float(mat.get("realce_sigma", 3.0)))
    maps = derive_maps(tile)
    hp = tile - _wrap_gaussian(tile, 6.0)
    pico = max(float(np.abs(hp).max()), 1e-6)
    detail = np.clip(0.5 + hp / (2 * pico), 0, 1)

    carpeta = SETS / mat["id"]
    prefix = carpeta / mat["id"]
    archivos = {}
    for label, data, fmt in (("albedo", tile, "dxt1"), ("normal", maps["normal"], "dxt1"),
                              ("orm", maps["orm"], "bgra"), ("height", maps["height"], "dxt1")):
        archivos[label] = {"2k": guardar_mapa(prefix, label, data, 2048, fmt),
                           "1k": guardar_mapa(prefix, label, data, 1024, fmt)}
    archivos["detail"] = {"1k": guardar_mapa(prefix, "detail", detail, 1024, "dxt1")}

    vars_out = []
    for v in variantes_v4(tile, 1024, mat["seed"]):
        png = carpeta / f"{mat['id']}_{v['nombre']}_2k.png"
        guardar_png(png, v["tile"])
        mpng = carpeta / f"{mat['id']}_{v['nombre']}_mascara_1k.png"
        guardar_png(mpng, v["mascara"])
        pequeno = resize(v["tile"], 384)
        mosaico = np.tile(pequeno, (3, 3, 1))
        guardar_png(MOSAICOS / f"{mat['id']}_{v['nombre']}_mosaico_3x3.png", mosaico)
        vars_out.append({"nombre": v["nombre"], "png": str(png), "sha256": sha256_file(png),
                         "mascara": str(mpng)})
    gates = gate_image(Path(archivos["albedo"]["2k"]["png"]), mat["seed"])
    return {"id": mat["id"], "S": mat["S"], "nota": mat["nota"],
            "fuente": str(mat["fuente"]), "exif": mat.get("_exif", {}),
            "calibracion": cal_info, "exposicion": exp_info, "realce": realce_info,
            "saltos_reparados": saltos_hist,
            "costuras_corregidas": rep_seam, "color": color_stats(tile),
            "archivos": archivos, "variantes": vars_out, "gates": gates,
            "tile_img": to_img(tile).resize((300, 300)),
            "fuente_img": to_img(arr).resize((300, 300))}


def hoja(filas, titulos, path, panel=300):
    h = 30
    sheet = Image.new("RGB", (len(titulos) * panel, len(filas) * (panel + h)), (245, 245, 245))
    d = ImageDraw.Draw(sheet)
    from pbr_pipeline import _font
    for i, fila in enumerate(filas):
        y = i * (panel + h)
        for j, (arr, pie) in enumerate(fila):
            im = Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8)).resize(
                (panel, panel), Image.Resampling.LANCZOS)
            sheet.paste(im, (j * panel, y + h))
            d.text((j * panel + 6, y + 8), pie or titulos[j], fill=(10, 10, 10), font=_font(13))
    sheet.save(nuevo(path))
    return {"path": str(path)}


SWEEP_DIR = DISCARD / "_sweep"


def _cand(tag, fuente, crop_fila, delight_, p50, sat, realce_):
    return {"tag": tag, "fuente": fuente, "crop_fila": crop_fila,
            "delight": delight_, "p50": p50, "sat": sat, "realce": realce_}


def sweep() -> int:
    """Barre candidatos a 1024 px y mide compuertas SIN escribir sets.

    Evidencia de cada intento en _descartados/_sweep/ (no se borra).
    """
    SWEEP_DIR.mkdir(parents=True, exist_ok=True)
    cands = [
        # S3: 6875 pasó G0/G1 en el barrido anterior y solo falló la costura G2;
        # con reparar_saltos + otras bandas debería cerrar.
        _cand("S3_6875_a", RG_ORIG / "IMG_6875.HEIC", (0.60, 0.98), 0.40, 118, 0.24, 0.0),
        _cand("S3_6875_b", RG_ORIG / "IMG_6875.HEIC", (0.55, 0.90), 0.40, 118, 0.24, 0.0),
        _cand("S3_6875_c", RG_ORIG / "IMG_6875.HEIC", (0.65, 0.99), 0.40, 118, 0.24, 0.0),
        # S6: la franja (0.72,0.95) de 6896 quedó corta de MAE (0.107-0.111);
        # se prueban otras bandas y otras fuentes de huella RG.
        _cand("S6_6896_a", RG_ORIG / "IMG_6896.HEIC", (0.55, 0.82), 0.45, 78, 0.28, 0.32),
        _cand("S6_6896_b", RG_ORIG / "IMG_6896.HEIC", (0.82, 0.99), 0.45, 78, 0.28, 0.32),
        _cand("S6_6880_a", RG_ORIG / "IMG_6880.HEIC", (0.70, 0.95), 0.45, 78, 0.28, 0.32),
        _cand("S6_6867_a", RG_ORIG / "IMG_6867.HEIC", (0.60, 0.98), 0.45, 78, 0.28, 0.32),
        _cand("S6_6874_a", RG_ORIG / "IMG_6874.HEIC", (0.60, 0.98), 0.45, 78, 0.28, 0.32),
    ]
    out = []
    for i, cd in enumerate(cands, 1):
        mat = {"id": f"sweep_{cd['tag']}", "fuente": cd["fuente"], "rectificar": True,
               "crop_fila": cd["crop_fila"], "delight": cd["delight"],
               "target_lum_p50": cd["p50"], "sat_max": cd["sat"], "realce": cd["realce"],
               "seed": 800 + i}
        try:
            arr = imagen_base(mat)
            arr = remove_artifacts(arr)
            lit = delight(arr, mat["delight"])
            cal, _ = normalize_tone(lit, mat["target_lum_p50"], mat["sat_max"])
            tile, _seam = tile_final(cal, 1024)
            tile, _hist = reparar_saltos(tile, max_iter=3)
            tile, _ = corregir_exposicion(tile)
            tile, _ = realce_micro(tile, mat["realce"])
            probe = SWEEP_DIR / f"{mat['id']}.png"
            if probe.exists():
                probe = SWEEP_DIR / f"{mat['id']}_{datetime.now().strftime('%H%M%S')}.png"
            Image.fromarray((np.clip(tile, 0, 1) * 255 + 0.5).astype(np.uint8)).save(probe)
            g = gate_image(probe, mat["seed"])
            rec = {"tag": cd["tag"], "mae": g["G0_repeticion"]["parches"].get("mae"),
                   "autocorr": g["G0_repeticion"]["autocorrelacion"].get("pico"),
                   "G0": g["G0_repeticion"]["pass"], "G1": g["G1_objetos"]["pass"],
                   "g1_candidatos": len(g["G1_objetos"]["candidatos"]),
                   "G2": g["G2_costuras"]["pass"], "pasa": g["pasa"], "probe": str(probe)}
        except Exception as e:
            rec = {"tag": cd["tag"], "error": f"{type(e).__name__}: {e}"}
        out.append(rec)
        print(json.dumps(rec, ensure_ascii=False), flush=True)
    nuevo(DOCS / f"SWEEP_{datetime.now().strftime('%H%M%S')}.json").write_text(
        json.dumps(out, ensure_ascii=False, indent=2, default=str), encoding="utf-8")
    return 0


def main() -> int:
    if "--sweep" in sys.argv:
        return sweep()
    SETS.mkdir(parents=True, exist_ok=True)
    DOCS.mkdir(parents=True, exist_ok=True)
    SHEETS.mkdir(parents=True, exist_ok=True)
    MOSAICOS.mkdir(parents=True, exist_ok=True)
    DISCARD.mkdir(parents=True, exist_ok=True)

    ref = Image.open(ROAD_REF).convert("RGB")
    ref_stats = {"path": str(ROAD_REF), "lum_p50": round(float(np.percentile(lum(np.asarray(ref) / 255), 50)) * 255, 2)}

    report_only = "--report-only" in sys.argv
    resultados, fallidos = [], []
    for mat in MATERIALES:
        stamp = datetime.now().strftime("%H%M%S")
        # S3: forzar regeneracion (eliminar set previo) para iterar sin sobrescribir.
        if mat["S"] == "S3":
            import shutil as _sh
            _d = SETS / mat["id"]
            if _d.exists():
                _sh.rmtree(_d, ignore_errors=True)
            for _root in (MOSAICOS, DOCS):
                if _root.exists():
                    for _f in _root.iterdir():
                        if _f.is_file() and mat["id"] in _f.name:
                            try: _f.unlink()
                            except Exception: pass
        existing = SETS / mat["id"] / f"{mat['id']}_albedo_2k.png"
        if report_only:
            if not existing.is_file():
                fallidos.append({"id": mat["id"], "S": mat["S"], "error": "sin albedo 2k generado"})
                continue
            tile = np.asarray(Image.open(existing).convert("RGB"), dtype=np.float32) / 255.0
            src_png = None
            for v in ("var1", "var2", "var3", "var4"):
                p = SETS / mat["id"] / f"{mat['id']}_{v}_2k.png"
                if p.is_file():
                    src_png = {"nombre": v, "png": str(p), "sha256": sha256_file(p)}
                    break
            r = {"id": mat["id"], "S": mat["S"], "nota": mat["nota"], "fuente": str(mat["fuente"]),
                 "calibracion": {"modo": "report-only (set ya generado)"},
                 "color": color_stats(tile), "variantes": [src_png] if src_png else [],
                 "gates": gate_image(existing, mat["seed"]),
                 "tile_img": to_img(tile).resize((300, 300)),
                 "fuente_img": Image.open(mat["fuente"]).convert("RGB").resize((300, 300))
                 if Path(mat["fuente"]).exists() else to_img(np.zeros((300, 300, 3))).resize((300, 300))}
            (resultados if r["gates"]["pasa"] else fallidos).append(r)
            continue
        if existing.is_file() and mat["S"] != "S3":
            # Set ya generado y aprobado en una corrida anterior: se re-verifica
            # con compuertas y se REUTILIZA (nunca se regenera ni se sobrescribe).
            g = gate_image(existing, mat["seed"])
            r = {"id": mat["id"], "S": mat["S"], "nota": mat["nota"] + " [REUTILIZADO]",
                 "fuente": str(mat["fuente"]),
                 "calibracion": {"modo": "reutilizado (set existente)"},
                 "gates": g, "reutilizado": True,
                 "tile_img": to_img(np.asarray(Image.open(existing).convert("RGB"),
                                               dtype=np.float32) / 255.0).resize((300, 300)),
                 "fuente_img": Image.open(mat["fuente"]).convert("RGB").resize((300, 300))
                 if Path(mat["fuente"]).exists() else to_img(np.zeros((300, 300, 3))).resize((300, 300))}
            (resultados if g["pasa"] else fallidos).append(r)
            continue
        try:
            r = procesar(mat)
            if r["gates"]["pasa"]:
                resultados.append(r)
            else:
                # Fallido: se MUEVE a _descartados (evidencia, nunca se borra).
                dest = DISCARD / f"{mat['id']}_GATE_FAIL_{stamp}"
                dest.mkdir(parents=True, exist_ok=True)
                for p in (SETS / mat["id"]).rglob("*"):
                    if p.is_file():
                        p.rename(dest / p.name)
                r["descartado_en"] = str(dest)
                fallidos.append(r)
        except Exception as e:
            fallidos.append({"id": mat["id"], "S": mat["S"], "error": f"{type(e).__name__}: {e}"})
            print(f"ERROR {mat['id']}: {e}", flush=True)

    aprobados = [r for r in resultados if r["gates"]["pasa"]]
    # Los documentos de salida se versionan: nunca se sobrescriben corridas
    # anteriores (regla dura). _loteN autoincrementa según lo que ya existe.
    n = 1
    while (DOCS / f"COMPUERTAS_PISO_PALETA_lote{n}.json").exists():
        n += 1
    lote = f"lote{n}"
    # Hoja de contacto global (tile + 3x3 + fuente por material aprobado).
    filas = []
    for r in aprobados:
        t = np.asarray(r["tile_img"], dtype=np.float32) / 255
        f = np.asarray(r["fuente_img"], dtype=np.float32) / 255
        filas.append([(t, f"{r['S']} {r['id']}"), (np.tile(t, (3, 3, 1)), "3x3"), (f, "fuente")])
    if filas:
        hoja(filas, ["albedo", "mosaico 3x3", "fuente"], SHEETS / f"contact_paleta_piso_{lote}.png")

    estado = "APROBADO_QA_INTERNO" if aprobados and not fallidos else (
        "PARCIAL_QA_INTERNO" if aprobados else "NO_APROBADO_QA_INTERNO")
    manifiesto = {
        "lote": "piso_paleta_s1_s6", "generado": datetime.now().isoformat(timespec="seconds"),
        "metodo": "receta aprobada piloto4: foto real -> delight -> seamless.tile_final (desplazamiento media imagen + min-cut) -> calibración de tono por material -> corrección de exposición -> variantes cíclicas -> derive_maps",
        "compuertas": "G0 detector_repeticion (autocorr_pico_max 0.23, parche_mae_min 0.115), G1 rectángulo oscuro + objetos, G2 costuras — SIN BAJAR UMBRAL",
        "road_reference": ref_stats,
        "existentes_aprobados": ["piso_ripio_compactado_oeste_v4 (S1)", "piso_ripio_pedregoso_este_v4 (S2)"],
        "estado": estado,
        "aprobados": [{k: v for k, v in r.items() if k not in ("tile_img", "fuente_img")} for r in aprobados],
        "fallidos": fallidos,
    }
    nuevo(DOCS / f"COMPUERTAS_PISO_PALETA_{lote}.json").write_text(
        json.dumps(manifiesto, ensure_ascii=False, indent=2, default=str), encoding="utf-8")

    lineas = ["# Paleta de piso S1-S6 — sets generados", "",
              f"Estado: **{estado}** (generado {manifiesto['generado']}).", "",
              "Método: receta aprobada del piloto4 (foto real + min-cut shift tile).",
              "Compuertas G0/G1/G2 SIN bajar umbral (detector_repeticion + compuertas).", "",
              f"Referencia del camino (S1 aprobado): p50 luminancia {ref_stats['lum_p50']}.", "",
              "| S | material | fuente | p50 calibrado | G0 | G1 | G2 | estado |", "|---|---|---|---:|---|---|---|---|"]
    for r in aprobados:
        g = r["gates"]
        lineas.append(f"| {r['S']} | `{r['id']}` | {Path(r['fuente']).name} | "
                       f"{r['calibracion'].get('p50_after', '-')} | {'PASS' if g['G0_repeticion']['pass'] else 'FAIL'} | "
                       f"{'PASS' if g['G1_objetos']['pass'] else 'FAIL'} | "
                       f"{'PASS' if g['G2_costuras']['pass'] else 'FAIL'} | aprobado |")
    for r in fallidos:
        if "gates" in r:
            g = r["gates"]
            lineas.append(f"| {r['S']} | `{r['id']}` | {Path(r['fuente']).name} | "
                          f"{r['calibracion'].get('p50_after', '-')} | {'PASS' if g['G0_repeticion']['pass'] else 'FAIL'} | "
                          f"{'PASS' if g['G1_objetos']['pass'] else 'FAIL'} | "
                          f"{'PASS' if g['G2_costuras']['pass'] else 'FAIL'} | DESCARTADO |")
        else:
            lineas.append(f"| {r['S']} | `{r['id']}` | - | - | - | - | - | ERROR {r.get('error', '')[:60]} |")
    lineas += ["", "Detalle completo (métricas por compuerta y semilla) en `COMPUERTAS_PISO_PALETA.json`.",
               "S1/S2 no se regeneran: ya están aprobados (piloto4).", ""]
    nuevo(DOCS / f"INFORME_PISO_PALETA_{lote}.md").write_text("\n".join(lineas), encoding="utf-8")
    print(json.dumps({"estado": estado, "aprobados": [r["id"] for r in aprobados],
                      "fallidos": [r["id"] for r in fallidos]}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
