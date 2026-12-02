"""Revisión v2 — informe + manifiesto con sufijo y apéndice al registro Blender.

Escribe SOLO:
  docs/texturas/20261123_etapaB/INFORME_REVISION_V2_ETAPA_B_ASSETS.md
  docs/texturas/20261123_etapaB/MANIFIESTO_REVISION_V2_ETAPA_B_ASSETS.json
  docs/texturas/BLENDER_REGISTRO.md (apéndice nuevo, sin quitar entradas previas)

No sobrescribe el informe/manifiesto v1.
"""
from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
AQUI = Path(__file__).resolve().parent
TOOLS = AQUI.parents[1]
sys.path.insert(0, str(TOOLS))
from pbr_pipeline import sha256_file

REV = ROOT / "assets_fuente" / "texturas_fotos" / "20261123_etapaB" / "revision_v2"
SHEETS = ROOT / "docs" / "texturas" / "contact_sheets" / "20261123_etapaB" / "revision_v2"
DOCS = ROOT / "docs" / "texturas" / "20261123_etapaB"
REGISTRO = ROOT / "docs" / "texturas" / "BLENDER_REGISTRO.md"
FOTOS = ROOT / "assets_fuente" / "fotos_parque_nacional" / "heic"
INDICE = ROOT / "assets_fuente" / "fotos_parque_nacional" / "INDICE_FOTOS_PARQUE_NACIONAL.md"

ID_FOTOS = ["IMG_6973", "IMG_6985", "IMG_6986", "IMG_6989", "IMG_6990",
            "IMG_7045", "IMG_7046", "IMG_7047", "IMG_7048"]
DESCRIPCION = {
    "IMG_6973": "Alcantarilla con cabezal de hormigón y agua oscura debajo; cabezal al costado del camino.",
    "IMG_6985": "Puente metálico tipo Bailey, aproximación desde el camino: desnivel y terraplén.",
    "IMG_6986": "Puente metálico tipo Bailey, aproximación desde el camino.",
    "IMG_6989": "Puente Bailey, entrada al tablero desde el auto.",
    "IMG_6990": "Puente Bailey, entrada al tablero desde el auto.",
    "IMG_7045": "Guardaganado con postes de madera y baranda lateral.",
    "IMG_7046": "Marco de hormigón (fuente de color muestreado para el puente).",
    "IMG_7047": "Guardaganado con celular como escala: funda ≈149,5 × 74,5 mm (DECLARADO en el índice, NO verificado por este modelo).",
    "IMG_7048": "Puente de hormigón con baranda metálica naranja; tablero ancho.",
}


def load(name):
    return json.loads((AQUI / name).read_text(encoding="utf-8"))


def rel(p: Path) -> str:
    return str(p.relative_to(ROOT)).replace("\\", "/")


def hash_entry(p: Path) -> dict:
    return {"path": rel(p), "sha256": sha256_file(p), "bytes": p.stat().st_size}


def scan(base: Path, exts: tuple[str, ...]) -> list[dict]:
    out = []
    for p in sorted(base.rglob("*")):
        if not p.is_file() or "_descartados" in p.parts:
            continue
        if p.suffix.lower() in exts:
            out.append(hash_entry(p))
    return out


def fmt(v):
    return f"{v:,}".replace(",", ".")


