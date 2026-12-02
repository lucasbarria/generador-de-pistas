"""Horizonte 2026-11-24: textura tileable del campo lejano de estepa ocre.

Fuente: IMG_6872.HEIC (Río Grande, foto propia de Lucas, la única toma del
lateral/campo según photo_ranking.csv: "banquina de pasto con talud suave,
transición tierra-vegetación hacia el campo").

Receta APROBADA (piloto4, compuertas sin bajar umbral):
  UNA foto fuente -> delight -> tile por desplazamiento con corte de mínimo
  error (tile_shift_v3.mincut_shift_tile) -> corrección de exposición
  wrap-gaussiana (como corregir_exposicion del piloto4) -> reparar_saltos
  (seamless, hasta que G2 da PASS) -> variantes cíclicas -> derive_maps.

El quilting multi-foto de la Tarea F v3 FALLÓ G0 y no se repite.
El aplanado fuerte de seamless.tile_final (0.85) desatura el pasto (B 41->70)
y aplana las matas hasta fallar G0; se documenta como intento y se usa la
cadena mincut+expo+reparar, también aprobada (pilotos 1/v3).

Escribe SOLO en (nada existente se sobrescribe; si existe, aborta):
  assets_fuente/texturas_fotos/20261124_horizonte/sets_pbr/estepa_ocre_lejana_v1/
  assets_fuente/texturas_fotos/20261124_horizonte/_descartados/<marca_de_tiempo>/
  docs/texturas/COMPUERTAS_HORIZONTE.json
  docs/texturas/MANIFIESTO_HORIZONTE.json
  docs/texturas/contact_sheets/20261124_horizonte/

Uso:  python tools/texturas/20261124_horizonte/generar_horizonte_v1.py
"""
from __future__ import annotations

import json
import sys
from datetime import datetime
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
sys.path.insert(0, str(ROOT / "tools" / "texturas"))
sys.path.insert(0, str(ROOT / "tools" / "texturas" / "20261123_piloto4"))

import detector_repeticion as rep  # noqa: E402
import compuertas as c  # noqa: E402
import seamless  # noqa: E402
from tile_shift_v3 import mincut_shift_tile  # noqa: E402
from dds_writer import write_bgra, write_dxt1  # noqa: E402
from pbr_pipeline import (_font, _wrap_gaussian, color_stats, delight, derive_maps,
                          load_heic, resize, seam_metrics, sha256_file)  # noqa: E402

ORIGINALES = Path("C:/Users/Lucas/Downloads/RIO_GRANDE_ANALISIS/ORIGINALES")
FOTOS_REF = ROOT / "presets" / "pisos" / "ripio_rio_grande" / "fotos_referencia"
CAPTURAS_V10 = ROOT / "docs" / "evidence" / "v10_para_claude"
BASE = ROOT / "assets_fuente" / "texturas_fotos" / "20261124_horizonte"
SETS = BASE / "sets_pbr"
DESCARTADOS = BASE / "_descartados"
DOCS = ROOT / "docs" / "texturas"
SHEETS = DOCS / "contact_sheets" / "20261124_horizonte"
ID = "estepa_ocre_lejana_v1"
FUENTE = "IMG_6872.HEIC"
SEEDS_G0 = (731, 845, 959)
SEED_VARIANTES = 1101

