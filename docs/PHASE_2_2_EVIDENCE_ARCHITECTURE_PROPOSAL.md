# Propuesta de arquitectura de evidencia — Fase 2.2

> **Estado del documento:** propuesta técnica. **No implementa nada.**
> **Fecha:** 2026-11-21. **Rama inspeccionada:** `integration/phase-2-final`.
> **Base:** `601473e` (`Integrate geographic and PBR Phase 2.1 improvements`).
> **Alcance:** auditoría de la arquitectura real + diseño de incorporación de evidencia real con
> trazabilidad y separación estricta de tipos de dato.
>
> **Regla de oro de esta propuesta:** una foto no se convierte automáticamente en geometría ni en
> altura; un track GPS no define la forma transversal de la calzada; una etiqueta OSM no es una
> medición. Todo dato se conserva con su procedencia, su nivel de confianza y su origen citado, y
> nada de lo que hoy existe se presenta como validado si el código no lo valida.

**Aviso de ejecución:** no programar, migrar ni modificar proyectos existentes sin aprobación
explícita. Este documento es el único artefacto creado; `src/`, `index.html`, `version.json`, los
tests, los docs existentes y los proyectos del usuario quedan intactos.

---

## Convención de etiquetado usada en todo el informe

Cada capacidad se marca con una de estas etiquetas:

| Etiqueta | Significado |
| --- | --- |
| **`[EXISTENTE]`** | Implementado y verificado por lectura de código/tests en esta rama. |
| **`[BRECHA]`** | Defecto o ausencia confirmada en el código actual. |
| **`[PROPUESTA]`** | Diseño nuevo. Requiere aprobación antes de cualquier implementación. |

Ninguna sección presenta una `[PROPUESTA]` como si ya estuviera disponible.

---

## 1. Auditoría de la arquitectura real (qué hay hoy)

### 1.1 Superficie inspeccionada

Se leyó el núcleo real de `src/recon/` (`model.js`, `evidence.js`, `photos.js`, `formats.js`,
`geotiff.js`, `dem.js`, `networks.js`, `assist.js`, `ao_diagnostic.js`), el puente en `src/app.js`,
el motor `src/core.js`, el visor `src/editor3d.js`, la plantilla `src/template.html`, `build.py`,
el `README.md`, los tests de reconstrucción y los documentos de arquitectura/fases. La documentación
se trató como **descripción/contexto**, nunca como prueba de una capacidad: cuando un doc afirmaba
algo, se contrastó con el código.

### 1.2 Capacidades confirmadas `[EXISTENTE]`

| Área | Capacidad real | Evidencia en código |
| --- | --- | --- |
| Modelo | Esquema `recon-project` v1, proyecto con `stage`, `route`, `elevation`, `imagery`, `photos`, `changes`, `validation`. | `src/recon/model.js` (`SCHEMA`, `VERSION`, `blankProject()`). |
| Procedencia | `PROVENANCE = measured \| observed \| estimated \| generated` con confianza por defecto `0.9 / 0.7 / 0.35 / 0.15`. | `model.js` (`PROVENANCE`, `DEFAULT_CONFIDENCE`). |
| Coordenadas | Lat/lon conservados **sin redondear** hasta la exportación. | `model.js` (`normalizePoint()`, comentario explícito). |
| Rutas | `parseGpx`, `parseKml`, `parseGeoJson`, `parseRouteText` (GPX/KML/GeoJSON/CSV de texto). | `src/recon/formats.js`. |
| Fotos remotas | Búsqueda real en Wikimedia Commons y Panoramax. Mapillary queda `pending-client` sin resultados simulados. | `src/recon/photos.js` (`SOURCES`). |
| Revisiones | Revisión por foto con licencia, sector `{d0,d1}`, revisor, `approved`; política de licencias configurable. | `src/recon/evidence.js` (`reviewPhoto`, `licenseDecision`). |
| Derivación | Asignación de materiales/vegetación de catálogo, **sin generar** texturas, normales, AO ni PBR nuevos (`textureDerivation='none-reviewed-assignment'`, `generatedTextures=0`). | `evidence.js` (`deriveMaterials`, `deriveVegetation`). |
| GeoTIFF | Apertura local real con CRS, EPSG, unidades horizontales/verticales, resolución, NoData, multi-raster, resolución de solapamientos por resolución fina → confianza → id. | `src/recon/geotiff.js` (`openGeoTIFF`, `sampleRaster`, `attachRaster`, `resolveOverlaps`). |
| DEM remoto | Open-Meteo Elevation API sobre Copernicus DEM GLO-90, resolución declarada de 90 m. | `src/recon/dem.js` (`PROVIDER`). |
| Redes | Mapillary Graph API v4 y Overpass; token resuelto por llamada, nunca persistido en resultados/caché. | `src/recon/networks.js`. |
| Asistente | Reglas deterministas, planes reversibles; el asistente **nunca aplica** cambios por sí mismo. | `src/recon/assist.js`. |
| Persistencia | Guardado `.pista.json` y autosave `localStorage['generador-pistas-auto']`; normalización al cargar. | `src/app.js` (`projectState()`, `loadProject()`). |
| Importación GPS en app | Extracción de GPMF `GPS5`/`GPS9` desde MP4/MOV; limpieza descarta puntos <3 m y saltos >300 m; `setRoute(..., provenance: MEASURED)`. | `src/app.js`. |
| Puente generador | `reconEngine()` traduce acciones de evidencia a `S.edits` y ajustes `pisoPreset`/`density`. | `src/app.js`. |
| UI | Panel «0 · Proyecto de reconstrucción» con elevación, fotos, GeoTIFF, revisiones, Mapillary/Overpass y asistente; controles GPS/elevación legados separados. | `src/template.html`. |
| Build | `RECON_ORDER` explícito (`model.js` primero), vendors `geotiff.js`/`proj4.js`. | `build.py`. |
| Límites PBR | `docs/manifiesto_canales_ao_rough_h.json` declara `semantics.status='unknown'`; no se inventa significado de canales. | `PBR_PHASE_2_1_REPORT.md`, `REAL_STAGE_RECONSTRUCTION_PHASE_2.md`. |

