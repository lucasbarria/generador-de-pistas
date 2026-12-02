# Auditoría: visor web optimizado vs exportación AC de máxima calidad

**Fecha:** 2026-11-21  
**Repo auditado:** `C:\Users\Lucas\generador-de-pistas`  
**Rama / estado observado:** `integration/phase-2-final...origin/integration/phase-2-final`; working tree con cambios ajenos preexistentes (`git status --short --branch`, verificación de solo lectura).  
**Alcance:** auditoría estática de código fuente. **No** se ejecutó build, tests, commit ni instalaciones. **No** se modificó ningún otro archivo.

## Convenciones

- **`existe`**: comportamiento/ruta observado en código.
- **`no validado`**: existe en código, pero su efecto real de rendimiento/calidad/simulador no fue medido en esta auditoría.
- **`no existe`**: no se encontró implementación o mecanismo explícito en el muestreo/greps realizados.

Citas en formato `archivo:línea` o `archivo:línea-línea`.

---

## A) Mapa de componentes y call paths

| Componente | Estado | Call path / evidencia | Notas |
|---|---|---|---|
| Núcleo geométrico/físico compartido | `existe` | `src/core.js:1-16` (`Core`, `yieldIfOver`), `:10-15` (`makeProj`, WGS84 `R=6378137`), `:416` (`buildRoute`, `profileOnly`), `:780-799` (`terrainCtx/buildTerrain` base), `:1048-1055,1118-1137` (vegetación, celdas 90 m, LOD/tiers), `:1196-1213` (`toOBJ/toMTL`), `:1215` (API exportada). | Fuente común de geometría/ruta/terreno/vegetación/OBJ. |
| Orquestación de generación | `existe` | `src/app.js:4251-4310` (prep DETAIL/PACK, `routeArgs`, `Core.buildRoute`, `buildRoadStrips`), `:4366-4371` (`bakeInternalTerrain`, `sideToTerrain`), `:4490-4513` (stats vegetación, asigna `S.result`, `showPreview`), `:4510` (`S.result = {o,meshes,spawnList,outline,length,P,h0,bbox,ter,info,res,lat0,lon0,mode,closed}`). | `S.result` es el artefacto compartido entre visor y export. |
| Vista previa web (Three.js) | `existe` | `src/app.js:5237-5303` (`pvDetail/pvOrm/pvMat`), `:5305-5329` (`pvAdd/pvRemove/pvSync`), `:5330-5392` (`showPreview`, renderer/scene/camera/fog/shadows/loop, `PVGRASS`, sat, drive), `:5341-5346` (PCF shadow map, luz direccional), `:5359-5361` (carga por lotes con `Core.yieldIfOver`, `PVGRASS.prep`). | Renderiza mallas de `S.result.meshes` en navegador. |
| Satélite/vegetación satelital en visor | `existe` | `src/app.js:5399-5404` (toggle sat), `:5406-5476` (`satVegMask`), `:5477-5515` (`loadSat/applySat`), `:4200,4207,4324,4341` (uso de `B.satVeg` en generación). | Sat overlay es visual web; `satVegMask` también alimenta decisiones de generación cuando disponible. |
| Edición 3D en vivo | `existe` | `src/editor3d.js:1-220` (estado `ED`, opera sobre `S.result/S.edits/S.sel`), `:124-128` (`Core.buildRoute(...profileOnly...)` en `edBaseHeights`). | Depende del mismo resultado/ediciones; no es pipeline de export separado. |
| Objetos manuales / vegetación pincel | `existe` | `src/objetos.js:3,37-38,82,171-180` (`S.placed`, clear/lake/tree), `:220-390` (construcción/gestión de objetos y mallas `m.placed`). | Mallas/estado se integran al flujo normal; detalle de export/render depende de cómo se incorporan a `S.result.meshes` (`no validado` el alcance completo por objeto). |
| Máscaras procedurales camino/costados | `existe` | `src/rgmask.js:1-132` (API `RGMASK`, `at/pBase`, usa `PHYS.mascaras`, receta por `s/d/hw`). `src/app.js:3985-4140+` (`buildRoadStrips`), `:4271` (`routeArgs.bankAt/bandClass...RGMASK...`). | Misma lógica procedural compartida para pintura/forma; no imágenes tile repetido como fuente primaria. |
| Exportación ZIP/AC | `existe` | `src/app.js:4620` (`buildZip(S.result)`), `:5112-5178` (`buildZip`: OBJ/MTL/KN5/surfaces/ext_config/map/ai/preview/validación/materiales/licencias), `:5130` (`buildKN5`), `:5133` (`cspExtConfig`), `:5145` (`ui/preview.png` desde renderer). | Paquete AC completo generado desde `S.result`. |
| Exportación KN5 específica AC | `existe` | `src/app.js:5714-5740` (`splitMesh` 65k, `chunkMesh` ~100m), `:5742-5824` (`buildKN5`: DDS, materiales ksMultilayer/ksPerPixel, `lodIn/lodOut`, flags render/cast/visible/transparent, físicos). | Representación específica de simulador; no usada por visor web. |
| Config visual CSP/GrassFX | `existe` | `src/entorno.js:180-194` (`cspExtConfig`: `GRASS_FX`, `OCCLUDING_MATERIALS`, `Material_DistantGeometry`, `LIGHTING`). | Solo efecto con CSP/AC; no altera geometría base. |
| Pasto volumétrico web-only | `existe` | `src/entorno.js:196-242` (`PVGRASS`: instanced grass cerca de cámara, densidad por distancia, `prep/update/clear`). `src/app.js:5354,5361` (loop y prep). | No forma parte de `S.result.meshes` exportables; efecto solo vista previa. |
| Empaquetado app single-file | `existe` | `build.py:1-95` (bundle ordenado, incluye `core/app/editor3d/objetos/entorno`, inyecta BUILD/PHYS/PBR/RBR). | Restricción de pipeline: no ejecutado; confirma arquitectura web-first single-file. |

