"""Piloto v2 de texturas propias, según la revisión visual de Claude.

Cambios aplicados (ver docs/texturas/REVISION_CLAUDE_PILOTO.md):
  1. quilting con cortes de mínimo error en vez de plumado (sin cruz borrosa);
  2. albedo 2K por 2 m + textura de detalle 1K por 0,5 m;
  3. rectificación por homografía de IMG_6896 (franja inferior) con control de cielo;
  4. reemplazo de IMG_6881 (duplicado) por IMG_6902, sector S7 real;
  5. atlas de pasto rechazado -> tarjetas de coirón procedurales en Blender 5.3;
  6. cuneta con horizonte -> rectificada o descartada por métrica automática.

Solo escribe en assets_fuente/texturas_fotos, tools/texturas y docs/texturas.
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
from pbr_pipeline import (
    _wrap_gaussian, color_stats, contact_sheet, crop_square, delight,
    derive_maps, estimate_scale_m, load_heic, lowfreq_std, maps_sheet,
    mosaic, resize, seam_metrics, sha256_file, to_arr, to_img,
)
from quilt import quilt_tile, stochastic_mask, variants
from rectificar import horizon_metrics, rectify_lower_strip

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
ORIGINALES = Path("C:/Users/Lucas/Downloads/RIO_GRANDE_ANALISIS/ORIGINALES")
OUT = ROOT / "assets_fuente" / "texturas_fotos"
SETS = OUT / "sets_pbr"
ATLAS = OUT / "atlas"
INTER = OUT / "intermedios"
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
        "id": "piso_ripio_compactado_oeste_v2",
        "titulo": "Piso — ripio compactado oeste (quilting)",
        "fuente": "IMG_6880.HEIC",
        "seed": 11,
        "delight": 0.35,
        "escala_tile_m": 2.0,
        "uso": "Calzada compactada del oeste (S1–S2); reemplaza al piloto v1 corregido.",
        "nota": "Mismo sector, ahora sin cruz de plumado y con detalle de cerca.",
    },
    {
        "id": "piso_ripio_pedregoso_este_v2",
        "titulo": "Piso — ripio pedregoso este (variante real)",
        "fuente": "IMG_6902.HEIC",
        "seed": 23,
        "delight": 0.35,
        "escala_tile_m": 2.0,
        "uso": "Calzada del sector este S7, más marrón y con piedra más grande.",
        "nota": "Sustituye a IMG_6881: es otra foto, otro sector y otra distribución de piedras.",
    },
    {
        "id": "cuneta_finos_rectificados_s6_v2",
        "titulo": "Cuneta — finos secos S6 (homografía)",
        "fuente": "IMG_6896.HEIC",
        "fallback": "IMG_6894.HEIC",
        "seed": 37,
        "delight": 0.45,
        "escala_tile_m": 2.0,
        "uso": "Fondo de cuneta / talud seco del sector S6, sin cielo en la textura.",
        "nota": "Franja inferior rectificada; si queda horizonte se descarta y se usa IMG_6894 cenital.",
    },
]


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


def _save_map(prefix: Path, label: str, arr: np.ndarray, size: int,
              fmt: str = "dxt1") -> dict:
    if arr.ndim == 2:
        arr = np.stack([arr] * 3, axis=-1)
    arr = resize(arr, size) if arr.shape[:2] != (size, size) else arr
    png = prefix.parent / f"{prefix.name}_{label}_{size // 1024}k.png"
    to_img(arr).save(png)
    metros = 0.5 if label == "detail" else 2.0
    info = {"png": str(png), "sha256": sha256_file(png),
            "pixeles_por_metro": round(size / metros, 0)}
    dds = png.with_suffix(".dds")
    ddi = (write_bgra((arr * 255).astype("uint8"), dds) if fmt == "bgra"
           else write_dxt1((arr * 255).astype("uint8"), dds))
    info.update({"dds": str(dds), "dds_info": ddi, "dds_sha256": sha256_file(dds)})
    if label == "orm":
        alias = prefix.parent / f"{prefix.name}_ao_rough_h_{size // 1024}k.png"
        to_img(arr).save(alias)
        info.update({"alias_png": str(alias), "alias_sha256": sha256_file(alias)})
    return info


def _procesar_material(mat: dict, ref: dict) -> tuple[dict, dict, dict, dict]:
    src = ORIGINALES / mat["fuente"]
    im, exif = load_heic(src)
    rect = None
    source_used = src
    crop = crop_square(im, 1.0)

    if mat["id"].startswith("cuneta"):
        rgb = rectify_lower_strip(to_arr(im))
        rect = horizon_metrics(rgb)
        if rect["rechazar_por_horizonte"]:
            fallback = ORIGINALES / mat["fallback"]
            fimg, fexif = load_heic(fallback)
            source_used, exif, crop = fallback, fexif, crop_square(fimg, 1.0)
            rect["resultado"] = "IMG_6896 descartado por horizonte; se usa IMG_6894 cenital"
        else:
            source_used = src
            crop = Image.fromarray(rgb)
            rect["resultado"] = "IMG_6896 franja inferior rectificada y aceptada"
            inter = INTER / "IMG_6896_rectificada.jpg"
            Image.fromarray(rgb).save(inter, quality=94)
            rect["intermedio"] = str(inter)

    src_arr = (to_arr(crop) * 255).astype(np.uint8)
    sharp_src = _sharpness(src_arr.astype(np.float32) / 255)

    lit = delight(src_arr.astype(np.float32) / 255, mat["delight"])
    albedo = quilt_tile((np.clip(lit, 0, 1) * 255).astype(np.uint8),
                        out_size=2048, candidates=96, passes=2, seed=mat["seed"])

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
        files[label] = {
            "2k": _save_map(prefix, label, arr, 2048, fmt),
            "1k": _save_map(prefix, label, arr, 1024, fmt),
        }
    files["detail"] = {
        "1k": _save_map(prefix, "detail", detail1k, 1024, "dxt1")
    }

    variant_files = []
    for name, v in variants(albedo):
        p = folder / f"{mat['id']}_{name}_2k.png"
        Image.fromarray(v).save(p)
        variant_files.append({"nombre": name, "png": str(p), "sha256": sha256_file(p)})
    mask = stochastic_mask(1024, seed=mat["seed"] + 5)
    mask_png = folder / f"{mat['id']}_mascara_estocastica_1k.png"
    to_img(mask).save(mask_png)

    seam = seam_metrics(albedo.astype(np.float32) / 255)
    stats = color_stats(albedo.astype(np.float32) / 255)
    qa = {
        "seam": seam,
        "nitidez_fuente": sharp_src,
        "nitidez_albedo": _sharpness(albedo.astype(np.float32) / 255),
        "retencion_nitidez_pct": round(_sharpness(albedo.astype(np.float32) / 255)
                                       / max(sharp_src, 1e-6) * 100, 1),
        "lowfreq_std": lowfreq_std(albedo.astype(np.float32) / 255),
        "color": stats,
        "delta_vs_photo_median_pct": {
            k: round((stats[k] - ref[k]) / max(ref[k], 1e-6) * 100, 1)
            for k in ("mean_r", "mean_g", "mean_b", "lum_p50", "sat_mean")
        },
        "costura_ok": max(seam["seam_x_over_interior"],
                          seam["seam_y_over_interior"]) <= 1.5,
        "nitidez_ok": _sharpness(albedo.astype(np.float32) / 255) >= sharp_src * 0.75,
    }
    scale = estimate_scale_m(exif, 1.0)
    scale["metres_per_tile"] = mat["escala_tile_m"]
    scale["detail_metres_per_tile"] = 0.5
    scale["note"] = ("Albedo 2K = 2 m (1 mm/px) y detalle 1K = 0,5 m (0,5 mm/px), "
                     "según revisión de Claude. Escala verificada con celular de referencia "
                     "en 6865/6866/6902; revisar si la cámara no era la esperada.")

    result = {
        "tipo": "pbr_tile",
        "id": mat["id"],
        "titulo": mat["titulo"],
        "fuente": str(src),
        "fuente_real": str(source_used),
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
            "image quilting: 96 parches, 2 pasadas, corte duro de mínimo error (sin plumado)",
            "anillo de celdas periódicas para cerrar la costura de la teselación",
            "4 variantes por desplazamiento/rotación + máscara estocastica de baja frecuencia",
            "detalle de alta frecuencia (albedo - paso bajo) a 1K por 0,5 m",
            "altura, normal OpenGL, rugosidad y AO derivados; PNG + DDS con mipmaps",
        ],
        "escala": scale,
        "uso_previsto": mat["uso"],
        "nota": mat["nota"],
        "licencia": "propia — Lucas Barria",
        "origen": "foto",
        "rectificacion": rect,
        "qa": qa,
        "archivos": files,
        "variantes": variant_files,
        "mascara_estocastica": {"png": str(mask_png), "sha256": sha256_file(mask_png)},
    }
    row = {
        "title": mat["titulo"], "albedo": albedo.astype(np.float32) / 255,
        "source": crop, "source_label": Path(source_used).name,
    }
    row_maps = {"title": mat["titulo"], **maps, "albedo": albedo.astype(np.float32) / 255}
    row_det = {
        "title": mat["titulo"], "albedo": albedo.astype(np.float32) / 255,
        "detail": detail1k, "variant": variants(albedo)[1][1].astype(np.float32) / 255,
        "mask": mask,
    }
    return result, row, row_maps, row_det


def _detalle_sheet(rows: list[dict], path: Path, panel: int = 320) -> dict:
    label_h = 30
    cols, labels = 4, ["albedo 2K / 2 m", "detalle 1K / 0,5 m", "variante 2", "máscara estocástica"]
    sheet = Image.new("RGB", (cols * panel, len(rows) * (panel + label_h)), (245, 245, 245))
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default()
    for i, row in enumerate(rows):
        y = i * (panel + label_h)
        arrs = [row["albedo"], row["detail"], row["variant"], row["mask"]]
        for j, a in enumerate(arrs):
            sheet.paste(to_img(a).resize((panel, panel), Image.Resampling.LANCZOS),
                        (j * panel, y + label_h))
            draw.text((j * panel + 6, y + 6), labels[j], fill=(10, 10, 10), font=font)
    sheet.save(path)
    return {"path": str(path), "rows": len(rows), "bytes": path.stat().st_size}


def _vegetacion() -> dict:
    palette = json.loads((TOOLS / "coiron_palette.json").read_text(encoding="utf-8"))
    cards_dir = ATLAS / "coiron_procedural"
    cards_dir.mkdir(parents=True, exist_ok=True)
    cmd = [
        str(BLENDER), "--background", "--python", str(TOOLS / "blender_coiron.py"),
        "--", "--out", str(cards_dir), "--palette", str(TOOLS / "coiron_palette.json"),
        "--count", "8", "--seed", "41", "--size", "512",
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, cwd=str(ROOT))
    if proc.returncode:
        raise RuntimeError(f"Blender falló: {proc.stderr[-2000:]}")
    meta = json.loads((cards_dir / "coiron_blender_meta.json").read_text(encoding="utf-8"))

    cards = []
    for p in sorted(cards_dir.glob("coiron_card_*.png")):
        im = Image.open(p).convert("RGBA")
        cards.append((p, np.asarray(im, dtype=np.float32) / 255))
    cell2, cell1 = 512, 256
    atlas2 = np.zeros((cell2, cell2 * len(cards), 4), np.float32)
    for i, (_, c) in enumerate(cards):
        atlas2[:, i * cell2:(i + 1) * cell2, :] = c
    atlas1 = cv2.resize(atlas2, (cell1 * len(cards), cell1), interpolation=cv2.INTER_AREA)

    out2 = ATLAS / "atlas_coiron_procedural_2k.png"
    out1 = ATLAS / "atlas_coiron_procedural_1k.png"
    Image.fromarray((atlas2 * 255 + 0.5).astype(np.uint8)).save(out2)
    Image.fromarray((atlas1 * 255 + 0.5).astype(np.uint8)).save(out1)
    dds2, dds1 = ATLAS / "atlas_coiron_procedural_2k.dds", ATLAS / "atlas_coiron_procedural_1k.dds"
    info2 = write_dxt5((atlas2 * 255).astype(np.uint8), dds2)
    info1 = write_dxt5((atlas1 * 255).astype(np.uint8), dds1)

    bg = Image.new("RGBA", Image.open(out2).size, (205, 205, 205, 255))
    bg.alpha_composite(Image.open(out2).convert("RGBA"))
    sheet = SHEETS / "contact_v2_coiron.png"
    bg.convert("RGB").save(sheet)

    return {
        "id": "atlas_coiron_procedural_v2",
        "origen": "procedural",
        "foto": None,
        "titulo": "Coirón pajizo procedural (tarjetas alfa)",
        "blender": {
            "version": meta["blender_version"],
            "ejecutable": str(BLENDER),
            "comando": " ".join(cmd),
            "salida_stdout": proc.stdout.strip()[-500:],
        },
        "paleta": {
            "archivo": str(TOOLS / "coiron_palette.json"),
            "fotos_muestreadas": palette["fuente"],
            "metodo": palette["metodo"],
            "colores": palette["palette"],
        },
        "grid": "8x1",
        "cell_size_2k": cell2,
        "cell_size_1k": cell1,
        "png_2k": str(out2), "png_1k": str(out1),
        "dds_2k": str(dds2), "dds_1k": str(dds1),
        "dds_info_2k": info2, "dds_info_1k": info1,
        "sha256_2k": sha256_file(out2), "sha256_1k": sha256_file(out1),
        "sha256_dds_2k": sha256_file(dds2), "sha256_dds_1k": sha256_file(dds1),
        "contact_sheet": str(sheet),
        "triangulos_por_tarjeta": meta["triangulos_por_tarjeta"],
        "cobertura_media_pct": round(float(np.mean([c[:, :, 3] > 0.5 for _, c in cards])) * 100, 1),
        "uso_previsto": "GrassFX (TEXTURE, TEXTURE_GRID=8,1) y vegetación estática sin CSP. Tarjetas, no modelos 3D.",
        "licencia": "propia — Lucas Barria (mallas generadas por script; sin assets de terceros)",
        "estado": "procedural pendiente de revisión visual",
        "nota": "No se usó la opción CC0 de H4: no hace falta licencia de terceros.",
    }


def build() -> dict:
    for p in (SETS, ATLAS, INTER, DOCS, SHEETS):
        p.mkdir(parents=True, exist_ok=True)
    ref = _photo_reference()
    materiales, rows, rows_maps, rows_det = [], [], [], []
    for mat in MATERIALES:
        r, row, row_maps, row_det = _procesar_material(mat, ref)
        materiales.append(r)
        rows.append(row)
        rows_maps.append(row_maps)
        rows_det.append(row_det)

    veg = _vegetacion()
    sheets = [
        contact_sheet(rows, SHEETS / "contact_v2.png"),
        maps_sheet(rows_maps, SHEETS / "contact_v2_mapas.png"),
        _detalle_sheet(rows_det, SHEETS / "contact_v2_detalle.png"),
        {"path": veg["contact_sheet"], "rows": 1,
         "bytes": Path(veg["contact_sheet"]).stat().st_size},
    ]
    manifest = {
        "lote": "piloto_v2",
        "generado": datetime.now().isoformat(timespec="seconds"),
        "repo": str(ROOT),
        "referencia_photo_metrics_medianas": ref,
        "correcciones_aplicadas": [
            "1-quilting con corte duro de mínimo error (sin plumado ni cruz borrosa)",
            "2-albedo 2K por 2 m y detalle 1K por 0,5 m",
            "3-homografía en IMG_6896 + control automático de horizonte",
            "4-IMG_6881 duplicado sustituido por IMG_6902 (sector S7)",
            "5-atlas de pasto rechazado sustituido por coirón procedural en Blender 5.3",
            "6-cuneta con cielo rectificada o descartada por métrica",
        ],
        "materiales": materiales,
        "vegetacion": veg,
        "hojas_contacto": sheets,
        "estado": "PENDIENTE DE REVISIÓN VISUAL — no aprobado",
    }
    path = DOCS / "MANIFIESTO_PILOTO_V2.json"
    path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    return manifest


if __name__ == "__main__":
    m = build()
    print(json.dumps({
        "manifest": str(DOCS / "MANIFIESTO_PILOTO_V2.json"),
        "materiales": [x["id"] for x in m["materiales"]],
        "hojas": [h["path"] for h in m["hojas_contacto"]],
        "cuneta": m["materiales"][2]["rectificacion"],
        "estado": m["estado"],
    }, ensure_ascii=False, indent=2))