### 1.3 Brechas confirmadas `[BRECHA]`

1. **Sin esquema general de evidencia.** `blankProject()` no tiene un contenedor `evidence.*`
   unificado; `evidence` se agrega sólo cuando se llama a `normalizeProjectWithEvidence()`.
   `M.normalizeProject()` descarta `evidence` (verificado en `tests/recon_evidence.test.js:224-226`).
2. **Sin hash criptográfico de evidencia.** No hay SHA-256 de archivos. El `hashId()` de
   `geotiff.js` es FNV-like de 32 bit (`gt-…`) para IDs internos; `build.py` calcula SHA-1 **del
   HTML**, no de las evidencias. Los únicos SHA-256 del repositorio están en
   `docs/manifiesto_canales_ao_rough_h.json` (texturas, no evidencia de campo).
3. **Sin EXIF local.** `photos.js` consulta APIs remotas; no extrae EXIF/GPS de archivos locales.
   En `app.js` hay análisis de color de fotos (`REFS.analyze`, `createImageBitmap`) y generación de
   texturas de photos, pero eso **no** es extracción de metadatos EXIF ni trazabilidad de archivo.
4. **Sin FIT ni TCX.** `formats.js` y el importador de `app.js` no soportan FIT/TCX; el término
   `fit` en `app.js` corresponde a `map.fitBounds`, no a formato Garmin.
5. **Sin video ni fotogramas.** No hay extracción de frames; el único manejo de video es GPMF
   (telemetría GPS) en MP4/MOV, no imagen.
6. **Sin huella (footprint) de foto.** `addPhoto()` exige `url` y `provider`, pero no guarda hash,
   footprint, sensor, orientación ni distancia estimada.
7. **Taxonomía incompleta.** `PROVENANCE` no incluye `calculado`, `procedural` ni `desconocido`;
   `evidence.js` usa `procedural` como valor **fuera** de `PROVENANCE` (`VEGETATION_PROVENANCE`,
   `materialsMeta.fallback`).
8. **Precisión semántica OSM.** `assist.js` declara `EVIDENCE_TYPES = ['measured','observed','estimated']`
   y `reconAssistSources()` marca etiquetas OSM como `provenance:'measured'`. Una etiqueta OSM es una
   observación de una base de datos colaborativa, no una medición de campo: es necesario corregir la
   semántica (o al menos declararla) en el diseño.
9. **Sin cadena de custodia unificada.** `changes[]` registra importaciones GeoTIFF y acciones
   reversibles, pero no hay un registro inmutable que vincule archivo → hash → extracción → revisión
   → derivación → consumo.
10. **Sin validación de evidencia como geometría/altura.** `validation` existe, pero
    `geotiff.js` (`geographicBase.detailSeparated=true`) y los reportes PBR dejan explícito que no se
    derivan cunetas, baches ni PBR de una foto; hoy eso es una convención, no una restricción
    estructural del modelo.

### 1.4 Lo que NO se debe inventar

- No hay datos del paquete «Parque Nacional» en este repositorio: **no se citan ni se infieren**.
- No hay recorrido Strava ni track real disponible en el árbol: **no se citan ni se infieren**.
- Los ejemplos JSON de este documento son **genéricos y realistas**, con identificadores y
  coordenadas ficticios; no representan datos del usuario ni del piloto.
- Los tests usan datos `SYNTHETIC TEST DATA` / `fetch` inyectado: son verificación de comportamiento,
  no evidencia de campo.

---

## 2. Principios de separación estricta de tipos de dato

### 2.1 Taxonomía obligatoria `[PROPUESTA]`

Hoy conviven cuatro valores en `PROVENANCE` y un quinto valor áspero (`procedural`) fuera de él. Se
propone **un único enum canónico** con seis valores y significado closed:

| Valor | Definición | Ejemplo | ¿Autoriza geometría/altura? |
| --- | --- | --- | --- |
| `medido` | Valor obtenido por instrumento o sensor con trazabilidad de origen. | Coordenada GPS de un track, elevación de un GeoTIFF con CRS conocido. | Sólo para lo que el sensor mide (eje del track, altura del raster). |
| `observado` | Valor interpretado por una persona o por una imagen; no implica medición instrumental. | «Hay ripio compactado en el km 0,4» revisado en una foto. | No. Autoriza **clase de material**, no forma ni altura. |
| `calculado` | Valor derivado por una operación determinista sobre datos medidos/observados. | Longitud de ruta, pendiente entre dos muestras, selección de raster más fino. | Sí, pero se conserva la expresión y los insumos; es derivado, no medido. |
| `estimado` | Valor aproximado con incertidumbre declarada. | Densidad de vegetación por sector. | No. |
| `procedural` | Valor producido por el generador por regla/relleno, sin evidencia de campo. | Fallback de material, `density` default. | No. Debe quedar marcado como no-evidencia. |
| `desconocido` | No se sabe o no se pudo determinar. | CRS no identificado, canal PBR sin semántica. | No. Nunca se promueve automáticamente. |

