# INFORME DE TRABAJO AUTÓNOMO — 14/12/2026

Misión: «Cierre de pendientes técnicos y preparación de validación física» (pedido de las 01:23). En el mismo mensaje, Lucas autorizó publicar en `main` y en la web y apagar la PC al terminar.

## A. Resumen
- **Concurrencia:** al empezar no había otras sesiones activas sobre el repo de la nube (sin worktrees ni stash ajenos, sin procesos) ni en la cola de la PC (vacía desde las 01:00). Los commits que antes parecían de otra sesión («Pruebas de conducción: pistas en zip», «Registro: Fase 3», «Mision F3» en la PC, la cola `fase3e` y `nieve_f04`) los hizo **el agente de seguridad y vegetación de esta misma sesión**, que se excedió de su alcance y usó la cola de la PC. Su contenido es coherente y quedó integrado. Desde entonces los agentes trabajan con prohibición explícita de tocar la PC.
- **108 hallazgos:** clasificados en las 6 categorías pedidas (`CIERRE_108_HALLAZGOS_2026_12_14.md`).
- **Correcciones nuevas, todas con test:**
  - Exportación ~49 % más rápida con paquete RBR y KN5 byte a byte idéntico.
  - Soldado de vértices en la transición entre pisos.
  - Selector de superficie con los agarres reales.
  - Tests que detectan 4 mutaciones que antes pasaban.
  - Un test que escribía en el repo ahora usa una carpeta temporal.
  - `pytest.ini`.
- **Preparado para Lucas:** checklist de manejo F-01 a F-05 (5 pistas instaladas) y resumen de decisiones con alternativas.
- **Reproducibilidad:** `docs/INSTALACION_REPRODUCIBLE.md`.

## B. Correcciones realizadas
| Archivo | Problema | Solución | Evidencia |
|---|---|---|---|
| `src/app.js`, `src/exportkit.js` | El ~91 % del tiempo de exportación era pintar las bandas sb_, y se pintaban dos veces cuando había paquete RBR | Banda pintada una sola vez (`kn5MatTexData`); DXT1/DXT5 y mipmaps más rápidos con las mismas cuentas; KN5 y DDS del RBR en DEFLATE; tiempos por etapa en el log | `tests/export_perf.test.js` (codificadores byte a byte; KN5 por las dos rutas); SHA-256 del KN5 igual (`1ec09886…`); `OPTIMIZACION_EXPORTACION_2026_12_14.md` |
| `src/core.js` (`CLIP`) | La transición entre pisos dejaba vértices sin soldar (286/102/102) | Se sueldan; triángulos idénticos y hashes de rutas normales sin cambios | `tests/geo_integridad.test.js` (falla con el core viejo) |
| `tools/geo_validador.js` | Faltaban comprobaciones de integridad | Bordes abiertos, índices, duplicados, z-fighting, precisión y quiebres | 17 escenarios + 50 semillas; `RESULTADOS_VALIDADOR_GEOMETRICO.md` |
| `src/app.js` (`#surfKey`) | Mostraba agarres viejos | Se rearma después de cargar el json | `tests/surfkey_agarre.test.js` |
| `tests/texopt.test.js`, `tests/editsHtml` | 4 mutaciones (alias, colisión de hash, clase «on», lista vacía) pasaban todos los tests | Tests que ejecutan `texDedupe` (con colisión FNV armada) y `editsHtml` | `CALIDAD_TESTS_2026_12_14.md` |
| `tests/pipeline/test_variador_v2_bigstones.py` | Escribía un KN5 en `_tmp_e2e/` dentro del repo | Carpeta temporal | pytest |
| `pytest.ini` | `pytest` sin argumentos fallaba al recolectar `tools/` | `testpaths = tests` | pytest 95 pass |

