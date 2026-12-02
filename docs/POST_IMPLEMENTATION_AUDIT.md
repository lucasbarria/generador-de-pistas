# Auditoría técnica post-implementación

Fecha: 2026-11-20.

## 0. Alcance y estado

- **Rama actual de trabajo**: `integration/phase-2`. Al iniciar la auditoría estaba en `10363a2` (`Etapa 7: une main (cesión del hilo en etapas pesadas) con el entorno nuevo`), la misma punta que `main`, sin cambios de código propios. Al finalizar, el único commit nuevo de esta rama es el que incorpora este informe (`docs: auditoría técnica post-implementación`).
- **Rama auditada**: `reconstructor/real-stages`, commit `9169ecdddc59d329c07e8fbbcf863b91b2b1115c` (`9169ecd`, `Etapa 2: terreno, evidencia y correcciones para reconstrucción real`).
- **Base común**: `10363a264e268be435f1792795650960308ddb3c` (`10363a2`). `main` es ancestro directo de la rama auditada; entre ambos commits están `ef2ce45` (Hito 1) y `9169ecd` (Etapa 2).
- **Método**: se creó un worktree temporal limpio en `C:\Users\Lucas\AppData\Local\Temp\opencode\audit-phase2-9169ecd` para inspeccionar y ejecutar la rama auditada sin modificar `main`, sin merge y sin publicar releases. El worktree se usó solo para lectura, build, pruebas y validación en navegador; no se le hicieron cambios de código.
- **Restricción cumplida**: no se agregó funcionalidad nueva. El único cambio en el repositorio de trabajo es este documento.

## 1. Resumen de cambios auditados

```
git diff --stat 10363a2..9169ecd
```

Resultado: **30 archivos, 9560 inserciones, 89 eliminaciones**.

| Área | Archivos | Cambio principal |
| --- | --- | --- |
| Modelo y formatos | `src/recon/model.js`, `src/recon/formats.js`, `src/recon/dem.js` | Proyectos con procedencia, importación GPX/KML/GeoJSON y cliente DEM. |
| Terreno real local | `src/recon/geotiff.js`, `src/vendor/geotiff.js`, `src/vendor/proj4.js`, licencias | GeoTIFF local con CRS, unidades, NoData, resolución y muestreo con procedencia. |
| Evidencia | `src/recon/evidence.js`, `src/recon/photos.js` | Revisiones humanas, licencias, asignación de materiales existentes y vegetación. |
| Redes | `src/recon/networks.js` | Mapillary Graph API v4 REST y Overpass con reintentos/caché. |
| Asistencia | `src/recon/assist.js` | Detección, planes, aplicación, comparación y deshacer con scope. |
| Integración UI | `src/app.js`, `src/template.html` | Panel de reconstrucción, handlers, adaptador de ediciones y ayuda. |
| Build | `build.py`, `index.html`, `version.json` | Incrusta vendor + módulos `recon`, inyecta manifiesto AO y regenera el artefacto. |
| Documentación | `README.md`, `docs/*.md`, `docs/manifiesto_canales_ao_rough_h.json` | Arquitectura, piloto, etapa 2 y contrato diagnóstico de los PNG `*_ao_rough_h`. |
| Pruebas y herramientas | `tests/*.js`, `tools/inspect_ao_rough_h.js` | 7 archivos de prueba nuevos y medidor local de canales RGB. |

`git diff --check 10363a2..9169ecd` terminó sin salida: no hay errores de whitespace en el diff.

## 2. Funcionalidades operativas

Se considera **operativa** cuando existe implementación real, está integrada en la app o en el build y cuenta con ejecución verificable. No implica que existan datos reales de Aguas Blancas.

### 2.1 Proyectos de reconstrucción y procedencia

- `src/recon/model.js` define el esquema `recon`, normalización, fuentes y procedencia (`measured`, `observed`, `estimated`, `generated`).
- `projectState()` / `loadProject()` usan `normalizeProjectWithEvidence()`, de modo que guardar/abrir conserva evidencia, rasters y elevación declarada.
- Evidencia: pruebas `proyecto: guardar y recuperar conserva procedencia, elevación y precisión`, `proyectos anteriores del generador se convierten sin perder procedencia declarada` y `piloto Aguas Blancas: ancla real OSM y ningún recorrido inventado`.

