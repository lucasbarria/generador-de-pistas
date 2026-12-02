"""Texturas PBR del ENTORNO del camino · 2026-11-24 (cuneta/cordón/pasto).

Receta APROBADA del piloto 4 (docs/texturas/20261123_piloto4), una foto fuente
por material, SIN quilting (la Tarea F v3 con quilting Efros-Freeman falló G0,
ver docs/texturas/20261123_tarea_f/COMPUERTAS_TAREA_F_v3.json):

  foto HEIC -> recorte zona buena -> delight (0.35-0.45) ->
  seamless.tile_final 2048 (periodizar + aplanado baja frec. + reparar saltos) ->
  corrección de exposición (wrap-gauss sigma 110, rango 0.72-1.35) ->
  variantes cíclicas var1-var4 -> derive_maps (normal/orm/height/detail) ->
  compuertas G0/G1/G2 SIN bajar umbrales.

Escribe SOLO en (si existe algo, aborta; nada se sobrescribe):
  assets_fuente/texturas_fotos/20261124_entorno_bordes/sets_pbr/<id>/
  assets_fuente/texturas_fotos/20261124_entorno_bordes/_descartados/...
  docs/texturas/contact_sheets/20261124_entorno_bordes/...
  docs/texturas/COMPUERTAS_ENTORNO_BORDES.json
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
from PIL import Image, ImageDraw, ImageFont

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
sys.path.insert(0, str(ROOT / "tools" / "texturas"))
sys.path.insert(0, str(ROOT / "tools" / "texturas" / "20261123_piloto4"))

import compuertas as c  # noqa: E402
import detector_repeticion as rep  # noqa: E402
import dds_writer  # noqa: E402
import seamless  # noqa: E402
from pbr_pipeline import (_wrap_gaussian, color_stats, delight, derive_maps,  # noqa: E402
                          load_heic, resize, seam_metrics, sha256_file)

HEIC = ROOT / "assets_fuente" / "fotos_parque_nacional" / "heic"
BASE = ROOT / "assets_fuente" / "texturas_fotos" / "20261124_entorno_bordes"
SETS = BASE / "sets_pbr"
DESC = BASE / "_descartados"
SHEETS = ROOT / "docs" / "texturas" / "contact_sheets" / "20261124_entorno_bordes"
DOCS_JSON = ROOT / "docs" / "texturas" / "COMPUERTAS_ENTORNO_BORDES.json"
TMP = Path("C:/Users/Lucas/AppData/Local/Temp/opencode/entorno_bordes_tmp")

LADO = 2048

# Candidatos por material, ordenados por el screening
# (docs/texturas/20261124_entorno_bordes/CANDIDATOS_ENTORNO_BORDES.json):
# primero el que mejor margen de G0 tiene y sin rechazos duros (celular/cielo/rojo).
# Fondo/pared/cordón/pasto salen de FOTOS DISTINTAS para no repetir contenido
# entre materiales (la revisión de la Tarea F rechazó fondo≈pared idénticos).
CANDIDATOS: dict[str, list[dict]] = {
    "tf_cuneta_fondo_v5": [
        {"foto": "IMG_7018", "caja": (0.05, 0.28, 0.95, 0.62), "delight": 0.40,
         "g0_crudo_mae": 0.1444},
        {"foto": "IMG_7014", "caja": (0.05, 0.30, 0.95, 0.75), "delight": 0.40,
         "g0_crudo_mae": 0.1522},
        {"foto": "IMG_7017", "caja": (0.05, 0.28, 0.95, 0.62), "delight": 0.40,
         "g0_crudo_mae": 0.1223},
        {"foto": "IMG_7011", "caja": (0.05, 0.35, 0.95, 0.95), "delight": 0.35,
         "g0_crudo_mae": 0.1058},
    ],
    "tf_cuneta_pared_v5": [
        {"foto": "IMG_7017", "caja": (0.05, 0.15, 0.95, 0.75), "delight": 0.45,
         "g0_crudo_mae": 0.1255},
        {"foto": "IMG_7011", "caja": (0.05, 0.10, 0.95, 0.70), "delight": 0.45,
         "g0_crudo_mae": 0.1230},
        {"foto": "IMG_7014", "caja": (0.05, 0.15, 0.95, 0.75), "delight": 0.45,
         "g0_crudo_mae": 0.1323},
        {"foto": "IMG_7018", "caja": (0.05, 0.15, 0.95, 0.75), "delight": 0.45,
         "g0_crudo_mae": 0.1388},
    ],
    "tf_cordon_ripio_v5": [
        {"foto": "IMG_7014", "caja": (0.05, 0.55, 0.95, 0.98), "delight": 0.35,
         "g0_crudo_mae": 0.1862},
        {"foto": "IMG_7018", "caja": (0.05, 0.52, 0.95, 0.86), "delight": 0.35,
         "g0_crudo_mae": 0.1265},
        {"foto": "IMG_7017", "caja": (0.05, 0.52, 0.95, 0.86), "delight": 0.35,
         "g0_crudo_mae": 0.1284},
        {"foto": "IMG_6975", "caja": (0.05, 0.45, 0.95, 0.90), "delight": 0.40,
         "g0_crudo_mae": 0.2309},
        {"foto": "IMG_7011", "caja": (0.05, 0.55, 0.95, 0.98), "delight": 0.35,
         "g0_crudo_mae": 0.1198},
    ],
    "tf_pasto_ralo_v5": [
        {"foto": "IMG_7032", "caja": (0.05, 0.08, 0.95, 0.55), "delight": 0.40,
         "g0_crudo_mae": 0.1710},
        {"foto": "IMG_6968", "caja": (0.05, 0.08, 0.95, 0.60), "delight": 0.40,
         "g0_crudo_mae": 0.1223},
        {"foto": "IMG_6983", "caja": (0.05, 0.10, 0.95, 0.75), "delight": 0.35,
         "g0_crudo_mae": 0.1161},
        {"foto": "IMG_6975", "caja": (0.05, 0.05, 0.95, 0.45), "delight": 0.45,
         "g0_crudo_mae": 0.1165},
    ],
}

# Semilla de variantes por material (variantes_v4) y semilla del detector G0.
SEEDS = {
    "tf_cuneta_fondo_v5": 511,
    "tf_cuneta_pared_v5": 523,
    "tf_cordon_ripio_v5": 547,
    "tf_pasto_ralo_v5": 563,
}
G0_SEED = {k: 701 + i for i, k in enumerate(CANDIDATOS)}


# ---------------------------------------------------------------- utilidades
def _nuevo(path: Path) -> Path:
    if path.exists():
        raise FileExistsError(f"No se sobrescribe: {path}")
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def guardar_png(path: Path, arr: np.ndarray) -> Path:
    Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)).save(_nuevo(path))
    return path


def _font(size: int):
    for p in ("C:\\Windows\\Fonts\\segoeui.ttf", "C:\\Windows\\Fonts\\arial.ttf"):
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def _json_default(o):
    if isinstance(o, Path):
        return str(o)
    if isinstance(o, np.ndarray):
        return o.tolist()
    if isinstance(o, (np.integer, np.floating, np.bool_)):
        return o.item()
    raise TypeError(f"no serializable: {type(o)}")


def cargar_fuente(nombre: str, caja) -> tuple[np.ndarray, Image.Image]:
    im, _ = load_heic(HEIC / f"{nombre}.HEIC")
    w, h = im.size
    l, t, r, b = (max(0, int(caja[0] * w)), max(0, int(caja[1] * h)),
                  min(w, int(caja[2] * w)), min(h, int(caja[3] * h)))
    crop = im.crop((l, t, r, b)).convert("RGB")
    arr = np.asarray(crop, dtype=np.float32) / 255.0
    return arr, crop


# ------------------------------------------------- receta del piloto 4 (v4)
def corregir_exposicion(tile: np.ndarray) -> tuple[np.ndarray, dict]:
    """Copia literal de generar_piloto4.corregir_exposicion (sigma 110 wrap)."""
    lum = 0.299 * tile[:, :, 0] + 0.587 * tile[:, :, 1] + 0.114 * tile[:, :, 2]
    base = _wrap_gaussian(lum, 110.0)
    med = float(np.median(base))
    corr = np.clip(med / np.maximum(base, 1e-4), 0.72, 1.35)
    out = np.clip(tile * corr[:, :, None], 0, 1)
    return out, {"sigma_px_2k": 110, "mediana_lum": round(med, 4),
                 "rango_correccion": [0.72, 1.35]}


def variantes_v4(tile: np.ndarray, size: int, seed: int) -> list[dict]:
    """Copia literal de generar_piloto4.variantes_v4: sólo desplazamientos cíclicos."""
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


def gate_image(path: Path, seed: int) -> dict:
    """Compuertas G0/G1/G2, copia de regenerar_tarea_f_v3.gate_image."""
    g2 = c.analizar_costuras(path)
    g1 = c.detectar_rectangulo_oscuro(path)
    rep_r = rep.analizar_imagen(path, side=256, periodo_tile=None, seed=seed)
    a = np.asarray(Image.open(path).convert("RGB"), dtype=np.float32) / 255.0
    red = (a[..., 0] > 0.32) & (a[..., 0] > a[..., 1] * 1.35) & (a[..., 0] > a[..., 2] * 1.25)
    blue = (a[..., 2] > a[..., 0] * 1.18) & (a[..., 2] > a[..., 1] * 1.10) & (a[..., 2] > 0.35)
    artifact = {"red_frac": round(float(red.mean()), 6),
                "blue_frac": round(float(blue.mean()), 6),
                "pass": bool(red.mean() < 0.001 and blue.mean() < 0.03)}
    g1_pass = g1["resultado"] == "PASS" and artifact["pass"]
    return {
        "G0_repeticion": {"pass": rep_r["pasa"], "razones": rep_r["razones"],
                          "autocorrelacion": rep_r["autocorrelacion_2d"],
                          "parches": rep_r["parches_desplazados"]},
        "G1_objetos": {"pass": g1_pass, "candidatos": g1["candidatos"],
                       "artifact": artifact},
        "G2_costuras": {"pass": g2["resultado"] == "PASS", "razones": g2["razones"],
                        "metricas": seam_metrics(a),
                        "max_salto": max(g2["saltos_filas"] + g2["saltos_columnas"])
                        if g2["saltos_filas"] else 0},
        "color": color_stats(a),
        "pasa": bool(rep_r["pasa"] and g1_pass and g2["resultado"] == "PASS"),
    }


def generar_tile(cand: dict, tmp_png: Path) -> tuple[np.ndarray, dict]:
    """Receta piloto4: delight -> tile_final -> corregir_exposicion (+repair G2)."""
    t0 = time.time()
    arr, _ = cargar_fuente(cand["foto"], cand["caja"])
    lit = delight(arr, cand["delight"])
    tile, meta_tile = seamless.tile_final(lit, lado=LADO)
    tile, meta_exp = corregir_exposicion(tile)
    meta = {"tile_final": meta_tile, "correccion_exposicion": meta_exp,
            "segundos": round(time.time() - t0, 1)}
    reparaciones = 0
    # La compuerta G2 es la única reparable sin tocar umbrales: iteraciones extra
    # de seamless.reparar_saltos hasta que el detector de costuras dé PASS (máx. 4).
    for _ in range(4):
        if tmp_png.exists():
            tmp_png.unlink()  # temporal propio de este intento
        guardar_png(tmp_png, tile)
        if c.analizar_costuras(tmp_png)["resultado"] == "PASS":
            break
        tile, hist = seamless.reparar_saltos(tile, max_iter=4)
        reparaciones += 1
        meta[f"reparar_saltos_extra_{reparaciones}"] = len(hist)
    meta["reparar_saltos_extra"] = reparaciones
    return tile, meta


def descartar(paths: list[Path], ficha: dict, material: str, motivo: str) -> str:
    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    dest = DESC / ts / f"{material}_{motivo}"
    dest.mkdir(parents=True, exist_ok=True)
    for p in paths:
        if p.exists():
            shutil.move(str(p), str(dest / p.name))
    (dest / "ficha.json").write_text(json.dumps(ficha, ensure_ascii=False, indent=2,
                                                default=_json_default), encoding="utf-8")
    return str(dest)


# ------------------------------------------------------------ salida set PBR
def guardar_mapa(prefix: Path, label: str, arr: np.ndarray, size: int, fmt: str) -> dict:
    arr = np.stack([arr] * 3, axis=-1) if arr.ndim == 2 else arr
    arr = resize(arr, size) if arr.shape[:2] != (size, size) else arr
    rgb = (np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)
    png = prefix.parent / f"{prefix.name}_{label}_{size // 1024}k.png"
    Image.fromarray(rgb).save(_nuevo(png))
    dds = png.with_suffix(".dds")
    info_dds = dds_writer.write_bgra(rgb, _nuevo(dds)) if fmt == "bgra" \
        else dds_writer.write_dxt1(rgb, _nuevo(dds))
    info = {"png": str(png), "dds": str(dds), "sha256": sha256_file(png),
            "dds_sha256": sha256_file(dds), "dds_info": info_dds}
    if label == "orm":
        alias = prefix.parent / f"{prefix.name}_ao_rough_h_{size // 1024}k.png"
        Image.fromarray(rgb).save(_nuevo(alias))
        info["alias_png"] = str(alias)
    return info


# ------------------------------------------------------------- hojas contacto
def contact_sheet(key: str, tile_path: Path, origin: Image.Image, out_path: Path,
                  variants: list[tuple[str, Path]], origen_label: str) -> dict:
    """Estilo regenerar_tarea_f_v3.contact_sheet: tile | 3x3 | origen | variantes."""
    n = 320
    tile = Image.open(tile_path).convert("RGB").resize((n, n), Image.Resampling.LANCZOS)
    mos = Image.fromarray(np.tile(np.asarray(tile, dtype=np.uint8), (3, 3, 1))
                          ).resize((n, n), Image.Resampling.LANCZOS)
    org = origin.convert("RGB").resize((n, n), Image.Resampling.LANCZOS)
    cols = [("tile", tile), ("3x3", mos), (origen_label, org)]
    cols += [(v[0], Image.open(v[1]).convert("RGB").resize((n, n), Image.Resampling.LANCZOS))
             for v in variants]
    sheet = Image.new("RGB", (n * len(cols), n + 34), (245, 245, 245))
    d = ImageDraw.Draw(sheet)
    f, fs = _font(14), _font(11)
    for i, (lab, im) in enumerate(cols):
        sheet.paste(im, (i * n, 34))
        d.text((i * n + 6, 8), f"{key} {lab}" if i < 2 else lab,
               fill=(10, 10, 10), font=f if i < 2 else fs)
    sheet.save(_nuevo(out_path), quality=92)
    return {"path": str(out_path), "bytes": out_path.stat().st_size}


def maps_sheet(materiales: list[dict], out_path: Path) -> dict:
    """albedo | normal | ORM | altura | detalle, una fila por material."""
    panel, lh = 300, 30
    sheet = Image.new("RGB", (5 * panel, len(materiales) * (panel + lh)), (245, 245, 245))
    d = ImageDraw.Draw(sheet)
    f = _font(16)
    for i, m in enumerate(materiales):
        y = i * (panel + lh)
        ims = [Image.open(m["archivos"][k][s][p]).convert("RGB").resize((panel, panel), Image.Resampling.LANCZOS)
               for k, s, p in (("albedo", "2k", "png"), ("normal", "2k", "png"),
                               ("orm", "2k", "png"), ("height", "2k", "png"),
                               ("detail", "1k", "png"))]
        for j, im in enumerate(ims):
            sheet.paste(im, (j * panel, y + lh))
        d.text((8, y + 5), m["id"], fill=(10, 10, 10), font=f)
        for j, name in enumerate(["albedo", "normal", "ORM", "altura", "detalle"]):
            d.text((j * panel + 8, y + lh + 6), name, fill=(20, 20, 20), font=f)
    sheet.save(_nuevo(out_path), quality=92)
    return {"path": str(out_path), "bytes": out_path.stat().st_size}


# --------------------------------------------------------------------- main
def procesar_material(key: str) -> dict:
    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    tries, chosen = [], None
    for k, cand in enumerate(CANDIDATOS[key]):
        tmp_png = TMP / f"{key}_cand{k}_albedo_2k.png"
        if tmp_png.exists():
            tmp_png.unlink()  # sólo temporales propios
        tile, meta = generar_tile(cand, tmp_png)
        g = gate_image(tmp_png, seed=G0_SEED[key] + k)
        try_info = {
            "cand": k, "foto": cand["foto"], "caja": list(cand["caja"]),
            "delight": cand["delight"], "g0_crudo_mae": cand["g0_crudo_mae"],
            "g0_seed": G0_SEED[key] + k,
            "pipeline": meta, "gates": g,
        }
        mae = g["G0_repeticion"]["parches"]["mae"]
        pico = g["G0_repeticion"]["autocorrelacion"]["pico"]
        print(f"  {key} cand{k} {cand['foto']} {cand['caja']} -> "
              f"G0={g['G0_repeticion']['pass']} (mae={mae} pico={pico}) "
              f"G1={g['G1_objetos']['pass']} G2={g['G2_costuras']['pass']} "
              f"[+{meta['reparar_saltos_extra']} rep] pasa={g['pasa']}")
        if g["pasa"]:
            chosen = {"cand": cand, "k": k, "tile": tile, "gates": g, "meta": meta,
                      "try_info": try_info, "tmp_png": tmp_png}
            tries.append(try_info)
            break
        motivo = ("G0_FAIL" if not g["G0_repeticion"]["pass"]
                  else "G1_FAIL" if not g["G1_objetos"]["pass"] else "G2_FAIL")
        try_info["descartado_motivo"] = motivo
        dest = descartar([tmp_png], try_info, key, f"cand{k}_{motivo}")
        try_info["discarded_to"] = dest
        tries.append(try_info)

    if chosen is None:
        return {"id": key, "aprobado": False, "tries": tries, "archivos": {},
                "razon": "ningún candidato pasó G0/G1/G2 (salidas en _descartados)"}

    # ---- variantes (desplazamientos cíclicos del tile aprobado)
    seed = SEEDS[key]
    carpeta = SETS / key
    prefix = carpeta / key
    tile = chosen["tile"]
    chosen["tmp_png"].unlink()  # temporal propio; el albedo definitivo lo escribe guardar_mapa

    vars_out, var_paths = [], []
    for iv, v in enumerate(variantes_v4(tile, 1024, seed)):
        png = carpeta / f"{key}_{v['nombre']}_2k.png"
        guardar_png(png, v["tile"])
        mpng = carpeta / f"{key}_{v['nombre']}_mascara_1k.png"
        guardar_png(mpng, v["mascara"])
        vg = gate_image(png, seed=900 + iv)
        vars_out.append({"nombre": v["nombre"], "png": str(png), "sha256": sha256_file(png),
                         "mascara": str(mpng), "gates": vg})
        var_paths.append((v["nombre"], png))
        print(f"    {v['nombre']}: pasa={vg['pasa']} "
              f"(G0={vg['G0_repeticion']['pass']} G2={vg['G2_costuras']['pass']})")

    # ---- mapas derivados
    maps = derive_maps(tile)
    hp = tile - _wrap_gaussian(tile, 6.0)
    pico_det = max(float(np.abs(hp).max()), 1e-6)
    detail = np.clip(0.5 + hp / (2 * pico_det), 0, 1)

    archivos = {}
    for label, data, fmt in (("albedo", tile, "dxt1"), ("normal", maps["normal"], "dxt1"),
                             ("orm", maps["orm"], "bgra"), ("height", maps["height"], "dxt1")):
        archivos[label] = {"2k": guardar_mapa(prefix, label, data, 2048, fmt),
                          "1k": guardar_mapa(prefix, label, data, 1024, fmt)}
    archivos["detail"] = {"1k": guardar_mapa(prefix, "detail", detail, 1024, "dxt1")}

    _, origin_crop = cargar_fuente(chosen["cand"]["foto"], chosen["cand"]["caja"])
    hoja = contact_sheet(key, Path(archivos["albedo"]["2k"]["png"]), origin_crop,
                         SHEETS / f"contact_{key}_v5_3x3.png", var_paths,
                         f"origen {chosen['cand']['foto']} {list(chosen['cand']['caja'])}")

    return {
        "id": key, "aprobado": True, "tries": tries,
        "elegido": {"cand": chosen["k"], "foto": chosen["cand"]["foto"],
                    "caja": list(chosen["cand"]["caja"]),
                    "delight": chosen["cand"]["delight"],
                    "pipeline": chosen["meta"], "gates": chosen["gates"],
                    "por_que": (f"mejor margen G0 del screening sin rechazos duros "
                                f"(mae crudo {chosen['cand']['g0_crudo_mae']}); "
                                f"fotos distintas por material para evitar fondos "
                                f"idénticos entre materiales")},
        "variantes": vars_out, "archivos": archivos, "hoja_contacto": hoja,
        "color": chosen["gates"]["color"],
    }


def main() -> int:
    if TMP.exists():
        shutil.rmtree(TMP)
    TMP.mkdir(parents=True, exist_ok=True)
    SETS.mkdir(parents=True, exist_ok=True)
    SHEETS.mkdir(parents=True, exist_ok=True)
    if DOCS_JSON.exists():
        raise FileExistsError(f"No se sobrescribe: {DOCS_JSON}")

    print("== Entorno bordes v5 · receta piloto4 · compuertas sin bajar umbral ==")
    resultados = [procesar_material(k) for k in CANDIDATOS]

    aprobados = [r for r in resultados if r["aprobado"]]
    hoja_albedo = None
    if aprobados:
        panel, lh = 360, 30
        sheet = Image.new("RGB", (3 * panel, len(aprobados) * (panel + lh)), (245, 245, 245))
        d = ImageDraw.Draw(sheet)
        f = _font(16)
        for i, m in enumerate(aprobados):
            y = i * (panel + lh)
            tile = Image.open(m["archivos"]["albedo"]["2k"]["png"]).convert("RGB")
            p = tile.resize((panel, panel), Image.Resampling.LANCZOS)
            mos = Image.fromarray(np.tile(np.asarray(p, dtype=np.uint8), (3, 3, 1))
                                  ).resize((panel, panel), Image.Resampling.LANCZOS)
            _, org = cargar_fuente(m["elegido"]["foto"], m["elegido"]["caja"])
            org = org.convert("RGB").resize((panel, panel), Image.Resampling.LANCZOS)
            for j, im in enumerate((p, mos, org)):
                sheet.paste(im, (j * panel, y + lh))
            d.text((8, y + 5), f"{m['id']} · fuente {m['elegido']['foto']}",
                   fill=(10, 10, 10), font=f)
            for j, lab in enumerate(["albedo 2k", "mosaico 3x3", "foto origen"]):
                d.text((j * panel + 8, y + lh + 6), lab, fill=(20, 20, 20), font=f)
        hoja_albedo = SHEETS / "contact_entorno_bordes_v5_albedo.png"
        sheet.save(_nuevo(hoja_albedo), quality=92)
        maps_sheet(aprobados, SHEETS / "contact_entorno_bordes_v5_mapas.png")

    todo_ok = all(r["aprobado"] for r in resultados)
    doc = {
        "tarea": "Entorno del camino v5 · cuneta_fondo / cuneta_pared / cordon_ripio / pasto_ralo",
        "fecha": datetime.now().isoformat(timespec="seconds"),
        "estado": "APROBADO_QA_INTERNO" if todo_ok else "NO_APROBADO_QA_INTERNO",
        "estado_nota": ("APROBADO_QA_INTERNO sólo si TODOS los materiales pasan G0/G1/G2 "
                        "sin bajar umbrales; revisión visual de Lucas pendiente."),
        "metodo": {
            "receta": "piloto4 (docs/texturas/20261123_piloto4/generar_piloto4.py): una foto "
                      "fuente por material, delight pbr_pipeline 0.35-0.45, "
                      "seamless.tile_final 2048 (periodizar+aplanado+reparar_saltos), "
                      "corrección de exposición wrap-gauss sigma 110, variantes cíclicas "
                      "var1-var4, derive_maps normal/orm/height/detail",
            "sin_quilting": "NO se repite el método Efros-Freeman de la Tarea F v3 "
                            "(falló G0 en las 4 texturas, COMPUERTAS_TAREA_F_v3.json)",
            "fuente_fotos": str(HEIC) + " (HEIC originales; los JPG de "
                            "fotos_bordes_lucas_20261123 son la misma toma a media resolución)",
            "fotos_excluidas": "IMG_6970/6971/6972/6974/7006/7007 (celular de escala)",
            "screening": "docs/texturas/20261124_entorno_bordes/CANDIDATOS_ENTORNO_BORDES.json",
            "descartados": str(DESC),
        },
        "gates": {
            "G0_repeticion": {"script": "tools/texturas/detector_repeticion.py v1.0 sin modificar",
                              "llamada": "analizar_imagen(side=256, periodo_tile=None)",
                              "umbrales": rep.UMBRALES,
                              "nota_seed": "semilla por intento registrada en cada "
                                           "try_info.g0_seed (= 701..704 + índice de candidato)"},
            "G1_objetos": "compuertas.detectar_rectangulo_oscuro + heurística rojo/azul",
            "G2_costuras": "compuertas.analizar_costuras (aplicada al albedo y a TODAS "
                           "las variantes; reparación con seamless.reparar_saltos, "
                           "umbrales intactos)",
            "referencia_camino": "assets_fuente/texturas_fotos/20261123_piloto4/sets_pbr/"
                                 "piso_ripio_compactado_oeste_v4/piso_ripio_compactado_oeste_v4_albedo_2k.png",
        },
        "resultados": resultados,
        "hojas_contacto": {
            "por_material": [r["hoja_contacto"] for r in resultados if r["aprobado"]],
            "albedo_todos": str(hoja_albedo) if hoja_albedo else None,
            "mapas_todos": str(SHEETS / "contact_entorno_bordes_v5_mapas.png") if aprobados else None,
            "candidatos_screening": "docs/texturas/contact_sheets/20261124_entorno_bordes/",
        },
        "resumen": {
            m["id"]: {
                "aprobado": m["aprobado"],
                "fuente": m.get("elegido", {}).get("foto"),
                "caja": m.get("elegido", {}).get("caja"),
                "mae_parches": m.get("elegido", {}).get("gates", {})
                               .get("G0_repeticion", {}).get("parches", {}).get("mae"),
                "pico_autocorr": m.get("elegido", {}).get("gates", {})
                                 .get("G0_repeticion", {}).get("autocorrelacion", {}).get("pico"),
                "g2": m.get("elegido", {}).get("gates", {}).get("G2_costuras", {}).get("pass"),
                "variantes_ok": all(v["gates"]["pasa"] for v in m.get("variantes", []))
                                if m.get("variantes") else None,
            } for m in resultados
        },
    }
    DOCS_JSON.write_text(json.dumps(doc, ensure_ascii=False, indent=2,
                                    default=_json_default), encoding="utf-8")
    shutil.rmtree(TMP, ignore_errors=True)
    print(f"\nESTADO: {doc['estado']}")
    print("JSON:", DOCS_JSON)
    for k, v in doc["resumen"].items():
        print(f"  {k}: aprobado={v['aprobado']} fuente={v['fuente']} mae={v['mae_parches']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
