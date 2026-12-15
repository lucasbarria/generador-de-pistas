# Optimización de la exportación — 14/12/2026

Objetivo: saber qué etapa domina la exportación (en la PC: 1 km 22,8 min / ZIP 306 MB; 3 km 60,4 min / 655 MB; 5 km 93,6 min / 1 004 MB, ver `FASE3_RENDIMIENTO_ESCALABILIDAD.md`) y acelerar solo lo que se puede demostrar que **no cambia el resultado**: el `.kn5` tiene que salir byte a byte igual.

## 1. Qué se hizo

| Cambio | Dónde | ¿Cambia el KN5? | ¿Cambia el ZIP? |
|---|---|---|---|
| **Tiempos por etapa** en el registro al terminar cada exportación (`EXPORT_PERF`, reloj `EXPORTKIT.createStageClock`) | `src/app.js`, `src/exportkit.js` | No (solo mide) | No |
| **Banda sb_ pintada una sola vez:** mientras el paquete RBR tiene pintada la banda de costado a resolución completa, se calculan también sus bytes del KN5 (`kn5MatTexData`, el mismo código que antes estaba en línea en `buildKN5`) y se guardan en un Blob (`SBKN5`) hasta que `buildKN5` los usa | `src/app.js` | No (medido: mismo SHA-256) | No |
| **Codificadores DXT1/DXT5 y mipmaps sin arreglos por píxel ni BigInt** (mismas cuentas, mismo orden de suma, mismos desempates). Las versiones anteriores quedan como `dxt1EncodeRef`/`dxt5EncodeRef` | `src/app.js` | No (medido y testeado) | No |
| **ZIP: el `.kn5` y los DDS del paquete RBR van con DEFLATE** (antes STORE). El `.kn5` grande (> 384 MB, `KN5_DEFLATE_MAX`) sigue en STORE por memoria | `src/app.js` | No: el `.kn5` extraído tiene el mismo SHA-256 y todos los CRC dan bien | Sí: más chico |

`EXPORT_PERF.original = true` (consola) vuelve a la ruta anterior (codificadores de referencia y banda pintada dos veces) para comparar.

## 2. Metodología

- **Dónde:** nube, Chrome headless (`/usr/bin/google-chrome`) con SwiftShader, **sin GPU**, una corrida por vez. `python3 build.py` en el worktree con los recursos de `assets_fuente` copiados de la copia de trabajo (están fuera de git).
- **Proyecto:** `/home/claude/e2e/ux01.pista.json` (Río Grande, 0,47 km, vegetación 1,8, `withRBR: true`, layouts ida/vuelta). Variante sin RBR: el mismo con `withRBR: false`.
- **Script (fuera del repo):** carga `index.html`, `loadProject`, `generate()` **una sola vez**, y después exporta en la **misma página** primero por la ruta original (`EXPORT_PERF.original = true`) y después por la optimizada. ZIP en memoria (sin File System Access).
  - La generación **no es igual entre cargas de página** (169 o 173 mallas según la corrida: depende de datos que se piden a la red y de la carga): por eso se compara siempre dentro de la misma página, con la misma generación.
- **Resultado comparado:** SHA-256 del `.kn5` (el del checkpoint y el extraído del ZIP), tamaño del ZIP, CRC32 de **cada** entrada del ZIP después de descomprimirla, y el desglose de `EXPORT_PERF`.
- **Compresión:** para cada entrada guardada con STORE se midió en el navegador el DEFLATE (`CompressionStream('deflate-raw')`): tamaño y tiempo.

## 3. Desglose medido (antes) — 0,47 km con paquete RBR

Exportación original: **549,5 s** (corrida 1) y **577,7 s** (corrida 2). Generación aparte: ~100 s.

| Etapa | Tiempo | % |
|---|---|---|
| Paquete RBR → **pintar las bandas sb_ a resolución completa** (`sbFullBegin`, 512 × 8192 px) | 250,8 s | 45,6 % |
| KN5 → texturas → **pintar las MISMAS bandas sb_ otra vez** | 247,2 s | 45,0 % |
| `canvasToDDS` (todas las llamadas) | 12,0 s | 2,2 % |
| `rgbaToDDS` (paquete RBR y calcos; incluye `bleedRGB` 6,6 s) | 12,2 s | 2,2 % |
| Modelo OBJ del paquete RBR (texto + deflate) | 6,7 s | 1,2 % |
| ZIP (crc + deflate + escritura de todas las entradas) | ~7 s | ~1,3 % |
| Mallas del KN5 (vértices, normales, caras) | 1,0 s | 0,2 % |
| sha256 + firma del checkpoint | 1,0 s | 0,2 % |
| Dedupe de texturas | 1,0 s | 0,2 % |

