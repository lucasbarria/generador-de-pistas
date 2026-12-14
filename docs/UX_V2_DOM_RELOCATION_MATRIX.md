# UX V2 — Matriz de reubicación DOM (Etapa C.2)

Regla: todo se mueve **dentro de `<aside>`** con `appendChild` (una sola instancia). Unidad de movimiento = el `<label>` o el bloque que contiene al control, así se conserva el texto y `closest('label')`.

| Nodo (id / bloque) | Origen | Destino V2 | Dependencias | Riesgo | Solución | Viabilidad |
|---|---|---|---|---|---|---|
| Encabezado `.modebar` (`modeSimple`, `modeAdv`) | `header` | Queda en `header`; V2 agrega «Diagnóstico» | `setModo`, `body.simple` | Bajo | V2 traduce sus modos a `body.simple` (Simple) y `body:not(.simple)` (Avanzado/Diag) | Seguro |
| Fila guardar/abrir (`saveProj`, `openProj`) | `section.row` del aside | Paso 1 | handlers por id | Bajo | mover la `section` | Seguro |
| `#recover` | aside | Paso 1 (arriba) | `style.display` por código | Bajo | mover entero | Seguro |
| `#reconProject` | aside, `.adv` | Paso 1 (Avanzado/Diag) | ids, `.adv` | Bajo | mover entero; subdetalles a Diag con `data-modo` | Seguro |
| `tname` | sección 3 | Paso 1 | `opt()` lee `#tname` | Bajo | mover el `label` | Seguro |
| Contenedor `[data-only=route]` del trazado | sección 1 | Paso 2 | `setMode` oculta por `data-only` | **Medio** | mover el contenedor `data-only` **entero** (no sus hijos sueltos) | Seguro con adaptación |
| `[data-only=area]` | sección 1 | Paso 2 | idem | Medio | idem | Seguro con adaptación |
| `#hint`, `#routeInfo`, `#kmWarn` | sección 1 | Paso 2 | textos por id | Bajo | mover | Seguro |
| Búsqueda `#search` / `q` | sobre el mapa | **No se mueve** | Leaflet, posicionado sobre el mapa | — | queda donde está; el paso 2 lo enfoca | Seguro (sin mover) |
| `variante`, `#zonaInfo` | sección 1 | Paso 3 (Simple) | `aplicarVariante` | Bajo | mover `label` | Seguro |
| `biome`, `#biomeInfo` | sección 2 `.adv` | Paso 3 (Simple) | `.adv` lo oculta en Simple | **Medio** | quitar `.adv` solo en V2 (`body.ui-v2` CSS) | Seguro con adaptación |
| `relief`, `wear`, `traffic`, `surface`, `season`, `agua_clima`, `snow` | secciones 2 y 3, dentro de `details` | Paso 3 · Avanzado; en Simple los gobiernan los compuestos | `[data-only=route]` (relief/wear/traffic) | Medio | mover `label`; los que vienen de `data-only=route` van a un envoltorio con `data-only=route` | Seguro con adaptación |
| Compuestos (Estado del camino, Condición del día) | nuevos | Paso 3 (Simple) | escriben en los controles originales y disparan `change` | Bajo | `ui_v2.js` crea 2 `<select>` sin id persistente; no duplican estado, solo escriben en los originales | Seguro |
| `details` «Avanzado: camino», «Avanzado: vegetación y objetos», «Paisaje exterior», «Agua y humedad», «Avanzado / Materiales» | sección 2/3 | Paso 3 · Avanzado por familia | ids | Bajo | mover los `details` enteros | Seguro |
| `geo_*` (`details` «Irregularidades del piso») | sección 2 | Paso 3 · Diag | `PHYSG.on` por id | Bajo | mover el `details` | Seguro |
| `#entornoPanel` | sección 2 (oculto) | Paso 3 · Diag (experimental, sigue oculto en Simple/Avanzado) | `ENTORNO_UI` por id | Bajo | mover | Seguro |
| `gen` | sección 3 | Pie del paso 3 (acción principal) | handler por id | Bajo | mover | Seguro |
| `resetDefaults` | sección 3 | Paso 3 · Avanzado | `resetDefaults()` | Bajo | mover | Seguro |
| `openViewer` | sección 3 | Paso 4 | `S.result` | Bajo | mover | Seguro |
| `#editor` | aside | Paso 4 (Avanzado) | `style.display` al generar | Bajo | mover entero | Seguro |
| `#viewer` y sus controles | `#mapwrap` | **No se mueve** | Three.js, canvas, atajos WASD/H | Alto si se moviera | se abre desde el paso 4 | Seguro (sin mover) |
| `valBtn`, `valOk`, `#valOut` | sección 3 `.adv` | Paso 5 | `VALID` | Medio (`.adv`) | contenedor propio; en V2 `valBtn` visible en Simple | Seguro con adaptación |
| `zipBtn`, `#dl`, `#prog`, export avanzado | sección 3 | Paso 6 | ids | Bajo | mover | Seguro |
| `#renderProfilesPanel` | aside `.adv` | Paso 6 · Diag (luz y color) | `data-rp-*` (delegación sobre el documento) | Bajo | mover la sección | Seguro |
| `#log` | aside | Pie del aside («Detalle técnico» en `details`) | `logEl()` por id | Bajo | envolver en `details` | Seguro |
| `#helpbar` | aside | Oculta en V2 | hover | Bajo | `display:none` bajo `body.ui-v2` | Seguro |

**No viable sin refactorizar:** ninguno. Lo de riesgo alto (`#viewer`, buscador del mapa) se resuelve sin moverlo.

Pruebas necesarias (Etapa E):
- Con V2, `projectState()` igual que en la clásica.
- `setMode('area')` oculta lo de ruta.
- Handlers vivos: clic real en cada acción movida.
- `opt()` igual entre clásica y V2.
- `geo_*` y `rp*` siguen afectando.
