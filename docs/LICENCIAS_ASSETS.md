# Licencias y procedencia de assets — Río Grande v3

Documento T2. Preparado el 2026-11-22 por OpenCode. **Solo documentación**: no se descargó, modificó ni integró ningún asset; no se tocó `src/`, la pista instalada ni AC. Es complemento de `docs/ESTADO_PROYECTO.md` y `docs/ROADMAP_REALISMO.md`.

## 0. Convención y resultado global

| Marca | Significado |
|---|---|
| **VERIFICADO** | El repo contiene la licencia textual o evidencia directa del archivo/entrada y de su origen. |
| **DECLARADO** | El repo afirma el origen o la licencia, pero no hay prueba externa ni permiso por escrito. |
| **NO VERIFICADO** | No hay evidencia suficiente. No se afirma autoría, licencia ni derecho de redistribución. |

Política vigente (`docs/ROADMAP_REALISMO.md:34`, `docs/DIRECTIVA_REALISMO_VISUAL.md:102,224`): solo assets CC0/CC BY/CC BY-SA/dominio público; OSM con atribución ODbL; HDRI de Poly Haven CC0; Mapillary excluido salvo aceptación explícita; no eliminar `LICENCIAS_DATOS.txt`; **no introducir assets sin licencia verificada**.

**Resultado: la pista NO está autorizada para entrega externa.**

- Los **293 DDS embebidos en el KN5** tienen licencia concreta **NO DOCUMENTADA / NO VERIFICADA** (`textures_inventory_detailed.md:172,180`; `textures_inventory.md:11`). El inventario previo se hizo sobre v2; v3 conserva los mismos 293 nombres y 143 materiales, pero **114 texturas cambiaron en payload por H1/H2** (`run_20261122_195319_export_visual_v3/notes.md`). El apéndice A está generado desde el KN5 de v3 e indica cuáles cambiaron.
- El pack local de 132 DDS tiene un permiso **verbal declarado** por Lucas el 18/11/2026, **sin permiso por escrito** (`assets/MANIFIESTO.csv:2-133`). No hay crosswalk por SHA entre esos archivos y los 293 payloads del KN5.
- Actualización 13/12/2026 (SEG-09): Leaflet, three.js r128, OrbitControls y JSZip **ya no se cargan por CDN**: están copiadas en `assets_ui/` (y geotiff/proj4 en `src/vendor/`). Versiones y licencias verificadas leyendo los archivos en §2.5. Solo Google Fonts sigue por CDN. Falta copiar al repo el texto de licencia de Leaflet, three.js y JSZip (solo geotiff y proj4 lo tienen).
- La imagen satelital de Esri se usó solo para analizar y **no está incluida en la pista** (`src/app.js:5316`).

---

## 1. Los 293 DDS del KN5 de v3

### 1.1 Métricas verificadas

Fuente: `textures_inventory_detailed.md:70-109` (v2) y `run_20261122_195319_export_visual_v3/notes.md` + apéndice A de este documento (v3).

| Métrica | Valor | Estado |
|---|---:|---|
| Texturas DDS embebidas | 293 | Verificado en v2 y v3 |
| Nombres únicos | 293 | Verificado en v2 y v3 |
| Cargas distintas | 292 en v2 | Verificado en v2; duplicado `ml_det_loose_nm.dds` = `ml_det_road_nm.dds` (SHA `b14cd4aa…00986`) |
| Bytes de cargas DDS | 142.208.060 | Verificado en v2 |
| Materiales KN5 | 143 | Verificado en v2 y v3 (`MATERIALS_EQUAL=True`) |
| Texturas con distinto payload v2→v3 | 114 | Verificado en v3; efecto esperado de H1/H2 |
| SHA de la carga DDS | ver apéndice A | Calculado desde v3 para este documento |

**No se declara** equivalencia byte a byte v2↔v3 para las 114 texturas cambiadas, ni validez visual de ninguna de las 293.

### 1.2 Familias, uso inferido y licencia

Los usos están **inferidos** del nombre y de la ranura del material; el propio inventario lo advierte (`textures_inventory_detailed.md:87`). La licencia de **todas** las familias es **NO DOCUMENTADA / NO VERIFICADA**.

| Familia | Cant. | Origen documentado/inferido (código) | Verificación |
|---|---:|---|---|
| `ml_mask`, `ml_black` | 2 | Máscara neutra generada al exportar (`app.js:6040`) | Ranura verificada; contenido NO VERIFICADO |
| `ml_det_*` genéricas | 10 | Detalle fino: `PACK` local → generado interno (`app.js:1926-1935,6041`) | Origen por archivo NO VERIFICADO |
| `ml_det_side*` | 5 | Detalle de banda lateral; mismo pipeline (`app.js:1916,6041`) | Uso en `sb_*` verificado; píxel NO VERIFICADO |
| `ml_det_strip*` | 5 | Detalle de tira de calzada (`app.js:1917,6041`) | Uso en `rs_*` verificado; canales NO VERIFICADOS |
| `ml_t_*` | 5 | Detalle de terreno (`app.js:6043,6069`) | Ranura verificada |
| `tc_*` | 35 | Mosaico de terreno: materiales internos + `imageryAt` (Sentinel-2/ortofoto) (`app.js:3299,3328,3101-3115`) | Origen píxel NO VERIFICADO |
| `mk_tc_*` | 35 | Máscara pareada de cada mosaico (`app.js:3300`) | Ranura verificada |
| `sb_L_*`, `sb_R_*` | 54 | Bandas visuales pintadas por la app con fotos/pack (`app.js:3198-3212`, `core.js:637-639`) | Cobertura inferida; apariencia NO VERIFICADA |
| `mk_sb_L_*`, `mk_sb_R_*` | 54 | Máscaras pareadas (`app.js:6042`) | Ranura verificada |
| `rs_*` | 34 | Tiras de calzada generadas por la app (`app.js:4210-4214`) | Repintado v3 documentado |
| `mk_rs_*` | 34 | Máscaras de tira (`app.js:6042`) | Ranura verificada |
| `stone`, `loose`, `gravel`, `bank`, `boulder` | 5 | Materiales internos (`app.js:6052-6053`) | Uso verificado; licencia NO DOCUMENTADA |
| `ditchbot`, `ditchwall`, `verge` | 3 | Materiales internos de cuneta/banquina (`app.js:1255,1275`) | Apariencia NO VERIFICADA |
| `tuft`, `farland` | 2 | Matas con transparencia y campo lejano (inferido) | **No existen** `grass_*`, `estepa_*`, `sky*` ni `horizon*`; identidad botánica NO VERIFICADA (`detailed:104,156`) |
| `fwire`, `fpost`, `fgate` | 3 | Alambre, poste, tranquera (`objTex`, `app.js:2451`) | Material verificado; geometría/apariencia NO VERIFICADAS |
| `senal` | 1 | Señalización (`objTex`) | Tipo concreto NO VERIFICADO |
| `bwall`, `broofr`, `broofs`, `bconc`, `brail`, `banner` | 6 | Edificios/estructuras (`objTex`) | Correspondencia con OSM NO VERIFICADA |

Suma: 293. El inventario resumido `textures_inventory.md:19-23` menciona familias `grass_*`, `fence_*`, `sign_*`, `building_*`, `sky*`, `horizon*` que **no existen** según el inventario detallado; prevalece este último.

### 1.3 Por qué no se puede asignar una licencia a los 293 DDS

1. No hay manifiesto por textura dentro del KN5 con autor, fuente y licencia (`detailed:172,180`).
2. `LICENCIAS_DATOS.txt` de v3 decía textualmente: *"Texturas: todas generadas por la app (materiales internos); detalle fino de tu pack DDS local (verificá su licencia antes de publicar la pista)"*. Era una advertencia, **no** una licencia. Desde el 13/12/2026 (SEG-08) se genera con las fuentes reales de cada exportación; ver §2.7.
3. Poly Haven aparece como **CC0** en el catálogo `MATLIB` (`app.js:1484-1521`), pero `active:false` (`:1510`) y `DETAIL.prepare()` hace **sin descargas** (`:1934-1935`). No está probado que esos CC0 estén en el KN5.
4. Sentinel-2 cloudless 2016 se declara **CC BY 4.0** y el de 2024 **CC BY-NC-SA 4.0** (`app.js:3101-3105`). Podría intervenir en el color de `tc_*`, pero no está verificado píxel a píxel (`detailed:96`); además CC BY-NC-SA no figura entre las licencias permitidas por `ROADMAP_REALISMO.md:34`.
5. El pack de Drive (`MANIFIESTO.csv:2-133`) tiene permiso verbal sin constancia escrita y sus nombres (`Blank.dds`, `Ground_01_diff.dds`, ...) **no coinciden** con las familias del KN5. No hay SHA de esos originales para vincularlos.
6. Las 17 derivadas `rg_*` de fotos propias (`MANIFIESTO.csv:178-194`) **no aparecen** entre los 293 nombres del KN5.

**Acción requerida:** manifiesto de las 293 entradas con nombre, SHA-256 de la carga DDS completa, fuente original, autor y licencia por escrito; recién entonces revisar el bloqueo D8/P7.

---

## 2. Otros assets, datos y dependencias

### 2.1 Datos geográficos y elevación

