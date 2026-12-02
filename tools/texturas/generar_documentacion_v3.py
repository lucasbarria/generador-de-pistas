"""Genera CATALOGO_TEXTURAS_PROPIAS_V3.md e INFORME_PILOTO_V3.md desde los
manifiestos v2/v3g y el JSON del detector. No sobrescribe nada.
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
DOCS = ROOT / "docs" / "texturas"


def rel(p: str | Path) -> str:
    return Path(p).relative_to(ROOT).as_posix()


def cargar():
    v2 = json.loads((DOCS / "MANIFIESTO_PILOTO_V2.json").read_text(encoding="utf-8"))
    v3 = json.loads((DOCS / "MANIFIESTO_PILOTO_V3g.json").read_text(encoding="utf-8"))
    det = json.loads((DOCS / "RESULTADO_DETECTOR_REPETICION.json").read_text(encoding="utf-8"))
    return v2, v3, det


def ficha_material(mat: dict) -> str:
    e = mat["exif"]
    lineas = [
        f"### `{mat['id']}` — {mat['titulo']}",
        "",
        f"- **Origen**: {mat['origen']}. **Foto de origen**: `{Path(mat['fuente']).name}` "
        f"(fecha EXIF {e.get('fecha', 'n/d')}; GPS {e.get('lat')}, {e.get('lon')}; "
        f"{e.get('camara', 'n/d')}; focal equivalente {e.get('focal_equiv_mm', 'n/d')} mm).",
        f"- **Procesos**: " + "; ".join(mat["procesos"]) + ".",
        f"- **Escala**: {mat['escala'].get('metres_per_tile')} m por repetición del albedo 2K · "
        f"detalle 1K cada {mat['escala'].get('detail_metres_per_tile')} m. "
        + mat["escala"].get("note", ""),
        f"- **Uso previsto**: {mat['uso_previsto']}.",
        f"- **Nota**: {mat['nota']}",
        "- **Licencia**: propia — Lucas Barria.",
    ]
    for label, bloques in mat["archivos"].items():
        for resol, info in bloques.items():
            dds = info.get("dds")
            sha = f" · DDS `{Path(dds).name}` · SHA256 `{info.get('dds_sha256')}`" if dds else ""
            lineas.append(f"  - {label} {resol}: `{Path(info['png']).name}` · "
                          f"SHA256 `{info['sha256']}`{sha}")
    for v in mat.get("variantes", []):
        lineas.append(f"  - Variante `{v['nombre']}`: `{Path(v['png']).name}` · "
                      f"SHA256 `{v['sha256']}` · máscara `{Path(v['mascara']).name}` · "
                      f"SHA256 `{v['mascara_sha256']}`")
    q = mat["qa"]
    lineas.append(
        f"- **QA**: costura X/Y {q['seam']['seam_x_over_interior']}/"
        f"{q['seam']['seam_y_over_interior']}× vecino interior; nitidez retenida "
        f"{q['retencion_nitidez_pct']}%; color R/G/B "
        f"{q['color']['mean_r']}/{q['color']['mean_g']}/{q['color']['mean_b']}."
    )
    lineas.append(f"- **Corte**: {json.dumps(mat['corte'], ensure_ascii=False)}.")
    lineas.append("")
    return "\n".join(lineas)


def catalogo(v2: dict, v3: dict, det: dict) -> str:
    veg = v3["vegetacion"]
    v2v = v2["vegetacion"]
    s = [
        "# Catálogo de texturas propias — piloto v3",
        "",
        "Estado: **PENDIENTE_REVISION — pendiente de revisión visual de Claude**. "
        "Ningún asset está integrado al generador.",
        "Licencia de todo lo listado: **propia — Lucas Barria**. Sin assets de terceros. "
        "Parque Nacional intacto.",
        "",
        "Este catálogo es nuevo y no reemplaza a `docs/texturas/CATALOGO_TEXTURAS_PROPIAS.md` "
        "(piloto v2, rechazado), que se conserva sin modificaciones. "
        "Manifiesto de trazabilidad: `docs/texturas/MANIFIESTO_PILOTO_V3g.json`.",
        "",
        "Convención DDS: DXT1 para albedo/normal/altura/detalle, BGRA sin comprimir para ORM "
        "(R=AO, G=rugosidad, B=altura relativa) y DXT5 para atlas con alfa. Todos con mipmaps. "
        "La semántica de ORM es declarada por el pipeline, no validada en el motor.",
        "",
        "Marcas de origen: **foto** = derivado de una foto HEIC de Lucas; **procedural** = "
        "generado por script (sin foto de entrada).",
        "",
        "## Fichas",
        "",
    ]
    for mat in v3["materiales"]:
        s.append(ficha_material(mat))

    s += [
        f"### `{veg['id']}` — {veg['titulo']}",
        "",
        "- **Origen**: **procedural** (Blender 5.3 en background). **Foto de origen**: ninguna.",
        f"- **Paleta**: derivada de fotos propias {', '.join(veg['paleta']['fotos_muestreadas'])}; "
        "tres familias cromáticas (base verde grisácea, pajizo dorado, ocre). "
        f"Muestras: {json.dumps(veg['paleta']['muestras'], ensure_ascii=False)}. "
        f"Archivo: `{rel(veg['paleta']['archivo'])}`.",
        f"- **Procesos**: {'; '.join(veg['correcciones'])}.",
        f"- **Grid**: `{veg['grid']}` · celdas {veg['cell_size_2k']} px (2K) y "
        f"{veg['cell_size_1k']} px (1K).",
        f"- **Comando**: `{veg['blender']['comando']}`",
        f"- **Uso previsto**: {veg['uso_previsto']}",
        "- **Licencia**: propia — Lucas Barria (mallas generadas por script; sin assets de terceros).",
        f"- **SHA256**: 2K `{veg['sha256_2k']}` · 1K `{veg['sha256_1k']}` · "
        f"DDS 2K `{veg['sha256_dds_2k']}` · DDS 1K `{veg['sha256_dds_1k']}`.",
        f"- **QA**: cobertura alfa media {veg['cobertura_media_pct']}% "
        f"(v2: {v2v['cobertura_media_pct']}%); masa en el tercio inferior "
        f"{veg['masa_tercio_inferior_pct']}% (v2: sin medir); triángulos por tarjeta "
        f"{veg['triangulos_por_tarjeta']} (v2: {v2v['triangulos_por_tarjeta']}).",
        f"- **Estado**: {veg['estado']}. Revisar `{rel(veg['contact_sheet'])}`.",
        "",
        "## Hojas de contacto nuevas",
        "",
    ]
    for h in v3["hojas_contacto"]:
        s.append(f"- `{rel(h['path'])}`")
    s += [
        "",
        "## Detector de repetición",
        "",
        f"- Script: `tools/texturas/detector_repeticion.py` (v{det['version_detector']}).",
        f"- Salida: `{rel(DOCS / 'RESULTADO_DETECTOR_REPETICION.json')}`.",
        f"- Resultado: piloto v2 **{det['resumen']['piloto_v2']}** · "
        f"piloto v3 **{det['resumen']['piloto_v3']}** · "
        f"discrimina: {det['resumen']['detector_discrimina']}.",
        "",
        "## Materiales retirados de este piloto",
        "",
        "Las revisiones a, b, c, d, e y f del coirón y todas las versiones del tile anteriores "
        "al arreglo del cierre DP están en "
        "`assets_fuente/texturas_fotos/_descartados/piloto_v3_descartes/`. "
        "Ningún archivo vigente fue sobrescrito: los intentos descartados se movieron antes "
        "de regenerar.",
        "",
        "## Fuentes excluidas explícitamente",
        "",
        "- Carpeta Drive “Texturas” (capturas de Rally de Portugal/Fafe).",
        "- `unpacked-btbfin_kanniranni.kn5` (licencia no verificada).",
        "- Blender 4.5 del flujo RBR (no se usó para este lote).",
        "- Generadores de IA en línea y bibliotecas de terceros.",
        "- Parque Nacional: sin cambios.",
        "",
    ]
    return "\n".join(s)


def informe(v2: dict, v3: dict, det: dict) -> str:
    s = [
        "# Informe Piloto v3 — texturas propias",
        "",
        "**ESTADO: `PENDIENTE_REVISION`.** No declarar aprobado. "
        "Pendiente de revisión visual de Claude.",
        "",
        "## 1. Motivo",
        "",
        "El piloto v2 fue rechazado en `docs/PROMPTS_PASOS_20261123.md` (punto 2) por estampado "
        "en grilla regular: piedras clonadas en filas diagonales, parches demasiado chicos, "
        "siempre el de menor error y una sola región de la foto reutilizada. Las métricas de "
        "costura/nitidez del v2 no detectaron el defecto.",
        "",
        "## 2. Qué cambió",
        "",
        "1. **Ripio/cuneta**: se abandonó el quilting y se volvió al método del piloto 1 "
        "(`desplazamiento de media imagen`), con **corte duro de mínima energía por programación "
        "dinámica** en vez de plumado. El camino se calcula a 256 px y cierra exactamente en la "
        "misma columna; se reescala al tamaño final. Sin mezcla de píxeles.",
        "2. **4 variantes + máscaras estocásticas** envolventes por material.",
        "3. **Coirón**: paleta nueva muestreada de fotos propias con base verde grisácea + pajizo "
        "dorado/ocre; 260–320 hojas por tarjeta (75% cortas, 20% medias, 5% largas), puntas curvas "
        "y caídas, tres tamaños y tono distinto por tarjeta. Los parámetros finales se eligieron "
        "con un barrido automático de densidad y masa inferior.",
        "4. **Detector automático de repetición** nuevo, aplicado a los 3 materiales y a sus "
        "mosaicos 3x3, con umbral que FALLA sobre el v2 y PASA sobre el v3.",
        "5. **Hojas de contacto nuevas** con nombres explícitos por tipo de mapa.",
        "",
        "No se modificaron `src/`, `tools/pipeline/`, `docs/pipeline/`, `docs/evidence/`, ni los "
        "manifiestos/catálogos del piloto v2. No se abrieron AC ni RBR.",
        "",
        "## 3. Rutas exactas",
        "",
        "- Manifiesto definitivo: `docs/texturas/MANIFIESTO_PILOTO_V3g.json`",
        "- Manifiesto intermedio de los 3 materiales: `docs/texturas/MANIFIESTO_PILOTO_V3.json`",
        "- Catálogo: `docs/texturas/CATALOGO_TEXTURAS_PROPIAS_V3.md`",
        "- Detector: `tools/texturas/detector_repeticion.py`",
        "- Salida del detector: `docs/texturas/RESULTADO_DETECTOR_REPETICION.json`",
        "- Tileado: `tools/texturas/tile_shift_v3.py`",
        "- Generador de materiales: `tools/texturas/generar_v3.py`",
        "- Generador de coirón: `tools/texturas/blender_coiron_v3.py`, "
        "`tools/texturas/generar_coiron_v3g.py`",
        "- Paleta: `tools/texturas/coiron_palette_v3.py`, `tools/texturas/coiron_palette_v3.json`",
        "- Barrido de coirón: `tools/texturas/barrido_coiron_v3.py`",
        "",
        "### Hojas de contacto",
        "",
    ]
    for h in v3["hojas_contacto"]:
        s.append(f"- `{rel(h['path'])}`")
    s += ["", "### Sets PBR", ""]
    for mat in v3["materiales"]:
        s.append(f"- `{rel(Path(mat['archivos']['albedo']['2k']['png']).parent)}/`")
    s += [
        f"- `{rel(Path(v3['vegetacion']['png_2k']).parent)}/`",
        "",
        "## 4. Detector de repetición",
        "",
        "Dos señales independientes sobre la luminancia reducida: (1) pico de autocorrelación 2D "
        "fuera del origen, con high-pass y exigencia de periodicidad en grilla para no confundir "
        "un pico aislado con un estampado; (2) MAE de parches desplazados. En mosaicos 3x3 se "
        "excluye la retícula de tiles (repetición legítima) con tolerancia de ±3 px por remuestreo. "
        "Falla si cualquiera de las dos supera el umbral.",
        "",
        f"Umbrales: `{json.dumps(det['umbrales'], ensure_ascii=False)}`.",
        "",
        "| Material | v2 autocorr / MAE | v2 | v3 autocorr / MAE | v3 |",
        "|---|---|---|---|---|",
    ]
    v2items = det["piloto_v2"]["materiales"] + det["piloto_v2"]["mosaicos_3x3"]
    v3items = det["piloto_v3"]["materiales"] + det["piloto_v3"]["mosaicos_3x3"]
    nombres2 = [Path(x["imagen"]).parent.name for x in det["piloto_v2"]["materiales"]]
    nombres2 += [f"{x['material']} — mosaico 3x3" for x in det["piloto_v2"]["mosaicos_3x3"]]
    nombres3 = [Path(x["imagen"]).parent.name for x in det["piloto_v3"]["materiales"]]
    nombres3 += [f"{x['material']} — mosaico 3x3" for x in det["piloto_v3"]["mosaicos_3x3"]]
    for nb, na, b, a in zip(nombres2, nombres3, v2items, v3items):
        s.append(
            f"| {na} | {b['autocorrelacion_2d']['pico']} / "
            f"{b['parches_desplazados']['mae']} | "
            f"{'PASS' if b['pasa'] else 'FAIL'} | "
            f"{a['autocorrelacion_2d']['pico']} / {a['parches_desplazados']['mae']} | "
            f"{'PASS' if a['pasa'] else 'FAIL'} |"
        )
    s += [
        "",
        f"**Resumen: piloto v2 = {det['resumen']['piloto_v2']} · "
        f"piloto v3 = {det['resumen']['piloto_v3']} · "
        f"discrimina = {det['resumen']['detector_discrimina']}.**",
        "",
        "## 5. Métricas viejas vs nuevas",
        "",
        "| Material | Costura X/Y v2 | Costura X/Y v3 | Nitidez v2 | Nitidez v3 |",
        "|---|---|---|---|---|",
    ]
    for a, b in zip(v2["materiales"], v3["materiales"]):
        qa, qb = a["qa"], b["qa"]
        s.append(
            f"| {b['id']} | {qa['seam']['seam_x_over_interior']}/"
            f"{qa['seam']['seam_y_over_interior']}× | "
            f"{qb['seam']['seam_x_over_interior']}/{qb['seam']['seam_y_over_interior']}× | "
            f"{qa['retencion_nitidez_pct']}% | {qb['retencion_nitidez_pct']}% |"
        )
    v2v, v3v = v2["vegetacion"], v3["vegetacion"]
    s += [
        "",
        "Las métricas de costura del v2 no detectaron el estampado porque miden continuidad local, "
        "no periodicidad global. El detector nuevo sí lo detecta.",
        "",
        "| Coirón | v2 | v3 |",
        "|---|---|---|",
        f"| Cobertura alfa media | {v2v['cobertura_media_pct']}% | {v3v['cobertura_media_pct']}% |",
        f"| Masa en tercio inferior | sin medir | {v3v['masa_tercio_inferior_pct']}% |",
        f"| Triángulos por tarjeta | {v2v['triangulos_por_tarjeta']} | {v3v['triangulos_por_tarjeta']} |",
        f"| SHA256 PNG 2K | `{v2v['sha256_2k']}` | `{v3v['sha256_2k']}` |",
        f"| SHA256 DDS 2K | `{v2v['sha256_dds_2k']}` | `{v3v['sha256_dds_2k']}` |",
        "",
        "### Hashes de albedo 2K",
        "",
        "| Material | v2 | v3 |",
        "|---|---|---|",
    ]
    for a, b in zip(v2["materiales"], v3["materiales"]):
        s.append(f"| {b['id']} | `{a['archivos']['albedo']['2k']['sha256']}` | "
                 f"`{b['archivos']['albedo']['2k']['sha256']}` |")
    s += [
        "",
        "## 6. Descartados y trazabilidad",
        "",
        "Todos los intentos intermedios (incluido el coirón con costura DP rota, que tenía "
        "costura 3,33×) están en "
        "`assets_fuente/texturas_fotos/_descartados/piloto_v3_descartes/`. "
        "El barrido de parámetros del coirón está en "
        "`assets_fuente/texturas_fotos/_descartados/piloto_v3_descartes/barrido_coiron/barrido_coiron_resultados.json` y "
        "`assets_fuente/texturas_fotos/_descartados/piloto_v3_descartes/barrido_coiron_alta/barrido_coiron_alta_resultados.json`.",
        "",
        "## 7. Estado y siguiente paso",
        "",
        "`PENDIENTE_REVISION`. Claude debe revisar visualmente las cinco hojas de contacto, "
        "especialmente el mosaico 3x3 (ausencia de tablero de ajedrez) y el coirón "
        "(densidad, tono pajizo y caída de puntas). No integrar en el generador hasta la aprobación.",
        "",
    ]
    return "\n".join(s)


def main() -> None:
    v2, v3, det = cargar()
    destinos = [
        (DOCS / "CATALOGO_TEXTURAS_PROPIAS_V3.md", catalogo(v2, v3, det)),
        (DOCS / "INFORME_PILOTO_V3.md", informe(v2, v3, det)),
    ]
    for path, texto in destinos:
        if path.exists():
            raise FileExistsError(f"No se sobrescribe: {path}")
        path.write_text(texto, encoding="utf-8")
        print(f"escrito: {path}")


if __name__ == "__main__":
    main()
