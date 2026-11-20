# Auditoría técnica post-implementación — Fase 2 PBR / vegetación

Fecha: 2026-11-20. Alcance: auditoría estática, pruebas disponibles y build. No se implementaron
funcionalidades nuevas, no se hizo merge, no se tocó `main` y no se publicó release.

> Nota de seguimiento: este documento conserva el estado de la auditoría original sobre `dd0bd02`.
> Las correcciones posteriores de Fase 2.1 están registradas en §12 y en
> `docs/PBR_PHASE_2_1_REPORT.md`.

## 0. Identificación

| Dato | Valor verificado |
| --- | --- |
| Rama actual de trabajo | `integration/phase-2` |
| HEAD de la rama actual | `10363a2` (`10363a264e268be435f1792795650960308ddb3c`), igual que `main` |
| Rama auditada | `pbr-materiales` |
| Commit auditado | `dd0bd02` (`dd0bd021e44e30c5f455bfadbace836ced071050`) |
| Padre del commit auditado | `10363a2` |
| `main` | `10363a2` (sin cambios) |
| PR #2 / Release | Sin cambios; no se interactuó con ellos |

La rama actual `integration/phase-2` se creó desde `main`, por lo que **no contiene aún el código de
Fase 2**. La auditoría se realizó sobre un worktree independiente en detached HEAD `dd0bd02`
(`C:\Users\Lucas\AppData\Local\Temp\opencode\audit-phase2`) para no modificar el workspace principal.
El único cambio que se incorpora a `integration/phase-2` es este documento.

Comandos de identificación ejecutados:

```powershell
git branch --show-current
git log -1 --oneline
git status --short --branch
git rev-parse main pbr-materiales HEAD
```

Resultados: `integration/phase-2`, `10363a2 Etapa 7: ...`, working tree limpio,
`10363a2... / dd0bd02... / 10363a2...`.

## 1. Resumen de cambios auditados

`git diff --stat main..pbr-materiales`:

| Archivo | Cambios | Contenido |
| --- | --- | --- |
| `src/app.js` | +159 / −16 | Roles ORM, consumo PBR del visor, conservación de alfa PNG, `VEGCLASS`, logging, `VEGETACION.txt` y limpieza de materiales |
| `src/core.js` | +24 / −5 | Helpers puros de distribución de árboles y parámetros opcionales de `buildTrees` |
| `tests/pbr_materials.test.js` | +68 / −0 | Prueba de materiales PBR y alfa |
| `tests/pbr_vegetation.test.js` | +58 / −0 | Prueba de distribución y clasificación de vegetación |
| `docs/PBR_VEGETATION_PHASE_2.md` | +185 / −0 | Contratos, resultados y límites declarados |
| `index.html` | +185 / −23 | Artefacto regenerado por `build.py` |
| `version.json` | +4 / −4 | Build `2026.11.20+d745045`, base `10363a2` |

Totales del diff: **7 archivos, 683 inserciones, 48 borrados**. Las cifras por archivo provienen de
`git diff --numstat main..pbr-materiales`.

`git diff --name-status main..pbr-materiales`:

```text
A  docs/PBR_VEGETATION_PHASE_2.md
M  index.html
M  src/app.js
M  src/core.js
A  tests/pbr_materials.test.js
A  tests/pbr_vegetation.test.js
M  version.json
```

`git show --stat --oneline dd0bd02` confirma un único commit con ese conjunto de cambios.

## 2. Funcionalidades operativas

Se entiende por “operativa” aquí: implementada en código real, conectada a los flujos existentes y
verificada por al menos una prueba ejecutada. **No implica validación visual en navegador ni en
simulador**, salvo que se indique lo contrario.

### 2.1 Clasificación y consumo de mapas AO / rugosidad / altura

- `PACK.LIBNAMES` incorpora cuatro reglas explícitas antes de la regla genérica:
  `rg_west_dry_ao_rough_h.dds → orm_road`, `rg_east_dry_ao_rough_h.dds → orm_road_e`,
  `rg_gravel_loose_ao_rough_h.dds → orm_loose` y
  `rg_track_compacted_ao_rough_h.dds → orm_track`.