# Intentos, en orden. Cada uno usa piezas de la receta aprobada.
INTENTOS = [
    {"nombre": "intento01_campo_lejano_tile_final", "crop": (632, 2273, 2391, 4032),
     "delight": 0.35, "cadena": "tile_final",
     "nota": "recorte grande del campo (pasto a 10-100 m): sale liso y el aplanado "
             "0.85 de tile_final desatura (B 41->70) y aplana las matas"},
    {"nombre": "intento02_campo_lejano_mincut", "crop": (632, 2273, 2391, 4032),
     "delight": 0.25, "cadena": "mincut+expo",
     "nota": "mincut conserva el ocre saturado, pero el recorte lejano sigue siendo "
             "liso (MAE<0.115) y sin reparar la costura del corte salta (G2)"},
    {"nombre": "intento03_cercano_y2900", "crop": (632, 2900, 1764, 4032),
     "delight": 0.25, "cadena": "mincut+expo+reparar",
     "nota": "pasa G0 pero con margen <0.003 según la semilla (0.1158-0.1202): "
             "demasiado justo para aprobar"},
    {"nombre": "intento04_cercano_y3000", "crop": (632, 3000, 1664, 4032),
     "delight": 0.25, "cadena": "mincut+expo+reparar",
     "nota": "pasto más cercano (más matas por tile): margen sano de G0"},
]


def nuevo(path: Path) -> Path:
    if path.exists():
        raise FileExistsError(f"No se sobrescribe: {path}")
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def guardar_png(path: Path, arr: np.ndarray) -> Path:
    Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)).save(nuevo(path))
    return path


def expo_corr(tile: np.ndarray) -> tuple[np.ndarray, dict]:
    """Corrección de exposición wrap-gaussiana (equivalente a corregir_exposicion
    del piloto4: quita el gradiente de iluminación sin tocar el detalle)."""
    lum = 0.299 * tile[:, :, 0] + 0.587 * tile[:, :, 1] + 0.114 * tile[:, :, 2]
    base = _wrap_gaussian(lum, 110.0)
    med = float(np.median(base))
    corr = np.clip(med / np.maximum(base, 1e-4), 0.72, 1.35)
    out = np.clip(tile * corr[:, :, None], 0, 1)
    return out, {"sigma_px_2k": 110, "mediana_lum": round(med, 4),
                 "rango_correccion": [0.72, 1.35]}


def generar_tile(arr: np.ndarray, it: dict) -> tuple[np.ndarray, dict]:
    lit = delight(arr, it["delight"])
    pasos = {"delight": it["delight"]}
    if it["cadena"] == "tile_final":
        tile, meta = seamless.tile_final(lit)
        pasos["tile_final"] = meta
    else:
        tile_u8, corte = mincut_shift_tile((np.clip(lit, 0, 1) * 255).astype(np.uint8), 2048)
        tile = tile_u8.astype(np.float32) / 255.0
        pasos["mincut_shift_tile"] = corte
        tile, expo = expo_corr(tile)
        pasos["correccion_exposicion"] = expo
        if it["cadena"].endswith("+reparar"):
            tile, hist = seamless.reparar_saltos(tile)
            pasos["reparar_saltos"] = {"iteraciones": len(hist), "historia": hist}
    return tile, pasos


def gate_full(path: Path, seeds=SEEDS_G0) -> dict:
    """G0 (por semilla), G1 (rectángulo oscuro + rojo/azul), G2 (costuras)."""
    a = np.asarray(Image.open(path).convert("RGB"), dtype=np.float32) / 255.0
    g1 = c.detectar_rectangulo_oscuro(path)
    red = (a[..., 0] > 0.32) & (a[..., 0] > a[..., 1] * 1.35) & (a[..., 0] > a[..., 2] * 1.25)
    blue = (a[..., 2] > a[..., 0] * 1.18) & (a[..., 2] > a[..., 1] * 1.10) & (a[..., 2] > 0.35)
    artifact = {"red_frac": round(float(red.mean()), 6), "blue_frac": round(float(blue.mean()), 6),
                "pass": bool(red.mean() < 0.001 and blue.mean() < 0.03)}
    g2 = c.analizar_costuras(path)
    g0s = []
    for sd in seeds:
        r = rep.analizar_imagen(path, side=256, periodo_tile=None, seed=sd)
        g0s.append({"seed": sd, "pass": r["pasa"],
                    "mae": r["parches_desplazados"]["mae"],
                    "pico": r["autocorrelacion_2d"]["pico"],
                    "razones": r["razones"]})
    g1_pass = g1["resultado"] == "PASS" and artifact["pass"]
    return {"G0_por_semilla": g0s, "G0_pass": all(g["pass"] for g in g0s),
            "G1": {"pass": g1_pass, "candidatos": g1["candidatos"], "artifact": artifact},
            "G2": {"pass": g2["resultado"] == "PASS", "razones": g2["razones"][:4],
                   "max_salto": round(max(g2["saltos_filas"] + g2["saltos_columnas"]), 3)
                   if g2["saltos_filas"] else 0},
            "color": color_stats(a),
            "seam_metrics": seam_metrics(a),
            "pass": bool(all(g["pass"] for g in g0s) and g1_pass and g2["resultado"] == "PASS")}


