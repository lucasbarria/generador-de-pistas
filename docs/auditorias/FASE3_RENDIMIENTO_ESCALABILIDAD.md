# FASE 3 — RENDIMIENTO Y ESCALABILIDAD

Fecha: 13/12/2026. Distingue **mediciones reales** (PC de Lucas, por la cola) de **mediciones en la nube** (Chrome headless sin GPU) y de **estimaciones**.

## 1. Exportación completa en la PC (medido)
- **Pistas:** proyectos sintéticos `perf3_Nkm` en Tierra del Fuego: eje con curvas suaves, vegetación activada, densidad 1,8. Para 0,53 km se usó `superficies_barro23`.
- **Código:** misión hasta E6 (commit «Mision E6» en la PC).
- **Tiempo de exportación:** desde que arranca `chrome_export` hasta que el ZIP queda escrito (generación, texturas, KN5 y ZIP).

| Tramo | Exportación | ZIP | KN5 principal | Mallas | Materiales | Texturas (en uso) | FPS en AC durante la captura (mediana / p10) |
|---|---|---|---|---|---|---|---|
| 0,53 km (`superficies_barro23`, test374) | 13,4 min | ~320 MB* | ~236 MB | 623 | 60 | 91 (71) | no medido |
| 1 km (`fase3b`) | 22,8 min | 306 MB | 222 MB | 625 | 72 | 100 (64) | 316 / 196 |
| 3 km (`fase3c`) | 60,4 min | 655 MB | 475 MB | 1 459 | 158 | 210 (125) | 310 / 173 |
| 5 km (`fase3d`) | 93,6 min | 1 004 MB | 732 MB | 2 405 | 244 | 320 (189) | 292 / 164 |
| 8 km | no medido (ver §4) | | | | | | |

\* El ZIP de 0,53 km es de test371/372, que fallaron por disco; la misma pista exportada en la nube pesó 171 MB (auditor, `/tmp/aud3`), así que el tamaño depende de la versión del código y de los recursos.

**Notas sobre los FPS:**
- Se midieron con `_tmp_e2e\fps_muestra.py` (`acpmf_graphics.packetId`) durante la captura automática, con las cámaras fijas de `vistas_huellon`.
- En las pistas sintéticas esas cámaras miran en buena parte al pasto, así que **no son FPS manejando**.
- Las ventanas en 0 son la carga de AC y no cuentan como frames.
- Con esas reservas: mediana 316 → 310 → 292 y p10 196 → 173 → 164 de 1 a 3 a 5 km (−8 % y −16 %).

**Escala (hecho, de la tabla):**
- El tiempo de exportación crece casi lineal: ~19 min/km a partir de 1 km (22,8 → 60,4 → 93,6 min).
- El ZIP crece ~175 MB/km y el KN5 ~125 MB/km (1 → 5 km: 306 → 1 004 MB y 222 → 732 MB).
- **Estimación:** 10 km tardaría ~3,3 h y pesaría ~2 GB de ZIP. Eso explica, al menos en parte, por qué la exportación de 20 km nunca terminó (REN-05). No se subió `MAX_KM`.

## 2. Visor 3D (medido en la nube, SwiftShader)
Ver `MEDICIONES_VISOR_REN.md`:
- Texturas referenciadas a 2 km: 2 589 → 152 MB después de REN-01.
- A 5 km: 225 MB.
- Heap de JS a 5 km: 2,5 GB.
- 10 km no se puede medir en la nube (sin memoria). Falta la prueba en la PC con el `index.html` local (V-05).

## 3. Cuellos de botella (hipótesis con evidencia parcial)
- **Exportación (~20 min/km):** es lo más lento. El log de `chrome_export` no separa etapas, así que no se puede saber qué parte domina; a partir de los tamaños, lo más probable es la codificación DDS y el ZIP. Hace falta instrumentar por etapa (`tools/ui_perf/perfilar_etapas.js` existe pero no se corrió en la PC).
- **Texturas 512×8192:** 18–22 por exportación, ~56 MB de VRAM por km (estimado por el agente de consola). No bloquean.
- **Mallas:** ~600 objetos por km. KN5 no admite instancing, por eso se fusionan; LOD en el KN5 queda pendiente (AC-09).

## 4. No medido y por qué
- **8 km:** a ~20 min/km serían ~2,7 h. El runner de la cola corta a las 3 h y el riesgo de quedarse sin disco o tiempo es alto. Se puede hacer con el límite del runner más alto, o partido.
- **RAM de la PC y VRAM en AC:** no hay herramienta de muestreo en la cola, solo FPS.
- **Carga del visor en la PC:** pendiente (V-05).

## 5. Recomendaciones
1. Instrumentar `chrome_export` por etapa antes de optimizar.
2. Medir la VRAM en AC con 3 y 5 km.
3. Probar el visor con 10 km en la PC.
4. No subir `MAX_KM` hasta que una exportación de 10 km termine en menos de 2 h.

