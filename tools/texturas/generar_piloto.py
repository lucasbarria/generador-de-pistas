"""Lote piloto: 2 pisos, 1 cuneta y 1 pasto, desde fotos propias de Lucas.

Ejecutar con workdir C:\\Users\\Lucas\\generador-de-pistas.
Escribe solo en assets_fuente/texturas_fotos, tools/texturas y docs/texturas.
"""

from __future__ import annotations

import csv
import json
import statistics
from datetime import datetime
from pathlib import Path

import numpy as np

from dds_writer import write_bgra, write_dxt1
from grass_atlas import build as build_grass
from pbr_pipeline import (
    color_stats,
    contact_sheet,
    crop_square,
    delight,
    derive_maps,
    estimate_scale_m,
    load_heic,
    lowfreq_std,
    make_tileable,
    maps_sheet,
    resize,
    sha256_file,
    seam_metrics,
    to_arr,
    to_img,
)

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
ORIGINALES = Path("C:/Users/Lucas/Downloads/RIO_GRANDE_ANALISIS/ORIGINALES")
OUT = ROOT / "assets_fuente" / "texturas_fotos"
SETS = OUT / "sets_pbr"
DOCS = ROOT / "docs" / "texturas"
SHEETS = DOCS / "contact_sheets"
PHOTO_METRICS = (
    ROOT / "docs" / "evidence" / "stage5_bc_rio_grande" / "real_execution"
    / "run_20261122_1504_export_2df9ab0" / "ac" / "session_1635" / "photo_metrics.csv"
)

MATERIALES = [
    {
        "id": "piso_ripio_compactado_oeste",
        "titulo": "Piso — ripio compactado oeste",
        "fuente": "IMG_6880.HEIC",
        "fraction": 1.0,
        "delight_strength": 0.60,
        "uso": "Calzada compactada del sector oeste (S1–S2), capa base de ripio fino con finos claros.",
    },
    {
        "id": "piso_ripio_pedregoso_oeste",
        "titulo": "Piso — ripio con piedras medianas oeste",
        "fuente": "IMG_6881.HEIC",
        "fraction": 1.0,
        "delight_strength": 0.60,
        "uso": "Calzada con mayor densidad de cantos del sector oeste (S2), variante de la capa base.",
    },
    {
        "id": "cuneta_fino_agrietado",
        "titulo": "Cuneta — finos secos agrietados",
        "fuente": "IMG_6896.HEIC",
        "fraction": 0.90,
        "delight_strength": 0.55,
        "uso": "Fondo de cuneta / tierra removida seca del sector S6. Escala y perspectiva a validar visualmente.",
    },
]


def _photo_reference() -> dict:
    vals = {k: [] for k in ("mean_r", "mean_g", "mean_b", "lum_p50", "sat_mean")}
    with open(PHOTO_METRICS, "r", encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f):
            for k in vals:
                vals[k].append(float(r[k].replace(",", ".")))
    return {k: round(statistics.median(v), 2) for k, v in vals.items()}


def _save_maps(prefix: Path, maps: dict[str, object], size: int) -> dict:
    info = {}
    names = {
        "albedo": "albedo",
        "normal": "normal",
        "orm": "orm",
        "height": "height",
    }
    for key, label in names.items():
        arr = resize(maps[key], size) if maps[key].shape[:2] != (size, size) else maps[key]
        if arr.ndim == 2:
            arr = np.stack([arr] * 3, axis=-1)
        png = prefix.parent / f"{prefix.name}_{label}_{size//1024}k.png"
        to_img(arr).save(png)
        info[label] = {"png": str(png), "sha256": sha256_file(png)}
        if key == "orm":
            dds = png.with_suffix(".dds")
            ddi = write_bgra((arr * 255).astype("uint8"), dds)
            alias = prefix.parent / f"{prefix.name}_ao_rough_h_{size//1024}k.png"
            to_img(arr).save(alias)
            info[label]["dds"] = str(dds)
            info[label]["dds_info"] = ddi
            info[label]["dds_sha256"] = sha256_file(dds)
            info[label]["alias_png"] = str(alias)
            info[label]["alias_sha256"] = sha256_file(alias)
        else:
            dds = png.with_suffix(".dds")
            ddi = write_dxt1((arr * 255).astype("uint8"), dds)
            info[label]["dds"] = str(dds)
            info[label]["dds_info"] = ddi
            info[label]["dds_sha256"] = sha256_file(dds)
    return info