- No hay error de extensión en el preset: `PRESETS.texBlob()` lee `*.png` pero `PRESETS.load()` crea
  los items de `PACK` con nombre `n + '.dds'` (`src/app.js:2094`), de modo que `PACK.classify()` ve
  nombres `.dds` y las reglas nuevas aplican.
- Los cuatro PNG reales del preset son 1024×1024 y opacos. Medias RGB medidas:
  oeste `[222.3, 213.3, 122.6]`, este `[222.3, 214.8, 101.0]`, suelta `[215.8, 216.6, 111.0]`,
  huella `[216.4, 209.9, 128.2]`.
- `ormRoleFor()` elige el rol por material; `ormChannelData()` replica R/G/B en los tres canales;
  `ormTexture()` crea `THREE.CanvasTexture` con `RepeatWrapping`.
- `pvOrm()` construye `THREE.MeshStandardMaterial` con `aoMap`, `roughnessMap` y `bumpMap` cuando el
  pack aporta los mapas. Si no los hay, se mantiene la ruta anterior `MeshPhongMaterial` /
  `MeshLambertMaterial`.
- `pvAdd()` agrega `uv2` copiando `uv` **sólo** cuando el material tiene `aoMap`, compatible con
  Three.js r128 (versión cargada en `src/template.html:327`). El visor tiene `HemisphereLight` y
  `DirectionalLight`, necesarios para el material físico.
- La huella compactada se aplica como AO condicionado por el canal A de la máscara
  (`dm.a * 0.35`) dentro del shader de detalle.

### 2.2 Conservación de alfa en PNG del pack

- `takeAlpha()` extrae el alfa crudo a `cv.__alpha` y deja el `ImageData` opaco, con el mismo
  convenio que `ddsToCanvas()`.
- `fileToCanvas()` solicita `createImageBitmap(blob, { premultiplyAlpha: 'none' })` con fallback y
  guarda `__alpha` sólo si existe algún píxel con alfa ≠ 255.
- El PNG real `rg_stones_east.png` tiene 924195 píxeles con alfa ≠ 255 sobre 1048576
  (**88,14 %**), por lo que el caso no es hipotético.
- `ORM_CACHE` se invalida en `PACK.changed()`, de modo que un cambio de roles del pack regenera los
  canales.

### 2.3 Distribución de árboles

- `Core.buildTrees(o, progress)` conserva su firma y el significado de `spacingAt(x,y,h,slope)` y
  `kindAt(x,y,h)`.
- Se agregaron `treeCell`, `treeEdgeFactor` y `treeEdgeShrub` como funciones puras y los parámetros
  opcionales `seed`, `jitter`, `edgeBoost` y `edgeShrub`.
- `rebuild()` pasa `seed` derivado de `B.lat0`/`B.lon0`, `jitter: 1.35`, `edgeBoost: 3` y
  `edgeShrub: 0.55`.
- Los contratos `S.placed`, `obCleared`, `TREES_*`, materiales `tree/bark/leaves/lenga`, `blocks`,
  `lod` y `pvHide` no aparecen modificados en el diff.

### 2.4 Clasificación de vegetación e informe

- `VEGCLASS` implementa tres niveles: `identificada`, `estimada` y `procedural`, basados en texto de
  fotos y cobertura OSM/satélite ya presente.
- `VEGCLASS.evidence()` es pura; `kindAt()` usa evidencia de lenga confirmada para llevar la
  probabilidad de conífera a 0 dentro del piloto.
- `vegSectorRows()` muestrea cada 100 m y `buildZip()` agrega `VEGETACION.txt` junto a
  `MATERIALES.txt` sin modificar el formato de ese archivo.
- Los IDs reales usados como evidencia positiva son `480c2481`, `c7118f3d` y `944f2e2b`;
  `7b74f407` menciona lengas pero no está confirmada y queda como estimada.

