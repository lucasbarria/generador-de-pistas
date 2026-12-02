# Tarea D — Generador liviano: auditoría de UI y optimización

Pedido de Lucas (23/11/2026 10:02–10:04):
- "No me interesa cómo se ve en el generador 3D, sino en AC. En el generador tiene que verse bien pero no ideal, para no gastar recursos."
- "Revisar todos los puntos de la UI: para qué sirven, si los usamos o no. Optimizar lo más posible la UI y todo el generador para que sea lo más liviano posible, y lo fuerte venga en el ZIP."

Coordinador: OpenCode. Auditor: Claude. Restricciones de siempre (solo `C:\Users\Lucas\generador-de-pistas`, rama `integration/phase-2-final`, sin commit/push/merge/rebase/cambio de rama, sin tocar `-pbr`, sin sobrescribir evidencias/circuitos/instalaciones AC, sin regenerar Parque Nacional, race.ini personal intacto). Prioridad: **después** de corregir v4a (pendiente 1 de `ESTADO_RETOMAR.md`); D1 (inventario) puede correr en paralelo porque es solo lectura.

## Principio rector (agregar a DIRECTIVA_REALISMO_VISUAL.md)
1. La calidad se juzga **solo en AC** (capturas del pipeline). El visor 3D del generador es una vista previa de trabajo: correcta y legible, no realista.
2. Nada que solo mejore el visor (shaders, pasto, sombras, texturas 2K/4K, post-proceso) se hace si cuesta rendimiento. Lo pesado se genera **al exportar** y va dentro del ZIP.
3. El visor usa proxies: texturas ≤512 px o colores planos por material, sin GrassFX/coirón real (a lo sumo puntos/billboards simples), LOD agresivo.

## D1 — Inventario de la UI (solo lectura)
Generar `docs/ui/INVENTARIO_UI.md` + `docs/ui/inventario_ui.csv` con **cada** control (botón, panel, pestaña, slider, checkbox, menú, atajo) de `index.html`/`src/template.html`/`src/app.js`/`editor3d.js`/`entorno.js`/`objetos.js`:
- id/selector, ubicación en pantalla, texto visible
- qué hace (función que llama) y qué afecta: solo visor / export AC / export RBR / ambos
- si se usa en el flujo real Río Grande (mapa → traza → export AC ZIP → pipeline) — verificar por código y por el pipeline headless (`chrome_export.js`), no por suposición
- dependencias (qué rompe si se quita)
- costo: tiempo de carga/JS, memoria GPU, librerías vendor que arrastra
- propuesta: **mantener / ocultar en "Avanzado" / eliminar / mover al export**

Incluir también: tamaño de `index.html` y de cada `src/*.js` y `src/vendor/*` (hoy `app.js` pesa ~3,5 MB), código muerto detectado, features duplicadas, librerías sin uso.

## D2 — Medición base
Script `tools/ui_perf/medir.js` (Chrome headless vía CDP, igual que el pipeline): tiempo hasta interactivo, memoria JS heap, memoria GPU aproximada, FPS del visor con Río Grande cargado, tiempo de export ZIP. Guardar `docs/ui/medicion_base.json`. Se repite después de cada cambio.

## D3 — Propuesta (Lucas decide)
`docs/ui/PROPUESTA_UI.md`: lista corta agrupada (eliminar / ocultar / mover al export / mantener) con impacto medido estimado. **No borrar ni ocultar nada sin la aprobación de Lucas**; Claude le presenta la lista.

## D4 — Implementación (tras aprobación)
- Visor en modo proxy por defecto (texturas reducidas, sin vegetación pesada, sombras simples).
- Generación pesada (texturas 2K + detail, GrassFX, coirón, objetos, microrelieve, LODs, AI files) solo en el paso de export → dentro del ZIP.
- Carga diferida (lazy) de módulos y vendor que solo usa el export.
- Quitar código muerto aprobado.

## Compuertas de aceptación
- El ZIP exportado debe ser **idéntico en contenido funcional** al de antes (misma geometría verificada, mismas texturas/materiales en el KN5); pipeline completo PASS 7/7 sobre el ZIP nuevo.
- Mejora medida vs `medicion_base.json` (carga, memoria, FPS del visor).
- Tests `node --test tests` y `python -m unittest discover -s tests/pipeline` en verde.
- Informe `docs/ui/INFORME_D.md` con antes/después.
