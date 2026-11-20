# Informe de Fase 2.1 — correcciones sobre la auditoría post-implementación

Fecha: 2026-11-20.
Rama: `reconstructor/real-stages`.
Base: `9169ecdddc59d329c07e8fbbcf863b91b2b1115c` (`9169ecd`).
Estado: implementación y verificación local completadas; cierre registrado en un commit local de esta rama (sin push).

## 1. Alcance

Se corrigieron los defectos confirmados en `docs/POST_IMPLEMENTATION_AUDIT.md` (§6.1, §6.4, §6.5) sin fusionar ramas, sin push, sin release y sin modificar `main`, `pbr-materiales` ni `integration/phase-2`. El informe de auditoría se incorporó a esta rama desde el commit `825392d` de `integration/phase-2` copiando el archivo, no con merge.

No se agregaron datos del piloto real: no hay GeoTIFF de Aguas Blancas, tramo GPX/medido, fotos revisadas ni token de Mapillary en el repositorio. Todo dato nuevo en tests es `SYNTHETIC TEST DATA` o `fetch` inyectado.

## 2. Cambios por hallazgo

### GT-1 — pérdida de muestras al importar varios GeoTIFF

Archivos: `src/recon/geotiff.js`, `src/recon/model.js`, `src/app.js`.

- `attachRaster()` ya no reemplaza `elevation.samples`: conserva las muestras existentes, quita solo las del mismo `rasterId` cuando se reimporta un archivo y agrega las nuevas con `rasterId`, `source`, `confidence` y `provenance`.
- Política de superposición explícita y determinista: gana la muestra de mayor resolución (menor m/píxel); se desempata por confianza y luego por `rasterId`. El resultado queda registrado en `elevation.rasterSelection` (`policy`, `overlapKey`, `tieBreakers`, `candidates`, `selected`, `superseded`, `at`).
- `provider`, `dataset`, `resolutionMeters`, `attribution` y `fetchedAt` se reconstruyen a partir de **todos** los rasters acumulados; la resolución efectiva es la mejor (mínima) disponible.
- Compatibilidad: se rechazan rasters con CRS desconocido o unidades verticales no convertibles a metros. Las muestras deben declarar unidades convertibles; `sampleRaster()` ya entrega metros, incluida la conversión de pies/pies de agrimensor.
- `normalizeProject()` preserva `rasterSelection` al guardar/cargar.

### Estado pegajoso de asistencia

Archivos: `src/recon/assist.js`, `src/app.js`.

- Nueva sesión centralizada `Recon.createAssistSession()` con `sources`, `plans`, `applied` y `generation`. `resetAssistSession()` limpia fuentes/`_issues`/planes/aplicados y aumenta la generación.
- `planFix()` agrega `projectId` y `sessionGeneration`; `applyFix()` y `undoFix()` validan esos campos antes de tocar nada. Un plan o token viejo se rechaza con error explícito.
- `app.js` usa un único `reconAssist` en lugar de tres variables separadas y llama a `resetReconAssist()` en `#reconNew`, `#reconPilot`, importación de recorrido, `loadProject()` y `setRouteGeom()`. No se tocan `S.edits` ni otras ediciones legítimas.

### OV-1 — radio inicial de Overpass rechazado localmente

Archivos: `src/recon/networks.js`, `src/app.js`.

- `overpassNear()` mantiene el radio `1000` m de la UI. En la latitud del piloto genera 28 sectores de `0.005°`, que se consultan en 2 lotes secuenciales de ≤16 con concurrencia 2.
- `mapWithConcurrency()` acota la concurrencia y devuelve resultados en orden; se conservan caché, reintentos y dedupe por `type:id`.
- Nuevo estado `partial-service-error`: si al menos un sector responde pero otro falla, se devuelven los elementos reales y se avisa de las zonas faltantes. Solo `service-error` (ningún sector respondió) evita afirmar ausencia de datos; `empty-result` queda reservado para HTTP 200 sin elementos en todos los sectores.
- `allowBatching:false` preserva el límite local estricto de 16 sectores para llamadas que lo necesiten. `maxSectorsTotal = 64` evita un área descontrolada.
- La UI registra `batchCount`, `concurrency` y `unavailableSectors` en `e.osmQuery` y muestra un aviso distinto para respuestas parciales.

### GT-2 — procedencia GeoTIFF en el bundle browser

Archivos: `src/recon/geotiff.js`, `src/app.js`.

