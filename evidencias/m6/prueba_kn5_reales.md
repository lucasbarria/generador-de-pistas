# M6 — Prueba con KN5 reales de terceros (16/12/2026)

Archivos copiados de la PC de Lucas **solo para probar**: tienen copyright. En el repo hay **solo métricas**: ni geometría, ni texturas, ni nombres de archivos internos, ni capturas. Las variantes de formato que aparecieron se reprodujeron con fixtures **sintéticas** en `tests/m6_kn5_variantes_reales.test.js`.

| Archivo | Origen | Tamaño |
|---|---|---|
| `drift.kn5` + `models.ini` + `data/surfaces.ini` | Kunos (pista oficial de AC) | 188 195 137 B (179,5 MB) |
| `obj2.kn5` (capa de `fafehotlap`) | mod de terceros | 48 450 348 B |
| `aero.kn5` (capa de `fafehotlap`) | mod de terceros | 66 347 994 B |

`fafenew.kn5`, la capa principal (unos 800 MB), **no estaba disponible**: lo que se dice de ella es una estimación, no una medición.

**Validación estática vs. prueba en Assetto Corsa.** Todo lo de este documento es **validación estática**: lectura, reescritura, comparación de bytes, verificación de M6 y `tools/kn5_preflight.py`. **No se probó nada en Assetto Corsa**: en este entorno no hay juego.

Entorno: Node 22, Chromium headless de Playwright con SwiftShader, máquina de 8 GB compartida. Los tiempos son de una sola corrida.

## 1. Lector (Node, `KN5LECTOR.leer` + `inventario`)

| | drift | obj2 | aero |
|---|---|---|---|
| ¿Lee sin errores? | sí | sí | sí |
| Versión (extra) | 6 (0) | 5 | 5 |
| Texturas · materiales · shaders distintos | 56 · 27 · 10 | 21 · 60 · 2 | 8 · 13 · 2 |
| Nodos · mallas · mallas con huesos | 350 · 308 · 0 | 174 · 86 · 0 | 65 · 32 · 0 |
| Vértices · triángulos | 1 443 754 · 1 196 133 | 684 751 · 367 523 | 1 286 794 · 732 952 |
| Profundidad máxima de la jerarquía | 2 | 2 | 2 |
| Nodos `AC_*` | 82 (41 puntos × base + malla hija) | 1 | 0 |
| Formatos de textura | DXT5 34, DXT1 9, RGB8 5, BGRA8 6, sin comprimir de 16 bits 2 | DXT3 10, DXT1 4, JPG 3, BGRA8X 2, DXT5 1, PNG 1 | DXT3 6, DXT5 1, DXT1 1 |
| Avisos del lector | ninguno | ninguno | 14 «malla > 65535 vértices» |
| Lectura del archivo / parse / inventario | 107 / 72 / 2 ms | 32 / 68 / 2 ms | 50 / 108 / 1 ms |
| RSS pico (leer + reescribir) | 406 MB | 140 MB | 173 MB |

**Variantes de formato reales encontradas:**

1. **Kunos, `drift`.** Cada punto `AC_START_n`, `AC_PIT_n`, `AC_TIME_n_L/R` es un nodo base con una **malla hija del mismo nombre**, invisible. El lector los lee bien. El informe los listaba dos veces: **corregido**, ahora cuenta nombres únicos.
2. **Kunos, `drift`.** Las mallas físicas `1ROAD`, `nGRASSnnn` y `nnWALLnnn` usan KEY que **no** están en el `surfaces.ini` de la pista, que define solo `TARMAC-DRIFT` y `KERB`. Son las superficies por defecto de AC (`system/data/surfaces.ini`: ROAD, GRASS, KERB, SAND) más WALL, que es especial. La verificación de M6 **bloqueaba la exportación** con 55 «malla física sin KEY». El preflight del repo solo da aviso. **Corregido**: certeza `sistema AC`. Además, esas KEY no se editan en el lugar, porque sus valores no vienen con la pista y no se inventan. Las KEY nuevas tampoco pueden chocar con ellas por prefijo. La KEY con guion (`TARMAC-DRIFT`) también se infiere completa sin `surfaces.ini`.
3. **Mod, `aero`.** Tiene 14 mallas de más de 65 535 vértices con índices de 16 bits. El lector lo avisa. La verificación de M6 **bloqueaba la exportación aun sin cambios**. **Corregido**: un problema que ya estaba en el original pasa a aviso con la nota «ya estaba en el KN5 original». Lo que introduce una edición sigue bloqueando.
4. **Mod, `obj2`.** Trae texturas JPG y PNG embebidas además de DDS. El lector las reconoce. Que AC las cargue no está verificado (ver `LIMITACIONES.md`).

