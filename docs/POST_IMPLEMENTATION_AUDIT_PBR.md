# Auditor├¡a t├⌐cnica post-implementaci├│n ΓÇö Fase 2 PBR / vegetaci├│n

Fecha: 2026-11-20. Alcance: auditor├¡a est├ítica, pruebas disponibles y build. No se implementaron
funcionalidades nuevas, no se hizo merge, no se toc├│ `main` y no se public├│ release.

> Nota de seguimiento: este documento conserva el estado de la auditor├¡a original sobre `dd0bd02`.
> Las correcciones posteriores de Fase 2.1 est├ín registradas en ┬º12 y en
> `docs/PBR_PHASE_2_1_REPORT.md`.

## 0. Identificaci├│n

| Dato | Valor verificado |
| --- | --- |
| Rama actual de trabajo | `integration/phase-2` |
| HEAD de la rama actual | `10363a2` (`10363a264e268be435f1792795650960308ddb3c`), igual que `main` |
| Rama auditada | `pbr-materiales` |
| Commit auditado | `dd0bd02` (`dd0bd021e44e30c5f455bfadbace836ced071050`) |
| Padre del commit auditado | `10363a2` |
| `main` | `10363a2` (sin cambios) |
| PR #2 / Release | Sin cambios; no se interactu├│ con ellos |

La rama actual `integration/phase-2` se cre├│ desde `main`, por lo que **no contiene a├║n el c├│digo de
Fase 2**. La auditor├¡a se realiz├│ sobre un worktree independiente en detached HEAD `dd0bd02`
(`C:\Users\Lucas\AppData\Local\Temp\opencode\audit-phase2`) para no modificar el workspace principal.
El ├║nico cambio que se incorpora a `integration/phase-2` es este documento.

Comandos de identificaci├│n ejecutados:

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
| `src/app.js` | +159 / ΓêÆ16 | Roles ORM, consumo PBR del visor, conservaci├│n de alfa PNG, `VEGCLASS`, logging, `VEGETACION.txt` y limpieza de materiales |
| `src/core.js` | +24 / ΓêÆ5 | Helpers puros de distribuci├│n de ├írboles y par├ímetros opcionales de `buildTrees` |
| `tests/pbr_materials.test.js` | +68 / ΓêÆ0 | Prueba de materiales PBR y alfa |
| `tests/pbr_vegetation.test.js` | +58 / ΓêÆ0 | Prueba de distribuci├│n y clasificaci├│n de vegetaci├│n |
| `docs/PBR_VEGETATION_PHASE_2.md` | +185 / ΓêÆ0 | Contratos, resultados y l├¡mites declarados |
| `index.html` | +185 / ΓêÆ23 | Artefacto regenerado por `build.py` |
| `version.json` | +4 / ΓêÆ4 | Build `2026.11.20+d745045`, base `10363a2` |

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

`git show --stat --oneline dd0bd02` confirma un ├║nico commit con ese conjunto de cambios.

## 2. Funcionalidades operativas

Se entiende por ΓÇ£operativaΓÇ¥ aqu├¡: implementada en c├│digo real, conectada a los flujos existentes y
verificada por al menos una prueba ejecutada. **No implica validaci├│n visual en navegador ni en
simulador**, salvo que se indique lo contrario.

### 2.1 Clasificaci├│n y consumo de mapas AO / rugosidad / altura

- `PACK.LIBNAMES` incorpora cuatro reglas expl├¡citas antes de la regla gen├⌐rica:
  `rg_west_dry_ao_rough_h.dds ΓåÆ orm_road`, `rg_east_dry_ao_rough_h.dds ΓåÆ orm_road_e`,
  `rg_gravel_loose_ao_rough_h.dds ΓåÆ orm_loose` y
  `rg_track_compacted_ao_rough_h.dds ΓåÆ orm_track`.
- No hay error de extensi├│n en el preset: `PRESETS.texBlob()` lee `*.png` pero `PRESETS.load()` crea
  los items de `PACK` con nombre `n + '.dds'` (`src/app.js:2094`), de modo que `PACK.classify()` ve
  nombres `.dds` y las reglas nuevas aplican.