## 6. Generar 5 km sin congelar la pestaña (REN-05, 14/12/2026)

**Reporte de Lucas** (web publicada `2026.12.14+13b7bf7`, Chrome en Windows con GPU): «al intentar hacer una pista de más de 5 km se queda freezado»; antes había visto «Out of Memory» en la pestaña.

### Método
- Nube, Chrome headless con SwiftShader (**sin GPU**: lienzos y WebGL viven en el proceso de la página), un solo Chrome por vez, máquina de 8 GB. Scripts fuera del repo (`/tmp/wtf_m`): `gen.py` (sirve `index.html` + `assets_ui`, `loadProject`, `generate()` y, opcional, `runExportZip` con escritura a disco simulada), `prof.py` (perfil de CPU de `generate()`).
- **Hilo principal:** un latido cada 50 ms dentro de la página (hueco más largo sin correr = tiempo congelado) y `PerformanceObserver('longtask')`. **Etapas:** hora de cada línea del log. **Memoria:** JS heap (`performance.memory`, pico del latido y después de un GC forzado) y RSS de los procesos `renderer` (`ps`, cada 0,5 s).
- **Pistas:** `perf3_1km` (1,05 km) y `perf3_5km` (4,93 km), las mismas de §1 (Tierra del Fuego, vegetación 1,8, RBR), y `ux01` (Río Grande, 0,47 km). Antes = `6c3d9b1`; después = esta tarea.
- **Mismo KN5:** la generación cambia entre cargas de página con la red en vivo, así que el A/B del SHA-256 se hizo con la red **grabada** (HAR de Playwright; las texturas del preset de GitHub, que el HAR no guarda, servidas desde una copia local): misma entrada para antes y después.

### Diagnóstico: congelado, no falta de memoria
A 5 km la generación **terminaba** (432 s) pero el hilo quedaba bloqueado:

| Etapa (5 km, antes) | Bloqueo |
|---|---|
| `Core.buildRoute` + pintar las 100 bandas de costados (`paintSideBands`), seguidos | **42–46 s** sin soltar el hilo (Chrome muestra «La página no responde») |
| Textura continua del camino: 62 tramos de 80 m | **62 tareas de ~5 s** (5 min con la pestaña casi muerta) |
| Terreno, horizonte, vegetación, vista previa | ≤ 4 s cada una (ya cedían) |

No hay algoritmos O(n²): `buildRoute` crece lineal (3,1 s a 1 km; perfil: `bandClass` y `reliefAt` por celda), las bandas ~0,15 s cada una y los tramos de textura ~5 s cada uno (~200 000 píxeles con máscara de huellas). El 10 % del tiempo de CPU de generar era armar una clave de texto por píxel en `RGMASK.norm`.

La memoria de JS **no** llega al tope al generar 5 km (pico 2,5–2,7 GB contra 4,3 GB de tope); lo que se queda sin memoria es la **exportación** de 5 km en esta máquina (ver abajo).

### Cambios (mismo resultado)
1. `Core.buildRouteG` / `Core.buildRouteAsync` (`src/core.js`): la misma cuenta de `buildRoute`, cortada en pasos (eje, tramos, secciones cada 64 estaciones, relieve, franjas, cordón, huellas, cierre). `generate` usa la versión asincrónica, que suelta el hilo cada ~40 ms; `buildRoute` sigue sincrónica para el editor y los tests.
2. `paintSideBandsG` / `paintSideBandsAsync` (`src/app.js`): las bandas de costados ceden cada 64 filas; las medias de las fotos (`sbMeans`, ~1,5 s la primera vez) van en una tarea aparte.
3. Textura continua del camino (`buildRoadStrips`): `paintG` cede cada 32 filas y la barra de estado muestra «Textura del camino: tramo k de n».
4. `RGMASK.norm`: lista corta comparada campo a campo delante del Map (sin armar texto por píxel).
5. **Memoria** (`EXPORTKIT.memoriaGenerar`, `memGenCheck`): antes de generar, si el pico estimado de generar + exportar pasa el 80 % del tope de la pestaña (`performance.memory.jsHeapSizeLimit`, solo Chrome) se avisa en el log con los km que entran; entre etapas, si lo usado pasa el 92 % se corta con un mensaje claro («se cortó la generación para que no se cuelgue… dividilo en dos») en vez de terminar en «Sin memoria». Estimación: 1 500 MB + 300 MB/km (con tope de 4,3 GB avisa desde ~5,9 km; no baja nada).
6. Vista previa: `uv2` (oclusión) usa el mismo arreglo que `uv` en vez de una copia.

**No se bajó calidad ni resolución** (el perfil liviano sigue arrancando con más de 10 km, REN-06).