No apareció ninguna clase de nodo, ningún shader con propiedades raras, ninguna versión ni ningún byte sobrante que el lector no maneje.

## 2. Ida y vuelta lector → escritor sin cambios

| | drift | obj2 | aero |
|---|---|---|---|
| Byte-idéntico | **sí** (188 195 137 B) | **sí** | **sí** |
| Tiempo de escritura | 133 ms | 40 ms | 45 ms |

Sin cambios, `M6EXPORTAR.exportar` también devuelve un KN5 idéntico al original en los tres.

## 3. Modo B en `drift` (solo KN5 + `models.ini` + `data/surfaces.ini`)

**Importación** (Node): 5,5 a 5,8 s, de los cuales 5,4 s son de clasificación. RSS pico 481 MB. Proyecto intermedio de 0,32 MB en JSON.

**Clasificación** (308 mallas):

| Categoría | Mallas |
|---|---|
| desconocido | 137 |
| terreno_cercano | 51 |
| auxiliar (AC_*) | 41 |
| piedra | 38 |
| calzada | 21 |
| árbol | 11 |
| talud | 5 |
| terreno_lejano | 3 |
| edificio | 1 |

Los 137 desconocidos son en su mayoría tribunas y carteles de Kunos (`KSBB_*_KSLAYER*`), neumáticos de barrera, vehículos y objetos de 3ds Max sin nombre descriptivo. Los «piedra» incluyen neumáticos y objetos chicos: el clasificador está pensado para rally. Ninguno de los dos casos se toca automáticamente.

**Eje reconstruido.** 1 324 m, con **confianza 0,45**. Ancho mediano 27 m. Un hueco y 48 zonas de calzada fuera del eje. `drift` es una explanada de asfalto con trazados, no un camino. El eje reconstruido es **una** línea que recorre la superficie, no el trazado de la carrera, y el informe lo dice con esos números. **Limitación:** en circuitos con muchas calles, cruces o explanadas, las operaciones «por zona del eje» (elevar, peralte, cuneta) son aproximadas. Para esos casos sirven mejor las ediciones por objeto (material, superficie, categoría).

**Prueba fundamental** (Node; también por la interfaz, ver §4):

- **Zona:** elevar 0,15 m entre 200 y 230 m del eje, con 10 m de transición. Afecta 28 mallas de suelo (calzada, terreno y talud). Excluye 32 de la zona (WALL, carpas, vehículos) con aviso de escalón. Vista previa en 0,33 s, aplicación en 0,26 s.
- **Superficie:** `editarSuperficie('KERB', FRICTION 0.95)` sobre **una** malla de cordón. Como la KEY la usan otras mallas, se crea la KEY nueva `MAKERB`, copia de KERB con el cambio, y solo esa malla pasa a usarla.
- **Material:** se cambia el material de una malla visible de calzada.
- **Exportación** con nombre nuevo (`drift_m6val`), en 0,8 s. Verificación OK: 308 mallas, **279 idénticas en bytes** al original, 29 modificadas, ninguna perdida ni duplicada. Materiales y texturas originales intactos. Puntos AC sin cambios. KN5 original intacto (mismo sha256).
- **`tools/kn5_preflight.py`** sobre el ZIP exportado: **PREFLIGHT: OK**. Quedan los mismos avisos que en el original: textura no potencia de 2, textura de más de 4096, normales no unitarias en `KSBB_*`, nodos AC duplicados (el patrón base + malla de Kunos), GRASS y ROAD fuera del `surfaces.ini` de la pista y una malla muy extendida.
- **`.rallyproject` sin el KN5** (sin autorización de redistribución): 339 KB. No contiene el KN5: la firma `sc6969` no aparece. Al abrirlo sin aportar nada, dice que faltan el KN5, `models.ini` y `surfaces.ini`. Aportándolos, se reabre en 0,55 s y **se reexporta byte-idéntico** a la primera exportación.
- RSS pico de todo el flujo en Node: **1,3 GB**.