- `recordGeoTIFFChange()` prefiere `globalThis.Reconstruction.addChange`, disponible en el bundle; usa `require('./model.js')` solo como segunda opción en Node.
- Si no hay registrador, lanza un error en lugar del `try/catch` vacío anterior. `attachRaster()` recibe `changeLabel` desde la importación de la UI.

### AO-1 — diagnóstico `*_ao_rough_h` fuera del flujo real

Archivos: `src/recon/ao_diagnostic.js` (nuevo), `src/app.js`.

- La lógica de medición se movió a un módulo `recon` verificable. Acepta tanto `*_ao_rough_h.dds` (nombre con el que `PRESETS.loadTex()` registra los ítems) como `*.png`, y usa `sourceName` para comparar con el manifiesto.
- `PRESETS.loadTex()` pasa ahora `sourceName: n + '.png'`; `reportAoRoughH()` delega al módulo y sigue siendo solo diagnóstico. La semántica permanece `unknown` y no se crean `aoMap`/`roughnessMap`/`metalnessMap` ni slots `.kn5`.

### LOAD-1 — orden de carga de módulos `recon`

Archivo: `build.py`.

- `RECON_ORDER` declara explícitamente `model.js` primero, seguido de `assist.js`, `ao_diagnostic.js`, `dem.js`, `evidence.js`, `formats.js`, `geotiff.js`, `networks.js` y `photos.js`.
- El build falla si falta un módulo declarado o aparece un `.js` nuevo en `src/recon/` sin declarar.

### BUILD-1 — procedencia del build

Archivo: `build.py`.

- `git_base()` consulta `BUILD_GIT`, luego `git` y, en Windows, `C:\Program Files\Git\cmd\git.exe`. Devuelve `(commit, 'ok')` o `(None, 'unavailable')`.
- `info['base']` y `info['baseStatus']` se escriben en cada build, incluso cuando `old['id'] == bid`; el `id` y la fecha solo se recalculan si cambia el bundle.
- Sin Git no se guarda cadena vacía ni hash inventado: `base: null`, `baseStatus: 'unavailable'`. `BUILD_NO_GIT=1` fuerza esa ruta para tests.

## 3. Pruebas agregadas

14 pruebas de regresión, todas con datos sintéticos o mocks:

| Archivo | Cubre |
| --- | --- |
| `tests/phase21_geotiff_multi.test.js` | Acumulación con 2 y 3 rasters, `rasterId`, procedencia, reimport, superposición por resolución, rechazo de unidades incompatibles. |
| `tests/phase21_browser_provenance.test.js` | Contexto `vm` sin `require`: registro vía global y error explícito si no hay registrador. |
| `tests/phase21_assist_session.test.js` | Limpieza al cambiar de proyecto, rechazo de plan/undo obsoleto y conservación de ediciones legítimas. |
| `tests/phase21_overpass.test.js` | Radio 1000 m → 28 sectores/2 lotes, dedupe, error parcial vs. vacío, límite estricto opcional. |
| `tests/phase21_ao_diagnostic.test.js` | Ítems `.dds` y `.png`, comparación con el manifiesto, sin slots PBR. |
| `tests/phase21_build.test.js` | Orden `RECON_ORDER`, build aislado con git falso: base sigue al commit aunque el `id` repita; sin Git → `null`/`unavailable`. |

## 4. Verificación ejecutada

```
node --check src/app.js
node --check src/recon/*.js
python -m py_compile build.py
python build.py
node --test tests/       → 55/55 OK
git diff --check         → sin errores
```

`index.html` fue regenerado con `python build.py`; no se editó a mano. `version.json` quedó con `id` derivado del HTML generado, `base = 9169ecdddc59d329c07e8fbbcf863b91b2b1115c` y `baseStatus = "ok"`.

## 5. Pendiente real

- Consultar Overpass y Mapillary contra los servicios reales con credenciales seguras; los tests usan respuestas inyectadas y no simulan éxito de red.
- Obtener GeoTIFF y recorrido reales antes de afirmar fidelidad de Aguas Blancas.
- Conseguir el contrato de canales/slots para evaluar PBR; hoy la semántica es `unknown` y no se activa.
- DOC-1: verificar la versión real de `geotiff` en el bundle vendorizado (`proj4@2.15.0` sí consta).
- DOC-2 / cobertura UI: `compareFix()` no lee alturas muestreadas y el flujo Planificar/Aplicar/Comparar/Deshacer no tiene test de DOM automatizado.
- No se hicieron merge, push ni release. El cierre quedó registrado como commit local en `reconstructor/real-stages`.
