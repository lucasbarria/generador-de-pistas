# UX · Auditoría final de Fase 1 (Etapa A del prompt maestro, 10/12/2026)

Detalle por ítem: `UX_PHASE_1_REPORT.md`. Este documento cierra la fase con la comparación exacta de tests y lo que se re-verificó.

## Comparación exacta de tests (no solo el número)
- Línea base: `git archive 9b03777` (antes de la Fase 1) → `node --test` = 131 bien / 17 fallas.
- Ahora (`HEAD`): 135 bien / 17 fallas. Las 4 aprobadas de más son `tests/ux_fase1.test.js`.
- Las 17 fallas tienen **exactamente los mismos nombres** en los dos commits. `diff` de las líneas `not ok`: solo cambia la numeración de 2 tests (134→138, 140→144) por las 4 pruebas nuevas.
  - OC-V1.2, OC-V2.1+P3, P3 rangos KN5, `p2_palette`, manifiesto `ao_rough_h`, `pbr_materials`, BUILD-1;
  - F1-bombeo, F1-continuidad, F2-cordón, F2-detalle, v10-caras, v10-cuneta B, v10-UV;
  - `tarea_g_render`, CSP GrassFX, V10.5.
- Ninguna falla nueva. **No hay regresiones de tests.**

## Re-verificación por ítem
| Ítem | Implementado | Probado | Evidencia |
|---|---|---|---|
| UX-004 token | Sí | Sí | `ux_tester`: `token_en_projectState_null`, `token_fuera_del_autoguardado`, `token_guardado_aparte`, `recuperar_no_pisa_token`; test de los `.pista.json` versionados |
| UX-002 variantes | Sí | Sí | Parte B: variante 1 = bordes idénticos a la auditoría (`209:417:AAAA…`); variante 2 cambia izq/der. Test unitario: misma semilla = mismo resultado; sin semilla = resultado anterior |
| UX-001 panel Entorno nuevo | Oculto | Sí | Oculto. Sus valores se siguen guardando y restaurando en `projectState().entorno` (no se pierden). La generación no los lee (no duplica ni altera) |
| UX-005 dependencias | Sí | Sí | `alambrados_deshabilitados_sin_autoObj` / `…habilitados_con_autoObj`; los valores se conservan (solo `disabled`). Piedras independientes (decisión de Lucas). **Agregado en Etapa A:** horizonte sin estancias al azar ni alambrados si «Objetos automáticos» está apagado (`entorno.js`); las estancias y postes de luz de OSM se mantienen |
| UX-011/012 | Sí | Sí | `borrar_todo_y_deshacer`, `recover_visible_tras_descartar_false`, `recuperar_restaura_recorrido` |
| UX-010/025 | Sí | Sí | `inicio_botones_sin_resultado_deshabilitados`, `inicio_mensaje_neutro`, `gpx_solo_referencia`, `gpx_zoom_limitado` (≤ 16) |
| UX-014/015 | Sí | Sí | El ícono de capas carga sin 404; `leaflet_oculto_en_3d` y vuelve al cerrar |

## Defaults y precedencia (decisiones de Lucas, 10/12)
- Piedras laterales: siempre, independientes de «Objetos automáticos».
- El preset de Río Grande no pone la densidad en 0: muestra un aviso con «Mantener árboles» / «Usar estepa».
- Densidad manual y cualquier cambio manual prevalecen (`data-manual`).
- Automático por satélite decide la vegetación tramo por tramo.
- Castores: solo Tierra del Fuego. Barba de viejo e inclinación por viento: Patagonia.
- Precedencia: Usuario > Paisaje elegido > Zona/preset > Automático.

## Compatibilidad
- Proyectos viejos: se cargan igual. El token que traigan se ignora. Sin `origenes` = nada se marca manual.
- Variante 1 = mismo resultado que antes en bordes y desgaste (semillas 1).
- Diferencia esperada por decisión de Lucas: en Río Grande ahora hay árboles (antes la zona los apagaba).

## Riesgos residuales
- Validación visual y de conducción en Assetto Corsa: PENDIENTE (Lucas).
- `docs/arboles/claude_v1/*` no está versionado: en la web publicada daría 404 (se analiza en la Etapa C).

**Estado: Fase 1 CERRADA (APROBADO por pruebas automáticas; validación en AC pendiente).**
