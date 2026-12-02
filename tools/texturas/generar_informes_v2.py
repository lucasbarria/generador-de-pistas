"""Escribe el informe y el catálogo actualizados desde el manifiesto v2."""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
DOCS = ROOT / "docs" / "texturas"
MANIFEST = DOCS / "MANIFIESTO_PILOTO_V2.json"


def _fmt(mat: dict) -> str:
    q = mat["qa"]
    return (
        f"costura X/Y {q['seam']['seam_x_over_interior']:.2f}/"
        f"{q['seam']['seam_y_over_interior']:.2f}× vecino; "
        f"nitidez {q['nitidez_fuente']} → {q['nitidez_albedo']} "
        f"({q['retencion_nitidez_pct']}% retenido); "
        f"RGB {q['color']['mean_r']}/{q['color']['mean_g']}/{q['color']['mean_b']}"
    )


def write_report(m: dict) -> Path:
    v = m["vegetacion"]
    ref = m["referencia_photo_metrics_medianas"]
    lines = [
        "# Lote piloto v2 — informe de correcciones",
        "",
        f"- Generado: {m['generado']}.",
        "- Estado: **PENDIENTE DE REVISIÓN VISUAL**. Ningún material está aprobado; "
        "Claude/Lucas deben revisar las nuevas hojas de contacto.",
        "- Antecedente: `REVISION_CLAUDE_PILOTO.md`. El piloto v1 rechazado está en "
        "`assets_fuente/texturas_fotos/_descartados/piloto_v1/`; sus contact sheets en "
        "`docs/texturas/contact_sheets/_piloto_v1/`. No se borró nada.",
        "- No se integró al generador ni a Assetto Corsa; no se generó/exportó ninguna pista; "
        "no se abrió Chrome ni AC. Solo se escribió en `assets_fuente/texturas_fotos/`, "
        "`tools/texturas/` y `docs/texturas/`.",
        "",
        "## 1. Correcciones aplicadas",
        "",
        "| # | Pedido | Cómo quedó | Evidencia |",
        "|---|---|---|---|",
        "| 1 | Sin plumado; quilting/texture bombing; conservar contraste | "
        "`image quilting` con 96 parches, 2 pasadas y corte duro de mínimo error; anillo "
        "periódico para cerrar la teselación. Sin difuminado de cruz. | `quilt.py`, "
        "`tests/test_quilt.py` (costura 1,03/1,11 en 512 px), QA por material |",
        "| 2 | 2K por 2 m + detalle cada 0,5 m | Albedo 2048² para 2 m (1 mm/px) y mapa de "
        "detalle 1024² para 0,5 m (0,5 mm/px), derivado del paso alto del albedo. | "
        "`archivos.detail` en el manifiesto, `contact_v2_detalle.png` |",
        "| 3 | Rectificar cuneta/talud | Homografía sobre trapecio inferior de IMG_6896 + "
        "métrica de cielo; se conserva solo si pasa el control. | `rectificar.py`, campo "
        "`rectificacion` por material |",
        "| 4 | Variante pedregosa real | IMG_6881 (casi idéntica a 6880) sustituida por "
        "IMG_6902, sector S7, piedra más grande y color más marrón. | ficha "
        "`piso_ripio_pedregoso_este_v2` |",
        "| 5 | Pasto provisional rechazado | 8 tarjetas de coirón **procedurales** pajizas "
        "generadas en Blender 5.3 con paleta muestreada de fotos de estepa; atlas 8×1 con alfa. | "
        "`blender_coiron.py`, `BLENDER_REGISTRO.md`, `contact_v2_coiron.png` |",
        "| 6 | Cuneta con cielo | Rectificada o descartada automáticamente; nunca se tesela "
        "una foto con horizonte sin corregir. | campo `rectificacion` |",
        "",
        "## 2. Fuentes, licencias y Blender",
        "",
        "- Fotos: HEIC originales de Lucas (`RIO_GRANDE_ANALISIS/ORIGINALES`, iPhone 13, "
        "14/11/2026). Paleta de coirón muestreada de IMG_6887, IMG_6891 e IMG_6872 (JPG del repo).",
        "- Todo lo producido: **propia — Lucas Barria**. No se usó la carpeta Drive “Texturas”, "
        "ni `unpacked-btbfin_kanniranni.kn5`, ni la opción CC0 de H4 (no hace falta).",
        f"- Blender: **{v['blender']['version']}**, ejecutable `{v['blender']['ejecutable']}`. "
        "No se usó el Blender 4.5 del flujo RBR. Comando registrado en `BLENDER_REGISTRO.md` "
        "y en `coiron_blender_meta.json`.",
        "",
        "## 3. Materiales",
        "",
        "| ID | Foto | Fecha EXIF | GPS | Escala | Uso |",
        "|---|---|---|---|---|---|",
    ]
    for x in m["materiales"]:
        e = x["exif"]
        gps = "—" if e.get("lat") is None else f"{e['lat']}, {e['lon']}"
        lines.append(
            f"| `{x['id']}` | {Path(x['fuente_real']).name} | {e['fecha'] or '—'} | {gps} | "
            f"{x['escala']['metres_per_tile']} m/repetición · detalle "
            f"{x['escala']['detail_metres_per_tile']} m | {x['uso_previsto']} |"
        )
    lines += [
        "",
        "### Control de calidad medido",
        "",
        f"Referencia `photo_metrics.csv` (medianas): R={ref['mean_r']}, G={ref['mean_g']}, "
        f"B={ref['mean_b']}, L50={ref['lum_p50']}, sat={ref['sat_mean']}. "
        "Umbral de costura: ≤1,5× el vecino interior. Umbral de nitidez: ≥75 % de la foto fuente.",
        "",
        "| Material | Métricas | Δ color vs mediana (%) | Rectificación |",
        "|---|---|---|---|",
    ]
    for x in m["materiales"]:
        d = x["qa"]["delta_vs_photo_median_pct"]
        delta = ", ".join(f"{k} {val:+.1f}" for k, val in d.items())
        rect = x.get("rectificacion")
        rtxt = "—" if not rect else (
            f"{rect['resultado']}; lum={rect['top_mean_lum_0_255']}, "
            f"detalle={rect['top_detail_sd_0_255']}, azul={rect['blue_bright_fraction_pct']}%"
        )
        lines.append(f"| `{x['id']}` | {_fmt(x)} | {delta} | {rtxt} |")
    lines += [
        "",
        "**Lectura:** las cifras son objetivas y no equivalen a aprobación visual. La semántica "
        "del ORM (R=AO, G=rugosidad, B=altura) es declarada por este pipeline; el repo no tiene "
        "contrato verificado. Normales en convención OpenGL (Y+ arriba).",
        "",
        "## 4. Detalle y variantes",
        "",
        "| Material | Detalle | Variantes | Máscara |",
        "|---|---|---|---|",
    ]
    for x in m["materiales"]:
        det = x["archivos"]["detail"]["1k"]
        lines.append(
            f"| `{x['id']}` | `{Path(det['png']).name}` ({det['pixeles_por_metro']:.0f} px/m) · "
            f"SHA256 `{det['sha256']}` | " + ", ".join(f"`{a['nombre']}`" for a in x["variantes"]) +
            f" | `{Path(x['mascara_estocastica']['png']).name}` |"
        )
    lines += [
        "",
        "Las 4 variantes se pueden mezclar con la máscara estocástica en el shader o en una "
        "máscara de capa; así se rompe la repetición del mosaico sin grilla de parches visible.",
        "",
        "## 5. Vegetación procedural",
        "",
        f"- Origen: **{v['origen']}** (no foto). Foto: `{v['foto']}`. "
        f"Grid {v['grid']}, celdas {v['cell_size_2k']}/{v['cell_size_1k']} px.",
        f"- Paleta tomada de {', '.join(v['paleta']['fotos_muestreadas'])}: "
        + ", ".join("#" + "".join(f"{int(c * 255):02x}" for c in col)
                    for col in v["paleta"]["colores"]) + ".",
        f"- SHA256: 2K `{v['sha256_2k']}` · 1K `{v['sha256_1k']}` · "
        f"DDS 2K `{v['sha256_dds_2k']}` · DDS 1K `{v['sha256_dds_1k']}`.",
        f"- Cobertura alfa media {v['cobertura_media_pct']}%; triángulos por tarjeta "
        f"{v['triangulos_por_tarjeta']}.",
        "",
        "## 6. Hojas de contacto",
        "",
    ]
    for h in m["hojas_contacto"]:
        lines.append(f"- `{h['path']}` — {h['rows']} filas, {h['bytes']:,} bytes.")
    lines += [
        "",
        "## 7. Faltan y plan del resto",
        "",
        "- Siguen sin estar en esta PC las fotos del Drive “Parque nacional” "
        "(IMG_6966–IMG_7033, IMG_6966.MOV). No autorizan regenerar ni exportar esa pista.",
        "- Para coirón **fotográfico** hacen falta 6 tomas aisladas de costado con fondo liso "
        "y regla a 1 m; hasta entonces el atlas es procedural y así está marcado.",
        "- Resto de producción (no ejecutado): pisos sueltos/huellas/roderas, cordón, taludes, "
        "piedras, alambrado, variantes de coirón y QA final. Cada bloque requiere revisión.",
        "",
        "## 8. Cierre",
        "",
        "No hubo commit, push, merge, rebase ni cambio de rama. No se accedió a "
        "`generador-de-pistas-pbr`. No se sobrescribieron originales, evidencias ni backups; "
        "el material rechazado se movió a `_descartados/`. Ningún archivo supera 50 MB "
        "(verificado por `verificar_v2.py`).",
        "",
    ]
    path = DOCS / "INFORME_PILOTO_V2.md"
    path.write_text("\n".join(lines), encoding="utf-8")
    return path


