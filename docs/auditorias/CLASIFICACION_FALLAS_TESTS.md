# Clasificación de las fallas de tests (SEG-06) y plan de tests de comportamiento (SEG-07)

Fecha: 13/12/2026 · Base: `4c02548` · Línea base: `node --test tests/*.test.js` = 238 pass / 17 fail; pytest = 86 pass / 1 fail.

Criterio (ninguna falla se acepta solo por el nombre):

- **(a) Falta evidencia o recurso.** El archivo no está versionado o es un puntero LFS sin bajar. El test se saltea **solo** cuando falta ese archivo, y el motivo nombra el archivo (`tests/helpers/evidencia.js`). Donde el archivo existe, el test corre completo.
- **(b) Test obsoleto.** El código cambió por una decisión deliberada y documentada. Se actualizó la expectativa y se citó la evidencia en un comentario dentro del test.
- **(c) Posible regresión o decisión sin documentar.** **No** se aflojó. Quedó como `todo` con la expectativa original y la medición. Lo decide Lucas.

## Resultado

| | Antes | Después |
|---|---|---|
| `node --test tests/*.test.js` | 238 pass / 17 fail | **257 pass / 0 fail / 5 skip / 9 todo** (271 tests) |
| `pytest tests` | 86 pass / 1 fail | **86 pass / 0 fail / 2 skip** (1 skip ya existía) |

El total de tests de node subió de 255 a 271. Hay dos razones:

- Antes, los fallos de carga del módulo tapaban archivos enteros. `p2_palette`, `pbr_materials` y `tarea_g_render` contaban como 1 falla cada uno. Ahora sus tests corren: 6 en `p2_palette`, todo `pbr_materials` y 3 en `tarea_g_render`.
- Algunos tests se separaron en una parte que ya pasa y una parte `todo`.

## Tabla de las 18 fallas