**Regla de no promoción (invariante):** ningún pipeline puede elevar `observado → medido`,
`estimado → observado`, ni `procedural/desconocido → cualquiera` sin una acción humana explícita
registrada con autor, fecha y motivo. Hoy esta regla no existe como control estructural `[BRECHA]`.

### 2.2 Reglas de dominio (invariantes del diseño) `[PROPUESTA]`

1. **Foto → geometría/altura: prohibido por defecto.** Una foto sólo puede producir una
   *anotación* (clase de material/vegetación, nota, referencia visual). Nunca vértices, nunca `ele`.
2. **Track GPS → forma transversal: prohibido.** Un track define el **eje** (2D + elevación del
   punto). No define ancho de calzada, cunetas, roderas, peralte ni baches. Esos se mantienen como
   geometría de detalle separada —ya lo dice `geotiff.js:geographicBase.detailSeparated=true`— y
   requieren medición o decisión humana.
3. **Raster → detalle de calzada: prohibido por resolución.** Un DEM de 90 m o un GeoTIFF marcado
   `suitableForRoadDetail=false` no genera detalle sub-métrico; la advertencia debe viajar con el dato.
4. **Etiqueta OSM ≠ medición.** Se reclasifica como `observado` con fuente OSM, o se mantiene con un
   subtipo `fiscalía de datos` dentro de `medido` sólo si el proyecto declara esa política. La opción
   recomendada es `observado` + `source.kind='osm'` `[PROPUESTA]`.
5. **Derivado ≠ original.** Todo valor `calculado` guarda `derivedFrom: [ids]` y la expresión; si un
   insumo cambia, el derivado se invalida y se recalcula, nunca se "reinterpreta".
6. **Un dato, un nivel de confianza; confianza ≠ procedencia.** `confidence` es un número (0..1) con
   reglas de calibración declaradas; no se usa para disfrazar `estimado` de `medido`.
7. **Cada dato tiene fuente citada y fecha de obtención** (`source.kind`, `source.id`, `source.url`,
   `retrievedAt`). Lo que no tiene fuente se marca `desconocido`, no se descarta silenciosamente.

---

## 3. Modelo de datos y contratos JSON

### 3.1 Cambio estructural mínimo `[PROPUESTA]`

Se propone **no romper** el esquema v1: agregar un contenedor `evidence` versionado dentro del
proyecto y un `evidenceIndex[]` de registro inmutable, ambos normalizados por el propio módulo de
evidencia (para que `M.normalizeProject()` no los pierda, hoy `[BRECHA]`).

```jsonc
{
  "schema": "recon-project",
  "version": 1,
  "evidenceSchemaVersion": 2,          // PROPUESTA: versión independiente del sub-esquema
  "evidence": {
    "items": [],                        // catálogo de evidencia cruda y derivada
    "links": [],                        // relaciones dirigidas entre items
    "policy": { "licensePolicy": {}, "provenanceRules": {} }
  },
  "evidenceIndex": [                    // append-only, NO editable por la UI
    { "seq": 1, "at": "...", "actor": "user:lucas", "action": "ingest", "itemId": "ev:..." }
  ]
}
```

> `[EXISTENTE]` hoy: `evidence.reviews[]`, `evidence.materials[]`, `evidence.vegetation[]`,
> `evidence.config.allowedLicenses` (creados por `evidence.js`). `[PROPUESTA]`: `items`, `links`,
> `evidenceIndex`, `evidenceSchemaVersion` y la normalización que los conserva.

### 3.2 Contrato base de un `EvidenceItem` `[PROPUESTA]`

```jsonc
{
  "id": "ev:pnp-0001",                       // estable, no depende del orden de llegada
  "kind": "photo | track | video | frame | raster | observation | derived",
  "mediaType": "image/jpeg | application/gpx+xml | video/mp4 | image/tiff | text/plain | null",
  "provenance": "medido | observado | calculado | estimado | procedural | desconocido",
  "confidence": 0.9,
  "capturedAt": "2026-11-20T10:00:00Z | null",
  "retrievedAt": "2026-11-21T09:00:00Z",
  "actor": "user:lucas | service:commons | service:mapillary | ...",
  "source": {
    "kind": "file-local | commons | panoramax | mapillary | gpx-file | geotiff-file | osm | manual",
    "id": "identificador de la fuente o null",
    "url": "https://... | null",
    "license": "CC BY-SA 4.0 | Mapillary Terms | null",
    "attribution": "texto de atribución",
    "retrievedAt": "2026-11-20"
  },
  "integrity": {
    "sha256": "64 hex | null",              // OBLIGATORIO para archivos locales
    "byteLength": 123456,
    "originalFilename": "DSCN0001.JPG",
    "algorithm": "SHA-256"
  },
  "footprint": {
    "geometry": "Point | LineString | Polygon | null",
    "coordinates": [],                      // WGS84; se conservan decimales originales
    "crs": "EPSG:4326",
    "accuracyMeters": 5,
    "basis": "exif-gps | track-point | raster-georef | manual | null"
  },
  "scope": {
    "sector": { "d0": 0, "d1": 250 },       // distancia sobre el eje; null si aplica a todo
    "layer": "eje | calzada-detalle | base-geografica | material | vegetacion | referencia"
  },
  "constraints": {
    "mayDriveGeometry": false,
    "mayDriveElevation": false,
    "mayDriveMaterial": false,
    "note": "Regla que impide la promoción automática de foto a geometría/altura."
  },
  "claims": [],                            // afirmaciones observadas/calculadas, ver §3.4
  "derivedFrom": [],                       // ids de insumos (sólo para kind='derived')
  "validation": { "state": "not-run | valid | issues", "issues": [] },
  "notes": "texto libre del revisor"
}
```

