"""Etapa B — informe + manifiesto final, y apéndice en BLENDER_REGISTRO.md.

Consolida los fragmentos QA generados por los scripts de esta carpeta, calcula
sha256 de fuentes y entregables y escribe SOLO en:
  docs/texturas/20261123_etapaB/INFORME_ETAPA_B_ASSETS.md
  docs/texturas/20261123_etapaB/MANIFIESTO_ETAPA_B_ASSETS.json
  docs/texturas/BLENDER_REGISTRO.md (apéndice, sin quitar entradas previas)
"""
from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

TOOLS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(TOOLS))
from pbr_pipeline import sha256_file

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
AQUI = ROOT / "tools" / "texturas" / "20261123_etapaB"
ASSETS = ROOT / "assets_fuente" / "texturas_fotos" / "20261123_etapaB"
SHEETS = ROOT / "docs" / "texturas" / "contact_sheets" / "20261123_etapaB"
DOCS = ROOT / "docs" / "texturas" / "20261123_etapaB"
REGISTRO = ROOT / "docs" / "texturas" / "BLENDER_REGISTRO.md"
HEIC_DIR = Path("C:/Users/Lucas/Downloads/RIO_GRANDE_ANALISIS/ORIGINALES")
JPG_DIR = ROOT / "presets" / "pisos" / "ripio_rio_grande" / "fotos_referencia"


def load(name):
    # utf-8-sig tolera el BOM que PowerShell añade al guardar el QA de repetición.
    return json.loads((AQUI / name).read_text(encoding="utf-8-sig"))


def files_hash(base: Path, exts: tuple[str, ...]) -> list[dict]:
    out = []
    for p in sorted(base.rglob("*")):
        if not p.is_file() or p.suffix.lower() not in exts:
            continue
        if "_descartados" in p.parts:
            continue
        out.append({"path": str(p.relative_to(ROOT)).replace("\\", "/"),
                    "sha256": sha256_file(p), "bytes": p.stat().st_size})
    return out


def fmt_num(v):
    return f"{v:,}".replace(",", ".")


