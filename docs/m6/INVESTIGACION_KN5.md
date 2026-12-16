# M6-A — Investigación del formato KN5

Fecha: 16/12/2026. Rama `m6-importacion` (base `origin/main` a9fba94).

Fuentes, en orden de confianza:

1. **El escritor del propio generador**: `buildKN5` y `spawnKN5` en `src/app.js`, y `BinW`. Es el único escritor cuyo resultado se probó en Assetto Corsa: lo usan las pistas que Lucas exporta.
2. **AcTools / Content Manager** (`gro-ove/actools`, licencia **Ms-PL**). Se leyeron `AcTools/Kn5File/Kn5Writer.cs`, `Kn5Node.cs`, `Kn5Material.cs`, `Kn5Header.cs`, `Kn5MaterialBlendMode.cs`, `Kn5MaterialDepthMode.cs` y `CommonAcConsts.cs` (`Kn5ActualVersion = 5`). El lector `Kn5Reader` **no está en el repositorio público**: solo aparece la interfaz `IKn5Reader`. La parte de lectura se dedujo del escritor y se verificó con fixtures.
3. Las lecturas que ya tenía el repo: `tools/kn5_auditoria.py` (usada por `tools/kn5_preflight.py`) y el lector mínimo de `tests/kn5_export_preflight.test.js`.
4. Páginas públicas sobre herramientas (ver §6). Ninguna documenta el formato byte a byte.

**No se instaló ni se ejecutó ningún binario de terceros.**

## 1. Estructura binaria (little-endian)

| Bloque | Campos |
|---|---|
| Cabecera | `"sc6969"` (6 bytes ASCII) · `i32 versión` · **si versión > 5**: `i32 extra` |
| Texturas | `i32 n` · n × { `i32 activa` · `str nombre` · `u32 largo` · `largo` bytes del archivo de imagen }. Se guarda el archivo **entero**, normalmente un DDS. |
| Materiales | `i32 n` · n × { `str nombre` · `str shader` · `u8 blend` (0 opaco, 1 mezcla alfa, 2 alpha-to-coverage) · `u8 alphaTested` · `i32 depthMode` (0 normal, 1 sin escritura, 2 apagado) · `i32 nProp` × { `str nombre` · `f32 A` · `f32×2 B` · `f32×3 C` · `f32×4 D` } · `i32 nMapas` × { `str nombre` (txDiffuse…) · `i32 slot` · `str textura` } } |
| Nodos | Un nodo raíz recursivo, en preorden: `i32 clase` · `str nombre` · `i32 nHijos` · `u8 activo` · datos de la clase · hijos |
| Clase 1 (base) | `f32×16 matriz` |
| Clase 2 (malla) | `u8 sombras` · `u8 visible` · `u8 transparente` · `u32 nv` · nv × **44 B** · `u32 ni` · ni × `u16` · `u32 material` · `u32 capa` · `f32 lodIn` · `f32 lodOut` · `f32×3 centro` · `f32 radio` · `u8 renderizable` |
| Clase 3 (malla con huesos) | `u8×3` banderas · `u32 nHuesos` × { `str` · `f32×16` } · `u32 nv` · nv × **76 B** · `u32 ni` · ni × `u16` · `u32 material` · `u32 capa` · **8 bytes sin documentar** (`MisteryBytes` en AcTools) |
| Cadenas (`str`) | `i32 largo` + bytes UTF-8, sin terminador |

**Vértice de 44 B:** posición `f32×3`, normal `f32×3`, UV `f32×2`, tangente `f32×3`.
**Vértice de 76 B (clase 3):** los mismos 44 B, más pesos `f32×4` y más índices de hueso `f32×4`. Los índices de hueso se guardan como *float*.

Lo que se verificó, y cómo:

- `buildKN5` escribe exactamente este diseño en versión 5.
- Las 8 fixtures se releen y se reescriben **byte a byte idénticas**: v5 y v6, con y sin jerarquía, con una malla de clase 3.
- La auditoría Python del repo da los mismos conteos que el lector nuevo.

## 2. Convenciones que importan para importar

- **Ejes.**
  - AC usa Y arriba y Z hacia el sur.
  - El generador usa X este, Y norte y Z arriba.
  - `buildKN5` escribe `(x, y, z)_gen` como `(x, z, -y)_AC` y la normal igual. La inversa es `(x, y, z)_AC → (x, -z, y)`.
  - Es una rotación (determinante +1), así que el sentido de las caras se conserva.