### Antes / después (red en vivo)
| | 1 km antes | 1 km después | 5 km antes | 5 km después |
|---|---|---|---|---|
| Generar | 131 s | 122 s | 432 s | 391 s |
| Tarea más larga del hilo | **11,6 s** | **3,7 s** | **41,7 s** | **3,7 s** |
| Hueco más largo del latido | 11,7 s | 3,8 s | 46,3 s | 3,9 s |
| Tareas de más de 1 s | 25 | 10 | 78 | 18 |
| JS heap, pico al generar | 975 MB | 889 MB | 2 708 MB | 2 466 MB |
| RSS del renderer, pico al generar | 2 581 MB | 2 516 MB | 4 770 MB | 4 185 MB |
| Después de generar (GC forzado): heap / RSS | — | 296 / 1 898 MB | — | 1 245 / 3 351 MB |
| Exportar (escritura a disco simulada): pico heap / RSS | — | 1 821 / 3 244 MB | — | **no entra** en la máquina de 8 GB |

- Lo que queda de más de 1 s son la vegetación (~3,7 s), la vista previa final y el horizonte (1–2 s cada una): no escalan con el largo.
- **Mismo KN5** (red grabada, `index.html` antes y después, exportación completa): `ux01` `879ed37a…ee326a` (144 020 684 B) en las dos; `perf3_1km` `d69d4c1e…894464` (214 597 041 B) en las dos. Con la red grabada el hilo también dejó de trabarse: tarea más larga 11,3 → 4,1 s (`ux01`) y 16,1 → 3,8 s (1 km). Además, en Node, `buildRoute` de `6c3d9b1` = `buildRoute` nuevo = `buildRouteAsync` en los 17 escenarios sintéticos, con y sin franjas físicas (firma de mallas y arreglos del resultado).

### Exportar 5 km en la nube: sin memoria (de la máquina, no de la pestaña)
Con la generación de 5 km terminada (heap 1,25 GB, RSS 3,35 GB tras GC), la exportación llevó el renderer a **4,96 GB de RSS** y el sistema (8 GB, cgroup) lo mató. Sin GPU, los lienzos (455 lienzos, 114 Mpx ≈ 450 MB), las mallas de la vista previa y sus copias «de GPU» (SwiftShader) están todos en ese proceso; con GPU real gran parte va al proceso de la GPU. En la PC de Lucas la exportación de 5 km **terminó** (§1, `fase3d`, 93,6 min). **Estimación** para la pestaña (no medida a 5 km): heap ≈ 1,25 GB + lo que suma exportar (1,5 GB a 1 km) ≈ 2,8–3,3 GB contra 4,3 GB de tope.

### Qué ocupa la memoria después de generar 5 km (medido)
- **Geometría en arreglos de JS: ~90 % del heap.** 6,5 M vértices (`v` y `uv` como arreglos de 3 y 2 números), 6,5 M caras, 3,0 M normales. **Matas 3D (`TREES_tufts`): 44 % de los vértices** (una sola malla de 2,9 M vértices con normales) y **piedras (`STONES`): 32 %**; la calzada y los costados juntos, menos del 15 %. A 1 km las proporciones son las mismas (43 % y 32 %).
- No hay geometría duplicada retenida: la suma de las mallas de `S.result` explica el heap medido.
- Pasar las mallas a arreglos tipados bajaría el heap a menos de la mitad, pero hoy ~170 lugares del código leen `m.v[i][k]` (exportación KN5/OBJ, vista previa, editor, chequeos, biblioteca): **no es un cambio localizado**. Lo más rentable sería empezar por las matas y las piedras, con un lector común para los consumidores.

### Pendiente
- ~~El editor 3D sigue llamando a `Core.buildRoute` sincrónica al rehacer el tramo entero (a 5 km, ~10 s sin soltar el hilo).~~ Hecho en §7.
- Medir en la PC de Lucas (con GPU) el pico de la pestaña al generar y exportar 5–6 km.

## 7. Editor 3D sin trabarse con pistas largas (15/12/2026)

**Problema:** cada edición que rehacía el camino corría entera sin soltar el hilo. Medido (abajo): a 5 km, cambiar el ancho de un tramo = **una sola tarea de 46,8 s**. El perfil de CPU (1 km, CDP) mostró que `Core.buildRoute` era la parte chica (2,8 s de 28 s): el grueso era **pintar las tiras de textura del camino** dos veces, al rehacer (`buildRoadStrips` en modo reuso, 10,4 s) y al soltar (`repaintStrips`, 10,5 s), ~5 s por tramo de 80 m.

