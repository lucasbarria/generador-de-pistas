# Plan de implementación P0 — Fase 2.2 (preparación, sin código)

> **Estado:** plan técnico. **No se programó nada.**
> **Fecha:** 2026-11-21. **Rama:** `integration/phase-2-final`. **Base:** `601473e`.
> **Documento analizado:** `docs/PHASE_2_2_EVIDENCE_ARCHITECTURE_PROPOSAL.md`.
>
> **Restricción operativa:** no modificar código, `index.html`, `version.json`, configuraciones,
> proyectos existentes; no hacer commits ni push; no ejecutar tests que escriban artefactos en el
> árbol de trabajo. Todo lo aquí descrito es **`[PROPUESTA]`** y requiere aprobación explícita.

---

## 0. Resumen ejecutivo

1. **El conjunto mínimo de P0 toca 4 archivos fuente y agrega 1 archivo de tests.** No requiere
   cambios en `build.py`, `index.html`, `version.json`, `template.html` ni `config/`.
2. **Corrección importante al informe original:** el ciclo guardar/cargar de la app **ya conserva**
   `evidence`, porque `projectState()` y `loadProject()` llaman a
   `Recon.normalizeProjectWithEvidence()`. La brecha real está en `M.normalizeProject()` *aislado*.
   El informe lo presentó como pérdida a nivel de aplicación.
3. **Corrección importante al informe original:** la clasificación OSM como `measured` está en
   **`src/app.js:reconAssistSources()` (línea 6304)** y también en
   **`src/recon/assist.js:evidenceOf()` (línea 110) y `ruleVegetation()` (línea 222)**. El informe
   sólo señaló `assist.js`.
4. **Corrección de identificadores:** la taxonomía debe usar los identificadores en inglés que el
   usuario especificó — `measured`, `observed`, `calculated`, `estimated`, `procedural`, `unknown` —
   con etiquetas en español. El informe usó palabras españolas como si fueran valores del enum.
5. **SHA-256 en P0 significa "hash de archivos locales con bytes disponibles"**, no de fotos
   remotas: ésas no tienen bytes en el cliente y `sha256` debe quedar `null` con motivo declarado.
6. **Riesgo técnico principal:** `crypto.subtle` puede no estar disponible en todos los contextos;
   el helper debe ser inyectable y degradar a `status:'unavailable'`, nunca inventar un hash.
7. **Compatibilidad:** no se sube `VERSION` (sigue en 1). Se agrega un campo escalar
   `evidenceSchemaVersion` separado, preservado explícitamente en la normalización. No hay
   migración ni reescritura de `.pista.json`.

---

## 1. Metodología de esta revisión

Se releó el informe completo (658 líneas) y se contrastó cada afirmación con:
- `src/recon/model.js` (especialmente `PROVENANCE`, `DEFAULT_CONFIDENCE`, `normalizePoint`,
  `normalizeProject`, `blankProject`, `addPhoto`, `syncRouteFromLegacy`).
- `src/recon/evidence.js` (`ensureEvidence`, `reviewPhoto`, `VEGETATION_PROVENANCE`,
  `normalizeEvidence`, `normalizeProjectWithEvidence`, `validateEvidence`, `summaryEvidence`).
- `src/recon/assist.js` (`EVIDENCE_TYPES`, `CONFIDENCE`, `evidenceOf`, `ruleVegetation`,
  `confidenceOf`).
- `src/app.js` (`projectState`, `loadProject`, `#saveProj`, `#openProj`, `saveAutoNow`,
  `#gpsFile.onchange`, `#reconTif.onchange`, `#reconPhotos.onclick`, `reconAssistSources`).
- `build.py` (`RECON_ORDER` y su validación de "missing or extra").
- Tests existentes: `recon_hito1.test.js`, `recon_evidence.test.js`, `recon_geotiff.test.js`,
  `recon_assist.test.js`, `phase21_build.test.js`, `phase21_browser_provenance.test.js`.

No se ejecutaron tests ni build. No se modificó ningún archivo fuente.

---

## 2. Contraste informe ↔ código real