### 2.2 Importación de recorridos y DEM

- GPX/KML/GeoJSON se leen con `src/recon/formats.js`; las pruebas verifican conservación de decimales, alturas y procedencia.
- `src/recon/dem.js` conserva lotes de 100, procedencia y caché; la prueba correspondiente pasó.
- La malla 3D sigue usando `src/core.js`; no se duplicó el motor geométrico.

### 2.3 GeoTIFF local

- `src/recon/geotiff.js` abre GeoTIFF locales, interpreta CRS/EPSG, unidades horizontales y verticales (`VerticalUnitsGeoKey = 4099`), resolución, NoData y calidad; `sampleRaster()` produce alturas con `layer='geographic-base'` y `source.kind='geotiff'`.
- `attachRaster()` registra `elevation.rasters[]` y marca la base geográfica.
- La UI `#reconTif` además intenta alimentar `DEM.custom` para que la malla use la misma base; si el lector legacy falla, avisa en lugar de silentar el problema.
- Evidencia: 5 pruebas GeoTIFF OK, incluyendo UTM, pies, CRS no identificada y perfil longitudinal.
- Límite: las pruebas usan rasters **sintéticos etiquetados**; no hay `.tif/.tiff` real en el repo.

### 2.4 Evidencia revisada → materiales y vegetación

- `src/recon/evidence.js` controla licencias, `reviewer`, coordenadas/zona, sector en km, aprobación y `visualVerified` explícito.
- `deriveMaterials()` solo asigna presets/materiales ya existentes (`ripio_rio_grande`), con `textureDerivation='none-reviewed-assignment'` y `generatedTextures=0`.
- `deriveVegetation()` distingue `identified`, `estimated` y `procedural`; `density`/`patchiness` se declaran parámetros de distribución, no mediciones.
- Evidencia: 10 pruebas de evidencia OK, incluyendo rechazo de licencia, persistencia, sectores y resumen.

### 2.5 Clientes externos reales

- Mapillary: `src/recon/networks.js` implementa Graph API v4 REST con `Authorization: OAuth <token>`, paginación por `after`, caché y manejo de 429/errores GraphQL. Sin token devuelve `pending-client`, sin red y sin resultados simulados.
- Overpass: consulta por sectores pequeños, reintentos, backoff, caché y distingue `service-error` de `empty-result`.
- Evidencia: 9 pruebas de redes OK (4 Mapillary, 5 Overpass) con `fetch` simulado en las pruebas.

### 2.6 Correcciones asistidas reversibles

- `src/recon/assist.js` detecta problemas con evidencia citada, `planFix()` no muta, `applyFix()` valida scope y exige un engine con `snapshot/applyLocal/restore`, y `undoFix()` restaura el snapshot.
- `compareFix()` compara ediciones dentro/fuera del scope y parámetros contenidos en la acción, pero **no reconstruye el perfil desde `elevation.samples`**; no debe describirse como comparación de alturas del terreno.
- El adaptador en `src/app.js` traduce acciones a ediciones reales de `S.edits` (`flat`, `grade`, `section`, `surface`, `floor`) o a vegetación en `e.vegetation`.
- Evidencia: 7 pruebas de asistencia OK. En navegador se ejecutó el flujo completo con datos sintéticos transitorios: Planificar → Aplicar → Comparar → Deshacer, con `S.edits` pasando de 0 → 1 → 0 y sin errores de consola de aplicación.

### 2.7 Mapas `*_ao_rough_h` como diagnóstico

- `tools/inspect_ao_rough_h.js` leyó los cuatro PNG reales: 1024×1024, RGB, medias R/G/B verificadas y guardadas en `docs/manifiesto_canales_ao_rough_h.json`.
- Existe un gancho `reportAoRoughH()` en `src/app.js`, pero **no se dispara en la carga real del preset** por un desajuste entre el filtro `*.png` y los nombres `*.dds` que genera `PRESETS.loadTex()` (ver §6.5). Por eso el diagnóstico automático en UI es **parcial**, no operativo.
- La semántica se declara `unknown` y no se crean slots `aoMap`/`roughnessMap`/`metalnessMap`.
- Evidencia: 2 pruebas del manifiesto OK y ejecución directa del inspector con salida real. Ninguna prueba cubre el gancho de UI.