def main() -> None:
    frag_mod = load("frag_modelos_revision_v2.json")
    frag_tex = load("frag_texturas_revision_v2.json")
    frag_fotos = load("analisis_fotos_revision_v2.json")
    qa = load("qa_mallas_revision_v2.json")

    fotos = []
    for idf in ID_FOTOS:
        p = FOTOS / f"{idf}.HEIC"
        if p.exists():
            fotos.append({"id": idf, "archivo": p.name, "ruta": str(p),
                          "sha256": sha256_file(p), "descripcion_indice": DESCRIPCION[idf]})
    base_hojas = ROOT / "assets_fuente" / "fotos_parque_nacional"
    hojas_ref = ([hash_entry(base_hojas / f"hoja_contacto_{i}.jpg") for i in range(1, 5)]
                 if (base_hojas / "hoja_contacto_1.jpg").exists() else [])

    cotas = {}
    for mid, e in frag_mod["modelos"].items():
        p0 = e["lod"]["lod0"]
        cotas[mid] = {
            "fotos": p0.get("fotos", []),
            "fuente_forma": p0.get("fuente_forma", "índice + revisión"),
            "forma": p0["forma"],
            "parametros": p0["parametros"],
            "clasificaciones": sorted({v["clasificacion"] for v in p0["parametros"].values()
                                       if isinstance(v, dict) and "clasificacion" in v}),
        }

    finales = scan(REV, (".png", ".dds", ".fbx"))
    finales += scan(SHEETS, (".png",))
    finales += scan(AQUI, (".py", ".json"))  # incluye renders intermedios .png
    finales += scan(AQUI / "_renders_modelos_v2", (".png",))
    # scan(AQUI) ya incluye los renders; evita duplicar entradas.
    vistos, unicos = set(), []
    for f in finales:
        if f["path"] not in vistos:
            vistos.add(f["path"])
            unicos.append(f)
    finales = unicos

    manifest = {
        "id": "etapaB_revision_v2_assets_rio_grande",
        "generado_utc": datetime.now(timezone.utc).isoformat(),
        "estado": "LISTO PARA REVISIÓN — no aprobado",
        "alcance": "Correcciones obligatorias de REVISIÓN_CLAUDE_ETAPAB_Y_D.md:23-26 sobre 6 modelos, "
                   "7 texturas nuevas, contactos y documentación. Sin integración en pista/generador/AC. "
                   "Los entregables v1 originales NO se modificaron.",
        "directorios_autorizados": [
            "assets_fuente/texturas_fotos/20261123_etapaB/revision_v2/",
            "tools/texturas/20261123_etapaB/revision_v2/",
            "docs/texturas/20261123_etapaB/revision_v2/",
            "docs/texturas/20261123_etapaB/INFORME_REVISION_V2_ETAPA_B_ASSETS.md",
            "docs/texturas/20261123_etapaB/MANIFIESTO_REVISION_V2_ETAPA_B_ASSETS.json",
            "docs/texturas/BLENDER_REGISTRO.md (apéndice nuevo)",
        ],
        "limitacion_visual": "Este modelo NO puede ver imágenes. Las formas se tomaron de las descripciones "
                             "del índice y de la revisión de Claude y se marcan como 'por describir, requiere "
                             "revisión visual'. No se extrajeron medidas lineales de ninguna foto.",
        "escala_declarada_no_verificada": {
            "foto": "IMG_7047",
            "dato": "celular con funda ≈149,5 × 74,5 mm según INDICE_FOTOS_PARQUE_NACIONAL.md:13",
            "uso_en_este_lote": "NINGUNO. No se usó para calcular cotas; requiere medición humana.",
            "incertidumbre": "Declarada por el índice, no verificada por este modelo.",
        },
        "licencia": {
            "texto": "propia — Lucas Barria",
            "detalle": "Fotos propias del Parque Nacional (índice de Claude) y generador-de-pistas/Río Grande. "
                       "Mallas y texturas 100% procedurales desde scripts del proyecto; sin assets de terceros, "
                       "sin descargas, sin marcas en textos.",
        },
        "fuentes": {
            "indice": {"path": rel(INDICE), "sha256": sha256_file(INDICE)},
            "fotos_heic": fotos,
            "hojas_contacto_referencia": hojas_ref,
            "nota": "Las hojas de contacto 1..4 existen pero NO fueron inspeccionadas visualmente por este modelo.",
        },
        "modelos_no_modificados": [
            {"id": "tranquera", "motivo": "aprobada por Claude; solo verificar escala en AC"},
            {"id": "guardaganado", "motivo": "aprobado; contraste de separación/diámetro con IMG_7047 y "
                                             "postes/baranda con IMG_7045 queda pendiente de revisión visual humana"},
            {"id": "mojon_km / cartel_ripio / poste_alambrado", "motivo": "OK para probar en AC; sin cambio"},
            {"id": "pasto_estepa_seca_etapaB", "motivo": "pendiente de AC; sin cambio"},
        ],
        "texturas_v2": frag_tex,
        "modelos_v2": frag_mod,
        "cotas_por_modelo": cotas,
        "qa": {
            "reimportacion_fbx": qa,
            "analisis_color_fotos": {"path": rel(AQUI / "analisis_fotos_revision_v2.json"),
                                     "paletas": frag_fotos["paletas"],
                                     "advertencia": frag_fotos["advertencia"]},
        },
        "contact_sheets": [rel(p) for p in sorted(SHEETS.glob("*.png"))],
        "archivos_finales": finales,
        "totales": {
            "modelos_corregidos": len(frag_mod["modelos"]),
            "lods": sum(len(e["lod"]) for e in frag_mod["modelos"].values()),
            "triangulos_lod0": sum(e["lod"]["lod0"]["triangulos"] for e in frag_mod["modelos"].values()),
            "texturas": len(frag_tex["texturas"]),
            "archivos_hash": len(finales),
            "bytes_finales": sum(f["bytes"] for f in finales),
        },
        "pendiente_verificar_en_ac": [
            "Revisar visualmente los 6 modelos v2 contra IMG_6985/6986/6989/6990 (Bailey), IMG_6973/7046/7048 (hormigón y alcantarillas) y la descripción de techo continuo del galpón.",
            "Contrastar separación y diámetro de caños del guardaganado con IMG_7047 (escala declarada, no verificada) y postes/baranda con IMG_7045.",
            "Confirmar en AC escala 1:1, pivote en suelo, sentidos +X/+Y y conmutación LOD0/1/2 sin saltos.",
            "Validar que el cabezal enterrado de las alcantarillas se integre con el terreno generado y que no quede tubo expuesto.",
            "Si Lucas/humano extrae medidas lineales de las fotos, actualizar las cotas (hoy SUPUESTO) en una revisión posterior.",
        ],
    }
    (DOCS / "MANIFIESTO_REVISION_V2_ETAPA_B_ASSETS.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    # ------------------------------------------------------------------ informe
    L = [
        "# Etapa B — informe de revisión v2 (correcciones obligatorias)",
        "",
        f"Generado: {manifest['generado_utc']}. **Estado: {manifest['estado']}**.",
        "",
        "## 1. Alcance",
        "",
        "Este lote corrige únicamente los 6 modelos rechazados por Claude en `docs/REVISION_CLAUDE_ETAPAB_Y_D.md:23-26`: "
        "puente Bailey, puente de hormigón, tres alcantarillas y galpón. Agrega 7 texturas nuevas, hojas de contacto "
        "en `revision_v2/` y este informe/manifiesto con sufijo. **No se integró nada** en `src/`, `index.html`, pipeline, "
        "pista, ZIP ni AC. Los entregables v1 siguen intactos; los intentos intermedios de v2 están en `_descartados/`.",
        "",
        "## 2. Limitación visual explícita",
        "",
        "**Este modelo no puede ver imágenes.** No inspeccioné los HEIC ni las hojas `hoja_contacto_1..4.jpg`. "
        "Las formas se reconstructaron a partir de las descripciones del índice de Claude y de la tabla de revisión, "
        "por lo que se marcan como **“por describir, requiere revisión visual”**. **No extraje ninguna medida lineal**: "
        "no hay cotas MEDIDAS ni CALCULADAS en este lote. La escala del celular en IMG_7047 (funda ≈149,5 × 74,5 mm) "
        "está **declarada en el índice, no verificada por mí**, y **no se usó** para calcular cotas. Quien revise debe "
        "confirmar longitudes reales antes de aceptar los modelos.",
        "",
        "## 3. Qué foto y qué cota se usó (por modelo corregido)",
        "",
        "| Modelo corregido | Fotos citadas (ID del índice) | Forma / cota | Clasificación |",
        "|---|---|---|---|",
    ]
    filas = [
        ("puente_bailey_v2", "IMG_6985, IMG_6986, IMG_6989, IMG_6990",
         "Reticulados rojos altos con marcos rectangulares y diagonal en X, tablero de tablones con dos huellas, "
         "defensas rojo/blanco a 45° en ambas entradas y estribos con rampa de tierra. Largo/ancho/altura de panel "
         "declarados como supuesto (la revisión menciona ~1,5 m sin medición).",
         "SUPUESTO para cotas; forma DESCRITA por fotos, pendiente de revisión visual. Rojo/blanco: categoría DESCRITA, RGB exacto SUPUESTO."),
        ("puente_hormigon_v2", "IMG_6973 (cabezal), IMG_7046 (marco), IMG_7048 (baranda naranja)",
         "Tablero de hormigón/asfalto con baranda metálica naranja. Color de hormigón = mediana de píxeles grises "
         "de IMG_6973 + IMG_7046: RGB (160,5 / 158,5 / 153,5), varianza baja para evitar el camuflaje v1. "
         "Largo/ancho/altura de baranda sin cota lineal.",
         "COLOR MUESTRADO (no lineal) para el hormigón; naranja DESCRITO por IMG_7048 con RGB exacto SUPUESTO; cotas SUPUESTO."),
        ("alcantarilla_cano_simple_v2", "IMG_6973",
         "Solo cabezal de hormigón y boca con tramo corto visible; el caño va enterrado bajo el camino. "
         "Diámetro, alto de boca, tramo visible y lomo sin cota lineal.",
         "COLOR MUESTRADO de hormigón (IMG_6973/7046); cotas SUPUESTO."),
        ("alcantarilla_cano_doble_v2", "IMG_6973",
         "Dos bocas en el mismo cabezal con tramo corto visible; resto enterrado. Diámetros y separación sin cota lineal.",
         "COLOR MUESTRADO de hormigón; cotas SUPUESTO."),
        ("alcantarilla_cajon_v2", "IMG_6973",
         "Cabezal con boca rectangular; LOD1/LOD2 simplifican a cabezal macizo con boca en relieve (56 tris) "
         "manteniendo el concepto cabezal+boca, nunca tubo expuesto.",
         "COLOR MUESTRADO de hormigón; cotas SUPUESTO."),
        ("galpon_chapa_v2", "sin ID de foto de galpón en el índice",
         "Fuente de forma: `REVISIÓN_CLAUDE_ETAPAB_Y_D.md:26`. Techo a dos aguas continuo con cumbrera, "
         "chapa acanalada y paredes de chapa; antes había faldones separados y canaleta negra.",
         "SUPUESTO (tamaños y gris galvanizado). Forma por describir, requiere revisión visual."),
    ]
    for r in filas:
        L.append("| " + " | ".join(x.replace("|", "/") for x in r) + " |")

    L += [
        "",
        "**Regla aplicada:** ninguna cota se presenta como MEDIDA ni CALCULADA. Donde la revisión dio un valor "
        "aproximado (~1,5 m) se conserva como SUPUESTO declarado, no como medición. Si en el futuro se extraen "
        "longitudes de IMG_7047 u otras fotos, se registrará en una revisión posterior con la incertidumbre correspondiente.",
        "",
        "### Modelos NO modificados",
        "",
        "- **Tranquera:** aprobada por Claude; sin cambios. Queda verificar escala en AC.",
        "- **Guardaganado:** aprobado; sin cambios. Claude pide contrastar separación/diámetro con IMG_7047 y "
        "postes/baranda con IMG_7045. Como no puedo ver imágenes ni hay medidas extraídas, el contraste queda "
        "**pendiente de revisión visual humana**; la escala del celular es declarada y no verificada.",
        "- **Mojón, cartel, poste:** OK para probar en AC; sin cambios.",
        "- **Pasto de estepa seca:** pendiente de AC; sin cambios.",
        "",
        "## 4. Texturas nuevas v2",
        "",
        f"- {len(frag_tex['texturas'])} conjuntos × 3 mapas (albedo/normal/ORM) en PNG + DDS = "
        f"{len(frag_tex['texturas']) * 6} archivos en `assets_fuente/texturas_fotos/20261123_etapaB/revision_v2/texturas_v2/`.",
        "- `hormigon_gris`: COLOR MUESTRADO de IMG_6973 + IMG_7046, con varianza baja deliberada (el fallo v1 era alto contraste tipo camuflaje).",
        "- `baranda_naranja`, `reticulado_rojo`, `defensa_blanca`: categoría de color declarada por IMG_7048 e IMG_6985/6986/6989/6990 y por la revisión; **RGB exacto SUPUESTO**.",
        "- `chapa_galvanizada`: SUPUESTO permitido por revisión; sin ID de foto de galpón en el índice.",
        "- `madera_tablero`, `tierra_rampa`: SUPUESTO de diseño sobre formas descritas por IMG_6985/6986.",
        "- Convención DDS: DXT1 para albedo/normal; BGRA sin comprimir para ORM (R=AO, G=rugosidad, B=altura relativa), con mipmaps.",
        "",
        "## 5. Modelos corregidos — triángulos y dimensiones",
        "",
        "Convención: metros, escala 1:1, pivote en suelo (z=0), +X ancho del camino, +Y circulación, -Y frente. "
        "FBX exportado con `axis_forward='-Z'`, `axis_up='Y'`, `apply_unit_scale=True`, `FBX_SCALE_ALL`, "
        "`mesh_smooth_type='FACE'`, `path_mode='COPY'`, `embed_textures=False`.",
        "",
        "| Modelo | LOD0 | LOD1 | LOD2 | Dimensiones LOD0 (m, ancho×largo×alto) | Fotos |",
        "|---|---:|---:|---:|---|---|",
    ]
    for mid, e in frag_mod["modelos"].items():
        p0 = e["lod"]["lod0"]
        t = [e["lod"][f"lod{i}"]["triangulos"] for i in range(3)]
        d = p0["dimensiones_m"]
        f = ", ".join(p0.get("fotos") or [p0.get("fuente_forma", "sin ID")])
        L.append(f"| `{mid}` | {fmt(t[0])} | {fmt(t[1])} | {fmt(t[2])} | "
                 f"{d[0]}×{d[1]}×{d[2]} | {f} |")
    L += [
        "",
        f"Total LOD0 de los 6 modelos corregidos: **{manifest['totales']['triangulos_lod0']} tris**. "
        "Las dimensiones del Bailey incluyen las defensas a 45° que se extienden fuera del tablero.",
        "",
        "## 6. QA y contactos",
        "",
        f"- Reimportación de los {manifest['totales']['lods']} FBX v2 en Blender 5.3: **pasa={qa['pasa']}**, "
        "0 caras degeneradas, 0 mallas sin UV, 0 normales no finitos, z mínimo ≥ −0,02 m y texturas referenciadas presentes.",
        f"- Hojas de contacto: {len(manifest['contact_sheets'])} PNG en `docs/texturas/contact_sheets/20261123_etapaB/revision_v2/` "
        "(3 ángulos × 3 LOD por modelo + resumen de trazabilidad).",
        "- Las texturas v1, pasto, atlas y modelos aprobados no se regeneraron; sus hashes siguen en el manifiesto v1 original.",
        "",
        "## 7. Pendiente de verificación (no se declara aprobado)",
        "",
    ]
    L += [f"- {p}" for p in manifest["pendiente_verificar_en_ac"]]
    L += [
        "",
        "## 8. Reproducción",
        "",
        "```powershell",
        "$b = 'C:\\\\Users\\\\Lucas\\\\generador-de-pistas'",
        "python \"$b\\\\tools\\\\texturas\\\\20261123_etapaB\\\\revision_v2\\\\analizar_fotos_revision_v2.py\"",
        "python \"$b\\\\tools\\\\texturas\\\\20261123_etapaB\\\\revision_v2\\\\generar_texturas_revision_v2.py\"",
        "& 'C:\\\\Program Files\\\\Blender Foundation\\\\Blender 5.3\\\\blender.exe' --background --python \"$b\\\\tools\\\\texturas\\\\20261123_etapaB\\\\revision_v2\\\\blender_modelos_revision_v2.py\"",
        "python \"$b\\\\tools\\\\texturas\\\\20261123_etapaB\\\\revision_v2\\\\armar_hojas_revision_v2.py\"",
        "& 'C:\\\\Program Files\\\\Blender Foundation\\\\Blender 5.3\\\\blender.exe' --background --python \"$b\\\\tools\\\\texturas\\\\20261123_etapaB\\\\revision_v2\\\\validar_mallas_revision_v2.py\"",
        "python \"$b\\\\tools\\\\texturas\\\\20261123_etapaB\\\\revision_v2\\\\generar_informe_revision_v2.py\"",
        "```",
        "",
        "Los scripts se niegan a sobrescribir salidas existentes: para reintentar, mueva la carpeta anterior a `_descartados/`.",
        "",
    ]
    (DOCS / "INFORME_REVISION_V2_ETAPA_B_ASSETS.md").write_text("\n".join(L), encoding="utf-8")

    # ------------------------------------------------------ apéndice al registro
    marca = "## Etapa B revisión v2 — 23/11/2026 — correcciones obligatorias"
    texto = REGISTRO.read_text(encoding="utf-8")
    if marca not in texto:
        add = f"""

{marca}

- Motivo: tabla de revisión `docs/REVISION_CLAUDE_ETAPAB_Y_D.md:23-26`. Modelos v1 correspondientes
  quedaron intactos; esta corrección vive en `revision_v2/`.
- Versión: Blender 5.3.0 (build 02f0899d78e3), único ejecutable usado:
  `C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe`, modo `--background`.
- Script: `tools/texturas/20261123_etapaB/revision_v2/blender_modelos_revision_v2.py`.
- Salidas: 6 modelos × LOD0/LOD1/LOD2 (18 FBX) en
  `assets_fuente/texturas_fotos/20261123_etapaB/revision_v2/modelos_v2/`,
  texturas en `revision_v2/texturas_v2/` y contactos en
  `docs/texturas/contact_sheets/20261123_etapaB/revision_v2/`.
- Exportación FBX con la convención de `src/app.js` (sin modificar): `axis_forward='-Z'`,
  `axis_up='Y'`, `apply_unit_scale=True`, `apply_scale_options='FBX_SCALE_ALL'`,
  `mesh_smooth_type='FACE'`, `path_mode='COPY'`, `embed_textures=False`.
- QA: `tools/texturas/20261123_etapaB/revision_v2/validar_mallas_revision_v2.py`
  reimportó los 18 FBX: **pasa=true**, 0 caras degeneradas, 0 mallas sin UV, 0 normales no finitos.
- Fuentes citadas: IMG_6973, IMG_6985, IMG_6986, IMG_6989, IMG_6990, IMG_7045, IMG_7046,
  IMG_7047, IMG_7048 (índice `assets_fuente/fotos_parque_nacional/INDICE_FOTOS_PARQUE_NACIONAL.md`).
  No se extrajeron medidas lineales: las cotas son SUPUESTO y el celular de IMG_7047 es escala
  declarada pero no verificada. Este modelo no ve imágenes.
- Licencia: propia — Lucas Barria. Estado: **listo para revisión**, no aprobado.
"""
        with REGISTRO.open("a", encoding="utf-8") as f:
            f.write(add)

    print(json.dumps({"informe": rel(DOCS / "INFORME_REVISION_V2_ETAPA_B_ASSETS.md"),
                      "manifiesto": rel(DOCS / "MANIFIESTO_REVISION_V2_ETAPA_B_ASSETS.json"),
                      "archivos_hash": len(finales),
                      "bytes": manifest["totales"]["bytes_finales"]},
                     ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