### 2.5 Funcionalidades previas

- `tests/editor_textos.test.js` es idéntico entre `main` y `pbr-materiales` (`git diff` vacío) y pasa
  tanto en `integration/phase-2` como en el worktree auditado.
- `build.py` regenera `index.html` y `version.json` sin dejar diferencias después del build en el
  worktree auditado (`git status --short` vacío).
- Los slots KN5 (`txDiffuse`, `txMask`, `txDetailR/G/B/A`, `txDetailNM`) y la salida RBR
  (`track.obj`, `track.mtl`, `texturas/*.dds`) no aparecen modificados en el diff.

## 3. Funcionalidades parciales

| Funcionalidad | Estado real | Limitación |
| --- | --- | --- |
| Consumo PBR en visor | Implementado y verificado por código fuente y tests unitarios | No se ejecutó una prueba visual WebGL con el pack cargado; no se capturó render |
| Alfa PNG | Función `takeAlpha()` probada con píxeles sintéticos y PNG real medido | La ruta completa `createImageBitmap` → canvas → material no se ejecutó en navegador |
| Compatibilidad AC/RBR | Verificación estática de slots y formatos | No hay simulador AC/RBR instalado; no se validó apariencia in-game |
| Piloto Aguas Blancas | Centro, radio y fotos reales del repo | No hay tramo con coordenadas por sector ni campaña botánica; no se validó un recorrido real |
| Clasificación de vegetación | Funciones y CSV probados con fotos reales | La evidencia es texto de descripción; no es un inventario botánico ni tiene GPS por foto |
| Compatibilidad de defaults de árboles | Parcial / ver error E1 | El multiplicador de borde por defecto no reproduce el patrón histórico |
| `VEGETACION.txt` | Función `report()` probada y llamada desde `buildZip()` | No se ejecutó una generación completa de ZIP con un tramo real |

## 4. Funcionalidades provisionales

- **Orden de canales** `R = AO`, `G = rugosidad`, `B = altura`: inferido del nombre del archivo y de
  estadísticasRGB, no calibrado contra un material físico externo.
- **Mosaico** `repeat = [4.5, 40]` para tiras y `tile_m = 2`: aproximación visual documentada, no medición.
- **`bumpScale = 0.02`** y el factor `0.35` del AO de huella: valores de vista previa, no parámetros
  exportados.
- **`PHOTOMAT.CENTER = [-54.592, -67.230]` y `RADIUS = 25000`**: datos ya presentes en el repo;
  no se agregó ningún sector geográfico nuevo.
- **Niveles de `VEGCLASS`**: heurística sobre expresiones regulares (`lenga(s)`, `pino(s)`), estado de
  confirmación y cubierta OSM/satélite.
- **Zona del preset `ripio_rio_grande`**: marcada como `PROVISIONAL` en su propio `preset.json`.
- **`version.json`**: `id d745045b4513`, versión `2026.11.20+d745045`, base `10363a2`; es un
  artefacto de build, no una declaración de release.

## 5. Funcionalidades pendientes

1. Integrar con la otra rama de GeoTIFF / elevación usando los contratos de `docs/PBR_VEGETATION_PHASE_2.md`.
2. Validar un piloto real de Aguas Blancas con coordenadas por sector y fotos botánicas georreferenciadas.
3. Validar apariencia de los mapas PBR en navegador y en AC/RBR cuando haya simuladores disponibles.
4. Corregir los errores E1, E2, E3, E4 y E5 listados abajo antes de considerar el cambio como final.
5. Activar o retirar explícitamente el código `MATLIB` inalcanzable (`active = false`).
6. Alinear el selector del Pack (`accept=".dds"`) con `PACK.add()`, que acepta PNG/JPG/WebP.
7. Hacer que `PRESETS.list` deje de duplicar manualmente `presets/pisos/ripio_rio_grande/preset.json`.
8. Incorporar `natural=tree` de Overpass si la otra rama llega a consultarlo; hoy no aparece en el repo.
9. Resolver la entrada fantasma `texturas_v5.json` en `assets/MANIFIESTO.csv` si se decide limpiar el manifiesto.
10. No hay acciones pendientes sobre PR #2 ni sobre releases; requieren autorización explícita.

