# H4 — Propuesta de assets para vegetación y entorno regional

Documento T3. Preparado el 2026-11-22 por OpenCode. **Investigación sin integrar**: no se descargó ningún asset al repo, no se modificó `src/`, `config/`, `tests/`, la pista instalada ni AC. Es insumo para aprobación del hito H4 de `docs/ROADMAP_REALISMO.md:160-166`.

## 0. Alcance y reglas

- H4 exige coirón y claros de suelo desnudo visibles en S1/S3/S4/S6, sin patrón repetitivo, perfil regional parametrizable y licencia registrada de cada asset (`ROADMAP_REALISMO.md:164`). H3+ y H6 siguen **sin aprobación** para implementación.
- Estado actual: el KN5 generado informa **0 árboles** y 0 triángulos de bosque en el control de calidad; la cobertura de pasto se resuelve con `tuft`/`farland` y detalle `ml_det_grass*`, sin identidad botánica verificada (`textures_inventory_detailed.md:104,156`; `ROADMAP_REALISMO.md:48`).
- **Advertencia botánica:** no se encontró ningún asset con licencia verificable que represente explícitamente coirón patagónico (*Festuca pallescens*, *Stipa* spp.) ni flora fueguina. Todos los candidatos son **análogos visuales** de estepa seca (Karoo/Namaqualand, praderas secas, materiales fotogramétricos). No se debe etiquetar ninguno como especie patagónica sin evidencia botánica; las 12 fotos disponibles no tienen GPS individual (`ROADMAP_REALISMO.md:165`).
- Política de licencias: solo CC0/CC BY/CC BY-SA/dominio público, con registro de procedencia (`ROADMAP_REALISMO.md:34`; `docs/DIRECTIVA_REALISMO_VISUAL.md:102,224`). Todo lo marcado **NO VERIFICADO** queda fuera de la propuesta aplicable.

**Convención:** los triángulos y tamaños son los declarados por la ficha del asset al 2026-11-22. No se descargaron archivos para medirlos localmente. Las estimaciones de rendimiento son hipótesis a validar con H6, no mediciones.

---

## 1. Catálogo candidato (solo licencia verificable)

### 1.1 Coirón / pastos de estepa

| Asset | Autor | Ficha | Licencia | Formato | Tris | LOD | Uso propuesto |
|---|---|---|---|---|---:|---|---|
| Wild Rooibos Bush | James Ray Cock / Jenelle van Heerden | https://polyhaven.com/a/wild_rooibos_bush | CC0 — https://polyhaven.com/license | BLEND/glTF/FBX/USD | 76.521 | Sí | **Caballo de batalla**: mata baja seca, multi-tallo; recolorir a pajizo. 2,29 × 0,85 × 0,54 m; 4,1–5,7 MB |
| Grass Bermuda 01 | Rico Cilliers | https://polyhaven.com/a/grass_bermuda_01 | CC0 — https://polyhaven.com/license | BLEND/glTF/FBX/USD | 223.596 | No | Primer plano recolorido a coirón; verde-amarillento, 2,6–7,9 MB |
| Withered Grass (textura) | Charlotte Baglioni | https://polyhaven.com/a/withered_grass | CC0 — https://polyhaven.com/license | JPG/PNG/EXR, BLEND, glTF | — | — | **Mejor análogo visual de coirón seco**: hojas quebradizas marrones/tan; 2 × 2 m, 1K-JPG ≈1,1 MB |
| Grass Ground (textura) | Charlotte Baglioni | https://polyhaven.com/a/grass_ground | CC0 — https://polyhaven.com/license | JPG/PNG/EXR, BLEND, glTF | — | — | Capa de transición pasto–tierra; 2,51 × 2,51 m |
| Sparse Grass (textura) | Amal Kumar | https://polyhaven.com/a/sparse_grass | CC0 — https://polyhaven.com/license | JPG/PNG/EXR, BLEND, glTF | — | — | Cobertura rala con tierra vista; acorde a estepa |
| Shrub 03 / Shrub 04 | Rico Cilliers | https://polyhaven.com/a/shrub_03 · https://polyhaven.com/a/shrub_04 | CC0 — https://polyhaven.com/license | BLEND/glTF/FBX/USD | 16.955 / 47.813 | Sí | Scattering masivo de matas bajas; recolorir |