| Id | Afirmación del informe | Resultado del contraste | Corrección / consecuencia para P0 |
| --- | --- | --- | --- |
| **C1** | «`evidence` se pierde en `normalizeProject()`» (§1.3.1, §10 P0) | **Parcialmente cierto.** `M.normalizeProject()` (líneas 207-257) efectivamente no copia `raw.evidence`. Pero `app.js:5930` (`projectState`) y `app.js:5937` (`loadProject`) usan `Recon.normalizeProjectWithEvidence()`, que sí la restaura (evidence.js:810-815). | Reformular: brecha a nivel de **función modelo**, no del ciclo de la app. P0 la cierra de todos modos, con test de regresión. |
| **C2** | «OSM etiquetado `measured` por `assist.js`» (§1.3.8, §10.1) | **Incompleto.** El valor se origina en `app.js:6304` (`reconAssistSources`). `assist.js` lo propaga en `evidenceOf()` línea 110 (`raw==='osm' → measured`) y en `ruleVegetation()` línea 222 (fallback `'measured'` para pool `osm`). | P0 debe tocar **los tres sitios**. El informe omitió `app.js`. |
| **C3** | Enum propuesto con valores `medido/observado/calculado/...` (§2.1) | **Inconsistente.** El código usa identificadores ingleses; el usuario pidió explícitamente `measured, observed, calculated, estimated, procedural, unknown`. | Usar identificadores ingleses + `PROVENANCE_LABEL` en español. `generated` se conserva como alias legacy. |
| **C4** | «Agregar `items`, `links`, `evidenceIndex` al proyecto» (§3.1) | `normalizeEvidence()` (evidence.js:779-804) **descarta cualquier campo no listado**: sólo conserva `config`, `reviews`, `materials`, `vegetation`, `materialsMeta`, `vegetationMeta`, `updatedAt`, `osmFeatures`, `catalog`. | Si P0 agregara esos campos sin tocar `normalizeEvidence()`, desaparecerían en cada guardado. Decisión: **no introducirlos en P0**; sólo reservar el campo escalar `evidenceSchemaVersion` y preservarlo. |
| **C5** | «Helper de hash» sin ubicación definida (§10 P0) | `build.py:28-36` falla si existe un `.js` nuevo en `src/recon/` no declarado en `RECON_ORDER`. Modificar `build.py` implicaría tocar configuración, prohibido. | El helper va **dentro de `model.js`** (ya es el primero del orden). No se crea archivo nuevo en `src/recon/`. |
| **C6** | P0 del informe incluye «definir contrato `EvidenceItem`/`claim`» (§10) | Es un contrato de datos nuevo, no un cierre de brecha. Requiere validación y consumidor. | Diferir `items[]`, `links[]`, `claim` a P1. P0 = cimientos + hashes + semántica, sin estructuras nuevas pobladas. |
| **C7** | «OSM → P1» (§10.1) | El usuario pidió analizar OSM **específicamente para P0**. El cambio es de tres literales, sin esquema nuevo. | Subir a P0 la corrección de clasificación **sola**; dejar fuera recalibración de severidad. |
| **C8** | No se menciona dependencia con `assist.js` al ampliar taxonomía | `assist.js:8` (`EVIDENCE_TYPES`) y `assist.js:25` (`CONFIDENCE`) no tienen `calculated/procedural/unknown`; `evidenceOf()` línea 113 degrada a `estimated` lo que no conoce. `confidenceOf()` línea 364 usa `CONFIDENCE[e.type]`. | P0 debe actualizar esos tres puntos o los nuevos valores se degradarían silenciosamente. |
| **C9** | No se menciona dependencia con `DEFAULT_CONFIDENCE` | `model.js:147` y `:245` hacen `DEFAULT_CONFIDENCE[provenance]`; si se agrega un valor sin entrada, la confianza queda `undefined`/`NaN`. | P0 debe agregar entradas para los tres valores nuevos antes de usarlos. |
| **C10** | «Calcular SHA-256 y byteLength en toda ingesta de archivo local (foto, track, raster, video)» (§10 P0) | En `S.recon.photos[]` las fotos vienen de APIs (photos.js:74,104; networks.js:368); no hay bytes locales. El único archivo local de fotos es `#refFile` (app.js:1454), que pertenece al flujo legado `REFS`, no a evidencia. | Precisar: P0 hashea **GPS y GeoTIFF**; fotos remotas quedan `sha256:null` con `status:'remote-unhashed'`; video/frames siguen fuera. |
| **C11** | «Sin cadena de custodia unificada» (§1.3.9) | Correcto. `changes[]` existe (model.js:201-205) pero no es inmutable ni enlaza hash → revisión → derivación. | Confirmado; `evidenceIndex[]` sigue fuera de P0 (P4 según el propio informe). |
| **C12** | `hashId()` FNV-like, `build.py` SHA-1 del HTML | Confirmado (geotiff.js:53-58; build.py:78). Ninguno es hash de evidencia. | Sin cambio en P0. No confundir con `integrity.sha256`. |

**Conclusión del contraste:** el informe es correcto en el diagnóstico general, pero necesita las
doce precisiones anteriores. No se modifica el informe; se documentan aquí.

---

## 3. Conjunto mínimo de cambios para P0

### 3.1 Alcance recomendado (P0-mínimo)