**Cambios (`src/editor3d.js`, `src/core.js`, `src/app.js`), mismo resultado:**
1. `liveRoute` arma el camino con `Core.buildRouteAsync` (cede cada ~40 ms y avisa la etapa en la vista 3D: «Rehaciendo el camino… (tramos)»). El perfil (`profileOnly`, que usa el camino rápido al editar alturas) también cede: `buildRouteG` tiene pausas `'perfil'` entre pasos (la cuenta no cambia; 205 ms a 5 km).
2. **Sin estados mezclados:** la cuenta corre sobre una copia de `S.edits` (se cambia por la copia solo dentro de cada paso sincrónico: parámetro `paso` de `buildRouteAsync`). Al terminar, si llegó otro pedido o las ediciones ya no son las de la copia, el resultado se descarta y se arma con lo último (**la última gana**); si el resultado se reemplazó (regenerar), no se aplica nada. Aplicar (mover vértices, cambiar mallas) sigue siendo sincrónico.
3. **Una sola cola** (`ED.rb.run`): rehacer → ajustar al soltar (`liveCommitNow`, sincrónico como antes) → pintar. `liveCommit` espera al camino rehecho y corre una vez aunque lo pidan varios; sin nada en curso corre en el momento, como antes.
4. **Pintura cediendo:** al rehacer, las tiras que quedan más anchas ya no se pintan ahí (`buildRoadStrips(…, { diferir })`: se anotan y el lienzo conserva su imagen); el ajuste las pinta junto con el tramo editado, con `paintG` (la misma pintura de `paint`) cediendo, y las bandas de los costados con `paintSideBandsAsync`. Si llega otra edición mientras se pinta, se corta y lo que faltaba queda en `L.stripRange` / `L.sbPend` para el ajuste siguiente. Mientras se arrastra el ancho, la tira ensanchada muestra la imagen anterior estirada hasta soltar.

**Método:** igual que §6 (nube, Chrome headless SwiftShader, un Chrome por vez). Script fuera del repo (`/tmp/g_m/ameas.py` + `acciones.js`): generar, abrir la vista 3D y correr en la página, en orden, las acciones del editor: *lomada* (agregar una lomada a mitad del tramo: camino rápido), *arrastre* (8 cambios de altura seguidos con `edSchedule`, uno por cuadro, y soltar), *ancho* (ensanchar 120 m: camino lento), *dos anchos* (dos cambios de ancho con 200 ms entre medio: el segundo llega mientras se rehace el primero). Tarea más larga = `PerformanceObserver('longtask')`; hueco = latido cada 50 ms. Antes = `285dfa1`.

| Acción | 1 km antes | 1 km después | 5 km antes | 5 km después |
|---|---|---|---|---|
| `buildRoute` entero / perfil (sincrónico, de referencia) | 2,8 s / 67 ms | igual | 16,6 s / 213 ms | igual |
| Lomada: tarea más larga (total) | 0,78 s (0,78 s) | 0,56 s (2,0 s) | 1,06 s (1,06 s) | 0,93 s (2,9 s) |
| Arrastre: tarea más larga (total) | 0,68 s (8,7 s) | 0,70 s (10,4 s) | 1,13 s (15,2 s) | 0,84 s (5,0 s) |
| Ancho: tarea más larga (total) | **25,4 s** (25,4 s) | **0,63 s** (16,9 s) | **46,8 s** (46,8 s) | **1,95 s** (31,1 s) |
| Dos anchos: tarea más larga (total) | 26,0 s (52,2 s) | 0,65 s (20,1 s) | (la pestaña se quedó sin memoria) | 2,6 s (49,0 s) |

- A 5 km la pestaña sin GPU está al límite de memoria de la máquina de 8 GB (RSS ~5,3 GB): «dos anchos» antes y la comparación final después hicieron caer la pestaña, por memoria (no por el cambio: la misma corrida antes cayó un paso antes).
- Lo que queda de 1–2,6 s a 5 km es la parte sincrónica de aplicar y ajustar (subir las mallas nuevas a la vista, terreno de la zona, análisis de agarre y notas): no se tocó.
- **Mismo resultado** (1 km, red grabada, la misma secuencia antes y después, comparando en la página):
  - después de *lomada* + *ancho* (cada acción termina antes de la siguiente, igual en las dos versiones): las **273 mallas** (vértices al milímetro y caras, malla por malla) y los **72 lienzos** del camino y los costados (`rs_*`, `mk_rs_*`, `sb_*`, `mk_sb_*`, SHA-256 de los píxeles) son idénticos; alturas, peralte, ancho, eje y superficies = `Core.buildRoute` sincrónica con las ediciones finales.
  - después de seguir con *arrastre* + *dos anchos*: lienzos y 271 mallas idénticos; 2 mallas de charcos (`WATER`) difieren al milímetro e iguales redondeando a 10 cm. No es un error nuevo: lo que está apoyado en el suelo sube o baja sumando la diferencia de cada ajuste, así que depende de cuántos pasos intermedios se aplicaron. Antes ya dependía de cuántos cuadros duraba el arrastre; ahora, además, una edición que llega mientras se rehace reemplaza a la anterior (en *dos anchos* hubo 1 ajuste en vez de 2).
