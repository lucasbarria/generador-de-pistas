# Fase 2 — Consumo PBR y clasificación de vegetación (rama `pbr-materiales`)

Estado: **implementado y corregido en Fase 2.1**; verificado con pruebas de funciones reales, chequeo de
sintaxis y build reproducible. **Sin validación visual en navegador/WebGL ni en AC/RBR.** Sin merge, sin
tag/release y sin tocar `main` (el PR #2 de la rama de optimización queda exactamente como estaba).
Base: commit `10363a2`; correcciones sobre `dd0bd02`.

## 1. Alcance

| Tema | Qué se hizo | Qué NO se hizo |
| --- | --- | --- |
| Mapas `*_ao_rough_h` | Clasificados por rol y consumidos en el visor 3D | No se cambiaron los formatos de exportación |
| PNG del preset | Se conserva el alfa real (`rg_stones_east.png`) | No se cambió el contrato DDS (`__alpha` = brillo/especular) |
| Distribución de árboles | Parámetros opcionales para grilla/ franja, con valores por defecto históricos | No se cambió la firma de `Core.buildTrees` ni `spacingAt`/`kindAt` |
| Vegetación | Clasificación en tres niveles con evidencia del repo | No se inventaron especies ni se usó GeoTIFF/elevación nueva |
| Exportadores | Sin cambios (KN5, RBR, OBJ/MTL, `MATERIALES.txt`) | No se prometió compatibilidad visual en simuladores (no instalados) |

## 2. Contrato de los mapas AO / rugosidad / altura

Los cuatro PNG `*_ao_rough_h.png` del preset `ripio_rio_grande` empaquetan tres canales:

| Canal | Significado | Uso en el visor |
| --- | --- | --- |
| **R** | AO (oclusión ambiental) | `MeshStandardMaterial.aoMap` (en las tiras de camino, además en la huella) |
| **G** | Rugosidad | `MeshStandardMaterial.roughnessMap` (`roughness = 1` → rugosidad efectiva ≈ G/255) |
| **B** | Altura | `MeshStandardMaterial.bumpMap` (`bumpScale = 0.02`, sólo vista previa) |

Resumen del contrato: R = AO, G = rugosidad, B = altura (en ese orden).

El orden se infiere del nombre del archivo y de las estadísticas medidas sobre los PNG reales del repo
(medias RGB: oeste `[222, 213, 123]`, este `[221, 215, 100]`, grava suelta `[217, 216, 112]`,
huella `[220, 210, 129]`). **No es una calibración de laboratorio**: AO y rugosidad altos y altura media
son coherentes con ese orden, pero no fue validado con un material físico externo.

### Roles y destino

| Archivo (`*.dds` dentro del Pack) | Rol `PACK.LIBNAMES` | Material del visor |
| --- | --- | --- |
| `rg_west_dry_ao_rough_h.dds` | `orm_road` | tiras `rs_*` del sector oeste, `gravel`, `clay` |
| `rg_east_dry_ao_rough_h.dds` | `orm_road_e` | tiras `rs_*` del sector este |
| `rg_gravel_loose_ao_rough_h.dds` | `orm_loose` | material `loose` |
| `rg_track_compacted_ao_rough_h.dds` | `orm_track` | AO del canal R sobre la huella pintada en la máscara A de las tiras |

Antes de este cambio caían en la regla genérica `/^rg_[a-z0-9_]+\.dds$/ → none`; por eso se descargaban
(~8 MB) y no se usaban. Las reglas explícitas van **antes** de la genérica, que queda intacta para los
demás `rg_*`.

Detalles de implementación:

- `ormChannelData()` replica el canal elegido en R/G/B para que `aoMap` (rojo) y `roughnessMap` (verde)
 lean el valor correcto; el lienzo resultante es opaco.
- `ormRoleFor(k, isEast)` decide el rol por material. En las tiras usa un mosaico aproximado
  (`repeat = [4.5, 40]`, baldosa de 2 m sobre una tira de 80 m). Es una aproximación visual, no una medición.
- `pvOrm()` crea el `MeshStandardMaterial` sólo cuando el Pack trae el mapa; si no, se mantienen
  `MeshPhongMaterial`/`MeshLambertMaterial` y el shader de detalle anterior.
- Three.js r128 lee `aoMap` desde `uv2`: `pvAdd()` copia `uv` a `uv2` **sólo** en el objeto 3D cuando el
  material tiene `aoMap`. La geometría exportable no se modifica.
- `pvDispose()` libera las texturas **registradas por material**: slots estándar y uniforms del shader
  (`detR/G/B/A`, `detMask`, `detTrackAO` y los bloques del terreno). Un registro de usuarios evita
  liberar dos veces una textura compartida y espera al último material que la usa (Fase 2.1).
- `PACK.changed()` invalida la caché de canales y llama a `refreshPreviewTextures()`, que descarta y
  reconstruye los materiales; al cambiar roles del Pack hay que regenerar el tramo (comportamiento ya
  documentado en la UI).

### Exportadores (contrato sin cambios)

- **AC / KN5**: se conservan los slots `txDiffuse`, `txMask`, `txDetailR/G/B/A`, `txDetailNM` y el shader
  `ksMultilayer_fresnel_nm`. `docs/biblioteca_materiales.md` sigue vigente: AC no lleva mapas PBR separados.
- **RBR**: `track.obj`, `track.mtl`, `texturas/*.dds` DXT1/DXT5 y `rbr_datos.json` sin cambios.
- **ZIP**: `MATERIALES.txt` sigue igual; se agrega `VEGETACION.txt` (informe nuevo, ver §4).

## 3. Alfa de los PNG del Pack

`ddsToCanvas()` guarda el alfa DDS en `cv.__alpha` y deja el canvas opaco para evitar premultiplicación.
`fileToCanvas()` hacía `drawImage()` directo con PNG, así que `rg_stones_east.png` (transparencia real)
llegaba sin `__alpha` a `RGLIB.sprites()` y las piedras recortadas se perdían.

Ahora `fileToCanvas()` pide `createImageBitmap(blob, { premultiplyAlpha: 'none' })` (con fallback),
extrae el alfa con `takeAlpha()` y sólo marca `cv.__alpha` cuando existe alfa != 255. Los PNG opacos —
incluidos los cuatro ORM y las normales— siguen exactamente igual que antes.

## 4. Vegetación: evidencia, tipos y procedural

### Niveles (definidos en `VEGCLASS`)

| Nivel | Cuándo se usa | Ejemplo real del repo |
| --- | --- | --- |
| **identificada** | Foto confirmada cuya descripción menciona un taxón | 3 de 10 fotos confirmadas: `480c2481`, `c7118f3d`, `944f2e2b` citan *lengas* en `AB_REF` |
| **estimada** | Foto sin confirmar, o cubierta OSM/satélite | 1 de 2 fotos sin confirmar (`7b74f407`) cita lengas → estimada; `wood/scrub/grass` → tipo de cubierta, **no** especie |
| **procedural** | Sin evidencia local (fuera del radio del piloto o sin foto con taxón) | `VEGCLASS.evidence()` devuelve `procedural` cuando no hay centro, foto o distancia válida |

Reglas estrictas:

- `VEGCLASS.foto(p)` devuelve evidencia **sólo** si el texto de la foto contiene `lenga(s)` o `pino(s)`.
  No se infieren especies del bioma, de la latitud ni del nombre de un preset.
- Una foto sin `status === 'confirmada'` nunca produce nivel `identificada`.
- Donde hay lenga identificada, `kindAt` pone probabilidad de conífera a 0. No se agrega ninguna especie
  nueva al código: se reutilizan los tipos ya presentes (`broadleaf`/`lenga`, conífera, arbusto).
- Las fotos de `AB_REF` son de **superficie de camino y banquina**; sólo las tres confirmadas que citan
  lengas se usan como evidencia botánica, y aun así se reportan como «lenga citada en foto confirmada»,
  no como inventario.

### Alcance geográfico de la evidencia (corrección E3)

`AB_REF` contiene **12 fotos**: **10 confirmadas** y **2 sin confirmar**. Tres de las confirmadas citan
«lengas» (`480c2481`, `c7118f3d`, `944f2e2b`) y una sin confirmar también las cita (`7b74f407`).
**Ninguna foto tiene coordenadas GPS individuales**: la interfaz las describe como «GPS: no tiene ·
sector: sin km (referencia general del camino)».

Por eso `VEGCLASS.evidence()` no identifica especies por sector. La evidencia se aplica como **referencia
general del radio** `PHOTOMAT.RADIUS = 25000` alrededor de `PHOTOMAT.CENTER`. En `VEGETACION.txt`:

- `identificada` = taxón citado en una foto confirmada del repositorio; **no** es identificación botánica
  de campo ni inventario por sector.
- `estimada` = mención en foto sin confirmar o cubierta OSM/satélite; no afirma una especie.
- `procedural` = fuera del radio o sin evidencia utilizable.

No se agregaron coordenadas, sectores, fotos ni especies que no estén en el repositorio.

### Distribución (`Core.buildTrees`)

Parámetros **opcionales**. Al omitirlos se reproduce el patrón histórico; la aplicación Fase 2 los pasa
explícitamente para solicitar manchones y claros:

| Parámetro | Default al omitir | Valor usado en Fase 2 | Efecto |
| --- | --- | --- | --- |
| `seed` | `0` | derivado de `B.lat0`/`B.lon0` | estable por tramo; otra semilla = otro patrón |
| `jitter` | `1` | `1.35` | menos alineamientos de grilla |
| `edgeBoost` | `3.5` constante (`edge ? 3.5 : 1`) | `3` | densidad con manchones de ~24 m en la franja del camino |
| `edgeShrub` | `1` | `0.55` | claros entre arbustos (evita «pared» vegetal) |

`treeEdgeFactor()` devuelve `3.5` fijo cuando `edgeBoost` no se proporciona (también con `null`); la
variación espacial sólo se activa con un valor explícito. La regresión está en
`tests/pbr_vegetation.test.js`. `treeCell`, `treeEdgeFactor` y `treeEdgeShrub` son funciones puras; la firma
`buildTrees(o, progress)` y el significado de `spacingAt`/`kindAt` no cambiaron.

### Informe en el ZIP

`VEGETACION.txt` enumera sectores de 100 m con `desde_m`, `hasta_m`, `lat`, `lon`, `cubierta`,
`clasificacion`, `nivel`, `tipo`, `evidencia_foto`. Encabeza el CSV con una aclaración explícita de los
tres niveles y de que no se declaran especies ausentes en las fotos revisadas.

## 5. Contratos compartidos para integración posterior

Para el trabajo paralelo de GeoTIFF/elevación (no tocado aquí):

1. `Core.buildTrees(o, progress)` sigue recibiendo `spacingAt(x,y,h,slope)` y `kindAt(x,y,h)` con el mismo
   significado. Los nuevos campos (`seed`, `jitter`, `edgeBoost`, `edgeShrub`) son opcionales; pasarlos o no
   no rompe nada. Si la elevación nueva cambia `h`, `kindAt` ya lo recibe.
2. `VEGCLASS.evidence(x, y, ctx)` es pura. `ctx = { centro:[x,y], radio:metres, fotos:[{id,status,desc,src}] }`.
   El centro se calcula con `S.base.P.fwd(PHOTOMAT.CENTER[0], PHOTOMAT.CENTER[1])`; si `P.fwd` no existe,
   el clasificador degrada a `procedural` sin lanzar errores. Un futuro módulo puede aportar más fotos
   confirmadas al mismo `ctx.fotos` sin tocar el generador.
3. `S.base.landAt(x,y)` sigue siendo la fuente de cubierta OSM/satélite (`wood`, `scrub`, `grass`,
   `wetland`, `farmland`, `urban`, `rock`, `sand`, `none`). `VEGCLASS.CUBIERTA` sólo etiqueta esa cubierta;
   no la reemplaza.
4. `PHOTOMAT.CENTER = [-54.592, -67.230]`, `PHOTOMAT.RADIUS = 25000` m son los datos ya presentes en
   `src/app.js`. No se agregó ningún sector geográfico nuevo.
5. Los roles `orm_road`, `orm_road_e`, `orm_loose`, `orm_track` son estables. Si se incorporan más mapas
   empaquetados, agregar su regla en `PACK.LIBNAMES` **antes** de `/^rg_[a-z0-9_]+\.dds$/` y documentar
   el orden de canales aquí.
6. `uv2` se genera sólo en el visor. El importador GeoTIFF no debe depender de él: los exportadores
   generan sus propias UV (y el script RBR usa `UV_DIFFUSE_2`).

## 6. Validación realizada

Comandos ejecutados en este clone (ramo `pbr-materiales`):

```
node --check src/app.js
node --check src/core.js
node tests/editor_textos.test.js
node tests/pbr_vegetation.test.js
node tests/pbr_materials.test.js
python build.py
```

Resultados:

- `editor_textos`: `OK: sin NaN en los textos y cambios fuera del tramo recortados/borrados`.
- `pbr_vegetation`: 22 comprobaciones sobre funciones reales y las fotos de `AB_REF`; agrega la regresión
  E1 (`edgeBoost` omitido → `3.5` constante) y verifica que la app sigue pasando `edgeBoost: 3`.
- `pbr_materials`: 37 comprobaciones sobre `takeAlpha`, extracción R/G/B, las cuatro reglas de
  clasificación, el cableado `aoMap`/`roughnessMap`/`bumpMap`, `uv2`, el AO de huella, los slots KN5 y la
  liberación de uniforms/texturas compartidas (E4).
- `build.py` regeneró `index.html` y `version.json` desde `src/`: versión `2026.11.20+8770047`
  (`id 87700470490b`, base `dd0bd02`), sobre la base del commit auditado.

### Límites de la validación

- **Piloto Aguas Blancas: validación parcial.** Se usaron los datos que ya están en el repo: centro,
  radio de 25 km y `AB_REF` con 12 fotos (10 confirmadas, 2 sin confirmar; 3 confirmadas y 1 sin confirmar
  citan lengas). Las fotos no tienen GPS individual. No hay un tramo con coordenadas por sector ni un
  juego de fotos botánicas de campo: **no se validó un recorrido real ni se afirma un resultado de campo**.
  La evidencia es general del radio; fuera de él el clasificador marca `procedural`.
- **Sin validación visual en navegador/WebGL.** No se ejecutó el visor con el preset cargado ni se capturó
  un render. La compatibilidad con Three.js r128, `uv2` para `aoMap`, la alfa PNG y la liberación GPU se
  verificaron por código y tests de funciones reales, **no** por una prueba visual.
- No hay simulador AC/RBR instalado: no se verificó la apariencia dentro de esos juegos. Sí se verificó
  que los formatos y slots de exportación no cambiaron (tests de código + revisión de `build.py`).
- `assets/MANIFIESTO.csv` **no se modificó** en Fase 2 ni en Fase 2.1: las filas 180, 184, 188 y 192 ya
  decían «en uso» en `main`. La entrada histórica `texturas_v5.json` de la línea 194 sigue presente sin
  cambios y debe tratarse como registro histórico, no como evidencia de este trabajo.

## 7. Pendientes documentados (fuera de este cambio)

Detectados en la auditoría y **no** implementados para no ampliar el riesgo:

- `MATLIB` (biblioteca CC0) sigue con `active = false`: faltan los controles DOM `matSrc/libDl/libExp/
  libImp/libInfo`. Es código existente inalcanzable, no se activó.
- El selector del Pack acepta sólo `.dds` en la UI aunque `PACK.add` ya acepta PNG/JPG/WebP; alinearlo
  requiere decidir la política de persistencia.
- `PRESETS.list` duplica a mano el contenido de `presets/pisos/ripio_rio_grande/preset.json`; hacer que el
  JSON sea la fuente requiere `fetch` y un test de igualdad.
- La biblioteca no consume `natural=tree` de Overpass (no aparece en el repo); la cobertura sigue viniendo
  de teselas OSM + máscara satelital.
- El comentario de `txDetailA` en el generador KN5 sigue siendo ambiguo; se dejó para no tocar exportación.
- Falta una prueba visual en navegador con el preset cargado y una validación en AC/RBR; no se simuló ninguna.
- La entrada `texturas_v5.json` permanece en `assets/MANIFIESTO.csv` sin archivo equivalente en el repo;
  no se limpió para no ampliar el alcance de Fase 2.1.
