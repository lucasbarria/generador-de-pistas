# M6 — Plan de tests

Todos son tests de **comportamiento**: ejecutan el código. Ninguno compara expresiones regulares contra el fuente. No se usa Parque Nacional ni ninguna pista real de terceros.

## Fixtures (`tests/fixtures/m6/`, 0,5 MB en total)

Se regeneran con `node tools/m6/generar_fixtures_kn5.js`, que necesita Playwright y Chrome. Con `--solo-puras` regenera solo las sintéticas, sin navegador.

| # (misión §16) | Archivo | Origen | Qué cubre |
|---|---|---|---|
| 1 | `f01_simple.kn5` | **buildKN5 real** | 2 mallas, 3 puntos AC, DDS BGRA 16×16 |
| 2 | `f02_carretera_terreno.kn5` | **buildKN5 real** | `1ROAD`, `2GRASS`, `3GRASS`, `4DITCH` y 7 puntos AC (salida y cronometraje de tramo) |
| 3 | `f03_multimaterial_v6.kn5` | kn5_escritor | **versión 6**; ksPerPixelNM, ksMultilayer_fresnel_nm, ksPerPixelMultiMap, ksPerPixelAT, ksGrass; blend 0/1/2, depth 1 |
| 4 | `f04_texturas_externas.kn5` + `f04_externas/*.dds` | kn5_escritor | texturas referenciadas que están en la carpeta y no en el KN5 |
| 5 | `f05_objetos_vegetacion.kn5` | kn5_escritor | jerarquía de 3 niveles con matrices (traslación + rotación), LOD, **malla con huesos** (clase 3) |
| 6 | `f06_nombres_genericos.kn5` | kn5_escritor | `Object001` ×2, `polySurface12`, `Material.001`: sin nombres útiles |
| 7 | `f07_recursos_faltantes.kn5` | kn5_escritor | 2 texturas faltantes y 1 material fuera de rango |
| 8 | (derivada en el test) | f01/f02/f05 | truncado en cada byte, firma, versión, conteos gigantes y negativos, cadena enorme, clase de nodo, índice fuera de rango, NaN, 400 mutaciones aleatorias |
| 9 | `f09_geometria_compleja.kn5` | **buildKN5 real** sobre **Core.buildRoute** | tramo de 200 m con curva: 34 mallas, físicas partidas (`10002ROAD`…), SIDEVIS, cunetas y banquinas |
| 10 | `f10_proyecto/` | escritor real + archivos | `.pista.json` del generador, `data/surfaces.ini` (KEY reales de f09, valores de prueba), `models.ini`, `extension/ext_config.ini` y un `script.lua` que **no** se debe ejecutar. El `.kn5` es f09: el test lo agrega como `f10_proyecto.kn5` para no guardarlo dos veces. |

**Limitación honesta de f10.** El KN5 salió de `Core.buildRoute` + `buildKN5` con la polilínea que figura en el proyecto, no del flujo completo de la interfaz (ver `m6_fixture.nota` en el JSON).

## Tests actuales (M6-A)

### `tests/m6_kn5_lector.test.js` (15 tests, Node, ~0,6 s)

- **Conteos.** Los de las 8 fixtures coinciden con `tools/kn5_auditoria.py` (referencia independiente del lector).
- **Ida y vuelta.** Lector → escritor sin cambios da el **mismo archivo** byte a byte en las 8 fixtures.
- **Inventario.** Coordenadas (inversa exacta de buildKN5), puntos AC, texturas diferidas (vista sin copia), jerarquía y matrices de mundo, huesos, IDs estables y únicos.
- **Superficies.** Recuperadas con `surfaces.ini` e inferidas sin él.
- **Texturas.** Embebidas, externas o faltantes.
- **Corruptos (f08).** Siempre `KN5Error` con código y mensaje, nunca otra excepción ni un cuelgue.
- **Límites y cancelación.** Límites configurables, cancelación síncrona y asíncrona (`AbortController`).
- **Prueba fundamental, a nivel formato:**
  - se sube 0,5 m solo la malla `10002ROAD` de f09;
  - cambia esa malla y se recalcula su esfera;
  - las otras 33 mallas quedan idénticas en bytes;
  - materiales iguales, texturas idénticas;
  - `tools/kn5_preflight.py` da OK.