- Tests: `tests/editor_ruta_async.test.js` corre el código real de `editor3d.js` con el núcleo real: cediendo en cada paso da el mismo camino que de una sola vez (camino rápido, lento y los dos); dos ediciones seguidas mientras se rehace → se aplica una sola vez y el camino es el de la última, `S.edits` sigue siendo la lista del usuario; regenerar en medio no recibe nada encima; `liveCommit` espera y corre una vez; un error regenera todo; la pintura va en la cola, cede, y una edición en medio la corta dejando anotado lo que falta.

## 8. KN5 de tramos largos: nodos repetidos y mallas extendidas (14/12/2026)
Preflight en la PC (`tools/kn5_preflight.py`) de `perf3_5km` y `perf3_8km`: «nodo duplicado» (5 km: `38LOOSE ×2`; 8 km: `10015GRAVEL`, `10023LOOSE`, `10027LOOSE`, `10029LOOSE`… ×2), «mallas visibles muy extendidas» (`OBJECTS_ramas`, `OBJECTS_pozos`, `OBJECTS_monticulos`, `ROCKS_side`; r ≈ 1,8 km a 5 km y ≈ 3,3 km a 8 km) y 205 / 435 mallas con < 20 triángulos.

### Nodos repetidos: de dónde salen
Las mallas físicas se llaman `<número><CLAVE>` (AC toma la superficie buscando la CLAVE de `surfaces.ini` dentro del nombre; el número solo las distingue). Cada fuente numera por su cuenta:
- **core.js, accesos**: la malla es `LOOSE` pero toma el número del contador de `GRAVEL` (`{ next: () => cnt('GRAVEL') }` con base `'LOOSE'`). Cuando el contador de GRAVEL y el de LOOSE del camino pasan por el mismo número, el nombre se repite. Reproducido en Node con `Core.buildRoute`: 5 km → `20LOOSE ×2`, 8 km → `33LOOSE ×2` (con otro trazado; en la PC fue `38LOOSE`).
- **app.js, rangos que se pisan**: franjas de la textura pintada del camino `9600 + nn` (nn crece con cada malla × franja y en tramos largos pasa 400 → `100xx`), `chunkMesh`/`splitMesh` `10000 + SPLIT_N`, huella de la estancia `7000 + edificios + índice del punto del camino` y `sideToTerrain` `8000 + k`. Explica `10015GRAVEL` y `100xxLOOSE` (no reproducido en Node: el paso de franjas necesita el navegador).

**Riesgo en AC:** el nombre repetido siempre trae la misma CLAVE, así que las dos mallas reciben la misma superficie: la física no cambia. El problema es que el nodo es ambiguo: todo lo que busca un nodo por nombre (CSP `ext_config` con `MESHES = …`, ksEditor, la auditoría) agarra una sola de las dos y la otra queda sin la regla.

**Arreglo** (`kn5NodeNames`, lo que `buildKN5` escribe como nombre de nodo): la 2ª, 3ª… aparición de un nombre físico recibe otro número libre desde **90001** con la **misma clave** (`20LOOSE` → `90001LOOSE`): sigue siendo `<número><CLAVE>` para `surfaces.ini`. No se tocaron los contadores de origen porque cambiarían los nombres también en pistas sin colisión. Sin repetidos ningún nombre cambia: en Node, tramo de 0,47 km y de 5 km sin accesos, nombres y geometría del código de `285dfa1` = código nuevo (189 y 1880 nodos).

### Mallas visuales extendidas: partidas en nodos de 400 m
Son una sola malla visual para todo el tramo: AC descarta por la esfera del nodo y una esfera de km toca siempre la cámara. `partVisMesh` (en `buildKN5`, entre `chunkMesh` y `splitMesh`) reparte cada objeto entero (componente conexa) en la celda de 400 m de su primer vértice (la misma grilla de `chunkMesh`, alineada en 0, con celdas de 4 × 100 m). Mismos vértices, triángulos, UV, material y normales en total (las normales se calculan por objeto y ninguno se corta). La 1ª pieza conserva el nombre; las demás, `<nombre>_T1`, `_T2`…
- **Umbral: radio > 600 m** (`VIS_PART_R`), medido igual que el radio que escribe el KN5. Por debajo la malla no se toca: las pistas cortas (`ux01`, 0,47 km) quedan con el mismo KN5.
- **Física:** solo se parten mallas sin número adelante (AC no les da colisión), nunca `far_*` (horizonte, se ve siempre) ni `AC_*`, ni las que tienen vértices sueltos. `OBJECTS_ramas`, `OBJECTS_pozos`, `OBJECTS_monticulos` y `ROCKS_side` son visuales (nombre sin número; las piedras con choque son `nWALL` y no se tocan): **no hay riesgo físico**.
- Prueba sintética (Node): malla de objetos a lo largo de 5 km, r = 2508 m → 14 nodos de r ≤ 210 m, con los mismos triángulos (posición + UV) y las mismas normales por vértice.
- Costo: `TREES_tufts` (2,9 M vértices a 5 km) también pasa el umbral; se reparte por celda antes de `splitMesh`, con una copia de los arreglos de referencias durante la exportación.
- **No medido en AC:** falta exportar 5/8 km en la PC y volver a pasar el preflight (debería desaparecer el aviso y subir la cantidad de nodos en ~10–20 por malla partida).