**Hallazgo principal:** el ~91 % del tiempo es pintar las bandas de costado (`paintSideBands` con `{ full: true }`), y se pintaba **dos veces** cada una. La hipótesis anterior (DDS y ZIP) era equivocada: la codificación DDS es ~4 % y el ZIP ~1 %.

## 4. Después

### Con paquete RBR (`ux01`)
| | Original | Optimizada | |
|---|---|---|---|
| Corrida 1 (ZIP con STORE) | 549,5 s | **287,4 s** | −47,7 % |
| Corrida 2 (ZIP con DEFLATE en las dos rutas) | 577,7 s | **293,9 s** | −49,1 % |
| SHA-256 del `.kn5` | `1ec09886…2c0cf` | `1ec09886…2c0cf` | **idéntico** (145 895 253 B) |
| ZIP | 196,7 MB (STORE) | **106,6 MB** (DEFLATE) | −45,8 % |
| CRC32 de las 113 entradas descomprimidas | — | 113/113 bien | `.kn5` extraído = mismo SHA-256 |

- Pintar bandas en el KN5: 247–263 s → **0 s** (51 llamadas, todas desde la caché). Lo nuevo en el paquete RBR: 2,6 s para los bytes KN5 de las 10 bandas.
- `canvasToDDS`: 12,0 → 8,3 s; `rgbaToDDS`: 12,2 → 8,9 s (el resto es `bleedRGB`, sin tocar). En Node, `rgbaToDDS` DXT5 1024² con mipmaps: ~270 → ~117 ms.
- DEFLATE: `.kn5` 145,9 → 69,8 MB en 5,9 s; DDS del RBR 33,9 → 20,0 MB (ratio 0,59) en 1,5 s; PNG 0,994 (siguen en STORE).
- Lo que queda: **pintar las bandas en el paquete RBR = 250 s de 294 s (85 %)**.

### Sin paquete RBR (`ux01` con `withRBR: false`; el valor por defecto de la interfaz)
| | Original | Optimizada |
|---|---|---|
| Exportación | 283,0 s | 281,6 s (−0,5 %, dentro del ruido) |
| Pintar bandas sb_ (una vez, en el KN5) | 254,4 s (89,9 %) | 259,4 s (92,1 %) |
| `canvasToDDS` | 11,3 s | 8,4 s |
| SHA-256 del `.kn5` | `1ec09886…2c0cf` | idéntico |
| ZIP (las dos con DEFLATE) | 74,1 MB | 74,1 MB; 48/48 CRC bien |

Sin RBR la banda ya se pintaba una sola vez: el tiempo casi no cambia (lo que se gana en DXT, ~3 s, se lo come el DEFLATE del `.kn5`, ~6 s). Lo que sí cambia es el ZIP: con el `.kn5` en STORE habría pesado ~150 MB (KN5 de 145,9 MB + ~4 MB), con DEFLATE 74,1 MB.

## 5. Equivalencia (tests)
`tests/export_perf.test.js` (ejecuta el código, no lee el fuente con regex):
1. `dxt1Encode`/`dxt5Encode` = `dxt1EncodeRef`/`dxt5EncodeRef` byte a byte: 8 tamaños (1×1, 3×5, 33×17… 128×32) × 5 tipos (ruido, textura con alfa, bloques planos `c0 == c1`, tablero, y un «alfabeto» {0, 85, 170, 255} que produce empates exactos de distancia) + alfa constante 0/17/255. Probado a mano que falla si se cambia un desempate (`<` por `<=` en el índice 3).
2. `canvasToDDS` (DXT1 y BGRA32, con y sin grado) y `rgbaToDDS` (DXT1/DXT5): ruta optimizada = ruta original (SHA-256).
3. La optimizada es más rápida que la original (DXT5 1024²).
4. Reloj por etapa: acumula, cuenta y ordena.
5. Chrome headless: `buildKN5` real con 3 lienzos (uno DXT1, dos BGRA32) y un calco con alfa (DXT5); cuenta que la ruta original pase por los codificadores de referencia y la optimizada no → **mismo SHA-256 del `.kn5` por la ruta original y la optimizada** (y la original es determinista). Se saltea si no hay Playwright/Chrome o si `index.html` no está compilado.

La caché de bandas (`SBKN5`) no tiene test en Node (necesita una generación real con bandas); la prueba es la comparación del `.kn5` entero de la sección 4.