| Ítem | Origen declarado | Licencia declarada | Evidencia | Estado |
|---|---|---|---|---|
| Calles, agua, edificios | OpenStreetMap vía OpenFreeMap, `https://tiles.openfreemap.org/planet` | ODbL, © colaboradores OSM | `README.md:44`, `src/template.html:368`, `app.js:5316` | DECLARADO; atribución incluida en `LICENCIAS_DATOS.txt` |
| Imagen satelital (solo análisis) | Esri World Imagery y variantes, `server.arcgisonline.com` | © Esri; condiciones no permiten exportar | `README.md:44`, `app.js:3099` | DECLARADO; licencia concreta NO VERIFICADA; no incluida en la pista |
| Elevación principal | Copernicus DEM GLO-30 vía HOT STAC (`cop-dem-glo-30`) | Atribución Copernicus/DLR/Airbus/ESA declarada textualmente | `app.js:648,657-665,3033`, `src/entorno.js:4`, `LICENCIAS_DATOS.txt` | DECLARADO; 100 % de la altura en Río Grande (`VALIDACION.txt`) |
| Elevación alternativa | Terrain Tiles Terrarium (AWS Open Data / Mapzen) | "AWS Open Data" | `template.html:281,368`, `app.js:687` | DECLARADO |
| Elevación del panel de reconstrucción | Open-Meteo, dataset Copernicus GLO-90 | CC BY 4.0 por Copernicus; uso no comercial en el endpoint público; DOI `10.5270/ESA-c5d3d65` | `src/recon/dem.js:1,7-14`, `README.md:22,44` | DECLARADO; licencia del servicio NO VERIFICADA |
| GeoTIFF importado | Archivo del usuario; `geotiff@2.1.3` + `proj4@2.15.0` | MIT (licencias textuales incluidas) | `docs/REAL_STAGE_RECONSTRUCTION_PHASE_2.md:11-16`, `src/vendor/LICENSE.*.txt` | VERIFICADO para las librerías; no hay `.tif` en el repo |
| Sentinel-2 cloudless | EOX, `tiles.maps.eox.at`, años 2016 y 2024 | 2016 CC BY 4.0; 2024 CC BY-NC-SA 4.0 | `app.js:3101-3105`, `REALISM_CAPABILITY_INVENTORY.md:66` | DECLARADO; uso real y compatibilidad NO VERIFICADOS |
| Imágenes libres vía STAC | HOT/OpenAerialMap/Maxar/Vantor | `freeLicense()` acepta CC0/PDDL/dominio público, CC BY, ODbL/ODC-BY; CC BY-NC solo no comercial | `app.js:647,6775,3108-3114` | DECLARADO; uso en Río Grande NO VERIFICADO |
| Ruteo / geocodificación / consultas | OSRM, Nominatim, Photon, Overpass | OSM/ODbL implícita; Photon y OSRM sin declaración | `template.html:368`, `src/entorno.js:19,22`, `src/recon/networks.js:31-37` | DECLARADO; licencias concretas NO VERIFICADAS |
| Fotos georreferenciadas | Wikimedia Commons, Panoramax | Según cada imagen; caso puntual CC BY 3.0 (Cayetano Roso) | `src/recon/photos.js:7-23`, `docs/piloto-aguas-blancas.md:13` | DECLARADO; por imagen NO VERIFICADO |
| Mapillary | Graph API v4 | Mapillary Terms of Use | `src/recon/networks.js:1-17`, `recon/photos.js:18-22` | **EXCLUIDO** salvo aceptación explícita; sin token, sin resultados simulados |

### 2.2 Cielos HDRI y catálogos

| Ítem | Origen | Licencia | Evidencia | Estado |
|---|---|---|---|---|
| `overcast_soil_puresky` (usado en v3) | Poly Haven, versión "pure sky", 2048×1024, 8 bit, carpeta `presets/cielos/`, servido desde GitHub LFS | CC0 | `app.js:1180-1185,1192,1215`, `template.html:115`, log de generación v3 | DECLARADO (nombre exacto confirmado en el log de v3) |
| `mud_road_puresky` (opcional) | Poly Haven, mismo tratamiento | CC0 | `template.html:115`, `index.html:115` | DECLARADO |
| `MATLIB` (~20 materiales Poly Haven: `forest_ground_06`, `gravel_road`, `mossy_rock`, etc.) | API Poly Haven (`https://api.polyhaven.com/...`) | CC0 guardado por material | `app.js:1484-1522,1561-1572` | DECLARADO; **catálogo inactivo**, no atribuible a los 293 DDS |

### 2.3 Fotos propias y derivados

| Ítem | Origen | Licencia declarada | Evidencia | Estado |
|---|---|---|---|---|
| 44 fotos `IMG_6865.HEIC`…`IMG_6909.HEIC` (iPhone 13, 14/11/2026) + copias JPG | Foto propia de Lucas Barria | Propia | `assets/MANIFIESTO.csv:134-177`, `presets/pisos/ripio_rio_grande/fotos_referencia/` | DECLARADO |
| 17 derivados `rg_east_dry`, `rg_gravel_loose`, `rg_track_compacted`, `rg_west_dry` (.dds/.png/_nm/_ao_rough_h) + `texturas_v5.json` | Derivados de fotos propias 6865/6866/6902 | Propia | `MANIFIESTO.csv:178-194`, `preset.json:16-27` | DECLARADO; no están entre los 293 DDS del KN5 |
| GPX `Rio grande.gpx` (StravaGPX, 297 puntos) | `C:\Users\Lucas\Downloads\Rio grande.gpx` | Titular/licencia desconocidos | `docs/evidence/rio_grande/README.md:4-10` | **NO VERIFICADO** |
| 15 JPG de carpeta Drive "Texturas" | `drive.google.com/drive/folders/14PdUJuUPgxjsty7JXTDWGO_QypN9gaH9` | Sin declarar | `REALISM_BENCHMARK_REPORT.md:7-10,15-41`, `ROADMAP_REALISMO.md:215-218` | **NO VERIFICADO**; solo referencia técnica, no fuente de assets; no están en el repo |

### 2.4 Pack local de DDS y manifiesto de assets

| Conjunto | Cant. | Origen | Licencia declarada | Estado |
|---|---:|---|---|---|
| Pack DDS de Drive (carpeta "texture" de nicolaschebel123) | 132 | Tramo de rally finlandés; se elige en *Avanzado → Materiales → Pack de texturas DDS* | "Permiso del autor (Nikolas), confirmado por Lucas el 18/11/2026; falta el permiso por escrito" (`MANIFIESTO.csv:2-133`) | **NO VERIFICADO para publicación** |
| Fotos propias de referencia | 44 | iPhone 13, Lucas Barria | Propia | DECLARADO |
| Derivados de fotos propias | 17 | Fotos 6865/6866/6902 | Propia | DECLARADO |

Total del manifiesto: **193 filas**. El nombre y licencia de cada una están en el **apéndice B**. La UI advierte que el pack queda solo en la compu y que debe revisarse la licencia antes de compartir la pista (`src/template.html:269`, `app.js:5316`).

### 2.5 Dependencias de software

Actualizado el 13/12/2026 (SEG-09) leyendo los archivos del repo (encabezados y textos de licencia). Ninguna se carga ya por CDN salvo Google Fonts. No se actualizó ninguna versión (three.js queda en r128).

| Ítem | Archivo en el repo | Versión (cómo se verificó) | Licencia (cómo se verificó) | Estado |
|---|---|---|---|---|
| `geotiff.js` | `src/vendor/geotiff.js` (incrustado por `build.py`) | 2.1.3 declarada en `docs/REAL_STAGE_RECONSTRUCTION_PHASE_2.md`; el bundle minificado no trae número de versión | MIT, Copyright (c) 2015 EOX IT Services GmbH (`src/vendor/LICENSE.geotiff.txt`) | Licencia VERIFICADA; versión NO VERIFICABLE en el archivo |
| `proj4.js` | `src/vendor/proj4.js` (incrustado por `build.py`) | 2.15.0 (cadena de versión dentro del bundle) | MIT, Mike Adair y otros (`src/vendor/LICENSE.proj4.txt`) | VERIFICADO |
| Leaflet | `assets_ui/leaflet-1.9.4.min.js` + `leaflet-1.9.4.css` + `assets_ui/images/` | 1.9.4 (encabezado `@preserve` y `version="1.9.4"` en el archivo) | El encabezado solo trae «(c) 2010-2023 Vladimir Agafonkin, (c) 2010-2011 CloudMade», sin nombre de licencia; el texto de licencia **no está en el repo** | Versión VERIFICADA; licencia NO VERIFICADA en el repo (falta copiar el LICENSE del proyecto) |
| three.js | `assets_ui/three-r128.min.js` | r128 (constante de revisión `"128"` en el archivo) | MIT: encabezado `@license Copyright 2010-2021 Three.js Authors / SPDX-License-Identifier: MIT` | VERIFICADO (encabezado SPDX); falta el texto completo de MIT junto al archivo |
| OrbitControls | `assets_ui/OrbitControls-r128.js` | r128 (por el nombre del archivo y por cargarse con three r128); el archivo no trae versión | El archivo **no trae encabezado de licencia**; se usa como parte de los ejemplos de three.js (MIT), sin texto en el repo | Versión DECLARADA; licencia NO VERIFICADA en el archivo |
| JSZip | `assets_ui/jszip-3.10.1.min.js` | 3.10.1 (encabezado `JSZip v3.10.1`) | Encabezado: «Dual licenced under the MIT license or GPLv3»; incluye pako (MIT, según el mismo encabezado) | VERIFICADO (encabezado); falta el texto de licencia junto al archivo |
| Google Fonts (Barlow Condensed, Inter) | `fonts.googleapis.com` (sigue por CDN, `src/template.html:8`) | — | No declarada en el repo | NO VERIFICADO |
| Íconos | Caracteres Unicode del sistema (`←`, `▶`, `✓`, …) | — | No aplica; no hay Font Awesome ni archivos `.woff/.ttf/.svg` | VERIFICADO (sin dependencia externa) |
| NumPy y librerías de `tools/*.py` | Entorno Python del usuario | — | No declarada en el repo | NO VERIFICADO |

`src/template.html:512-519` carga Leaflet, three.js, OrbitControls y JSZip desde `assets_ui/` con rutas relativas (comentario test32: antes venían de unpkg/cdnjs/jsdelivr). No hay `node_modules` ni licencia raíz del proyecto. No hay cabecera/meta de Content Security Policy en el repo; los `tipo_csp` de `config/parametros_fisicos.json` son clasificaciones de superficie, no Content Security Policy.

### 2.6 Plugins / AC / herramientas externas