### 2.8 Generador anterior

- El build conserva el orden `core → vendor → recon → rgmask → app → editor3d → objetos → entorno`, y la página carga sin errores de aplicación.
- La prueba `editor_textos.test.js` pasó: textos sin `NaN`/`undefined` y recorte/borrado de ediciones fuera del tramo.
- No se ejecutó una generación 3D completa con DEM real de red durante esta auditoría; por lo tanto **no se afirma** una validación integral de extremo a extremo de la exportación `.kn5`.

## 3. Funcionalidades parcialmente implementadas

| Funcionalidad | Estado real | Limitación verificable |
| --- | --- | --- |
| GeoTIFF local | Código y pruebas operativos | Sin archivo GeoTIFF real del piloto; integración con `DEM.custom` depende del lector legacy y avisa si falla. La importación múltiple pierde muestras (§6.5). |
| Mapillary | Cliente v4 implementado y probado con mocks | Sin Client Token; no se validó contra la API en vivo en esta auditoría. |
| Overpass | Cliente resiliente implementado y probado con mocks | Con el radio por defecto de la UI falla antes de lanzar requests (§6.5); no se validó el endpoint real. |
| Materiales desde fotos | Asignación a preset existente | No deriva texturas, normales, AO ni PBR; es deliberadamente solo asignación revisada. |
| Vegetación | Identificada/estimada/procedural | Especies solo desde catálogo existente o etiqueta OSM declarada; densidad/patchiness no son medidos. |
| Asistencia | Detección/plan/apply/undo operativos | `compareFix()` no lee `elevation.samples`; los tokens de undo son volátiles en memoria. |
| Diagnóstico `*_ao_rough_h` | Inspector y manifiesto reales | El gancho automático de UI no se ejecuta por desajuste `.png`/`.dds` (§6.5). |
| Aguas Blancas | Ancla OSM real cargada | Recorrido vacío; no hay GeoTIFF, fotos revisadas ni tramo medido del lugar. |
| PBR | Mapas medidos y documentados | Semántica R/G/B desconocida y `.kn5` sin slots AO/roughness/metalness verificados. |

## 4. Funcionalidades provisionales

- El piloto `Aguas Blancas · Tolhuin` cargó solo el ancla OSM `node/6987631224` (`-54.6266558, -67.2432701`); el propio log advierte que el recorrido NO se inventó.
- Los datos usados para validar asistencia en navegador fueron `SYNTHETIC TEST DATA`, existieron solo en memoria y no se persistieron. No deben citarse como evidencia real.
- Los rasters de las pruebas GeoTIFF son sintéticos y están etiquetados como tal.
- `density` y `patchiness` son parámetros de distribución, no observaciones de campo.
- `index.html` es un artefacto generado: no debe editarse ni fusionarse a mano.
- `version.json` es generado por `build.py`; su campo `base` quedó desactualizado (ver §6).
- La medición automática de `*_ao_rough_h` desde la UI es provisional: hoy solo la ejecuta el inspector al ser invocado explícitamente.

## 5. Funcionalidades pendientes

- Obtener un GeoTIFF real y un recorrido GPX/medido de Aguas Blancas antes de afirmar fidelidad geográfica.
- Configurar un Mapillary Client Token de forma segura y validar la API en vivo si se decide usar esas fotos; aceptar sus términos solo con decisión explícita del revisor.
- Validar Overpass contra el servicio real y decidir política de caché/endpoint para producción.
- Conseguir `texturas_v5.json` o declaración del autor sobre R/G/B/A para evaluar PBR real.
- No se promete PBR en Assetto Corsa hasta verificar slots AO/roughness/metalness en `.kn5`.
- Integrar la rama con los cambios del otro agente y repetir build + pruebas + smoke de navegador.
- Limpiar o regenerar `version.json` después de la integración para que `base` apunte al commit real.
- Corregir los defectos funcionales listados en §6.5 antes de considerar lista la integración.

## 6. Errores y hallazgos

