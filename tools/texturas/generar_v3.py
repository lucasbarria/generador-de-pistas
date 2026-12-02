"""Piloto v3 de texturas propias: ripio sin estampado + coirón corregido.

Cambios respecto del piloto v2 (rechazado por Claude, ver PROMPTS_PASOS_20261123.md):
  1. ripio/cuneta: vuelve al desplazamiento de media imagen del piloto v1, con
     corte duro de mínima error en vez de plumado;
  2. 4 variantes con máscara estocástica envolvente (una por variante);
  3. coirón: base verde grisácea + pajizo dorado/ocre, matas densas con el
     60–70 % de masa abajo, puntas curvas y caídas, 3 tamaños, tono por tarjeta;
  4. detector automático de repetición (se corre después, ver detector_repeticion.py).

Escribe solo en assets_fuente/texturas_fotos, tools/texturas y docs/texturas.
Ninguna salida existente se sobrescribe: si aparece, el script aborta.
"""

from __future__ import annotations

import csv
import json
import statistics
import subprocess
import sys
from datetime import datetime
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

from dds_writer import write_bgra, write_dxt1, write_dxt5
from detector_repeticion import VERSION as DETECTOR_VERSION
from pbr_pipeline import (
    _wrap_gaussian, color_stats, crop_square, delight, derive_maps,
    estimate_scale_m, load_heic, lowfreq_std, mosaic, resize, seam_metrics,
    sha256_file, to_arr, to_img,
)
from rectificar import horizon_metrics, rectify_lower_strip
from tile_shift_v3 import mincut_shift_tile, variantes

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
ORIGINALES = Path("C:/Users/Lucas/Downloads/RIO_GRANDE_ANALISIS/ORIGINALES")
OUT = ROOT / "assets_fuente" / "texturas_fotos"
SETS = OUT / "sets_pbr"
ATLAS = OUT / "atlas"
INTER = OUT / "intermedios"
DESCARTES = OUT / "_descartados" / "piloto_v3_descartes"
DOCS = ROOT / "docs" / "texturas"
SHEETS = DOCS / "contact_sheets"
TOOLS = ROOT / "tools" / "texturas"
BLENDER = Path("C:/Program Files/Blender Foundation/Blender 5.3/blender.exe")
PHOTO_METRICS = (
    ROOT / "docs" / "evidence" / "stage5_bc_rio_grande" / "real_execution"
    / "run_20261122_1504_export_2df9ab0" / "ac" / "session_1635" / "photo_metrics.csv"
)

MATERIALES = [
    {
        "id": "piso_ripio_compactado_oeste_v3",
        "titulo": "Piso — ripio compactado oeste (desplazamiento + corte mínimo)",
        "fuente": "IMG_6880.HEIC", "seed": 311, "delight": 0.35,
        "escala_tile_m": 2.0,
        "uso": "Calzada compactada del oeste (S1–S2). Alternativa al quilting v2 rechazado.",
        "nota": "Método del piloto 1 sin plumado: corte duro de mínima energía.",
    },
    {
        "id": "piso_ripio_pedregoso_este_v3",
        "titulo": "Piso — ripio pedregoso este (desplazamiento + corte mínimo)",
        "fuente": "IMG_6902.HEIC", "seed": 323, "delight": 0.35,
        "escala_tile_m": 2.0,
        "uso": "Calzada del sector este S7, más marrón y con piedra más grande.",
        "nota": "Misma foto real del v2 (IMG_6902), otro método de teselado.",
    },
    {
        "id": "cuneta_finos_rectificados_s6_v3",
        "titulo": "Cuneta — finos secos S6 (homografía + corte mínimo)",
        "fuente": "IMG_6896.HEIC", "fallback": "IMG_6894.HEIC",
        "seed": 337, "delight": 0.45, "escala_tile_m": 2.0,
        "uso": "Fondo de cuneta / talud seco del sector S6, sin cielo en la textura.",
        "nota": "Igual rectificación que el v2; cambia sólo el teselado.",
    },
]