def gate_mosaico_3x3(path: Path, seed: int = 1234) -> dict:
    """G0 sobre el mosaico 3x3 (periodo 256 excluido: la retícula es esperada)."""
    arr = np.asarray(Image.open(path).convert("RGB").resize((256, 256), Image.Resampling.LANCZOS),
                     dtype=np.float32) / 255.0
    mosaico = np.tile(arr, (3, 3, 1))
    big = np.asarray(Image.fromarray((mosaico * 255 + 0.5).astype(np.uint8)).resize(
        (768, 768), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0
    auto = rep._autocorr_pico(big, rep.UMBRALES["radio_exclusion_px"], periodo=256)
    par = rep._parche_mae(big, periodo=256, seed=seed)
    razones = []
    if not auto["pasa"]:
        razones.append(f"pico autocorr {auto['pico']} con grilla {auto['grilla_media']}")
    if not par["pasa"]:
        razones.append(f"MAE {par['mae']} < {par['umbral']}")
    return {"pico": auto["pico"], "grilla_media": auto["grilla_media"],
            "mae": par["mae"], "pass": not razones, "razones": razones}


def variantes_v4(tile: np.ndarray, size: int, seed: int) -> list[dict]:
    """Variantes por desplazamiento cíclico + máscara estocástica envolvente.

    Por variante se prueban desplazamientos en orden hasta que uno pasa TODAS
    las compuertas (G1 puede marcar un parche oscuro alineado como rectángulo:
    se prueba el siguiente desplazamiento, sin tocar umbrales).
    """
    n = tile.shape[0]
    configs = (
        ("var1", [(0, 0)]),
        ("var2", [(n // 3, n // 5)]),
        ("var3", [(2 * n // 3, 2 * n // 5), (n // 7, 3 * n // 7), (3 * n // 8, n // 2)]),
        ("var4", [(n // 2, n // 2), (n // 5, 4 * n // 5)]),
    )
    out = []
    for i, (name, shifts) in enumerate(configs):
        rng = np.random.default_rng(seed + 17 * (i + 1))
        ruido = rng.random((size, size), dtype=np.float32)
        m = _wrap_gaussian(ruido, max(6.0, size * 0.012))
        lo, hi = float(m.min()), float(m.max())
        mascara = np.clip((m - lo) / max(1e-6, hi - lo), 0, 1)
        intentos = []
        for dy, dx in shifts:
            v = np.roll(np.roll(tile, dy, axis=0), dx, axis=1)
            intentos.append({"nombre": name, "dy": int(dy), "dx": int(dx),
                             "tile": np.ascontiguousarray(v), "mascara": mascara})
        out.append(intentos)
    return out


def guardar_mapa(prefix: Path, label: str, arr: np.ndarray, size: int, fmt: str) -> dict:
    arr = np.stack([arr] * 3, axis=-1) if arr.ndim == 2 else arr
    arr = resize(arr, size) if arr.shape[:2] != (size, size) else arr
    rgb = (np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)
    png = prefix.parent / f"{prefix.name}_{label}_{size // 1024}k.png"
    Image.fromarray(rgb).save(nuevo(png))
    dds = png.with_suffix(".dds")
    info_dds = write_bgra(rgb, nuevo(dds)) if fmt == "bgra" else write_dxt1(rgb, nuevo(dds))
    info = {"png": str(png.relative_to(ROOT)), "dds": str(dds.relative_to(ROOT)),
            "sha256": sha256_file(png), "dds_sha256": sha256_file(dds), "dds_info": info_dds}
    if label == "orm":
        alias = prefix.parent / f"{prefix.name}_ao_rough_h_{size // 1024}k.png"
        Image.fromarray(rgb).save(nuevo(alias))
        info["alias_png"] = str(alias.relative_to(ROOT))
    return info


def hoja(filas: list[list[tuple]], titulos: list[str], path: Path, panel: int = 300) -> dict:
    h = 32
    sheet = Image.new("RGB", (len(titulos) * panel, len(filas) * (panel + h)), (245, 245, 245))
    for i, fila in enumerate(filas):
        y = i * (panel + h)
        for j, (arr, pie) in enumerate(fila):
            if isinstance(arr, Image.Image):
                arr = np.asarray(arr, dtype=np.float32) / 255.0
            im = Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)
                                 ).resize((panel, panel), Image.Resampling.LANCZOS)
            sheet.paste(im, (j * panel, y + h))
            d = ImageDraw.Draw(sheet)
            d.text((j * panel + 8, y + 8), pie if pie else titulos[j], fill=(10, 10, 10), font=_font(13))
    sheet.save(nuevo(path))
    return {"path": str(path.relative_to(ROOT)), "bytes": path.stat().st_size}


def mini(arr: np.ndarray, lado: int = 300) -> Image.Image:
    return Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)
                           ).resize((lado, lado), Image.Resampling.LANCZOS)


def medir_color_calibracion() -> dict:
    """Números reales para el spec anti-violeta: fotos de Lucas vs captura v10."""
    def banda_cielo_campo(path: Path) -> dict | None:
        a = np.asarray(Image.open(path).convert("RGB"), dtype=np.float32) / 255.0
        h, w = a.shape[:2]
        br = np.median(a[:, :, 2] - a[:, :, 0], axis=1)
        yh = None
        for y in range(0, h - 100, 10):
            if np.median(br[y:y + 40]) < 0.015:
                yh = y
                break
        if yh is None:
            return None
        cielo = a[max(0, yh - int(h * 0.05)):yh, int(w * 0.1):int(w * 0.9)]
        bruma = a[yh:yh + int(h * 0.06), int(w * 0.1):int(w * 0.9)]
        campo = a[yh + int(h * 0.25):, int(w * 0.1):int(w * 0.9)]
        med = lambda x: [round(float(v) * 255, 1) for v in np.median(x.reshape(-1, x.shape[-1]), axis=0)]
        return {"cielo_horizonte": med(cielo), "campo_brumoso": med(bruma), "campo_cercano": med(campo)}

    fotos = {}
    for num in (6872, 6890, 6891, 6893, 6894, 6895):
        p = FOTOS_REF / f"IMG_{num}.jpg"
        if p.exists():
            fotos[f"IMG_{num}"] = banda_cielo_campo(p)
    v10 = {}
    for name in ("01_camino_adelante.png", "04_camino_adelante_sector05.png"):
        p = CAPTURAS_V10 / name
        if p.exists():
            a = np.asarray(Image.open(p).convert("RGB"), dtype=np.float32) / 255.0
            h, w = a.shape[:2]
            rows = np.median(a[:, int(w * 0.2):int(w * 0.8)], axis=1)
            br = rows[:, 2] - rows[:, 0]
            borde = next((y for y in range(10, h) if br[max(0, y - 10):y + 10].mean() > 20 and br[y] < 8), 232)
            v10[name] = {
                "cielo_alto": [round(float(v) * 255, 1) for v in np.median(a[:borde // 3].reshape(-1, 3), axis=0)],
                "lomas_bajo_horizonte": [round(float(v) * 255, 1)
                                         for v in np.median(a[borde:borde + int(h * 0.08)].reshape(-1, 3), axis=0)],
            }
    return {"fotos_rio_grande": fotos, "captura_v10_AC": v10}


def main() -> None:
    t0 = datetime.now()
    im, exif = load_heic(ORIGINALES / FUENTE)
    marca = t0.strftime("%Y%m%d_%H%M%S")
    resultado = {"tarea": "Horizonte de estepa ocre — campo lejano tileable (IMG_6872)",
                 "fecha": t0.isoformat(timespec="seconds"),
                 "fuente": str(ORIGINALES / FUENTE),
                 "exif": {"fecha": exif.get("DateTimeOriginal") or exif.get("DateTime", ""),
                          "camara": exif.get("Model", "")},
                 "gates": {"G0": "detector_repeticion.analizar_imagen side=256 periodo_tile=None "
                                 "(autocorr_pico_max 0.23, grilla 0.33, parche_mae_min 0.115)",
                           "G1": "compuertas.detectar_rectangulo_oscuro + heurística rojo/azul "
                                 "(red<0.001, blue<0.03)",
                           "G2": "compuertas.analizar_costuras (salto>=10 y z>=4)"},
                 "receta": "delight -> mincut_shift_tile -> corrección de exposición wrap-gaussiana "
                           "-> reparar_saltos -> variantes cíclicas -> derive_maps (piloto4, sin quilting)",
                 "intentos": [], "estado": "NO_APROBADO_QA_INTERNO"}

    elegido = None
    for it in INTENTOS:
        arr = np.asarray(im.crop(it["crop"]), dtype=np.float32) / 255.0
        tile, pasos = generar_tile(arr, it)
        es_elegido = it["nombre"].endswith("y3000")
        # Todo intento se mide primero en _descartados/; solo si el elegido pasa
        # TODAS las compuertas se materializa el set final en sets_pbr/.
        carpeta_dest = DESCARTADOS / f"{marca}_{it['nombre']}"
        p_alb = carpeta_dest / f"{it['nombre']}_albedo_2k.png"
        guardar_png(p_alb, tile)
        gates = gate_full(p_alb)
        registro = {"nombre": it["nombre"], "crop": list(it["crop"]), "delight": it["delight"],
                    "cadena": it["cadena"], "pasos": pasos, "nota": it["nota"],
                    "albedo": str(p_alb.relative_to(ROOT)), "gates": gates, "pass": gates["pass"]}
        resultado["intentos"].append(registro)
        maes = [g["mae"] for g in gates["G0_por_semilla"]]
        print(f"{it['nombre']}: G0={gates['G0_pass']} mae={maes} G1={gates['G1']['pass']} "
              f"G2={gates['G2']['pass']} salto={gates['G2']['max_salto']}")
        if es_elegido and gates["pass"]:
            elegido = (registro, tile, arr)
        (carpeta_dest / "metricas.json").write_text(
            json.dumps(registro, ensure_ascii=False, indent=2), encoding="utf-8")

    if elegido is None:
        resultado["estado"] = "BLOQUEADO_GATES"
        nuevo(DOCS / "COMPUERTAS_HORIZONTE.json").write_text(
            json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
        print("NINGÚN INTENTO PASÓ LAS COMPUERTAS: ver COMPUERTAS_HORIZONTE.json")
        return

    reg, tile, arr_fuente = elegido
    carpeta = SETS / ID
    prefix = carpeta / ID
    p_alb_final = carpeta / f"{ID}_albedo_2k.png"
    reg["albedo_final"] = str(p_alb_final.relative_to(ROOT))

    # ---- mapas PBR + detail (formato igual a piso_ripio_compactado_oeste_v4) ----
    maps = derive_maps(tile)
    hp = tile - _wrap_gaussian(tile, 6.0)
    pico = max(float(np.abs(hp).max()), 1e-6)
    detail = np.clip(0.5 + hp / (2 * pico), 0, 1)
    archivos = {}
    for label, data, fmt in (("albedo", tile, "dxt1"), ("normal", maps["normal"], "dxt1"),
                             ("orm", maps["orm"], "bgra"), ("height", maps["height"], "dxt1")):
        archivos[label] = {"2k": guardar_mapa(prefix, label, data, 2048, fmt),
                           "1k": guardar_mapa(prefix, label, data, 1024, fmt)}
    archivos["detail"] = {"1k": guardar_mapa(prefix, "detail", detail, 1024, "dxt1")}

    # ---- variantes cíclicas + máscaras + compuertas por variante ----
    import shutil
    trydir = Path("C:/Users/Lucas/AppData/Local/Temp/opencode") / "tries_horizonte"
    trydir.mkdir(parents=True, exist_ok=True)
    variantes = []
    for grupo in variantes_v4(tile, 1024, SEED_VARIANTES):
        tries = []
        elegida = None
        for v in grupo:
            p_try = trydir / f"{ID}_{v['nombre']}_dy{v['dy']}_dx{v['dx']}_2k.png"
            guardar_png(p_try, v["tile"])
            g = gate_full(p_try, seeds=(SEED_VARIANTES,))
            tr = {"dy": v["dy"], "dx": v["dx"],
                  "mae": [x["mae"] for x in g["G0_por_semilla"]],
                  "G0_pass": g["G0_pass"], "G1_pass": g["G1"]["pass"],
                  "G2_pass": g["G2"]["pass"], "pass": g["pass"]}
            if g["pass"] and elegida is None:
                tr["resultado"] = "ELEGIDA"
                elegida = (v, g)
            else:
                tr["resultado"] = "NO_ELEGIDA"
                dest = DESCARTADOS / f"{marca}_variante_{v['nombre']}_dy{v['dy']}_dx{v['dx']}"
                dest.mkdir(parents=True, exist_ok=True)
                shutil.copy2(p_try, dest / f"{ID}_{v['nombre']}_2k.png")
                tr["png_conservado"] = str((dest / f"{ID}_{v['nombre']}_2k.png").relative_to(ROOT))
            tries.append(tr)
            p_try.unlink()
            print(f"{v['nombre']} (dy={v['dy']},dx={v['dx']}): G0={g['G0_pass']} "
                  f"mae={tr['mae']} G1={g['G1']['pass']} G2={g['G2']['pass']} -> {tr['resultado']}")
            if elegida:
                break
        if elegida is None:
            # ningún desplazamiento pasó: se conserva el último para inspección,
            # el lote queda NO_APROBADO_QA_INTERNO.
            v = grupo[-1]
            t = tries[-1]
            g = {"G0_por_semilla": [{"seed": SEED_VARIANTES, "pass": t["G0_pass"], "mae": t["mae"][0]}],
                 "G0_pass": t["G0_pass"], "G1": {"pass": t["G1_pass"]},
                 "G2": {"pass": t["G2_pass"]}, "pass": False}
        png = carpeta / f"{ID}_{v['nombre']}_2k.png"
        guardar_png(png, v["tile"])
        mpng = carpeta / f"{ID}_{v['nombre']}_mascara_1k.png"
        guardar_png(mpng, v["mascara"])
        pequeno = resize(v["tile"], 384)
        mosaico = np.tile(pequeno, (3, 3, 1))
        mos_png = SHEETS / "mosaicos" / f"{ID}_{v['nombre']}_mosaico_3x3.png"
        guardar_png(mos_png, mosaico)
        variantes.append({"nombre": v["nombre"], "png": str(png.relative_to(ROOT)),
                          "sha256": sha256_file(png), "mascara": str(mpng.relative_to(ROOT)),
                          "mosaico_3x3": str(mos_png.relative_to(ROOT)),
                          "desplazamiento": {"dy": v["dy"], "dx": v["dx"]},
                          "intentos": tries, "gates": g, "pass": g["pass"]})

    # ---- G0 del mosaico 3x3 del albedo ----
    mosaic_gate = gate_mosaico_3x3(carpeta / f"{ID}_albedo_2k.png")
    print(f"mosaico 3x3: {mosaic_gate['pass']} (pico={mosaic_gate['pico']} mae={mosaic_gate['mae']})")

    # ---- color de referencia del tile (calibración) ----
    med = np.median(tile.reshape(-1, 3), axis=0) * 255
    color_tile = {"rgb_mediana": [round(float(x), 1) for x in med],
                  "b_sobre_r": round(float(med[2] / max(med[0], 1)), 3)}
    calibracion = medir_color_calibracion()

    # ---- hojas de contacto ----
    fuente_mini = mini(arr_fuente)
    hojas = []
    hojas.append(hoja([[(tile, ""), (np.tile(mini(tile, 300), (3, 3, 1)), "mosaico 3x3"),
                        (np.asarray(fuente_mini) / 255.0, "fuente IMG_6872")]],
                      ["albedo", "mosaico 3x3", "fuente"],
                      SHEETS / "contact_horizonte_albedo.png", 300))
    hojas.append(hoja([[(tile, "albedo"), (maps["normal"], "normal"), (maps["orm"], "ORM"),
                        (maps["height"], "altura"), (detail, "detalle")]],
                      ["albedo", "normal", "ORM", "altura", "detalle"],
                      SHEETS / "contact_horizonte_mapas.png", 260))
    filas = [[(np.asarray(Image.open(SHEETS / "mosaicos" / f"{ID}_{v['nombre']}_mosaico_3x3.png"),
                           dtype=np.float32) / 255.0,
               f"{ID} · {v['nombre']} 3x3")] for v in variantes]
    hojas.append(hoja(filas, ["mosaico 3x3 de cada variante"],
                      SHEETS / "contact_horizonte_variantes.png", 300))

    # ---- veredicto ----
    todo_pass = (reg["gates"]["pass"] and mosaic_gate["pass"]
                 and all(v["pass"] for v in variantes))
    resultado.update({
        "elegido": reg["nombre"], "color_tile": color_tile,
        "calibracion_color": calibracion,
        "mosaico_3x3": mosaic_gate,
        "variantes": variantes,
        "archivos": {k: {"2k": v.get("2k"), "1k": v.get("1k")} for k, v in archivos.items()},
        "hojas_contacto": hojas,
        "estado": "APROBADO_QA_INTERNO" if todo_pass else "NO_APROBADO_QA_INTERNO",
    })
    nuevo(DOCS / "COMPUERTAS_HORIZONTE.json").write_text(
        json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")

    manifiesto = {
        "id": ID, "titulo": "Campo lejano de estepa ocre — tileable (horizonte de Río Grande)",
        "fuente": {"foto": str(ORIGINALES / FUENTE), "recorte_xyxy": list(INTENTOS[-1]["crop"]),
                   "licencia": "propia — Lucas Barria (iPhone 13, 14/11/2026, IMG_6872)",
                   "referencia_docs": "docs/estructuras/INVENTARIO_FOTOS_ESTRUCTURAS.md (alambrado con "
                                      "banquina de pasto; el alambrado queda arriba del recorte)"},
        "receta": resultado["receta"],
        "archivos": archivos, "variantes": variantes,
        "color_tile": color_tile,
        "estado": resultado["estado"],
        "uso_previsto": "Material clase campo_lejano (perfil de render) / farland: albedo ocre "
                        "photo-fiel; NO aplicar SOIL_GAIN 0.44 encima (ver INFORME_HORIZONTE_ESTEPA.md)",
    }
    nuevo(DOCS / "MANIFIESTO_HORIZONTE.json").write_text(
        json.dumps(manifiesto, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"\nESTADO: {resultado['estado']}")
    print(f"albedo: {carpeta / (ID + '_albedo_2k.png')}")
    print(f"compuertas: {DOCS / 'COMPUERTAS_HORIZONTE.json'}")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