| # | Test (archivo) | Error reproducido | Clase | Evidencia | Acción |
|---|---|---|---|---|---|
| 1 | OC-V1.2 byte de sombras KN5 (`materials_lighting`) | no encuentra la línea literal | **b** | `app.js` `buildKN5`: test48 (tuft), test49 (suelo foto), test91 (fade_*), test337 (agua), test317/351 (byte transparente), test350/312 (cabecera) | Ahora se **ejecuta** la línea real con un escritor falso. Se verifica: line, physOnly, SIDEVIS_*/sb_* sin sombra; 3 bytes; rs_* sin sombra solo en modo foto; fade_hielo transparente |
| 2 | OC-V2.1 rangos materiales_kn5 (`materials_lighting`) | `road.ksAmbient=0.5 fuera de [0.23, 0.4]` | **b** (con reparo) | `docs/RETOMAR_20261125.md:9`: intento «Clima v4: ksAmbient ~0,45–0,55 / ksDiffuse ~0,25–0,30». La config trae justo 0,5 / 0,27 | Se acepta solo ese rango documentado. **Reparo:** no hay registro de aprobación en AC, y `_descripcion` de la config sigue diciendo «defaults = mediana tabulada». Que Lucas lo confirme |
| 3 | P3 tabulación Kunos (`materials_lighting`) | ENOENT `docs/evidence/.../tabular_kn5_resumen.json` | **a** | nunca versionado (`git log --all`) | skip si falta. Con el archivo presente, aplica la misma excepción Clima v4 que el #2 |
| 4 | `p2_palette` (todo el archivo) | ENOENT `.../mediana_photo_metrics.json` al cargar el módulo | **a** | nunca versionado | Se separó: P2.1b (contra la evidencia) se saltea si falta. P2.1 a P2.6 **ahora corren y pasan** |
| 5 | `pbr_manifest` tamaño `*_ao_rough_h.png` | `132 !== 2115375` | **a** (LFS) | `.gitattributes`: `presets/**/*.png` va por LFS. El archivo es un puntero | Sin skip: con puntero se verifican el `size` y el `oid sha256` del puntero contra el manifiesto; con el binario bajado, el tamaño y el sha256 reales |
| 6 | `pbr_materials` (script) | ENOENT `docs/evidence/v4b_texturas_instaladas.json`, después `docs/texturas/20261123_v4a/COMPUERTAS_CUNETA_V4A.json` | **a** | ninguno de los dos está versionado | Se saltean solo esos dos bloques. El sha de los PNG v4b usa el oid LFS. El resto (52 comprobaciones) **ahora corre y pasa** |
| 7 | BUILD-1 (`phase21_build`) | ENOENT `assets_fuente/texturas_rbr/det_ripio_T.dds` | **a**, y destapó una **c** | `build.py` (SEG-04) usa `config/build_manifest.json` y `--permitir-faltantes`. El fixture copiaba un archivo que build.py ya no usa | El fixture copia lo que declara el manifiesto y existe, y llama a build con `--permitir-faltantes`: BUILD-1 corre siempre. **Regresión nueva a la vista (todo):** `index.html` no lleva el id del bundle, porque `src/app.js` (`const BUILD`, aprox. línea 9022) tiene un literal fijo del 25/11 (id `05c9d68d9634`) en lugar del marcador `/*BUILD*/null` que reemplaza build.py. Viene desde `65063f3` |
| 8 | F1-bombeo (`tarea_f_perfil`) | `bombeo fuera de 2–4 %: 0..0` | **b** | `core.js` CROWN: `return 0 * (…)` «test45 … sin bombeo; con sol bajo … dos tonos». Está en `NIGHT_SESSION_STATUS.md:18`. Verificado: con el factor en 1, el test original pasa | El test fija bombeo 0 + centro = eje + peralte (bankAt) en curva. Se agregó un `todo` «GEO-04, spec original 2–4 %» para que vuelva cuando entre GEO-04 |
| 9 | F1-continuidad (`tarea_f_perfil`) | escalón de 0,215 m (tope 0,21) en d=966, vértice 6 | **c** | Medido: en d=966 el perfil pasa de 26 puntos (A puro, K2 denso) a 14 (mezcla). En offset fijo el salto llega a 0,233 m. Ya fallaba en `65063f3` (0,218) | todo. Posible escalón real en el paso puro↔mezcla (el remuestreo del montículo usa un índice redondeado) |
| 10 | F2-cordón triangular (`tarea_f_perfil`) | alto 0,176–0,375 m fuera de 0,25–0,5 | **c** | Hay tres specs en conflicto: el comentario de `core.js` (0,25–0,5 «medido con la funda»), el código (`ckh = min(0,40, alto·0,75)`, factor sin documentar) y K2 punto 5 (cresta 0,15–0,35, base 1,1–1,8) | todo. Lucas tiene que elegir el rango |
| 11 | F2-detalle del cordón (`tarea_f_perfil`) | `secs 5, phys 16 … crestMax 0` | **c: regresión probable** | El bloque CDET de `core.js` indexa k4/k6/k9 («v10»). Con el perfil K2 denso (26 puntos) esos índices caen en la primera cara y se descarta casi todo el detalle (piedras con colisión, ramas) | todo |
| 12 | v10-caras y cresta (`tarea_f_perfil`) | `perfil con 26 puntos … 26 !== 12` | **b + c** | **b:** K2 punto 5 («montículo, pedido de Lucas 23:46», 16 puntos por cara, perfil denso si manda un solo tipo, limitador de 38°; `RETOMAR_20261125.md:6`). **c:** la cresta medida es un pico (pendiente junto a la cresta: mediana 0,78 = 38°; K2 pide cresta redondeada) y la bajada al pasto da mediana 0,07 m (< 0,1). No es por el suavizado de test187: sin suavizado da igual | Se separó. «v10-caras (K2)»: caras ≤ 38° sin tramos verticales, medido por geometría, **pasa**. «v10-cresta (K2)»: queda como todo |
| 13 | v10-cuneta B (`tarea_f_perfil`) | contratalud 9,86 H:V fuera de 0,8–1,5 | **c** | Medido con B puro: sin suavizado da 1,9–3,5 H:V (coherente con test186, hvE ≥ 1,7). Con el suavizado por defecto de test187 (0,6) baja a 6,5–15,9 H:V. La U (06/12, test216) está documentada; un rango nuevo no | todo. Lucas define el rango de la pared |
| 14 | v10-UV y calzada (`tarea_f_perfil`) | `UV de borde normalizado: u=0.95` | **b + c** | **b:** `core.js` ROAD_TILE_M = 8 «test28b … repetir cada 8 m (no cada 1,5)». **c:** la colisión de la cresta del cordón queda unos 9 cm por debajo de la cresta dibujada (i=332: 106,737 contra 106,640), con solo 3 crestas medibles (el test pedía > 50) | UV: se verifica Δu·8 = distancia 3D real entre columnas en cada cinta de suelo (10 921 pares), **pasa**. Colisión: test aparte «v10-colisión», como todo |
| 15 | `tarea_g_render` (todo el archivo) | ENOENT `assets_fuente/texturas_rbr/ficha.json` al cargar el módulo | **a** | `assets_fuente/texturas_rbr` no está versionado. `calibrar_render.py` también lo lee (sin él da traceback) | Se saltean (c), (e) y (f) si faltan `ficha.json` o `det_ripio_T.dds`. (a), (b) y (d) **corren y pasan** |
| 16 | CSP GrassFX (`v10_horizonte_estepa`) | `OCCLUDING_MATERIALS = rs_?, gravel` no coincide | **b + c** | **b:** `entorno.js` test75 («ripio/cuneta ya no tapan el pasto 3D») saca gravel. test64 (`MASK_RED_THRESHOLD = 1`, «suelo oliva … que crezca en todo el pasto»). **c:** `SHAPE_SIZE = 1.3` contra `docs/ESTADO_GENERAL.md:7` «GrassFX más alto (SHAPE_SIZE 1,6) (test19)». No hay registro del cambio | b: expectativas actualizadas, ejecutando `cspExtConfig`. c: test todo aparte para SHAPE_SIZE |
| 17 | V10.5 cableado (`v10_huellas_variacion`) | no encuentra `V10.photoUV(...)` | **b** | `app.js` buildKN5: «test42: proyección plana de mundo … (antes rotaba/desplazaba por zona → costura con la cuneta)» | Ahora verifica la proyección plana de test42 y que ya no se llame a `V10.photoUV`. Nota: `anchorAt` y `V10.photoUV` quedaron como código muerto en `app.js` |
| 18 | pytest `test_c4::test_defecto_s2_falla_en_capturas_reales_v3_y_v4a` | falta `tools/pipeline/runs/.../sector_02_pos3076.png` | **a** | `tools/pipeline/runs` no está versionado | `skipTest` nombrando las capturas que faltan. Si están, el test corre completo |