| # | Cambio | Archivo | Naturaleza |
| --- | --- | --- | --- |
| 1 | Ampliar enum de procedencia con `calculated`, `procedural`, `unknown`; mantener `generated` como alias; agregar etiquetas y confianzas por defecto. | `src/recon/model.js` | Aditivo |
| 2 | Preservar `evidence` y `evidenceSchemaVersion` en `normalizeProject()`. | `src/recon/model.js` | Aditivo / cierra brecha C1 |
| 3 | Helper `sha256Bytes(bytes, subtle)` inyectable, sin dependencias nuevas. | `src/recon/model.js` | Aditivo |
| 4 | Aceptar los nuevos valores en normalización/validación/resumen de evidencia; alinear `procedural` con el enum canónico. | `src/recon/evidence.js` | Aditivo |
| 5 | Aceptar los nuevos tipos en `EVIDENCE_TYPES`/`CONFIDENCE`/`evidenceOf`; OSM → `observed`. | `src/recon/assist.js` | Corrección semántica |
| 6 | Clasificar OSM como `observed` en `reconAssistSources()`. | `src/app.js` | Corrección semántica |
| 7 | Adjuntar `integrity` (SHA-256 real o `null` con motivo) en ingesta GPS, GeoTIFF y fotos remotas. | `src/app.js` | Aditivo, sin esquema nuevo |
| 8 | Tests nuevos de regresión y taxonomía; suite existente sin cambios. | `tests/phase22_p0.test.js` (nuevo) | Verificación |

**Total:** 4 archivos fuente modificados + 1 archivo de tests nuevo. Sin `build.py`.

### 3.2 Decisiones de diseño que mantienen el alcance chico

- **No subir `VERSION`.** Sigue en `1`. `evidenceSchemaVersion=2` es un campo escalar distinto;
  `normalizeProject()` ya rechaza `version > VERSION`, y cambiar eso añadiría un caso de
  compatibilidad innecesario.
- **No agregar `evidence` a `blankProject()`.** `ensureEvidence()` ya la crea de forma perezosa;
  agregarla cambiaría la forma serializada de todos los proyectos nuevos. Se preserva sólo cuando
  el archivo ya la trae.
- **No crear `items[]`, `links[]`, `evidenceIndex[]` ni `claim` en P0** (ver C4/C6). El hash se
  guarda donde ya hay contenedores/clonación: `route.source`, `elevation.rasters[].meta` y
  `photos[]`.
- **No modificar `geotiff.js`.** El hash se calcula en `app.js` y se asigna a `imported.meta` antes
  de `attachRaster()`, que ya clona `meta` completo (geotiff.js:488, 520-522).
- **No crear archivos en `src/recon/`** (ver C5).

---

## 4. Análisis de los cinco focos exigidos

### 4.1 Persistencia de `evidence` y ciclo guardar/cargar

**Flujo real verificado:**

```
S.recon (memoria)
  └─ projectState()              app.js:5930 → Recon.normalizeProjectWithEvidence(S.recon)
       └─ normalizeProjectWithEvidence() evidence.js:810 → model.normalizeProject(raw)
                                                          + p.evidence = normalizeEvidence(raw.evidence)
       └─ JSON.stringify(st)      app.js:6432 → descarga .pista.json
       └─ saveAutoNow()           app.js:6443 → localStorage['generador-pistas-auto']

.pista.json
  └─ #openProj.onchange           app.js:6436 → JSON.parse(await f.text())
       └─ loadProject()           app.js:5937 → Recon.normalizeProjectWithEvidence(st.recon)
  └─ recuperación automática      app.js:6452-6456 → loadProject(prev) (mismo normalizador)
```

**Conclusión:** el ciclo de la app ya es seguro para `evidence.reviews[]` (confirmado además por
`tests/recon_evidence.test.js:220-242`). La corrección C1 es necesaria para que
`M.normalizeProject()` dejado solo —por ejemplo en un script o un futuro consumidor— no pierda el
bloque.

**Riesgo identificado (C4):** `normalizeEvidence()` es una *lista blanca*. Cualquier campo nuevo
que P0 quiera persistir debe agregarse explícitamente allí o se perderá en el próximo guardado.
Como P0 sólo agrega el escalar `evidenceSchemaVersion` (nivel proyecto, no nivel `evidence`), el
cambio va en `normalizeProject()`; si se decide guardarlo dentro de `evidence`, entonces sí hay que
tocar `normalizeEvidence()`.

**Recomendación:** guardar `evidenceSchemaVersion` a nivel proyecto (`p.evidenceSchemaVersion`) y
no dentro de `evidence`, para minimizar superficie.

### 4.2 Taxonomía de procedencia