- Los cuatro PNG reales del preset son 1024├ù1024 y opacos. Medias RGB medidas:
  oeste `[222.3, 213.3, 122.6]`, este `[222.3, 214.8, 101.0]`, suelta `[215.8, 216.6, 111.0]`,
  huella `[216.4, 209.9, 128.2]`.
- `ormRoleFor()` elige el rol por material; `ormChannelData()` replica R/G/B en los tres canales;
  `ormTexture()` crea `THREE.CanvasTexture` con `RepeatWrapping`.
- `pvOrm()` construye `THREE.MeshStandardMaterial` con `aoMap`, `roughnessMap` y `bumpMap` cuando el
  pack aporta los mapas. Si no los hay, se mantiene la ruta anterior `MeshPhongMaterial` /
  `MeshLambertMaterial`.
- `pvAdd()` agrega `uv2` copiando `uv` **s├│lo** cuando el material tiene `aoMap`, compatible con
  Three.js r128 (versi├│n cargada en `src/template.html:327`). El visor tiene `HemisphereLight` y
  `DirectionalLight`, necesarios para el material f├¡sico.
- La huella compactada se aplica como AO condicionado por el canal A de la m├íscara
  (`dm.a * 0.35`) dentro del shader de detalle.

### 2.2 Conservaci├│n de alfa en PNG del pack

- `takeAlpha()` extrae el alfa crudo a `cv.__alpha` y deja el `ImageData` opaco, con el mismo
  convenio que `ddsToCanvas()`.
- `fileToCanvas()` solicita `createImageBitmap(blob, { premultiplyAlpha: 'none' })` con fallback y
  guarda `__alpha` s├│lo si existe alg├║n p├¡xel con alfa Γëá 255.
- El PNG real `rg_stones_east.png` tiene 924195 p├¡xeles con alfa Γëá 255 sobre 1048576
  (**88,14 %**), por lo que el caso no es hipot├⌐tico.
- `ORM_CACHE` se invalida en `PACK.changed()`, de modo que un cambio de roles del pack regenera los
  canales.

### 2.3 Distribuci├│n de ├írboles

- `Core.buildTrees(o, progress)` conserva su firma y el significado de `spacingAt(x,y,h,slope)` y
  `kindAt(x,y,h)`.
- Se agregaron `treeCell`, `treeEdgeFactor` y `treeEdgeShrub` como funciones puras y los par├ímetros
  opcionales `seed`, `jitter`, `edgeBoost` y `edgeShrub`.
- `rebuild()` pasa `seed` derivado de `B.lat0`/`B.lon0`, `jitter: 1.35`, `edgeBoost: 3` y
  `edgeShrub: 0.55`.
- Los contratos `S.placed`, `obCleared`, `TREES_*`, materiales `tree/bark/leaves/lenga`, `blocks`,
  `lod` y `pvHide` no aparecen modificados en el diff.

### 2.4 Clasificaci├│n de vegetaci├│n e informe

- `VEGCLASS` implementa tres niveles: `identificada`, `estimada` y `procedural`, basados en texto de
  fotos y cobertura OSM/sat├⌐lite ya presente.
- `VEGCLASS.evidence()` es pura; `kindAt()` usa evidencia de lenga confirmada para llevar la
  probabilidad de con├¡fera a 0 dentro del piloto.
- `vegSectorRows()` muestrea cada 100 m y `buildZip()` agrega `VEGETACION.txt` junto a
  `MATERIALES.txt` sin modificar el formato de ese archivo.
- Los IDs reales usados como evidencia positiva son `480c2481`, `c7118f3d` y `944f2e2b`;
  `7b74f407` menciona lengas pero no est├í confirmada y queda como estimada.

### 2.5 Funcionalidades previas

- `tests/editor_textos.test.js` es id├⌐ntico entre `main` y `pbr-materiales` (`git diff` vac├¡o) y pasa
  tanto en `integration/phase-2` como en el worktree auditado.