### Para decisión de Lucas (los 9 `todo`)

1. F1-bombeo (spec 2–4 %): vuelve con GEO-04. Hoy el bombeo está en 0 por test45.
2. F1-continuidad: escalón de 0,215–0,233 m entre el perfil K2 denso y la mezcla.
3. F2-cordón: alto del cordón. ¿0,25–0,5 (funda), 0,15–0,35 (K2) o el factor 0,75 actual?
4. F2-detalle: **regresión probable.** El detalle del cordón casi desaparece en tramos A/C puros.
5. v10-cresta: cresta en pico de 38° (K2 pedía redondeada) y bajada al pasto < 0,1 m.
6. v10-cuneta B: con el suavizado de test187 la pared queda en 6,5–15,9 H:V. Falta definir el rango.
7. v10-colisión: la física queda unos 9 cm por debajo de la cresta visible del cordón.
8. GrassFX SHAPE_SIZE: 1,3 en el código contra 1,6 documentado.
9. BUILD-1: `index.html` lleva un `const BUILD` fijo del 25/11 en lugar del id real (regresión de `src/app.js`).

La lista de (c) sale de mediciones. No se tocó `src/` ni `build.py`.

## SEG-07: tests de regex → tests de comportamiento

Hecho en esta tanda (sin borrar cobertura):

- **OC-V1.2** (`materials_lighting`): ejecuta la línea real del byte de sombras/visible/transparente de `buildKN5` con un escritor falso, en lugar de exigir el texto exacto.
- **v10-UV** (`tarea_f_perfil`): el umbral heurístico `u > 5` pasa a ser una medida exacta: Δu·tile = distancia 3D, con mallas de `Core.buildRoute`.
- **clavos / SOAKING_MATERIALS** (`clavos.test.js`): la regex sobre `entorno.js` se reemplazó por `cspExtConfig` ejecutada sobre una ruta ICE con clavos de `Core.buildRoute`/`RODADAS`, más el caso sin clavos. La regex vieja se quitó porque la nueva prueba cubre el mismo hecho de punta a punta.
- **CSP GrassFX** y **F1-bombeo** ya ejecutaban código. Solo se actualizaron las expectativas.

Orden propuesto para seguir (de más frágil a menos):

1. `look_aprobado_test231.test.js` (8 regex sobre constantes literales del look aprobado). Mover esas constantes a `config/` o exponerlas, y comprobar el valor, no el texto.
2. `v10_huellas_variacion.test.js` V10.5 (unas 20 regex de cableado). Necesita un arnés headless de `buildKN5` (reusar el de `kn5_export_preflight.test.js`) para comprobar UV/shader/props en el KN5 generado.
3. `tarea_g_wiring.test.js` (15) y `texture_determinism.test.js` (7). Determinismo: generar dos veces con la misma semilla y comparar bytes, en lugar de buscar `Math.random` en el texto.
4. `superficies_auditoria` (ROAD_KEYS por regex) y `ux_fase1` UX-004. Esta última usa una regex sobre el código; habría que probar `projectState()` sin token.
5. `materials_lighting` OC-V1.4 / OC-V2.3: siguen siendo textuales.

### CI (propuesta, no creada)

Se agregó `package.json` mínimo (`npm test` = `node --test tests/*.test.js`, `npm run test:py` = pytest), sin dependencias.

Workflow propuesto, `.github/workflows/tests.yml` (no se creó: falta el OK de Lucas):

```yaml
name: tests
on: [push, pull_request]
jobs:
  tests:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4   # sin lfs: los tests de (a) usan el puntero o se saltean nombrando el archivo
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - uses: actions/setup-python@v5
        with: { python-version: '3.12' }
      - run: pip install pytest pillow numpy
      - run: npm test
      - run: python -m pytest -q tests
```

En CI los `todo` no fallan, pero se ven en el resumen. Los skips nombran el archivo que falta.