### 6.1 Hallazgo real: `version.json` conserva un `base` obsoleto

- `git rev-parse HEAD` en la rama auditada devuelve `9169ecdd...`.
- `version.json` dice `"base": "ef2ce455413d88e8a128764a3d5e9b715fdb3577"`.
- Causa: `build.py` líneas 30-34 reutilizan el `info` completo cuando `old.get('id') == bid`. Como el contenido de `index.html` no cambió entre builds, no actualizó `base`.
- Impacto: bajo; la procedencia del build mostrada en la UI queda un commit atrás. No afecta geometría ni evidencia.
- Recomendación: borrar `version.json` o cambiar su `id` antes del build final posterior a la integración.

### 6.2 Hallazgo no funcional: 404 de `favicon.ico`

- Durante la carga en navegador, la consola registró `404` para `http://127.0.0.1:8767/favicon.ico`.
- Es ruido del servidor HTTP local, no un error de la aplicación; no hubo errores JS.

### 6.3 Hallazgo menor de UX: mensaje duplicado sin malla 3D

- Al aplicar/deshacer una corrección con `S.result` vacío, aparece dos veces `Edición registrada; todavía no hay pista 3D generada para actualizar.`
- No pierde la edición: `S.edits` se actualizó y `undo` restauró el estado. No se corrigió porque la auditoría prohíbe cambios de código.

### 6.4 Hallazgo real: el análisis de asistencia queda pegajoso al cambiar de proyecto

- `src/app.js` líneas 5827-5833 (`#reconNew`) y 5834-5840 (`#reconPilot`) reemplazan `S.recon` y vuelven a renderizar, pero no limpian `reconSources`, `reconSources._issues`, `reconPlans` ni `reconApplied`.
- Verificado en navegador: se generó un problema `texture-mismatch` con datos sintéticos, se sustituyó `S.recon` por `Recon.blankProject()` y se llamó a `renderReconPanel()`. El proyecto nuevo tenía `route=0`, pero `reconSources._issues` siguió en `1` y el DOM mostró `texture-mismatch · high · 0.01–0.08 km`.
- Impacto: medio. Muestra evidencia de un proyecto anterior dentro de otro proyecto y, si el plan ya estaba calculado y el proyecto nuevo tiene recorrido, podría aplicarse una corrección fuera de contexto. No se corrigió porque la auditoría prohíbe cambios de código.
- Recomendación: al crear proyecto nuevo, cargar piloto, importar recorrido o cargar proyecto desde JSON, limpiar todo el estado de asistencia (`reconSources = null; reconPlans.clear(); reconApplied.clear()`) antes de renderizar.

### 6.5 Defectos adicionales confirmados por código

| ID | Hallazgo | Evidencia | Impacto |
| --- | --- | --- | --- |
| AO-1 | `reportAoRoughH()` filtra `*_ao_rough_h.png`, pero `PRESETS.loadTex()` etiqueta los ítems como `*.dds`; el gancho nunca mide en la carga real. | `src/app.js:2057` vs `src/app.js:2091`; `index.html` reproduce el mismo desajuste. | Medio: la documentación afirma una medición automática que no ocurre. Ningún test lo detecta. |
| OV-1 | El radio Overpass por defecto (`1000` m) genera 28 sectores y supera el máximo de 16; la consulta se rechaza localmente antes de lanzar requests. | `src/template.html:180`, `src/app.js:6056-6057`, `src/recon/networks.js:42-44,109-121,539-547`; cálculo node: `nx=7`, `ny=4`, `sectors=28`. | Medio: sin `osmFeatures`, la vegetación estimada por OSM no recibe datos con la configuración inicial. |
| GT-1 | Al importar varios TIFF, `attachRaster()` sobrescribe `elevation.samples` en cada archivo; solo quedan las muestras del último. | `src/template.html:163` (`multiple`), `src/app.js:5963-5980`, `src/recon/geotiff.js:418-428`. | Alto: `rasters[]` acumula todos, pero la elevación efectiva representa solo el último raster. |
| GT-2 | La importación GeoTIFF no registra `project.changes` en el bundle browser: usa `require('./model.js')` dentro de un `try/catch` silencioso. | `src/recon/geotiff.js:435-437`; `build.py:13` genera un único script sin CommonJS. | Medio: pérdida de trazabilidad de la importación. |
| LOAD-1 | `build.py` concatena módulos `recon` en orden alfabético: `evidence.js` y `geotiff.js` se cargan antes que `model.js`. `evidence.js` captura `PROVENANCE`/`DEFAULT_CONFIDENCE` al cargarse y usa copias fallback. | `build.py:12`; `src/recon/evidence.js:8-14`; `src/recon/model.js:9-28`. | Bajo hoy (los valores coinciden), alto futuro: comportamiento distinto entre navegador y tests si cambian las constantes. |
| DOC-1 | `geotiff@2.1.3` no es verificable desde el repo; `proj4@2.15.0` sí consta en el bundle. | `docs/REAL_STAGE_RECONSTRUCTION_PHASE_2.md:11`; `src/vendor/proj4.js:1`; `src/vendor/geotiff.js` minificado sin marca de versión. | Bajo: precisión documental. |
| DOC-2 | `compareFix()` no lee el perfil `elevation.samples`, aunque la documentación previa hablaba de alturas. | `src/recon/assist.js:467-539`; `src/app.js:6223`. | Bajo: sobrepromesa de la comparación. |
| BUILD-1 | `build.py` invoca `git` directamente; si no está en `PATH`, guarda `base: ''`. Además exige sin degradación el manifiesto AO. | `build.py:20,26-27`. | Bajo: metadatos de procedencia/build. |