## 6. Pruebas ejecutadas y resultados reales

Todas las pruebas del commit auditado se ejecutaron en el worktree detached `dd0bd02`. Además, la
prueba base se ejecutó en `integration/phase-2`.

| Comando | Resultado |
| --- | --- |
| `node --check src/app.js` | Exit 0, sin salida |
| `node --check src/core.js` | Exit 0, sin salida |
| `node tests/editor_textos.test.js` | Exit 0. Última línea: `OK: sin NaN en los textos y cambios fuera del tramo recortados/borrados` |
| `node tests/pbr_vegetation.test.js` | Exit 0. 19 líneas `ok`; última: `OK: distribución y clasificación verificadas con datos reales del repo` |
| `node tests/pbr_materials.test.js` | Exit 0. 25 líneas `ok`; última: `OK: materiales PBR verificados con el código real` |
| `python build.py` | Exit 0. Salida: `index.html listo <carácter de bullet no legible por la consola> 2026.11.20+d745045` |
| `git status --short` después del build en el worktree | Vacío: el build es reproducible respecto del commit |
| `node tests/editor_textos.test.js` en `integration/phase-2` | Exit 0, mismo `OK` que arriba |
| `git diff main..pbr-materiales -- tests/editor_textos.test.js` | Vacío: prueba base sin cambios |

Salidas destacadas de `pbr_vegetation.test.js`:

```text
ok  fotos confirmadas con "lengas" → especie identificada → 480c2481,c7118f3d,944f2e2b
ok  foto sin confirmar con "lengas" → estimada, no identificada
ok  evidence fuera del radio → procedural
ok  rebuild pasa seed/jitter/edgeBoost/edgeShrub a Core.buildTrees
ok  firma de Core.buildTrees sin cambios
```

Salidas destacadas de `pbr_materials.test.js`:

```text
ok  R=AO, G=rugosidad, B=altura se extraen del mapa empaquetado → 222,222,222 | 213,213,213 | 122,122,122
ok  PACK.classify tiene una regla explícita por mapa _ao_rough_h → 4
ok  aoMap/roughnessMap/bumpMap cableados (R/G/B)
ok  uv2 se copia de uv cuando existe aoMap (Three r128)
ok  los slots KN5 siguen intactos
```

Verificación adicional de datos reales con scripts temporales fuera del repo:

```text
AB_REF: total 12, confirmadas 10, confirmadas con "lengas" 3
IDs con lengas: 480c2481, c7118f3d, 944f2e2b
Sin confirmar con lengas: 7b74f407
CENTER: [-54.592, -67.230] RADIUS: 25000

rg_west_dry_ao_rough_h.png       1024x1024  RGB medias [222.3, 213.3, 122.6]  alfa!=255 0
rg_east_dry_ao_rough_h.png       1024x1024  RGB medias [222.3, 214.8, 101.0]  alfa!=255 0
rg_gravel_loose_ao_rough_h.png   1024x1024  RGB medias [215.8, 216.6, 111.0]  alfa!=255 0
rg_track_compacted_ao_rough_h.png 1024x1024 RGB medias [216.4, 209.9, 128.2]  alfa!=255 0
rg_stones_east.png              1024x1024  RGB medias [51.7, 49.4, 44.4]      alfa!=255 924195 (88.14%)
```

`version.json` después del build:

```json
{
 "id": "d745045b4513",
 "date": "2026-11-20T22:14:05Z",
 "version": "2026.11.20+d745045",
 "base": "10363a264e268be435f1792795650960308ddb3c"
}
```

## 7. Errores encontrados

