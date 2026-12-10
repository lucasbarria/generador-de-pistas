# UX v2 — Diseño técnico (borrador, previo a la Fase 3)

Estado: **diseño, sin implementar.** La spec dice que no hay que tocar la interfaz actual antes de la Fase 3. Base: «Especificación funcional obligatoria — Rediseño UX/UI V2» (Lucas, 10/12), la auditoría `UX_INTEGRAL_2026` y la Fase 1 ya hecha (`UX_FASE1_RESULTADOS.md`).

## 1. Principio de arquitectura
- Una sola página y un solo motor. `?ui=v2` agrega `body.ui-v2` y un módulo nuevo, `src/ui_v2.js`, que **reubica los nodos existentes** (`appendChild` de los mismos `<label>`/`<select>` con sus ids). No los clona.
- Así los handlers, `opt()`, `projectState()`/`loadProject()` y el autoguardado siguen funcionando sin duplicar lógica. Sin `?ui=v2` no se mueve nada: la interfaz actual queda igual para comparar.
- Cada control tiene un registro en `UIV2.catalogo`: `{id, paso, modo, nombre, ayuda:{cambia, noCambia, depende, recomendado}, origen}`. El catálogo se arma a partir de `UX_V2_TRACEABILITY_MATRIX.md`.
- Test de cobertura: todo id del template tiene que estar en el catálogo. Así ninguna capacidad desaparece sin que el test falle.

## 2. Riel de 6 pasos
`<nav role="tablist">` con 6 `<button role="tab">`, navegable con ←/→, Home y End. Cada paso tiene `data-estado`: pendiente / listo / aviso. Los estados salen del estado real de la app:

| Paso | Listo cuando | Aviso cuando |
|---|---|---|
| 1 Proyecto | hay nombre | hay recuperación pendiente |
| 2 Recorrido | `S.routeGeom` ≥ 2 puntos | `kmWarn` visible |
| 3 Entorno | siempre (tiene valores por defecto) | el preset de zona cambió algo visible |
| 4 Edición | existe `S.result` | hay cambios del editor sin confirmar |
| 5 Revisión | `VALID.run` sin rojos | hay amarillos |
| 6 Exportación | el último ZIP se escribió | el tamaño estimado es alto |

En pantallas de 800 px o menos: pestañas Mapa / Pasos, riel horizontal con scroll y botón principal fijo abajo.

## 3. Modos
- Una clase por modo: `body.modo-simple`, `modo-avanzado`, `modo-diag`. Cada control lleva `data-modo`. `?diag=1` o el botón «Diagnóstico» (dentro de Avanzado) activan diag.
- Simple: como máximo 12 controles por paso. Un test cuenta los visibles con `offsetParent`.
- Origen del valor (Avanzado): una insignia `Auto | Paisaje | Zona | Usuario`.
  - Se apoya en lo que ya está hecho: `dataset.manual` (Fase 1, auto-bioma) se generaliza a todos los controles.
  - «Volver al automático» borra `dataset.manual` y vuelve a aplicar paisaje y zona.
- Precedencia (ya vigente desde la Fase 1): Usuario > Paisaje elegido > Zona/preset > Automático (satélite).

## 4. Paso 3 en Simple: controles compuestos
| Control v2 | Controles actuales que fija |
|---|---|
| Tipo de paisaje | `biome` (auto por zona, ya hecho) |
| Tipo de camino | `surface`, `gravelStyle` |
| Estado del camino: Bueno / Normal / Castigado | `relief` 0.6/1/1.6, `wear` 0.5/1/1.6, `traffic` 0.6/1/1.6 |
| Condición del día | clima de `agua.js` (seco / húmedo / lluvia / después de la lluvia), `snow` |
| Época del año | `season` |
| Variante 1·2·3 | `wearSeed`, `bordeSeed`, `envSem` (ya hecho) |

El resumen se arma leyendo `opt()` después de aplicar todo (configuración efectiva), no con un texto fijo.

## 5. Ayuda contextual
- Un «?» `<button aria-expanded>` por grupo abre un popover con las 4 líneas (qué cambia, qué no, de qué depende, qué se recomienda).
- El texto sale de `HELP` (`app.js`, 58 entradas hoy) más el catálogo. Si un control no tiene una función verificada, se marca «por investigar» y no lleva ayuda inventada.
- `#helpbar` se oculta solo en v2.

## 6. Guardado y recuperación
- Indicador en el encabezado, alimentado por `saveAutoNow` (hora del último guardado), por el nombre del último `.pista.json` y por errores de `localStorage`.
- Barra «Último trabajo de este navegador (fecha): Abrir · Empezar de cero». Reutiliza lo de la Fase 1: el descarte guarda una copia y se puede deshacer. Falta el toast de 10 s.

## 7. Feedback
- `#log` pasa a ser «Detalle técnico» (un `<details>`, completo en diag).
- Arriba va un resumen `aria-live="polite"` de 3 a 5 líneas.
- Progreso por etapa: la duración se mide en vivo y se guarda en `localStorage`; sin mediciones, dice «estimado».

## 8. Lo que v2 NO cambia
Motor de generación, exportación KN5/ZIP, editor 3D y sus atajos (WASD, Ctrl+Z, Ctrl+Enter, H), los perfiles de render y los 20 `geo_*` (van a Diagnóstico).

## 9. Riesgos detectados para la Fase 3
- RBR: hay que confirmar si el exportador está validado antes de mostrarlo como destino habilitado.
- `docs/arboles/claude_v1/*` no está en git: en la web publicada esas texturas dan 404.
- La matriz se generó con reglas automáticas: hay que revisar a mano la asignación de paso y modo de los 271 controles, y los 32 sin handler.
- La validación humana con usuarios nuevos queda pendiente. No se van a inventar resultados.