| Ítem | Origen | Licencia | Estado |
|---|---|---|---|
| Custom Shaders Patch (CSP) ≥ 0.1.79 | Plugin de terceros para AC (Ilja Jusupov); la pista solo emite `extension/ext_config.ini` (GRASS_FX, Material_DistantGeometry, LIGHTING) | No declarada | DECLARADO como dependencia; licencia NO VERIFICADA |
| CSP 0.2.11 instalado en el entorno de prueba | Instalación local del usuario | — | Declaración de entorno (`REALISM_BENCHMARK_REPORT.md:103`) |
| Rally Copilot / eRally, `fast_lane.ai`, `*.rc-notes` | Apps de CSP / formatos propios del generador | No declarada | Licencia de las apps NO VERIFICADA |
| Content Manager | Aplicación externa usada para instalar la pista | No declarada | NO VERIFICADA |
| RBR Track Addon 0.3.3, Blender 4.5 portable, RBR+RSF | `tools/rbr/LEEME_RBR.txt:4-52` | No declarada | NO VERIFICADA |
| Formato `.kn5`, Kn5Writer, mallas y ZIP del exportador | Implementación propia del repo (`app.js:5695-5769`, `src/exportkit.js`) | Código del proyecto | VERIFICADO como código propio; sin licencia raíz declarada |
| Archivos generados en la pista (`LICENCIAS_DATOS.txt`, `LEEME.txt`, `MATERIALES.txt`, `VALIDACION.txt`, `VEGETACION.txt`, `map.ini`, `surfaces.ini`, `fast_lane.ai`, `ui/*`, `map.png`) | Generados por la app desde datos declarados en este documento | Propios del generador | DECLARADO; `LICENCIAS_DATOS.txt` conservado en el ZIP y en la instalación |

### 2.7 `LICENCIAS_DATOS.txt` de cada exportación (SEG-08, 13/12/2026)

`src/app.js` (`LIC_FUENTES`, `exportFuentesUsadas`, `licenciasDatosTexto`) arma el archivo con las fuentes que **esa** exportación usó: OSM (ODbL, atribución obligatoria), la elevación realmente usada (Copernicus GLO-30 con su atribución textual, Terrarium o el archivo propio del usuario), texturas generadas por la app, pisos de foto de Poly Haven (CC0, `assets_fuente/pisos/LICENCIAS.md`), la nieve propia de Lucas, las texturas de fotos propias (cuneta/talud, tiles claude_v1, Biblioteca), el pack DDS (permiso verbal, no verificado por escrito) y la satelital de Esri como «solo análisis, no incluida». Lo que no tiene licencia documentada sale como **«licencia no verificada — no redistribuir sin revisar»**:

- `det_ripio_T_tierra_8m_test33.dds` (detalle del ripio en modo foto): derivado de `det_ripio_T.dds` del paquete RBR 7006 (`docs/PASO_A_BIS_V8B.md`); el origen y la licencia del original no están documentados.
- `assets_ui/foto_*.webp` (fotos de suelos y árboles de Tierra del Fuego) y `assets_ui/ripio_aguas_blancas.jpg`: `assets_ui/manifiesto.json` solo dice que salieron de constantes base64 de `app.js`; autor y licencia no documentados.
- Materiales de Aguas Blancas (`PHOTOMAT`): derivados de fotos de referencia que incluyen Street View y fotos de rally de terceros.
- `assets_fuente/texturas_fotos/` (tiles `tf_*`): no está en el checkout; `build.py` dice que salen de las texturas claude_v1, que `assets/biblioteca/README.md` declara hechas con fotos propias de Lucas.

---

## 3. Bloqueos para publicación y acciones pendientes

1. **D8/P7 — bloqueante:** obtener permiso **por escrito** del autor del pack de 132 DDS o reemplazarlos por assets con licencia verificada.
2. Generar el manifiesto de los **293 DDS** por nombre + SHA-256 completo, con autor, fuente y licencia por escrito. El apéndice A entrega nombres, familia, SHA (12 caracteres) y la diferencia v2→v3, pero **no** sustituye ese manifiesto.
3. Copiar junto a `assets_ui/` el texto de licencia de Leaflet, three.js (incluye OrbitControls) y JSZip, y declarar Google Fonts y NumPy si el proyecto se distribuye (versiones ya verificadas en §2.5).
4. Verificar la titularidad/licencia del GPX de Strava y de las 15 JPG de Drive antes de cualquier reproducción.
5. Confirmar que no se usó Sentinel-2 2024 (CC BY-NC-SA 4.0) en `tc_*`, o tratarlo como no comercial y compatible con compartir igual.
6. Mantener `LICENCIAS_DATOS.txt` en toda exportación. No borrar ni editar la atribución de OSM/Copernicus.
7. Documentar autor y licencia de `det_ripio_T.dds`, `assets_ui/foto_*.webp` y `ripio_aguas_blancas.jpg` (hoy salen como «licencia no verificada» en `LICENCIAS_DATOS.txt`).

**Hasta completar estos puntos, la pista es de uso interno.** No se declara PASS visual ni de licencias.

---

## 4. Evidencia consultada

- `assets/MANIFIESTO.csv` (193 filas: 132 pack + 44 fotos + 17 derivados).
- `docs/evidence/stage5_bc_rio_grande/real_execution/run_20261122_1504_export_2df9ab0/ac/session_1635/textures_inventory.md` y `textures_inventory_detailed.md`.
- `docs/evidence/stage5_bc_rio_grande/real_execution/run_20261122_1222_prepared_9ea008a/V2_DECISION_TEXTURES_20261122.md`.
- `docs/evidence/stage5_bc_rio_grande/real_execution/run_20261122_195319_export_visual_v3/notes.md`, `zip/rio_grande_visual_v3.zip` (entrada `LICENCIAS_DATOS.txt`) y `compare_geometry.py` (usado en solo lectura para el apéndice A).
- `src/app.js`, `src/core.js`, `src/entorno.js`, `src/template.html`, `src/recon/*.js`, `src/vendor/LICENSE.*.txt`.
- `README.md`, `docs/DIRECTIVA_REALISMO_VISUAL.md`, `docs/ROADMAP_REALISMO.md`, `docs/ESTADO_PROYECTO.md`, `docs/REALISM_CAPABILITY_INVENTORY.md`, `docs/REALISM_BENCHMARK_REPORT.md`, `docs/biblioteca_materiales.md`, `docs/manifiesto_canales_ao_rough_h.json`, `docs/evidence/rio_grande/README.md`, `tools/rbr/LEEME_RBR.txt`.

---

## Apéndice A — 293 DDS del KN5 de v3

Generado el 2026-11-22 desde `rio_grande_visual_v3.kn5` con el parser de `compare_geometry.py`. La columna **v3 vs v2** compara el SHA-256 de la carga DDS completa. La licencia es **NO DOCUMENTADA / NO VERIFICADA** para las 293 filas; el origen es documentado/inferido del pipeline, no verificado archivo por archivo.