## 4. Interfaz en Chrome headless (`drift`, por los botones de «Pistas existentes»)

Elegir los tres archivos → analizar → revisar → editar (zona 200–230 m, +0,15 m, por los campos de la UI) → comparar → validar → exportar ZIP (descarga real) → preflight → guardar `.rallyproject`.

| Paso | Resultado |
|---|---|
| Analizar (lectura + verificación + importación) | 6,4 a 7,7 s; modo B; 308 objetos; «analizado en 5,9 s» |
| Visor 3D con las 308 mallas | 9,8 a 11 s desde que se eligen los archivos |
| Vista previa / aplicar la zona | 1,7 / 1,7 a 2,1 s; 28 mallas editadas |
| Validar | 4,0 s: «Validación estática OK · 308 mallas · 280 idénticas al original · 28 modificadas» |
| Exportar ZIP (descarga) | 12,7 s antes de la corrección de memoria; 4,6 a 11,4 s después; 179,5 MB |
| Preflight del ZIP descargado | PREFLIGHT: OK |
| `.rallyproject` | 336 KB (sin el KN5) |
| Errores de página | ninguno |
| Heap JS (después del análisis / al final) | 294 a 434 MB / 638 MB antes de la corrección de memoria; 459 a 470 MB después |
| RSS de todos los procesos de Chromium (pico) | 2,48 GB antes; 2,33 GB después (sumado; incluye memoria compartida) |

## 5. Rendimiento y seguridad

- **Corrección de rendimiento.** Importar `obj2` (mod) tardaba **162 s**. El 85 % se iba en `M6EJE.proyectar`: el eje reconstruido mide 263 m y el mod tiene terreno a kilómetros, así que cada punto lejano recorría 64 anillos de celdas vacías y después todo el eje. Ahora los anillos se recortan a la caja del eje y empiezan en la distancia mínima, con el mismo orden de visita y resultados idénticos (comparado contra fuerza bruta). La importación de `obj2` baja a **1,1 s**. `aero`: 0,3 s. Test: «proyectar sobre un eje corto puntos a kilómetros».
- **Límites por defecto.** Lector: 2 GB − 1 por archivo (tope del formato), 1 GB por textura, 4 M de vértices por malla y 200 M en total. Interfaz: 1 GB por archivo y 2 GB en total. `drift` (179,5 MB) entra holgado. Un KN5 de ~800 MB como `fafenew` **entra en los límites**.
- **Memoria estimada para ~800 MB (no medida).** Escalando lo medido con `drift` (×4,3): el análisis ocupa unos 1,3 a 1,9 GB de heap; con el visor y la validación (KN5 exportado en memoria) se agregan unos 800 MB más; la descarga, otros 800 MB. **Corrección aplicada**: el ZIP de descarga ya no se concatena en un nuevo bloque (`zipPartes` → `Blob`), y la interfaz ya no retiene los bytes de la última descarga. Son dos copias menos de la pista. Aun así, en una PC de 8 GB una pista de 800 MB puede quedarse sin memoria en la exportación. Recomendación: 16 GB, o exportar sin el visor abierto. **Pendiente:** medirlo con el archivo real.
- **Cancelación.** `leerAsync` sobre `drift` se cancela con `AbortController` (CANCELADO a los 75 ms). La lectura completa tarda unos 70 ms, así que en la práctica el paso lento es la clasificación (5,4 s en `drift`), que es síncrona y **no se puede cancelar** (ver `LIMITACIONES.md`).
- **Archivo cortado o demasiado grande.** Probado sobre `drift` truncado (−1000 B): «TRUNCADO Archivo cortado: faltan 891 bytes para 24 vértices», con la ruta del nodo. Con un límite de 100 MB: «LIMITE El archivo pesa 188195137 bytes; el límite es 104857600.» Son mensajes comprensibles, sin colgarse.

## 6. Archivos temporales

Todo se corrió desde `/tmp/m6val` (scripts y ZIP exportados), que se borró al terminar. No se copió ningún archivo real al repo.
