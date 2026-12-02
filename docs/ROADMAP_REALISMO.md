# Roadmap permanente de realismo visual — Río Grande Visual V2 y reutilización regional

- Fecha: 2026-11-22.
- Rama: `integration/phase-2-final` (`C:\Users\Lucas\generador-de-pistas`).
- Estado: **propuesta para aprobación**. No se implementó nada de este roadmap. No se regeneró, exportó ni instaló nada. No se tocó Parque Nacional.
- Directiva de origen: `docs/DIRECTIVA_REALISMO_VISUAL.md` (228 líneas, SHA256 `E5EDC1395BD60644268A915994E0173C01F96CD90225914A47C12DB581FCEAE3`). **No editada**; cualquier enmienda irá en otro archivo.
- Ámbito: planificación. Prioridad vigente sigue siendo conseguir y validar una pista funcional en Assetto Corsa; el realismo es una línea estratégica permanente, no un trabajo aislado de embellecimiento.

## 0. Relación con lo que ya existe (no repetir auditorías)

Este roadmap **no reaudita**: consolida evidencia ya producida y la ordena según la sección 10 de la directiva.

| Documento / hito existente | Qué aporta y cómo se usa aquí |
| --- | --- |
| `DIRECTIVA_REALISMO_VISUAL.md` §2 | Fidelidad geográfica antes que decoración. Eje GPS, longitud, alturas, pendientes, peraltes, anchuras, curvatura y elementos reales **no se modifican** para lograr efectos cosméticos. |
| `DIRECTIVA_REALISMO_VISUAL.md` §7 | Marco del benchmark reutilizable: 8 categorías, cámaras comparables, antes/después, artefactos, rendimiento y fidelidad geométrica. Se concreta en la sección 4 de este archivo. |
| `DIRECTIVA_REALISMO_VISUAL.md` §10 | Orden obligatorio de hitos H0→H7. Se respeta literalmente en la sección 5. |
| OC-V1..OC-V6 (`docs/VISUAL_AUDIT_AC_RIO_GRANDE_20261122.md`, `materials_lighting.test.js`, `phase21_overpass.test.js`) | Hallazgos ya corregidos en código o aún abiertos. Se reutilizan sus criterios; no se vuelven a diagnosticar desde cero. OC-V1 (línea negra) mitigado pero sin A/B en AC; OC-V2 (rangos de luz) sin AC posterior; OC-V3 (asimetría) parcial; OC-V4 (tranqueras/alcantarillas) y OC-V5 (texel) pendientes; OC-V6 (coirón/presupuesto) pendiente. |
| `REALISM_CAPABILITY_INVENTORY.md`, `REALISM_BENCHMARK_REPORT.md` | Inventario honesto: **ninguna característica de apariencia visual está «implementada y VALIDADA»**; la única categoría 1 es trazabilidad de píxeles. Se conserva esa clasificación; no se revalida por decreto. |
| `PBR_VEGETATION_PHASE_2.md`, `PBR_PHASE_2_1_REPORT.md`, `POST_IMPLEMENTATION_AUDIT_PBR.md` | Base de vegetación PBR, DDS y ORM. Se reutiliza; queda pendiente la calibración extremo a extremo y la documentación de licencias. |
| `P1..P7` (`ac/session_1635/comparative_analysis.md`) | P1 completado en su parte humana, con H1–H8; **sin aprobación para P2–P7**. Este roadmap propone ese orden, no lo autoriza. |
| `REVISION_VISUAL_CLAUDE_INTENTO_3.md`, `DIAGNOSTICO_H1_H2_H3_H6_H8.md` | Revisión humana de las 7 capturas y diagnóstico técnico de H1/H2/H3/H6/H8. Fuente de los criterios de aceptación de H1–H3. |
| `correcciones_propuestas/` + `PLAN_P2_P3_AGARRE.md` | Correcciones mínimas ya preparadas con TDD, **no cableadas**. Se reutilizan tal cual en H1/H2; H6 es opcional. |
| `PROCEDIMIENTO_CAPTURA_SIGUIENTE_PRUEBA.md` + `prepare_next_capture_profile.ps1` | Base del benchmark visual (sectores, cámara limpia, sin HUD). El script está parseado pero **no ejecutado**. |