**Estado actual:**
- `model.js:9-14`: `measured`, `observed`, `estimated`, `generated`.
- `model.js:23-28`: confianzas `0.9 / 0.7 / 0.35 / 0.15`.
- `model.js:135,155,244`: validación `Object.values(PROVENANCE).includes(...)` con default a
  `estimated` / `observed` / `measured`. **Agregar valores al enum los vuelve aceptados** en esos
  puntos: hay que decidir si eso es deseado (sí, para `calculated`/`procedural`/`unknown`).
- `evidence.js:134`: `VEGETATION_PROVENANCE.procedural = 'procedural'` (fuera del enum hoy).
- `evidence.js:451,515,867` y `:460,672,682`: usos de `procedural`/`generated`.
- `assist.js:8,25,110-113,364`: enum, confianza y mapeo propios.

**Propuesta P0:**

| Identificador | Etiqueta | Confianza por defecto | Regla |
| --- | --- | --- | --- |
| `measured` | Medido / fuente geográfica | 0.9 | Sin cambios |
| `observed` | Observado en imagen o revisión | 0.7 | Sin cambios |
| `calculated` | Calculado (derivado determinista) | 0.6 (propuesto, política) | Debe conservar insumos; **no** se auto-promueve a `measured`. |
| `estimated` | Estimado | 0.35 | Sin cambios |
| `procedural` | Procedural (fallback del generador) | 0.15 | Igual que `generated` hoy; pasa a ser valor canónico. |
| `unknown` | Desconocido | 0.0 (propuesto: "sin confianza") | Nunca se promueve automáticamente. |
| `generated` | *legacy* | 0.15 | Se mantiene como alias; no se usa en datos nuevos. |

**Invariantes que P0 puede garantizar sin estructuras nuevas:**
1. `reviewPhoto()` sigue emitiendo `PROVENANCE.OBSERVED` y nunca `measured` (evidence.js:382).
2. `materialProvenance` sigue limitado a `observed|estimated` (evidence.js:374-375).
3. El fallback procedural se declara con `provenance:'procedural'` y `generatedTextures:0`
   (evidence.js:436-460) — ahora dentro del enum canónico.
4. `assist.js` no degrada `calculated`/`procedural`/`unknown` a `estimated` (corrección C8).
5. La foto sigue sin autorizar geometría ni altura: ninguno de estos cambios toca `constraints`
   ni el puente `reconEngine()`.

### 4.3 Corrección de la clasificación de datos OSM

**Sitios exactos (corrección C2):**

| Archivo / línea | Código actual | Cambio propuesto |
| --- | --- | --- |
| `src/app.js:6304` (`reconAssistSources`) | `..., provenance: 'measured' }` para cada `osmFeatures[]` | `..., provenance: 'observed', sourceKind: 'osm' }` |
| `src/recon/assist.js:110` (`evidenceOf`) | `raw === 'osm' → 'measured'` | `raw === 'osm' → 'observed'` |
| `src/recon/assist.js:222` (`ruleVegetation`) | fallback `'measured'` para pool `osm` | fallback `'observed'` para pool `osm` |

**Justificación:** una etiqueta OSM es una observación de una base de datos colaborativa; no es una
medición instrumental. Llamarla `measured` induce a `confidenceOf()` a sumar 0.9 por esa cita.

**Límite del cambio:** **no** se toca la severidad `item.pool === 'osm' ? 'high' : 'medium'` de
`assist.js:220`, ni la política de licencias, ni `reconCoverFromTags()`. Cambiar la severidad es una
decisión de reglas de negocio y queda fuera de P0.

**Efecto esperado (a verificar con tests, no asumido):** el tipo de evidencia citada en los issues
de `vegetation-mismatch` pasa de `measured` a `observed`; la severidad permanece `high`.

### 4.4 Hash SHA-256 de archivos de evidencia

**Estado:** no hay implementación de SHA-256 en `src/` (búsqueda confirmada). Sólo `build.py`
usa `hashlib.sha1` para el HTML.

**Diseño propuesto (helper en `model.js`, sin archivos nuevos):**

```js
// Firma propuesta; NO implementada.
// bytes: ArrayBuffer | Uint8Array
// subtle: objeto Web Crypto inyectable (root.crypto.subtle en navegador,
//         require('node:crypto').webcrypto.subtle en tests)
// Devuelve { sha256, byteLength, algorithm, status } — nunca lanza por falta de crypto.
sha256Bytes(bytes, subtle) → Promise<{ sha256: string|null, byteLength: number,
                                       algorithm: 'SHA-256', status: 'ok'|'unavailable' }>
```

- Si `subtle` no está disponible: `sha256:null`, `status:'unavailable'`. **Nunca** se inventa ni se
  rellena con ceros.