### 6.6 No se encontraron

- Errores de sintaxis en `src/app.js`, `src/recon/*.js` ni `tools/inspect_ao_rough_h.js`.
- Fallos en las 41 pruebas.
- Errores JS de aplicación en la carga y flujo asistido del navegador.
- Rutas locales citadas en documentación inexistentes.

## 7. Riesgos técnicos

1. **Fidelidad no probada**: no hay datos reales de Aguas Blancas; el ancla OSM no equivale a un tramo reconstruido.
2. **Datos sintéticos**: si se copian desde pruebas o validación de UI hacia documentación o proyecto persistido, podrían confundirse con evidencia real.
3. **APIs externas**: Mapillary y Overpass dependen de red, CORS, cuotas y endpoints de terceros; los tests usan respuestas simuladas.
4. **Token en `localStorage`**: prácticamente cómodo, pero no es secreto de servidor; debe documentarse como ámbito de navegador.
5. **Contrato PBR ausente**: medir R/G/B no demuestra semántica; activar slots sin contrato produciría materiales incorrectos.
6. **Artefacto generated**: `index.html` tiene ~4096 líneas nuevas; fusionarlo a mano es riesgo alto.
7. **Orden de carga**: `build.py` usa `sorted(glob('*.js'))` para vendor y recon. Hoy funciona porque ambos vendors son UMD y `recon` solo los usa en tiempo de ejecución, pero `model.js` se carga después de `evidence.js`/`geotiff.js` y esas constantes ya quedaron capturadas; añadir un vendor con dependencia de orden podría romperlo silenciosamente.
8. **Cobertura UI**: el flujo asistido se validó manualmente en navegador, no tiene test automatizado de DOM.
9. **Build metadata**: el `base` desactualizado puede dar una falsa sensación de procedencia si no se regenera tras integrar.
10. **Estado de asistencia pegajoso**: cambiar de proyecto no limpia issue/planes previos; riesgo de aplicar evidencia de otro contexto.
11. **Pérdida silenciosa de elevación**: varios TIFF dejan solo las muestras del último archivo en `elevation.samples`.
12. **Overpass inicial**: el radio por defecto hace que la consulta se rechace antes de red; puede interpretarse erróneamente como “sin datos”.
13. **Diagnóstico AO no disparado**: la UI muestra la nota del manifiesto, pero no ejecuta la medición al cargar el preset.

## 8. Archivos que necesitan integración con la otra rama

No hay conflicto git actual porque `main` (`10363a2`) es ancestro de `reconstructor/real-stages` (`9169ecd`). Si el otro agente modificó los mismos archivos, los puntos sensibles son:

| Archivo | Riesgo de integración |
| --- | --- |
| `src/app.js` | Múltiples inserciones: estado global antes de `setMode()`, `projectState/loadProject`, importador GeoTIFF, panel, handlers Mapillary/Overpass, `reconEngine`, HELP. Conflicto lógico probable. |
| `src/template.html` | IDs nuevos del panel (`reconTif`, `mlyToken`, `reconIssues`, `rgAoRoughH`, etc.). Si otra rama cambia el maquetado, hay que conservar todos los IDs. |
| `build.py` | Orden vendor → recon → app e inyección `/*AO_MANIFEST*/null`. Cambiar el orden puede romper globals; conviene cargar `model.js` antes que `evidence.js`/`geotiff.js` y hacer resistente la búsqueda de `git`. |
| `index.html` | Generado. **No fusionar**: regenerar con `python build.py` después de integrar. |
| `version.json` | Generado. Regenerar y corregir `base`. |
| `docs/manifiesto_canales_ao_rough_h.json` | Entrada obligatoria de `build.py`: si falta o no es JSON válido, el build falla. |
| `src/recon/model.js` | Esquema compartido; si otra rama agregó campos, fusionar `normalizeProjectWithEvidence` sin perder los nuevos. |
| `src/recon/photos.js` | Delega `mapillary` a `networks.js`; revisar si otra rama cambió proveedores o contrato de fotos. |
| `src/objetos.js` | `evidence.js` copia `OB_SPECIES`; si otra rama cambia especies, hay que resincronizar el catálogo. |
| `README.md` y `docs/*` | Posible solapamiento editorial; conservar este informe y la distinción de procedencia. |
| `src/vendor/*` | Archivos nuevos; conservar licencias y atribución. |
| `tests/*` | Asegurar que el runner siga descubriendo los 7 archivos nuevos. |

## 9. Comandos ejecutados y resultados reales

Todos los comandos de esta sección se ejecutaron en el worktree temporal de la rama auditada salvo los tres primeros y el cálculo de sectores Overpass, ejecutados en el repositorio principal.

| Comando | Resultado |
| --- | --- |
| `git branch --show-current` | `integration/phase-2` |
| `git log -1 --oneline` | `10363a2 Etapa 7: une main (cesión del hilo en etapas pesadas) con el entorno nuevo` |
| `git status --short --branch` | `## integration/phase-2`, `nothing to commit, working tree clean` |
| `git rev-parse HEAD` | `9169ecdddc59d329c07e8fbbcf863b91b2b1115c` |
| `git log -1 --format='%H%n%h %s%n%ad' --date=iso-strict` | `9169ecdd...`; `9169ecd Etapa 2: terreno, evidencia y correcciones para reconstrucción real`; `2026-11-20T19:08:46-03:00` |
| `git merge-base main reconstructor/real-stages` | `10363a264e268be435f1792795650960308ddb3c` |
| `git log --oneline main..reconstructor/real-stages` | `9169ecd ...`, `ef2ce45 Hito 1: proyectos de reconstrucción real con procedencia, DEM y fotos` |
| `git diff --stat 10363a2..9169ecd` | 30 archivos, 9560 inserciones, 89 eliminaciones |
| `git diff --check 10363a2..9169ecd` | Sin salida |
| `python build.py` | `index.html listo · 2026.11.20+b6e9e0a` |
| `git status --short` después del build | Sin salida: el build es reproducible y no ensucia el worktree |
| `node --check src/app.js` | Sin salida, código de salida 0 |
| `node --check src/recon/*.js` | Sin salida, código de salida 0 |
| `node --check tools/inspect_ao_rough_h.js` | Sin salida, código de salida 0 |
| `node --test tests/` | `tests 41`, `pass 41`, `fail 0`, `cancelled 0`, `skipped 0`, `todo 0`, `duration_ms 205.8023` |
| `node tools/inspect_ao_rough_h.js` | 4 PNG, todos RGB 1024×1024; medias R 215.83–222.30, G 209.95–216.56, B 101.02–128.24 |
| Verificación de rutas locales en documentación | `docs: todas las rutas locales citadas existen` |
| Navegador HTTP `python -m http.server 8767 --bind 127.0.0.1` + `index.html?audit=1` | HTTP 200; globals `THREE`, `Recon`, `S`, `PRESETS`, `HELP` disponibles; Mapillary `pending-client`; aviso AO presente |
| Clic en `#reconPilot` | Ancla real cargada; `route=0`; log advierte que el recorrido no se inventó |
| Flujo asistido con `SYNTHETIC TEST DATA` en memoria | 1 problema `texture-mismatch@10-80`; Planificar/Aplicar/Comparar/Deshacer ejecutados; `S.edits` 0 → 1 → 0 |
| Verificación de estado pegajoso | Tras reemplazar `S.recon` por `Recon.blankProject()` y renderizar: proyecto nuevo `route=0`, pero `reconSources._issues=1` y el DOM seguía mostrando `texture-mismatch` |
| `node -e` para sectores Overpass con `lat=-54.6266558`, `r=1000`, `span=0.005` | `dLat=0.0089831`, `dLon=0.0155175`, `nx=7`, `ny=4`, `sectors=28` (supera `maxSectors=16`) |
| Consola del navegador | Un `404` de `favicon.ico`; cero errores JS de aplicación |
| `git worktree list` | Worktree principal en `integration/phase-2`; worktree temporal en `reconstructor/real-stages` |