- `build.py` regenera `index.html` y `version.json` sin dejar diferencias despu├⌐s del build en el
  worktree auditado (`git status --short` vac├¡o).
- Los slots KN5 (`txDiffuse`, `txMask`, `txDetailR/G/B/A`, `txDetailNM`) y la salida RBR
  (`track.obj`, `track.mtl`, `texturas/*.dds`) no aparecen modificados en el diff.

## 3. Funcionalidades parciales

| Funcionalidad | Estado real | Limitaci├│n |
| --- | --- | --- |
| Consumo PBR en visor | Implementado y verificado por c├│digo fuente y tests unitarios | No se ejecut├│ una prueba visual WebGL con el pack cargado; no se captur├│ render |
| Alfa PNG | Funci├│n `takeAlpha()` probada con p├¡xeles sint├⌐ticos y PNG real medido | La ruta completa `createImageBitmap` ΓåÆ canvas ΓåÆ material no se ejecut├│ en navegador |
| Compatibilidad AC/RBR | Verificaci├│n est├ítica de slots y formatos | No hay simulador AC/RBR instalado; no se valid├│ apariencia in-game |
| Piloto Aguas Blancas | Centro, radio y fotos reales del repo | No hay tramo con coordenadas por sector ni campa├▒a bot├ínica; no se valid├│ un recorrido real |
| Clasificaci├│n de vegetaci├│n | Funciones y CSV probados con fotos reales | La evidencia es texto de descripci├│n; no es un inventario bot├ínico ni tiene GPS por foto |
| Compatibilidad de defaults de ├írboles | Parcial / ver error E1 | El multiplicador de borde por defecto no reproduce el patr├│n hist├│rico |
| `VEGETACION.txt` | Funci├│n `report()` probada y llamada desde `buildZip()` | No se ejecut├│ una generaci├│n completa de ZIP con un tramo real |

## 4. Funcionalidades provisionales

- **Orden de canales** `R = AO`, `G = rugosidad`, `B = altura`: inferido del nombre del archivo y de
  estad├¡sticasRGB, no calibrado contra un material f├¡sico externo.
- **Mosaico** `repeat = [4.5, 40]` para tiras y `tile_m = 2`: aproximaci├│n visual documentada, no medici├│n.
- **`bumpScale = 0.02`** y el factor `0.35` del AO de huella: valores de vista previa, no par├ímetros
  exportados.
- **`PHOTOMAT.CENTER = [-54.592, -67.230]` y `RADIUS = 25000`**: datos ya presentes en el repo;
  no se agreg├│ ning├║n sector geogr├ífico nuevo.
- **Niveles de `VEGCLASS`**: heur├¡stica sobre expresiones regulares (`lenga(s)`, `pino(s)`), estado de
  confirmaci├│n y cubierta OSM/sat├⌐lite.
- **Zona del preset `ripio_rio_grande`**: marcada como `PROVISIONAL` en su propio `preset.json`.
- **`version.json`**: `id d745045b4513`, versi├│n `2026.11.20+d745045`, base `10363a2`; es un
  artefacto de build, no una declaraci├│n de release.

## 5. Funcionalidades pendientes

1. Integrar con la otra rama de GeoTIFF / elevaci├│n usando los contratos de `docs/PBR_VEGETATION_PHASE_2.md`.
2. Validar un piloto real de Aguas Blancas con coordenadas por sector y fotos bot├ínicas georreferenciadas.
3. Validar apariencia de los mapas PBR en navegador y en AC/RBR cuando haya simuladores disponibles.
4. Corregir los errores E1, E2, E3, E4 y E5 listados abajo antes de considerar el cambio como final.
5. Activar o retirar expl├¡citamente el c├│digo `MATLIB` inalcanzable (`active = false`).
6. Alinear el selector del Pack (`accept=".dds"`) con `PACK.add()`, que acepta PNG/JPG/WebP.
7. Hacer que `PRESETS.list` deje de duplicar manualmente `presets/pisos/ripio_rio_grande/preset.json`.
8. Incorporar `natural=tree` de Overpass si la otra rama llega a consultarlo; hoy no aparece en el repo.
9. Resolver la entrada fantasma `texturas_v5.json` en `assets/MANIFIESTO.csv` si se decide limpiar el manifiesto.
10. No hay acciones pendientes sobre PR #2 ni sobre releases; requieren autorizaci├│n expl├¡cita.