---

## B) Componentes compartidos que deben seguir siendo obligatorios

| Componente compartido | Estado | Evidencia | Motivo de obligatoriedad |
|---|---|---|---|
| Proyección/local coords y precisión geográfica | `existe` | `src/core.js:10-15` (`makeProj`, WGS84). `src/app.js:4510` guarda `P,lat0,lon0`. | Cualquier tier debe conservar GPS, posiciones y dimensiones; no mover datos geográficos. |
| Reconstrucción de ruta/perfil | `existe` | `src/core.js:416` (`buildRoute`), `:416` retorna perfil con `profileOnly`; `src/app.js:4271-4279` usa `Core.buildRoute` con args compartidos; `src/editor3d.js:124-128` usa `profileOnly`. | Misma fuente de curvas, pendientes, peraltes y eje; evitar duplicar reconstrucción. |
| Terreno base y patching | `existe` | `src/core.js:780-799` (`terrainCtx`), `src/app.js:4366` (`bakeInternalTerrain`), `:3072-3087` (`sideToTerrain`), `Core.terrainHeightFn/patchTerrain` exportados `core.js:1215`. | Misma base física/altura; simplificación solo visual/reversible. |
| Vegetación/objetos base en datos | `existe` | `src/core.js:1048-1137` (árboles, tiers A/B/C, LOD metadata), `src/objetos.js:3,37-47,82+` (`S.placed`), `src/app.js:4490-4491` (stats). | La colocación/semántica debe venir de misma fuente; representación puede variar por tier. |
| Máscaras y reglas de superficie | `existe` | `src/rgmask.js:33-132` (`RGMASK.at/pBase`, PHYS), `src/app.js:4271-4272` (routeArgs usan RGMASK/CURVAS/RELIEF). | Evita divergencia entre forma, pintura, física y export. |
| Modelo de resultado `S.result` | `existe` | `src/app.js:4510`, consumo por `showPreview` `:5330`, `buildZip` `:5112`, objetos/editor usan `S.result`. | Punto único de intercambio; dos niveles deben leerlo, no regenerar otra geometría base. |
| Serialización OBJ/MTL desde mallas | `existe` | `src/core.js:1196-1213`; `src/app.js:4885,4896,5121-5122`. | Misma geometría exportable; AC/RBR/fuente comparten formato base. |
| Parámetros físicos/config | `existe` | `config/parametros_fisicos.json:1-255` (PHYS versionado), cargado por build en `build.py:70-74`; usado por `RGMASK`/PHYSG (`src/rgmask.js:10-11`, `src/app.js` múltiples). | La precisión física/dimensiones no debe depender del tier visual. |

---

## C) Componentes donde se puede usar distinto nivel de detalle

