# UX V2 — Informe de validación (Etapa E, 10/12/2026)

Separamos los niveles de evidencia:
- **código:** tests unitarios;
- **funcional:** navegador automatizado sobre el producto real;
- **visual:** capturas revisadas;
- **física / AC:** manejo en Assetto Corsa.

## Pruebas ejecutadas
| Prueba | Resultado | Nivel | Evidencia |
|---|---|---|---|
| `node --test tests/*.test.js` | 135 bien / 17 fallas | código | Mismos 17 nombres que la línea base `9b03777`. Ninguna falla nueva |
| `tools/pipeline/ux_tester.py` (clásica, fases 1–2) | **30/30** | funcional | `docs/evidence/ux_v2/ux_tester_clasica_final.json` |
| `tools/pipeline/ux_v2_tester.py` (V2) | **39/39** | funcional | `docs/evidence/ux_v2/ux_v2_tester.json`, capturas en `capturas_v2/` |
| V2 con generación real (`--generar`) | 3/3 extra: editar listo tras generar; semáforo tras revisar; un cambio invalida el resultado (rojo) | funcional | corrida previa, captura `v2_tras_generar.png` |
| V2: generar + exportar ZIP real + invalidación | ZIP 249,2 MB; Exportación pasa de pendiente → **listo** → **aviso** al cambiar «Estado del camino» | funcional | `docs/evidence/ux_v2/export_v2_log.txt` |
| Partes A/B/C de la auditoría (re-ejecutadas) | ver `UX_PHASE1_FINAL_AUDIT.md` | funcional | `docs/evidence/ux_fase1/` |
| axe-core 4.10 (WCAG 2 A + AA) sobre el panel V2 | **0 violaciones** | funcional (automático) | `ux_v2_tester.json` → `axe_v2` |

## Lo que cubre el tester V2
- **Arquitectura:** V2 activa solo con `?ui=v2`. La clásica no se toca (`#gen` sigue en su `section`). Sin ids duplicados (una instancia). Todos los controles quedan dentro de `aside`. `?diag=1` sin V2 no cambia la clásica.
- **Equivalencia:** con el mismo recorrido, V2 da el **mismo `projectState()` y el mismo `opt()`** que la clásica. Solo cambian el id y las fechas de la sesión de reconstrucción, y los puntos difieren en menos de 1e-5°.
- **Modos:** Simple por defecto; cambiar de modo no cambia ningún valor. Diagnóstico por URL y por botón. `geo_*` sigue gobernando `PHYSG` en Diagnóstico.
- **Simple:** controles de configuración visibles por paso: Proyecto 1, Recorrido 0, Entorno 6, Edición 0, Revisión 0, Exportación 0 (máximo 12). Ninguna semilla visible.
- **Riel:** ←/→/Home/End mueven el foco y la pestaña.
- **Compuestos:**
  - «Estado del camino» escribe `relief`, `wear` y `traffic` juntos;
  - «Condición del día» maneja nieve y lluvia;
  - el resumen del Entorno sale de `opt()` (refleja «castigado»);
  - el origen queda en «usuario».
- **Precedencia:** insignia de origen en Avanzado. «↺» libera **un solo** control y no los demás manuales.
- **Handlers vivos** en nodos movidos (borrar/deshacer con clic real). `[data-only]` (zona/ruta) sigue funcionando.
- **Ayuda:** popover con `role=dialog` y `aria-expanded`; Esc lo cierra.
- **Proyecto:** «Nuevo proyecto» con deshacer de 10 s. Indicador de guardado con datos reales. Token fuera del proyecto.
- **Móvil 390 px:** pestañas Mapa/Pasos, objetivos táctiles ≥ 44 px, botón principal fijo, sin errores.
- **Tablet 820 px:** carga.

## Rendimiento (medido)
- Carga hasta `loadProject` disponible: clásica 6,8 s, V2 7,3 s (servidor local, Chrome sin GPU).
- Cambio de modo: 3–5 ms. Cambio de paso: 2–9 ms.
- Generación de 0,41 km: 260–265 s (sin GPU, swiftshader; en una PC con GPU es mucho menos). Export: 18 s.
- El sondeo de estados es cada 1 s y calcula solo huellas (`opt()` + hash); **nunca regenera**.

## Tamaño del ZIP (UX-026/027): análisis
- **Medición:** KN5 de 235 MB para 0,41 km. **Texturas = 208,6 MB (89 %)**, mallas y resto = 26,4 MB. 70 texturas:
  - 9 × 11,2 MB (4096², DXT1 con mipmaps): `loose`, `ditchbot`, `verge` y la textura continua del camino `rs_0…rs_5`;
  - 8 × 5,6 MB: `fade_road`, `tuft`, `tree`, `bank`, `leaves`, `leavesb`, `leavesc`, `banner`;
  - 12 × 2,8 MB; el resto más chicas.
- **Por qué crece con el largo:** `rs_*` es una textura por cada 80 m de camino (11,2 MB cada una). Un tramo de 5 km serían ~62 texturas, unos 700 MB solo de camino.
- **Optimizaciones posibles, ordenadas por impacto/riesgo (NO aplicadas):**
  1. `rs_*` a 4096×2048 en DXT1: el camino es más largo que ancho; −50 % en el término que crece.
  2. `banner` (pancarta) a 2048 o 1024.
  3. `leavesb`/`leavesc` como tinte en el shader en lugar de 2 texturas más.
  4. `loose`/`ditchbot`/`verge` a 2048 con detalle `ksMultilayer`.
- **No se aplicaron** porque cambian la imagen de exportaciones ya aprobadas visualmente por Lucas y no hay validación en AC para comparar. La regla es no degradar la calidad sin evidencia. **PENDIENTE** de una prueba A/B en AC con Lucas.
- La V2 muestra el tamaño **real** del último ZIP. Antes de exportar indica el dato medido de referencia, identificado como «en una prueba de 0,4 km: 253 MB».

## Regresiones
Ninguna detectada en tests ni en los testers. La clásica pasa 30/30 con V2 ya integrada en el bundle.

## Limitaciones de esta validación
- Sin prueba con personas nuevas: **PENDIENTE** (no se inventa resultado).
- Lector de pantalla real (NVDA/VoiceOver) y contraste en todos los estados: no probados. Solo axe automático.
- iPhone/Android reales: no probados. Solo emulación de viewport y táctil en Chromium.
- Visual en Assetto Corsa de la V2: no corresponde, porque la V2 no cambia el motor (mismo `opt()`). Las pistas de prueba ux254/255/256 sí están pendientes de manejo por Lucas.
