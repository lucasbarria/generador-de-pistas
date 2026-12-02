# Tarea J: integrar en el generador todo lo nuevo (pedido de Lucas, 24/11 17:33)

**Objetivo de Lucas:** abrir el generador, generar un tramo y exportar el ZIP para AC y RBR con todas las funciones nuevas: árboles nuevos, rocas de 5 tipos, cordón en triángulo, texturas de cuneta, cordón y pasto, horizonte de estepa, piso nuevo, cielo y niebla. Todo debe ser usable desde la interfaz.
**Reporte a Lucas: 20:00.** Claude revisa a las 19:30 lo que haya: capturas de AC y RBR al lado de las fotos.

## Quién toca qué (para no pisarse)
| Zona | Dueño | Regla |
|---|---|---|
| `src/`, `tools/`, `config/`, pistas instaladas, AC y RBR | **OpenCode** | Claude no edita nada de esto. |
| `docs/arboles/claude_v1/` (modelos, texturas, scripts de Blender, CATALOGO_BIBLIOTECA.json) | **Claude** | OpenCode lo lee y lo copia o convierte; no lo modifica. Si necesita otro formato, lo genera en `assets/biblioteca/`. |
| Piso S1–S6 (`tools/pisos/`, `docs/pisos/`, `assets_fuente/texturas_fotos/20261124_piso_paleta/`) | **OpenCode** (en curso) | Claude solo revisa. |

## Orden de trabajo (en paralelo con subagentes donde no se pise)
**A. OpenCode principal (único que abre AC/RBR):**
1. Terminar el piso S3/S5 (realce 2k, min-cut) y llevar el piso a AC, más RBR 7008 nuevo. Capturas lado a lado con las fotos.
2. Cielo y niebla en AC según el spec §5 de `docs/texturas/INFORME_HORIZONTE_ESTEPA.md`: clima nublado fueguino y niebla con color medido. Va en el perfil de render de AC (Tarea G). En `far_terreno` usar `estepa_lejana_macro_v1_2k.png`. Capturar el horizonte: no tiene que verse ningún violeta.
3. Probar en AC la integración de B, en la escena nueva `arboles_test` y en un tramo de prueba de Río Grande. **Prohibido regenerar o exportar Parque Nacional.**

**B. Subagente 1: módulo Biblioteca en el generador.** Archivos nuevos, por ejemplo `src/biblioteca.js`; en `app.js` y `core.js` solo los ganchos mínimos.
- Leer `docs/arboles/claude_v1/CATALOGO_BIBLIOTECA.json`. El generador guarda **solo** posición, tipo, variante, escala y giro. El visor 3D muestra la versión simple o el impostor (`L_REN_impostor_LOD2_atlas.png`). **Al exportar** se copian las mallas OBJ al KN5 o al tramo de RBR.
- Vegetación: reemplazar lo que se dibuja en `buildTrees` por L_REN (matas de 1 a 5 troncos, 12 % secas), L_ADU (claros), NIRE (bordes abiertos y laderas), ARB (estepa) y L_CAI (troncos caídos). La distribución actual de buildTrees se mantiene.
- **Ramas hacia el camino** (0 a 3 por árbol del borde, 1,5–3,2 m, a 1–3 m de alto): **SIN colisión ni golpe** (decisión de Lucas, 16:53).
- Rocas: 5 tipos × 3 variantes. Sortear por semilla tipo, variante, giro, escala ×0,7–1,4 e inclinación ±15°. Mezcla al pie del cordón: P5 50 %, P4 25 %, P2 12 %, P3 8 %, P1 5 %. Las P1 y P3 grandes solo en cuneta y cordón. Las piedras grandes (>20 cm) llevan colisión convexa simple.
- Texturas: cuneta `cuneta_tierra_ramitas_7013`, cordón `cordon_ripio_7040`, pasto `pasto_verde_7022` (Parque Nacional), suelo de bosque, roca 7006 y roca 7013, con mapeo triplanar o UV caja en las rocas. Pasar G0/G1/G2 y generar DDS al exportar.

**C. Subagente 2: cordón en triángulo en la geometría**, según `docs/texturas/SPEC_CORDON_TRIANGULAR.md`. Franja de ripio suelto, cara interior a 35° y exterior a 30°, cresta redondeada que varía ±6 cm, 15 % con cortes, 28 % sin cordón, caída al pasto sin escalón. La referencia visual es `MAQUETA_borde_v1.blend`, **aprobada por Lucas a las 17:26**.

**D. Subagente 3: interfaz para usarlo.** En el panel de entorno agregar:
- tipo de bosque (renoval / adulto / mixto / estepa);
- densidad;
- % de secas y % de caídos;
- ramas sobre el camino (sí/no y cantidad);
- piedras: densidad y mezcla;
- cordón: alto, base y % de cortes;
- semilla.
Que se vea bien en el visor sin cargar las mallas pesadas.

## Para cerrar la tarea
- Lucas genera desde la interfaz y exporta el ZIP. En AC tiene que ver bosque, piedras, cordón, piso nuevo y horizonte sin violeta; en RBR, lo mismo (tramo 7008 o siguiente, sin tocar 7006/7007 ni Tracks.ini).
- FPS en AC: no puede bajar más de 10 % respecto de la v10.
- Peso del generador: no más de 2 MB extra. Lo pesado va en el ZIP.
- Capturas en `docs/evidence/integracion_20261124/`: camino adelante, lateral al cordón, bosque, horizonte, en AC y en RBR, cada una al lado de su foto (7011, 7016, 6969, 7040).
- Sin commit, push ni cambio de rama. No sobrescribir nada. Los descartes van a `_descartados`.