## 6. Limitaciones
- **Headless sin GPU ≠ PC.** Pintar las bandas es JavaScript puro (CPU), así que la proporción debería parecerse; los tiempos absolutos no. La PC nunca tuvo desglose: el primer export allá va a dejar el suyo en el registro («Tiempos de exportación por etapa»).
- **El ahorro grande depende del paquete RBR.** Con `withRBR` apagado (por defecto en la interfaz) la banda ya se pintaba una sola vez. No sé si las mediciones de la PC (22,8 min/km) se hicieron con RBR: el tamaño del ZIP (306 MB con 222 MB de KN5) sugiere que sí, pero no está confirmado.
- **Memoria:** la caché guarda solo los bytes DXT1 de cada banda (≈2,8 MB por banda de 512 × 8192) en Blobs, entre el paquete RBR y el KN5; el KN5 los iba a tener igual. El `.kn5` con DEFLATE retiene la salida comprimida (~48 % del KN5) hasta escribirla: por eso arriba de 384 MB queda en STORE.
- **No se tocó** `paintSideBands` (lo que queda, 85 %): está compartido con la vista previa y fuera del alcance. Es la próxima etapa: ~25 s por banda = ~6 µs por píxel; candidatos sin cambiar el resultado: sacar los `.map` y arreglos por píxel de `sample()`, y repartir las bandas en Web Workers.
- No se bajó ninguna resolución, geometría, vegetación ni calidad. El dedupe y las texturas sin uso (4×4) siguen igual.
- Hallazgo lateral: si una textura **sin uso** es idéntica byte a byte a una usada y se escribe antes, el dedupe hace que la usada apunte a la sin uso, que sale como 4×4. Es por lectura de código, no lo reproduje ni verifiqué si pasa en `ux01`; arreglarlo cambiaría el KN5 en ese caso, así que queda anotado para otra tarea. → **corregido, ver §8.**

## 7. `paintSideBands` (bandas sb_ de los costados) — misma imagen byte a byte, 4,8–5,8× más rápida

Lo que quedaba (85 % de la exportación) era pintar las bandas. Se optimizó `paintSideBands` (la usan la vista previa, el editor, el paquete RBR y el KN5) sin cambiar ninguna fórmula ni el orden de las operaciones de punto flotante. La versión anterior queda entera como `paintSideBandsRef`; `EXPORT_PERF.original = true` la vuelve a usar.

**Perfil (antes), banda 512 × 8192 de `ux01`, `performance.now` por bloque:** color 21,5 s, máscara 1,05 s, `putImageData` + `roadSanitize` + máscara al lienzo 0,06 s. Contando llamadas: **~95 `hashU` (un `Math.sin` cada uno) por píxel** (400 M por banda), 5 `RGLIB.stoch` por píxel (21,7 M) y 0,7 `Core.clodN` por píxel. En la vista previa (128 × 1024) la máscara pesa más que el color (64 × 1024 × 3 muestras).

**Cambios (todos en `src/app.js`, dentro de `paintSideBands`):**
- Ruido `vn2` con memoria de la última celda por semilla (mismos `hashU`, misma fórmula); el ruido que depende solo de `d` (ancho del borde con la calzada, ruido 907), los umbrales del tipo de borde A–D y la cuneta a mano (`PISO_AT`) se calculan una vez por fila.
- `RGLIB.stoch` en línea con los `hashU` de cada celda (giro, espejo, desplazamientos) guardados por (celda, semilla) y salida en un `Float64Array` (sin arreglos por píxel); `((x % W) + W) % W` → `x % W` y suma de `W` si es negativo (x entero: mismo índice).
- Colores base de cada material (pasto × GK, mezcla del yuyo, banquina × 1,05, cuneta, pared y cordón × tono) precalculados con las mismas operaciones; `rgFranjaWeights` en línea sin arreglos; `Core.clodN` solo donde se usa (cordón/pared).
- La pasada de la máscara no calcula el color y la del color no arma la máscara (`col`/`msk` siguen en `Float32Array`: su redondeo es parte del resultado).
- Resultado: `hashU` por banda 400 M → 1,8 M. Ya no domina el ruido sino el muestreo de las fotos (~75 % de lo que queda).

**Medición (nube, Chrome headless SwiftShader, de a una corrida; la referencia y la nueva en la MISMA página y la misma generación):**