- **UV.** `buildKN5` escribe `(u, 1 - v)`: el formato espera V hacia abajo, como DirectX. En modo foto escribe UV de mundo, `x/PHOTO_TILE_M`.
- **Matrices.** Van en fila mayor con vector fila (`p' = p·M`) y la traslación en `M[12..14]`. El mundo de un hijo es `local_hijo · mundo_padre`. Las mallas no tienen matriz propia: las ubica su padre.
- **Puntos de AC.** Son nodos base con nombres `AC_START_n`, `AC_PIT_n`, `AC_HOTLAP_START_0`, `AC_TIME_n_L/R`, `AC_AB_START/FINISH_L/R`, etc. La fila 3 de la matriz es la posición y la fila 2 es la dirección de avance (ver `spawnKN5`).
- **Índices de 16 bits.** Una malla tiene como máximo 65 535 vértices. `splitMesh` parte las más grandes y `chunkMesh` parte en bloques de 100 m las mallas físicas de 400 caras o más. Las piezas extra se renombran (`10001ROAD`…). Una malla importada no conserva necesariamente su nombre si pasa por `buildKN5`.
- **Esfera de recorte.** `centro` es el centro de la caja y `radio` la distancia máxima a ese centro (así lo hace `buildKN5`). AC la usa para descartar mallas fuera de cámara. Si la geometría cambia, hay que recalcularla: `KN5ESCRITOR` lo hace.
- **LOD.** `lodIn`/`lodOut` en metros; 0/0 significa «siempre».

## 3. Física y superficies

- AC no guarda la física en el KN5. Una malla es física si su **nombre** empieza con dígitos seguidos de una `KEY` de `data/surfaces.ini`: `1ROAD`, `10002GRASS`, `3DITCHGRAVEL`.
- `surfaces.ini` define `FRICTION`, `DAMPING`, `SIN_HEIGHT`/`SIN_LENGTH`, `IS_VALID_TRACK`, `DIRT_ADDITIVE`, etc. Ver `surfacesIni()` en `src/app.js`.
- Con `surfaces.ini` presente, la clave se **recupera**. Si varias KEY coinciden, el lector elige la más larga: `DITCHGRAVEL` y no `GRAVEL`. Esto es una regla de prefijo **inferida, no verificada en AC**: el ejecutable no es público. El generador nunca produce claves ambiguas.
- Sin `surfaces.ini`, la clave solo se **infiere**: las mayúsculas que siguen a los dígitos. El agarre real **no es recuperable**.
- Las mallas físicas suelen ir con `visible = 0`. En el generador son `physOnly`: el piso que se ve es otra malla. Eso no implica que una malla invisible sea siempre física.
- **CSP:** `_EXT_SURFACE_TYPE` en `surfaces.ini` y `extension/ext_config.ini` (shaders, materiales, luces, lluvia) viven **fuera** del KN5. Si faltan esos archivos, esos efectos no son recuperables.

## 4. Texturas embebidas

- **Formato.** Lo habitual es DDS: DXT1/DXT5, sin comprimir BGRA/RGBA, o DX10 con su código DXGI.
- **Lo que escribe el generador:**
  - DXT1/DXT5 propios (`canvasToDDS`).
  - BGRA sin comprimir en texturas chicas: las fixtures salen así.
  - DDS de 4×4 negros como relleno de texturas sin uso (`texUsed`, AC-01).
- **Extensión.** El lector reconoce también PNG y JPG por su firma y lee sus dimensiones. Que AC los cargue dentro de un KN5 **no se comprobó**.
- **Nombres.** Una textura que un material nombra y el KN5 no trae queda como **faltante**. Si existe un archivo con ese nombre en la carpeta elegida, queda como **externa**: `resolverTexturas`. Que AC busque texturas de pista fuera del KN5 **no está verificado**.

## 5. Límites prácticos

| Límite | Valor | Origen |
|---|---|---|
| Tamaño del archivo | < 2³¹ bytes | longitudes i32 (`KN5_MAX` del preflight) |
| Vértices por malla | ≤ 65 535 | índices u16 |
| Texturas | ≤ 4096 px (aviso) y potencia de 2 (aviso) | auditoría del repo |
| Draw calls | ≲ 3000 mallas visibles (aviso) | auditoría del repo |

El lector impone sus propios límites configurables (`KN5LECTOR.LIMITES`): conteos, profundidad 256, cadenas de 64 KB y texturas de 1 GB.

## 6. Herramientas existentes