- `sha256` es siempre 64 caracteres hexadecimales en minúsculas cuando `status==='ok'`.
- `byteLength` se calcula de los bytes reales leídos.

**Puntos de ingesta (todos en `app.js`):**

| Ingesta | Handler | Acción propuesta | Dónde se guarda |
| --- | --- | --- | --- |
| GPS (GPX/KML/GeoJSON/CSV/MP4) | `#gpsFile.onchange` (≈5640-5685) | `const integrity = await Recon.sha256Bytes(await file.arrayBuffer(), root.crypto?.subtle)`; pasar `integrity` dentro del `source` de `Recon.setRoute(..., source)` (≈5680). | `S.recon.route.source.integrity` — `normalizeProject()` ya clona `route.source` (línea 228). |
| GeoTIFF local | `#reconTif.onchange` (≈6144-6170) | Calcular sobre `f`; asignar `imported.meta.integrity = integrity` **antes** de `Recon.attachRaster(...)` (≈6154). | `S.recon.elevation.rasters[].integrity` — `attachRaster` clona `meta` (geotiff.js:488) y `normalizeProject` clona `rasters` (línea 248). |
| Fotos de Commons/Panoramax/Mapillary | `#reconPhotos.onclick` (≈6037-6044), Mapillary (≈6227) | No hay bytes locales: pasar `integrity: { sha256:null, status:'remote-unhashed', sourceUrl: f.url }` a `Recon.addPhoto`. | `S.recon.photos[].integrity` — `addPhoto` clona el objeto (model.js:191) y `normalizeProject` clona `photos` (línea 253). |

**Notas:**
- `#refFile` (app.js:1454) pertenece al flujo legado `REFS`, no a `S.recon`; queda fuera.
- El video GPMF se lee por slices (`readSlice`, app.js:5538); hashear el archivo completo en P0
  implicaría leerlo dos veces. Queda para P2 junto con la extracción de frames.
- Las firmas de hash pasan por `JSON.stringify` sin binarios: se guarda sólo metadato.

### 4.5 Compatibilidad con proyectos existentes

| Caso | Comportamiento hoy | Comportamiento propuesto | Test |
| --- | --- | --- | --- |
| `.pista.json` anterior a Fase 2 (sin `st.recon`) | `loadProject()` crea `blankProject()` y llama a `syncRouteFromLegacy()` (app.js:5969-5970). | Idéntico. | Regresión existente `recon_hito1.test.js:89-101`. |
| Proyecto Fase 2 con `st.recon` y `evidence.reviews[]` | `normalizeProjectWithEvidence()` conserva las revisiones. | Idéntico + `normalizeProject()` aislado también las conserva. | T1,T2 |
| Proyecto Fase 2 sin `evidence` | `normalizeEvidence(undefined)` produce contenedores vacíos. | Idéntico. | T3 |
| Proyecto con `version: 1` | Aceptado. | Aceptado; `VERSION` no cambia. | T3 |
| Proyecto con `version: 2` (manual) | Rechazado por `normalizeProject()` línea 210. | Igual; se documenta que `evidenceSchemaVersion` es independiente. | T3 (assert de rechazo) |
| Proyecto con `provenance:'generated'` en muestras/materiales | Aceptado; `DEFAULT_CONFIDENCE.generated` existe. | Seguir aceptado como alias; no se reescriben archivos. | T4 |
| Proyecto con `source.integrity` ausente | No existe hoy. | Se tolera `undefined`; no se exige hash retroactivo. | T8 |

**Regla de compatibility:** ningún proyecto existente se reescribe, se migra ni se invalida. P0 es
puramente aditivo en lectura y escritura.

---

## 5. Archivos y funciones exactos a modificar