def _nuevo(path: Path) -> Path:
    """Verifica que la ruta es nueva y crea su carpeta; NO crea el archivo."""
    if path.exists():
        raise FileExistsError(f"No se sobrescribe archivo existente: {path}")
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def _escribe_bytes(path: Path, data: bytes) -> Path:
    _nuevo(path).write_bytes(data)
    return path


def _escribe_texto(path: Path, txt: str) -> Path:
    _nuevo(path).write_text(txt, encoding="utf-8")
    return path


def _photo_reference() -> dict:
    vals = {k: [] for k in ("mean_r", "mean_g", "mean_b", "lum_p50", "sat_mean")}
    with open(PHOTO_METRICS, "r", encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f):
            for k in vals:
                vals[k].append(float(r[k].replace(",", ".")))
    return {k: round(statistics.median(v), 2) for k, v in vals.items()}


def _sharpness(arr: np.ndarray) -> float:
    g = cv2.cvtColor((np.clip(arr, 0, 1) * 255).astype(np.uint8), cv2.COLOR_RGB2GRAY)
    return round(float(cv2.Laplacian(g, cv2.CV_32F).var()), 1)


def _save_map(prefix: Path, label: str, arr: np.ndarray, size: int, fmt: str) -> dict:
    if arr.ndim == 2:
        arr = np.stack([arr] * 3, axis=-1)
    arr = resize(arr, size) if arr.shape[:2] != (size, size) else arr
    png = prefix.parent / f"{prefix.name}_{label}_{size // 1024}k.png"
    Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)).save(_nuevo(png))
    metros = 0.5 if label == "detail" else 2.0
    info = {"png": str(png), "sha256": sha256_file(png),
            "pixeles_por_metro": round(size / metros, 0)}
    dds = png.with_suffix(".dds")
    rgb = (np.clip(arr, 0, 1) * 255).astype(np.uint8)
    ddi = write_bgra(rgb, _nuevo(dds)) if fmt == "bgra" else write_dxt1(rgb, _nuevo(dds))
    info.update({"dds": str(dds), "dds_info": ddi, "dds_sha256": sha256_file(dds)})
    if label == "orm":
        alias = prefix.parent / f"{prefix.name}_ao_rough_h_{size // 1024}k.png"
        Image.fromarray(rgb).save(_nuevo(alias))
        info.update({"alias_png": str(alias), "alias_sha256": sha256_file(alias)})
    return info


