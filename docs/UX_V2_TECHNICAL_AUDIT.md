# UX V2 — Auditoría técnica (Etapa C, 10/12/2026)

Entradas: especificación funcional V2 (Lucas), `UX_V2_DESIGN_SPEC.md`, auditoría `UX_INTEGRAL_2026`, fases 1 y 2 cerradas.
Salidas:
- `UX_V2_TRACEABILITY_MATRIX.md`: 271 controles auditados.
- `UX_V2_DOM_RELOCATION_MATRIX.md`
- `UX_V2_STATE_MODEL.md`
- `UX_V2_IMPLEMENTATION_PLAN.md`

## C.1 Arquitectura: viable, con una condición
- **Decisión:** los contenedores de V2 (riel y 6 paneles de paso) se crean **dentro de `<aside>`** y los nodos originales se mueven ahí con `appendChild`, sin clonar.
- **Motivo:** el código depende de `aside`. Fuera de `aside`, un control perdería persistencia, procedencia y reset:
  - `projectState` guarda `aside input[id], aside select[id]`;
  - `origenes()` y `volverAlAutomatico` usan `aside [data-origen|data-manual]`;
  - el listener de cambios manuales usa `closest('aside')`;
  - `resetDefaults` recorre `aside … section …`.
- **Lo que no depende de la ubicación:**
  - handlers asignados por id (`$('#x').onchange`);
  - lecturas por id (`opt()`, `v('#x')`, `num('#x')`);
  - delegación por atributo (`data-rp-*` en `render_profiles.js`, `#vpParams [data-op]` en `editor3d.js`);
  - `PHYSG.on(k)` → `getElementById('geo_'+k)`;
  - `[data-only]` (`setMode`) y `.adv` / `body.simple`.
- **Riesgos detectados:**
  1. `[data-only="route|area"]` funciona por contenedor. Si un hijo sale de su contenedor, deja de ocultarse en modo zona. **Solución:** mover el contenedor `data-only` entero o copiar el atributo `data-only` al envoltorio nuevo.
  2. El CSS de `aside section`, `details.texbox` y `.row` asume jerarquía. **Solución:** CSS propio bajo `body.ui-v2`.
  3. `#editor` (sección post-generación) se muestra y oculta por código con `style.display`: se mueve entero.
  4. `#viewer` (visor 3D) es una superposición sobre el mapa: **no se mueve**. El paso 4 lo abre con «Ver en 3D».
  5. `HELP` (ayuda por hover) sube hasta 6 padres buscando un id: no depende del contenedor.
  6. `MutationObserver` de accesibilidad: funciona igual sobre nodos movidos (idempotente por `data-a11y`).
- **Sin `?ui=v2`:** `ui_v2.js` no hace nada (retorna antes de tocar el DOM). La interfaz clásica no cambia.

## C.3 Los 271 controles
Clasificación (detalle por control en la matriz):

| Clasificación | n |
|---|---|
| Funcional confirmado | 31 |
| Funcional mediante delegación | 27 |
| Funcional indirectamente | 3 |
| Conectado pero no validado | 191 |
| Experimental | 18 |
| Obsoleto | 1 |
| Sin conexión | 0 |
| Pendiente de investigación | 0 |

**Los 32 «sin handler directo» de la matriz anterior, investigados uno por uno:**
- `geo_*` (19): funcionales por delegación. `PHYSG.on(k)` lee `getElementById('geo_'+k)`, y cada clave se usa en `app.js` (`RELIEF`, routeArgs, `microAt`, `DEM`). `geo_cunetas` solo aparece en routeArgs (`cunetas`).
- `envP1`–`envP5` (5): experimentales. Los guarda y restaura `ENTORNO_UI`; la generación no los lee (UX-001, panel oculto). La mezcla real de piedras sale de `biblioteca.js` / config, no de estos campos.
- `resetDefaults`: era un script inline; ahora es `resetDefaults()` en `app.js`. Confirmado por tester y por la parte C.
- `rpGlobal*`, `rpClass*` (7): funcionales por delegación (`render_profiles.js:419-476`, `data-rp-global|class`). Afectan el perfil de exportación; falta validarlos visualmente en AC.

**Corrección hecha durante la auditoría:** `cordon_piedras` es **funcional** (`app.js` routeArgs `cordonPiedras`, `SEGC_PIED`) pero había quedado dentro del panel oculto: la Fase 1 lo escondía. Se movió a «Objetos al costado», junto a «Piedras al costado». No se pierde ninguna capacidad.

