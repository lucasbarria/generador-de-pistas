"""objetos_final — escribe el informe Markdown con trazabilidad y hashes.

Salida: docs/texturas/20261123_objetos_final/INFORME_OBJETOS_FINALES.md
"""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
AQUI = Path(__file__).resolve().parent
DOCS = ROOT / "docs" / "texturas" / "20261123_objetos_final"
MAN = json.loads((DOCS / "manifiesto_objetos_final.json").read_text(encoding="utf-8"))
QA = json.loads((DOCS / "qa_entregables.json").read_text(encoding="utf-8"))
REGM = json.loads((AQUI / "qa_mallas.json").read_text(encoding="utf-8"))
AN = json.loads((AQUI / "analisis_fotos.json").read_text(encoding="utf-8"))


def tabla_objetos() -> list[str]:
    filas = []
    for nombre, o in MAN["objetos"].items():
        fotos = ", ".join(o["fotos"]) or (o["fuente_forma"] or "sin ID")
        cls = sorted({v["clasificacion"] for v in o["parametros"].values()
                      if isinstance(v, dict) and "clasificacion" in v})
        filas.append(f"| `{nombre}` | {fotos} | {', '.join(cls)} | "
                     f"{o['modelos']['lod0']['triangulos']} | "
                     f"`{Path(o['contacto']['archivo']).name}` |")
    return filas