def _procesar_material(mat: dict, ref: dict) -> tuple[dict, dict, dict, dict, dict]:
    src = ORIGINALES / mat["fuente"]
    im, exif = load_heic(src)
    rect = None
    fuente_real = src
    crop = crop_square(im, 1.0)

    if mat["id"].startswith("cuneta"):
        rgb = rectify_lower_strip(to_arr(im))
        rect = horizon_metrics(rgb)
        if rect["rechazar_por_horizonte"]:
            fallback = ORIGINALES / mat["fallback"]
            fimg, fexif = load_heic(fallback)
            fuente_real, exif, crop = fallback, fexif, crop_square(fimg, 1.0)
            rect["resultado"] = "IMG_6896 descartado por horizonte; se usa IMG_6894 cenital"
        else:
            crop = Image.fromarray(rgb)
            rect["resultado"] = "IMG_6896 franja inferior rectificada y aceptada"
            inter = INTER / "IMG_6896_rectificada_v3.jpg"
            crop.save(_nuevo(inter), quality=94)
            rect["intermedio"] = str(inter)

    src_arr = (to_arr(crop) * 255).astype(np.uint8)
    sharp_src = _sharpness(src_arr.astype(np.float32) / 255)
    lit = delight(src_arr.astype(np.float32) / 255, mat["delight"])
    albedo, corte = mincut_shift_tile((np.clip(lit, 0, 1) * 255).astype(np.uint8), 2048)

    maps = derive_maps(albedo.astype(np.float32) / 255)
    hp = albedo.astype(np.float32) - _wrap_gaussian(
        albedo.astype(np.float32) / 255, 6) * 255
    peak = max(float(np.abs(hp).max()), 1e-6)
    detail = np.clip(0.5 + hp / (2 * peak), 0, 1)
    detail1k = resize(detail, 1024)

    folder = SETS / mat["id"]
    folder.mkdir(parents=True, exist_ok=True)
    prefix = folder / mat["id"]
    files = {}
    for label, arr, fmt in (
        ("albedo", albedo.astype(np.float32) / 255, "dxt1"),
        ("normal", maps["normal"], "dxt1"),
        ("orm", maps["orm"], "bgra"),
        ("height", maps["height"], "dxt1"),
    ):
        files[label] = {"2k": _save_map(prefix, label, arr, 2048, fmt),
                        "1k": _save_map(prefix, label, arr, 1024, fmt)}
    files["detail"] = {"1k": _save_map(prefix, "detail", detail1k, 1024, "dxt1")}

    vars_out = []
    vars_mem = []
    for v in variantes(albedo, 1024, mat["seed"]):
        name = v["nombre"]
        p = folder / f"{mat['id']}_{name}_2k.png"
        _nuevo(p)
        Image.fromarray(v["tile"]).save(p)
        m = folder / f"{mat['id']}_{name}_mascara_1k.png"
        _nuevo(m)
        to_img(v["mascara"]).save(m)
        vars_out.append({"nombre": name, "png": str(p), "sha256": sha256_file(p),
                         "mascara": str(m), "mascara_sha256": sha256_file(m)})
        vars_mem.append(v)

    seam = seam_metrics(albedo.astype(np.float32) / 255)
    stats = color_stats(albedo.astype(np.float32) / 255)
    aguda = _sharpness(albedo.astype(np.float32) / 255)
    qa = {
        "seam": seam,
        "nitidez_fuente": sharp_src,
        "nitidez_albedo": aguda,
        "retencion_nitidez_pct": round(aguda / max(sharp_src, 1e-6) * 100, 1),
        "lowfreq_std": lowfreq_std(albedo.astype(np.float32) / 255),
        "color": stats,
        "delta_vs_photo_median_pct": {
            k: round((stats[k] - ref[k]) / max(ref[k], 1e-6) * 100, 1)
            for k in ("mean_r", "mean_g", "mean_b", "lum_p50", "sat_mean")
        },
        "costura_ok": max(seam["seam_x_over_interior"],
                          seam["seam_y_over_interior"]) <= 1.5,
        "nitidez_ok": aguda >= sharp_src * 0.75,
    }
    scale = estimate_scale_m(exif, 1.0)
    scale.update({
        "metres_per_tile": mat["escala_tile_m"],
        "detail_metres_per_tile": 0.5,
        "note": ("Albedo 2K = 2 m (1 mm/px) y detalle 1K = 0,5 m (0,5 mm/px), "
                 "según revisión de Claude. Escala verificada con celular de referencia "
                 "en 6865/6866/6902; revisar si la cámara no era la esperada."),
    })
    result = {
        "tipo": "pbr_tile", "id": mat["id"], "titulo": mat["titulo"],
        "fuente": str(src), "fuente_real": str(fuente_real),
        "exif": {
            "fecha": exif.get("DateTimeOriginal") or exif.get("DateTime", ""),
            "lat": exif.get("GPSLatitude"), "lon": exif.get("GPSLongitude"),
            "camara": exif.get("Model", ""),
            "focal_equiv_mm": exif.get("FocalLengthIn35mmFilm", ""),
        },
        "procesos": [
            "HEIC -> RGB (pillow-heif, original intacto)",
            ("rectificación por homografía de la franja inferior + control de horizonte"
             if rect else "recorte cuadrado cenital"),
            "delighting suave con desenfoque envolvente",
            "desplazamiento de media imagen del piloto v1 sin plumado",
            f"corte duro DP de mínima energía en franja central 25-75 %: {corte}",
            "4 variantes por fase/rotación + 4 máscaras estocásticas envolventes",
            "detalle de alta frecuencia (albedo - paso bajo) a 1K por 0,5 m",
            "altura, normal OpenGL, rugosidad y AO derivados; PNG + DDS con mipmaps",
        ],
        "escala": scale, "uso_previsto": mat["uso"], "nota": mat["nota"],
        "licencia": "propia — Lucas Barria", "origen": "foto",
        "rectificacion": rect, "qa": qa, "archivos": files,
        "variantes": vars_out, "corte": corte,
    }
    rows = {
        "albedo": {
            "title": mat["titulo"], "albedo": albedo.astype(np.float32) / 255,
            "source": crop, "source_label": Path(fuente_real).name,
            "zoom": albedo[896:1152, 896:1152].astype(np.float32) / 255,
        },
        "detalle": {
            "title": mat["titulo"], "albedo": albedo.astype(np.float32) / 255,
            "detail": detail1k, "variant": vars_mem[1]["tile"].astype(np.float32) / 255,
            "mask": vars_mem[1]["mascara"],
        },
        "mapas": {"title": mat["titulo"], **maps,
                  "albedo": albedo.astype(np.float32) / 255},
        "tile": albedo.astype(np.float32) / 255,
    }
    return result, rows["albedo"], rows["detalle"], rows["mapas"], rows["tile"]