| # | Archivo DDS | Familia | Origen documentado/inferido | Licencia | SHA-256 (12) | v3 vs v2 |
|---:|---|---|---|---|---|---|
| 1 | `bank.dds` | material interno | Material interno de la app (superficie/vegetación inferida) | NO DOCUMENTADA / NO VERIFICADA | ac82ee610673 | IGUAL |
| 2 | `banner.dds` | objeto generado | Textura de objeto generada por la app (objTex) | NO DOCUMENTADA / NO VERIFICADA | 509850444b8e | CAMBIADA |
| 3 | `bconc.dds` | objeto generado | Textura de objeto generada por la app (objTex) | NO DOCUMENTADA / NO VERIFICADA | 6a82b7a1b425 | IGUAL |
| 4 | `boulder.dds` | material interno | Material interno de la app (superficie/vegetación inferida) | NO DOCUMENTADA / NO VERIFICADA | de1f3088a1c5 | IGUAL |
| 5 | `brail.dds` | objeto generado | Textura de objeto generada por la app (objTex) | NO DOCUMENTADA / NO VERIFICADA | 1282e0bad5b4 | IGUAL |
| 6 | `broofr.dds` | objeto generado | Textura de objeto generada por la app (objTex) | NO DOCUMENTADA / NO VERIFICADA | 082ce2cf7a14 | IGUAL |
| 7 | `broofs.dds` | objeto generado | Textura de objeto generada por la app (objTex) | NO DOCUMENTADA / NO VERIFICADA | 6e8c3df51d4b | IGUAL |
| 8 | `bwall.dds` | objeto generado | Textura de objeto generada por la app (objTex) | NO DOCUMENTADA / NO VERIFICADA | 4592824b9ac8 | IGUAL |
| 9 | `ditchbot.dds` | material interno | Material interno de la app (superficie/vegetación inferida) | NO DOCUMENTADA / NO VERIFICADA | d16dde7265bd | IGUAL |
| 10 | `ditchwall.dds` | material interno | Material interno de la app (superficie/vegetación inferida) | NO DOCUMENTADA / NO VERIFICADA | 38387e776af2 | IGUAL |
| 11 | `farland.dds` | material interno | Material interno de la app (superficie/vegetación inferida) | NO DOCUMENTADA / NO VERIFICADA | ab28ab7f9ea5 | IGUAL |
| 12 | `fgate.dds` | objeto generado | Textura de objeto generada por la app (objTex) | NO DOCUMENTADA / NO VERIFICADA | b900d354fec2 | IGUAL |
| 13 | `fpost.dds` | objeto generado | Textura de objeto generada por la app (objTex) | NO DOCUMENTADA / NO VERIFICADA | 27a04afa9873 | IGUAL |
| 14 | `fwire.dds` | objeto generado | Textura de objeto generada por la app (objTex) | NO DOCUMENTADA / NO VERIFICADA | 09fba9b48dbd | IGUAL |
| 15 | `gravel.dds` | material interno | Material interno de la app (superficie/vegetación inferida) | NO DOCUMENTADA / NO VERIFICADA | bed2684692d0 | IGUAL |
| 16 | `loose.dds` | material interno | Material interno de la app (superficie/vegetación inferida) | NO DOCUMENTADA / NO VERIFICADA | cbeb756ff733 | IGUAL |
| 17 | `mk_rs_0.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 96f235412c50 | IGUAL |
| 18 | `mk_rs_1.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 32b5eb8cedd3 | IGUAL |
| 19 | `mk_rs_10.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 4436eac4075a | IGUAL |
| 20 | `mk_rs_11.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 65fae08a8480 | IGUAL |
| 21 | `mk_rs_12.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 3e31bc46d764 | IGUAL |
| 22 | `mk_rs_13.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 5890719f903c | IGUAL |
| 23 | `mk_rs_14.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | f034bf2a4c86 | IGUAL |
| 24 | `mk_rs_15.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 38935b1ced4f | IGUAL |
| 25 | `mk_rs_16.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | b0f49e067f96 | IGUAL |
| 26 | `mk_rs_17.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 13abdc386967 | IGUAL |
| 27 | `mk_rs_18.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 89ce58aa9171 | IGUAL |
| 28 | `mk_rs_19.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | b412babf5e8f | IGUAL |
| 29 | `mk_rs_2.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 5ee8e7999c90 | IGUAL |
| 30 | `mk_rs_20.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 79805626bf0d | IGUAL |
| 31 | `mk_rs_21.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | bfb043ce7504 | IGUAL |
| 32 | `mk_rs_22.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | fea221aedcfb | IGUAL |
| 33 | `mk_rs_23.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 0ebc4e250009 | IGUAL |
| 34 | `mk_rs_24.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 0243d1772225 | IGUAL |
| 35 | `mk_rs_25.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | abd48658664c | IGUAL |
| 36 | `mk_rs_26.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 1d2722228ff9 | IGUAL |
| 37 | `mk_rs_27.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 43f219663cab | IGUAL |
| 38 | `mk_rs_28.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | eb891f538a06 | IGUAL |
| 39 | `mk_rs_29.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 0e53bc4b74a6 | IGUAL |
| 40 | `mk_rs_3.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | c042e9f06e71 | IGUAL |
| 41 | `mk_rs_30.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 5ae0f97623c6 | IGUAL |
| 42 | `mk_rs_31.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 947bbc766e76 | IGUAL |
| 43 | `mk_rs_32.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 8a0ee0402a49 | IGUAL |
| 44 | `mk_rs_33.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | ff994147987c | IGUAL |
| 45 | `mk_rs_4.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 4c1cb1ce1e77 | IGUAL |
| 46 | `mk_rs_5.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 285e0188ce0f | IGUAL |
| 47 | `mk_rs_6.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | f0c5e3d1e2c3 | IGUAL |
| 48 | `mk_rs_7.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 49dc03090078 | IGUAL |
| 49 | `mk_rs_8.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 3434743216a4 | IGUAL |
| 50 | `mk_rs_9.dds` | mk_rs_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | f7b912d3fd42 | IGUAL |
| 51 | `mk_sb_L_0.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 8a411b39897e | CAMBIADA |
| 52 | `mk_sb_L_1.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | c0bd0a7b4a5f | CAMBIADA |
| 53 | `mk_sb_L_10.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 7a7d723f5c57 | CAMBIADA |
| 54 | `mk_sb_L_11.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | e3861e0923de | CAMBIADA |
| 55 | `mk_sb_L_12.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | f462669dd25b | CAMBIADA |
| 56 | `mk_sb_L_13.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 2b12b0fd70ba | CAMBIADA |
| 57 | `mk_sb_L_14.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 4946776513a6 | CAMBIADA |
| 58 | `mk_sb_L_15.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 179735d6634d | CAMBIADA |
| 59 | `mk_sb_L_16.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | c261f16d5eca | CAMBIADA |
| 60 | `mk_sb_L_17.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | d3159103a4bb | CAMBIADA |
| 61 | `mk_sb_L_18.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 155a2214692f | CAMBIADA |
| 62 | `mk_sb_L_19.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | c7d5d5e56675 | CAMBIADA |
| 63 | `mk_sb_L_2.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 735e0f06e0ba | CAMBIADA |
| 64 | `mk_sb_L_20.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | c0ccdb0d6a90 | CAMBIADA |
| 65 | `mk_sb_L_21.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 6db5f149f050 | CAMBIADA |
| 66 | `mk_sb_L_22.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 0b394ee50548 | CAMBIADA |
| 67 | `mk_sb_L_23.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 00437147b856 | CAMBIADA |
| 68 | `mk_sb_L_24.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 9ff4f19f24e3 | CAMBIADA |
| 69 | `mk_sb_L_25.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | d160a83d92c3 | CAMBIADA |
| 70 | `mk_sb_L_26.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | d1ac519b2432 | CAMBIADA |
| 71 | `mk_sb_L_3.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | a2d2d2c6948d | CAMBIADA |
| 72 | `mk_sb_L_4.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | b947e3127a5f | CAMBIADA |
| 73 | `mk_sb_L_5.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | ef7df9151010 | CAMBIADA |
| 74 | `mk_sb_L_6.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 98cc2f9a0568 | CAMBIADA |
| 75 | `mk_sb_L_7.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 34a5ddad7c45 | CAMBIADA |
| 76 | `mk_sb_L_8.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | baea993bc576 | CAMBIADA |
| 77 | `mk_sb_L_9.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 626c1c9c963d | CAMBIADA |
| 78 | `mk_sb_R_0.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 25e2a5d1469d | CAMBIADA |
| 79 | `mk_sb_R_1.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | d4f88de33f66 | CAMBIADA |
| 80 | `mk_sb_R_10.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 6f5a756e2868 | CAMBIADA |
| 81 | `mk_sb_R_11.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 175e87584549 | CAMBIADA |
| 82 | `mk_sb_R_12.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 653e5a27d701 | CAMBIADA |
| 83 | `mk_sb_R_13.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 0d26b00efecd | CAMBIADA |
| 84 | `mk_sb_R_14.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 7ebcd6d8b1a3 | CAMBIADA |
| 85 | `mk_sb_R_15.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | ef5d437f581b | CAMBIADA |
| 86 | `mk_sb_R_16.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 296cd12f17c1 | CAMBIADA |
| 87 | `mk_sb_R_17.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | e6ead794ed76 | CAMBIADA |
| 88 | `mk_sb_R_18.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | ac98eb5e29c7 | CAMBIADA |
| 89 | `mk_sb_R_19.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | a8d23bff88a8 | CAMBIADA |
| 90 | `mk_sb_R_2.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | d8a86e14f8f6 | CAMBIADA |
| 91 | `mk_sb_R_20.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 40aaaab71431 | CAMBIADA |
| 92 | `mk_sb_R_21.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 4d844a32966b | CAMBIADA |
| 93 | `mk_sb_R_22.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 3d3365e54733 | CAMBIADA |
| 94 | `mk_sb_R_23.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 3349ee1bbc2f | CAMBIADA |
| 95 | `mk_sb_R_24.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 948ca33ec761 | CAMBIADA |
| 96 | `mk_sb_R_25.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | dc33e1c436f9 | CAMBIADA |
| 97 | `mk_sb_R_26.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 4441e6e64542 | CAMBIADA |
| 98 | `mk_sb_R_3.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 3ba6f242bc75 | CAMBIADA |
| 99 | `mk_sb_R_4.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 05397cf7fe95 | CAMBIADA |
| 100 | `mk_sb_R_5.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 3d861d57933b | CAMBIADA |
| 101 | `mk_sb_R_6.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 0a9c0e4f69ca | CAMBIADA |
| 102 | `mk_sb_R_7.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 56546026a551 | CAMBIADA |
| 103 | `mk_sb_R_8.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 60651adcb5b5 | CAMBIADA |
| 104 | `mk_sb_R_9.dds` | mk_sb_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 99a898706873 | CAMBIADA |
| 105 | `mk_tc_0_0.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 39a559fa7a14 | IGUAL |
| 106 | `mk_tc_0_60.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 696d4f4c31ac | IGUAL |
| 107 | `mk_tc_120_0.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 2dc5d7ce8e24 | IGUAL |
| 108 | `mk_tc_120_120.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 3b0db3e6e1c4 | IGUAL |
| 109 | `mk_tc_120_60.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 910b4d36b64e | IGUAL |
| 110 | `mk_tc_180_120.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | d08c920955c8 | IGUAL |
| 111 | `mk_tc_180_60.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 3c56967c055a | IGUAL |
| 112 | `mk_tc_240_120.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 54f0da7664c9 | IGUAL |
| 113 | `mk_tc_240_60.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 07535a8e7aae | IGUAL |
| 114 | `mk_tc_300_0.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 718edc2b8d85 | IGUAL |
| 115 | `mk_tc_300_120.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | ef1369c2c169 | IGUAL |
| 116 | `mk_tc_300_60.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 9322267f3f1c | IGUAL |
| 117 | `mk_tc_360_0.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 32829bc8f435 | IGUAL |
| 118 | `mk_tc_360_120.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | bd84d246a6e6 | IGUAL |
| 119 | `mk_tc_360_60.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 502d366f3b35 | IGUAL |
| 120 | `mk_tc_420_0.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | eff6ee5ea943 | IGUAL |
| 121 | `mk_tc_420_120.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | bba7cb845e94 | IGUAL |
| 122 | `mk_tc_420_180.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 8737b6910532 | IGUAL |
| 123 | `mk_tc_420_60.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | a51e77d994b5 | IGUAL |
| 124 | `mk_tc_480_120.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | ec477efa1c8c | IGUAL |
| 125 | `mk_tc_480_180.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 66403ef33fb7 | IGUAL |
| 126 | `mk_tc_480_240.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | e58e11c399fe | IGUAL |
| 127 | `mk_tc_480_60.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 2fe02a9eb2fb | IGUAL |
| 128 | `mk_tc_540_120.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 166500a01834 | IGUAL |
| 129 | `mk_tc_540_180.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 91914836c590 | IGUAL |
| 130 | `mk_tc_540_240.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | a217e0d41673 | IGUAL |
| 131 | `mk_tc_600_120.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 4061d00fddb0 | IGUAL |
| 132 | `mk_tc_600_180.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 7c60db5bae19 | IGUAL |
| 133 | `mk_tc_600_240.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | c530cfa84751 | IGUAL |
| 134 | `mk_tc_60_0.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | e186162b9187 | IGUAL |
| 135 | `mk_tc_60_120.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 86702eeacdfe | IGUAL |
| 136 | `mk_tc_60_60.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | e6f60d19cdab | IGUAL |
| 137 | `mk_tc_660_120.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 0b9bdd589897 | IGUAL |
| 138 | `mk_tc_660_180.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | 88a4f81d5096 | IGUAL |
| 139 | `mk_tc_660_240.dds` | mk_tc_* | Máscara generada por la app | NO DOCUMENTADA / NO VERIFICADA | c03ff67c13cc | IGUAL |
| 140 | `ml_black.dds` | ml_mask/ml_black | Máscara neutra generada por la app | NO DOCUMENTADA / NO VERIFICADA | 42b52a9a4fc0 | IGUAL |
| 141 | `ml_det_berm.dds` | ml_det_* | Detalle fino: pack local o generado interno (DETAIL.src) | NO DOCUMENTADA / NO VERIFICADA | 4c1edca751d9 | IGUAL |
| 142 | `ml_det_berm_nm.dds` | ml_det_* | Detalle fino: pack local o generado interno (DETAIL.src) | NO DOCUMENTADA / NO VERIFICADA | cfef8173d1ed | IGUAL |
| 143 | `ml_det_dirt.dds` | ml_det_* | Detalle fino: pack local o generado interno (DETAIL.src) | NO DOCUMENTADA / NO VERIFICADA | 6ca570a7abf3 | IGUAL |
| 144 | `ml_det_dirt_nm.dds` | ml_det_* | Detalle fino: pack local o generado interno (DETAIL.src) | NO DOCUMENTADA / NO VERIFICADA | 2167007503dd | IGUAL |
| 145 | `ml_det_grass.dds` | ml_det_* | Detalle fino: pack local o generado interno (DETAIL.src) | NO DOCUMENTADA / NO VERIFICADA | a017dcdbe378 | IGUAL |
| 146 | `ml_det_grass_nm.dds` | ml_det_* | Detalle fino: pack local o generado interno (DETAIL.src) | NO DOCUMENTADA / NO VERIFICADA | e8429039e832 | IGUAL |
| 147 | `ml_det_loose.dds` | ml_det_* | Detalle fino: pack local o generado interno (DETAIL.src) | NO DOCUMENTADA / NO VERIFICADA | bb47c18fb7e8 | IGUAL |
| 148 | `ml_det_loose_nm.dds` | ml_det_* | Detalle fino: pack local o generado interno (DETAIL.src) | NO DOCUMENTADA / NO VERIFICADA | b14cd4aa656c | IGUAL |
| 149 | `ml_det_road.dds` | ml_det_* | Detalle fino: pack local o generado interno (DETAIL.src) | NO DOCUMENTADA / NO VERIFICADA | 19d249dfcbfb | IGUAL |
| 150 | `ml_det_road_nm.dds` | ml_det_* | Detalle fino: pack local o generado interno (DETAIL.src) | NO DOCUMENTADA / NO VERIFICADA | b14cd4aa656c | IGUAL |
| 151 | `ml_det_side.dds` | ml_det_side* | Detalle de banda lateral: pack local o generado interno (DETAIL.src) | NO DOCUMENTADA / NO VERIFICADA | ebf39407a9bd | CAMBIADA |
| 152 | `ml_det_side_a.dds` | ml_det_side* | Detalle de banda lateral: pack local o generado interno (DETAIL.src) | NO DOCUMENTADA / NO VERIFICADA | bc85cb7f9f40 | CAMBIADA |
| 153 | `ml_det_side_b.dds` | ml_det_side* | Detalle de banda lateral: pack local o generado interno (DETAIL.src) | NO DOCUMENTADA / NO VERIFICADA | 7f788e195808 | IGUAL |
| 154 | `ml_det_side_g.dds` | ml_det_side* | Detalle de banda lateral: pack local o generado interno (DETAIL.src) | NO DOCUMENTADA / NO VERIFICADA | 65806a5b675e | IGUAL |
| 155 | `ml_det_side_nm.dds` | ml_det_side* | Detalle de banda lateral: pack local o generado interno (DETAIL.src) | NO DOCUMENTADA / NO VERIFICADA | 20e90335b4fd | IGUAL |
| 156 | `ml_det_strip.dds` | ml_det_strip* | Detalle de tira: pack local o generado interno (DETAIL.src) | NO DOCUMENTADA / NO VERIFICADA | 3010e60a0980 | IGUAL |
| 157 | `ml_det_strip_a.dds` | ml_det_strip* | Detalle de tira: pack local o generado interno (DETAIL.src) | NO DOCUMENTADA / NO VERIFICADA | f6531cd290d8 | IGUAL |
| 158 | `ml_det_strip_b.dds` | ml_det_strip* | Detalle de tira: pack local o generado interno (DETAIL.src) | NO DOCUMENTADA / NO VERIFICADA | f01a1416d0b3 | CAMBIADA |
| 159 | `ml_det_strip_g.dds` | ml_det_strip* | Detalle de tira: pack local o generado interno (DETAIL.src) | NO DOCUMENTADA / NO VERIFICADA | 438e11b028d7 | IGUAL |
| 160 | `ml_det_strip_nm.dds` | ml_det_strip* | Detalle de tira: pack local o generado interno (DETAIL.src) | NO DOCUMENTADA / NO VERIFICADA | 6a637077362f | IGUAL |
| 161 | `ml_mask.dds` | ml_mask/ml_black | Máscara neutra generada por la app | NO DOCUMENTADA / NO VERIFICADA | 56212d291b93 | IGUAL |
| 162 | `ml_t_A.dds` | ml_t_* | Detalle de terreno: pack local o generado interno | NO DOCUMENTADA / NO VERIFICADA | 8a2a2c624b2a | IGUAL |
| 163 | `ml_t_B.dds` | ml_t_* | Detalle de terreno: pack local o generado interno | NO DOCUMENTADA / NO VERIFICADA | 5f6250430c0d | IGUAL |
| 164 | `ml_t_G.dds` | ml_t_* | Detalle de terreno: pack local o generado interno | NO DOCUMENTADA / NO VERIFICADA | 35806a403fba | IGUAL |
| 165 | `ml_t_R.dds` | ml_t_* | Detalle de terreno: pack local o generado interno | NO DOCUMENTADA / NO VERIFICADA | 36f542f6816f | IGUAL |
| 166 | `ml_t_nm.dds` | ml_t_* | Detalle de terreno: pack local o generado interno | NO DOCUMENTADA / NO VERIFICADA | 550ccb2b7789 | IGUAL |
| 167 | `rs_0.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | 5db0ee8290ce | IGUAL |
| 168 | `rs_1.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | a1556f0213d0 | IGUAL |
| 169 | `rs_10.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | 76d8749619d7 | IGUAL |
| 170 | `rs_11.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | ab6f25eac43f | IGUAL |
| 171 | `rs_12.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | 71ff79730e39 | CAMBIADA |
| 172 | `rs_13.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | 0a9394910bb6 | CAMBIADA |
| 173 | `rs_14.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | 04656cb48561 | IGUAL |
| 174 | `rs_15.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | 81b3de937918 | IGUAL |
| 175 | `rs_16.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | 009c1281786b | IGUAL |
| 176 | `rs_17.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | a2b851544bbb | IGUAL |
| 177 | `rs_18.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | 780c8d23fe78 | IGUAL |
| 178 | `rs_19.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | 90907bc2cfc5 | IGUAL |
| 179 | `rs_2.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | b7f05544e275 | IGUAL |
| 180 | `rs_20.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | 1a2b52350848 | IGUAL |
| 181 | `rs_21.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | 10c81c875afa | IGUAL |
| 182 | `rs_22.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | 0aaca415476a | IGUAL |
| 183 | `rs_23.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | 379fdbb05056 | IGUAL |
| 184 | `rs_24.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | 059f0357968b | IGUAL |
| 185 | `rs_25.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | 0d513ece6648 | IGUAL |
| 186 | `rs_26.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | 3dad280177a1 | IGUAL |
| 187 | `rs_27.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | 83ae20e3b718 | IGUAL |
| 188 | `rs_28.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | 8cd907dbbf6f | IGUAL |
| 189 | `rs_29.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | 6830f375c971 | IGUAL |
| 190 | `rs_3.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | f55aeba82a25 | IGUAL |
| 191 | `rs_30.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | ba102f50d77c | IGUAL |
| 192 | `rs_31.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | 28e99bcb947d | IGUAL |
| 193 | `rs_32.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | cfe673ca150a | IGUAL |
| 194 | `rs_33.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | b36a2f550d81 | IGUAL |
| 195 | `rs_4.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | df88f78d7c20 | IGUAL |
| 196 | `rs_5.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | f0e9bab00f9a | IGUAL |
| 197 | `rs_6.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | 1d4cfe56d677 | IGUAL |
| 198 | `rs_7.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | 5c766df999fb | IGUAL |
| 199 | `rs_8.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | 3b4e7844dfda | IGUAL |
| 200 | `rs_9.dds` | rs_* | Tira de calzada generada por la app (repintada en v3 por H1/H2) | NO DOCUMENTADA / NO VERIFICADA | c2569d934c91 | IGUAL |
| 201 | `sb_L_0.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 7febd7786d29 | CAMBIADA |
| 202 | `sb_L_1.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 414d59a0f5e4 | CAMBIADA |
| 203 | `sb_L_10.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 92093dfda3f5 | CAMBIADA |
| 204 | `sb_L_11.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 407002dff46e | CAMBIADA |
| 205 | `sb_L_12.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 8b3ab0befa24 | CAMBIADA |
| 206 | `sb_L_13.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 48acb2528a4f | CAMBIADA |
| 207 | `sb_L_14.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 8138023cdf9b | CAMBIADA |
| 208 | `sb_L_15.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 7b15ed28d5c3 | CAMBIADA |
| 209 | `sb_L_16.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | b695fb8a99c9 | CAMBIADA |
| 210 | `sb_L_17.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 458f393a2887 | CAMBIADA |
| 211 | `sb_L_18.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 1656267cc275 | CAMBIADA |
| 212 | `sb_L_19.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 20a7527db74f | CAMBIADA |
| 213 | `sb_L_2.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | d41213ba90d3 | CAMBIADA |
| 214 | `sb_L_20.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 4113aedc65c8 | CAMBIADA |
| 215 | `sb_L_21.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 9d4d11534c50 | CAMBIADA |
| 216 | `sb_L_22.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | e5edfd4725ee | CAMBIADA |
| 217 | `sb_L_23.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 5a10e33dd309 | CAMBIADA |
| 218 | `sb_L_24.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | eb4f7ba8e34d | CAMBIADA |
| 219 | `sb_L_25.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 36210a314458 | CAMBIADA |
| 220 | `sb_L_26.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | e85f370ffa92 | CAMBIADA |
| 221 | `sb_L_3.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | dba66cb0a93c | CAMBIADA |
| 222 | `sb_L_4.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 3dfb5ec70a2f | CAMBIADA |
| 223 | `sb_L_5.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | cdf746ebd2e6 | CAMBIADA |
| 224 | `sb_L_6.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | d0a61f9da8bf | CAMBIADA |
| 225 | `sb_L_7.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | d2709b9211cf | CAMBIADA |
| 226 | `sb_L_8.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 158d363db240 | CAMBIADA |
| 227 | `sb_L_9.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 90661b308b33 | CAMBIADA |
| 228 | `sb_R_0.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | fd85cf3e0c20 | CAMBIADA |
| 229 | `sb_R_1.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 7b51dcc293a5 | CAMBIADA |
| 230 | `sb_R_10.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | b5184fff59cb | CAMBIADA |
| 231 | `sb_R_11.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 4e097036d09c | CAMBIADA |
| 232 | `sb_R_12.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | a97c089c5960 | CAMBIADA |
| 233 | `sb_R_13.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | b0d6a6063cfa | CAMBIADA |
| 234 | `sb_R_14.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 5debf4d2ac1b | CAMBIADA |
| 235 | `sb_R_15.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | aa110f2204a6 | CAMBIADA |
| 236 | `sb_R_16.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 18543ea29556 | CAMBIADA |
| 237 | `sb_R_17.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 5ecf15de69c7 | CAMBIADA |
| 238 | `sb_R_18.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 02c4eb9248ce | CAMBIADA |
| 239 | `sb_R_19.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 3358a3fade2a | CAMBIADA |
| 240 | `sb_R_2.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 61a0f8e068d9 | CAMBIADA |
| 241 | `sb_R_20.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 06cb7467c104 | CAMBIADA |
| 242 | `sb_R_21.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 824bfe80958e | CAMBIADA |
| 243 | `sb_R_22.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 0ecdefa01670 | CAMBIADA |
| 244 | `sb_R_23.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | e95d16bd8676 | CAMBIADA |
| 245 | `sb_R_24.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 83a3e46cd67b | CAMBIADA |
| 246 | `sb_R_25.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 6f7673b4d702 | CAMBIADA |
| 247 | `sb_R_26.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | a16c8292ed94 | CAMBIADA |
| 248 | `sb_R_3.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 4ca982a2e5ad | CAMBIADA |
| 249 | `sb_R_4.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | a3fc915a91c6 | CAMBIADA |
| 250 | `sb_R_5.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 06aa0fe603e8 | CAMBIADA |
| 251 | `sb_R_6.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 9679bd270237 | CAMBIADA |
| 252 | `sb_R_7.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | eb309abd3846 | CAMBIADA |
| 253 | `sb_R_8.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | e1ec67fe674a | CAMBIADA |
| 254 | `sb_R_9.dds` | sb_* | Banda visual pintada por la app con fotos/pack (cobertura inferida) | NO DOCUMENTADA / NO VERIFICADA | 43d8df7cb3a8 | CAMBIADA |
| 255 | `senal.dds` | objeto generado | Textura de objeto generada por la app (objTex) | NO DOCUMENTADA / NO VERIFICADA | 8668e50ac2b3 | IGUAL |
| 256 | `stone.dds` | material interno | Material interno de la app (superficie/vegetación inferida) | NO DOCUMENTADA / NO VERIFICADA | b6e7a5f835ae | IGUAL |
| 257 | `tc_0_0.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | ed5950a26b70 | IGUAL |
| 258 | `tc_0_60.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | 7b43052a126a | IGUAL |
| 259 | `tc_120_0.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | 2c4f07724915 | IGUAL |
| 260 | `tc_120_120.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | df66499dffa1 | IGUAL |
| 261 | `tc_120_60.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | 6ebd39a6b2c9 | IGUAL |
| 262 | `tc_180_120.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | eb18d66165a2 | IGUAL |
| 263 | `tc_180_60.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | 3a2673628a3f | IGUAL |
| 264 | `tc_240_120.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | 3683a57be577 | IGUAL |
| 265 | `tc_240_60.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | 7b02e34ab4f1 | IGUAL |
| 266 | `tc_300_0.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | 0bc48327e2b9 | IGUAL |
| 267 | `tc_300_120.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | 5169f43f2b42 | IGUAL |
| 268 | `tc_300_60.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | 9b661218e0a2 | IGUAL |
| 269 | `tc_360_0.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | d74d4d8b0083 | IGUAL |
| 270 | `tc_360_120.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | a15ead5b0d2a | IGUAL |
| 271 | `tc_360_60.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | ba240158f969 | IGUAL |
| 272 | `tc_420_0.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | d7d7aa259295 | IGUAL |
| 273 | `tc_420_120.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | c9b6c8723bdf | IGUAL |
| 274 | `tc_420_180.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | e8a31b9f42f0 | IGUAL |
| 275 | `tc_420_60.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | 9ba9bfa431ba | IGUAL |
| 276 | `tc_480_120.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | ecb172cea8ad | IGUAL |
| 277 | `tc_480_180.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | c0e97574b301 | IGUAL |
| 278 | `tc_480_240.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | d36b1277b004 | IGUAL |
| 279 | `tc_480_60.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | 168ebb56fd43 | IGUAL |
| 280 | `tc_540_120.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | afcbe022c573 | IGUAL |
| 281 | `tc_540_180.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | 084e67d36744 | IGUAL |
| 282 | `tc_540_240.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | d905f39da303 | IGUAL |
| 283 | `tc_600_120.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | f4e9075a9e53 | IGUAL |
| 284 | `tc_600_180.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | 70b0fd48bb5d | IGUAL |
| 285 | `tc_600_240.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | 8c04211ce04c | IGUAL |
| 286 | `tc_60_0.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | 3ca877405ce3 | IGUAL |
| 287 | `tc_60_120.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | b815002fbe5a | IGUAL |
| 288 | `tc_60_60.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | 825352e04e49 | IGUAL |
| 289 | `tc_660_120.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | 4f274ddfb4e3 | IGUAL |
| 290 | `tc_660_180.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | 32c83f0f2c9d | IGUAL |
| 291 | `tc_660_240.dds` | tc_* | Mosaico de terreno: app + imagen satelital/ortofoto/pack (origen píxel NO VERIFICADO) | NO DOCUMENTADA / NO VERIFICADA | 02be1f8f3a61 | IGUAL |
| 292 | `tuft.dds` | material interno | Material interno de la app (superficie/vegetación inferida) | NO DOCUMENTADA / NO VERIFICADA | a16c6092674c | IGUAL |
| 293 | `verge.dds` | material interno | Material interno de la app (superficie/vegetación inferida) | NO DOCUMENTADA / NO VERIFICADA | 0cc90e6dba67 | IGUAL |