Nota: `node --test` emitió dos `ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.` Son advertencias del entorno Node, no fallos.

## 10. Recomendaciones para la siguiente etapa

1. No fusionar `index.html` a mano: integrar código fuente y ejecutar `python build.py`.
2. Antes del build final, eliminar o modificar `version.json` para que `base` refleje el commit integrado.
3. Integrar `src/app.js` y `src/template.html` primero, revisando los IDs del panel y el orden de declaración del estado de asistencia.
4. Repetir `python build.py`, `node --check`, `node --test tests/`, `git diff --check` y smoke en navegador después de integrar.
5. Mantener la separación `measured / observed / estimated / generated`; nunca persistir datos `SYNTHETIC TEST DATA`.
6. Obtener datos reales antes de ampliar claims sobre Aguas Blancas.
7. Configurar Mapillary con token seguro y validar contra API real solo si el revisor acepta sus términos.
8. No activar PBR hasta contar con un contrato verificable de canales y slots `.kn5`.
9. Considerar un test automatizado de DOM para el flujo Planificar/Aplicar/Comparar/Deshacer.
10. Corregir el estado pegajoso de asistencia: limpiar `reconSources`, `reconPlans` y `reconApplied` en `#reconNew`, `#reconPilot`, importación de recorrido y carga de proyecto.
11. Alinear `reportAoRoughH()` con el nombre real de los ítems del preset (`*.dds`) o invocarlo antes de renombrar, y añadir un test que cubra el gancho de UI.
12. Ajustar el radio Overpass por defecto o aumentar `maxSectors` de forma consciente; verificar que el primer clic en “Consultar OSM” llegue a lanzar requests.
13. Acumular `elevation.samples` de todos los TIFF importados, con `rasterId` por muestra, en lugar de sobrescribirlos.
14. Reemplazar el `require('./model.js')` de `geotiff.js` por el global `Reconstruction` disponible en runtime, para registrar el cambio también en el bundle browser.
15. Cargar `model.js` antes que `evidence.js`/`geotiff.js` en `build.py`, o resolver las constantes en tiempo de ejecución.
16. Hacer resistente `build.py` a un `git` fuera de `PATH` y verificar/etiquetar la versión real de `geotiff`.
17. Añadir pruebas de regresión para AO-1, OV-1, GT-1, GT-2 y LOAD-1: hoy ninguna de las 41 pruebas las detecta.

## 11. Conclusión

La rama `reconstructor/real-stages` contiene implementación real y verificable para GeoTIFF local, evidencia revisada, clientes Mapillary/Overpass, asistencia reversible y diagnóstico de mapas `*_ao_rough_h`. Las 41 pruebas pasan y el build es reproducible. No se detectaron regresiones del generador anterior dentro de la cobertura ejecutada.

La auditoría **no** valida fidelidad de Aguas Blancas ni PBR: faltan datos geográficos reales, token/validación en vivo y contrato de canales. Sí se detectaron defectos concretos que deben corregirse antes de dar por terminada la integración: el `base` desactualizado de `version.json`, el estado de asistencia pegajoso, el gancho AO que no se dispara, el radio Overpass por defecto que se rechaza localmente y la pérdida de muestras al importar varios GeoTIFF, entre otros de menor impacto listados en §6.