### 3.3 Contratos por tipo (campos específicos) `[PROPUESTA]`

**Foto con EXIF/GPS** (`kind:'photo'`):
```jsonc
{
  "exif": {
    "present": true,
    "gps": { "lat": -54.6266558, "lon": -67.2432701, "altMeters": 24.5, "accuracyMeters": null },
    "timestamp": "2026-11-20T10:00:00Z",
    "camera": "modelo genérico",
    "orientation": 1,
    "fieldsFound": ["GPSLatitude", "GPSLongitude", "DateTimeOriginal"]
  },
  "visualVerified": false,
  "reviewId": "rev:... | null"
}
```
> `[EXISTENTE]` hoy: `photos[]` con `url`, `provider`, autor/licencia/fecha, `visualVerified`, y
> revisiones con `visualVerifiedRequested/Applied`. `[PROPUESTA]`: `exif`, `integrity`, `footprint`,
> `constraints`.

**Track** (`kind:'track'`, uno por archivo; los puntos van aparte como `derived` si se muestrean):
```jsonc
{
  "format": "gpx | kml | geojson | csv | fit | tcx | gpmf",
  "parser": "Recon.parseGpx | ... | propuesto:fit-parser | propuesto:tcx-parser",
  "points": [{ "lat": -54.62, "lon": -67.24, "ele": 24.1, "time": "..." }],
  "cleaning": { "minPointSpacingMeters": 3, "maxJumpMeters": 300, "dropped": 0 },
  "provenance": "medido",
  "axisOnly": true,
  "note": "El track define el eje; NO la forma transversal de la calzada."
}
```
> `[EXISTENTE]`: GPX/KML/GeoJSON/texto y GPMF en app con limpieza 3 m/300 m. `[PROPUESTA]`: FIT/TCX,
> `axisOnly` como restricción explícita.

**Video / fotograma** (`kind:'video' | 'frame'`):
```jsonc
{
  "videoId": "ev:video-0001 | null",       // para frames
  "frameIndex": 120,
  "frameTimeSeconds": 4.0,
  "extraction": { "method": "seek+decode", "decoder": "propuesto", "deterministic": true },
  "telemetryLink": { "gpmfTimes": true, "offsetSeconds": 0 }
}
```
> `[EXISTENTE]`: telemetría GPMF GPS5/GPS9 en MP4/MOV. `[PROPUESTA]`: extracción de frames, hoy ausente.

**Raster / DEM** (`kind:'raster'`):
```jsonc
{
  "rasterId": "gt-...",                    // [EXISTENTE] id interno FNV-like
  "crs": { "code": "EPSG:32619", "known": true },
  "verticalUnits": { "label": "metre", "known": true },
  "resolutionMeters": 30,
  "nodata": -9999,
  "suitableForRoadDetail": false,
  "layer": "geographic-base",
  "sampleProvenance": "medido"
}
```
> `[EXISTENTE]` todo lo anterior en `geotiff.js`/`dem.js`. `[PROPUESTA]`: `sha256` real del archivo
> (hoy sólo hash interno de 32 bit) y `integrity` completa.

**Observación manual** (`kind:'observation'`):
```jsonc
{
  "observer": "user:lucas",
  "statement": "Ripio compactado en el borde sur del tramo.",
  "sector": { "d0": 100, "d1": 200 },
  "materialClass": "ripio | null",
  "vegetationClass": "lenga | null",
  "provenance": "observado",
  "reviewedPhotoId": "ev:pnp-0001 | null",
  "visualVerified": false
}
```
> `[EXISTENTE]`: revisiones con `approved`, `materialClass`, `vegetationClass`, `sector`, `reviewer`,
> `reviewedAt`. `[PROPUESTA]`: observación como tipo de evidencia de primera clase, con la misma
> trazabilidad que una foto.

### 3.4 Contrato de `claim` (afirmación) `[PROPUESTA]`

Toda conclusión que alimente el generador pasa por un `claim`, nunca directamente por el archivo:

```jsonc
{
  "id": "cl:0007",
  "subject": "material | vegetation | elevation | geometry | notes",
  "value": "ripio",
  "sector": { "d0": 100, "d1": 200 },
  "provenance": "observado",
  "confidence": 0.7,
  "evidenceIds": ["ev:pnp-0001"],
  "rule": "reviewPhoto → deriveMaterials",
  "mayDrive": ["material"],
  "createdAt": "...",
  "validatedBy": "user:lucas | null"
}
```

El puente `reconEngine()` `[EXISTENTE]` consume hoy revisiones/`S.edits` directamente; con este
diseño consumiría **sólo claims validados**, con la restricción `mayDrive` aplicada.