| Herramienta | Qué hace | Licencia | ¿Sirve para M6? |
|---|---|---|---|
| **Content Manager / AcTools** (gro-ove) | Visor (Custom Showroom), editor de materiales y conversión KN5 ↔ FBX/COLLADA. El modelo de datos está en `AcTools/Kn5File`. | Ms-PL, pero el lector KN5 **no está publicado** | Es la referencia del formato (escritor). No se puede embeber en una app web: es .NET/Windows. |
| **ksEditor** (SDK oficial de Kunos) | Importa FBX y exporta KN5. Guarda los shaders en un `.fbx.ini` («persistence»). | Propietaria, Windows | No sirve para reimportar: trabaja desde el FBX fuente. Que abra un KN5 para editarlo **no está documentado**. |
| **kn5conv** (RaduMC/kn5-converter; fork jes/kn5-converter con Makefile para Mono) | KN5 → OBJ/FBX por línea de comandos. | Sin licencia visible en el fork | Pierde materiales y shaders. La propia comunidad reporta normales invertidas y FBX ilegibles en Blender. **No se usa**: se descartaron binarios de procedencia dudosa. |
| **blender-assetto-corsa-tools** (moppius) | Solo **exporta** KN5 desde Blender. | GPL-3.0 | No importa. Sin huesos ni IA. Incompatible con incrustarlo (GPL). |
| **Blender Kn5 Exporter** (hagn99) | Exporta, para Blender 2.76. Abandonado. | Sin licencia visible | No importa. |
| **ac-track-tools** (nendotools) | Configuración de pistas en Blender. Exporta KN5 en modo «experimental». | No determinada | No importa. |
| **three.js** | No hay un cargador KN5 conocido ni mantenido. | — | El visor de M6-B tendrá que construir `BufferGeometry` desde `mallaGeometria()`. |

**Conclusión.** No existe una biblioteca JS (ni Python) mantenida y con licencia compatible que lea KN5. El formato es simple y el repo ya tenía el escritor, así que se implementó un lector propio (`src/kn5_lector.js`) y un escritor de modelo (`src/kn5_escritor.js`), probados contra el escritor real.

### Formatos intermedios (glTF, OBJ)

- **OBJ** pierde: shaders y sus propiedades, blend, alphaTest, depth, LOD, banderas de sombra y visibilidad, jerarquía con matrices, huesos y tangentes.
- **glTF** conserva jerarquía, matrices, UV y huesos. Pierde los shaders de AC y sus propiedades: habría que guardarlos en `extras`.
- Ninguno de los dos es necesario: el proyecto intermedio de M6 guarda el modelo leído tal cual (ver `ARQUITECTURA.md`). Exportar a glTF queda como mejora opcional del visor.

## 7. Qué hace el lector nuevo (`src/kn5_lector.js`)

- **Seguridad.**
  - Antes de reservar memoria, cada conteo se valida contra los bytes que quedan.
  - Las cadenas se validan contra un límite.
  - Clase de nodo, índices (fuera de rango → la malla queda marcada y no pasa al generador) y material inválido.
  - NaN/Inf.
  - Bytes sobrantes: se conservan.
  - Texto no UTF-8: se conservan los bytes originales.
- **Pila explícita.** Recorre la jerarquía con una pila propia: un archivo malicioso no agota la pila de JS.
- **Cancelación.** `opts.signal` (`AbortSignal`) y `leerAsync`, que cede el hilo cada 16 ms.
- **Errores.** Cada error es un `KN5Error` con código (`FIRMA`, `VERSION`, `TRUNCADO`, `ESTRUCTURA`, `LIMITE`, `CANCELADO`, `ENTRADA`), posición en bytes y ruta del nodo.
- **Diferido.**
  - Las texturas quedan como posición y cabecera. `textura()` devuelve una vista sin copia.
  - La geometría se decodifica a pedido con `mallaGeometria()`.
  - El inventario de un KN5 sintético de 19 MB tardó **8 ms** y sumó **+1,1 MB** de heap (medido en el test de rendimiento).
- **Salida.**
  - `inventario()`: JSON plano con nodos (IDs estables, matrices de mundo), mallas (cajas local y de mundo, esfera, LOD, banderas, superficie), materiales, texturas (formato, tamaño, quién las usa), conteos y avisos.
  - `mallasParaGenerador()`: puente al formato de malla del generador.
  - `analizarCarpeta()`: archivos asociados, modo A/B y rutas peligrosas.
  - `resolverTexturas()`: embebida, externa o faltante.

## 8. Errores encontrados en el repo

`tools/kn5_auditoria.py`, usado por el preflight, leía las mallas de clase 3 como si fueran de clase 2:

- desalineaba el resto del archivo;
- daba «clase desconocida»;
- y el preflight declaraba ilegible cualquier KN5 con una malla animada, por ejemplo una bandera.

Se corrigió en este mismo commit: lee los huesos, los vértices de 76 B y los 8 bytes finales. Lo cubren el test de conteos contra la fixture f05 y `pytest tests/test_kn5_preflight.py` (22 pasan).