### Mallas chicas (< 20 triángulos): no se unieron
En Node (5 km), 106 de 1880 mallas tienen < 20 triángulos y casi todas son **físicas** (`nGRAVEL`, `nSTONY`, `nLOOSE`, `nBANQ`, `nGRASS`…): son los bordes de las celdas de 100 m de `chunkMesh`, que existen para que AC no deje pasar el auto a través de mallas físicas largas. Unirlas entre celdas deshace ese corte y cambia la estructura de colisión; las visuales chicas (`SIDEVIS_*`) son pocas. No es un cambio simple sin riesgo de física: queda pendiente con un KN5 real de 8 km para ver qué familias son las 435.

## 9. Memoria de generar: «Plantando vegetación» y geometría (REN-07, 15/12/2026)

**Reporte (PC de Lucas, Chrome headless, tope 4 396 MB, `perf3_5km`):** con `8498d01` generar + exportar terminó en 17,1 min; con `70f51fc` los latidos dieron 1,4–1,9 GB en la textura del camino, 2,3–2,4 GB al pintar el terreno, 3,73 GB en «Plantando vegetación…» y después «la página no responde» más de 40 min.

### ¿Qué subió entre `8498d01` y `70f51fc`? (medido en la nube)
- Entre esos commits **generar no cambió**: lo único que corre al generar es `buildRouteG` con más `yield` (misma cuenta) y `buildRoadStrips` con `opt.diferir` (solo el editor). `seamN`, `partVisMesh`, nombres de nodo y la copia de `DETAIL.terrain()` son de la exportación. `chrome_export` ya hacía `Runtime.enable` antes.
- `perf3_2km` (primeros 2,25 km de `perf3_5km`, red grabada `h5km.har`, `gen.py` con heap por línea del log): pico de JS heap **1 241 MB (`8498d01`) vs 1 359 MB (`dbcfc33`)**; por etapa unas veces más arriba uno y otras el otro (textura del camino 949/979, pintar terreno 701/698, vegetación 1 110/1 101 MB): es ruido del momento del GC, no una copia nueva. **No se reprodujo una regresión de código.**
- Lo que sí explica un pico grande en «Plantando vegetación» es el **bosque**: `Core.buildTrees` en un bosque sintético de 600 × 400 m (Node, 13 300 árboles, 5,45 M vértices) retenía **1 350 MB**; el tope de árboles 3D (1 800 completos + 9 000 simples) acota ese costo sin importar el largo. En la nube el tramo de `perf3_5km` sale estepa (377 árboles a 5 km); si en la PC el mapa/satélite marca bosque, «Plantando vegetación» suma del orden de 1 GB sobre los ~2,4 GB previos: coincide con los 3,73 GB. **No verificado en la PC** (falta el log de esa corrida).

### Cambios (mismos valores, mismo KN5)
1. **Matas 3D** (`TREES_tufts`, ~45 % de los vértices): una normal `[0,0,1]` y 16 juegos de UV compartidos en vez de un arreglo por vértice.
2. **Árboles** (`buildTrees`): la cara de atrás de racimos y láminas usa las mismas normales que la de adelante; UV por casillero del atlas; `leanTree` (viento) conserva el vértice compartido adelante/atrás. Bosque sintético: **1 350 → 892 MB** (−34 %), firma de mallas igual a `dbcfc33` con y sin inclinación.
3. `pruneStones`: renumera las caras de las piedras en el lugar (antes copiaba ~1 M de caras a 2 km).
4. **Control de memoria dentro de las etapas largas** (`memGenPaso`, solo mientras corre `rebuild`): camino, costados, textura del camino, terreno, pintar terreno, matas, vegetación, foto satelital y vista previa miran el uso cada vez que ceden el hilo. Corta con el mensaje de `memoriaGenerar` + la etapa si sigue arriba del 92 % ~1,5 s o pasa el 97 % (`EXPORTKIT.vigiaMemoria`; una pasada sola arriba puede ser basura que el próximo GC libera). El error va marcado (`memCorte`) y los `try/catch` de etapas opcionales (horizonte, objetos, texturas, satélite) lo dejan pasar.
5. Editor 3D (arreglo aparte): al subir/bajar objetos con el terreno, un vértice compartido se mueve **una vez** (los racimos sin inclinación ya compartían posición y subían el doble).

No se bajó calidad: mismas matas, árboles, piedras y texturas.