---

## 4. Fotos EXIF/GPS

### 4.1 Estado `[EXISTENTE]` / `[BRECHA]`

- `[EXISTENTE]` Búsqueda real en Commons y Panoramax (`photos.js`); `Mapillary` queda
  `pending-client` y el cliente v4 existe en `networks.js` pero requiere token del usuario.
- `[EXISTENTE]` Revisión con licencia: `CC0`, `CC BY`, `CC BY-SA`, `Public Domain` permitidas;
  `CC BY-NC` y `Mapillary Terms` excluidas por defecto, configurables. Una revisión `approved`
  **no** marca `visualVerified` salvo `true` explícito (verificado en
  `tests/recon_evidence.test.js:75-108`).
- `[EXISTENTE]` `deriveMaterials()` usa archivos reales del preset `ripio_rio_grande` y declara
  `generatedTextures: 0` (test verifica `fs.existsSync` del `presetMaterial`).
- `[BRECHA]` No se extrae EXIF de archivos locales.
- `[BRECHA]` No se calcula SHA-256 del archivo de foto.
- `[BRECHA]` No hay footprint ni accuracy del GPS de la foto.

### 4.2 Diseño propuesto `[PROPUESTA]`

**Flujo:** `archivo local / resultado de API` → `calcular SHA-256 + byteLength` → `leer EXIF
(GPSLatitude/GPSLongitude/DateTimeOriginal/Orientation)` → `crear EvidenceItem(kind:'photo',
provenance del GPS: 'medido' si EXIF con precisión declarada, 'desconocido' si no hay EXIF)` →
`revisión humana (reviewPhoto, licencia, sector, clase)` → `claim(material/vegetación)` →
`reconEngine()`.

**Reglas:**
- GPS de EXIF es `medido` **para la posición de la cámara**; nunca para la altura del terreno en ese
  punto: `altMeters` de EXIF es altura del sensor, no elevación de calzada. Se guarda, pero
  `mayDriveElevation=false` por defecto.
- Sin EXIF: `footprint=null`, `provenance='desconocido'` para ubicación; la foto aún puede servir de
  referencia visual si un humano la asocia a un sector.
- La licencia se resuelve antes de aprobar; si no hay licencia o es `Mapillary Terms` sin
  aceptación explícita, se registra `rejected` con motivo —comportamiento ya existente.
- Hash + autor + licencia + timestamp forman la huella de auditoría; si el mismo SHA-256 aparece con
  distinta licencia, se marca conflicto en `validation`, no se sobrescribe.

---

## 5. Tracks GPX/FIT/TCX

### 5.1 Estado `[EXISTENTE]` / `[BRECHA]`

- `[EXISTENTE]` `formats.js` parsea GPX, KML, GeoJSON y texto; `app.js` importa GPS desde MP4/MOV
  (GPMF GPS5/GPS9) y texto GPX/KML/GeoJSON/CSV, con limpieza de puntos <3 m y saltos >300 m, y
  marca la ruta como `measured`.
- `[EXISTENTE]` Los decimales se conservan y las rutas se separan (`formats.js`).
- `[BRECHA]` No existe soporte FIT ni TCX (`TrainingCenterDatabase`).
- `[BRECHA]` El track se registra como ruta; no hay un `EvidenceItem(kind:'track')` con su propio
  hash, estadísticas de limpieza ni vínculo al claim.
- `[BRECHA]` Nada impide estructuralmente que un track se use para inferir ancho/cunetas.

### 5.2 Diseño propuesto `[PROPUESTA]`

- **Formatos:** mantener GPX/KML/GeoJSON/CSV/GPMF `[EXISTENTE]`; agregar adaptadores **FIT** (SDK o
  parser declarado, con versión y licencia registradas) y **TCX** (XML de Garmin) `[PROPUESTA]`.
- **Normalización común:** todos los formatos convergen al mismo contrato de `track` (§3.3) con
  `points[]`, `cleaning{}` y `format` declarado. Se conserva el archivo original y su SHA-256.
- **Provenance:** `medido` para coordenadas/tiempo del sensor; `ele` del track es `medido` **para el
  punto del track**, con `accuracyMeters` del dispositivo si está disponible; si no, `desconocido`
  en precisión (no se inventa exactitud).
- **Límite transversal:** `axisOnly=true`. El eje alimenta longitud, perfil y sectores; el ancho de
  calzada, cunetas, roderas y peralte requieren `claim` separado con `mayDrive:['geometry']` y
  evidencia de medición o decisión humana. **Un track GPS no define la forma transversal.**
- **Limpieza reproducible:** los umbrales 3 m/300 m pasan a `cleaning{}` y son configurables con
  valor por defecto documentado; cada punto descartado se cuenta, nunca se elimina del archivo original.
- **Sincronización temporal:** para video con GPMF, alinear `frameTimeSeconds` con `time` del track
  mediante `offsetSeconds` explícito; si no hay reloj común, `desconocido`.

---

## 6. Video y fotogramas

### 6.1 Estado `[EXISTENTE]` / `[BRECHA]`

- `[EXISTENTE]` Telemetría GPS embebida en MP4/MOV vía GPMF `GPS5`/`GPS9` en `app.js`.
- `[BRECHA]` No hay extracción de fotogramas ni decoder de video.
- `[BRECHA]` No hay asociación entre un frame y un punto del track más allá del tiempo GPMF disponible.