### E1. El comportamiento por defecto de `treeEdgeFactor` no es el histórico

`src/core.js` original usaba un multiplicador constante:

```js
(base * base) / (sp * sp) * (edge ? 3.5 : 1) * (...)
```

La versión auditada usa:

```js
(base * base) / (sp * sp) * treeEdgeFactor(edge, x, y, o.edgeBoost) * (...)
```

y, con default `edgeBoost = 3.5`, `treeEdgeFactor()` devuelve
`3.5 * (0.4 + 1.2 * vn2c(x / 24, y / 24, 405))`, es decir un ruido local entre 1,4 y 5,6, no 3,5.
Los comentarios afirman que los defaults “reproducen el código anterior”. Con `seed = 0` sí se
conservan `treeCell`, `r0`, las semillas de `cl`, los hashes de candidato y `edgeShrub = 1`; el
multiplicador de borde es la excepción. La app pasa `edgeBoost: 3`, así que el tramo generado cambia
deliberadamente; el problema es el contrato para llamadores externos que no pasen el parámetro. No hay
test de regresión para este default.

### E2. Conteo incorrecto de fotos en la documentación de Fase 2

`docs/PBR_VEGETATION_PHASE_2.md:165` afirma «5 fotos confirmadas de `AB_REF`, 3 de ellas con lengas
citadas». Los datos reales de `AB_REF` son **12 fotos, 10 confirmadas, 2 sin confirmar, 3 confirmadas
con lengas y 1 sin confirmar con lengas**. El código y el test usan correctamente los 3 IDs
confirmados, pero el texto del documento es inexacto.

### E3. La evidencia fotográfica se generaliza a todo el radio

`VEGCLASS.evidence()` no tiene coordenadas por foto. Si el centro del tramo cae dentro de 25 km,
**cualquier** sector dentro de ese radio recibe la misma evidencia `identificada` de lenga y
`kindAt()` fuerza `pine = 0` en toda el área. La propia UI de fotos indica «GPS: no tiene · sector: sin
km (referencia general del camino)». Por diseño es una referencia general, pero el nivel
`identificada` en `VEGETACION.txt` puede interpretarse como una identificación por sector, lo cual no
está demostrado. Debe figurar como limitación semántica, no como validación de campo.

### E4. Posible fuga de textura GPU en `detTrackAO`

`pvDetail()` crea `const detTrackAO = ormTexture('orm_track', 0, [4.5, 40])` y lo pasa como uniform
del shader, pero no lo guarda como propiedad del material. `pvDispose()` sólo recorre
`map`, `normalMap`, `aoMap`, `roughnessMap`, `bumpMap`, `alphaMap` y `emissiveMap`; por inspección, la
`CanvasTexture` de `detTrackAO` queda fuera de la limpieza cuando `refreshPreviewTextures()` o
`PACK.changed()` reconstruyen materiales. No se midió el consumo de memoria; es un riesgo identificado
por lectura de código.

### E5. Afirmación de manifiesto no respaldada por el diff

`docs/PBR_VEGETATION_PHASE_2.md:170-171` afirma que `assets/MANIFIESTO.csv:180,184,188,192` «ahora
refleja correctamente en uso». `git diff main..pbr-materiales -- assets/MANIFIESTO.csv` está vacío:
esas filas ya decían `en uso` en `main`; el commit no cambió el manifiesto. La entrada histórica
`texturas_v5.json` sigue presente. No es un fallo funcional, pero sí una afirmación documental
inexacta sobre el cambio.

## 8. Riesgos técnicos

1. **PBR sólo en vista previa.** Aunque los slots de exportación no cambiaron, el efecto de AO,
   rugosidad y altura no viaja a AC/RBR. No se puede afirmar compatibilidad visual sin simuladores.
2. **Canales inferidos.** El orden R/G/B se apoya en nombres y estadísticas; una inversión entre AO y
   rugosidad no se detectaría con las pruebas actuales.