### Antes / después (nube, Chrome headless SwiftShader, red grabada)
| | `dbcfc33` | REN-07 |
|---|---|---|
| `perf3_2km`, vivo (GC forzado cada 1 s) después de matas y piedras | 721 MB | 635 MB |
| `perf3_2km`, vivo en «Plantando vegetación» / vista previa | 725 / 1 058 MB | 644 / 880 MB |
| `perf3_2km`, vivo al terminar («Listo») | 947 MB | 841 MB |
| `ux01` (0,47 km), pico heap al generar / generar + exportar | 604 / 1 114 MB | 479 / 1 035 MB |
| `perf3_1km`, pico heap al generar / generar + exportar | 1 115 / 1 782 MB | 905 / 1 691 MB |
| `perf3_1km`, pico RSS renderer generar + exportar | 3 235 MB | 2 978 MB |
| `perf3_5km` (4,93 km), heap en «Plantando vegetación» / al terminar / pico al generar (sin GC forzado) | 1 953 / 2 178 / 2 259 MB | 1 749 / 1 861 / 2 078 MB |
| Bosque sintético (Node, `buildTrees`) | 1 350 MB | 892 MB |

**Mismo KN5** (exportación completa, escritura a disco simulada): `ux01` `879ed37a…ee326a` (144 020 684 B) y `perf3_1km` `d69d4c1e…894464` (214 597 041 B) iguales a `dbcfc33`, y con REN-07 dos exportaciones seguidas en la misma página dan el mismo SHA-256.

### Extrapolación a 5 y 8 km (estimación lineal, no medida en la PC)
Base de la página cargada ~125 MB. Vivo de pico al generar: `dbcfc33` ≈ 415 MB/km, REN-07 ≈ 335 MB/km; sin GC forzado el pico de «usado» es ~1,3 × lo vivo.
- **5 km:** vivo ~1,8 GB (antes ~2,2); usado ~2,3 GB (medido en la nube: 2 078 MB) → holgado contra 4,4 GB.
- **8 km:** vivo ~2,8 GB (antes ~3,4); usado ~3,6 GB (82 % del tope): entra debajo del corte del 92 %, justo. Con bosque, hasta ~0,5 GB más (antes ~0,85).
- Si igual se acerca al tope, ahora se corta **dentro** de la etapa con mensaje («…se cortó la generación… (etapa: vegetación)») en vez de quedar colgada.

### Pendiente
- Lo que queda es geometría en arreglos de JS (`v`, `uv`, `f` de a un arreglo por vértice/cara: ~48/40/36 B en Chrome): matas y piedras en arreglos tipados bajaría otro ~15 %, pero hay ~170 lugares que leen `m.v[i][k]` (no es localizado).
- Medir en la PC: latidos de `perf3_5km` y `perf3_8km` con este código y la línea «Bosque según satélite» de esa corrida.

## 10. Memoria de EXPORTAR (FASE3-10, 15/12/2026)
Evidencia en la PC (Chrome headless real, tope `jsHeapSizeLimit` 4 396 MB, código `831ff57`): 5 km OK (17 min); 8 km exportó en 25,9 min con el heap en 4,3–4,6 GB durante la exportación (justo); 20 km (perfil liviano) terminó de generar con ~4,8 GB en la vegetación y en la **exportación** el heap subió a 5,3 GB y la pestaña quedó congelada (GC al límite).

### Qué mide «heap»
`performance.memory.usedJSHeapSize` **incluye los ArrayBuffer** (medido en Chrome: un `Uint8Array` de 300 MB sube lo usado 300 MB). Por eso la PC vio 5,3 GB con un tope de 4,4 GB: el tope es del montículo de V8 (arreglos y objetos de JS); lo que congela es ese montículo lleno. Los arreglos tipados (texturas, Blobs leídos, la vista 3D de Three.js) suman a lo «usado» pero no al tope. El control de memoria compara lo usado contra el tope: es conservador.

### Qué sube durante la exportación (`perf3_2km`, 2,79 M vértices, 456 mallas; nube, GC forzado en cada marca y cada ~1,5 s en los puntos donde cede el hilo)
| Etapa (vivo, MB) | `831ff57` | FASE3-10 |
|---|---|---|
| Al empezar (lo generado) | 787 | 787 |
| Paquete RBR: OBJ / texturas `rs_` (pico) | 964 / 1 095 | 964 / 1 095 |
| KN5: partir piezas + normales de unión (pico) | 1 062 | 993 |
| KN5: texturas DDS (marca) | 910 | 849 |
| KN5: nodos (marca) | 1 008 | 897 |
| Checkpoint (SHA-256 por trozos de 8 MB) | 1 133 | 1 137 |
| Pico sin GC forzado (`ux01` / `perf3_1km` / `perf3_2km`) | 895 / 1 494 / 2 470 | 1 058 / 1 520 / 1 477 (con GC c/1 s: 1 209 → 1 192) |