def _font(size: int):
    for p in ("C:\\Windows\\Fonts\\segoeui.ttf", "C:\\Windows\\Fonts\\arial.ttf"):
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def _sheet(rows: list[dict], etiquetas: list[str], path: Path, panel: int,
           mosaic_side: int | None = None) -> dict:
    h = 34
    sheet = Image.new("RGB", (len(etiquetas) * panel, len(rows) * (panel + h)),
                      (245, 245, 245))
    draw = ImageDraw.Draw(sheet)
    small = _font(13)
    for i, row in enumerate(rows):
        y = i * (panel + h)
        for j, arr in enumerate(row["panel"]):
            im = to_img(arr)
            if mosaic_side:
                im = Image.fromarray(np.tile((np.clip(arr, 0, 1) * 255).astype(np.uint8),
                                             (3, 3, 1)))
            sheet.paste(im.resize((panel, panel), Image.Resampling.LANCZOS),
                        (j * panel, y + h))
        draw.text((8, y + 8), row["title"], fill=(10, 10, 10), font=_font(16))
        for j, lab in enumerate(etiquetas):
            draw.text((j * panel + 8, y + h + 5), lab, fill=(20, 20, 20), font=small)
    sheet.save(_nuevo(path))
    return {"path": str(path), "rows": len(rows), "bytes": path.stat().st_size}