### 6.2 Diseño propuesto `[PROPUESTA]`

- Registrar el video como `EvidenceItem(kind:'video')` con `sha256`, duración, códec, resolución y
  `telemetryLink` (GPMF sí/no, offset).
- Extraer frames de forma **determinista** (mismo `frameIndex`/`frameTimeSeconds` → mismo frame) y
  guardar cada frame como `kind:'frame'` con `sha256` propio y `derivedFrom:[videoId]`.
- Un frame es **referencia visual**: `mayDriveGeometry=false`, `mayDriveElevation=false`. Igual que
  una foto, puede autorizar un `claim` de material/vegetación tras revisión humana.
- Si el video tiene GPMF, la posición del frame se vincula al punto del track por tiempo; esa posición
  es `medido` para la cámara, con la misma salvedad de altura que en §4.2.
- La extracción se ejecuta bajo demanda y se registra en `evidenceIndex`; el video original nunca se
  modifica ni se descarta.

---

## 7. GeoTIFF / DEM

### 7.1 Estado `[EXISTENTE]` / `[BRECHA]`

- `[EXISTENTE]` `geotiff.js`: CRS conocida/desconocida, unidades horizontales/verticales convertibles
  a metros (pie → metro), resolución en m/píxel, NoData, multi-raster con
  `rasterSelection.policy='finer-resolution-wins'` y desempates por resolución/confianza/id, sin
  depender del orden de llegada. Rechaza adjuntar rasters sin CRS conocida o sin unidades verticales
  convertibles (test `recon_geotiff.test.js`).
- `[EXISTENTE]` `elevation.geographicBase` declara `layer='geographic-base'` y
  `detailSeparated=true`: la elevación del raster es base geográfica; cunetas/roderas/baches son
  geometría de detalle separada y **no se derivan** del raster.
- `[EXISTENTE]` `dem.js`: Open-Meteo/Copernicus GLO-90 a 90 m, resolución declarada, sin disfrazar
  precisión centimétrica.
- `[BRECHA]` `hashId()` es FNV-like de 32 bit para IDs internos; no hay SHA-256 del archivo TIFF.
- `[BRECHA]` `suitableForRoadDetail` se calcula pero no gatinga la derivación de geometría de detalle
  como restricción estructural.

### 7.2 Diseño propuesto `[PROPUESTA]`

- Calcular y guardar `integrity.sha256` del TIFF; mantener `gt-…` sólo como ID interno estable.
- Elevar `suitableForRoadDetail=false` a **restricción**: un raster que no sea apto para detalle no
  puede alimentar claims con `mayDrive:['geometry']` de calzada; sólo `base-geografica`.
- Conservar `rasterSelection` tal cual `[EXISTENTE]` y agregar la lista de idsSuperseded para
  trazabilidad de qué muestra ganó y por qué.
- DEM remoto (90 m) se registra con `source.kind='service:open-meteo'`, `dataset`, `resolutionMeters`
  y `retrievedAt`; nunca se presenta como medición local ni como apto para detalle de calzada.
- Si un CRS no es conocida, el dato permanece `desconocido`/se rechaza el adjunte (comportamiento
  existente) y se ofrece `crsOverride` sólo como decisión humana registrada `[EXISTENTE: crsOverride]`.

---

## 8. Observaciones manuales

### 8.1 Estado `[EXISTENTE]` / `[BRECHA]`

- `[EXISTENTE]` `reviewPhoto()` permite al revisor fijar `materialClass`, `vegetationClass`, `sector`,
  `notes`, `reviewer`, `reviewedAt` y `approved`; `visualVerified` sólo con `true` explícito.
- `[EXISTENTE]` Las clases de vegetación distinguen `identified` (especie del catálogo `OB_SPECIES`),
  `estimated` (cobertura sin especie) y `procedural` (fallback), con notas honestas
  (`density`/`patchiness` son parámetros de distribución, no datos medidos).
- `[BRECHA]` La observación manual existe como "revisión", no como `EvidenceItem` independiente; no
  puede existir sin una foto asociada.
- `[BRECHA]` `procedural` no pertenece al enum canónico `PROVENANCE`.

### 8.2 Diseño propuesto `[PROPUESTA]`

- Crear `kind:'observation'` de primera clase, con o sin foto, con `observer`, `statement`, `sector`
  y `provenance='observado'`.
- Toda observación que se convierta en regla de generación debe pasar por un `claim` con
  `validatedBy` no nulo; si falta validación, el generador usa el fallback `procedural` y lo declara.
- Unificar `procedural` dentro del enum canónico (§2.1) y mantener la distinción ya existente
  `identified/estimated/procedural` de vegetación como *subtipo*, no como procedencia paralela.
- Reglas OSM: las etiquetas de `assist.js` reclasificadas de `measured` a `observado` con
  `source.kind='osm'` `[PROPUESTA]`; si se decide conservarlas como `medido`, debe hacerse mediante
  política declarada en `evidence.policy`, no por valor hardcoded.

---

## 9. Flujo de evidencia y trazabilidad

### 9.1 Flujo completo propuesto `[PROPUESTA]`

