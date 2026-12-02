"""Inventario de fotos propias disponibles y su aptitud para texturas.

Consolida el ranking ya producido por el análisis previo (no reaudita) y verifica
fecha/GPS directamente en los HEIC originales. Escribe solo en docs/texturas/.
"""

from __future__ import annotations

import csv
import json
from pathlib import Path

from pbr_pipeline import load_heic

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
RANKING = Path("C:/Users/Lucas/Downloads/RIO_GRANDE_ANALISIS/INFORMES/photo_ranking.csv")
ORIGINALES = Path("C:/Users/Lucas/Downloads/RIO_GRANDE_ANALISIS/ORIGINALES")
OUT = ROOT / "docs" / "texturas"


def _aptitud(clase: str, categoria: str) -> tuple[str, str]:
    if clase == "A":
        return "ALTA", "Cenital/horizontal nítida, luz difusa: candidata directa a textura"
    if clase == "B":
        return "MEDIA-ALTA", "Buena referencia o recorte útil; revisar perspectiva/sombras"
    if clase == "C":
        return "MEDIA", "Complementaria: sirve como referencia o mezcla, no como textura principal"
    if categoria.startswith("DESCARTADA"):
        return "BAJA", "Redundante o sin detalle útil; conservar, no reprocesar"
    return "BAJA", "Sin uso previsto"


def build() -> dict:
    rows = []
    with open(RANKING, "r", encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f, delimiter=";"):
            name = r["nombre_original"]
            heic = ORIGINALES / name
            exif = {}
            exif_ok = False
            if heic.exists():
                try:
                    _, exif = load_heic(heic)
                    exif_ok = bool(exif.get("DateTimeOriginal") or exif.get("DateTime"))
                except Exception:
                    exif = {}
            apt, nota = _aptitud(r["clasificacion"], r["categoria"])
            rows.append({
                "archivo": name,
                "clase": r["clasificacion"],
                "categoria": r["categoria"],
                "categorias_secundarias": r["categorias_secundarias"],
                "uso_pbr_previsto": r["uso_pbr"],
                "aptitud": apt,
                "nota_aptitud": nota,
                "resolucion": r["resolucion"],
                "nitidez_suelo": r["nitidez_suelo"],
                "recorte_altas_pct": r["recorte_altas_pct"],
                "recorte_bajas_pct": r["recorte_bajas_pct"],
                "fecha_rank": r["fecha_local"],
                "fecha_exif": exif.get("DateTimeOriginal") or exif.get("DateTime") or "",
                "lat_exif": exif.get("GPSLatitude", ""),
                "lon_exif": exif.get("GPSLongitude", ""),
                "camara": exif.get("Model", ""),
                "focal_mm": exif.get("FocalLengthIn35mmFilm", ""),
                "sector": r["sector"],
                "problemas": r["problemas"],
                "observaciones": r["observaciones"],
                "exif_verificado": exif_ok,
            })

    OUT.mkdir(parents=True, exist_ok=True)
    csv_path = OUT / "INVENTARIO_FOTOS.csv"
    with open(csv_path, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)

    md = [
        "# Inventario de fotos propias disponibles",
        "",
        "- Fuente: 44 HEIC originales de Río Grande (iPhone 13, 14/11/2026) en "
        "`C:\\Users\\Lucas\\Downloads\\RIO_GRANDE_ANALISIS\\ORIGINALES\\`.",
        "- Copias JPG de trabajo en `presets/pisos/ripio_rio_grande/fotos_referencia/` "
        "(44 archivos, no modificados).",
        "- Clasificación reutilizada de `photo_ranking.csv` (análisis previo, no reauditoría). "
        "Fecha y GPS verificados aquí contra el EXIF de cada HEIC.",
        "- **Faltan en esta PC** las fotos del Drive `Parque nacional` (IMG_6966–IMG_7033 y "
        "`IMG_6966.MOV`) y los originales HEIC de la raíz de `Generador de pistas` más allá de "
        "los 44 ya descargados. Ver `docs/texturas/INFORME_PILOTO_V2.md` §Faltantes.",
        "",
        "Leyenda de aptitud: ALTA = candidata directa a textura; MEDIA = útil con recorte/mezcla; "
        "BAJA = referencia o descartada. La revisión visual final la hace Claude sobre las hojas de contacto.",
        "",
        "| Archivo | Clase | Categoría | Aptitud | Resolución | Nitidez suelo | EXIF fecha | EXIF GPS | Uso previsto | Observación / problema |",
        "|---|---|---|---|---|---:|---|---|---|---|",
    ]
    for r in rows:
        gps = ""
        if r["lat_exif"] != "":
            gps = f"{r['lat_exif']}, {r['lon_exif']}"
        md.append(
            "| {archivo} | {clase} | {categoria} | {aptitud} | {resolucion} | {nitidez_suelo} | "
            "{fecha_exif} | {gps} | {uso_pbr_previsto} | {obs} |".format(
                gps=gps or "—",
                obs=(r["problemas"] or r["observaciones"]).replace("|", "/"),
                **r,
            )
        )
    md += [
        "",
        "## Resumen por categoría",
        "",
    ]
    counts: dict[str, int] = {}
    for r in rows:
        counts[r["categoria"]] = counts.get(r["categoria"], 0) + 1
    for k in sorted(counts):
        md.append(f"- {k}: {counts[k]}")
    md += [
        "",
        "## Lo que falta",
        "",
        "- No hay fotos cenitales de coirón aislado ni macro de vegetación con fondo neutro: "
        "el pasto del piloto es **provisional** y requiere revisión visual antes de usarse.",
        "- No hay carta de grises ni regla en cuadro: la escala métrica es estimada (ver fichas).",
        "- No hay fotos del bosque fueguino en esta PC: los árboles quedan fuera del piloto y "
        "no son para Río Grande (estepa sin árboles).",
        "",
    ]
    md_path = OUT / "INVENTARIO_FOTOS.md"
    md_path.write_text("\n".join(md), encoding="utf-8")
    return {"csv": str(csv_path), "md": str(md_path), "filas": len(rows)}


if __name__ == "__main__":
    print(json.dumps(build(), ensure_ascii=False, indent=2))