Retenedores del KN5 en `831ff57`: (a) la cadena `chunkMesh → partVisMesh → splitMesh` armaba las copias de TODAS las piezas (caras nuevas `[a,b,c]` y arreglos de referencias) y quedaban vivas durante texturas y nodos; (b) las normales de unión: un `Map` con clave de texto y un arreglo por posición + un arreglo `[x,y,z]` por vértice de suelo (`seamN`), todo vivo hasta el final. El paquete RBR (`rbrBakeChan`, DDS) y el checkpoint suben sobre todo ArrayBuffer (no el tope de V8) y son transitorios. La vista previa (BufferGeometry, Float32Array) también es ArrayBuffer: no se libera al exportar (la vista 3D tiene que seguir andando).

### Cambios
1. **Control de memoria en la exportación** (`MEMEXP`, `memExpPaso`/`memExpRazon`): mismo criterio que generar (`vigiaMemoria`: 92 % sostenido 1,5 s o 97 % enseguida), en KN5 (piezas, uniones, texturas extra/normales/materiales, mallas), paquete RBR (cada parte del OBJ, cada textura), cada entrada del ZIP y dentro del escritor (`ZipStreamWriter.defaultAbortCheck`). Corta con «…se cortó la exportación para que no se cuelgue… (etapa: KN5: mallas)»; si el KN5 ya estaba armado queda el checkpoint para reanudar el ZIP. **Antes de exportar** `EXPORTKIT.memoriaExportar` estima el pico = usado + 150 MB + 160 MB/km (lo que subió lo vivo en `perf3_2km`, extrapolado: estimación) y avisa en el log si pasa el 92 % del tope.
2. **KN5 sin todas las piezas a la vez**: `kn5Piezas` da las piezas de a una malla de origen (mismos números de `SPLIT_N`: un contador para `chunkMesh` y otro para `splitMesh` que arranca donde terminan los de `chunkMesh`, como en la cadena). Primera pasada: nombres, materiales, controles (SIDEVIS, finitos) y suma de normales de unión; segunda pasada (nodos): arma cada pieza, la escribe y la suelta. Las sumas van en `kn5SumaUniones` (tabla con direccionamiento abierto en arreglos tipados, 40 B por casilla, mismas claves `round(x·50)` y mismo orden de suma) y las normales de cada pieza en un `Float64Array` (`kn5NormalesUnion`/`kn5NormalesPlanas`): mismos valores bit a bit (test contra el código anterior).
3. **Perfil liviano escalonado (> 10 km solamente)**: matas de pasto 3D y piedras 3D (≈ 75 % de los vértices: 1,32 M + 0,79 M de 2,79 M a 2 km) al 40 % × 10/km: la cantidad total queda como la de 10 km (20 km → 20 %, 30 km → 13 %). Se avisa en el log al generar. Hasta 10 km no cambia nada.

**Mismo KN5** (exportación completa, escritura a disco simulada): `ux01` `879ed37a…ee326a` (144 020 684 B, dos exportaciones seguidas iguales), `perf3_1km` `d69d4c1e…894464` (214 597 041 B) y `perf3_2km` `8c7c1c4f…cbdaab` (360 377 852 B), iguales a `831ff57`. Verificado también con la compilación final (FASE3-10 completo): `ux01` ×2 y `perf3_1km` iguales; con `performance.memory` simulado al 98 % en el KN5 la exportación de `ux01` cortó con «…se cortó la exportación… (etapa: KN5: normales de uniones)» sin colgarse. Nota: una de tres corridas de `831ff57` con `ux01` dio otro SHA (`2591c101…`, también otro tamaño de ZIP): no determinismo previo de la generación con red grabada, no de este cambio.

### Estimación para 8 y 20 km (lineal desde 2 km; NO medida en la PC)
- Lo que agrega el KN5 a lo vivo bajó de ~135 a ~100 MB/km (y en el montículo de V8 más: las normales y sumas pasaron a arreglos tipados). Lo que más sube ahora es el paquete RBR y el checkpoint (~150 MB/km, mayormente ArrayBuffer transitorios).
- **8 km**: en la PC el pico fue 4,3–4,6 GB «usado»; con FASE3-10 se espera ~0,3 GB menos en el KN5 → ~4,0–4,3 GB (entra, con menos riesgo de GC al límite). Si igual se acerca, ahora corta con mensaje en vez de colgar.
- **20 km**: el perfil escalonado saca ~4,2 M de vértices de matas y piedras (de ~15 M a ~11 M; ~0,8 GB menos de geometría viva) y el KN5 ~0,7 GB menos de pico. Estimado: generar ~3,5–4,0 GB, exportar ~3,8–4,3 GB usado: justo bajo el tope; el aviso previo lo va a mostrar y, si no entra, corta con la etapa en vez de congelar. Hay que medirlo en la PC.

### Pendiente
- `performance.memory` sin `--enable-precise-memory-info` según la documentación de Chrome se redondea y se actualiza con poca frecuencia (no verificado acá): en un navegador normal el vigía (generar y exportar) puede reaccionar tarde. Medir en la PC con un Chrome común.
- Medir en la PC 8 y 20 km con este código (latidos por minuto, línea «Perfil liviano…» del log).