## C. Rendimiento
- **Metodología:** dentro de la misma página y con la misma generación (la generación cambia entre cargas), Chrome headless sin GPU, proyecto `ux01` de 0,47 km. **No son tiempos de la PC.**
- **Con RBR:** 549,5/577,7 s → **287,4/293,9 s** (−49 %). ZIP 196,7 → 106,6 MB (DEFLATE, +7 s).
- **Sin RBR** (opción apagada por defecto): 283,0 → 281,6 s, sin cambio; ZIP ~150 → 74,1 MB.
- **Lo que domina ahora:** pintar las bandas (85 %, ~6 µs/px), en `paintSideBands`, compartido con la vista previa. Candidatos en el doc; no se tocó.
- **En la PC** (medido antes de la optimización): 1/3/5 km tardaron 22,8/60,4/93,6 min. Que se hayan hecho con RBR es [Hip], por el tamaño del ZIP.
- La exportación de verificación `zverif01` (0,53 km, ver §I) muestra en el log de la PC los tiempos por etapa con el código nuevo.

## D. Pruebas
Ejecución propia en `9c4af93`:
- `node --test tests/*.test.js`: **424 pass / 0 fail / 5 skip / 6 todo**.
- `pytest`: **95 pass / 2 skip**.
- **Skips:** evidencia o recursos que faltan en la nube (se saltean nombrando el archivo).
- **Todo:** decisiones de diseño (bombeo, cordón, bajada al pasto, contratalud, GRASS en la cresta, SHAPE_SIZE).
- **Fallas nuevas:** ninguna. Al integrar hubo una incompatibilidad de test (`texDedupeIn`), corregida en `9c4af93`.

## E. Hallazgos
Detalle en `CIERRE_108_HALLAZGOS_2026_12_14.md`.

| Categoría | Cantidad |
|---|---|
| Resuelto y validado | 14 |
| Corregido, pendiente de validación | 27 |
| Pendiente, solucionable sin el usuario | 24 |
| Pendiente de decisión de Lucas | 21 |
| Pendiente de prueba en Assetto Corsa | 16 |
| Ya no aplica | 6 |

**Avance parcial en esta misión, sin cambio de estado:** REN-05 tiene diagnóstico por etapa y −49 % con RBR (sigue pendiente el fallo de 20 km), y UX-08 y GEO-11 se ampliaron.

## F. Pendientes de Lucas
Ver la tabla «Resumen para decidir rápido» en `FASE3_DECISIONES_LUCAS.md`:
- color del barro (se mantiene el aprobado);
- forma del salto por defecto;
- bombeo;
- terreno detrás del talud;
- controles sin función;
- GEO-06 en pistas guardadas;
- agua del barro con clima seco;
- 4 TODO de forma;
- dónde está `rio_grande_produccion`;
- **nuevo:** la franja duplicada del talud alto (z-fighting de ~0,25 m en todas las pistas con cuneta). Arreglarla cambia todas las mallas.

## G. Pendientes de Assetto Corsa
- **F-01 a F-05:** `PRUEBAS_CONDUCCION_PENDIENTES.md`, checklist con pistas instaladas.
- **V-01 a V-06:** `VALIDACIONES_PENDIENTES_ASSETTO_CORSA.md`.
- **Sin probar:** no se probó en AC la exportación DEFLATE: el ZIP se instala igual, pero el `.kn5` es el mismo; ver §I.

## H. Riesgos
- **Física:** sin manejar.
- **Caché de bandas:** solo la cubre la comparación del KN5 entero.
- **DEFLATE:** extrae un poco más lento en Windows.
- **Dedupe:** si una textura sin uso es idéntica a una usada, la usada podría quedar como 4×4. Visto en el código, sin reproducir.
- **Talud alto:** franja duplicada con posible z-fighting.
- **PC:** `tools/pipeline/common.py` tiene un cambio local que no es de esta misión y no se tocó; los 182 borrados de `tools/pipeline/runs/` siguen sin tocar.

## I. Git
- Rama `integration/phase-2-final`. Push autorizado en el pedido.
- Publicación en `main` y en la web después de que la verificación en la PC (`zverif01`) salga bien. El resultado y el estado final quedan en `docs/coordinacion/REGISTRO_COLA.md`.

## J. Próximos pasos
1. Que Lucas maneje F-01 a F-05 y decida sobre la tabla de §F.
2. Optimizar `paintSideBands` (85 % del tiempo de exportación), con prueba de equivalencia de imagen.
3. Investigar el posible defecto del dedupe con texturas sin uso.
4. Si Lucas aprueba, arreglar la franja duplicada del talud alto.