| Caso | Bandas | Vista previa (todas) | Resolución completa (todas) | `buildKN5` (pinta las bandas) | KN5 (bytes, SHA-256) |
|---|---|---|---|---|---|
| A: `ux01` 0,47 km, foto, ripio, seco | 10 | 16,2 → **1,7 s** | 202,5 → **35,9 s** (20,2 → 3,6 s/banda) | 232,7 → **54,2 s** | 140 133 078 B, `1daa03b0…3e960e0f98` **igual** |
| B: `ux01` + cunetas barro/piedras/pasto, camino barro/nieve/hielo, **lluvia**, modo `full`, tipos de borde A–D y cordón viejo/nuevo alternados | 10 | 10,4 → **1,3 s** | 140,9 → **24,2 s** | 146,7 → **30,5 s** | 158 633 500 B, `85a6f2a3…be28ecc1` **igual** |
| C: `ux01` acortado (0,30 km), invierno, **lluvia**, camino nieve/hielo, cunetas igual/tierra, foto, tipos A–D | 8 | 11,3 → **1,3 s** | 139,6 → **29,2 s** | 155,7 → **37,7 s** | 120 410 832 B, `417130f0…4c4fcca4` **igual** |

- **Equivalencia:** en los tres casos, SHA-256 del `ImageData` RGBA de **todas** las bandas (vista previa y resolución completa), de `mk_*.__raw` y del lienzo de la máscara: 0 diferencias de 56 bandas comparadas (28 a resolución completa + 28 de vista previa). KN5 entero con la ruta original (`EXPORT_PERF.original = true`) y la nueva: mismo SHA-256. En la exportación real con paquete RBR (sección 4, 294 s), la parte de las bandas pasaría de ~250 s a ~45 s (estimado con la proporción medida, no medido con un ZIP entero).
- **Test:** `tests/side_bands_perf.test.js` (Chrome headless; se saltea sin Playwright/Chrome o sin `index.html` compilado): tramo sintético de 100 m por lado, modos `photo` y `full`, con y sin cunetas a mano (barro, piedras, pasto, igual, tierra), tipos A–D y cordón viejo/nuevo → imagen y máscara de `paintSideBands` = `paintSideBandsRef` (SHA-256), y `EXPORT_PERF.original` pasa por la referencia. Probado a mano: un cambio de 0,1 % en el grano fino lo hace fallar. Un reordenamiento a nivel de último bit (p. ej. `/ 3` → `* (1/3)` en la máscara) no cambió ningún byte en ese caso; igual no se aplicó ninguno.
- **Límites:** headless sin GPU; en la PC los tiempos absolutos serán otros (el pintado es CPU, la proporción debería parecerse). No se tocaron `RGLIB.stoch` ni `vn2` globales (los usa la calzada), ni `Core.clodN` (`src/core.js`). Lo que queda para otra etapa: repartir las bandas en Web Workers.


## 8. Deduplicador: textura usada que quedaba alias de una sin uso (corregido)
- **Reproducido** ejecutando el código real (`texDedupe`/`texDedupeIn`/`texAlias`/`texOptApply` y el `texUsed` de `buildKN5`, extraídos del fuente) en `tests/texdedupe_sin_uso.test.js`.
- **Causa:** `TEXREFS` (ensayo en seco de `writeMats`) se calcula bien, pero el bucle de texturas aplica el dedupe ANTES que `texUsed`. Si una textura sin uso (≥ 4 KB) se escribe primero, queda como representante en `TEXDEDUP.seen` y después `texUsed` la reemplaza por un 4×4. La usada idéntica que viene después pasa a alias de ella (también 4×4), y `writeMats` escribe en el material el nombre de la sin uso: el material termina apuntando a un DDS 4×4 negro.
- **Arreglo mínimo:** `TEXDEDUP.used = TEXREFS` en `buildKN5`, y `texDedupeIn` no deduplica ni registra texturas fuera de ese conjunto (las deja a `texUsed`, que igual las vuelve 4×4). Si el ensayo en seco falla (`TEXREFS = null`) el dedupe se comporta como antes.
- **Casos probados:** dos idénticas igual tamaño (alias correcto), distinto tamaño con prefijo común (no alias), chica sin uso + grande usada, colisión FNV con contenido distinto (no alias), varias referencias a la misma y a sus duplicadas, sin referencias (`TEXREFS` null), orden invertido, `dedupe=false`. Antes del arreglo fallaban 2 (los que tienen una sin uso idéntica antes de una usada).
- **Equivalencia:** 3000 casos al azar comparando código viejo vs. nuevo con el mismo arnés: en los 2272 sin el defecto, todas las texturas escritas y las referencias de materiales son byte a byte iguales; los otros 728 tienen el defecto y se excluyeron de la comparación (ahí el cambio es el buscado). No se corrió `buildKN5` completo en Chrome; no se verificó si el caso ocurre en `ux01`. Solo cambia el registro `S.texOptLog` (una sin uso duplicada figura como «sin uso» en vez de «dedupe»).