| Área | Estado | Evidencia | Visor optimizado | Export AC máxima calidad | Riesgo/control |
|---|---|---|---|---|---|
| Materiales de vista previa | `existe` | `src/app.js:5237-5303` (`pvDetail/pvOrm/pvMat`), `:5270-5278` (ORM solo visor con MeshStandardMaterial), `:5293-5298` (Lambert/Phong fallback), tests `tests/pbr_materials.test.js:92-96,133`. | Puede bajar coste: menos mapas, sin ORM/bump extra, materiales más simples por distancia/calidad. | Mantener shaders/materiales KN5 actuales (`buildKN5` `:5749-5786`), DDS y detalle fino. | No cambiar slots KN5 ni semántica export; PBR ORM es visor-only hoy. |
| Pasto volumétrico | `existe` | `src/entorno.js:196-242` (`PVGRASS`), `src/app.js:5354,5361`. | Ajustable por presupuesto: densidad/radio/layers o desactivar. | No aplica a malla OBJ; AC usa GrassFX CSP (`entorno.js:180-194`, `app.js:5133`). | No convertir PVGRASS en geometría exportada accidentalmente. |
| Sombras/luz/fog/cámara web | `existe` | `src/app.js:5336-5346,5354` (Fog, PCFShadow 2048, shadow follow, HDRI/cielo), `:1195-1201` (fog/cielo). | Reducible: shadow map, radio sombra, fog, HDRI, pixel ratio. | No depende del navegador; AC/CSP tiene su iluminación/config (`entorno.js:180-194`, `app.js:5133`). | Debe ser solo render config; no tocar geometría. |
| Carga y presentación de mallas | `existe` | `src/app.js:5356-5360` (limpia grupo, añade por lotes con `yieldIfOver`), `:5315` (visibilidad `pvHide/physOnly`, cast/receive shadow). | Puede ocultar/posponer mallas no críticas, culling por distancia/cámara, batching visual. | Export debe incluir lo requerido por AC; `buildKN5` usa `m.physOnly`/`lod` (`:5718,5736,5795,5809`). | **Riesgo alto**: no filtrar mallas exportables por regla de visor; separar filtro de render de filtro de export. |
| Vegetación 3D/LOD | `existe` | `src/core.js:1048-1055,1118-1137` (tiers A/B/C, `g.lod`, `pvHide`), `src/app.js:4490-4491` (log). `buildKN5` escribe `lodIn/lodOut` (`:5809`). | Puede usar `m.lod` para culling/render distance en visor (`no existe` hoy en `pvAdd`). | Debe preservar LOD metadata y mallas según calidad AC. | No eliminar mallas LOD del dataset; solo controlar visibilidad/render. |
| Satélite overlay | `existe` | `src/app.js:5399-5515`. | Carga opcional/baja resolución/progresiva. | No forma parte del KN5; solo análisis/foto previa. | Ya es toggle; puede quedar como calidad visual de visor. |
| Objetos lejanos/farland | `existe` | `src/app.js:1872` (farland detail), `:5117` filtra `far_`/`sideVis` de ciertas superficies físicas; `entorno.js:192` usa `Meshes = far_terreno?`. | Se puede reducir resolución/omitir en visor bajo presupuesto. | Debe permanecer en export/config AC si aplica. | Separar “no físico” de “no necesario visualmente”. |
| Texturas DDS/compresión/export | `existe` | `src/app.js:5742-5768,5826+` (canvasToDDS/DXT, normal maps). | Visor usa CanvasTexture/DataTexture (`pvMat/pvDetail`). | Mantener DDS/mipmaps/shaders AC. | No degradar texturas fuente export por optimización de visor. |

---

## D) Qué existe hoy, qué no existe, y si ya hay “dos niveles”