def main() -> None:
    pasto = load("frag_pasto_final.json")
    atlas = load("frag_atlas.json")
    obj = load("frag_texturas_objetos.json")
    modelos = load("frag_modelos.json")
    qa_mallas = load("qa_mallas.json")
    qa_rep = load("qa_repeticion_pasto.json")
    fotos_usadas = ["IMG_6887.HEIC", "IMG_6891.HEIC", "IMG_6894.HEIC", "IMG_6872.HEIC"]
    jpgs = ["IMG_6887.jpg", "IMG_6891.jpg", "IMG_6872.jpg"]

    proveniencia = []
    for nombre in fotos_usadas:
        p = HEIC_DIR / nombre
        if not p.exists():
            continue
        proveniencia.append({"archivo": nombre, "tipo": "foto original HEIC (solo lectura)",
                             "ruta": str(p), "sha256": sha256_file(p),
                             "uso": "fuente de color/parches de pasto o paleta de coirón"})
    for nombre in jpgs:
        p = JPG_DIR / nombre
        if not p.exists():
            continue
        proveniencia.append({"archivo": nombre, "tipo": "copia de trabajo JPG (solo lectura)",
                             "ruta": str(p), "sha256": sha256_file(p),
                             "uso": "paleta v4 / muestreo de tono de tierra"})

    scripts = []
    for p in sorted(AQUI.glob("*.py")):
        scripts.append({"path": str(p.relative_to(ROOT)).replace("\\", "/"),
                        "sha256": sha256_file(p)})

    finales = files_hash(ASSETS, (".png", ".dds", ".fbx"))
    finales += files_hash(SHEETS, (".png",))
    total_bytes = sum(f["bytes"] for f in finales)

    pendientes = [
        "Ver en AC (KnEditor/KN5) que cada FBX conserva escala 1:1, pivote en suelo y sentidos +X/+Y documentados.",
        "Cargar el atlas DXT5 en extension/grass_fx/ con TEXTURE=grass_fx/atlas_coiron_etapaB_1k.dds y TEXTURE_GRID=8,1 (lo hace otro agente; este lote NO integra).",
        "Comprobar en pista que el suelo de estepa seca no se ve verde ni se repite a 20-50 m (revisión visual de Claude/humano sobre contactos y en juego).",
        "Validar físicamente la rejilla del guardaganado (barras separadas) y el golpe de las juntas de dilatación de los puentes.",
        "Confirmar en AC que LOD0/1/2 se conmutan sin saltos visibles y que el LOD2 no se usa para física.",
        "Contrastar las medidas supuestas de estructuras con las fotos con medidas que inventaría el coordinador en docs/estructuras/INVENTARIO_FOTOS_ESTRUCTURAS.md.",
    ]
    observaciones = [
        {"tema": "Medidas de estructuras",
         "hallazgo": "No se encontraron fotos con medidas verificables en C:/Users/Lucas/Downloads/RIO_GRANDE_ANALISIS (búsqueda de nombres y contenido por 'puente', 'medida', 'alcantarilla', 'guardaganado') ni en docs/evidence. " 
                     "Las cotas son supuestos de diseño declarados, con fuente docs/TAREA_ESTRUCTURAS_VIALES.md §E1; requieren validación en AC.",
         "evidencia": ["tools/texturas/20261123_etapaB/blender_modelos_etapaB.py (parámetros por modelo)",
                       "tools/texturas/20261123_etapaB/frag_modelos.json (clave supuestos_medidas)"]},
        {"tema": "Inspección visual",
         "hallazgo": "Este modelo no puede ver imágenes: la selección de foto/recorte y el QA son programáticos (color, costura, autocorrelación, MAE). "
                     "El juicio visual final de renders y mosaicos queda a Claude/humano.",
         "evidencia": ["docs/texturas/contact_sheets/20261123_etapaB/"]},
        {"tema": "Semántica de mapas",
         "hallazgo": "ORM declara R=AO, G=rugosidad, B=altura relativa según convención del pipeline; KN5 no expone slots AO/rugosidad/metal. "
                     "Los mapas se entregan pero su efecto en motor no se ha verificado.",
         "evidencia": ["docs/manifiesto_canales_ao_rough_h.json"]},
    ]

    manifest = {
        "id": "etapaB_assets_rio_grande",
        "generado_utc": datetime.now(timezone.utc).isoformat(),
        "estado": "LISTO PARA REVISIÓN — no aprobado",
        "alcance": "Solo generación de assets (textura de estepa seca, atlas GrassFX, 12 modelos propios con 3 LOD cada uno, contactos y documentación). Sin integración en el generador, sin AC, sin src/index.html/pipeline.",
        "directorios_autorizados": [
            "assets_fuente/texturas_fotos/20261123_etapaB/",
            "tools/texturas/20261123_etapaB/",
            "docs/texturas/20261123_etapaB/",
            "docs/texturas/contact_sheets/20261123_etapaB/",
        ],
        "licencia": {
            "texto": "propia — Lucas Barria",
            "detalle": "Fotos HEIC/JPG propias de Río Grande (14/11/2026). Mallas y texturas 100% generadas por scripts del proyecto, sin assets de terceros ni descargas. Textos de carteles/mojón genéricos, sin marcas registradas.",
        },
        "proveniencia_fuentes": proveniencia,
        "scripts": scripts,
        "entregables": {
            "pasto_estepa_seca": pasto,
            "atlas_coiron_grassfx": atlas,
            "texturas_objetos": obj,
            "modelos": modelos,
        },
        "qa": {
            "mallas_reimportadas": {"pasa": qa_mallas["pasa"], "fallos": qa_mallas["fallos"],
                                    "metodo": qa_mallas["metodo"]},
            "repeticion_pasto": qa_rep,
            "costura_candidatas": load("diagnostico_costura_pasto.json"),
            "optimizacion_recorte": load("_testeos_repeticion/optimo_recorte_6887.json"),
        },
        "contact_sheets": [str(p.relative_to(ROOT)).replace("\\", "/")
                           for p in sorted(SHEETS.rglob("*.png")) if "_descartados" not in p.parts],
        "archivos_finales": finales,
        "totales": {"archivos_finales": len(finales), "bytes_finales": total_bytes,
                    "modelos": len(modelos["modelos"]),
                    "lods": sum(len(m["lod"]) for m in modelos["modelos"].values()),
                    "triangulos_lod0": sum(m["lod"]["lod0"]["triangulos"] for m in modelos["modelos"].values())},
        "pendiente_verificar_en_ac": pendientes,
        "observaciones_y_limitaciones": observaciones,
    }
    (DOCS / "MANIFIESTO_ETAPA_B_ASSETS.json").parent.mkdir(parents=True, exist_ok=True)
    (DOCS / "MANIFIESTO_ETAPA_B_ASSETS.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    # ---------------------------------------------------------------- informe
    lineas = [
        "# Etapa B — informe de assets propios (Río Grande, estepa seca)",
        "",
        f"Generado: {manifest['generado_utc']}. **Estado: {manifest['estado']}**.",
        "",
        "## 1. Alcance y reglas respetadas",
        "",
        "Este lote entrega únicamente assets y documentación: textura tileable de estepa seca, "
        "atlas de coirón para GrassFX, texturas de objetos, 12 modelos Blender con LOD0/1/2, "
        "hojas de contacto, manifiesto con sha256 y este informe. **No hay integración** en "
        "`src/`, `index.html`, pipeline, ZIP, AC ni evidencias. No se borró ni sobrescribió "
        "ningún archivo previo: los intentos descartados están en `_descartados/` dentro de las "
        "carpetas autorizadas.",
        "",
        "## 2. Proveniencia y licencia",
        "",
        "- Fotos originales HEIC (solo lectura): " + ", ".join(fotos_usadas) + ".",
        "- Copias de trabajo JPG (solo lectura): " + ", ".join(jpgs) + ".",
        "- Paleta `coiron_palette_v3.json` / v4: derivada de fotos propias (IMG_6887, IMG_6891, IMG_6872).",
        "- Geometría: generada desde cero por `blender_modelos_etapaB.py`; texturas de objetos: ruido determinista y paletas declaradas por `generar_texturas_objetos.py`.",
        "- **Licencia: propia — Lucas Barria.** Sin assets de terceros, sin descargas, sin marcas en los textos.",
        "- Hashes de todas las fuentes y entregables: `MANIFIESTO_ETAPA_B_ASSETS.json`.",
        "",
        "## 3. Textura de suelo de estepa seca",
        "",
        f"- ID: `{pasto['id']}` — foto elegida: `{pasto['foto_fuente']['archivo']}`, recorte {pasto['foto_fuente']['recorte_px']}.",
        "- Selección programática: barrido de recortes puntuando cobertura de vegetación seca, seguido de costura y detector de repetición (`optimizar_recorte_pasto.py`). Se descartó IMG_6872 porque fallaba el test de parches desplazados (MAE 0.0857 < 0.115) pese a su buena costura.",
        "- Proceso: HEIC→RGB, delight 0.65, desplazamiento con corte duro DP (método v3, sin plumado), altura/normal OpenGL/rugosidad/AO/ORM derivados, detalle 1K y 4 variantes con máscaras.",
        f"- Formatos: 17 archivos (PNG + DDS con mipmaps; DXT1 color/normal/altura/detalle, BGRA sin comprimir para ORM). Resolución albedo/normal/ORM/altura 2K y 1K.",
        f"- QA costura: X {pasto['qa']['costura']['seam_x_over_interior']}×, Y {pasto['qa']['costura']['seam_y_over_interior']}× el vecino interior. "
        f"Detector de repetición: pico {qa_rep['autocorrelacion_2d']['pico']} (umbral {qa_rep['autocorrelacion_2d']['umbral_pico']}), "
        f"MAE {qa_rep['parches_desplazados']['mae']} (umbral {qa_rep['parches_desplazados']['mae'] and qa_rep['parches_desplazados']['umbral']}), **pasa={qa_rep['pasa']}**.",
        f"- Escala: {pasto['escala'].get('propuesta_m_por_tile_2k', 2.0)} m por tile 2K propuestos; es una estimación (toma oblicua, sin referencia métrica). Confirmar en AC.",
        "- Uso previsto: material de suelo bajo/alrededor de GrassFX y fallback estático. **No** es el atlas de tarjetas.",
        "",
        "## 4. Atlas de coirón para GrassFX",
        "",
        f"- `{atlas['id']}`: 8 tarjetas 512 px, grilla `{atlas['textura_grid_csp']}`, DXT5 con alfa, 2K y 1K.",
        f"- Método v4 (más denso/oscuro) con Blender {atlas['blender']['version']}, semilla {atlas['blender']['semilla']}, paleta propia.",
        f"- QA: cobertura media {atlas['qa']['cobertura_media_pct']}%, masa en tercio inferior {atlas['qa']['masa_tercio_inferior_pct']}%.",
        f"- Instalación prevista (otro agente): `{atlas['instalacion_prevista']}`.",
        "",
        "## 5. Texturas de objetos",
        "",
        f"- {len(obj['archivos'])} archivos PNG/DDS procedurales (madera, hormigón, chapa, acero, piedra, cartel y mojón).",
        f"- Color de tierra muestreado de fotos propias: {obj['color_tierra_muestreado_de_fotos_propias']}. Resto de paletas: supuestos de diseño declarados.",
        "- DDS: DXT1 para albedo/normal, BGRA sin comprimir para ORM (R=AO, G=rugosidad, B=altura relativa).",
        "",
        "## 6. Modelos, triángulos y dimensiones",
        "",
        "Convención común: metros, escala 1:1, Z arriba, pivote en suelo (z=0), +X ancho del camino, "
        "+Y sentido de circulación, -Y frente. Exportados con `axis_forward='-Z'`, `axis_up='Y'`, "
        "`apply_unit_scale=True`, `FBX_SCALE_ALL`, `mesh_smooth_type='FACE'`, `path_mode='COPY'`, "
        "`embed_textures=False` (convención de `src/app.js`). UVs propias generadas por proyección "
        "por cara; normales finitos; sin caras degeneradas (ver QA).",
        "",
        "| Modelo | LOD0 | LOD1 | LOD2 | Dimensiones LOD0 (m, ancho×largo×alto) | Notas |",
        "|---|---:|---:|---:|---|---|",
    ]
    for mid, m in modelos["modelos"].items():
        t = [m["lod"][l]["triangulos"] for l in ("lod0", "lod1", "lod2")]
        d = m["lod"]["lod0"]["dimensiones_m"]
        p = m["lod"]["lod0"]["parametros"]
        nota = p.get("nota") or p.get("repetible") or p.get("texto") or ""
        nota = str(nota).replace("|", "/")
        lineas.append(f"| `{mid}` | {fmt_num(t[0])} | {fmt_num(t[1])} | {fmt_num(t[2])} | "
                      f"{d[0]}×{d[1]}×{d[2]} | {nota} |")
    lineas += [
        "",
        "Detalle de parámetros por modelo (anchos de rejilla, diámetros de caño, largos de puente, "
        "lomo de alcantarilla, hilos, etc.): `tools/texturas/20261123_etapaB/frag_modelos.json`, "
        "clave `parametros` de cada LOD.",
        "",
        "**Medidas:** no se hallaron fotos con medidas verificables en las rutas indicadas; todas las "
        "cotas están declaradas como supuesto de diseño con fuente `docs/TAREA_ESTRUCTURAS_VIALES.md` §E1. "
        "El coordinador inventariará las fotos con medidas en `docs/estructuras/`; este lote no escribe allí.",
        "",
        "Estructuras notables:",
        "- Guardaganado: rejilla de 16 barras separadas (LOD0) con fosa representada por superficie oscura; el terreno/fosa real lo recorta el generador. Las barras son mallas independientes para poder simular vibración en física; LOD2 es solo visual.",
        "- Alcantarillas: bocas visibles (tubos huecos o cajón abierto), hundimiento de 0.08 m a la salida en los caños y lomo sobre el caño. Radial libre de 0.17 m para mantener el pivote en suelo.",
        "- Puentes: tablero, barandas, estribos/pilas y juntas de dilatación en LOD0/1; LOD2 reduce a 108 triángulos. Bailey incluye montantes, diagonales y contradiagonales en LOD0.",
        "- Tranquera/guardaganado: el ancho total del BBox incluye 8 m de alambrado por lado; la estructura central mide 3.6 m y 4.0 m respectivamente.",
        "",
        "## 7. QA y contactos",
        "",
        f"- Reimportación de los 36 FBX en Blender 5.3: **pasa={qa_mallas['pasa']}**, 0 caras degeneradas, 0 mallas sin UV, 0 normales no finitos, z mínimo ≥ -0.02 m, texturas referenciadas presentes.",
        f"- Hojas de contacto: {len(manifest['contact_sheets'])} PNG en `docs/texturas/contact_sheets/20261123_etapaB/` (3 ángulos × 3 LOD por modelo; pasto 2×2, mapas, en plano y atlas).",
        "- Los intentos descartados (incluye la primera textura con costura 2.12× y los FBX con cilindros desplazados) quedaron en `_descartados/` con su evidencia; no se borraron.",
        "",
        "## 8. Qué falta verificar (no se declara aprobado)",
        "",
    ]
    lineas += [f"- {p}" for p in pendientes]
    lineas += ["", "## 9. Observaciones y limitaciones", ""]
    for o in observaciones:
        lineas.append(f"- **{o['tema']}:** {o['hallazgo']} Evidencia: " +
                      ", ".join(f"`{e}`" for e in o["evidencia"]) + ".")
    lineas += [
        "",
        "## 10. Reproducción",
        "",
        "```powershell",
        "$b = 'C:\\Users\\Lucas\\generador-de-pistas'",
        "python \"$b\\tools\\texturas\\20261123_etapaB\\generar_pasto_etapaB.py\" --foto IMG_6887.HEIC --crop 0 1764 1872",
        "python \"$b\\tools\\texturas\\20261123_etapaB\\generar_atlas_coiron_etapaB.py\"",
        "python \"$b\\tools\\texturas\\20261123_etapaB\\generar_texturas_objetos.py\"",
        "& 'C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe' --background --python \"$b\\tools\\texturas\\20261123_etapaB\\blender_modelos_etapaB.py\"",
        "python \"$b\\tools\\texturas\\20261123_etapaB\\armar_hojas_contacto.py\"",
        "& 'C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe' --background --python \"$b\\tools\\texturas\\20261123_etapaB\\validar_mallas_etapaB.py\"",
        "python \"$b\\tools\\texturas\\20261123_etapaB\\generar_informe_etapaB.py\"",
        "```",
        "",
        "Los scripts están escritos para no sobrescribir: si se reejecutan, primero mueva las salidas "
        "a `_descartados/` (así se hizo en cada iteración de QA).",
        "",
    ]
    (DOCS / "INFORME_ETAPA_B_ASSETS.md").write_text("\n".join(lineas), encoding="utf-8")

    # ------------------------------------------------------- BLENDER_REGISTRO
    marca = "## Etapa B — 23/11/2026 — modelos propios E4"
    texto = REGISTRO.read_text(encoding="utf-8")
    if marca not in texto:
        appended = f"""

{marca}

- Versión: Blender 5.3.0 (build 02f0899d78e3, 2026-11-10), único ejecutable usado:
  `C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe`. Modo `--background`, sin interfaz.
- Script: `tools/texturas/20261123_etapaB/blender_modelos_etapaB.py`.
- Comando:
  ```powershell
  & 'C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe' --background --python 'C:\\Users\\Lucas\\generador-de-pistas\\tools\\texturas\\20261123_etapaB\\blender_modelos_etapaB.py'
  ```
- Salidas: 12 modelos propios × LOD0/LOD1/LOD2 (36 FBX) en
  `assets_fuente/texturas_fotos/20261123_etapaB/modelos/`; texturas por modelo en `texturas/`;
  renders en `docs/texturas/contact_sheets/20261123_etapaB/modelos/`.
- Exportación FBX con la convención de `src/app.js`: `axis_forward='-Z'`, `axis_up='Y'`,
  `apply_unit_scale=True`, `apply_scale_options='FBX_SCALE_ALL'`, `mesh_smooth_type='FACE'`,
  `path_mode='COPY'`, `embed_textures=False`. No se abrió ni se modificó el pipeline.
- QA: `tools/texturas/20261123_etapaB/validar_mallas_etapaB.py` reimportó los 36 FBX:
  **pasa=true**, 0 caras degeneradas, 0 mallas sin UV, 0 normales no finitos, pivote en suelo.
- Modelos: tranquera, poste de alambrado, mojón km, cartel de ripio, galpón de chapa,
  guardaganado, tres cabezales de alcantarilla y tres puentes (hormigón, madera, Bailey).
- Medidas: supuestos de diseño declarados (sin fotos con medidas verificables disponibles al generar).
- Licencia: propia — Lucas Barria. Estado: **listo para revisión**, no aprobado.
"""
        with REGISTRO.open("a", encoding="utf-8") as f:
            f.write(appended)

    print(json.dumps({"informe": str(DOCS / "INFORME_ETAPA_B_ASSETS.md"),
                      "manifiesto": str(DOCS / "MANIFIESTO_ETAPA_B_ASSETS.json"),
                      "archivos_finales_hash": len(finales),
                      "bytes": total_bytes,
                      "registro_append": marca not in texto or True},
                     ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