| Archivo | Función / símbolo | Líneas aprox. | Cambio |
| --- | --- | --- | --- |
| `src/recon/model.js` | `PROVENANCE`, `PROVENANCE_LABEL`, `DEFAULT_CONFIDENCE` | 9-28 | Agregar `CALCULATED`, `PROCEDURAL`, `UNKNOWN`, etiquetas y confianzas; conservar `GENERATED`. |
| `src/recon/model.js` | `normalizeProject` | 207-257 | Copiar `raw.evidence` (clone) y `raw.evidenceSchemaVersion` cuando existan. |
| `src/recon/model.js` | `api` (exportación) | 347-352 | Exportar `EVIDENCE_SCHEMA_VERSION` y `sha256Bytes`. |
| `src/recon/model.js` | helper nuevo `sha256Bytes` | junto a `clone`/`num` | Hash inyectable; sin dependencias. |
| `src/recon/evidence.js` | `VEGETATION_PROVENANCE` | 132-135 | `procedural: PROVENANCE.PROCEDURAL` (si existe; si no, literal documentado). |
| `src/recon/evidence.js` | `fallbackMaterialAssignment` / derivación | 436-460, 659-682 | Usar el valor canónico `procedural`; mantener `generatedTextures:0`. |
| `src/recon/evidence.js` | `validateEvidence` | 823-880 | Aceptar `procedural` y `generated`; no marcar `unknown` como error. |
| `src/recon/evidence.js` | `summaryEvidence` (`byProvenance`) | 888 | Inicializar también `measured`, `calculated`, `unknown` para no perder conteos. |
| `src/recon/assist.js` | `EVIDENCE_TYPES`, `CONFIDENCE` | 8, 25 | Agregar `calculated`, `procedural`, `unknown` con sus confianzas. |
| `src/recon/assist.js` | `evidenceOf` | 106-115 | OSM → `observed`; mapear los nuevos valores; `generated` → `procedural`. |
| `src/recon/assist.js` | `ruleVegetation` | 220-222 | Fallback del pool `osm` → `observed` (severidad intacta). |
| `src/app.js` | `#gpsFile.onchange` | 5640-5685 | Calcular integridad y pasarla en `source` de `setRoute`. |
| `src/app.js` | `#reconTif.onchange` | 6144-6170 | Calcular integridad y asignarla a `imported.meta` antes de `attachRaster`. |
| `src/app.js` | `#reconPhotos.onclick` y handler Mapillary | 6037-6044, 6227 | Marcar fotos remotas con `integrity.status='remote-unhashed'`. |
| `src/app.js` | `reconAssistSources` | 6304 | OSM `provenance:'measured'` → `'observed'`. |
| `tests/phase22_p0.test.js` | nuevo | — | Tests T1-T9 (§6). |

**Sin cambios:** `build.py`, `index.html`, `version.json`, `template.html`, `config/*`,
`geotiff.js`, `photos.js`, `networks.js`, `formats.js`, `dem.js`, `core.js`, `editor3d.js`,
`ao_diagnostic.js`, docs existentes, tests existentes, proyectos del usuario.

---

## 6. Diseño de tests

**Principio:** datos sintéticos; sin fetch real, sin binarios de usuario, sin claims de ejecución.
Los valores esperados son constantes públicas o vectores criptográficos estándar, no resultados
obtenidos en esta revisión.

### 6.1 Archivo nuevo: `tests/phase22_p0.test.js`

| Id | Caso | Verificación |
| --- | --- | --- |
| **T1** | Regresión C1 | `M.normalizeProject(saved)` con `saved.evidence.reviews[]` conserva las revisiones y su contenido (autor, licencia, sector, `visualVerified`). Hoy fallaría: es la regresión que cierra la brecha. |
| **T2** | Roundtrip completo | `E.normalizeProjectWithEvidence(JSON.parse(JSON.stringify(p)))` conserva `evidence.reviews[]`, `materials[]`, `vegetation[]` **y** `evidenceSchemaVersion`. |
| **T3** | Proyectos antiguos | (a) fixture sin `evidence` y `version:1` → normaliza sin error y `validateEvidence()` devuelve `[]`; (b) `version:2` → rechazo con el mensaje existente; (c) `M.syncRouteFromLegacy()` sigue sin pisar procedencia al refrescar (reutiliza escenario de `recon_hito1.test.js`). |
| **T4** | Taxonomía | Los seis identificadores están en `M.PROVENANCE`; `M.DEFAULT_CONFIDENCE` tiene entrada finita para cada uno; `M.PROVENANCE_LABEL` tiene etiqueta para cada uno; `normalizePoint` devuelve `confidence` finito para cada valor; un valor arbitrario sigue degradando a `estimated`. |
| **T5** | No-promoción | `reviewPhoto()` nunca emite `measured`; `materialProvenance:'measured'` se normaliza a `observed` (comportamiento actual de evidence.js:374-375); `visualVerified` sigue requiriendo `true` explícito. |
| **T6** | OSM | (a) `A.normalizeEvidenceType('osm', 'measured') === 'observed'` (helper nuevo exportado); (b) `detectIssues` con un registro OSM inyectado **sin** `provenance` emite evidencia de tipo `observed`; (c) `A.EVIDENCE_TYPES.includes('calculated'\|'procedural'\|'unknown')`; (d) severidad del issue sigue siendo `high`. |
| **T7** | SHA-256 | Helper con `subtle` inyectado: vector estándar de `"abc"` → `ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad`; `byteLength === 3`; sin `subtle` → `sha256:null`, `status:'unavailable'` (sin excepción); salida siempre 64 hex en minúsculas. |
| **T8** | Integridad persistida | Adjuntar `integrity` a `route.source` y a un `meta` de raster; tras `normalizeProjectWithEvidence(JSON.parse(JSON.stringify(p)))` los hashes siguen presentes. |
| **T9** | Límites de procedencia en evidencia | `summaryEvidence().materials.byProvenance` incluye claves `measured`, `calculated`, `unknown` con conteo 0 en proyecto sin esos datos; `validateEvidence()` no emite issues por `procedural` declarado con `fallback`. |