## 6. Pruebas ejecutadas y resultados reales

Todas las pruebas del commit auditado se ejecutaron en el worktree detached `dd0bd02`. Adem├ís, la
prueba base se ejecut├│ en `integration/phase-2`.

| Comando | Resultado |
| --- | --- |
| `node --check src/app.js` | Exit 0, sin salida |
| `node --check src/core.js` | Exit 0, sin salida |
| `node tests/editor_textos.test.js` | Exit 0. ├Ültima l├¡nea: `OK: sin NaN en los textos y cambios fuera del tramo recortados/borrados` |
| `node tests/pbr_vegetation.test.js` | Exit 0. 19 l├¡neas `ok`; ├║ltima: `OK: distribuci├│n y clasificaci├│n verificadas con datos reales del repo` |
| `node tests/pbr_materials.test.js` | Exit 0. 25 l├¡neas `ok`; ├║ltima: `OK: materiales PBR verificados con el c├│digo real` |
| `python build.py` | Exit 0. Salida: `index.html listo <car├ícter de bullet no legible por la consola> 2026.11.20+d745045` |
| `git status --short` despu├⌐s del build en el worktree | Vac├¡o: el build es reproducible respecto del commit |
| `node tests/editor_textos.test.js` en `integration/phase-2` | Exit 0, mismo `OK` que arriba |
| `git diff main..pbr-materiales -- tests/editor_textos.test.js` | Vac├¡o: prueba base sin cambios |

Salidas destacadas de `pbr_vegetation.test.js`:

```text
ok  fotos confirmadas con "lengas" ΓåÆ especie identificada ΓåÆ 480c2481,c7118f3d,944f2e2b
ok  foto sin confirmar con "lengas" ΓåÆ estimada, no identificada
ok  evidence fuera del radio ΓåÆ procedural
ok  rebuild pasa seed/jitter/edgeBoost/edgeShrub a Core.buildTrees
ok  firma de Core.buildTrees sin cambios
```

Salidas destacadas de `pbr_materials.test.js`:

```text
ok  R=AO, G=rugosidad, B=altura se extraen del mapa empaquetado ΓåÆ 222,222,222 | 213,213,213 | 122,122,122
ok  PACK.classify tiene una regla expl├¡cita por mapa _ao_rough_h ΓåÆ 4
ok  aoMap/roughnessMap/bumpMap cableados (R/G/B)
ok  uv2 se copia de uv cuando existe aoMap (Three r128)
ok  los slots KN5 siguen intactos
```

Verificaci├│n adicional de datos reales con scripts temporales fuera del repo:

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

`version.json` despu├⌐s del build:

```json
{
 "id": "d745045b4513",
 "date": "2026-11-20T22:14:05Z",
 "version": "2026.11.20+d745045",
 "base": "10363a264e268be435f1792795650960308ddb3c"
}
```

## 7. Errores encontrados

### E1. El comportamiento por defecto de `treeEdgeFactor` no es el hist├│rico

`src/core.js` original usaba un multiplicador constante:

```js
(base * base) / (sp * sp) * (edge ? 3.5 : 1) * (...)
```

La versi├│n auditada usa:

```js
(base * base) / (sp * sp) * treeEdgeFactor(edge, x, y, o.edgeBoost) * (...)
```

y, con default `edgeBoost = 3.5`, `treeEdgeFactor()` devuelve
`3.5 * (0.4 + 1.2 * vn2c(x / 24, y / 24, 405))`, es decir un ruido local entre 1,4 y 5,6, no 3,5.
Los comentarios afirman que los defaults ΓÇ£reproducen el c├│digo anteriorΓÇ¥. Con `seed = 0` s├¡ se
conservan `treeCell`, `r0`, las semillas de `cl`, los hashes de candidato y `edgeShrub = 1`; el
multiplicador de borde es la excepci├│n. La app pasa `edgeBoost: 3`, as├¡ que el tramo generado cambia
deliberadamente; el problema es el contrato para llamadores externos que no pasen el par├ímetro. No hay
test de regresi├│n para este default.