## 9. Medición completa y dedupe en pistas reales
Exportación COMPLETA (ZIP en memoria con paquete RBR, como en §3–4) con el código de `1389a27` (paintSideBands de §7 + dedupe de §8). Nube, Chrome headless SwiftShader, una corrida por vez; `python3 build.py` con `PISO_DDS=assets_fuente/texturas_rbr/det_ripio_T_tierra_8m_test33.dds` (el mismo que el valor por defecto). Misma página y misma generación: primero `EXPORT_PERF.original = true` (bandas con `paintSideBandsRef` dos veces, DXT de referencia) y después la ruta nueva.

| Pista | Ruta | Exportación | RBR: pintar bandas | KN5: pintar bandas | KN5 (armar) | ZIP | SHA-256 del `.kn5` |
|---|---|---|---|---|---|---|---|
| `ux01` (0,47 km, 169 mallas) | original | 521,1 s | 239,9 s | 231,9 s | 247,8 s | 106 620 908 B | `1ec09886…2c0cf` (145 895 253 B) |
| | nueva (después de la original) | **96,4 s** (−81,5 %) | 42,6 s | 0 s | 16,3 s | 106 639 606 B | idéntico |
| | nueva (primera de la página, otra carga) | **70,9 s** | 34,5 s | 0 s | 8,7 s | 106 620 854 B | idéntico |
| `rio_grande_ux103` (0,47 km, 11 objetos puestos, 194 mallas) | original | 480,4 s | 230,9 s | 204,7 s | 218,3 s | 105 879 662 B | `40b5148f…415694` (166 609 962 B) |
| | nueva | **69,9 s** (−85,5 %) | 34,7 s | 0 s | 8,9 s | 105 898 221 B | idéntico |

- Desde §4 (293,9 s): `ux01` 521 → 70–96 s. Lo que queda: pintar bandas en el paquete RBR (~35–43 s), DDS del RBR (7–16 s), DEFLATE del ZIP (~9–10 s), OBJ (~4–5 s). Generación aparte: 74–85 s.
- El `.kn5` de `ux01` es el mismo que en §4 (`1ec09886…`): el arreglo del dedupe no lo cambió. CRC32 de todas las entradas del ZIP bien (113/113 y 114/114).
- **Hallazgo lateral (no es de la ruta):** entre dos exportaciones seguidas en la misma página cambian `rbr_*/texturas/rs_0..5.dds` y `track_01.obj` (154 B menos), con el `.kn5` idéntico. Pasa igual con nueva→nueva que con original→nueva (mismas entradas, mismo +18,7 KB de ZIP), así que no lo causa la optimización: el paquete RBR depende de algo que la exportación anterior deja cambiado. Además `rs_*.dds` difiere entre cargas de página aun en la primera exportación. `rbr_datos.json` cambia siempre (`generado` = hora). Queda para otra tarea.
- La segunda exportación de la página es más lenta en `rgbaToDDS/bleedRGB` (~12 s contra ~4,5 s), en las dos rutas.

**Dedupe (caso de §8) en pistas reales:** se envolvió `texDedupeIn` en la página para correr EN PARALELO la lógica anterior a `a54f14a` (la de `bc7629b`: sin filtro por `TEXDEDUP.used`, con su propio mapa), sin tocar la salida, y marcar toda textura usada que con esa lógica quedaría alias de una sin uso. Mismo ensayo en las 5 exportaciones (las dos rutas):
- `ux01`: **no**. 67 texturas al dedupe, 58 usadas. Con la lógica vieja: `ml_t_G/B/A → ml_t_R` (las cuatro sin uso), `ditchwall → ditchbot`, `rs_0..5 → loose` (todas usadas): ninguna usada apunta a una sin uso.
- `rio_grande_ux103`: **no**. 68 al dedupe, 59 usadas; mismos alias.
- Lo único que cambia es `S.texOptLog`: `ml_t_G/B/A` figuran como «sin uso» (antes «dedupe, alias de ml_t_R»). En estas pistas el defecto de §8 no ocurría; el arreglo queda como prevención.
- Límite: se comparó la lógica vieja simulada en la misma página (mismas texturas, mismo orden), no un `index.html` armado con `bc7629b`, porque la generación cambia entre cargas de página (§2).

## 10. Memoria (REN-05, pestaña «Out of Memory»)

Lucas vio en Chrome «¡Oh, no! Código de error: Out of Memory» con la web publicada (`b954210`). Una pestaña tiene un tope de ~4 GB. Objetivo: medir la memoria del renderer por etapa y bajar el pico de la exportación **sin cambiar el resultado** (mismo SHA-256 del `.kn5`, mismas entradas del ZIP).