| Ítem | Estado | Evidencia | Conclusión |
|---|---|---|---|
| Geometría base única en memoria (`S.result.meshes`) | `existe` | `src/app.js:4510,5330,5112,5747`. | Base compartida ya existe. |
| LOD/tiers de vegetación en datos | `existe` | `src/core.js:1048-1055,1118-1137` (`LOD`, `g.lod`, tiers A/B/C). | Hay niveles de representación, pero principalmente de contenido/vegetación. |
| LOD AC en KN5 (`lodIn/lodOut`) | `existe` | `src/app.js:5809`; `core.js:1048` comentario. | Export AC ya transporta LOD metadata. |
| Culling por LOD en visor web | `no existe` / `no validado` | `src/app.js:5305-5315` no evalúa `m.lod` por distancia; solo `pvHide/physOnly`. | No se observó selección de LOD por distancia en preview. |
| Perfil formal “visor” vs “export AC” | `no existe` | Greps en `src` sin `exportProfile/viewerProfile/qualityTier/dosNiveles`; UI `template.html` no muestra selector de perfil visor/export (muestra `mlDetail`, export options). | No hay dos niveles formales de pipeline. |
| Representación web-only adicional (PVGRASS) | `existe` | `src/entorno.js:196-242`, `src/app.js:5354,5361`. | Hay diferencia de representación, no un perfil formal reversible de calidad. |
| Representación AC-only (KN5/CSP/GrassFX/surfaces/AI) | `existe` | `src/app.js:5112-5178,5714-5824`, `src/entorno.js:180-194`. | Export tiene capa específica de simulador. |
| Worker/WASM para geometría/render | `no existe` | Grep `new Worker/Worker(/WebAssembly/.wasm` en `src`: solo coincidencia en `src/vendor/geotiff.js:1` (código vendor minificado; no evidencia de pipeline propio de geometría). | No hay offload propio; propuesta no debe introducirlo sin justificación estricta. |
| Carga progresiva real por chunks/streaming de escena | `parcial` / `existe` | `src/app.js:5359-5360` carga mallas por lotes con `yieldIfOver`; no se observó streaming por región/LOD dinámico. | Hay mitigación de bloqueo UI, no LOD/progresivo completo. |
| Doble pipeline geométrico separado | `no existe` | Generación y `S.result` comunes (`src/app.js:4251-4513`); export y visor consumen `S.result`. | Buena base para dos niveles sin duplicar reconstrucción. |

---

## E) Propuesta de diseño mínima y reversible

### Principio

**No crear dos reconstrucciones geométricas.** Introducir un perfil de **representación/render/export packaging** sobre la misma `S.result` y, cuando haga falta, sobre flags de generación visual no geométrica. La simplificación debe ser **visual, reversible y configurable**.

### Diseño mínimo propuesto

1. **Perfil de representación explícito, sin duplicar geometría** (`no existe` hoy).
   - Agregar estado/config: `S.renderProfile = 'viewer_optimized' | 'viewer_high' | 'export_ac'` o estructura equivalente.
   - Default seguro: `viewer_optimized` en preview interactivo; `export_ac` se fuerza en export.
   - Ubicación candidata: `src/app.js` cerca de estado global/preview (`S`/`PV` init, alrededor de `:17-23` no leído aquí, pero `PV` se usa en `5330+`; `S.result` en `4510`). Firma propuesta:
     - `function getRenderProfile(mode) { ... }`
     - `function applyViewerProfile(profile) { ... }` (solo config de render).

2. **Separar “datos geométricos” de “presentación visor”**.
   - Mantener `Core.buildRoute/buildTerrain/buildTrees/buildRocks` intactos como fuente.
   - Para visor optimizado, aplicar solo filtros de render en `pvAdd/showPreview`:
     - Firma propuesta: `function pvShouldRenderMesh(m, profile, camCtx)`.
     - Usar `m.lod`, `m.pvHide`, `m.physOnly`, `m.far`, nombre/tipo para decidir visibilidad/castShadow/calidad material.
     - **No** eliminar mallas de `S.result.meshes`; solo no montar o diferir en `PV.group`.

3. **LOD de visor basado en metadata existente**.
   - `core.js` ya asigna `g.lod` en vegetación (`:1054,1122-1137`). `buildKN5` ya consume `m.lod` (`app.js:5809`).
   - Propuesta: en loop de render/`pvSync` o antes de añadir, calcular distancia cámara-centro malla y ocultar fuera de `[lodIn,lodOut]` cuando profile=viewer_optimized.
   - Firma propuesta: `function pvLodVisible(m, cameraPos)`.
   - Reversible: flag `PV.lodCullEnabled`.