### E2. Conteo incorrecto de fotos en la documentaci├│n de Fase 2

`docs/PBR_VEGETATION_PHASE_2.md:165` afirma ┬½5 fotos confirmadas de `AB_REF`, 3 de ellas con lengas
citadas┬╗. Los datos reales de `AB_REF` son **12 fotos, 10 confirmadas, 2 sin confirmar, 3 confirmadas
con lengas y 1 sin confirmar con lengas**. El c├│digo y el test usan correctamente los 3 IDs
confirmados, pero el texto del documento es inexacto.

### E3. La evidencia fotogr├ífica se generaliza a todo el radio

`VEGCLASS.evidence()` no tiene coordenadas por foto. Si el centro del tramo cae dentro de 25 km,
**cualquier** sector dentro de ese radio recibe la misma evidencia `identificada` de lenga y
`kindAt()` fuerza `pine = 0` en toda el ├írea. La propia UI de fotos indica ┬½GPS: no tiene ┬╖ sector: sin
km (referencia general del camino)┬╗. Por dise├▒o es una referencia general, pero el nivel
`identificada` en `VEGETACION.txt` puede interpretarse como una identificaci├│n por sector, lo cual no
est├í demostrado. Debe figurar como limitaci├│n sem├íntica, no como validaci├│n de campo.

### E4. Posible fuga de textura GPU en `detTrackAO`

`pvDetail()` crea `const detTrackAO = ormTexture('orm_track', 0, [4.5, 40])` y lo pasa como uniform
del shader, pero no lo guarda como propiedad del material. `pvDispose()` s├│lo recorre
`map`, `normalMap`, `aoMap`, `roughnessMap`, `bumpMap`, `alphaMap` y `emissiveMap`; por inspecci├│n, la
`CanvasTexture` de `detTrackAO` queda fuera de la limpieza cuando `refreshPreviewTextures()` o
`PACK.changed()` reconstruyen materiales. No se midi├│ el consumo de memoria; es un riesgo identificado
por lectura de c├│digo.

### E5. Afirmaci├│n de manifiesto no respaldada por el diff

`docs/PBR_VEGETATION_PHASE_2.md:170-171` afirma que `assets/MANIFIESTO.csv:180,184,188,192` ┬½ahora
refleja correctamente en uso┬╗. `git diff main..pbr-materiales -- assets/MANIFIESTO.csv` est├í vac├¡o:
esas filas ya dec├¡an `en uso` en `main`; el commit no cambi├│ el manifiesto. La entrada hist├│rica
`texturas_v5.json` sigue presente. No es un fallo funcional, pero s├¡ una afirmaci├│n documental
inexacta sobre el cambio.

## 8. Riesgos t├⌐cnicos

1. **PBR s├│lo en vista previa.** Aunque los slots de exportaci├│n no cambiaron, el efecto de AO,
   rugosidad y altura no viaja a AC/RBR. No se puede afirmar compatibilidad visual sin simuladores.
2. **Canales inferidos.** El orden R/G/B se apoya en nombres y estad├¡sticas; una inversi├│n entre AO y
   rugosidad no se detectar├¡a con las pruebas actuales.
3. **Alfa multi-navegador.** El fallback de `createImageBitmap()` puede no honrar
   `premultiplyAlpha: 'none'`; en ese caso `takeAlpha()` opera sobre datos premultiplicados.
4. **Evidencia geogr├ífica d├⌐bil.** Sin GPS por foto ni sectores medidos, la clasificaci├│n dentro del
   radio es uniforme y depende de un centro hardcodeado.
5. **Punteros de integraci├│n.** Si la otra rama modifica `rebuild()`, `buildTrees()`, `PACK` o
   `pvMat()`, los conflictos ser├ín sem├ínticos adem├ís de textuales.