**Conclusión de partida:** FASE 1 tiene **PASS acotado**. Faltan V1-07 (CSP), V2-06 (IA/copiloto) y una única sesión con vuelta limpia + 7 capturas válidas. Por eso el hito H0 de la directiva («no interrumpir el diagnóstico y la validación funcional») sigue abierto y es prerequisite de todo lo demás.

## 1. Reglas que gobiernan el roadmap

1. **Un cambio por build.** No se mezclan visual, físico y vegetación en la misma regeneración; si algo cambia, se atribuye a una sola causa.
2. **Aprobación por etapa.** Cada hito requiere autorización explícita antes de tocar `src/`, `config/` o regenerar. Aprobar H2 no implica aprobar H3.
3. **Geometría reconstruida Intocable.** Se distinguen: geometría real, microgeometría visual, decoración ambiental y configuración del juego. Solo se modifica lo visual/decorativo (§2 de la directiva).
4. **Sin declarar terminado sin pruebas.** Todo hito cierra con tests ejecutados y evidencia escrita; una captura bonita no basta (§7).
5. **Assets con licencia verificada.** Registrar procedencia y licencia de cada DDS; los 293 DDS sin documentar (D8) bloquean entrega externa. Política ya documentada: CC0/CC BY/CC BY-SA/dominio público permitidos; OSM con atribución ODbL; HDRI Poly Haven CC0; **Mapillary Terms excluidas** salvo aceptación explícita; no eliminar `LICENCIAS_DATOS.txt`. Las 15 JPG de Drive son referencia técnica, no fuente de assets; su licencia/permiso debe verificarse antes de cualquier reproducción.
6. **Perfil aislado siempre.** `launch_ac_isolated.cmd`; verificar hash de `race.ini` personal `DE8E022469C38F5803024A71EF47D9FAE363D5FD96805994254C5AA1368759C4` antes y después. Nunca Content Manager con el perfil personal. Lucas conduce; OpenCode no envía teclas.
7. **Sin borrados.** Descartades se mueven a `_descartados/`; evidencias, backups y originales nunca se sobrescriben.
8. **Sin commit, push, merge, rebase ni cambio de rama.** Sin acceso a `generador-de-pistas-pbr`. Sin tocar instalaciones de AC.

## 2. Capacidades implementadas y brechas reales por categoría (§7)

Leyenda: **Impl.** = existe en código y está probado en repositorio; **Doc.** = documentado pero sin validación en AC; **Brecha** = defecto confirmado con evidencia; **Test** = cobertura automatizada existente.