- **Modo A/B** desde `analizarCarpeta`:
  - el KN5 principal es el que nombra `models.ini`;
  - el Lua queda desactivado;
  - 4 rutas peligrosas rechazadas (`..`, `C:`, absoluta, NUL).
- **Rendimiento.** KN5 sintético de 19 MB.

### `tests/m6_kn5_buildkn5_ida_vuelta.test.js` (1 test, Chrome headless, ~10 s; se saltea sin navegador)

- **Recorrido:** KN5 → lector → `mallasParaGenerador` → **buildKN5 real** → KN5. Corre sobre f02, f05 y f09.
- **Comprueba que se conservan:** los triángulos por material (multiconjunto de posiciones a 1 mm), posición y UV por malla, y los puntos AC (posición y dirección).
- **Deja registradas las pérdidas:** jerarquía aplanada, huesos omitidos, 0 texturas originales conservadas, alphaTest perdido.

### Python

`tests/test_kn5_preflight.py` sigue pasando con la auditoría corregida para mallas de clase 3.

## Tests del circuito mínimo (M6-B1, B3, D, E, F)

Corren en Node, sin navegador. Son 16 tests y tardan unos 3 s.

### `tests/m6_importacion_clasificacion.test.js` (7 tests)

- **Proyecto intermedio.**
  - sha256 puro igual al de `crypto`.
  - Deshacer y rehacer **exactos**, incluso con claves nuevas.
  - Una operación sin cambios no ensucia el historial; una operación nueva descarta lo deshecho; un error revierte lo parcial.
  - Al validar se rechazan: versión futura, formato ajeno e IDs repetidos.
- **Eje.** El eje reconstruido desde la calzada de f09 se compara con la polilínea real de f10:
  - error medio < 0,5 m (medido: 0,08 m);
  - ancho 7 ± 0,5 m;
  - convención de lado (+ izquierda).
- **Modo B (solo f09).**
  - Todo objeto tiene origen, categoría y sector.
  - El eje es «inferido», nunca «recuperado». surfaces.ini queda «no recuperable».
  - El proyecto no guarda bytes pesados.
- **Modo A (f10).**
  - Eje, ancho, surfaces.ini, KEY, parámetros y ext_config quedan «recuperado».
  - El Lua queda desactivado (el fixture tiene un `error()` que fallaría si se ejecutara).
  - El esquema del proyecto es el mismo que en el modo B.
- **Robustez.** Truncado, firma, vacío, límite de tamaño, sin KN5, ruta peligrosa y cancelación dan `ok: false` con código y mensaje, nunca una excepción.
- **Clasificación.**
  - Con nombres: ≥ 90 % de acierto contra la verdad conocida en f02, f05, f06 y f09 (medido: 100 %).
  - Nombres ofuscados (mallas, materiales y texturas):
    - f02: 100 %;
    - f09: ≥ 45 % (medido: 53 %, con 4 desconocidos y 12 errores);
    - en los dos casos el eje sale por geometría y las calzadas grandes se reconocen.
  - f06: calzada y terreno salen por geometría; los cuadrados sueltos quedan «desconocido».
- **No solo el nombre.**
  - Un árbol renombrado `ROAD_9` no pasa a calzada: pesa el shader.
  - La corrección manual no se pisa.
  - Una malla invisible se clasifica como colisión.

### `tests/m6_edicion_exportacion.test.js` (6 tests)

**Prueba fundamental, modos B y A.** Sobre f09 se sube 0,5 m el suelo entre 60 y 90 m del eje, con 10 m de transición. Se comprueba:

- la zona sube exactamente 0,5 m;
- fuera de [50, 100] m no se mueve nada;
- la transición es monótona y el movimiento es solo vertical;
- las **27 mallas no tocadas quedan idénticas en bytes**;
- materiales y texturas iguales, sin referencias rotas;
- **`tools/kn5_preflight.py` da OK** sobre el ZIP exportado;
- el KN5 original queda intacto (hash);
- `.rallyproject` → abrir → reexportar da archivos **idénticos**;
- se puede deshacer hasta tener un KN5 idéntico al original y seguir editando.

En el modo A, además:

- `surfaces.ini` sin ediciones queda igual al original byte a byte;
- `models.ini` apunta al KN5 nuevo;
- el Lua y `ext_config` no se incluyen sin activarlos.

**Apariencia y física.**

- Un cambio de textura crea un material derivado solo para la selección y no toca KEY ni surfaces.ini.
- Un cambio de agarre sobre una KEY compartida crea una KEY nueva sin choque de prefijo, no toca materiales y deja todas las mallas físicas con KEY.
- El preflight da OK.
- Deshacer todo deja el proyecto y el KN5 idénticos al original.

**Peralte y cuneta.**

- Peralte de 4°: a ±off sube o baja `off·tan 4°`; la rampa de transición es suave.
- Cuneta del lado derecho: los bordes no se mueven, el fondo baja 0,4 m y el otro lado no cambia.
- Aviso de sectores vecinos.
- Los desconocidos quedan excluidos salvo `incluirDesconocidos`.
- Sin eje, el error es claro; los parámetros inválidos se rechazan.

**Textura del usuario.**

- Se valida (nombre, cabecera DDS, duplicados) y queda por referencia; se embebe solo al exportar.
- Nombres de exportación: el original y nombres inválidos se rechazan.
- Un KN5 que no es el del proyecto se rechaza.

**Rendimiento.** Pista sintética de 5 km (450 objetos): importar + clasificar + editar + exportar en < 20 s (medido: ~0,8 s).

### `tests/m6_rallyproject.test.js` (3 tests)

- **Sin autorización:**
  - no viajan ni el KN5 ni los archivos de la pista, tampoco el texto de surfaces.ini;
  - guardar es determinista;
  - abre diciendo qué falta;
  - con los archivos aportados con **otros nombres** (se reconocen por hash) reexporta idéntico y se sigue editando.
- **Con autorización (total o parcial):** incluye lo autorizado (el Lua marcado «desactivado») y abre sin aportar nada.
- **Seguridad:**
  - 6 formas de path traversal y rutas absolutas;
  - proyecto alterado con CRC recalculado (sha256);
  - bytes alterados (CRC);
  - versión mayor y menor futuras; formato ajeno; entrada faltante; proyecto de versión futura; entrada no declarada;
  - KN5 aportado equivocado;
  - límites de entradas y de tamaño; no-ZIP; ZIP cortado;
  - 300 mutaciones aleatorias con semilla fija: siempre `RallyError`;
  - DEFLATE solo con descompresor aportado.

### Evidencias

`node --expose-gc tools/m6/evidencias_m6.js` regenera `evidencias/m6/` (~150 KB):

- `inventario_*.json` y `recuperabilidad_*.json` de cada fixture, f08 incluida;
- `clasificacion_metricas.json`;
- `prueba_fundamental.json`;
- `rendimiento.json` (2, 5 y 10 km);
- `resumen.json`.

### Resultado de la suite en la rama `m6-importacion`

- `node --test tests/*.test.js`: **456 pass / 0 fail / 5 skip / 6 todo**. La base era 440/0/5/6; se suman los 16 tests de arriba.
- `pytest`: **95 pass / 2 skip**, sin cambios.


## Tests de la integración de UI

### `tests/m6_pistajson_modoA.test.js` (3 tests, Node)