def build() -> dict:
    for p in (SETS, DOCS, SHEETS, OUT / "intermedios"):
        p.mkdir(parents=True, exist_ok=True)

    ref = _photo_reference()
    results = []
    rows_contact = []
    rows_maps = []

    for mat in MATERIALES:
        src = ORIGINALES / mat["fuente"]
        im, exif = load_heic(src)
        # intermedio liviano: JPG de trabajo, nunca sobreescribe el HEIC original
        inter = OUT / "intermedios" / (mat["fuente"].replace(".HEIC", "_trabajo.jpg"))
        im.save(inter, quality=94, subsampling=0)

        crop = crop_square(im, mat["fraction"])
        arr = to_arr(crop)
        tiled = make_tileable(arr)
        albedo2k = resize(delight(tiled, mat["delight_strength"]), 2048)
        maps = derive_maps(albedo2k)

        (SETS / mat["id"]).mkdir(parents=True, exist_ok=True)
        prefix = SETS / mat["id"] / mat["id"]
        files2k = _save_maps(prefix, {**maps, "albedo": albedo2k}, 2048)
        files1k = _save_maps(prefix, {**maps, "albedo": albedo2k}, 1024)

        stats = color_stats(albedo2k)
        qa = {
            "seam": seam_metrics(albedo2k),
            "lowfreq_std_before_delight": lowfreq_std(tiled),
            "lowfreq_std_after_delight": lowfreq_std(albedo2k),
            "color": stats,
            "delta_vs_photo_median_pct": {
                k: round((stats[k] - ref[k]) / max(ref[k], 1e-6) * 100, 1)
                for k in ("mean_r", "mean_g", "mean_b", "lum_p50", "sat_mean")
            },
        }
        scale = estimate_scale_m(exif, mat["fraction"])
        scale["note"] = (
            "Escala provisional: sin regla ni carta de color en cuadro. "
            "Confirmar con el modelo del celular apoyado en 6865/6866/6902 o con una regla en futuras fotos."
        )
        results.append({
            "tipo": "pbr_tile",
            "id": mat["id"],
            "titulo": mat["titulo"],
            "fuente": str(src),
            "intermedio": str(inter),
            "exif": {
                "fecha": exif.get("DateTimeOriginal") or exif.get("DateTime", ""),
                "lat": exif.get("GPSLatitude"),
                "lon": exif.get("GPSLongitude"),
                "camara": exif.get("Model", ""),
                "focal_equiv_mm": exif.get("FocalLengthIn35mmFilm", ""),
            },
            "procesos": [
                "HEIC -> RGB (pillow-heif, sin reescritura del original)",
                f"recorte cuadrado fraction={mat['fraction']}",
                "tileado periódico con corte adaptativo (franja central de menor salto) y plumado de bordes 22 %",
                f"delighting suave strength={mat['delight_strength']}",
                "altura relativa, normal OpenGL, rugosidad y AO derivados del albedo",
                "PNG fuente + DDS DXT1 (albedo/normal/altura) y BGRA sin comprimir (ORM)",
                "mosaico 3x3 y medición de costuras",
            ],
            "escala": scale,
            "uso_previsto": mat["uso"],
            "licencia": "propia — Lucas Barria",
            "qa": qa,
            "archivos": {"2k": files2k, "1k": files1k},
        })
        rows_contact.append({
            "title": mat["titulo"],
            "albedo": albedo2k,
            "source": im,
            "source_label": mat["fuente"] + " (original)",
        })
        rows_maps.append({"title": mat["titulo"], **maps, "albedo": albedo2k})

    grass = build_grass()
    grass_atlas_2k = None
    if grass["atlas"]["png_2k"]:
        from PIL import Image
        grass_atlas_2k = Image.open(grass["atlas"]["png_2k"]).convert("RGBA")

    contact = contact_sheet(rows_contact, SHEETS / "contact_piloto.png")
    maps_out = maps_sheet(rows_maps, SHEETS / "contact_piloto_mapas.png")

    # hoja extra del atlas (sobre fondo gris para ver el alfa)
    if grass_atlas_2k is not None:
        bg = Image.new("RGBA", grass_atlas_2k.size, (200, 200, 200, 255))
        bg.alpha_composite(grass_atlas_2k)
        grass_sheet = SHEETS / "contact_pasto_atlas.png"
        bg.convert("RGB").save(grass_sheet)
        grass["atlas"]["contact_sheet"] = str(grass_sheet)

    manifest = {
        "lote": "piloto",
        "generado": datetime.now().isoformat(timespec="seconds"),
        "repo": str(ROOT),
        "referencia_photo_metrics_medianas": ref,
        "materiales": results,
        "vegetacion": grass,
        "hojas_contacto": [contact, maps_out],
        "estado": "PENDIENTE DE REVISIÓN VISUAL — no aprobado",
    }
    manifest_path = DOCS / "MANIFIESTO_PILOTO.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    return manifest


if __name__ == "__main__":
    m = build()
    print(json.dumps({
        "manifest": str(DOCS / "MANIFIESTO_PILOTO.json"),
        "materiales": [x["id"] for x in m["materiales"]],
        "hojas": m["hojas_contacto"],
        "estado": m["estado"],
    }, ensure_ascii=False, indent=2))