3. **Alfa multi-navegador.** El fallback de `createImageBitmap()` puede no honrar
   `premultiplyAlpha: 'none'`; en ese caso `takeAlpha()` opera sobre datos premultiplicados.
4. **Evidencia geográfica débil.** Sin GPS por foto ni sectores medidos, la clasificación dentro del
   radio es uniforme y depende de un centro hardcodeado.
5. **Punteros de integración.** Si la otra rama modifica `rebuild()`, `buildTrees()`, `PACK` o
   `pvMat()`, los conflictos serán semánticos además de textuales.
6. **Artefactos generados.** `index.html` y `version.json` deben regenerarse con `build.py` después
   de integrar; no deben resolverse a mano como si fueran código fuente.
7. **Default roto de árboles (E1).** Un llamador externo que omita `edgeBoost` no obtiene el patrón
   histórico prometido.
8. **Limpieza de GPU (E4).** Repetir regeneraciones de materiales podría acumular texturas; no medido.

## 9. Archivos que necesitan integración con la otra rama

| Archivo | Punto de contacto |
| --- | --- |
| `src/core.js` | `buildTrees(o, progress)`; mantener firma y significado de `spacingAt` / `kindAt`. Resolver E1. |
| `src/app.js` | `PACK.LIBNAMES`, `ORM_CACHE`, `pvOrm`, `pvDetail`, `pvDispose`, `VEGCLASS`, `rebuild()`, `vegSectorRows()`, `buildZip()`. Conflictos probables con elevación, OSM y UI. |
| `tests/pbr_materials.test.js` | Debe ejecutarse también después de integrar; verifica roles, canales y slots KN5. |
| `tests/pbr_vegetation.test.js` | Verifica defaults de árboles, clasificación y firma de `buildTrees`. Debe ampliarse con el default de E1. |
| `docs/PBR_VEGETATION_PHASE_2.md` | Contratos compartidos; corregir E2, E3 y E5. |
| `index.html` | Regenerar con `build.py` después de integrar `src/`. |
| `version.json` | Regenerar con `build.py`; no copiar el id actual como si fuera definitivo. |
| `assets/MANIFIESTO.csv` | No cambió; revisar sólo si se decide limpiar `texturas_v5.json`. |

Contratos que la otra rama debe respetar, según la documentación de Fase 2:

- `Core.buildTrees(o, progress)` con `spacingAt(x,y,h,slope)` y `kindAt(x,y,h)` sin cambios de firma.
- `VEGCLASS.evidence(x, y, ctx)` pura, con
  `ctx = { centro: [x,y], radio: metros, fotos: [{id,status,desc,src}] }`.
- `S.base.landAt(x,y)` como fuente de cubierta OSM/satélite.
- `PHOTOMAT.CENTER` y `PHOTOMAT.RADIUS` como únicos datos geográficos del piloto.
- Roles ORM estables: `orm_road`, `orm_road_e`, `orm_loose`, `orm_track`.
- `uv2` es sólo del visor; los exportadores generan sus propias UV.

## 10. Recomendaciones para la siguiente etapa

1. No integrar todavía en `main`: primero corregir o aceptar explícitamente E1 y E4.
2. Agregar una aserción de regresión que exija multiplicador de borde constante `3.5` cuando no se
   pasan parámetros opcionales, o corregir `treeEdgeFactor()` y su documentación para admitir
   explícitamente que el patrón por defecto cambió. La comparación directa
   `treeEdgeFactor(true, ..., null) === 3.5` falla con el código actual y no debe “arreglarse”
   cambiando la expectativa sin una decisión de diseño.
3. Guardar la textura `detTrackAO` en `material.userData` y liberarla en `pvDispose()`.
4. Corregir en `PBR_VEGETATION_PHASE_2.md` el conteo de fotos, la redacción del manifiesto y hacer
   explícito que `identificada` es evidencia general del radio, no identificación por sector.
5. Ejecutar una prueba de navegador con el preset cargado y capturar el visor antes de dar por cerrada
   la parte PBR.