| Cat. | Impl. | Doc. (sin validar en AC) | Brecha real confirmada | Tests |
| --- | --- | --- | --- | --- |
| **1. Geometría y relieve** | Eje/alturas y caché (`core.js:155-204`), `edgeFix` (`:862,890,904`), perfiles A/B/C/D y cordón dos escalas (`:282-411`), `sideBand` (`:641`), terreno (`:945`), DEM externo (`app.js:647-705`) | Continuidad carretera–terreno a 1/5/15 m solo propuesta; E3 del GeoTIFF validada solo como lectura/build | H3 «losa flotante»: banda visual de bloques de 100 m y UV grandes no reproyectada al terreno; DEM ~30 m insuficiente para microdetalle; `routeArgs` no pasa tranqueras/alcantarillas (OC-V4) | `side_profiles.test.js` (invariancia en 9.015 secciones, asimetría, ≥20 % sin cordón, cortes, determinismo), `recon_geotiff.test.js`, `phase21_geotiff_multi.test.js` |
| **2. Camino** | Franjas físicas, huellas, baches, serrucho y charcos (`core.js:415-560`), máscaras R/G/B y `rs_*` (`app.js:891,4023`), particionado de claves físicas (`:5013-5029,5725-5740`) | Contraste visual de huellas/banco de curva (P5); `surfaces.ini` sin conducción calibrada | H1 costura en `pos 0,3158` con **mismo material `rs_10`** en KN5: defecto de textura/UV (`Math.sign(s)` en `app.js:4089`, identidad W/E `:1795-1803`); piso borroso de cerca; H8 velocidades 182–192 km/h con `friction` PROVISIONAL | `texture_determinism.test.js`, `pbr_materials.test.js`, `side_profiles.test.js` |
| **3. Bordes y cunetas** | Perfil de 10 puntos, cunetas/accesos/cortes (`core.js:282-411`), banda `SIDEVIS_*`/`sb_*` (`:633-665`), exclusión de sombras (`app.js:5441,5453,6051`), texturas de cuneta/verge (`:1239-1275`) | OC-V1 mitigado en código sin A/B en AC; OC-V4 y OC-V5 pendientes | H2 parche en S3/S6 en `sb_L_0` (`cast=False` en KN5): franjas escalonadas (`app.js:3142-3145`), **no sombra**; texel 2,5×5 cm/px vs objetivo ≤1,5; H5 cordones continuos/simétricos pese a OC-V3 | `side_profiles.test.js`, `materials_lighting.test.js` (OC-V1.1–V1.4), `exportkit.test.js` |
| **4. Vegetación** | Distribución por semilla/LOD (`core.js:1043-1105`), `VEGCLASS` e informe, `TREES_tufts` instanciadas (`app.js:4440`), GrassFX (`entorno.js:181-196`) | Especies/fenología y evidencia botánica por sector; OC-V6 sin etiquetar coirón ni test de presupuesto | H4 pasto verde lima uniforme, **sin coirón ni suelo desnudo** en 7 capturas; P6 no aplicado; 12 fotos sin GPS individual (evidencia general de radio 25 km) | `pbr_vegetation.test.js` (22 comprobaciones), `pbr_manifest.test.js`, `recon_evidence.test.js` |
| **5. Materiales y texturas** | Definición física+visual (`app.js:838-1051`), ORM y slots KN5 multilayer (`:5405-5414`, `:5990+`), diagnóstico AO, biblioteca DDS | Contrato PBR extremo a extremo, calibración física y consumo real de AO/rugosidad/altura en motor | Orden de canales **inferido, no calibrado** (el propio diagnóstico advierte no usarlo como PBR); 118 DDS difieren en píxeles entre baseline y V2 → V2 PENDING por decisión documental; licencia de 293 DDS **no documentada** (D8) | `pbr_materials.test.js` (37), `pbr_manifest.test.js`, `phase21_ao_diagnostic.test.js`, `texture_determinism.test.js` |
| **6. Iluminación y atmósfera** | Visor PCF 2048² (`app.js:5499+`), HDRI Poly Haven + `FogExp2` (`:1209-1216`), cielo nublado, parámetros KN5 (`parametros_fisicos.json:842-861`, `kn5MatProps :5975`) | Clima lo impone AC/CSP; luz/sombras/bruma sin captura revisada ni preset fijo; P2/P3 no aprobados | Sombras casi negras y dentadas y vetas visibles; D4 confirmado en código, no medido en V2; `ksAmbient/ksDiffuse` fijos en export原本, OC-V2 sin AC posterior; bruma no confirmada | `materials_lighting.test.js` (OC-V2.1–2.3); **sin test de cielo/HDRI/fog ni de apariencia luminosa** |
| **7. Objetos y entorno** | Objetos georreferenciados/editables (`objetos.js:1-25`), cartelería, horizonte con curvatura/refracción (`entorno.js:1-13`), Overpass y alambrados OSM/fallback (`app.js:2400-2613`) | GrassFX y geometría lejana dependen de CSP ≥0.1.79; cobertura Overpass no verificada | Sin mallas detalladas propias más allá de cajas/billboards/icoesferas; licencia DDS sin documentar; H6 extremo recto es **intencional** (ruta abierta) + HUD contaminante, no bug de geometría | `phase21_overpass.test.js`, `recon_networks.test.js`, `recon_evidence.test.js`; **sin test dedicado de geometría de objetos** |
| **8. Rendimiento** | LOD de vegetación y piedras (`core.js:1043-1066,1226+`), caché geométrica/ORM, blobs/IndexedDB, cesión de hilo, particionado 65.000 vértices/100 m y `MAX_KM=20`, ZIP streaming/ZIP64 (`exportkit.js`) | Perfil propio de FPS/tiempo de carga/pops no publicado; memoria Stage 5 sí medida (pico 1.533 MB, 22,5 s) sin capturas cerradas | **Sin medición de FPS ni pops**; límite real 20 km con piloto de 18,95 km; `{race}` sin avisos es señal funcional, no perfil | `exportkit.test.js`, `texture_determinism.test.js`, `side_profiles.test.js`, `phase21_build.test.js` |