### 6.2 Regresiones existentes a ejecutar (sin modificarlas)

- `tests/recon_hito1.test.js` — ancla, GPX, guardar/cargar, proyecto legacy.
- `tests/recon_evidence.test.js` — licencias, `visualVerified`, imports de preset, roundtrip.
- `tests/recon_geotiff.test.js` — CRS/unidades/NoData, `attachRaster`.
- `tests/phase21_geotiff_multi.test.js` — multi-raster y `finer-resolution-wins`.
- `tests/phase21_browser_provenance.test.js` — registro de cambios sin `require`.
- `tests/phase21_assist_session.test.js` — planes reversibles.
- `tests/phase21_build.test.js` — orden de build; **debe seguir pasando sin tocar `build.py`**, lo cual verifica que no se agregó ningún `.js` nuevo en `src/recon/`.

### 6.3 Tests que NO se pueden hacer en Node en P0

`projectState()` / `loadProject()` / los handlers `#gpsFile` y `#reconTif` viven en `src/app.js` y
dependen de DOM, Leaflet y `File`. No hay arnés jsdom en el repositorio. Por eso:
- La cobertura de P0 se hace en la capa `model/evidence/assist` y en el helper inyectable.
- La verificación de los handlers queda como **test manual guiado** (sin automatizar en P0) o como
  trabajo futuro con un arnés de navegador. No se afirma que esté automatizado.

### 6.4 Ejecución segura

Los tests nuevos y existentes son de Node y no escriben en el árbol, excepto `phase21_build.test.js`,
que ya usa un directorio temporal (`fs.mkdtempSync`). **No ejecutar `python build.py` en el
repositorio**: reescribiría `index.html` y `version.json`, prohibido. Si se quiere verificar el
bundle, usar una copia temporal como hace ese test.

---

## 7. Riesgos, dependencias y orden de implementación

### 7.1 Riesgos

| Riesgo | Impacto | Mitigación en P0 |
| --- | --- | --- |
| `crypto.subtle` ausente (contexto no seguro / navegador antiguo) | Medio | Helper inyectable + `status:'unavailable'`; nunca hash falso; la UI no debe mostrar "verificado" si no hay hash. |
| Agregar valores a `PROVENANCE` cambia la validación existente (`Object.values(...).includes`) | Medio | Es intencional; se fija con T4. Los valores arbitrarios siguen degradando a `estimated`. |
| `DEFAULT_CONFIDENCE` sin entradas nuevas → `undefined`/`NaN` | Alto | C9: agregar entradas antes de cualquier uso; T4 lo detecta. |
| `assist.js` degrada los nuevos tipos a `estimated` | Medio | C8: actualizar `EVIDENCE_TYPES`, `CONFIDENCE` y `evidenceOf`; T6 lo detecta. |
| `normalizeEvidence()` descarta campos nuevos | Alto | C4: no introducir campos nuevos dentro de `evidence` en P0; T2 verifica el escalar a nivel proyecto. |
| OSM pasa de `measured` a `observed` y cambia la salida del asistente | Medio | Es corrección semántica buscada; no tocar severidad; T6(c,d) fija el alcance. |
| Doble lectura del archivo GPS (`slice` + `arrayBuffer`) en archivos grandes | Bajo | El límite existente de 50 MB para no-video se mantiene; medir antes de optimizar. |
| Hash de fotos remotas interpretado como verificación | Medio | `sha256:null` + `status:'remote-unhashed'`; documentar en la UI en fases posteriores. |
| Cambios en `app.js` sin tests automatizados | Medio | Mantener los cambios de `app.js` a literales + una llamada al helper; T7 cubre el helper. |

### 7.2 Dependencias

- **Ninguna dependencia externa nueva.** Web Crypto ya está en el navegador; en Node se inyecta
  `node:crypto`. No se vendoriza nada.
- **Orden de carga:** `model.js` va primero en `RECON_ORDER` (build.py:15), por lo que el helper y
  las constantes están disponibles para `evidence.js`, `assist.js` y `app.js` sin tocar el build.
- **`evidence.js` captura `PROVENANCE` al cargar** (evidence.js:8-14): ampliar el enum en `model.js`
  debe hacerse antes, y `evidence.js` debe releer `M.PROVENANCE` en los puntos que usan literales.
