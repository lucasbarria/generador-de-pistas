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