- La proyección de `m6_pistajson` es la de `Core.makeProj`; las claves de la grilla y «f:lat,lon» dan lo mismo que `keyLL`.
- Un `.pista.json` real (recorrido en lat/lon, mitad claves de grilla y mitad puntos libres) da el eje local con error < 2 cm.
- Sin eje recuperable (Ruta automática, zona abierta, claves ilegibles) devuelve el motivo, nunca un eje inventado.
- KN5 de f09 trasladado al origen que usaría el generador + ese `.pista.json`: el importador usa el eje del proyecto («recuperado», confianza 1). Queda a < 1 m del eje reconstruido y la calzada cae sobre él. El archivo del usuario no se modifica.

### `tests/m6_ui_chrome.test.js` (2 tests, Chrome headless, ~25 s; se saltea sin Playwright/Chrome o si `index.html` no tiene M6)

Se maneja **por la interfaz** (inputs de archivo, botones, clic en el visor, descargas reales):

1. **Solo KN5 (f09).**
   - Importar desde el botón del panel → modo B explicado; carga diferida (solo mallas visibles).
   - Revisar: categorías e informe de recuperabilidad. Resaltar y alambre cambian el visor. Un clic en el visor elige la malla que está debajo.
   - Corregir una categoría, con deshacer y rehacer desde la barra.
   - Editar: elevar 0,5 m entre 60 y 90 m. La vista previa no toca el historial. Sección transversal. Aplicar, y el visor muestra +0,5 m.
   - Comparar: «Ver el original».
   - Validar: el nombre original se rechaza.
   - Exportar el ZIP: preflight OK, mallas no tocadas idénticas en bytes y las tocadas cambiadas.
   - Guardar `.rallyproject` sin el KN5. Reabrirlo avisa que falta. Aportar el KN5 → historial idéntico y reexportación idéntica. Deshacer todo → KN5 idéntico al original.
   - Cerrar libera el visor.
   - **Generación normal:** `Core.buildRoute` del bundle = `src/core.js`, sin errores de página, `projectState()` no guarda controles de M6, y `keyLL` + `Core.makeProj` coinciden con `m6_pistajson`.
2. **Con proyecto original (carpeta f10 por `webkitdirectory`).**
   - Modo A con el eje del proyecto. Las rutas son relativas a la carpeta.
   - El modo simple oculta los valores físicos; el avanzado los muestra (sin chocar con el modo simple del generador).
   - Una textura en la selección crea un material derivado. FRICTION 0,75 solo en la selección crea una KEY nueva y la ROAD queda en 0,9.
   - Sin Lua ni ext_config. `models.ini` apunta al KN5 nuevo. Preflight OK.

Capturas: `M6_CAPTURAS=evidencias/m6/ui node --test tests/m6_ui_chrome.test.js` (JPEG, ~60 KB cada una).

## Tests pendientes por fase

| Fase | Pruebas (misión §16) |
|---|---|
| M6-B | Hecho, con UI y visor (arriba). Falta: cancelación probada en el navegador con un KN5 grande. |
| M6-C | Eje y ancho: hecho (arriba). Falta: peralte inferido contra los parámetros de `Core.buildRoute` con una fixture peraltada; sectores de M5. |
| M6-D | Mínimo hecho (arriba). Falta: huellones, agua, barro y vegetación reutilizando M3/M4 (las mismas funciones dan las mismas mallas); regeneración paramétrica de un sector en modo A. |
| M6-E | Hecho (arriba). |
| M6-F | Prueba fundamental hecha (arriba). Falta: injerto de mallas **regeneradas** con buildKN5 (colisión de nombres de material) y prueba en el juego. |
| Regresión | `node --test tests/*.test.js` y `pytest` completos en cada fase; la generación desde GPX/KML no cambia (tests existentes de export/AC-01/AC-02). |
| Rendimiento | KN5 sintético de 300–500 MB generado en el test (no se guarda): tiempo y heap del inventario y de una exportación por injerto; límite de memoria del navegador. |

**Validación en Assetto Corsa.** No hay AC en este entorno: todo lo de arriba es **validación estática**. La prueba en el juego la hace Lucas y se registra aparte.