6. **Artefactos generados.** `index.html` y `version.json` deben regenerarse con `build.py` despu├⌐s
   de integrar; no deben resolverse a mano como si fueran c├│digo fuente.
7. **Default roto de ├írboles (E1).** Un llamador externo que omita `edgeBoost` no obtiene el patr├│n
   hist├│rico prometido.
8. **Limpieza de GPU (E4).** Repetir regeneraciones de materiales podr├¡a acumular texturas; no medido.

## 9. Archivos que necesitan integraci├│n con la otra rama

| Archivo | Punto de contacto |
| --- | --- |
| `src/core.js` | `buildTrees(o, progress)`; mantener firma y significado de `spacingAt` / `kindAt`. Resolver E1. |
| `src/app.js` | `PACK.LIBNAMES`, `ORM_CACHE`, `pvOrm`, `pvDetail`, `pvDispose`, `VEGCLASS`, `rebuild()`, `vegSectorRows()`, `buildZip()`. Conflictos probables con elevaci├│n, OSM y UI. |
| `tests/pbr_materials.test.js` | Debe ejecutarse tambi├⌐n despu├⌐s de integrar; verifica roles, canales y slots KN5. |
| `tests/pbr_vegetation.test.js` | Verifica defaults de ├írboles, clasificaci├│n y firma de `buildTrees`. Debe ampliarse con el default de E1. |
| `docs/PBR_VEGETATION_PHASE_2.md` | Contratos compartidos; corregir E2, E3 y E5. |
| `index.html` | Regenerar con `build.py` despu├⌐s de integrar `src/`. |
| `version.json` | Regenerar con `build.py`; no copiar el id actual como si fuera definitivo. |
| `assets/MANIFIESTO.csv` | No cambi├│; revisar s├│lo si se decide limpiar `texturas_v5.json`. |

Contratos que la otra rama debe respetar, seg├║n la documentaci├│n de Fase 2:

- `Core.buildTrees(o, progress)` con `spacingAt(x,y,h,slope)` y `kindAt(x,y,h)` sin cambios de firma.
- `VEGCLASS.evidence(x, y, ctx)` pura, con
  `ctx = { centro: [x,y], radio: metros, fotos: [{id,status,desc,src}] }`.
- `S.base.landAt(x,y)` como fuente de cubierta OSM/sat├⌐lite.
- `PHOTOMAT.CENTER` y `PHOTOMAT.RADIUS` como ├║nicos datos geogr├íficos del piloto.
- Roles ORM estables: `orm_road`, `orm_road_e`, `orm_loose`, `orm_track`.
- `uv2` es s├│lo del visor; los exportadores generan sus propias UV.

## 10. Recomendaciones para la siguiente etapa

1. No integrar todav├¡a en `main`: primero corregir o aceptar expl├¡citamente E1 y E4.
2. Agregar una aserci├│n de regresi├│n que exija multiplicador de borde constante `3.5` cuando no se
   pasan par├ímetros opcionales, o corregir `treeEdgeFactor()` y su documentaci├│n para admitir
   expl├¡citamente que el patr├│n por defecto cambi├│. La comparaci├│n directa
   `treeEdgeFactor(true, ..., null) === 3.5` falla con el c├│digo actual y no debe ΓÇ£arreglarseΓÇ¥
   cambiando la expectativa sin una decisi├│n de dise├▒o.
3. Guardar la textura `detTrackAO` en `material.userData` y liberarla en `pvDispose()`.
4. Corregir en `PBR_VEGETATION_PHASE_2.md` el conteo de fotos, la redacci├│n del manifiesto y hacer
   expl├¡cito que `identificada` es evidencia general del radio, no identificaci├│n por sector.
5. Ejecutar una prueba de navegador con el preset cargado y capturar el visor antes de dar por cerrada
   la parte PBR.
6. Generar un ZIP de prueba con un tramo real y revisar `VEGETACION.txt` completo, no s├│lo `report()`.
7. Integrar con la otra rama apoy├índose en los contratos anteriores; luego ejecutar de nuevo los tres
   tests, `node --check` y `build.py`.