def main() -> None:
    lineas = [
        "# Objetos finales — correcciones, texturas y renders en contexto",
        "",
        "Generado por el lote `20261123_objetos_final`. **Estado: entregable visual listo para revisión humana;",
        "NO aprobado en AC.** No se integró nada en `src/`, `build.py`, `version.json`, ZIP ni juego.",
        "",
        "## 1. Limitación visual explícita (importante)",
        "",
        "**Este modelo NO puede ver imágenes.** Se convirtieron las 11 fotos HEIC a PNG con",
        "`load_heic` (`tools/texturas/pbr_pipeline.py`, sin modificar) en",
        "`assets_fuente/texturas_fotos/20261123_objetos_final/fotos_png/` y se intentó leer el montaje",
        "y IMG_7047 con la herramienta de lectura de imágenes; respondió",
        "`this model does not support image input`. **No se fingió inspección visual.**",
        "Las formas se reconstruyeron de las descripciones del índice y de",
        "`docs/REVISION_CLAUDE_ETAPAB_Y_D.md`, y las correcciones se aplicaron a la geometría.",
        "",
        "### Escala de IMG_7047 (celular)",
        "",
        "- Funda declarada en el índice: ≈149,5 × 74,5 mm (declaración, no verificación propia).",
        "- El EXIF de IMG_7047 no incluye focal (`fotos_convertidas.json`), por lo que no hay base",
        "  angular para una medida; sumado a la falta de visión, **no se midió ningún píxel**.",
        "- Clasificación: **SUPUESTO** para diámetro/separación de caños del guardaganado. No se",
        "  inventaron números ni se declaró ninguna cota CALCULADA.",
        "",
        "## 2. Correcciones aplicadas (cerradas en geometría/textura)",
        "",
        "| Ítem de la revisión | Corrección aplicada | Estado |",
        "|---|---|---|",
        "| Puente Bailey | Reticulados rojos altos (~1,5 m declarado) con marcos rectangulares y diagonal en X; tablero de tablones con dos huellas longitudinales; defensas rojo/blanco a 45° en ambas entradas; estribos con rampa de tierra. Fotos 6985/6986/6989/6990 (+6987/6988 citadas). | Geometría/textura corregidas; **revisión visual humana pendiente** |",
        "| Puente de hormigón | Hormigón gris uniforme derivado de píxeles de IMG_6973 e IMG_7046 (mediana 164,0/162,5/157,0), varianza baja deliberada: **sin camuflaje blanco/negro**. Baranda metálica naranja de IMG_7048. | Corregido; RGB naranja exacto SUPUESTO |",
        "| Alcantarillas caño simple/doble/cajón | Rehechas con eje del caño en X (atraviesa la calzada): **solo cabezal + boca + tramo corto visible (0,45 m declarado)**, sin caño expuesto sobre losa; el resto queda bajo la calzada del contexto. Mismo hormigón gris. IMG_6973. | Corregido; integración con el terreno del generador **pendiente de AC** |",
        "| Galpón de chapa | Techo a dos aguas continuo con cumbrera del mismo material, chapa acanalada (nervaduras) y paredes de chapa gris galvanizado; **sin canaleta negra abierta**. | Corregido; sin ID de foto de galpón en el índice (forma por revisión) |",
        "| Guardaganado | Caños, marco, postes de madera y alambrado lateral texturizados. Contraste con IMG_7047/7045 **no cerrado** por falta de visión/medición. | Texturizado; contraste de separación/diámetro **PENDIENTE** |",
        "| Tranquera | Texturizada; alambrado a ambos lados, girada para quedar paralela al camino. | Texturizada; escala **pendiente de AC** (estaba aprobada en 1ª pasada) |",
        "| Mojón, cartel, postes, puente de madera | Texturizados y exportados en escala 1:1 con pivote en suelo; cámaras cercanas añadidas para los tres objetos pequeños. | Texturizados; escala **pendiente de AC** |",
        "| Las 7 cotas marcadas SUPUESTO en v2 | Sigue sin haber medición lineal verificable: se conserva SUPUESTO y se explicita el motivo. | **No cerradas por medición**; no se inventaron valores |",
        "",
        "## 3. Foto y clasificación de cota por objeto",
        "",
        "| Objeto | Foto(s) / fuente | Clasificación | Tris LOD0 | Hoja |",
        "|---|---|---|---:|---|",
        *tabla_objetos(),
        "",
        "**Resumen de clasificación:**",
        "",
        "- **MEDIDAS: 0.** No se extrajo ninguna longitud de una foto.",
        "- **CALCULADAS: 0.** IMG_7047 no se midió (sin visión, sin focal en EXIF).",
        "- **SUPUESTO:** todas las cotas lineales de los 12 objetos (declaradas en `manifiesto_objetos_final.json`).",
        "- **COLOR MUESTRADO (no lineal):** hormigón (IMG_6973+7046), rojo y madera (fotos Bailey).",
        "- **SUPUESTO de color:** naranja exacto (categoría de IMG_7048), blanco de defensas, chapa,",
        "  acero, alambre, cartel y placa de mojón. La mediana programática del naranja salió sesgada",
        "  por tierra ([133,100,81]), por eso se usa el valor de categoría declarado y se documenta.",
        "",
        "## 4. Texturas, mallas y renders",
        "",
        f"- 11 conjuntos nuevos × 3 mapas (albedo/normal/ORM) en PNG + DDS = 66 archivos en",
        "  `assets_fuente/texturas_fotos/20261123_objetos_final/texturas/` (prefijo `of_`).",
        "- 12 objetos × 3 LOD = 36 FBX en `assets_fuente/texturas_fotos/20261123_objetos_final/modelos/`.",
        "- Exportación: `axis_forward='-Z'`, `axis_up='Y'`, `apply_unit_scale=True`, `FBX_SCALE_ALL`,",
        "  `mesh_smooth_type='FACE'`, `path_mode='COPY'`, `embed_textures=False`.",
        f"- QA reimportación Blender 5.3: **pasa={REGM['pasa']}**, 0 caras degeneradas, 0 mallas sin UV,",
        "  0 normales no finitos, z mínimo ≥ −0,02 m, sin texturas faltantes.",
        f"- QA entregables: **pasa={QA['pasa']}**; 12 hojas y 24 renders con dimensiones >0 y no vacíos.",
        "- Cada hoja: vista (a) altura de auto ~1,2 m + vista (b) 3/4 cercana, etiquetas, trazabilidad,",
        "  aviso de limitación visual. Índice: `docs/texturas/contact_sheets/objetos_final/_INDICE.md`.",
        "- Contexto: ripio real (`piso_ripio_pedregoso_este_v3`) y pasto real (`pasto_estepa_seca_etapaB`),",
        "  sol + cielo, exposición 0. No se agregaron tarjetas de coirón al contexto (limitación declarada).",
        "",
        "## 5. Hashes SHA256 (salidas principales)",
        "",
        "| Salida | SHA256 |",
        "|---|---|",
    ]
    for nombre, o in MAN["objetos"].items():
        lineas.append(f"| contacto `{nombre}.png` | `{o['contacto']['sha256']}` |")
        for vista, r in o["renders"].items():
            lineas.append(f"| render `{Path(r['archivo']).name}` | `{r['sha256']}` |")
    lineas += [
        "",
        "Los hashes de los 36 FBX, 11×6 texturas, 11 HEIC originales y sus copias PNG están en",
        "`docs/texturas/20261123_objetos_final/manifiesto_objetos_final.json` (trazabilidad",
        "foto → modelo → textura → render → contacto).",
        "",
        "## 6. Queda pendiente de AC (NO ejecutado; sin aviso de Lucas no se hace)",
        "",
        "1. Escena de prueba en AC con un ejemplo de cada objeto al costado del camino + capturas.",
        "2. Confirmar escala 1:1, pivote en suelo y sentidos +X/+Y de los 12 objetos.",
        "3. Verificar conmutación LOD0/1/2 sin saltos.",
        "4. Verificar que el cabezal de las alcantarillas se integre con el terreno generado y que no",
        "   quede tubo expuesto sobre la calzada.",
        "5. Revisión visual humana de las 12 hojas contra las fotos (especialmente Bailey, galpón,",
        "   guardaganado/IMG_7047 y baranda naranja).",
        "",
        "## 7. Reproducción",
        "",
        "```powershell",
        "$b = 'C:\\Users\\Lucas\\generador-de-pistas'",
        "python \"$b\\tools\\texturas\\20261123_objetos_final\\convertir_fotos_objetos_final.py\"",
        "python \"$b\\tools\\texturas\\20261123_objetos_final\\analizar_fotos_objetos_final.py\"",
        "python \"$b\\tools\\texturas\\20261123_objetos_final\\generar_texturas_objetos_final.py\"",
        "& 'C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe' --background --python \"$b\\tools\\texturas\\20261123_objetos_final\\blender_contextos_objetos_final.py\"",
        "& 'C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe' --background --python \"$b\\tools\\texturas\\20261123_objetos_final\\rerender_cercano_objetos_final.py\"",
        "python \"$b\\tools\\texturas\\20261123_objetos_final\\armar_hojas_objetos_final.py\"",
        "& 'C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe' --background --python \"$b\\tools\\texturas\\20261123_objetos_final\\validar_mallas_objetos_final.py\"",
        "python \"$b\\tools\\texturas\\20261123_objetos_final\\validar_y_manifiesto_objetos_final.py\"",
        "python \"$b\\tools\\texturas\\20261123_objetos_final\\generar_informe_objetos_final.py\"",
        "```",
        "",
        "Los scripts se niegan a sobrescribir salidas; para reintentar, mover la carpeta anterior a",
        "`_descartados/` (los descartes de este lote ya están en",
        "`tools/texturas/20261123_objetos_final/_descartados/`).",
        "",
    ]
    (DOCS / "INFORME_OBJETOS_FINALES.md").write_text("\n".join(lineas), encoding="utf-8")
    print(f"Informe: {DOCS / 'INFORME_OBJETOS_FINALES.md'}")


if __name__ == "__main__":
    main()