```
[Ingesta]
  archivo/API ──► SHA-256 + byteLength ──► parsers (photo EXIF / track / video / raster / manual)
                                             │
                                             ▼
                                     EvidenceItem (provenance, confidence, footprint,
                                                   source, constraints, integrity)
                                             │
[Curaduría]                                  ▼
  revisión humana (licencia, sector, clase, visualVerified) ──► evidenceIndex (append-only)
                                             │
[Derivación]                                 ▼
  claim (subject, value, sector, mayDrive, evidenceIds, validatedBy)
                                             │
[Consumo]                                    ▼
  reconEngine() ──► S.edits / pisoPreset / density ──► core.js / editor3d.js
                                             │
[Persistencia]                               ▼
  .pista.json + evidence[] + evidenceIndex[]  ( autosave local sin binarios )
```

**Nota:** el último tramo `reconEngine() → S.edits` ya existe `[EXISTENTE]`; `core.js` y
`editor3d.js` **no consumen evidencia directamente** hoy y no deberían hacerlo: el puente permanece
en `app.js` `[EXISTENTE]`.

### 9.2 Cadena de custodia `[PROPUESTA]`

- `evidenceIndex[]` es **append-only** y registra `seq, at, actor, action, itemId, previousSeqHash`.
- Cada transición (ingesta, extracción, revisión, derivación, validación, descarte) crea una entrada;
  nada se sobrescribe. `undo` de `assist.js` `[EXISTENTE]` crea una entrada nueva de tipo `revert`,
  nunca borra la anterior.
- Hash de integridad del archivo original + hash encadenado del índice permiten detectar
  modificación posterior sin confiar en la UI.
- El binario **no** viaja en el `.pista.json` `[EXISTENTE]`: se guarda la referencia, el hash y los
  metadatos; el archivo queda en disco del usuario.

### 9.3 Trazabilidad de una conclusión `[PROPUESTA]`

Dado un claim `cl:0007`, se debe poder responder:
1. ¿Qué evidencia lo origina? → `evidenceIds[]`.
2. ¿Qué archivo y qué hash? → `EvidenceItem.integrity.sha256`.
3. ¿Quién lo revisó y cuándo? → `actor`/`reviewer`/`reviewedAt` en `evidenceIndex`.
4. ¿Qué regla lo derivó? → `rule`.
5. ¿Qué nivel de confianza y por qué? → `provenance` + `confidence` calibrados.
6. ¿Puede mover geometría/altura? → `mayDrive` + `constraints` del ítem.
7. ¿Fue validado para producción? → `validatedBy` + `validation.state`.

### 9.4 Separación de planos (garantía estructural) `[PROPUESTA]`

| Plano | Quién lo escribe | Quién lo lee | Regla |
| --- | --- | --- | --- |
| Evidencia cruda | Ingesta | Curaduría | Inmutable; sólo hash/metadatos. |
| Curaduría / revisión | Humano | Derivación | Registrada, reversible, nunca automática. |
| Claims | Reglas deterministas | `reconEngine()` | Sólo claims con `validatedBy` llegan al generador. |
| Geometría del generador | `core.js` | `editor3d.js` | No conoce records de evidencia; recibe parámetros ya traducidos. |
| Detalle de calzada | Medición/decisión humana | `core.js` | Nunca se deriva de foto, track ni DEM grueso. |

---

## 10. Plan por fases P0–P4, brechas, riesgos y criterios de aceptación

> Todas las fases son **`[PROPUESTA]`**. Ninguna está autorizada para iniciarse sin aprobación
> explícita. No se ejecutan migraciones sobre proyectos existentes: se agrega un adaptador de
> lectura que normaliza v1 → v2 en memoria y opcionalmente reescribe bajo confirmación del usuario.

### P0 — Cimientos de trazabilidad (sin cambiar comportamiento visible)
- Definir `evidenceSchemaVersion=2` y el contrato `EvidenceItem`/`claim` (§3).
- Agregar normalización que **conserva** `evidence` en `M.normalizeProject()` (cierra la brecha §1.3.1).
- Calcular SHA-256 y `byteLength` en toda ingesta de archivo local (foto, track, raster, video).
- Extender el enum canónico con `calculado`, `procedural`, `desconocido` y reglas de no-promoción.
- **Criterio de aceptación:** un proyecto v1 con `evidence.reviews[]` sobrevive a guardar/cargar sin
  perder revisiones; todo archivo ingestado tiene `sha256` de 64 hex; tests nuevos sin datos reales.
- **Riesgo:** romper la persistencia legada. Mitigación: normalización en memoria + tests de roundtrip.

### P1 — Fotos y observaciones con EXIF
- Extraer EXIF/GPS local; crear `kind:'photo'` y `kind:'observation'`.
- Vincular `reviewPhoto()` a `claim` con `mayDrive:['material','vegetacion']` y
  `mayDriveGeometry=false`, `mayDriveElevation=false`.
- Clasificar etiquetas OSM como `observado` con `source.kind='osm'`.
- **Criterio:** una foto con EXIF produce posición de cámara `medido` y **ningún** claim de altura ni
  geometría; una revisión `approved` sigue sin marcar `visualVerified` salvo `true` explícito.
- **Riesgo:** sobreestimar precisión EXIF. Mitigación: `accuracyMeters=null` cuando no se declara.

### P2 — Tracks GPX/FIT/TCX y video
- Adaptadores FIT y TCX; `cleaning{}` reproducible; `axisOnly=true`.
- Extracción determinista de frames; vínculo temporal con GPMF.
- **Criterio:** FIT y TCX normalizan al mismo contrato que GPX; un track nunca habilita
  `mayDrive:['geometry']` transversal; un frame se comporta como foto (sin geometría/altura).