6. Generar un ZIP de prueba con un tramo real y revisar `VEGETACION.txt` completo, no sólo `report()`.
7. Integrar con la otra rama apoyándose en los contratos anteriores; luego ejecutar de nuevo los tres
   tests, `node --check` y `build.py`.
8. Validar en AC y RBR antes de cualquier release. PR #2 y cualquier tag requieren autorización nueva.

## 11. Conclusión

El commit `dd0bd02` compila, pasa las pruebas disponibles y regenera el build de forma reproducible.
La implementación de PBR, alfa PNG, parámetros de árboles y clasificación de vegetación existe en
código real y está conectada a los flujos correspondientes. No obstante, **no está listo para
considerarse validado**: hay un error de compatibilidad en el default de `treeEdgeFactor` (E1), un
riesgo de fuga de textura (E4), tres inexactitudes documentales (E2, E3, E5) y una ausencia total de
validación visual en navegador o simulador. No se encontraron errores de sintaxis, rutas de preset ni
modificaciones a los formatos de exportación AC/RBR.

## 12. Seguimiento Fase 2.1 (correcciones sobre `dd0bd02`)

Las recomendaciones 1 a 4 de §10 quedaron atendidas en la rama `pbr-materiales`; las restantes siguen
vigentes. Este apartado actualiza el estado sin alterar el registro histórico de la auditoría.

| Hallazgo | Estado en Fase 2.1 | Evidencia |
| --- | --- | --- |
| E1 — default de `treeEdgeFactor` | **Corregido.** Sin `edgeBoost`, devuelve `3.5` constante en cualquier coordenada; el ruido de ~24 m sigue disponible con un valor explícito. | `src/core.js`, regresión en `tests/pbr_vegetation.test.js` |
| E2 — conteo de fotos | **Corregido en la documentación.** `AB_REF`: 12 fotos, 10 confirmadas, 2 sin confirmar, 3 confirmadas con lengas, 1 sin confirmar con lengas. | `docs/PBR_VEGETATION_PHASE_2.md` |
| E3 — alcance de la evidencia | **Corregido en la documentación.** Sin GPS por foto; `identificada` es evidencia general del radio, no identificación botánica por sector. | `docs/PBR_VEGETATION_PHASE_2.md` |
| E4 — textura `detTrackAO` / uniforms | **Corregido.** Registro de texturas por material, liberación de uniforms y de texturas compartidas sin doble `dispose`. | `src/app.js`, pruebas en `tests/pbr_materials.test.js` |
| E5 — manifiesto | **Corregido en la documentación.** `assets/MANIFIESTO.csv` no se modificó; las filas ya decían «en uso» en `main`. | `docs/PBR_VEGETATION_PHASE_2.md` |

Archivos modificados por las correcciones: `src/core.js`, `src/app.js`, `tests/pbr_vegetation.test.js`,
`tests/pbr_materials.test.js`, `docs/PBR_VEGETATION_PHASE_2.md`, este documento,
`docs/PBR_PHASE_2_1_REPORT.md` y los artefactos regenerados `index.html` / `version.json`.

Comandos ejecutados nuevamente: `node --check src/app.js`, `node --check src/core.js`,
`node tests/editor_textos.test.js`, `node tests/pbr_vegetation.test.js`,
`node tests/pbr_materials.test.js` y `python build.py`. Todos terminaron con exit 0; los recuentos y
salidas exactas están en `docs/PBR_PHASE_2_1_REPORT.md`. El build volvió a dejar el working tree sin
cambios inesperados más allá de los artefactos regenerados incluidos.

**Sigue pendiente y no se simuló:** validación visual en navegador/WebGL con el preset cargado,
validación en AC/RBR, generación de un ZIP real con `VEGETACION.txt` completo, integración con la rama
geográfica, activación/retiro de `MATLIB`, alineación del selector `.dds`, eliminación de la duplicación
de `PRESETS.list` y limpieza de la entrada `texturas_v5.json`.