## 12. Cierre de la Fase 2.1 (correcciones sobre `9169ecd`)

Este informe se incorporó a `reconstructor/real-stages` copiándolo del commit de auditoría de `integration/phase-2` (`825392d`), sin merge, sin tocar `main` y sin push. La secciones 0–11 conservan el estado **original de la auditoría**; la tabla siguiente registra el estado posterior a las correcciones.

| ID | Estado en Fase 2.1 | Cambio verificable |
| --- | --- | --- |
| GT-1 | Corregido | `attachRaster()` acumula muestras por `rasterId`, conserva procedencia y metadatos y aplica superposición `finer-resolution-wins` con desempate por confianza e id. Rechaza CRS desconocido o unidades verticales no convertibles. Tests con 2 y 3 rasters sintéticos. |
| Estado pegajoso | Corregido | `Recon.createAssistSession()` / `resetAssistSession()` centralizan fuentes, `_issues`, planes y aplicados. Los planes y tokens llevan `projectId` + `generation`; un plan viejo se rechaza sin borrar ediciones del proyecto nuevo. Se reinicia al crear proyecto, cargar piloto, importar recorrido, cambiar geometría y cargar proyecto desde JSON. |
| OV-1 | Corregido | `radiusMeters: 1000` genera 28 sectores en 2 lotes de ≤16 con concurrencia 2, dedupe por `type:id` y caché. Se añade `partial-service-error`: un 502 parcial nunca se informa como `empty-result`. `allowBatching:false` conserva el límite estricto previo. |
| GT-2 | Corregido | `recordGeoTIFFChange()` usa `globalThis.Reconstruction.addChange` en el navegador y `require('./model.js')` solo en Node; si falta el registro, lanza error en vez de un `catch` silencioso. Test en contexto `vm` sin `require`. |
| AO-1 | Corregido | `src/recon/ao_diagnostic.js` acepta los nombres reales `*.dds` del flujo `PRESETS.loadTex()` y conserva `sourceName` `*.png` para comparar con el manifiesto. El diagnóstico sigue siendo solo medición: semántica `unknown`, sin slots PBR. |
| LOAD-1 | Corregido | `build.py` declara `RECON_ORDER` explícito con `model.js` primero y falla si aparece un módulo `recon` no declarado. Test con build aislado. |
| BUILD-1 | Corregido | `version.json.base` se actualiza siempre desde `git rev-parse HEAD`, aunque el `id` no cambie. Sin Git (o con `BUILD_NO_GIT=1`) queda `null` con `baseStatus: 'unavailable'`: nunca se inventa un hash. `BUILD_GIT` permite fijar el ejecutable. Test con git falso y build aislado. |
| DOC-1 | Pendiente | La versión `geotiff@2.1.3` sigue sin marca verificable en el bundle vendorizado. No afecta a estas correcciones. |
| DOC-2 | Sin cambios | `compareFix()` todavía no lee `elevation.samples`; la documentación de Etapa 2 debe describirlo como comparación de ediciones/scope, no de alturas muestreadas. |
| 404 `favicon.ico` | No funcional | Fuera del alcance de Fase 2.1; sigue siendo ruido del servidor HTTP local. |

Verificación real tras los cambios (sin datos del piloto ni llamadas de red a servicios externos):

```
node --check src/app.js
node --check src/recon/*.js
python build.py
node --test tests/       → 55/55 OK
git diff --check         → sin errores
```

`version.json` quedó con `base = 9169ecdddc59d329c07e8fbbcf863b91b2b1115c` (HEAD real de la rama) y `baseStatus = "ok"`. Los tests nuevos usan GeoTIFF sintéticos, `fetch` inyectado y canvas sintéticos etiquetados como `SYNTHETIC TEST DATA`; no validan Aguas Blancas ni sustituyen una consulta real a Overpass/Mapillary. Quedan pendientes la validación en vivo con token y datos reales, el test automatizado de DOM y la corrección documental DOC-1/DOC-2.