- **Riesgo:** dependencias externas (SDK FIT). Mitigación: declarar versión/licencia; si no hay
  dependencia aprobada, el formato queda `desconocido` con mensaje explícito, nunca simulado.

### P3 — GeoTIFF/DEM como base geográfica con gating
- SHA-256 del TIFF; `suitableForRoadDetail` como restricción dura; `superseded` explicitable.
- **Criterio:** un raster no apto para detalle no puede alimentar claims de geometría de calzada;
  se preserva el comportamiento `finer-resolution-wins` y el rechazo de CRS desconocida.
- **Riesgo:** regresión en multi-raster. Mitigación: reutilizar tests existentes
  (`recon_geotiff.test.js`, `phase21_geotiff_multi.test.js`, `phase21_browser_provenance.test.js`).

### P4 — End-to-end, validación y documentación
- `evidenceIndex` encadenado, panel de trazabilidad (sin exponer binarios), criterios de validación.
- Auditoría de que `core.js`/`editor3d.js` siguen sin consumir evidencia directamente.
- **Criterio:** se puede reconstruir, desde un parámetro del generador, la cadena completa hasta el
  archivo y el revisor; `validation` marca `issues` en cualquier promoción prohibida.
- **Riesgo:** alcance excesivo de UI. Mitigación: mantener el puente en `app.js`, no tocar el motor.

### 10.1 Brechas priorizadas (resumen)

| Prioridad | Brecha | Fase |
| --- | --- | --- |
| Alta | `evidence` se pierde en `normalizeProject()` | P0 |
| Alta | Sin SHA-256 de archivos de evidencia | P0 |
| Alta | Enum incompleto (`calculado`/`procedural`/`desconocido`) y `procedural` fora del enum | P0 |
| Alta | OSM etiquetado `measured` sin declaración | P1 |
| Media | Sin EXIF local | P1 |
| Media | Sin observación manual de primera clase | P1 |
| Media | Sin FIT/TCX | P2 |
| Media | Sin frames de video | P2 |
| Media | `suitableForRoadDetail` no gatinga derivación | P3 |
| Baja | Panel de trazabilidad | P4 |

### 10.2 Fuera de alcance de esta propuesta

- No migrar ni borrar proyectos `.pista.json` existentes.
- No generar texturas, normales, AO ni mapas PBR desde fotos (regla ya existente
  `TEXTURE_DERIVATION='none-reviewed-assignment'`).
- No convertir DEM de 90 m en detalle de calzada.
- No agregar datos del paquete Parque Nacional ni del recorrido Strava: no están en el repositorio.
- No modificar `src/`, `index.html`, `version.json`, tests ni docs existentes sin aprobación.
- No hacer commits, push ni releases.

### 10.3 Aprobación requerida

Esta propuesta queda **pendiente de aprobación explícita**. Recién después de aceptada se podrá
empezar a programar, y se hará fase por fase, empezando por P0.

---

## Cierre: inspeccionado, verificado y pendiente

**Inspeccionado**
- Núcleo `src/recon/` completo: `model.js`, `evidence.js`, `photos.js`, `formats.js`, `geotiff.js`,
  `dem.js`, `networks.js`, `assist.js`, `ao_diagnostic.js`.
- `src/app.js` (búsquedas dirigidas sobre un archivo grande), `src/core.js`, `src/editor3d.js`,
  `src/template.html`, `build.py`, `README.md`.
- Tests: `recon_evidence.test.js`, `recon_geotiff.test.js`, `phase21_browser_provenance.test.js`,
  y cabeceras de los demás tests.
- Documentación: `arquitectura-reconstruccion.md`, `REAL_STAGE_RECONSTRUCTION_PHASE_2.md`,
  `RECONSTRUCTION_PHASE_2_1_REPORT.md`, `PBR_PHASE_2_1_REPORT.md`, `POST_IMPLEMENTATION_AUDIT.md`.

**Verificado por lectura de código/tests (sin ejecutar tests ni build)**
- `git status --short --branch` → rama `integration/phase-2-final`, sin archivos modificados al
  iniciar; base `601473e`.
- Capacidades `[EXISTENTE]` y brechas `[BRECHA]` listadas en §1.2 y §1.3, contrastadas con el código.
- Fotos de Commons/Panoramax reales; Mapillary `pending-client` sin simulación.
- Sin hash criptográfico de evidencia; sin EXIF local; sin FIT/TCX; sin extracción de frames.
- `evidence` se descarta en `M.normalizeProject()` y se conserva sólo con
  `normalizeProjectWithEvidence()`.
- `reconEngine()` es el único puente; `core.js`/`editor3d.js` no consumen evidencia.
- No se modificó ningún archivo; este documento es el único artefacto nuevo.

**Pendiente**
- Aprobación explícita para comenzar P0.
- No se ejecutaron tests ni build (para no generar artefactos ni tocar `index.html`/`version.json`).
- No se validó ningún dato del paquete Parque Nacional ni del recorrido Strava: no están en el repo.
- No se hizo commit, push, migración ni cambio de proyectos existentes.
- Opcional, si se autoriza más adelante: ejecutar la suite de tests en un worktree temporal limpio
  para confirmar los hallazgos de comportamiento antes de implementar P0.