- **Herramientas:** Node para tests; Git para estado. No se requiere Python salvo verificación en
  copia temporal.

### 7.3 Orden de implementación recomendado

1. **Paso 1 — `model.js`.** Constantes, etiquetas, confianzas, `evidenceSchemaVersion`,
   preservación de `evidence`, helper `sha256Bytes`. Ejecutar T1, T3, T4, T7.
2. **Paso 2 — `evidence.js`.** Alinear `procedural`, validación y resumen. Ejecutar T2, T5, T9 y
   `recon_evidence.test.js`.
3. **Paso 3 — `assist.js`.** `EVIDENCE_TYPES`, `CONFIDENCE`, `evidenceOf`, `ruleVegetation`, helper
   exportado. Ejecutar T6 y `recon_assist.test.js` + `phase21_assist_session.test.js`.
4. **Paso 4 — `app.js`.** OSM + los tres puntos de integridad. Verificación manual guiada.
5. **Paso 5 — Cierre.** T8, suite completa y `phase21_build.test.js`. Sin build en el árbol real.

Cada paso deja el repositorio en estado verificable; no se agrupan los pasos 1 a 4 en un único cambio.

---

## 8. Lo que debe quedar FUERA de P0

Para evitar ampliación innecesaria del alcance:

1. Extracción de EXIF/GPS local y `kind:'photo'` con `exif` (P1).
2. `EvidenceItem`, `items[]`, `links[]`, `claim`, `mayDrive`, `evidenceIndex[]` encadenado (P1/P4).
3. Observación manual como tipo de primera clase (P1).
4. FIT, TCX y `cleaning{}` reproducible (P2). El importador actual de 3 m/300 m no se toca.
5. Video, extracción de frames y sincronización temporal (P2).
6. SHA-256 dentro de `geotiff.js`, gating de `suitableForRoadDetail` y `superseded` (P3).
7. Recalibración de severidad del asistente y políticas de OSM configurables (P1+).
8. Panel de trazabilidad y `validation` con promociones prohibidas (P4).
9. Cambios en `core.js` / `editor3d.js` / `reconEngine()`. El puente sigue igual.
10. Generación de texturas, normales, AO o PBR desde fotos: regla existente intacta.
11. Subida de `VERSION`, creación de archivos en `src/recon/`, cambios en `build.py`,
    `index.html`, `version.json`, `template.html` o `config/`.
12. Migración, reescritura o borrado de `.pista.json` existentes; hash retroactivo.
13. Datos del paquete Parque Nacional o del recorrido Strava: no están en el repositorio.
14. Commits, push, tags o releases.

---

## 9. Criterios de aceptación de P0

- [ ] `M.normalizeProject()` conserva `evidence` cuando el archivo la trae (T1).
- [ ] El ciclo guardar/cargar de la app sigue conservando revisiones (T2 + regresión existente).
- [ ] Proyectos sin `recon`, sin `evidence` y con `version:1` cargan igual (T3).
- [ ] Los seis identificadores de procedencia existen, con etiqueta y confianza finita (T4).
- [ ] `generated` sigue siendo aceptado como alias legacy (T3/T4).
- [ ] `reviewPhoto()` no produce `measured` y `visualVerified` sigue siendo explícito (T5).
- [ ] OSM se cita como `observed` en `app.js` y en `assist.js`, con severidad sin cambios (T6).
- [ ] El helper SHA-256 usa un vector estándar y degrada sin `crypto` sin inventar hash (T7).
- [ ] `integrity` de GPS y GeoTIFF sobrevive a guardar/cargar; fotos remotas dicen
      `remote-unhashed` (T8).
- [ ] La suite existente pasa, incluido `phase21_build.test.js` sin tocar `build.py`.
- [ ] `git status` muestra sólo los archivos de código/tests aprobados + este documento;
      `index.html` y `version.json` sin cambios.

---

## 10. Estado de Git y archivos

**Estado verificado al redactar este documento:**

```
## integration/phase-2-final...origin/integration/phase-2-final
?? docs/PHASE_2_2_EVIDENCE_ARCHITECTURE_PROPOSAL.md
?? docs/PHASE_2_2_P0_IMPLEMENTATION_PLAN.md
```

- Commit base: `601473e`.
- **Archivos creados en esta sesión:** los dos documentos listados arriba.
- **Archivos modificados:** ninguno.
- **Código modificado:** ninguno.
- **`index.html`, `version.json`, configuraciones, proyectos existentes:** sin cambios.
- **Tests ejecutados:** ninguno en esta revisión; no se inventaron resultados.
- **Commits / push:** ninguno.

**Pendiente:** aprobación explícita del alcance P0-mínimo (§3) y de las correcciones al informe
original (§2) antes de tocar cualquier archivo fuente.