4. **Calidad material por perfil (solo preview)**.
   - `pvMat/pvDetail/pvOrm` (`app.js:5237-5303`) ya concentran decisión.
   - Propuesta: `pvMat(k, profile)` o leer `S.renderProfile`.
   - `viewer_optimized`: priorizar Lambert/simple, desactivar ORM/bump/normal extra en lejos, reducir anisotropy/shadow.
   - `viewer_high` o `export_ac` preview: comportamiento actual.
   - Export AC no usa `pvMat`; usa `buildKN5`/DDS/shaders (`:5742-5824`).

5. **PVGRASS como presupuesto visual**.
   - `PVGRASS.prep/update` (`entorno.js:196-242`, `app.js:5354,5361`).
   - Firma propuesta: `PVGRASS.setBudget({maxDistance, densityScale, enabled})`.
   - En `viewer_optimized`, reducir radios/densidades; en `viewer_high`, valores actuales. Nunca exportar.

6. **Satélite y sombras como knobs de visor**.
   - `loadSat/applySat` (`app.js:5477-5515`) y sombras `5334-5346`.
   - Propuesta: perfil define resolución satélite, `renderer.shadowMap.enabled`, `mapSize`, `pixelRatio`.
   - Reversible por UI/config interna; sin afectar `buildZip`.

7. **Export AC bloquea degradaciones**.
   - `buildZip/buildKN5` deben ignorar toggles de visor o forzar perfil export.
   - Firma propuesta: `async function buildZip(R, opts = { profile: 'export_ac' })` manteniendo compatibilidad con llamada actual (`buildZip(S.result)` en `:4620`).
   - Asegurar que `m.lod`, `physOnly`, materiales y texturas se exporten completos.

### Firma propuesta (resumen)

```js
// app.js (propuesto, no implementado)
S.renderProfile = S.renderProfile || 'viewer_optimized';

function resolveRenderProfile({ forExport = false } = {}) { /* export_ac si forExport */ }
function pvShouldRenderMesh(mesh, profile, viewCtx) { /* no muta mesh */ }
function pvMaterialFor(meshMatKey, profile) { /* wrap de pvMat */ }
function applyViewerProfile(profile) { /* shadows, fog, pixelRatio, PVGRASS budget */ }

// buildZip actual: async function buildZip(R)
async function buildZip(R, opts = {}) { const profile = opts.profile || 'export_ac'; /* ignorar degradaciones visor */ }
```

### Compatibilidad / reversibilidad

- Cambio reversible: flag/config y funciones de render; no cambia esquema de `S.result`.
- Rollback simple: forzar `viewer_high` = comportamiento actual.
- Sin migración tecnológica, sin Worker/WASM, sin duplicar `Core.buildRoute/buildTerrain`.

---

## F) Riesgos y pruebas de no degradación

| Riesgo | Estado | Impacto | Mitigación / prueba de no degradación |
|---|---|---|---|
| Ocultar mallas en visor y también en export | `existe` como riesgo de diseño | Alto: faltan objetos/física/visual en AC | Separar `pvShouldRenderMesh` de `buildZip/buildKN5`. Prueba: mismo `S.result` exporta mismo conteo de mallas/claves físicas con perfil visor activo. |
| Degradar geometría base por “optimización” | `no existe` hoy; riesgo futuro | Alto: rompe fidelidad GPS/curvas/pendientes/peraltes | Prohibir tocar `Core.buildRoute/buildTerrain` para tiers visuales. Prueba: hash/estadísticas de `res.C/hs/W/SL/dist` y bbox iguales entre perfiles. |
| Culling LOD incorrecto en visor | `no validado` | Medio: desaparecen árboles/objetos cerca/lejos | Usar `m.lod` existente; validar con cámaras cerca/lejos. Prueba: conteo visible esperado por rangos. |
| Cambiar materiales preview y contaminar export | `existe` riesgo conceptual | Medio: apariencia AC distinta o faltan mapas | Mantener `buildKN5` como fuente de materiales AC. Tests existentes PBR/slots KN5 (`tests/pbr_materials.test.js:92-96`) deben seguir pasando. |
| PVGRASS confundido con vegetación exportada | `existe` | Medio: usuario ve pasto que no exporta o viceversa | Documentar PVGRASS web-only (`entorno.js:196`). No escribir en `R.meshes`. |
| Pérdida de fluidez por sombras/HDRI/satélite | `no validado` | Medio: visor lento en tramos grandes | Medir FPS/frame time con perfil optimizado vs actual. |
| Regresión en edición 3D | `existe` riesgo | Alto: editar sobre mallas ocultas/LOD confuso | En modo edición, forzar `viewer_high` o desactivar culling agresivo cerca de selección. |
| Cambios en formato KN5/ZIP | `no existe` hoy | Alto: AC rompe carga | No tocar escritura binaria salvo flags ya soportados. Prueba: smoke export y comparación estructural de secciones. |
| Texturas grandes/base64 en `app.js` dificultan mantenimiento | `existe` | Bajo/medio operativo | Evitar lecturas amplias; cambios quirúrgicos. |