## C.4 Asignaciones revisadas
Revisadas a mano; quedan en `asignar()` de `tools/pipeline/ux_auditoria_controles.py` como reglas explícitas.
- `tname`: Proyecto (principal). Exportación lo muestra como referencia de texto, sin duplicar el control.
- `variante`: Entorno (configuración global del resultado: desgaste, bordes, entorno). No va en Recorrido.
- `paisaje`, `paisajeK`: Entorno · Avanzado (Paisaje exterior). `paisajeSeed`: Diagnóstico (lo cubre la Variante).
- `gen`: acción principal al pie de Entorno. `openViewer`: Edición. `valBtn`: Revisión. `zipBtn`: Exportación.
- `withRBR`, `withRBRs`, `rpDestino`: Exportación · Avanzado, marcados **«RBR experimental»**. El exportador existe (`addRBRPackage`), pero la única prueba de Lucas (7006) informó la física como asfalto, poca variación y talud estirado: **no está validado**. No se presenta como destino habilitado en Simple.
- `geo_*`, `rp*`, materiales, `rg*`, semillas por sistema, checkpoints, `mlDetail`, «solo luz»: Diagnóstico.
- Mapillary, Overpass, correcciones asistidas, evidencias: Proyecto · Diagnóstico (fotos ocultas por decisión de Lucas).

**Controles de configuración visibles en Simple por paso:** Proyecto 1, Recorrido 1, Entorno 9 (con los compuestos de C.8 bajan a 6), Edición 5, Revisión 0, Exportación 0. Todos ≤ 12.

## C.8 Controles compuestos: semántica verificada
| V2 | Parámetros | Verificación |
|---|---|---|
| Estado del camino Bueno/Normal/Castigado | `relief` 0.6/1/1.6, `wear` 0.6/1/1.6, `traffic` 0.6/1/1.6 | `relief`: opciones Suave/Real/Muy roto (0.6/1/1.6). `wear`: rango 0–2, «0 = nuevo · 2 = muy castigado». `traffic`: Poco/Normal/Camiones (0.6/1/1.6), en `RELIEF` multiplica baches y surcos. **Coherente.** |
| Condición del día | `agua_clima` seco/húmedo/lluvia/después + `snow` | Valores reales de `agua.js`. La humedad ≥ 0,7 baja el agarre (`wetFriction`). Nieve = `#snow`. No se inventa física nueva. |
| Tipo de camino | `surface` (auto/asfalto/ripio) + `gravelStyle` | Directo. |
| Época | `season` | Directo (primavera/verano/otoño/invierno: colores de hojas y pasto). |
| Variante | `wearSeed`, `bordeSeed`, `envSem` | `aplicarVariante()` (Fase 1). |

## C.9 Ayuda
- `HELP` tiene **106** claves (no 58). 58 corresponden a controles del panel; el resto son ids del editor y del visor.
- La ayuda V2 usa el texto de `HELP` tal cual. Lo que falta se marca «Función pendiente de investigación»: no se escribe ayuda nueva sin verificarla.
- Las 4 líneas (qué cambia / qué no / de qué depende / qué se recomienda) solo se completan donde el código lo respalda. Ejemplos: cielo = solo vista previa (`pvCielo`, no entra al ZIP); calidad de vista = solo vista previa.

## C.14 Recursos y exportación
- `docs/arboles/claude_v1/*`: existe **solo en la PC de Lucas** (82 archivos, ~70 MB contando `.blend`/`.py`/comparativas). No está versionado, así que en la web publicada `biblioteca.js` (`BASE_ORIGEN`) daría 404.
  - **Procedencia:** generado en el proyecto (scripts Blender `lren*.py`, `nire.py`, `rocas.py`); texturas armadas con fotos de Lucas (`7013`, `7022`, `7040`). Propio.
  - **Propuesta (Etapa F):** versionar solo lo que se usa en tiempo de ejecución (`CATALOGO_BIBLIOTECA.json`, los `.obj`/`.mtl` vigentes y las `.png` de textura), sin `.blend`, `.py` ni comparativas.
  - Requiere copiar desde la PC: queda como **bloqueo de publicación** hasta que se haga.
- Exportador AC (KN5/ZIP): funcional, ZIP real de 252,7 MB en la parte B. Tamaño grande para 0,41 km: se investiga en la Etapa E.

## Decisiones críticas pendientes
Ninguna bloquea la Etapa D.
