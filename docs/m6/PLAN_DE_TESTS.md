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

## Tests pendientes por fase

| Fase | Pruebas (misión §16) |
|---|---|
| M6-B | **Importación:** asistente con carpeta real en disco, temporal. **Inventario:** guardar y reabrir el proyecto intermedio. **Clasificación:** f02/f09 con categorías esperadas; f06 queda desconocido con baja confianza; una corrección manual no se pisa. **Visor:** smoke en Chrome headless (se cargan mallas, la selección devuelve el ID). |
| M6-C | Eje inferido de f09 contra la polilínea real del proyecto f10 (error medio < 0,5 m); ancho y peralte inferidos contra los parámetros de `Core.buildRoute`; sectores estables. |
| M6-D | Cada operación hace y deshace (estado idéntico); una operación en un sector no toca objetos de otros sectores; cambio visual ≠ cambio de agarre (la KEY y `surfaces.ini` no cambian con un cambio de textura); huellones, agua y barro reutilizan M3/M4 (las mismas funciones dan las mismas mallas). |
| M6-E | Guardar → cerrar → abrir en otra «instalación» (otro directorio temporal) → continuar; integridad (sha256 alterado → error claro); versión futura → aviso; recurso no redistribuible → excluido salvo autorización. |
| M6-F | **Prueba fundamental de extremo a extremo:** importar f09 → editar un sector (peralte + piso barro + agarre) → exportar con otro nombre → el original queda intacto (hash), los no seleccionados idénticos en bytes, materiales no tocados iguales, sin referencias rotas, preflight OK, `surfaces.ini` coherente con los nombres físicos. Además: comparación antes/después y colisión de nombres de material. |
| Regresión | `node --test tests/*.test.js` y `pytest` completos en cada fase; la generación desde GPX/KML no cambia (tests existentes de export/AC-01/AC-02). |
| Rendimiento | KN5 sintético de 300–500 MB generado en el test (no se guarda): tiempo y heap del inventario y de una exportación por injerto; límite de memoria del navegador. |

**Validación en Assetto Corsa.** No hay AC en este entorno: todo lo de arriba es **validación estática**. La prueba en el juego la hace Lucas y se registra aparte.