### Método
- Nube, Chrome headless con SwiftShader (**sin GPU**: lienzos y WebGL viven en el proceso renderer; con GPU real parte de eso va al proceso de la GPU). Un solo Chrome por vez. Scripts fuera del repo (`/tmp/oom_e`): `ab.py` (A/B en la misma página), `dump2.py` (memory-infra por asignador), `objprobe.py` (OBJ aislado).
- **RSS del renderer** (`ps`, cada 0,25 s), JS heap (`Performance.getMetrics`) y volcados memory-infra (`canvas`, `partition_alloc`, `v8`, `malloc`…).
- **A/B en la misma página y con la misma generación** (la generación cambia entre cargas de página, §2; también con la red grabada en HAR): se generó una vez y se exportó B (nuevo) → A (ruta anterior inyectada: `EXPORT.sha256` con `crypto.subtle`, `BinW` a 256 MB, writer sin pasar a Blob y reteniendo `parts`, `addRBRPackage` y `texDedupeIn` de `8520597`) → B. Se fuerza GC (`HeapProfiler.collectGarbage`) antes de cada exportación y, en las corridas «GC por etapa», también en cada etapa de `EXPORT_PERF` (sin eso la basura sin juntar mete ±150 MB de ruido entre corridas).
- **Resultado:** SHA-256 del `.kn5` con `crypto.subtle` independiente + el de `kn5Meta`; nombre, CRC32 y tamaño de **cada** entrada del ZIP.

### Qué ocupa la memoria (0,47 km, `ux01`, después de generar: 1,7 GB de RSS)
| Asignador | Cargada | Generada | Comentario |
|---|---|---|---|
| `canvas` | 202–231 MB | 621–647 MB | Solo 190 MB son `TEX`/`NMAP`; el resto son cachés de lienzos (fotos, detalle, superficies). Crece con el largo (`tc_`, `fade_`, `sb_`, `mk_`). |
| `partition_alloc` (ArrayBuffers) | 127–163 MB | 305–344 MB | |
| `v8` (JS) | 49 MB | 150–155 MB | Geometría como arreglos de JS; a 5 km la FASE 3 midió 2,5 GB de heap. |
| `parkable_strings` | 95 MB | 95 MB | El código de `index.html` (44 MB, base64 incluidos). Chrome lo comprime en reposo: no es una palanca. |
| `discardable` / `cc` / `shared_memory` | 143 / 156 / 160 MB | 234 / 172 / 307 MB | Imágenes decodificadas y compositor (descartables). |

Lo que **retenía la exportación** y ahora no:
1. `EXPORT.sha256`: `blob.arrayBuffer()` + `crypto.subtle` = **otra copia entera del KN5**. Ahora SHA-256 incremental en trozos de 8 MB (`EXPORTKIT.sha256Blob`).
2. `BinW` pasaba a Blob cada 256 MB: un KN5 de 140–222 MB quedaba entero en trozos de JS y se copiaba al Blob. Ahora cada 32 MB.
3. ZIP sin guardado a disco: el ZIP entero en `writer.parts` (JS) y **seguía vivo después de exportar** en `EXPORT.last.writer` (92–108 MB a 0,47 km; ~1 GB a 5 km) hasta la exportación siguiente. Ahora pasa a Blobs cada 32 MB y `finalizeResult` suelta los trozos.
4. Salida DEFLATE de un Blob (el KN5 ≤ 384 MB): quedaba en trozos sueltos hasta saber su tamaño; ahora también en Blobs de 32 MB.
5. OBJ del paquete RBR: string entero + copia UTF-8 + copia del Blob. Ahora `Core.toOBJBlob` (mismo texto, Blob por partes). También el OBJ fuente.
6. `TEXDEDUP.seen` guardaba los bytes de **todas** las texturas del KN5 (112 MB a 0,47 km) durante el armado y hasta la exportación siguiente. Ahora guarda solo la clave (largo + SHA-256).

No se tocaron resoluciones, calidad ni el umbral `KN5_DEFLATE_MAX`.

### Picos por etapa (RSS del renderer, MB)
| Etapa | `ux01` 0,47 km, ZIP en memoria — antes | después | 1 km (`perf3_1km`), ZIP a disco simulado — antes | después |
|---|---|---|---|---|
| Página cargada | 882–887 | igual | 882 | igual |
| Generar (pico) | 2 045–2 163 | igual | 2 595–2 712 | igual |
| Generada (tras GC) | 1 719 | igual | 1 994 | igual |
| Vista 3D (pico) | 1 714 | igual | 1 999 | igual |
| Exportar: pico sobre lo generado (GC por etapa) | **+689** | **+493 / +526** | **+1 149** | **+539 / +973** |
| · KN5 armar → Blob | — | — | +577 | < +150 |
| · SHA-256 del checkpoint | +263 | +141 / +296 | +696 | +202 |
| · copiar el KN5 al ZIP | +191 | +223 / +336 | +601 | +200 / +362 |
| · OBJ del paquete RBR (etapa más alta) | +689 | +493 / +526 | +1 149 | +539 / +973 |
| Exportar: pico absoluto | 2 449 | 2 106 / 2 230 | 2 904 | 2 518 / 2 879 |
| Retenido tras exportar (ZIP en `EXPORT.last.writer`) | 92–108 | **0** | — (a disco) | — |