### Pruebas mínimas de no degradación (propuestas, no ejecutadas)

1. **Geometría invariante**: generar mismo tramo con perfil actual y optimizado; comparar `S.result.res` (C/hs/W/SL/SURF/dist), conteo de vértices/caras por malla exportable.
2. **Export invariante**: `buildZip` produce mismos archivos clave y mismos conteos de mallas físicas/visuales relevantes; `surfaces.ini`, `ext_config.ini`, `ai/fast_lane.ai`, `map.ini` equivalentes.
3. **Visor optimizado**: FPS, tiempo de `showPreview`, memoria JS/GPUGPU aproximada, draw calls/triángulos visibles.
4. **Edición 3D**: seleccionar, mover, confirmar en tramo grande sin perder sincronía `pvSync`.
5. **Calidad AC**: validación manual en AC/CSP (`no validado` aquí) para LOD, materiales, GrassFX, colisiones.

---

## G) Plan de medición por tamaño de tramo

| Tamaño tramo (sugerido) | Escenario | Métricas visor | Métricas export AC | Criterio de aceptación |
|---|---:|---|---|---|
| Pequeño (<5 km) | Ruta simple, sin satélite pesado | Tiempo `showPreview`, FPS medio/p95, draw calls, triángulos visibles, memoria heap tras carga | Tiempo `buildZip/buildKN5`, tamaño ZIP/KN5, conteo meshes/texturas | Sin diferencia visual notable; export bitwise-equivalente en geometría/datos clave. |
| Medio (5-20 km) | Ruta normal con vegetación default | Igual + tiempo hasta interactivo, coste PVGRASS, coste sombras | Igual + tiempo DDS/KN5, picos de memoria | Visor fluido (>30 FPS objetivo práctico, `no validado`); export sin pérdida de calidad. |
| Grande (20-60 km) | Tramo largo, vegetación alta | FPS en órbita/drive, culling LOD efectivo, carga por lotes, GC pauses | Tiempo total export, estabilidad, tamaño archivos, chunk/split | Optimizado mejora fluidez sin cambiar S.result/export. |
| Muy grande (>60 km / estrés) | Caso límite | Caídas de FPS, crashes OOM, tiempo de respuesta UI | Si export completa o falla por memoria/tiempo | Definir límites documentados; no degradar calidad export para “hacer caber” visor. |

### Instrumentación mínima propuesta

- Medir en `showPreview`: `performance.now()` alrededor de carga de mallas, primer frame, y loop FPS.
- Contar: `S.result.meshes.length`, vértices/caras totales, mallas montadas en `PV.group`, draw calls (`renderer.info.render.calls/triangles`).
- Medir `PVGRASS.count` y tiempo de `prep/update`.
- Medir export: tiempo por etapa `buildRoadStrips`, `bakeInternalTerrain`, `buildKN5`, `zip.generateAsync`.
- Registrar condiciones: navegador/GPU, tamaño mapa, densidad árboles, satélite on/off, perfil.

---

## Conclusión operativa

- **`existe`** una base compartida sólida: geometría/ruta/terreno/vegetación en `Core` + `S.result`, consumida por visor y export.
- **`existe`** separación parcial natural: visor Three.js/PVGRASS/satélite vs export KN5/DDS/CSP/surfaces/AI.
- **`no existe`** un perfil formal de “dos niveles” viewer/export; hay LOD/flags puntuales pero no una política explícita reversible.
- La propuesta mínima viable es un **perfil de representación** sobre la misma geometría, con culling LOD y presupuesto visual en visor, y export AC forzado a calidad completa. Esto es compatible con las restricciones: sin duplicar reconstrucción, sin mover GPS/física, reversible y sin migración tecnológica.
- **No validado** en esta auditoría: rendimiento real, calidad visual percibida en AC, y comportamiento exacto de LOD/culling bajo carga. Se requiere medición antes de implementar cambios.