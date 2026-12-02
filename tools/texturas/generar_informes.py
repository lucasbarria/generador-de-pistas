"""Genera informes y catálogo a partir del manifiesto del lote piloto.

No modifica documentación fuera de docs/texturas/.
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
DOCS = ROOT / "docs" / "texturas"
MANIFEST = DOCS / "MANIFIESTO_PILOTO.json"


def _fmt_qa(q: dict) -> str:
    return (
        f"costura X/Y {q['seam']['seam_x_mae']}/{q['seam']['seam_y_mae']} MAE "
        f"(vecino interior {q['seam']['interior_neighbour_mae']}); "
        f"σ baja frecuencia {q['lowfreq_std_before_delight']} → "
        f"{q['lowfreq_std_after_delight']}; "
        f"RGB {q['color']['mean_r']}/{q['color']['mean_g']}/{q['color']['mean_b']}, "
        f"sat {q['color']['sat_mean']}"
    )


def write_report(m: dict) -> Path:
    inv_csv = DOCS / "INVENTARIO_FOTOS.csv"
    clases = {"A": 0, "B": 0, "C": 0, "D": 0, "E": 0}
    import csv
    with open(inv_csv, "r", encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f):
            clases[r["clase"]] = clases.get(r["clase"], 0) + 1

    lines = [
        "# Lote piloto de texturas propias — informe",
        "",
        f"- Generado: {m['generado']}.",
        "- Estado: **PENDIENTE DE REVISIÓN VISUAL**. Ningún material está aprobado; "
        "Claude debe revisar las hojas de contacto antes de autorizar el resto.",
        "- Alcance: 2 pisos, 1 cuneta y 1 pasto (atlas con alfa). No se integró al generador, "
        "no se generó ni exportó pista, no se abrió Assetto Corsa ni Chrome, no se tocó "
        "`src/`, `config/`, `tests/`, `presets/` ni `docs/` fuera de esta carpeta.",
        "",
        "## 1. Fuentes y permisos",
        "",
        "- 44 HEIC originales de Río Grande (iPhone 13, 14/11/2026) en "
        "`C:\\Users\\Lucas\\Downloads\\RIO_GRANDE_ANALISIS\\ORIGINALES\\`. Todos con GPS en EXIF.",
        "- Copias JPG de trabajo en `presets/pisos/ripio_rio_grande/fotos_referencia/` "
        "(solo lectura; no se sobrescribieron).",
        "- Fotos del piloto: IMG_6880, IMG_6881, IMG_6896 (pisos/cuneta) e IMG_6887, "
        "IMG_6891, IMG_6872 (atlas de pasto).",
        "- Licencia de todo lo producido: **propia — Lucas Barria**. No se usaron las capturas "
        "de la carpeta Drive “Texturas” (Rally de Portugal/Fafe), ni las texturas del mod "
        "`unpacked-btbfin_kanniranni.kn5`, ni generadores de IA en línea.",
        "",
        "## 2. Inventario (entregable 1)",
        "",
        f"Ver `INVENTARIO_FOTOS.md` y `INVENTARIO_FOTOS.csv` (44 filas, EXIF verificado). "
        f"Clases: A={clases.get('A',0)}, B={clases.get('B',0)}, C={clases.get('C',0)}, "
        f"D={clases.get('D',0)}, E={clases.get('E',0)}. "
        "La clasificación se reutiliza del análisis previo (`photo_ranking.csv`); no se reauditorió.",
        "",
        "### Faltantes en esta PC",
        "",
        "| Faltante | Ruta esperada para descargar | Impacto |",
        "|---|---|---|",
        "| ~70 HEIC del bosque fueguino `IMG_6966`–`IMG_7033` + `IMG_6966.MOV` (Drive → “Generador de pistas/Parque nacional”) | "
        "`C:\\Users\\Lucas\\Downloads\\GENERADOR_DE_PISTAS_DRIVE\\Generador de pistas\\Parque nacional\\` | "
        "Sin esto no hay texturas de lenga/ñire/guindo. **No autoriza regenerar ni exportar la pista Parque Nacional.** |",
        "| Originales HEIC de la raíz de Drive más allá de los 44 ya bajados | "
        "`C:\\Users\\Lucas\\Downloads\\GENERADOR_DE_PISTAS_DRIVE\\Generador de pistas\\` | Solo ampliaría resolución; los 44 actuales ya son 3024×4032. |",
        "| Fotos cenitales de coirón aislado con fondo neutro / cielo nublado | "
        "misma carpeta, sugerido `...\\Parque nacional\\` o `...\\Estepa\\` | El atlas actual es provisional. |",
        "| Regla, cinta métrica o carta de grises en cuadro | — | La escalación es estimada; ver fichas. |",
        "",
        "No hay unidad de Google Drive para escritorio montada (`C:\\Users\\Lucas\\Google Drive` y "
        "`D:\\` revisados; solo aparecen `Downloads` y `Pictures`).",
        "",
        "## 3. Materiales producidos (entregable 2)",
        "",
        "| ID | Fuente | Fecha EXIF | GPS EXIF | Escala estimada | Uso previsto |",
        "|---|---|---|---|---|---|",
    ]
    for x in m["materiales"]:
        e = x["exif"]
        gps = "—"
        if e.get("lat") is not None:
            gps = f"{e['lat']}, {e['lon']}"
        lines.append(
            f"| `{x['id']}` | {Path(x['fuente']).name} | {e['fecha'] or '—'} | {gps} | "
            f"{x['escala']['metres_per_tile']} m/repetición | {x['uso_previsto']} |"
        )
    v = m["vegetacion"]["atlas"]
    lines += [
        "",
        f"Vegetación: `{v['png_2k']}` / `{v['dds_2k']}` — atlas {v['grid']}, celdas "
        f"{v['cell_size_2k']} px (2K) y {v['cell_size_1k']} px (1K), DXT5 con alfa. "
        "Sirve para GrassFX (`TEXTURE`/`TEXTURE_GRID`) y para vegetación estática sin CSP. "
        "**Es billboard/tarjeta, no modelo 3D.**",
        "",
        "### Formato DDS",
        "",
        "- Albedo, normal y altura: DXT1 con mipmaps (igual que `canvasToDDS(..., dxt=true)`).",
        "- ORM: BGRA sin comprimir con mipmaps (igual que el camino de máscaras de `canvasToDDS(..., dxt=false)`). "
        "Convención declarada de este lote: **R=AO, G=rugosidad, B=altura relativa**. "
        "El repo no tiene contrato verificado para `_ao_rough_h` (`docs/manifiesto_canales_ao_rough_h.json` "
        "lo marca `status: unknown`), así que esta semántica es propia del nuevo set y requiere calibración en el motor.",
        "- Atlas de pasto: DXT5 con mipmaps (igual que `rgbaToDDS(..., five=true)`), con relleno de color "
        "bajo el alfa para evitar halos.",
        "",
        "## 4. Control de calidad",
        "",
        "Referencia: medianas de `photo_metrics.csv` "
        f"(R={m['referencia_photo_metrics_medianas']['mean_r']}, "
        f"G={m['referencia_photo_metrics_medianas']['mean_g']}, "
        f"B={m['referencia_photo_metrics_medianas']['mean_b']}, "
        f"sat={m['referencia_photo_metrics_medianas']['sat_mean']}).",
        "",
        "| Material | Métricas | Δ vs mediana foto (%) |",
        "|---|---|---|",
    ]
    for x in m["materiales"]:
        d = x["qa"]["delta_vs_photo_median_pct"]
        delta = ", ".join(f"{k} {v:+.1f}" for k, v in d.items())
        lines.append(f"| `{x['id']}` | {_fmt_qa(x['qa'])} | {delta} |")
    lines += [
        "",
        "**Lectura:** el objetivo de costura es `seam_x_over_interior` y `seam_y_over_interior` "
        "≤ 1,5 (el salto al repetir no debe superar 1,5× el vecino interior). Las cifras de color "
        "son mediciones objetivas del pipeline; NO implican aprobación visual. La comparación con "
        "`photo_metrics.csv` no es un certificado de coincidencia de encuadre (el roadmap advierte "
        "lo mismo para AC).",
        "",
        "## 5. Hojas de contacto",
        "",
    ]
    for h in m["hojas_contacto"]:
        lines.append(f"- `{h['path']}` — {h['rows']} filas, {h['bytes']:,} bytes.")
    lines.append(f"- `{v.get('contact_sheet','')}` — atlas de pasto sobre fondo gris.")
    lines += [
        "",
        "Cada fila muestra albedo | mosaico 3×3 | foto de origen. La hoja de mapas muestra "
        "albedo | normal | ORM | altura.",
        "",
        "## 6. Limitaciones del piloto",
        "",
    ]
    for x in m["materiales"]:
        lines.append(f"- `{x['id']}`: {x['escala']['note']}")
    lines += [
        "- `cuneta_fino_agrietado` procede de una toma con perspectiva; puede requerir rectificación "
        "manual antes de usarse como textura repetible.",
        "- El atlas de pasto usa GrabCut sobre vegetación de borde, no ejemplares aislados: recortes "
        "y color deben revisarse; cobertura alfa media "
        f"{m['vegetacion']['alpha_stats']['cobertura_media_pct']}%.",
        "- Las normales usan convención OpenGL (Y+ arriba). Si el motor espera DirectX, invertir el canal G.",
        "- Rugosidad y AO son **estimaciones derivadas del albedo**, no mediciones de campo; "
        "no hay fotos de superficie húmeda ni datos de calibración.",
        "- No se declaró ningún material como aprobado: falta la revisión visual de Claude.",
        "",
        "## 7. Plan de producción del resto (entregable 3)",
        "",
        "Secuencia propuesta, **no ejecutada**; cada bloque requiere aprobación y revisión de contact sheets.",
        "",
        "| Bloque | Materials estimados | Horas | Dependencia |",
        "|---|---:|---:|---|",
        "| Pisos: ripio suelto este, huellas, roderas, serrucho/pozos, banco de curva, tierra | 6–8 | 6–9 | revisión del piloto |",
        "| Cunetas y bordes: talud, corte erosionado, fondo de cuneta, transición ripio/tierra/pasto | 4–6 | 5–7 | fotos 6894/6897/6905 + revisión |",
        "| Pastos y matas: atlas definitivo + variantes de coirón/mata | 4–6 | 6–9 | fotos macro nuevas (Lucas) |",
        "| Árboles fueguinos (solo billboards/tarjetas) | 3–4 | 4–8 | descargar “Parque nacional”; **no es para Río Grande** |",
        "| Piedras, alambrado y postes | 2–3 | 2–4 | fotos útiles ya disponibles |",
        "| QA, contact sheets, catálogo y ajustes | — | 4–6 | todos los bloques |",
        "| **Total orientativo** | **19–27** | **27–43 h** | sin esperas de aprobación ni sesiones de AC |",
        "",
        "No se generan builds, no se instala nada y no se toca Parque Nacional en ningún bloque.",
        "",
        "## 8. Cierre",
        "",
        "Este lote produjo material fuente únicamente. No hubo commit, push, merge, rebase ni cambio de rama. "
        "No se accedió a `generador-de-pistas-pbr`. No se sobrescribieron originales, evidencias ni backups; "
        "los descartes eventuales van a `assets_fuente/texturas_fotos/_descartados/`. "
        "Ningún archivo supera 50 MB (ver tamaños en el manifiesto).",
        "",
    ]
    path = DOCS / "INFORME_PILOTO.md"
    path.write_text("\n".join(lines), encoding="utf-8")
    return path


def write_catalog(m: dict) -> Path:
    lines = [
        "# Catálogo de texturas propias (fotos de Lucas Barria)",
        "",
        "Estado: **lote piloto pendiente de revisión visual**. Ningún asset está integrado al generador.",
        "Licencia de todos los archivos listados: **propia — Lucas Barria**. "
        "No se incluyen assets de terceros.",
        "",
        "Convención de DDS: DXT1 para albedo/normal/altura, BGRA sin comprimir para ORM "
        "(R=AO, G=rugosidad, B=altura relativa) y DXT5 para atlas con alfa. Todos con mipmaps. "
        "La semántica de ORM es declarada por este pipeline, no validada por el motor.",
        "",
        "## Fichas",
        "",
    ]
    for x in m["materiales"]:
        e = x["exif"]
        gps = "—"
        if e.get("lat") is not None:
            gps = f"{e['lat']}, {e['lon']}"
        lines += [
            f"### `{x['id']}` — {x['titulo']}",
            "",
            f"- **Foto de origen**: `{Path(x['fuente']).name}` (fecha EXIF {e['fecha'] or '—'}; GPS {gps}; "
            f"{e.get('camara','') or 'iPhone'}; focal equivalente {e.get('focal_equiv_mm','') or '26 mm'}).",
            "- **Procesos**: " + "; ".join(x["procesos"]) + ".",
            f"- **Escala**: {x['escala']['metres_per_tile']} m por repetición. {x['escala']['note']}",
            f"- **Uso previsto**: {x['uso_previsto']}",
            "- **Licencia**: propia — Lucas Barria.",
            "- **Entregas**: 2K y 1K en PNG y DDS; ORM además con alias `_ao_rough_h`.",
        ]
        for res in ("2k", "1k"):
            files = x["archivos"][res]
            primary = files["albedo"]
            lines.append(f"  - {res.upper()} albedo: `{Path(primary['png']).name}` · SHA256 `{primary['sha256']}` · "
                         f"DDS `{Path(primary['dds']).name}` · SHA256 `{primary['dds_sha256']}`")
        lines += [
            f"- **QA**: costura X/Y {x['qa']['seam']['seam_x_mae']}/{x['qa']['seam']['seam_y_mae']}; "
            f"color {x['qa']['color']['mean_r']}/{x['qa']['color']['mean_g']}/{x['qa']['color']['mean_b']} "
            f"(sat {x['qa']['color']['sat_mean']}).",
            "",
        ]
    v = m["vegetacion"]["atlas"]
    lines += [
        "### `atlas_pasto_provisional` — coirón/pasto de estepa (tarjetas alfa)",
        "",
        "- **Fotos de origen**: " + ", ".join(
            f"`{c['fuente']}` ({c['descripcion']})" for c in m["vegetacion"]["cards"]
        ) + ".",
        "- **Procesos**: recorte de borde, GrabCut + limpieza de componentes, feathering, "
        "delighting suave, relleno de color bajo alfa, atlas 4×1, PNG + DDS DXT5.",
        "- **Escala**: no calibrada; altura de tarjeta estimada 0,2–0,4 m según specie visual. "
        "Requiere foto macro con regla para fijarla.",
        "- **Uso previsto**: GrassFX (`TEXTURE`, `TEXTURE_GRID=4,1`) y vegetación estática sin CSP. "
        "**Billboards/tarjetas, no modelos 3D.**",
        "- **Licencia**: propia — Lucas Barria.",
        f"- **SHA256**: 2K `{v['sha256_2k']}` · 1K `{v['sha256_1k']}` · "
        f"DDS 2K `{v['sha256_dds_2k']}` · DDS 1K `{v['sha256_dds_1k']}`.",
        "- **Estado**: provisional; revisar recortes en `docs/texturas/contact_sheets/contact_pasto_atlas.png`.",
        "",
        "## Fuentes excluidas explícitamente",
        "",
        "- Carpeta Drive “Texturas” (capturas de Rally de Portugal/Fafe, copyright de terceros).",
        "- `unpacked-btbfin_kanniranni.kn5` (mod compartido, licencia no verificada).",
        "- Bibliotecas externas y generadores de IA en línea.",
        "",
    ]
    path = DOCS / "CATALOGO_TEXTURAS_PROPIAS.md"
    path.write_text("\n".join(lines), encoding="utf-8")
    return path


def main() -> None:
    m = json.loads(MANIFEST.read_text(encoding="utf-8"))
    print(json.dumps({
        "informe": str(write_report(m)),
        "catalogo": str(write_catalog(m)),
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