- Las dos cifras de «después» son las dos corridas B de la misma página (antes y después de la A). Dentro de una etapa la basura que V8 todavía no juntó mete ±100–150 MB de diferencia entre corridas.
- **OBJ aislado** (`objprobe.py`, una parte de 600 000 vértices, 76 MB de texto, `ux01`): string + DEFLATE **+440 MB** → `toOBJBlob` + DEFLATE **+226 MB**; string solo +215, string + `TextEncoder` +473, `toOBJBlob` solo +149.
- Sin GC forzado (como en el navegador), corridas del mismo estilo dieron +830–960 antes y +755–970 después en `ux01`: ese ruido tapa la diferencia; por eso la tabla usa GC por etapa.
- **Resultado idéntico:** en las 6 exportaciones A/B (`ux01` y 1 km) el `.kn5` tiene el mismo SHA-256 (`1ec09886…2c0cf`, 145 895 253 B en `ux01`; `65dba241…45772`, 221 899 228 B en 1 km), el de `kn5Meta` coincide con el de `crypto.subtle`, y las 113/134 entradas del ZIP tienen el mismo nombre, CRC32 y tamaño salvo `rbr_datos.json` (fecha `generado`). La primera exportación de la página difiere de las siguientes en `rbr_*/track_NN.obj` y `rs_N.dds` en las dos rutas (hallazgo lateral de §9); se comparó A contra la B posterior. Probable causa del OBJ: `buildKN5` deja en `R.meshes` las normales promediadas de las uniones (`m.n`) y el OBJ de la exportación siguiente las usa.
- Tests: `tests/exportkit.test.js` (SHA-256 contra `node:crypto` con cortes raros; ZIP byte a byte igual con y sin paso a Blob; sin trozos vivos al cerrar; cerrar dos veces), `tests/export_memoria.test.js` (`BinW`: mismo archivo y nunca más de 32 MB sueltos; `toOBJBlob` = `toOBJ`; dedupe sin bytes retenidos y sin alias con contenido distinto).

### Extrapolación a 3 y 5 km (**estimación**, no medido)
Supuestos: lo generado crece lineal entre 0,47 y 1 km (~520 MB/km; son pistas distintas), KN5 475/732 MB y ZIP 655/1 004 MB (FASE 3), texturas del KN5 ~150/225 MB, la parte OBJ más grande acotada a 600 000 vértices (no crece con el largo). SwiftShader: con GPU real los números absolutos cambian.

| | 3 km antes | 3 km después | 5 km antes | 5 km después |
|---|---|---|---|---|
| Generada (base) | ~3,0 GB | igual | ~4,1 GB | igual |
| Generar (pico) | ~3,7 GB | igual | ~4,8 GB | igual |
| Exportar, ZIP a disco: KN5 + SHA + dedupe en el pico | +KN5 (475) + texturas (150) + BinW (≤ 256) ≈ +0,9–1,1 GB → **~4,0 GB** | +0,5–1,0 GB (OBJ) → **~3,5–4,0 GB** | +732 + 225 + 256 ≈ +1,2 GB → **~5,3 GB** | +0,5–1,0 GB → **~4,6–5,1 GB** |
| Exportar, ZIP en memoria: además el ZIP en JS | +655 MB → **~4,7 GB** | 0 (Blobs fuera de JS) | +1 004 MB → **~6,3 GB** | 0 |

- A 3 km la exportación pasa de superar el tope a quedar en el límite (sobre todo sin guardado a disco).
- **A 5 km el tope ya se pasa al generar** (base ~4,1 GB): lo que falta no está en la exportación sino en lo que queda vivo después de generar: geometría como arreglos de JS (`v8`), lienzos por tramo (`tc_`, `fade_`, `sb_`, `mk_`) y cachés de lienzos (~430 MB que no son `TEX`/`NMAP`). Próximo paso: medir esas cachés por nombre y pasar `R.meshes` a arreglos tipados (cambio grande, fuera de esta tarea).
- La etapa más alta que queda en la exportación es el **OBJ del paquete RBR** (+0,5–1,0 GB, mayormente basura de strings por línea dentro de la etapa).

## 11. Exportación determinista: la 2.ª exportación ya no cambia `rs_N.dds` ni `track_NN.obj` (15/12/2026)

