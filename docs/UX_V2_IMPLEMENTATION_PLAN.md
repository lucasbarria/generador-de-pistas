# UX V2 — Plan de implementación (Etapa D)

1. `src/ui_v2.js` (build.py lo incluye después de `app.js`). Sale de inmediato si no hay `?ui=v2`.
2. Crea dentro de `<aside>`:
   - `#v2rail` (`nav role=tablist`, 6 `button role=tab`, ←/→/Home/End);
   - `#v2modos` (Simple / Avanzado / Diagnóstico);
   - `#v2resumen` (`aria-live=polite`, 3–5 líneas);
   - 6 `section.v2step[role=tabpanel]`.
3. Mueve los nodos según `UX_V2_DOM_RELOCATION_MATRIX.md`: tabla `MAPA = [[selector, paso, modo]]`. Cada nodo movido recibe `data-modo`. Lo que la tabla no nombra queda en un panel «Otros» del paso 3 (Avanzado), así nada se pierde.
4. CSS `body.ui-v2` con:
   - ocultar `[data-modo=avanzado]` en Simple y `[data-modo=diag]` fuera de Diag;
   - `#helpbar` oculto;
   - objetivos táctiles de 44 px a ≤ 800 px;
   - riel horizontal con scroll;
   - pestañas Mapa / Pasos a ≤ 800 px;
   - botón principal fijo abajo.
5. Compuestos del paso 3: «Estado del camino» y «Condición del día». Escriben los originales en una sola operación y después disparan `change`.
6. Estados (`UX_V2_STATE_MODEL.md`): sondeo de 1 s barato (huellas) que actualiza `data-estado` del riel y del resumen.
7. Ayuda: un botón `?` por grupo (`aria-expanded`, popover `role=dialog`, se cierra con Esc). Texto de `HELP`; si falta, «Función pendiente de investigación».
8. Guardado en el encabezado: `#v2guardado`.
   - Hooks no invasivos: `saveAutoNow` registra la hora en `S.lastAutoAt`; `saveProj`/`openProj` registran `S.lastFile`.
   - Son 2–3 líneas en `app.js`, inocuas para la clásica.
9. Origen de valores en Avanzado: insignia `Auto/Paisaje/Zona/Usuario` desde `data-origen` y botón «↺» por control que llama a `volverAlAutomatico(id)`.
10. Tests:
    - `tools/pipeline/ux_v2_tester.py`: modos, riel con teclado, ≤ 12 controles visibles en Simple, `projectState` igual a la clásica, handlers vivos, `opt()` igual a la clásica, móvil 390 px, axe;
    - el tester clásico 30/30 sigue verde sin `?ui=v2`.

Criterio de corte: si un nodo movido rompe algo en las pruebas, ese nodo se deja en un panel «Clásico» del paso y se documenta. No se clona.