**Lectura honesta:** hay mucha capacidad implementada y testeada en repositorio, pero la validación visual en AC es casi inexistente. El trabajo caro no es escribir más código: es cerrar el bucle captura → revisión → métrica → corrección.

## 3. Benchmark visual reutilizable (§7)

### 3.1 Sectores fijos

Siete posiciones normalizadas de la vuelta ya usadas en `capturas\intento_3\` (V2), sobre una pista de **2,673 km**:

| # | `pos` | km | Foco documentado |
| ---: | --- | --- | --- |
| 1 | 0,1553 | 0,40 | V1-05/V2-03/OC-V5: huellas y lomo central |
| 2 | 0,3158 | 0,80 | **H1**, OC-V3/V4/V1: cordones, cortes, línea negra |
| 3 | 0,4516 | 1,20 | OC-V2/OC-V5, IMG_6896: talud interior H:V≈5, fondo 0,4 m, pared exterior H:V≈0,8. Ya hay vista lateral a ras de cuneta con auto detenido; falta la cámara libre a 1,5 m |
| 4 | 0,6079 | 1,60 | OC-V6: coirón, claros, suelo desnudo |
| 5 | 0,7671 | 2,00 | IMG_6885/6887: curva cerrada, radio ≈108 m, banco externo, huellas hacia adentro |
| 6 | 0,9170 | 2,41 | **H2**, OC-V5: cámara baja 1–2 m del borde, densidad de texel |
| 7 | 0,9911 | 2,63 | H6/H7: fin de ruta abierta (`closed:false`) + HUD contaminante |

Se conservan para que antes/después sea comparable. El juego de referencia de la auditoría usa **km 0,1 / 0,8 / 1,6 / 2,5**, cada uno con cabina + persecución + cámara libre lateral a 1,5 m, más vista aérea a 30 m = **13 capturas** (`VISUAL_AUDIT_AC_RIO_GRANDE_20261122.md:142`). Pendiente: capturar la cámara libre a 1,5 m y la aérea a 30 m; el intento 3 tiene cámara interior con parante y HUD (H7). `capture_log.txt` debe registrar `pos` creciente y `km`.

### 3.2 Cámaras y captura

- Cámara de capó o externa, **sin HUD, sin parante, sin telemetría en pantalla**: `CHAT=0`, `GMETER=0`, `RG_TELEMETRIA=0` en el perfil aislado (preparado en `prepare_next_capture_profile.ps1`, **no ejecutado**).
- `capture.ps1 -TargetPid 0`: no cambia el foco. Lucas conduce; OpenCode solo captura y lee telemetría.
- Una sola sesión debe producir vuelta limpia + 7 capturas; eso cierra el PASS acotado de FASE 1.
- Cada captura se guarda con sufijo de build y se registra en un índice; nunca se sobrescribe una captura anterior.

**Scripts y métricas ya disponibles (reutilizar, no rehacer):**

- `ac/session_1635/image_metrics.ps1`: muestreo cada `step=max(4,min(w,h)/120)`; 12 columnas `file,w,h,samples,mean_r,mean_g,mean_b,lum_p10,lum_p50,lum_p90,lum_sd,sat_mean`; uso `-Paths <PNG...> -OutCsv <csv>`. Ya existen `photo_metrics.csv` (44 fotos), `ac_capture_metrics.csv` y `capturas/intento_3/capture_metrics.csv` + `metrics_sector_*.csv` (7 capturas).
- `merge_metrics.py` y `summary_metrics.py` (`ac/session_1635/`): consolidan `ac_metric_*.csv` y calculan medianas/mín/máx.
- `capture_sectors.ps1 -Out ... -Session ... -CaptureSubdir "intento_4"` (umbrales `0,15/0,30/0,45/0,60/0,75/0,90/0,985`; lee últimas 50 líneas del CSV con `InvariantCulture`) y `capture.ps1 -Path <png> -TargetPid 0`.
- `verify_lucas_lap.py` / `verify_lucas_lap_segment.py`: validan `pos→1`, duración, distancia, saltos, velocidad, pedales y antigüedad del CSV (`t,pos,kmh,x,z,...`).
- **No existe aún** diff de píxeles ni medidor de FPS/pops: brechas a cubrir en H6.

### 3.3 Evaluación por categoría

| Categoría | Métrica / comprobación | Fuente |
| --- | --- | --- |
| Geometría y relieve | Fidelidad de eje/alturas (invariancia en 9.015 secciones); continuidad 1/5/15 m; ausencia de «losa flotante» | `side_profiles.test.js`, revisión humana |
| Camino | Costura H1 ausente en S2; textura no borrosa de cerca; franjas físicas presentes | capturas S2, KN5 `rs_10` |
| Bordes y cunetas | Parche H2 ausente en S3/S6; correlación L/R < 0,3; ≥20 % sin cordón; texel ≤1,5 cm/px | `side_profiles.test.js`, capturas |
| Vegetación | Presencia de coirón y suelo desnudo; claros; densidad por región; sin patrón repetitivo | capturas S1/S3/S4/S6, `VEGETACION.txt` |
| Materiales y texturas | Sin repetición evidente; canales AO/rugosidad/altura calibrados; licencias documentadas | `pbr_materials.test.js`, `pbr_manifest.test.js` |
| Iluminación y atmósfera | Luminancia media pasto sombra/sol ≥ 0,25; sombras no casi negras; sin vetas | capturas + medición de luminancia |
| Objetos y entorno | Elementos solo donde la evidencia los justifica; sin árboles/montañas añadidos | revisión humana, `objetos.js` |
| Rendimiento | FPS medio y mínimo, pops, pico de memoria, tiempo de export; comparar con Stage 5 (1.533 MB, 22,5 s) | nueva medición + `{race}.json` |

**Umbrales ya definidos (no inventar otros):** P2 ±15 % de saturación/medias frente a las fotos; P3 ≥0,25 de luminancia sombra/sol; P4 correlación L/R <0,3, ≥20 % del tramo sin cordón y ≥1 corte por elemento detectado; P5 ≤1,5 cm/px a 2 m y máscara de ruido 3–10 m; P6 línea negra ausente en 13 capturas y pasto ±15 %; P7 licencia documentada por DDS o bundle marcado «uso interno». De `VISUAL_AUDIT_AC_RIO_GRANDE_20261122.md:144-155`: desvío de cresta en ventanas de 100 m ≥40 % del alto medio, h:v ≥2 hacia el campo en ≥95 % de secciones, ninguna línea recta de color >20 m, y `node --test` + KN5 determinista + nodos fuera de costados idénticos + AC V1/V2 = PASS.

**Precaución de medición:** las medianas foto vs AC son `mean_r 138,2/106,1`, `lum_p50 140,0/109,8`, `sat_mean 0,16/0,48`; el intento 3 dio `sat 0,364–0,375` y `lum_sd 98,8–102,3`, pero **no son comparables por encuadre**: no certifican el ±15 % de P2.

### 3.4 Detección de artefactos y control

Checklist por captura: línea negra (OC-V1), costura longitudinal (H1), parche recto/negro (H2), bloque recto/losa (H3), HUD/parante (H7), borde recto (H6, intencional), repetición de textura, sombras dentadas, vegetación verde uniforme. Cada improvement debe incluir **antes/después con la misma cámara y la misma posición**; una sola captura no aprueba nada.

### 3.5 Comparación de fidelidad geométrica

Antes de cada build se registran hash de ZIP/KN5 y se comparan `side_profiles.test.js` y el inventario de materiales contra el baseline. Si una mejora visual altera eje, alturas, peraltes o curvatura, se rechaza (§2 de la directiva).

## 4. Roadmap priorizado (orden literal de la §10)

Los tiempos son **estimaciones preliminares** de trabajo de implementación + verificación, **excluyendo esperas de aprobación y sesiones de conducción de Lucas**. Se afinarán al ejecutar cada hito.

### H0 — Precondición: no interrumpir diagnóstico y validación funcional (§10, apertura)

- **Objetivo:** confirmar cerrado el bloqueo `Race terminated` y cerrar la validación funcional de Río Grande Visual V2.
- **Estado:** el bloqueo `Race terminated` quedó **resuelto**: fue falta de `controls.ini` en el perfil temporal, no un defecto de pista (`ESTADO_PROYECTO.md:107`). Vueltas limpias verificadas `175705` (69,4 s, 0 cuts) y `181300` (70,493 s, 0 cuts) con replay; **pero** FASE 1 es PASS acotado por V1-07, V2-06 y falta de sesión única con capturas.
- **Criterio de salida:** V1-07 y V2-06 ejecutados con resultado; una sesión con vuelta limpia + 7 capturas válidas; hashes de control intactos (`ZIP AA20221C…405332`, `KN5 B06DBE7C…12AF1`, `race.ini DE8E0224…C4`); `rio_grande_reuse_test` 14/14.
- **Tiempo estimado:** 1–2 h de verificación + una sesión de Lucas. Complejidad: **baja** (no requiere código nuevo).
- **Dependencia:** ninguna. Bloquea H1..H7.

### H1 — Estabilizar referencia visual funcional en AC (§10.1)

- **Objetivo:** capturas limpias y comparables; resolver H6/H7 metodológicos.
- **Cambio mínimo:** ejecutar `prepare_next_capture_profile.ps1`, capturar los 7 sectores + vista lateral sin HUD. El fundido opcional de H6 se decide aparte: el borde recto es intencional (ruta abierta), el HUD es el verdadero contaminante.
- **Criterio de salida:** 7 PNG sin HUD/parante/telemetría en `capturas\intento_4\`, `pos` crecientes, revisión humana de Claude registrada en un informe nuevo; ninguna evidencia sobrescrita.
- **Tiempo estimado:** 1 h de preparación + 1 sesión de conducción. Complejidad: **baja**.

### H2 — Configuración gráfica y materiales de bajo riesgo (§10.2)

- **Objetivo:** corregir H1/H2, luego paleta (P2/D1/H4) e iluminación (P3/D4), sin tocar geometría.
- **Cambio mínimo, en este orden:**
  1. Cablear `lateralU`/`grainWeight` (H1) y `franjaWeights` (H2) desde `correcciones_propuestas\visual_repair.js` a los puntos mapeados en su README. 5 tests ya pasan con la propuesta; **no regenerar hasta aprobación**.
  2. P2: usar `REFS.cal.verge` / `parametros_fisicos.json`, sin colores nuevos; mantener `bioma = estepa fueguina (sin árboles)`.
  3. P3: tabular `ksAmbient/ksDiffuse/ksSpecular` de pistas Kunos de tierra (OC-V2) y llevar rangos a `parametros_fisicos.json` sin divergir visor/exportador.
- **Criterio de salida:** costura y parche ausentes en S2/S3/S6 con la cámara de H1; tests de `correcciones_propuestas` 5/5 + `materials_lighting.test.js` en verde; saturación de campo dentro de ±15 % de la mediana de `photo_metrics.csv` (R/G/B ≈138/138/132, sat ≈0,16); luminancia sombra/sol ≥0,25; revisión humana de montajes.
- **Riesgo:** H1 tiene dos hipótesis pendientes de A/B (complejidad **media**); H2 es **bajo**; P2 **bajo**; P3 **medio** y de alcance global. Un build por corrección.
- **Tiempo estimado:** H1 2–3 h, H2 1 h, P2 1–2 h, P3 2–3 h; total **5–9 h** + 3 sesiones AC. Complejidad global: **media**.

### H2bis — H8: agarre y física (build separado, dentro del bloque de bajo riesgo)

- **Objetivo:** acercar la conducción a la referencia real sin mezclar cambios visuales.
- **Cambio mínimo:** revisar `friction` `0,85`/`0,78` y `damping` `0,002–0,004` de `config/parametros_fisicos.json:395-464` (marcado PROVISIONAL), con bajada escalonada en un build **exclusivamente físico**.
- **Criterio de salida:** vuelta limpia de Lucas con velocidad máxima comparable a la referencia (~140 km/h del Gol Power) frente a los 182–192 km/h medidos, sin slicing en curvas; telemetría `rg_cal` y `verify_lucas_lap.py` en verde.
- **Tiempo estimado:** 2–4 h + 2 sesiones AC. Complejidad: **media**.
- **Nota de orden:** no altera la secuencia de la §10; se inserta entre los puntos 2 y 3 porque cambiar la física después de H3 mezclaría causas. Parámetros visuales y físicos nunca en el mismo build.

### H3 — Camino, bordes y cunetas (§10.3)

- **Objetivo:** H3 (losa/textura estirada), H5 (cordón simétrico), OC-V3/V4/V5.
- **Cambio mínimo:** reproyectar o suavizar el labio de `SIDEVIS_*` contra el terreno (P4/H3, complejidad **alta**); cordón asimétrico con cortes reales (P4); pasar tranqueras/alcantarillas en `routeArgs` (OC-V4); reducir texel de `sb_*` a ≤1,5 cm/px y aplicar máscara de ruido 3–10 m (P5, complejidad **media**). **No subir resolución global todavía.**
- **Criterio de salida:** sin bloques rectos ni losa en S1/S3/S4/S6 (vista lateral); correlación L/R <0,3 y ≥20 % sin cordón (`side_profiles.test.js`); línea negra ausente en 13 capturas; inventario de 143 materiales sin regresión.
- **Riesgo:** alto; puede romper OC-V1 y el inventario de materiales. Requiere regresión de nodos y comparación KN5.
- **Tiempo estimado:** 4–8 h + 2 sesiones AC. Complejidad: **alta**.

### H4 — Vegetación y entorno regional (§10.4)

- **Objetivo:** perfiles regionales reutilizables (estepa, bosque fueguino, praderas, montaña, caminos densos), H4/OC-V6/P6.
- **Cambio mínimo:** extender directiva §3: especies/familias, alturas, densidad, distribución, orientación, color, variación entre instancias, distancia de aparición y transiciones; coirón y suelo desnudo para Río Grande; CSP para pasto 3D **con alternativa sin CSP** (P6, complejidad **alta**: nuevo tipo de instancia y estimación de draw calls); documentar procedencia y licencia de los 293 DDS (P7, complejidad **baja** pero bloqueante para entrega externa).
- **Criterio de salida:** coirón y claros visibles en S1/S3/S4/S6; sin patrón repetitivo; perfil regional parametrizable y probado con dos configuraciones; licencia de cada asset registrada; `pbr_vegetation.test.js` y OC-V6 en verde.
- **Riesgo:** evidencia botánica débil (12 fotos sin GPS individual); no inventar especies sin evidencia. Licencias sin documentar bloquean entrega externa.
- **Tiempo estimado:** 8–16 h + 2 sesiones AC. Complejidad: **alta**.

### H5 — Terreno y microrelieve (§10.5)

- **Objetivo:** transiciones orgánicas y relieve sutil sin tocar alturas reconstruidas.
- **Cambio mínimo:** microgeometría visual y manchones en límites banda (3–10 m), continuidad carretera–terreno a 1/5/15 m; mejorar DEM ~30 m solo con datos Justificados. **Nunca modificar la categoría «geometría real reconstruida».**
- **Criterio de salida:** continuidad verificada en 1/5/15 m; sin líneas duras en transiciones ripio/tierra/pasto; invariancia de eje/alturas en `side_profiles.test.js`.
- **Tiempo estimado:** 4–8 h. Complejidad: **media-alta**.

### H6 — Optimizar rendimiento (§10.6)

- **Objetivo:** alto detalle sin escenarios injugables (§8).
- **Cambio mínimo:** medir primero (FPS medio/mínimo, pops, pico de memoria, tiempo de export), luego instanciación/LOD/culling/distancias, texturas optimizadas, menos draw calls, generación por sectores y memoria de exportación. Completar también el **diff de píxeles** del benchmark repetible (complejidad **media**).
- **Criterio de salida:** perfil publicado con métricas antes/después en los 7 sectores; sin regresión de FPS frente al build de H1; pico de memoria ≤ baseline 1.533 MB y export ≤22,5 s o diferencia justificada; `exportkit.test.js` en verde.
- **Tiempo estimado:** 6–12 h. Complejidad: **media-alta**.

### H7 — Validar reutilización en otra pista (§10.7)

- **Objetivo:** demostrar que las mejoras son de arquitectura, no de Río Grande.
- **Cambio mínimo:** aplicar perfiles regionales y el mismo benchmark (sectores, cámaras, métricas, licencias) a otra pista. **Parque Nacional queda excluido sin autorización explícita.**
- **Criterio de salida:** build de otra pista con los mismos 7 sectores y cámaras; diferencias explicadas por perfil regional; tests de determinismo y export en verde; revisión humana registrada.
- **Tiempo estimado:** 4–8 h + aprobación de pista destino. Complejidad: **media**.

## 5. Resumen de secuencia y tiempos

| Hito | §10 | Complejidad | Estimación | Aprobación previa |
| --- | --- | --- | --- | --- |
| H0 | apertura | baja | 1–2 h + 1 sesión | No (verificación) |
| H1 | 1 | baja | 1 h + 1 sesión | Sí (captura limpia) |
| H2 | 2 | media | 5–9 h + 3 sesiones | Sí, por subpaso |
| H2bis (H8) | 2 (física) | media | 2–4 h + 2 sesiones | Sí, build separado |
| H3 | 3 | alta | 4–8 h + 2 sesiones | Sí |
| H4 | 4 | alta | 8–16 h + 2 sesiones | Sí |
| H5 | 5 | media-alta | 4–8 h | Sí |
| H6 | 6 | media-alta | 6–12 h | Sí |
| H7 | 7 | media | 4–8 h + otra pista | Sí (y autorización de pista) |

**Total orientativo: 35–66 h de trabajo**, más sesiones de conducción de Lucas y esperas de aprobación. No es un compromiso: los tiempos se revisan al cerrar cada hito con evidencia.

## 6. Cierre de esta entrega

Este archivo es **solo planificación**. No se implementó H1..H7, no se cableó `visual_repair.js`, no se regeneró/exportó/instaló, no se tocó el KN5 instalado ni el `race.ini` personal, no se accedió a `generador-de-pistas-pbr`, no se modificó Parque Nacional ni la directiva, no hubo commit/push/cambio de rama, y no se declaró terminada ninguna funcionalidad sin pruebas.

Referencias: `DIRECTIVA_REALISMO_VISUAL.md`, `ESTADO_PROYECTO.md`, `REALISM_CAPABILITY_INVENTORY.md`, `REALISM_BENCHMARK_REPORT.md`, `VISUAL_AUDIT_AC_RIO_GRANDE_20261122.md`, `PBR_VEGETATION_PHASE_2.md`, `PBR_PHASE_2_1_REPORT.md`, `POST_IMPLEMENTATION_AUDIT_PBR.md`, `comparative_analysis.md` (P1–P7), `ac/session_lucas_20261122/REVISION_VISUAL_CLAUDE_INTENTO_3.md`, `DIAGNOSTICO_H1_H2_H3_H6_H8.md`, `PLAN_P2_P3_AGARRE.md`, `PROCEDIMIENTO_CAPTURA_SIGUIENTE_PRUEBA.md`, `correcciones_propuestas/README.md`.