**Síntoma (§9–10):** dos exportaciones seguidas en la misma página daban el mismo `.kn5` pero distintos `rbr_*/texturas/rs_0..5.dds` y `rbr_*/track_NN.obj`.

**Método:** nube, Chrome headless SwiftShader, un Chrome por vez, `ux01` con la red **grabada** (`hux01.har` + texturas del preset desde copia local, como FASE3 §6). Script fuera del repo (`/tmp/g_m/bprobe.py`): genera, sondea en la página los insumos del paquete RBR (píxeles de `TEX.rs_N`, `TEX.mk_rs_N`, los cuatro canales de `DETAIL.terrain()` y `rbrTexture(rs_N)`, SHA-256) y exporta (ZIP a escritura simulada) comparando nombre, CRC32 y tamaño de **cada** entrada.

**Causas (las dos dentro de `buildKN5`, que corre DESPUÉS del paquete RBR):**
1. **`rs_N.dds`:** `buildKN5` hacía `T = DETAIL.terrain(); T.R = T.G = T.B = T.A = DET_CUNETA_CV` (modo foto): pisaba la **caché** de `DETAIL`. Medido: antes de exportar los cuatro canales tienen hashes distintos (`af04dd…`, `b2c00c…`, `e46f00…`, `d3c1db…`); después de la 1.ª exportación los cuatro dan `bc7ad9…` (la foto de cuneta), y `rbrTexture(rs_0)` pasa de `95f119…` a `cbe53a…`. Desde la 2.ª exportación el horneado de la calzada del RBR (`rbrBakeChan`) usaba la foto de cuneta como detalle; también la vista 3D que se abriera después. **Arreglo:** el KN5 usa una copia (`{ ...T0, R/G/B/A: DET_CUNETA_CV }`); la caché no se toca.
2. **`track_NN.obj`:** las normales promediadas de las uniones (spec3) se escribían en `m.n` de `R.meshes` (con `__seamN`/`__nOrig` para que el KN5 siguiente no las volviera a promediar). `Core.computeNormals(m)` devuelve `m.n` si existe, así que el OBJ del RBR de la exportación siguiente salía con las normales de unión (154 B menos en §9; 63 B en `ux01` hoy). **Arreglo:** viven en un `Map` local del KN5 (`seamN`); `R.meshes` no se toca y se quitaron `__seamN`/`__nOrig`.

**Resultado (mismo `index.html` salvo el arreglo; 109 entradas):**

| Comparación | `.kn5` | Entradas distintas |
|---|---|---|
| Antes: 1.ª vs 2.ª exportación (misma página) | igual (`879ed37a…ee326a`, 144 020 684 B) | `rs_0..5.dds`, `track_01.obj`, `rbr_datos.json` |
| Después: 1.ª vs 2.ª exportación (misma página) | igual | solo `rbr_datos.json` (`generado` = hora) |
| 1.ª exportación antes vs 1.ª después (otra carga) | igual | solo `rbr_datos.json` |
| 1.ª antes vs 2.ª después | igual | solo `rbr_datos.json` |

- **La 1.ª exportación de una página recién cargada no cambió** (mismo CRC32 y tamaño en las 108 entradas fijas y el mismo `.kn5`): el paquete RBR siempre se armó antes del KN5, con la caché intacta y sin `m.n`; el KN5 usa las mismas normales y la misma foto de cuneta que antes. Lo que salía distinto era lo de las exportaciones siguientes, que ahora dan lo mismo que la primera.
- **Entre cargas de página** `rs_N.dds` dio igual en las tres cargas medidas con la red grabada (dos con sondeo previo y una sin sondeo: así se descarta también el ±1 de la primera lectura de un lienzo, ver `canvasPixels`). La diferencia entre cargas que vio §9 **no se reprodujo** con la red grabada; hipótesis no confirmada: con la red en vivo `DETAIL.terrain()` se cachea con lo que haya cargado de las fotos en ese momento.
- `rbr_datos.json` sigue cambiando siempre: lleva la hora (`generado`) y la versión del build. Es a propósito.
- Test: `tests/kn5_export_preflight.test.js` («buildKN5 no cambia R.meshes ni DETAIL.terrain()»): en Chrome headless con el `buildKN5` del fuente, dos mallas de suelo con unión y una de `loose` (multicapa): después de armar el KN5 ninguna malla tiene `m.n`, el OBJ es el mismo antes y después, los canales de `DETAIL.terrain()` son los mismos objetos y dos KN5 seguidos son byte a byte iguales. Con el `buildKN5` anterior falla («buildKN5 dejó normales (m.n) en R.meshes»).