---

## Apéndice B — 193 assets del `MANIFIESTO.csv`

Licencia transcriptada del manifiesto. "Permiso verbal declarado; falta por escrito → NO VERIFICADA" corresponde a las 132 filas del pack local. Las filas propias son declaración de Lucas, sin verificación externa.

| # | Archivo | Origen | Licencia declarada | Uso | Estado |
|---:|---|---|---|---|---|
| 1 | `Blank.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | utilitaria (color plano / colisión) | habilitado (Git LFS) |
| 2 | `Collision.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | utilitaria (color plano / colisión) | habilitado (Git LFS) |
| 3 | `Grass_01.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | pasto (detalle) | habilitado (Git LFS) |
| 4 | `Grass_02.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | pasto (detalle) | habilitado (Git LFS) |
| 5 | `Ground_01_diff.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | máscara de terreno de otro mapa | habilitado (Git LFS) |
| 6 | `Ground_01_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | máscara de terreno de otro mapa | habilitado (Git LFS) |
| 7 | `Ground_02_diff.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | máscara de terreno de otro mapa | habilitado (Git LFS) |
| 8 | `Ground_02_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | máscara de terreno de otro mapa | habilitado (Git LFS) |
| 9 | `Ground_03_diff.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | máscara de terreno de otro mapa | habilitado (Git LFS) |
| 10 | `Ground_03_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | máscara de terreno de otro mapa | habilitado (Git LFS) |
| 11 | `Ground_04_diff.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | máscara de terreno de otro mapa | habilitado (Git LFS) |
| 12 | `Ground_04_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | máscara de terreno de otro mapa | habilitado (Git LFS) |
| 13 | `Ground_05_diff.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | máscara de terreno de otro mapa | habilitado (Git LFS) |
| 14 | `Ground_05_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | máscara de terreno de otro mapa | habilitado (Git LFS) |
| 15 | `Ground_06_diff.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | máscara de terreno de otro mapa | habilitado (Git LFS) |
| 16 | `Ground_06_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | máscara de terreno de otro mapa | habilitado (Git LFS) |
| 17 | `Ground_07_diff.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | máscara de terreno de otro mapa | habilitado (Git LFS) |
| 18 | `Ground_07_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | máscara de terreno de otro mapa | habilitado (Git LFS) |
| 19 | `Ground_08_diff.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | máscara de terreno de otro mapa | habilitado (Git LFS) |
| 20 | `Ground_08_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | máscara de terreno de otro mapa | habilitado (Git LFS) |
| 21 | `Ground_09_diff.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | máscara de terreno de otro mapa | habilitado (Git LFS) |
| 22 | `Ground_09_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | máscara de terreno de otro mapa | habilitado (Git LFS) |
| 23 | `Ground_10_diff.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | máscara de terreno de otro mapa | habilitado (Git LFS) |
| 24 | `Ground_10_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | máscara de terreno de otro mapa | habilitado (Git LFS) |
| 25 | `Ground_11_diff.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | máscara de terreno de otro mapa | habilitado (Git LFS) |
| 26 | `Ground_11_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | máscara de terreno de otro mapa | habilitado (Git LFS) |
| 27 | `Ground_12_diff.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | máscara de terreno de otro mapa | habilitado (Git LFS) |
| 28 | `Ground_12_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | máscara de terreno de otro mapa | habilitado (Git LFS) |
| 29 | `Ground_13_diff.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | máscara de terreno de otro mapa | habilitado (Git LFS) |
| 30 | `Ground_13_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | máscara de terreno de otro mapa | habilitado (Git LFS) |
| 31 | `Ground_14_diff.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | máscara de terreno de otro mapa | habilitado (Git LFS) |
| 32 | `Ground_14_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | máscara de terreno de otro mapa | habilitado (Git LFS) |
| 33 | `Kallio.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | roca | habilitado (Git LFS) |
| 34 | `Kallio6.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | roca | habilitado (Git LFS) |
| 35 | `Kallioleikkaus2_NM.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | roca | habilitado (Git LFS) |
| 36 | `Kannirannitalot.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | casas / techos | habilitado (Git LFS) |
| 37 | `Kannirannitalot2.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | casas / techos | habilitado (Git LFS) |
| 38 | `Kannirannitalot2_map.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | casas / techos | habilitado (Git LFS) |
| 39 | `Kannirannitalot_map.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | casas / techos | habilitado (Git LFS) |
| 40 | `Katos.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | casas / techos | habilitado (Git LFS) |
| 41 | `Katos_NM.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | casas / techos | habilitado (Git LFS) |
| 42 | `Maasto_01.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | tierra | habilitado (Git LFS) |
| 43 | `Maasto_02.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | tierra | habilitado (Git LFS) |
| 44 | `Metsa_02.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | suelo de bosque | habilitado (Git LFS) |
| 45 | `Metsa_google.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | suelo de bosque | habilitado (Git LFS) |
| 46 | `Mustikkapohja2.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | suelo de bosque | habilitado (Git LFS) |
| 47 | `Mustikkapohja4.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | suelo de bosque | habilitado (Git LFS) |
| 48 | `NM.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | utilitaria (color plano / colisión) | habilitado (Git LFS) |
| 49 | `Nauha.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | postes / cintas | habilitado (Git LFS) |
| 50 | `Ojanpenkka4_NM.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | cuneta | habilitado (Git LFS) |
| 51 | `Ojanpenkka_NM.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | cuneta | habilitado (Git LFS) |
| 52 | `PUNTO_NM.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | vehículo (auto) | habilitado (Git LFS) |
| 53 | `Pelto.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | pasto (detalle) | habilitado (Git LFS) |
| 54 | `Penkka_01_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | talud / corte | habilitado (Git LFS) |
| 55 | `Penkka_02_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | talud / corte | habilitado (Git LFS) |
| 56 | `Penkka_03_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | talud / corte | habilitado (Git LFS) |
| 57 | `Penkka_04_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | talud / corte | habilitado (Git LFS) |
| 58 | `Penkka_05_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | talud / corte | habilitado (Git LFS) |
| 59 | `Penkka_06_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | talud / corte | habilitado (Git LFS) |
| 60 | `Penkka_07_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | talud / corte | habilitado (Git LFS) |
| 61 | `Penkka_08_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | talud / corte | habilitado (Git LFS) |
| 62 | `Penkka_09_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | talud / corte | habilitado (Git LFS) |
| 63 | `Penkka_10_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | talud / corte | habilitado (Git LFS) |
| 64 | `Penkka_11_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | talud / corte | habilitado (Git LFS) |
| 65 | `Penkka_diff.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | talud / corte | habilitado (Git LFS) |
| 66 | `Punto_map.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | vehículo (auto) | habilitado (Git LFS) |
| 67 | `Rajatievix.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | ripio (detalle) | habilitado (Git LFS) |
| 68 | `Rajatievix_2kuoppa.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | ripio (detalle) | habilitado (Git LFS) |
| 69 | `Rajatievix_2kuoppa_NM.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | ripio (detalle) | habilitado (Git LFS) |
| 70 | `Rajatievix_2kuoppa_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | ripio (detalle) | habilitado (Git LFS) |
| 71 | `Rajatievix_NM.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | ripio (detalle) | habilitado (Git LFS) |
| 72 | `Rajatievix_detail.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | ripio (detalle) | habilitado (Git LFS) |
| 73 | `Rajatievix_kumpu_NM.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | ripio (detalle) | habilitado (Git LFS) |
| 74 | `Rajatievix_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | ripio (detalle) | habilitado (Git LFS) |
| 75 | `Rajatievix_sora.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | ripio (detalle) | habilitado (Git LFS) |
| 76 | `Rajatievix_sora_NM.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | ripio (detalle) | habilitado (Git LFS) |
| 77 | `Rajatievix_sora_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | ripio (detalle) | habilitado (Git LFS) |
| 78 | `Risteys_Plate1.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | tiras de camino de otro mapa | habilitado (Git LFS) |
| 79 | `Risteys_Plate1_NM.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | tiras de camino de otro mapa | habilitado (Git LFS) |
| 80 | `Risteys_Plate1_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | tiras de camino de otro mapa | habilitado (Git LFS) |
| 81 | `Risteys_Plate2.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | tiras de camino de otro mapa | habilitado (Git LFS) |
| 82 | `Risteys_Plate2_NM.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | tiras de camino de otro mapa | habilitado (Git LFS) |
| 83 | `Risteys_Plate2_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | tiras de camino de otro mapa | habilitado (Git LFS) |
| 84 | `Road_Plate1.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | tiras de camino de otro mapa | habilitado (Git LFS) |
| 85 | `Road_Plate1_NM.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | tiras de camino de otro mapa | habilitado (Git LFS) |
| 86 | `Road_Plate1_mask.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | tiras de camino de otro mapa | habilitado (Git LFS) |
| 87 | `Ruoho_01.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | pasto (detalle) | habilitado (Git LFS) |
| 88 | `Ruoho_02.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | pasto (detalle) | habilitado (Git LFS) |
| 89 | `Ruoho_03.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | pasto (detalle) | habilitado (Git LFS) |
| 90 | `Ruoho_P01.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | pasto (detalle) | habilitado (Git LFS) |
| 91 | `Ruoho_P02.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | pasto (detalle) | habilitado (Git LFS) |
| 92 | `SAHKOPLA.DDS` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | poste eléctrico | habilitado (Git LFS) |
| 93 | `Sora.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | ripio (detalle) | habilitado (Git LFS) |
| 94 | `Tienpenkka_6.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | talud / corte | habilitado (Git LFS) |
| 95 | `Tienpenkka_6_NM.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | talud / corte | habilitado (Git LFS) |
| 96 | `Tienpenkka_7_NM.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | talud / corte | habilitado (Git LFS) |
| 97 | `blank_226_225_221.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | utilitaria (color plano / colisión) | habilitado (Git LFS) |
| 98 | `blank_255_255_2552.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | utilitaria (color plano / colisión) | habilitado (Git LFS) |
| 99 | `fence01.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | alambrado | habilitado (Git LFS) |
| 100 | `gravel_01_detail.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | ripio (detalle) | habilitado (Git LFS) |
| 101 | `horisontti_luo.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | árboles boreales / horizonte | habilitado (Git LFS) |
| 102 | `jarvi_map.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | agua (lago) | habilitado (Git LFS) |
| 103 | `jarvi_ref.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | agua (lago) | habilitado (Git LFS) |
| 104 | `kallioleikkaus2.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | roca | habilitado (Git LFS) |
| 105 | `kannirannimerkit.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | carteles / marcas | habilitado (Git LFS) |
| 106 | `kivet.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | roca | habilitado (Git LFS) |
| 107 | `kivet_NM.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | roca | habilitado (Git LFS) |
| 108 | `kulunut_leikattu.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | pasto (detalle) | habilitado (Git LFS) |
| 109 | `lapinakyva_jarrutus.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | marcas de frenada | habilitado (Git LFS) |
| 110 | `lapinakyva_jarrutus2.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | marcas de frenada | habilitado (Git LFS) |
| 111 | `lidi3d.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | carteles / marcas | habilitado (Git LFS) |
| 112 | `mantymetsaa.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | árboles boreales / horizonte | habilitado (Git LFS) |
| 113 | `merkit_plate_sprint.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | carteles / marcas | habilitado (Git LFS) |
| 114 | `mustikka4_metsa.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | suelo de bosque | habilitado (Git LFS) |
| 115 | `oja.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | cuneta | habilitado (Git LFS) |
| 116 | `ojanpenkka.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | cuneta | habilitado (Git LFS) |
| 117 | `ojanpenkka4.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | cuneta | habilitado (Git LFS) |
| 118 | `otpo_01.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | atlas de objetos/vehículos | habilitado (Git LFS) |
| 119 | `otpo_02.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | atlas de objetos/vehículos | habilitado (Git LFS) |
| 120 | `otpo_04.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | atlas de objetos/vehículos | habilitado (Git LFS) |
| 121 | `otpt_02.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | atlas de objetos/vehículos | habilitado (Git LFS) |
| 122 | `pohja.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | base de otro mapa | habilitado (Git LFS) |
| 123 | `postilaatikot.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | postes / cintas | habilitado (Git LFS) |
| 124 | `punto.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | vehículo (auto) | habilitado (Git LFS) |
| 125 | `rajatievix_kumpu.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | ripio (detalle) | habilitado (Git LFS) |
| 126 | `ruotsipenkka.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | talud / corte | habilitado (Git LFS) |
| 127 | `tienpenkka_4.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | talud / corte | habilitado (Git LFS) |
| 128 | `tienpenkka_7.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | talud / corte | habilitado (Git LFS) |
| 129 | `treewall_seka.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | árboles boreales / horizonte | habilitado (Git LFS) |
| 130 | `ttpo_04.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | atlas de objetos/vehículos | habilitado (Git LFS) |
| 131 | `vesi_NM_2.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | agua | habilitado (Git LFS) |
| 132 | `vesi_normalmap.dds` | Drive (carpeta "texture" de nicolaschebel123) | Permiso verbal declarado; falta por escrito → NO VERIFICADA | agua | habilitado (Git LFS) |
| 133 | `IMG_6865.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | textura general · clase A | referencia (original sin tocar) |
| 134 | `IMG_6866.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | piso pedregoso · clase A | referencia (original sin tocar) |
| 135 | `IMG_6867.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | cielo · clase D | referencia (original sin tocar) |
| 136 | `IMG_6868.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | piso pedregoso · clase B | referencia (original sin tocar) |
| 137 | `IMG_6869.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | alambrados / pasto · clase B | referencia (original sin tocar) |
| 138 | `IMG_6870.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | piso pedregoso / pasto · clase D | referencia (original sin tocar) |
| 139 | `IMG_6871.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | pasto / cielo · clase D | referencia (original sin tocar) |
| 140 | `IMG_6872.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | alambrados / pasto · clase C | referencia (original sin tocar) |
| 141 | `IMG_6873.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | textura general · clase D | referencia (original sin tocar) |
| 142 | `IMG_6874.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | huellas / ripio suelto / pasto · clase B | referencia (original sin tocar) |
| 143 | `IMG_6875.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | textura general · clase D | referencia (original sin tocar) |
| 144 | `IMG_6876.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | textura general · clase D | referencia (original sin tocar) |
| 145 | `IMG_6877.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | textura general · clase D | referencia (original sin tocar) |
| 146 | `IMG_6878.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | textura general · clase D | referencia (original sin tocar) |
| 147 | `IMG_6879.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | textura general · clase D | referencia (original sin tocar) |
| 148 | `IMG_6880.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | ripio suelto · clase A | referencia (original sin tocar) |
| 149 | `IMG_6881.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | piso pedregoso · clase A | referencia (original sin tocar) |
| 150 | `IMG_6883.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | huellas / ripio suelto · clase A | referencia (original sin tocar) |
| 151 | `IMG_6884.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | piso pedregoso · clase D | referencia (original sin tocar) |
| 152 | `IMG_6885.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | ripio suelto / piso pedregoso · clase C | referencia (original sin tocar) |
| 153 | `IMG_6886.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | banco de curva / huellas / ripio suelto / piso pedregoso · clase C | referencia (original sin tocar) |
| 154 | `IMG_6887.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | carteles / cuneta / banco de curva / pasto / matas · clase B | referencia (original sin tocar) |
| 155 | `IMG_6888.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | descarte · clase E | referencia (original sin tocar) |
| 156 | `IMG_6889.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | descarte · clase E | referencia (original sin tocar) |
| 157 | `IMG_6890.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | huellas / cielo · clase B | referencia (original sin tocar) |
| 158 | `IMG_6891.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | ripio suelto / pasto / matas / cielo · clase C | referencia (original sin tocar) |
| 159 | `IMG_6892.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | ripio suelto · clase B | referencia (original sin tocar) |
| 160 | `IMG_6893.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | cuneta / huellas / ripio suelto / pasto · clase A | referencia (original sin tocar) |
| 161 | `IMG_6894.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | banco de curva / ripio suelto / pasto / cielo · clase A | referencia (original sin tocar) |
| 162 | `IMG_6895.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | banco de curva / huellas · clase B | referencia (original sin tocar) |
| 163 | `IMG_6896.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | cuneta · clase B | referencia (original sin tocar) |
| 164 | `IMG_6897.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | pasto · clase A | referencia (original sin tocar) |
| 165 | `IMG_6898.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | banco de curva / huellas · clase D | referencia (original sin tocar) |
| 166 | `IMG_6899.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | banco de curva / huellas / ripio suelto · clase A | referencia (original sin tocar) |
| 167 | `IMG_6900.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | carteles · clase D | referencia (original sin tocar) |
| 168 | `IMG_6901.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | carteles · clase D | referencia (original sin tocar) |
| 169 | `IMG_6902.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | piso pedregoso · clase A | referencia (original sin tocar) |
| 170 | `IMG_6903.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | textura general · clase B | referencia (original sin tocar) |
| 171 | `IMG_6904.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | huellas / piso pedregoso · clase A | referencia (original sin tocar) |
| 172 | `IMG_6905.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | huellas · clase B | referencia (original sin tocar) |
| 173 | `IMG_6906.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | huellas · clase A | referencia (original sin tocar) |
| 174 | `IMG_6907.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | huellas / ripio suelto / piso pedregoso · clase B | referencia (original sin tocar) |
| 175 | `IMG_6908.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | textura general · clase D | referencia (original sin tocar) |
| 176 | `IMG_6909.HEIC` | Foto propia (iPhone 13, 14/11/2026) | Propia (Lucas Barria) — declarada en el manifiesto | huellas / ripio suelto · clase D | referencia (original sin tocar) |
| 177 | `rg_east_dry.dds` | Derivada de fotos propias (6865/6866/6902) | Propia — derivada de fotos 6865/6866/6902, declarada en el manifiesto | piso Río Grande (generador) | en uso |
| 178 | `rg_east_dry.png` | Derivada de fotos propias (6865/6866/6902) | Propia — derivada de fotos 6865/6866/6902, declarada en el manifiesto | piso Río Grande (generador) | en uso |
| 179 | `rg_east_dry_ao_rough_h.png` | Derivada de fotos propias (6865/6866/6902) | Propia — derivada de fotos 6865/6866/6902, declarada en el manifiesto | piso Río Grande (generador) | en uso |
| 180 | `rg_east_dry_nm.dds` | Derivada de fotos propias (6865/6866/6902) | Propia — derivada de fotos 6865/6866/6902, declarada en el manifiesto | piso Río Grande (generador) | en uso |
| 181 | `rg_gravel_loose.dds` | Derivada de fotos propias (6865/6866/6902) | Propia — derivada de fotos 6865/6866/6902, declarada en el manifiesto | piso Río Grande (generador) | en uso |
| 182 | `rg_gravel_loose.png` | Derivada de fotos propias (6865/6866/6902) | Propia — derivada de fotos 6865/6866/6902, declarada en el manifiesto | piso Río Grande (generador) | en uso |
| 183 | `rg_gravel_loose_ao_rough_h.png` | Derivada de fotos propias (6865/6866/6902) | Propia — derivada de fotos 6865/6866/6902, declarada en el manifiesto | piso Río Grande (generador) | en uso |
| 184 | `rg_gravel_loose_nm.dds` | Derivada de fotos propias (6865/6866/6902) | Propia — derivada de fotos 6865/6866/6902, declarada en el manifiesto | piso Río Grande (generador) | en uso |
| 185 | `rg_track_compacted.dds` | Derivada de fotos propias (6865/6866/6902) | Propia — derivada de fotos 6865/6866/6902, declarada en el manifiesto | piso Río Grande (generador) | en uso |
| 186 | `rg_track_compacted.png` | Derivada de fotos propias (6865/6866/6902) | Propia — derivada de fotos 6865/6866/6902, declarada en el manifiesto | piso Río Grande (generador) | en uso |
| 187 | `rg_track_compacted_ao_rough_h.png` | Derivada de fotos propias (6865/6866/6902) | Propia — derivada de fotos 6865/6866/6902, declarada en el manifiesto | piso Río Grande (generador) | en uso |
| 188 | `rg_track_compacted_nm.dds` | Derivada de fotos propias (6865/6866/6902) | Propia — derivada de fotos 6865/6866/6902, declarada en el manifiesto | piso Río Grande (generador) | en uso |
| 189 | `rg_west_dry.dds` | Derivada de fotos propias (6865/6866/6902) | Propia — derivada de fotos 6865/6866/6902, declarada en el manifiesto | piso Río Grande (generador) | en uso |
| 190 | `rg_west_dry.png` | Derivada de fotos propias (6865/6866/6902) | Propia — derivada de fotos 6865/6866/6902, declarada en el manifiesto | piso Río Grande (generador) | en uso |
| 191 | `rg_west_dry_ao_rough_h.png` | Derivada de fotos propias (6865/6866/6902) | Propia — derivada de fotos 6865/6866/6902, declarada en el manifiesto | piso Río Grande (generador) | en uso |
| 192 | `rg_west_dry_nm.dds` | Derivada de fotos propias (6865/6866/6902) | Propia — derivada de fotos 6865/6866/6902, declarada en el manifiesto | piso Río Grande (generador) | en uso |
| 193 | `texturas_v5.json` | Derivada de fotos propias (6865/6866/6902) | Propia — derivada de fotos 6865/6866/6902, declarada en el manifiesto | piso Río Grande (generador) | en uso |