**Descartados:** `Grass Medium 01` (1.606.633 tris) y `Grass Medium 02` (1.043.926 tris, sin LOD) por peso; `Grass Wispy` de Quaternius/Poly Pizza porque la licencia global vigente es **QAL v1.0** (28/8/2026, https://quaternius.com/license.html), permisiva pero **no CC0/CC BY** y con prohibición de redistribuir assets como assets.

### 1.2 Matas / arbustos patagónicos

| Asset | Autor | Ficha | Licencia | Tris | LOD | Uso propuesto |
|---|---|---|---|---:|---|---|
| Wild Rooibos Bush | James Ray Cock / Jenelle van Heerden | https://polyhaven.com/a/wild_rooibos_bush | CC0 | 76.521 | Sí | Mata seca baja dominante en S1/S3/S4/S6 |
| Searsia Lucida | James Ray Cock / Jenelle van Heerden | https://polyhaven.com/a/searsia_lucida | CC0 | 841.648 | Sí | Ejemplares puntuales, nunca en masa; 4,78 × 2,84 × 2,34 m |
| Didelta Spinosa | Jenelle van Heerden | https://polyhaven.com/a/didelta_spinosa | CC0 | 694.671 | Sí | Recolorir a ocre; tallos retorcidos, uso aislado |
| Othonna Cerarioides | James Ray Cock / Jenelle van Heerden | https://polyhaven.com/a/othonna_cerarioides | CC0 | 651.641 | Sí | Moderación: suculenta arbustiva, estepa más seca |
| Searsia Burchellii | James Ray Cock / Jenelle van Heerden | https://polyhaven.com/a/searsia_burchellii | CC0 | 1.427.042 | Sí | Solo referencia/ejemplar único; 8,36 × 5,06 × 3,25 m |
| Dry bush | Luis Gustavo | https://sketchfab.com/3d-models/dry-bush-1c2983644d6243f7993c3d8cbd11fe0d | CC BY 4.0 — https://creativecommons.org/licenses/by/4.0/ | 12 | No declarado | Card/billboard con atribución obligatoria; formato de descarga NO VERIFICADO |

**Descartados:** `Low Poly Desert Shrub – Dry Bush` (ficha incompleta, licencia NO VERIFICADA) y `Vaious vegetation sprites` de OpenGameArt (mezcla CC BY, CC BY-SA, GPL, OGA-BY y CC0 sin distinción por archivo).

### 1.3 Piedras

| Asset | Autor | Ficha | Licencia | Tris | LOD | Uso propuesto |
|---|---|---|---|---:|---|---|
| Namaqualand Rocks 01 | Greg Zaal / Jenelle van Heerden | https://polyhaven.com/a/namaqualand_rocks_01 | CC0 | 160.716 | Sí | Piedras planas de cuarzo: ripio de estepa |
| Namaqualand Stones 01 | Greg Zaal / Jenelle van Heerden | https://polyhaven.com/a/namaqualand_stones_01 | CC0 | 106.602 | Sí | Guijarros desgastados: bancos de grava |
| Namaqualand Boulders 01 | Greg Zaal / Jenelle van Heerden | https://polyhaven.com/a/namaqualand_boulders_01 | CC0 | 76.590 | Sí | Bolos pequeños, buen equilibrio peso/detalle |
| Namaqualand Boulder 02 | Greg Zaal / Rico Cilliers | https://polyhaven.com/a/namaqualand_boulder_02 | CC0 | 183.681 | Sí | **Mejor boulder** para taludes; arenisca estratificada |
| Namaqualand Boulder 05 | Jenelle van Heerden / Dario Barresi | https://polyhaven.com/a/namaqualand_boulder_05 | CC0 | 117.622 | Sí | Piedra mediana seca y estratificada |
| Rock 07 / Rock 09 | Jenelle van Heerden | https://polyhaven.com/a/rock_07 · https://polyhaven.com/a/rock_09 | CC0 | 27.830 / 23.280 | Sí | Cascajo menudo para scatters densos |
| Bark Debris 01 / Dry Quiver Leaf | Greg Zaal / Jenelle van Heerden / Rico Cilliers | https://polyhaven.com/a/bark_debris_01 · https://polyhaven.com/a/dry_quiver_leaf | CC0 | 362.632 / 147.596 | Sí | Detalle de lecho seco, uso puntual |

Todos con licencia centralizada https://polyhaven.com/license. Fallback liviano: `3TD Starter Pack #1` de Ron Kapaun (https://opengameart.org/content/3td-starter-pack-1, CC0, DAE + texturas) y `Nature Kit` de Kenney (https://kenney.nl/assets/nature-kit, CC0, low-poly solo para blockout).

### 1.4 Suelo desnudo

| Asset | Autor | Ficha | Licencia | Formato | Uso propuesto |
|---|---|---|---|---|---|
| Dry Ground Rocks | Rob Tuytel | https://polyhaven.com/a/dry_ground_rocks | CC0 | JPG/PNG/EXR, BLEND, glTF | Barro agrietado con piedras; **macro/micro de suelo patagónico seco**, 4 × 4 m |
| Dirt Aerial 03 | Rob Tuytel | https://polyhaven.com/a/dirt_aerial_03 | CC0 | JPG/PNG/EXR, BLEND, grava y fragmentos | Terreno a distancia, 25 × 25 m |
| Brown Mud Dry | Rob Tuytel | https://polyhaven.com/a/brown_mud_dry | CC0 | JPG/PNG/EXR, BLEND, glTF | Detalle de primer plano, 1,3 × 1,3 m |
| Ground 109 | Lennart Demes / ambientCG | https://ambientcg.com/view?id=Ground109 | CC0 — https://docs.ambientcg.com/license/ | ZIP JPG/PNG PBR | Beige/marrón con grava; 2,8 × 2,8 m |
| Ground 110 | Lennart Demes / ambientCG | https://ambientcg.com/view?id=Ground110 | CC0 — https://docs.ambientcg.com/license/ | ZIP JPG/PNG PBR | Marrón/gris rocoso; 2,1 × 2,1 m |
| Ground 100 | Lennart Demes / ambientCG | https://ambientcg.com/view?id=Ground100 | CC0 — https://docs.ambientcg.com/license/ | ZIP JPG/PNG PBR | Lecho de río/erosión; zonas húmedas |
| Ground Textures Free | ForKotLow | https://opengameart.org/content/ground-textures-free | CC0 | JPG 1024² | Fallback liviano (`dry_grass.jpg`, `ground.jpg`, <700 KB c/u) |
| Ground Outdoors – Long Dry Grass | Keith333 | https://opengameart.org/content/ground-outdoors-long-dry-grass-seamless-texture-with-normalmap-2 | CC BY 3.0 — https://creativecommons.org/licenses/by/3.0/ | JPG color + normal | Solo si se acepta atribución; 464 KB + 1,1 MB |

`ambientCG Ground 092/093/094` quedan **NO VERIFICADOS** (la API no devolvió datos). `Ground 031` es más árido que Tierra del Fuego: usar con cautela.

### 1.5 Alambrados

| Asset | Autor | Ficha | Licencia | Tris | Uso propuesto |
|---|---|---|---|---:|---|
| Barbed Wire | JamesWhite | https://opengameart.org/content/barbed-wire | CC0 | No declarado | **Mejor opción rural liviana**: alambre de púa, textura 128², ZIP 225,6 KB |
| 3TD Starter Pack #1 | Ron Kapaun / 3TD Studios | https://opengameart.org/content/3td-starter-pack-1 | CC0 | No declarado | Cerco de púa + campo + rocas, pack coherente; ZIP 22,2 MB |
| Wire Fence | Pixel-bit (modelo de Hannes Lissner) | https://sketchfab.com/3d-models/wire-fence-a9fd3ae41f744b9bb8becb64180a1231 | CC BY 4.0 | 212 | Muy ligero; requiere atribución; formato de descarga NO VERIFICADO |
| Barbed Wire Fence | John Doe | https://sketchfab.com/3d-models/barbed-wire-fence-f1c1c8e8052a41b7aa10e4a60fa0bcb9 | CC BY 4.0 | 200 | Ideal para tramos largos; requiere atribución |
| Fence 3D | PagDev | https://opengameart.org/content/fence-3d | CC0 | 36 verts (<100 tris) | Fallback mínimo; texturas 1024² |
| Modular Chainlink Fence Set | FrodoUndead | https://sketchfab.com/3d-models/modular-chain-link-fence-set-bd85a8005ff0403cab2f1e9845016b8f | CC BY 4.0 | 3.100 | Más industrial; solo si se acepta estética de cerca perimetral |

**Descartados:** `Fence barbed wire` de Rogue Developer (CC BY-NC, no comercial), `Low-poly fences` de Blender Foundation/by Lamoot (BY3, estilizado), `Modular Chain Link Fence` de Poly Haven (CC0 pero industrial, 89.232 tris sin LOD). `Low Poly Steel Fence with Concrete` de hernandack (OGA, CC0) es periurbano: baja prioridad.

---

## 2. Presupuesto, LOD y draw calls (hipótesis a medir en H6)

Referencia del build actual: KN5 con **1.684.599 vértices / 2.100.846 triángulos / 143 materiales / 293 texturas** y 1208 mallas exportables (`run_20261122_195319_export_visual_v3/notes.md`). El generador ya particiona en bandas de 100 m (`MAX_KM=20`) y tiene LOD procedural para vegetación y piedras (`core.js:1043-1066,1226+`), pero **no hay medición de FPS ni pops** (`ROADMAP_REALISMO.md:52`).

| Capa | Rango | Geometría propuesta | Tris por instancia | Draw calls estimados |
|---|---|---:|---:|---|
| Cerca | 0–15 m | Mata/piedra con modelo decimado + normal; 3 planos cruzados para pasto | 80–300 (mata/piedra), 12 (pasto) | 1 por material y sector si se fusiona; CSP GrassFX lo gestiona aparte |
| Media | 15–45 m | 2 planos cruzados / malla simplificada | 24–80 | 1 por material y sector |
| Lejos | 45–120 m | 1 plano billboard o mancha de textura | 2–12 | 1 por sector |
| >120 m | — | Solo textura de suelo / `far_terreno` (ya existe `Material_DistantGeometry`) | 0 | 0 adicionales |

- **Límite inicial propuesto:** incremento de hasta **~5 % del KN5 actual** (≈105.000 triángulos) y hasta **+50 draw calls** frente al baseline. No son criterios aprobados: son techos de prueba para H6; si se superan, se reduce densidad o se retrabaja la fusión por sector.
- Los assets de Poly Haven listados (76k–1,4 M tris) son **fuentes a decimar/hornear**, no geometría a incrustar tal cual. La conversión debe preservar silueta y mapa normal en 1K; los originales quedan fuera del repo hasta aprobación.
- Para CC BY (Sketchfab/OpenGameArt con atribución), la atribución debe agregarse a `LICENCIAS_DATOS.txt` y a un archivo de atribución por asset. Para CC0 no es obligatoria, pero se recomienda registrar autor y URL.

### 2.1 Vía principal: CSP + GrassFX

**Qué es.** GrassFX no es el pasto clásico de AC: es una extensión de CSP que **reemplaza el pasto original por pasto generado proceduralmente alrededor de la cámara**, con densidad, deformación, oclusión y máscaras por color de superficie. Requiere CSP instalado; el repo declara **≥ 0.1.79** (`src/entorno.js:187`). Fuente oficial: [Tracks – Grass FX](https://github.com/ac-custom-shaders-patch/acc-custom-shaders-patch/wiki/Tracks-%E2%80%93-Grass-FX).

**Parámetros reales verificados en la wiki oficial** (archivo `content/tracks/<pista>/extension/ext_config.ini`):

| Bloque / clave | Función |
|---|---|
| `GRASS_MATERIALS` / `GRASS_MESHES` | Materiales o mallas sobre los que CSP genera pasto. |
| `OCCLUDING_MATERIALS[_ALPHA]` / `OCCLUDING_MESHES[_ALPHA]` | Superficies que tapan el pasto (asfalto, ripio, cordón); la variante alfa da transiciones suaves. |
| `ORIGINAL_GRASS_MATERIALS` | Pasto 3D original que CSP oculta. Si se deja vacío, se conserva `ksGrass`. |
| `MASK_MAIN_THRESHOLD` / `MASK_RED_THRESHOLD` | Selectividad por verde y sesgo amarillo/rojo. Defaults `0.5` y `0.05`. |
| `MASK_MIN_LUMINANCE` / `MASK_MAX_LUMINANCE` | Rango de luminancia; defaults `0.02`–`0.35`. |
| `SHAPE_SIZE`, `SHAPE_TIDY`, `SHAPE_CUT`, `SHAPE_WIDTH` | Tamaño (más alto = **menos** densidad, default `1.0`), orden, corte y ancho de hoja. |
| `GRASS_FX_CONFIGURATION_A…D` + `GRASS_FX_ADJUSTMENT_...` | Hasta cuatro configuraciones asignables por material, malla, textura, área o multilayer. |
| `TEXTURE` / `TEXTURE_GRID` | Atlas DDS por pista; grid default `16x1`, ejemplo oficial `8, 3`. |
| `EXTRA_FX → FORCE_GRASSFX_GBUFFER_PASS = 1` | Fuerza el pase al G-buffer; por defecto no se usa y la wiki afirma que eso "casi reduce a la mitad" el tiempo. |

Ejemplo oficial para "pasto en todas partes": `MASK_MAIN_THRESHOLD = -1`, `MASK_RED_THRESHOLD = 0`, `MASK_MIN_LUMINANCE = -1`, `MASK_MAX_LUMINANCE = 1`.

**Estado actual del repo (verificado, solo lectura).** No hay `ext_config.ini` estático: se genera en memoria en `src/entorno.js:184-194` y se empaqueta en `extension/ext_config.ini` (`src/app.js:5300`). El bloque real de v3 es:

```ini
[GRASS_FX]
GRASS_MATERIALS = tc_?
OCCLUDING_MATERIALS = rs_?, sb_?, verge, bank, gravel
ORIGINAL_GRASS_MATERIALS = tuft
MASK_MAIN_THRESHOLD = -1
MASK_RED_THRESHOLD = 0
SHAPE_SIZE = 0.55
SHAPE_TIDY = 0.15
SHAPE_CUT = 0.3
SHAPE_WIDTH = 1.0

[Material_DistantGeometry]
Meshes = far_terreno?

[LIGHTING]
LIT_MULT = 1
SPECULAR_MULT = 0.6
```

Lectura técnica: la máscara de color está relajada, **pero no los filtros de luminancia** (el repo no escribe `MASK_MIN/MAX_LUMINANCE`, quedan los defaults `0.02`–`0.35`), por lo que no es literalmente el ejemplo "todo el terreno". `SHAPE_SIZE = 0.55` implica **más densidad** y hoja más corta que el default. No hay `TEXTURE` propia (usa el atlas por defecto de CSP), ni configuraciones A–D, ni `FORCE_GRASSFX_GBUFFER_PASS`. El `QUALITY` es global del módulo (default `2`, "Medium"), no por pista. Esto es coherente con la observación de "pasto verde lima uniforme" de `docs/VISUAL_AUDIT_AC_RIO_GRANDE_20261122.md:57`.

**Formatos e instalación.** El atlas se coloca en `content/tracks/<pista>/extension/grass_fx/<atlas>.dds` y se referencia con `TEXTURE = grass_fx/<atlas>.dds`. El generador oficial es [ac-grass-gen](https://github.com/ac-custom-shaders-patch/ac-grass-gen): produce 16 texturas individuales más un atlas. Truco de color: rojo y azul en negro → CSP toma el color de la superficie; el verde actúa como brillo/AO; conviene separar el alfa y extender los colores bajo zonas transparentes para evitar artefactos en mipmaps. Columnas del grid se numeran desde **1** y filas desde **0**. Hay hasta 4 grupos de 8 piezas (`PIECE_n`, `PIECE_n_CHANCE`, `PIECE_n_SIZE_MULT`, `PIECE_n_WIND`), que solo afectan desde la tercera pass de generación. Para árboles densos existe el sistema `[TREES]` (CSP 0.1.79+): modelo FBX con un mesh por LOD (sugerencia oficial **10K / 6K / 3K** tris), convertidor de Content Manager a `.bin`, lista en `trees/trees.txt` y aceleración con `COMPILED_LIST = compiled_trees.bin`; pivot en el centro de la base, difuso + normal, alfa del difuso = transparencia y alfa de la normal = AO local. Fuente: [Tracks – Trees](https://github.com/ac-custom-shaders-patch/acc-extension-config/wiki/Tracks-%E2%80%93-Trees).

**Coste.** Los shaders de CSP escriben un buffer de indirección: cada brillo de pasto es un **quad de 6 vértices = 2 triángulos** y `instanceID = fakeIndex / 6`, es decir **instancing/indirect draw**, no un draw call por mata. Hay fade por distancia en el shader de generación. `QUALITY=2` usa `MAP_RESOLUTION=1024`, `MAP_STEP=0.25` y cinco passes (`PASS_0…PASS_4`). Con LODs, billboards e instancing, la wiki de árboles afirma que CSP puede manejar cientos de miles de ejemplares. Fuentes técnicas: [`config/grass_fx.ini`](https://raw.githubusercontent.com/ac-custom-shaders-patch/acc-extension-config/master/config/grass_fx.ini), [count](https://gitlab.com/ac-custom-shaders-patch/public/acc-shaders/-/blob/master/custom/grass/flgGrass_cs_count.fx), [generation](https://gitlab.com/ac-custom-shaders-patch/public/acc-shaders/-/blob/master/custom/grass/flgGrass_cs_generation.fx), [vertex](https://gitlab.com/ac-custom-shaders-patch/public/acc-shaders/-/blob/master/custom/grass/flgGrass_vs.fx). **No hay medición de FPS, draw calls ni pops en AC**: los techos de la §2 son hipótesis a validar en H6.

**Propuesta de integración (no ejecutada).** (1) Mantener `ext_config.ini` y decidir la máscara: conservar los defaults de luminancia y afinar `MASK_MAIN_THRESHOLD` para lograr **claros visibles**, o relajarlos solo si se quiere cobertura total. (2) Crear atlas propio con `ac-grass-gen` (o equivalente) a partir de `withered_grass` / `sparse_grass`, declarando `TEXTURE` + `TEXTURE_GRID`. (3) Definir `GRASS_FX_CONFIGURATION_A…D`: pasto corto de pista, pastizal seco, maleza de banquina y zona pisoteada/transición; asignarlas con `GRASS_FX_ADJUSTMENT_...` y `MATERIALS = tc_?`. (4) Mantener los oclusores actuales y agregar `OCCLUDING_MATERIALS_ALPHA` solo si existen transiciones suaves reales. (5) Probar `FORCE_GRASSFX_GBUFFER_PASS = 1` únicamente si aparecen glitches con agua/reflejos o pasto alto. (6) Para arbolado lejano, migrar el catálogo a `[TREES]` con BIN + `COMPILED_LIST`, conservando los LOD actuales para cercanía. (7) Validar en AC con CSP 0.2.11/0.3.1, capturas en S1/S3/S4/S6, `custom_shaders_patch.log` y medición de rendimiento.

### 2.2 Alternativa sin CSP (fallback)

Sin CSP la vegetación debe estar **horneada en el KN5** como geometría estática:

- **Pasto y matas:** quads cruzados o matas pequeñas con DDS RGBA; shaders clásicos `ksGrass` (con `txDiffuse` + `txVariation`) o `ksPerPixelAT` / `ksPerPixelAlpha`. Usar DXT5 cuando el canal alfa es significativo. AC no soporta materiales double-sided: los planos cruzados requieren **caras duplicadas/espejadas**.
- **Visibilidad por calidad:** `KSLAYER1…KSLAYER5` controla aparición según *World Detail*; `KSLAYER3` desde "High", `KSLAYER4` desde "Very High", `KSLAYER5` solo en "Maximum". **Las capas se acumulan**: en Maximum se ven 1+2+3+4+5.
- **Árboles:** `KSTREE_GROUP_<nombre>_<n>` agrupa objetos con auto-normales y pivot en la base; mantener `lodIn/lodOut` propios y billboards lejanos.
- **Estado actual del repo:** `TREES_tufts` se genera en `src/app.js:4470-4527` con material `tuft`, `ksPerPixelAT` y `ksAlphaRef = 0.5` (`src/app.js:6006`), con tope de **160.000 matas**; cada mata Son 3 o 4 quads (`nq = ros ? 4 : 3`, `src/app.js:4485`), es decir **6–8 triángulos**, con un teórico de **0,96 M–1,28 M triángulos** solo en matas antes de split y sombras. Los árboles ya tienen LOD por distancia (`src/core.js:1118-1125`): completo 0–110 m, simple 110–320 m, lámina 320–20.000 m. El equivalente visual del visor (`PVGRASS`, `src/entorno.js:196-241`) **no se exporta a AC**.

| Capacidad | CSP GrassFX | Sin CSP |
|---|---|---|
| Spawn alrededor de la cámara | Sí | No; geometría fija |
| Máscara por color/luminancia | Sí | No; decisión al exportar |
| Oclusores por material/malla y alfa | Sí | No; recorte manual |
| Densidad ajustable en caliente | Sí (`QUALITY` y ajustes) | Solo `KSLAYERn` y LOD estáticos |
| Viento/deformación/corte/AO procedural | Sí | No, salvo shader propio |
| Configuraciones A–D y mapas de ajuste | Sí | No |
| Instancing/indirect draw | Sí | No garantizado; coste por malla/material |
| Ahorro de G-buffer | Sí, por defecto | No aplica |
| Compiled tree lists / VAO bakery | Sí | No |

**Recomendación:** mantener **ambas sendas**. Principal: CSP + GrassFX con atlas propio y ajustes A–D, que es la única que cumple la intención de "pasto con volumen, denso cerca y ralo lejos" sin hornear densidad masiva en el KN5. Fallback: la vegetación estática actual, ya presente pero declarada explícitamente como inferior y **pendiente de prueba de carga vanilla**. Reducir el tope de 160.000 matas hasta medir rendimiento. En ningún caso `ext_config.ini` debe considerarse dependencia visual del fallback: el resultado debe verse igual sin CSP. Fuentes comunidad: [3D grass / KSLAYER](https://www.assettocorsamods.net/threads/3d-grass.176/), [Setting up trees](https://www.assettocorsamods.net/threads/setting-up-trees.162/), [Shaders y mapas](https://www.assettocorsamods.net/threads/assetto-corsa-shaders-texture-maps-list.794/), [ksGrass vs ksTree](https://www.assettocorsamods.net/threads/ks-grass-ks-tree.765/).

---

## 3. Plan de validación (sin implementar)

1. **Aprobación previa:** elegir un subset por categoría y autorizar la descarga controlada a una carpeta de evidencia fuera del repo (o dentro, solo si se aprueba explícitamente). No mezclar H4 con H3/H6.
2. **Conversión:** decimar a los techos de la §2, generar 3 LOD + atlas 1K/2K, registrar SHA-256, autor, URL y licencia en un manifiesto nuevo (distinto de `assets/MANIFIESTO.csv`, que ya está completo para los assets actuales).
3. **Tests:** extender `pbr_vegetation.test.js` (22 comprobaciones actuales) con densidad por región, alturas, transiciones y presupuesto de triángulos/draw calls; `side_profiles.test.js` debe seguir en verde (geometría real intacta).
4. **Capturas:** vuelta y capturas en S1/S3/S4/S6 con el perfil aislado; Lucas maneja, OpenCode solo captura/lee telemetría. Comparar contra `intento_3` y contra la sesión v3 pendiente.
5. **Criterio H4:** coirón y claros visibles, sin patrón repetitivo, dos configuraciones regionales probadas, licencia de cada asset registrada y OC-V6 en verde. Sin capturas ni métricas, **no PASS**.

---

## 4. Estado y evidencia

- **Estado:** propuesta entregada; **nada descargado, nada integrado, nada aprobado para implementación**.
- Fuentes consultadas: fichas y URLs listadas en §1; licencias centralizadas de Poly Haven, ambientCG, Creative Commons (CC0 1.0, CC BY 3.0/4.0) y Quaternius QAL v1.0.
- Estado interno del generador: `src/entorno.js:180-193` (`cspExtConfig`), `src/entorno.js:196-201` (`PVGRASS` del visor), `docs/ROADMAP_REALISMO.md:48,160-166,198`, `docs/ESTADO_PROYECTO.md`, `docs/LICENCIAS_ASSETS.md`, `run_20261122_195319_export_visual_v3/notes.md`.