def write_catalog(m: dict) -> Path:
    v = m["vegetacion"]
    lines = [
        "# Catálogo de texturas propias (fotos y procedimientos de Lucas Barria)",
        "",
        "Estado: **piloto v2 pendiente de revisión visual**. Ningún asset está integrado al generador.",
        "Licencia de todo lo listado: **propia — Lucas Barria**. Sin assets de terceros.",
        "",
        "Convención DDS: DXT1 para albedo/normal/altura/detalle, BGRA sin comprimir para ORM "
        "(R=AO, G=rugosidad, B=altura relativa) y DXT5 para atlas con alfa. Todos con mipmaps. "
        "La semántica de ORM es declarada por el pipeline, no validada en el motor.",
        "",
        "Marcas de origen: **foto** = derivado de una foto HEIC de Lucas; "
        "**procedural** = generado por script (sin foto de entrada).",
        "",
        "## Fichas",
        "",
    ]
    for x in m["materiales"]:
        e = x["exif"]
        gps = "—" if e.get("lat") is None else f"{e['lat']}, {e['lon']}"
        lines += [
            f"### `{x['id']}` — {x['titulo']}",
            "",
            f"- **Origen**: foto. **Foto de origen**: `{Path(x['fuente_real']).name}` "
            f"(fecha EXIF {e['fecha'] or '—'}; GPS {gps}; {e.get('camara', '') or 'iPhone'}; "
            f"focal equivalente {e.get('focal_equiv_mm', '') or '26 mm'}).",
            "- **Procesos**: " + "; ".join(x["procesos"]) + ".",
            f"- **Escala**: {x['escala']['metres_per_tile']} m por repetición del albedo 2K "
            f"(1 mm/px); detalle 1K cada {x['escala']['detail_metres_per_tile']} m "
            f"(0,5 mm/px). {x['escala']['note']}",
            f"- **Uso previsto**: {x['uso_previsto']}",
            f"- **Nota**: {x['nota']}",
            "- **Licencia**: propia — Lucas Barria.",
        ]
        for res in ("2k", "1k"):
            for label in ("albedo", "normal", "orm", "height"):
                info = x["archivos"][label][res]
                lines.append(
                    f"  - {res.upper()} {label}: `{Path(info['png']).name}` · "
                    f"SHA256 `{info['sha256']}` · DDS `{Path(info['dds']).name}` · "
                    f"SHA256 `{info['dds_sha256']}`"
                )
        det = x["archivos"]["detail"]["1k"]
        lines.append(f"  - Detalle 1K: `{Path(det['png']).name}` · SHA256 `{det['sha256']}`")
        for var in x["variantes"]:
            lines.append(f"  - Variante `{var['nombre']}`: `{Path(var['png']).name}` · "
                         f"SHA256 `{var['sha256']}`")
        lines += [
            f"  - Máscara estocástica: `{Path(x['mascara_estocastica']['png']).name}` · "
            f"SHA256 `{x['mascara_estocastica']['sha256']}`",
            f"- **QA**: costura {x['qa']['seam']['seam_x_over_interior']:.2f}/"
            f"{x['qa']['seam']['seam_y_over_interior']:.2f}× vecino; nitidez retenida "
            f"{x['qa']['retencion_nitidez_pct']}%; color "
            f"{x['qa']['color']['mean_r']}/{x['qa']['color']['mean_g']}/"
            f"{x['qa']['color']['mean_b']}.",
            "",
        ]

    lines += [
        f"### `{v['id']}` — {v['titulo']}",
        "",
        f"- **Origen**: **procedural** (script en Blender {v['blender']['version']}). "
        f"**Foto de origen**: ninguna (`{v['foto']}`).",
        f"- **Paleta**: muestreada de {', '.join(v['paleta']['fotos_muestreadas'])}; "
        f"{v['paleta']['metodo']}. Colores: "
        + ", ".join("#" + "".join(f"{int(c * 255):02x}" for c in col)
                    for col in v["paleta"]["colores"]) + ".",
        f"- **Comando**: `{v['blender']['comando']}`",
        "- **Procesos**: hojas en abanico con 5 segmentos, 30–60 cm, color por vértice, "
        "cámara ortográfica, película transparente, emisión plana (sin iluminación horneada), "
        "atlas 8×1, PNG + DDS DXT5.",
        "- **Escala**: no calibrada en metros; altura de tarjeta 0,3–0,6 m según diseño. "
        "Requiere foto macro con regla para fijarla.",
        f"- **Uso previsto**: {v['uso_previsto']}",
        "- **Licencia**: propia — Lucas Barria (mallas generadas por script; sin CC0 ni terceros).",
        f"- **SHA256**: 2K `{v['sha256_2k']}` · 1K `{v['sha256_1k']}` · "
        f"DDS 2K `{v['sha256_dds_2k']}` · DDS 1K `{v['sha256_dds_1k']}`.",
        f"- **Estado**: {v['estado']}. Revisar `docs/texturas/contact_sheets/contact_v2_coiron.png`.",
        "",
        "## Materiales retirados (no aprobados)",
        "",
        "- `piso_ripio_pedregoso_oeste` (v1): duplicado de IMG_6880; sustituido por "
        "`piso_ripio_pedregoso_este_v2`.",
        "- `cuneta_fino_agrietado` (v1): contenía cielo/horizonte; sustituido por "
        "`cuneta_finos_rectificados_s6_v2`.",
        "- `atlas_pasto_provisional` (v1): celdas vacías, cartel y pasto verde; sustituido "
        "por `atlas_coiron_procedural_v2`.",
        "- Sus archivos están en `assets_fuente/texturas_fotos/_descartados/piloto_v1/`.",
        "",
        "## Fuentes excluidas explícitamente",
        "",
        "- Carpeta Drive “Texturas” (capturas de Rally de Portugal/Fafe).",
        "- `unpacked-btbfin_kanniranni.kn5` (licencia no verificada).",
        "- Blender 4.5 del flujo RBR (no se usó para este lote).",
        "- Generadores de IA en línea y bibliotecas de terceros.",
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