def _vegetacion() -> dict:
    palette_path = TOOLS / "coiron_palette_v3.json"
    cards_dir = ATLAS / "coiron_procedural_v3"
    cmd = [str(BLENDER), "--background", "--python",
           str(TOOLS / "blender_coiron_v3.py"), "--", "--out", str(cards_dir),
           "--palette", str(palette_path), "--count", "8", "--seed", "67",
           "--size", "512"]
    proc = subprocess.run(cmd, capture_output=True, text=True, cwd=str(ROOT))
    if proc.returncode:
        raise RuntimeError(f"Blender falló: {proc.stderr[-2500:]}")
    meta = json.loads((cards_dir / "coiron_v3_blender_meta.json").read_text(encoding="utf-8"))
    cards = []
    for p in sorted(cards_dir.glob("coiron_v3_card_*.png")):
        cards.append((p, np.asarray(Image.open(p).convert("RGBA"), dtype=np.float32) / 255))
    cell = 512
    atlas2 = np.zeros((cell, cell * len(cards), 4), np.float32)
    for i, (_, c) in enumerate(cards):
        atlas2[:, i * cell:(i + 1) * cell, :] = c
    atlas1 = cv2.resize(atlas2, (cell // 2 * len(cards), cell // 2),
                        interpolation=cv2.INTER_AREA)
    out2 = ATLAS / "atlas_coiron_procedural_v3_2k.png"
    out1 = ATLAS / "atlas_coiron_procedural_v3_1k.png"
    Image.fromarray((np.clip(atlas2, 0, 1) * 255 + 0.5).astype(np.uint8)).save(_nuevo(out2))
    Image.fromarray((np.clip(atlas1, 0, 1) * 255 + 0.5).astype(np.uint8)).save(_nuevo(out1))
    dds2, dds1 = ATLAS / "atlas_coiron_procedural_v3_2k.dds", ATLAS / "atlas_coiron_procedural_v3_1k.dds"
    info2 = write_dxt5((atlas2 * 255).astype(np.uint8), _nuevo(dds2))
    info1 = write_dxt5((atlas1 * 255).astype(np.uint8), _nuevo(dds1))

    # Hoja de contacto: atlas sobre gris, con el número de celda debajo.
    bg = Image.new("RGBA", Image.open(out2).size, (205, 205, 205, 255))
    bg.alpha_composite(Image.open(out2).convert("RGBA"))
    sheet_img = bg.convert("RGB")
    label_h = 34
    sheet = Image.new("RGB", (sheet_img.width, sheet_img.height + label_h), (245, 245, 245))
    sheet.paste(sheet_img, (0, label_h))
    draw = ImageDraw.Draw(sheet)
    for i in range(len(cards)):
        draw.text((i * cell + 8, 8), f"celda {i + 1}", fill=(10, 10, 10), font=_font(15))
    sheet_path = SHEETS / "contact_v3_coiron.png"
    sheet.save(_nuevo(sheet_path))

    cobertura = round(float(np.mean([c[:, :, 3] > 0.5 for _, c in cards])) * 100, 1)
    # Masa en el tercio inferior: fracción de píxeles alfa bajo el 40 % de altura.
    bajos, todos = 0, 0
    for _, c in cards:
        h = c.shape[0]
        bajos += int((c[int(h * 0.6):, :, 3] > 0.5).sum())
        todos += int((c[:, :, 3] > 0.5).sum())
    masa_abajo = round(bajos / max(1, todos) * 100, 1)
    paleta = json.loads(palette_path.read_text(encoding="utf-8"))
    return {
        "id": "atlas_coiron_procedural_v3", "origen": "procedural", "foto": None,
        "titulo": "Coirón pajizo dorado/ocre con base verde grisácea (v3)",
        "blender": {
            "version": meta["blender_version"], "ejecutable": str(BLENDER),
            "comando": " ".join(cmd), "salida_stdout": proc.stdout.strip()[-500:],
            "meta": str(cards_dir / "coiron_v3_blender_meta.json"),
        },
        "paleta": {
            "archivo": str(palette_path), "fotos_muestreadas": paleta["fuente"],
            "metodo": paleta["metodo"], "grupos": paleta["grupos"],
            "muestras": paleta["muestras"],
        },
        "grid": "8x1", "cell_size_2k": cell, "cell_size_1k": cell // 2,
        "png_2k": str(out2), "png_1k": str(out1),
        "dds_2k": str(dds2), "dds_1k": str(dds1),
        "dds_info_2k": info2, "dds_info_1k": info1,
        "sha256_2k": sha256_file(out2), "sha256_1k": sha256_file(out1),
        "sha256_dds_2k": sha256_file(dds2), "sha256_dds_1k": sha256_file(dds1),
        "contact_sheet": str(sheet_path),
        "triangulos_por_tarjeta": meta["triangulos_por_tarjeta"],
        "fichas_tarjeta": meta["fichas_tarjeta"],
        "cobertura_media_pct": cobertura,
        "masa_tercio_inferior_pct": masa_abajo,
        "correcciones": meta["correcciones"],
        "uso_previsto": "GrassFX (TEXTURE, TEXTURE_GRID=8,1) y vegetación estática sin CSP. Tarjetas, no modelos 3D.",
        "licencia": "propia — Lucas Barria (mallas generadas por script; sin assets de terceros)",
        "estado": "PENDIENTE DE REVISIÓN VISUAL — no aprobado",
    }


def build(sin_coiron: bool = False) -> dict:
    for p in (SETS, ATLAS, INTER, DOCS, SHEETS, DESCARTES):
        p.mkdir(parents=True, exist_ok=True)
    ref = _photo_reference()
    materiales, r_alb, r_det, r_map, tiles = [], [], [], [], []
    for mat in MATERIALES:
        r, a, d, mp, t = _procesar_material(mat, ref)
        materiales.append(r)
        r_alb.append({"title": r["titulo"], "panel": [a["albedo"], to_arr(a["source"]),
                                                       a["zoom"]]})
        r_det.append({"title": r["titulo"],
                      "panel": [d["albedo"], d["detail"], d["variant"], d["mask"]]})
        r_map.append({"title": r["titulo"],
                      "panel": [mp["albedo"], mp["normal"], mp["orm"], mp["height"]]})
        tiles.append({"title": r["titulo"], "panel": [t]})

    hojas = [
        _sheet(r_alb, ["albedo 2K / 2 m", "foto de origen", "recorte 1:1 del albedo"],
               SHEETS / "contact_v3_albedo.png", 380),
        _sheet(r_det, ["albedo 2K", "detalle 1K / 0,5 m", "variante 2", "máscara estocástica"],
               SHEETS / "contact_v3_detalle.png", 320),
        _sheet(tiles, ["mosaico 3x3 - sin tablero de ajedrez"],
               SHEETS / "contact_v3_mosaico_3x3.png", 900, mosaic_side=True),
        _sheet(r_map, ["albedo", "normal OpenGL", "ORM R=AO G=rough B=height", "altura"],
               SHEETS / "contact_v3_mapas.png", 300),
    ]

    veg = None if sin_coiron else _vegetacion()
    if veg is not None:
        hojas.append({"path": veg["contact_sheet"], "rows": 1,
                      "bytes": Path(veg["contact_sheet"]).stat().st_size})

    manifest = {
        "lote": "piloto_v3",
        "generado": datetime.now().isoformat(timespec="seconds"),
        "repo": str(ROOT),
        "antecedentes": [
            "docs/PROMPTS_PASOS_20261123.md punto 2 (auditoría de Claude: piloto v2 RECHAZADO)",
            "docs/texturas/MANIFIESTO_PILOTO_V2.json (no modificado)",
            "docs/texturas/CATALOGO_TEXTURAS_PROPIAS.md (no modificado)",
            "docs/texturas/INFORME_PILOTO_V2.md (no modificado)",
        ],
        "referencia_photo_metrics_medianas": ref,
        "correcciones_aplicadas": [
            "1-vuelta al desplazamiento de media imagen del piloto v1, sin plumado",
            "2-corte duro DP de mínima energía en franja central 25-75 %",
            "3-4 variantes + 4 máscaras estocásticas envolventes por material",
            "4-coirón denso con base verde grisácea, pajizo dorado/ocre, puntas curvas y caídas, 3 tamaños y tono por tarjeta",
            "5-detector automático de repetición aplicado a los 3 materiales y sus mosaicos 3x3",
        ],
        "detector_repeticion": {
            "script": str(TOOLS / "detector_repeticion.py"),
            "version": DETECTOR_VERSION,
            "salida": str(DOCS / "RESULTADO_DETECTOR_REPETICION.json"),
            "nota": "El resultado PASS/FAIL se lee en ese JSON; no se declara aprobación visual.",
        },
        "materiales": materiales, "vegetacion": veg,
        "hojas_contacto": hojas,
        "estado": "PENDIENTE DE REVISIÓN VISUAL — no aprobado",
    }
    path = DOCS / "MANIFIESTO_PILOTO_V3.json"
    _escribe_texto(path, json.dumps(manifest, ensure_ascii=False, indent=2))
    return manifest


if __name__ == "__main__":
    m = build(sin_coiron=True)  # el coirón se genera aparte con generar_coiron_v3f.py
    print(json.dumps({
        "manifest": str(DOCS / "MANIFIESTO_PILOTO_V3.json"),
        "materiales": [x["id"] for x in m["materiales"]],
        "hojas": [h["path"] for h in m["hojas_contacto"]],
        "seam": {x["id"]: x["qa"]["seam"] for x in m["materiales"]},
        "estado": m["estado"],
    }, ensure_ascii=False, indent=2))