8. Validar en AC y RBR antes de cualquier release. PR #2 y cualquier tag requieren autorizaci├│n nueva.

## 11. Conclusi├│n

El commit `dd0bd02` compila, pasa las pruebas disponibles y regenera el build de forma reproducible.
La implementaci├│n de PBR, alfa PNG, par├ímetros de ├írboles y clasificaci├│n de vegetaci├│n existe en
c├│digo real y est├í conectada a los flujos correspondientes. No obstante, **no est├í listo para
considerarse validado**: hay un error de compatibilidad en el default de `treeEdgeFactor` (E1), un
riesgo de fuga de textura (E4), tres inexactitudes documentales (E2, E3, E5) y una ausencia total de
validaci├│n visual en navegador o simulador. No se encontraron errores de sintaxis, rutas de preset ni
modificaciones a los formatos de exportaci├│n AC/RBR.

## 12. Seguimiento Fase 2.1 (correcciones sobre `dd0bd02`)

Las recomendaciones 1 a 4 de ┬º10 quedaron atendidas en la rama `pbr-materiales`; las restantes siguen
vigentes. Este apartado actualiza el estado sin alterar el registro hist├│rico de la auditor├¡a.

| Hallazgo | Estado en Fase 2.1 | Evidencia |
| --- | --- | --- |
| E1 ΓÇö default de `treeEdgeFactor` | **Corregido.** Sin `edgeBoost`, devuelve `3.5` constante en cualquier coordenada; el ruido de ~24 m sigue disponible con un valor expl├¡cito. | `src/core.js`, regresi├│n en `tests/pbr_vegetation.test.js` |
| E2 ΓÇö conteo de fotos | **Corregido en la documentaci├│n.** `AB_REF`: 12 fotos, 10 confirmadas, 2 sin confirmar, 3 confirmadas con lengas, 1 sin confirmar con lengas. | `docs/PBR_VEGETATION_PHASE_2.md` |
| E3 ΓÇö alcance de la evidencia | **Corregido en la documentaci├│n.** Sin GPS por foto; `identificada` es evidencia general del radio, no identificaci├│n bot├ínica por sector. | `docs/PBR_VEGETATION_PHASE_2.md` |
| E4 ΓÇö textura `detTrackAO` / uniforms | **Corregido.** Registro de texturas por material, liberaci├│n de uniforms y de texturas compartidas sin doble `dispose`. | `src/app.js`, pruebas en `tests/pbr_materials.test.js` |
| E5 ΓÇö manifiesto | **Corregido en la documentaci├│n.** `assets/MANIFIESTO.csv` no se modific├│; las filas ya dec├¡an ┬½en uso┬╗ en `main`. | `docs/PBR_VEGETATION_PHASE_2.md` |

Archivos modificados por las correcciones: `src/core.js`, `src/app.js`, `tests/pbr_vegetation.test.js`,
`tests/pbr_materials.test.js`, `docs/PBR_VEGETATION_PHASE_2.md`, este documento,
`docs/PBR_PHASE_2_1_REPORT.md` y los artefactos regenerados `index.html` / `version.json`.

Comandos ejecutados nuevamente: `node --check src/app.js`, `node --check src/core.js`,
`node tests/editor_textos.test.js`, `node tests/pbr_vegetation.test.js`,
`node tests/pbr_materials.test.js` y `python build.py`. Todos terminaron con exit 0; los recuentos y
salidas exactas est├ín en `docs/PBR_PHASE_2_1_REPORT.md`. El build volvi├│ a dejar el working tree sin
cambios inesperados m├ís all├í de los artefactos regenerados incluidos.

**Sigue pendiente y no se simul├│:** validaci├│n visual en navegador/WebGL con el preset cargado,
validaci├│n en AC/RBR, generaci├│n de un ZIP real con `VEGETACION.txt` completo, integraci├│n con la rama
geogr├ífica, activaci├│n/retiro de `MATLIB`, alineaci├│n del selector `.dds`, eliminaci├│n de la duplicaci├│n
de `PRESETS.list` y limpieza de la entrada `texturas_v5.json`.
