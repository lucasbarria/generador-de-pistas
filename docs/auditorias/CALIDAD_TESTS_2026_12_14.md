# Calidad de los tests (14/12/2026)

Base: `7a8a8e2` (worktree aislado). Todo corrido en Node 22 / Python 3, sin navegador.

## Conteo real

| suite | antes (`7a8a8e2`) | después |
|---|---|---|
| `node --test tests/*.test.js` | 422 tests: 411 pass / 0 fail / 5 skip / 6 todo (213 s) | 430 tests: **419 pass / 0 fail / 5 skip / 6 todo** (238 s) |
| `python3 -m pytest -q tests` | 95 pass / 2 skip | **95 pass / 2 skip** |

Los 8 nuevos: 6 en `tests/geo_integridad.test.js` (validador de integridad, ver `RESULTADOS_VALIDADOR_GEOMETRICO.md`), 1 en `tests/texopt.test.js` y 1 en `tests/seg_proyecto.test.js`.

Ojo: `python3 -m pytest` sin `tests` desde la raíz junta también `tools/pipeline/run_variant_ai_test.py` y corta con error de colección (no es un test: es un script). El comando correcto es el de `package.json` (`npm run test:py` = `pytest tests`). No se tocó (fuera de alcance); propuesta: `pytest.ini` con `testpaths = tests`.

## Mutaciones (¿algún test falla si se rompe el código?)

Cada mutación se aplicó sobre `src/`, se corrió la suite completa de Node y se restauró el archivo (comparado byte a byte con la copia).

| lugar | mutación | antes | después |
|---|---|---|---|
| `rodadas.js` `perfilMix` | `profFis: P.profFis ?? P.prof` → `P.prof` (la física usa la profundidad visual) | 8 fallan (`barro_fisica_limite`) | igual |
| `rodadas.js` barro | `profFis: 0.09` → `0.17` | 10 fallan | igual |
| `app.js` `texDedupe` | no registrar el alias (`TEXDEDUP.alias.set` borrado) | **0 fallan** (falso positivo: el único test era regex sobre el fuente) | 1 falla (test nuevo) |
| `app.js` `texDedupe` | aliasar por hash sin comparar bytes (`prev.b.every(...)` → `true`) | **0 fallan** | 1 falla (colisión FNV-1a armada a mano) |
| `app.js` `escHtml` | no escapar comillas | 1 falla (SEG3-02/03) | igual |
| `app.js` `escHtml` | no escapar `<` | 4 fallan (SEG3-01, SEG3-02/03, SEG-01, SEG-02) | igual |
| `app.js` `editTxt` | sin `escHtml` | 2 fallan (SEG-01, SEG-02) | igual |
| `app.js` `editsHtml` | `editTxt(e)` → `editTxtPlano(e)` | 2 fallan | igual |
| `app.js` `editsHtml` | sin `escHtml(where(e))` | 0 fallan: **mutante equivalente** (`where` solo devuelve números con `toFixed`; no hay entrada que lo distinga) | — |
| `app.js` `editsHtml` | sin la clase `on` del cambio activo | **0 fallan** | 1 falla (test nuevo) |
| `app.js` `editsHtml` | lista vacía sin «Todavía no hay cambios.» | **0 fallan** | 1 falla (test nuevo) |
| `core.js` `CLIP` | sin soldar vértices (el arreglo de hoy) | 5 fallan (escenarios + `geo_integridad`) | — |

## Hallazgos y qué se hizo

1. **Duplicados**: ningún título de test repetido (ni dentro de un archivo ni entre archivos). Comparando cuerpos normalizados no hay tests copiados (los «duplicados» que daba una búsqueda simple eran llamadas `/re/.test(x)`).
2. **Débiles (regex sobre el fuente, sin ejecutar)**: 18 tests en 13 archivos. La mayoría son guardas estáticas con sentido (p. ej. «no queda `Math.random` en texturas», «los mapas diagnósticos no van a slots PBR», «el export usa el mismo canvas del visor», look aprobado test231) y se dejan así: no hay forma barata de ejecutar esas partes sin DOM/WebGL. Lista: `barro` (1), `exportkit` (1), `look_aprobado_test231` (2), `p2_palette` (1), `pbr_manifest` (2), `phase21_ao_diagnostic` (1), `texopt` (2), `texture_determinism` (1), `ux_fase1` (1), `v10_horizonte_estepa` (3), `visual_repair_integration` (2), `phase21_build` LOAD-1 (sobre `build.py`). Se reforzó el caso donde la mutación lo demostró: `texopt` («sin S.texOpt: solo dedupe») ahora tiene al lado un test que **ejecuta** `texDedupe`/`texAlias` reales.
3. **Asserts triviales** (`assert.ok(true)`, `equal(x, x)`): ninguno. Dos tests no llaman a `assert` directamente pero sí a helpers que afirman (`cerca(...)` en `geo06_ediciones_puntuales`, regex de `build.py` en `phase21_build`): están bien.
4. **Archivos locales que faltan**: se saltean con motivo (`tests/helpers/evidencia.js` → «falta evidencia/recurso no versionado o LFS sin bajar: …»): P3 materiales, P2.1b paleta, tarea G (c)/(e)/(f) y dos subtests de evidencia; en pytest `test_c4` (capturas de `tools/pipeline/runs`) y `test_variador_v2_bigstones` («spec v2 local no disponible»). `kn5_export_preflight` se saltea sin Playwright/Chrome/`index.html`. No se encontró ningún test que pase en silencio cuando falta un archivo.
5. **Escritura fuera de carpetas temporales**: `tests/pipeline/test_variador_v2_bigstones.py` escribía el KN5 en `_tmp_e2e/bigstones_test/test_gen/` dentro del repo (cuando el spec local existe). **Corregido**: ahora usa `tempfile.TemporaryDirectory()` con limpieza. Los demás usan `mkdtemp`/`tmp_path`/`TemporaryDirectory`, o copian el repo a una carpeta temporal (`phase21_build`, `test_build_manifest`). Único efecto lateral restante: `__pycache__` de pytest (normal).
6. **Tiempo**: `escenarios_geo.test.js` corre su barrido de 50 semillas sin `integridad` (`V.correr(Core, e, { integridad: false })`) para no pasar su límite de 45 s; el barrido de integridad está en `geo_integridad.test.js` (≈ 25 s).

## Pendiente (fuera de alcance)

- `pytest.ini` con `testpaths = tests` (o renombrar `tools/pipeline/run_variant_ai_test.py`).
- Los 18 tests de regex quedan como guardas estáticas; si se quiere comportamiento hace falta extraer funciones puras de `app.js` (p. ej. el armado del canvas del horizonte) o un entorno con DOM.
