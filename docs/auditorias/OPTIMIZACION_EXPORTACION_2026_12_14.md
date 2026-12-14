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
- Hallazgo lateral (sin cambiar): si una textura **sin uso** es idéntica byte a byte a una usada y se escribe antes, el dedupe hace que la usada apunte a la sin uso, que sale como 4×4. Es por lectura de código, no lo reproduje ni verifiqué si pasa en `ux01`; arreglarlo cambiaría el KN5 en ese caso, así que queda anotado para otra tarea.
