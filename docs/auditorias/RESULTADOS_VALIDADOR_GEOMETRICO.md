# Resultados del validador geométrico (GEO-11 + PROC-08 + PROC-09)

Fecha: 13/12/2026 · Base: `4c02548` · Generado con `node tools/geo_validador.js --md` (escenarios de `tests/escenarios/escenarios.json` + semillas 1–50 de `aleatorio()`).

## Qué hay

| Archivo | Qué hace |
|---|---|
| `tests/escenarios/escenarios.json` | PROC-09: definiciones versionadas (parámetros) de 15 escenarios: horquillas R5/R8/R12, zigzag 14 m, 20 m (ladera 10 % y 25 %) y 24 m, cresta, cambio de piso, cuneta editada, bache, lomo, salto, nieve→tierra, barro→ripio. Cada uno lleva los defectos **conocidos** (código → ID de la auditoría) y un techo de desvío del eje (GEO-03). |
| `tests/escenarios/construir.js` | Arma los argumentos de `Core.buildRoute`, el PRNG con semilla (mulberry32) y el generador `aleatorio(seed)` del barrido (PROC-08). |
| `tools/geo_validador.js` | Validador puro (no toca `src/`, no muta la ruta). Módulo (`validar(r, ptsEntrada)`, `defectos(M)`) y CLI. |
| `tests/escenarios_geo.test.js` | Test de comportamiento (≈ 8 s): 19 pass + 5 `todo` (defectos conocidos). |

## Métricas (por escenario)

- **Caras invertidas**: normal 3D con `nz/|n| < −0,05` en mallas que tienen que mirar hacia arriba (calzada, `grass`, `verge`, `ditchside`, `fade_*`, etc.). Se excluyen piedras (`stones`/`physStones`) y mezclas visuales (`blend`).
- **No finitos**: vértices con NaN/Infinity y normales no finitas. **Degeneradas**: índices repetidos o área < 1e‑6 m².
- **Desvío del eje (GEO-03)**: Hausdorff simétrico entre el eje generado `r.C` y la polilínea de entrada.
- **Radio geométrico mínimo**: circunradio a ±3 estaciones de `r.C`, contra `1/max|K|` (la curvatura suavizada que usa `pos()`).
- **Separación mínima entre tramos no contiguos**: estaciones a más de `Lnc = W + 2·EX` por el eje que en planta quedan a menos de `Lnc` y a menos de 0,7 × esa separación (o sea, el camino vuelve sobre sí mismo). `—` = no hay.
- **Solape (GEO-02)**: vértices de costado (mallas con `ri`, no calzada) que caen dentro de la calzada (|s| ≤ W/2) de una estación no contigua; *dentro* = todos, *encima* = los que quedan a más de −1 cm de `r.surfH` de esa calzada (escalón/golpe fantasma), *dz máx* = el más alto.
- **Autointersección del eje**: cruces entre segmentos no adyacentes de `r.C`.

Defectos que marca `defectos(M)`: `NO_FINITO`, `DEGENERADAS`, `INVERTIDAS`, `SOLAPE` (solo *encima*), `EJE_SE_CRUZA`.

## Cómo decide el test

- Escenarios con defecto **conocido** (`horquilla_R5`: INVERTIDAS GEO-01 + SOLAPE GEO-02; `horquilla_R8`: INVERTIDAS GEO-01; `zigzag_14` y `zigzag_20_ladera25`: SOLAPE GEO-02): un test `todo` confirma que el validador lo ve. Si E4 lo arregla, el `todo` lo avisa y hay que sacarlo de `conocido`.
- Cualquier defecto **que no esté en `conocido`** hace fallar (en los 10 escenarios limpios no se tolera ninguno). También falla si el desvío del eje supera el techo de `desvioEjeMax`.
- Un test sin `todo` comprueba que el validador ve defectos **inyectados** (cara invertida, degenerada, vértice NaN y un vértice de pasto 0,2 m sobre la calzada del otro tramo) y que reproduce las cifras de la auditoría.
- Barrido de 50 semillas: falla si aparece un no finito o una degenerada, si el generador cruza el eje, o si hay caras invertidas con `R_geo ≥ W/2 + EX` o solape sin tramos cercanos (o sea, defectos que GEO-01/GEO-02 no explican).

## Resultados: escenarios

| escenario | parámetros | R geo / 1/Kmax (m) | desvío eje (m) | sep. mín. tramos (m) | invertidas (por mat) | solape: dentro / encima / dz máx (m) | degen. | no finitos | defectos |
|---|---|---|---|---|---|---|---|---|---|
| horquilla_R5 | R 5 | 4,04 / 6,39 | 2,707 | 10 | 30 (ditchside 8, grass 22) | 281 / 13 / 0,036 | 0 | 0 | INVERTIDAS (conocido GEO-01), SOLAPE (conocido GEO-02) |
| horquilla_R8 | R 8 | 6,43 / 7,94 | 1,96 | 15,77 | 6 (grass 6) | 198 / 0 / -0,17 | 0 | 0 | INVERTIDAS (conocido GEO-01) |
| horquilla_R12 | R 12 | 10,45 / 11,05 | 1,42 | 22,21 | 0 (0) | 0 / 0 / — | 0 | 0 | limpio |
| zigzag_14 | gap 14, Rvuelta 16, pendLat 0.25 | 14,77 / 14,95 | 1,088 | 14,03 | 0 (0) | 318 / 131 / 0,837 | 0 | 0 | SOLAPE (conocido GEO-02) |
| zigzag_20 | gap 20, Rvuelta 16, pendLat 0.1 | 14,75 / 14,97 | 1,083 | 20 | 0 (0) | 0 / 0 / — | 0 | 0 | limpio |
| zigzag_20_ladera25 | gap 20, Rvuelta 16, pendLat 0.25 | 14,75 / 14,97 | 1,083 | 20 | 0 (0) | 45 / 45 / 0,703 | 0 | 0 | SOLAPE (conocido GEO-02) |
| zigzag_24_ladera25 | gap 24, Rvuelta 16, pendLat 0.25 | 14,78 / 14,98 | 1,08 | 24 | 0 (0) | 0 / 0 / — | 0 | 0 | limpio |
| cresta | largo 400, cresta 10 m | — / — | 0 | — | 0 (0) | 0 / 0 / — | 0 | 0 | limpio |
| cambio_piso | largo 400, ROAD 120–200 m, LOOSE 200–280 m | — / — | 0 | — | 0 (0) | 0 / 0 / — | 0 | 0 | limpio |
| cuneta | largo 400, section 150 m | — / — | 0 | — | 0 (0) | 0 / 0 / — | 0 | 0 | limpio |
| bache | largo 400, pothole 200 m | — / — | 0 | — | 0 (0) | 0 / 0 / — | 0 | 0 | limpio |
| lomo | largo 400, bump 200 m | — / — | 0 | — | 0 (0) | 0 / 0 / — | 0 | 0 | limpio |
| salto | largo 400, jump 200 m | — / — | 0 | — | 0 (0) | 0 / 0 / — | 0 | 0 | limpio |
| nieve_tierra | largo 400, SNOW 0–200 m, CLAY 200–400 m | — / — | 0 | — | 0 (0) | 0 / 0 / — | 0 | 0 | limpio |
| barro_ripio | largo 400, MUD 0–200 m, GRAVEL 200–400 m | — / — | 0 | — | 0 (0) | 0 / 0 / — | 0 | 0 | limpio |

Coincide con la auditoría: R5 → 30 caras invertidas (`grass` 22, `ditchside` 8), R8 → 6 (`grass`), R12 limpio; `1/max|K|` = 6,39 m contra 4,04 m de radio geométrico con R5; desvío del eje en el vértice 2,71 / 1,96 / 1,42 m (R5 / R8 / R12). Los 8 escenarios rectos (cresta, pisos, cuneta, bache, lomo, salto) salen limpios.

**Hallazgo nuevo (GEO-02 es más amplio de lo medido):** la auditoría dijo que con 20 m entre ejes ya no hay solape, pero solo miró el pasto del tramo de *abajo* metiéndose en el de *arriba*. Con ladera del 25 % el pasto del tramo de **arriba** baja hasta y ≈ 2–3 m del eje de abajo y queda hasta **0,70 m por encima** de esa calzada (45 vértices). Con ladera del 10 % o con 24 m de separación queda limpio. En `zigzag_14` (vuelta en bulbo de R 16 m, para separar GEO-02 de GEO-01) el máximo es 0,84 m (la auditoría reportó 0,14 m midiendo solo el sentido ascendente con vuelta de R 7).

## Resultados: barrido de 50 semillas (PROC-08)

Serpentinas de 2–3 vueltas, separación entre ejes 10–40 m, radio de vuelta 5–40 m (vuelta en bulbo si R > sep/2), ancho 3–12 m, ladera 0–30 %, pendiente longitudinal ±8 %, ondulación lateral 0–6 m; la mitad lleva un lomo, bache o salto. El generador garantiza que el eje de entrada no se cruza (≥ ancho + 2 m entre ejes).

- **12 limpias, 28 con SOLAPE, 10 con INVERTIDAS + SOLAPE.** Ninguna con no finitos, caras degeneradas ni eje cruzado.
- **GEO-01:** las 10 semillas con caras invertidas tienen radio geométrico del eje ≤ 8,01 m; ninguna con radio mayor se pliega, y hay semillas sin pliegue desde 7,66 m (depende del ancho y del costado). Además de `grass` aparece `ditchside` (semillas 23 y 43).
- **GEO-02:** hay solape *encima* con separaciones mínimas de hasta **22,8 m** (ancho 12 m, ladera 20 %); sin solape a partir de 12,1 m solo con anchos chicos (3,9 m). El `dz` máximo del barrido llega a **2,27 m** por encima de la calzada vecina. El criterio de la auditoría «tramos a menos de W + 2·EX» explica todos los casos.
- **GEO-03:** desvío máximo del eje 2,44 m (semillas con R ≈ 4,7 m).
- Tiempo: 5,5 s de `buildRoute` + 3,5 s de validación para las 50 semillas (sin piedras: `stones: 0`).

| escenario | parámetros | R geo / 1/Kmax (m) | desvío eje (m) | sep. mín. tramos (m) | invertidas (por mat) | solape: dentro / encima / dz máx (m) | degen. | no finitos | defectos |
|---|---|---|---|---|---|---|---|---|---|
| semilla_1 | W 8.69, sep 17.5/16.61, Rt 8.75/14.07, ladera 0.136 | 7,07 / 8,39 | 1,868 | 12,37 | 5 (grass 5) | 430 / 124 / 0,764 | 0 | 0 | INVERTIDAS, SOLAPE |
| semilla_2 | W 7.34, sep 17.25/11.83/31.51, Rt 8.63/11.32/15.76, ladera 0.001 | 6,98 / 8,3 | 1,884 | 10,75 | 4 (grass 4) | 543 / 99 / 0,111 | 0 | 0 | INVERTIDAS, SOLAPE |
| semilla_3 | W 6.14, sep 30.88/29.46/12.17, Rt 19.56/14.73/19.25, ladera 0.001, pothole | 13,43 / 13,69 | 1,175 | 10,29 | 0 (0) | 315 / 97 / 0,139 | 0 | 0 | SOLAPE |
| semilla_4 | W 4.64, sep 29.17/13.2/14.05, Rt 15.42/8.93/7.68, ladera 0.109, bump | 5,99 / 7,56 | 2,083 | 10,35 | 7 (grass 7) | 230 / 66 / 0,836 | 0 | 0 | INVERTIDAS, SOLAPE |
| semilla_5 | W 5.72, sep 29.87/12.43, Rt 18.73/27.45, ladera 0.226, jump | 17,6 / 17,85 | 0,928 | 9 | 0 (0) | 146 / 56 / 0,686 | 0 | 0 | SOLAPE |
| semilla_6 | W 6.89, sep 25.1/28.16, Rt 25.46/23.93, ladera 0.182 | 18,63 / 23,24 | 1,205 | 15,4 | 0 (0) | 53 / 20 / 0,395 | 0 | 0 | SOLAPE |
| semilla_7 | W 9.27, sep 28.43/16.66/24.63, Rt 14.21/17.53/12.31, ladera 0.115 | 10,8 / 11,28 | 1,385 | 14,43 | 0 (0) | 250 / 86 / 1,041 | 0 | 0 | SOLAPE |
| semilla_8 | W 11.93, sep 30.73/32.71, Rt 15.37/16.36, ladera 0.206 | 14,11 / 14,3 | 1,127 | 27,57 | 0 (0) | 0 / 0 / — | 0 | 0 | limpio |
| semilla_9 | W 7.13, sep 18.87/15.74, Rt 9.57/11.13, ladera 0.284, pothole | 8,01 / 8,92 | 1,74 | 12,07 | 2 (grass 2) | 444 / 192 / 1,927 | 0 | 0 | INVERTIDAS, SOLAPE |
| semilla_10 | W 5.65, sep 28.45/36.78/39.23, Rt 23.27/18.39/20.18, ladera 0.245, bump | 17,28 / 17,43 | 0,948 | 26,63 | 0 (0) | 0 / 0 / — | 0 | 0 | limpio |
| semilla_11 | W 9.91, sep 36.44/14.25/32.77, Rt 18.22/27.59/18.33, ladera 0.015, jump | 17,13 / 17,33 | 0,955 | 12,64 | 0 (0) | 252 / 54 / 0,237 | 0 | 0 | SOLAPE |
| semilla_12 | W 7.01, sep 34.44/32.53/36.98, Rt 17.22/16.27/24.72, ladera 0.226 | 15,02 / 15,23 | 1,065 | 26,23 | 0 (0) | 0 / 0 / — | 0 | 0 | limpio |
| semilla_13 | W 10.56, sep 20/33.47, Rt 28.73/21.99, ladera 0.144, bump | 21,05 / 21,17 | 0,798 | 14,98 | 0 (0) | 179 / 66 / 0,804 | 0 | 0 | SOLAPE |
| semilla_14 | W 8.98, sep 27.82/14.05, Rt 13.91/9.42, ladera 0.007, pothole | 7,66 / 8,63 | 1,768 | 12,33 | 0 (0) | 343 / 41 / 0,021 | 0 | 0 | SOLAPE |
| semilla_15 | W 7.07, sep 23.5/15.48/34.89, Rt 11.75/15.27/17.45, ladera 0.238, bump | 10,24 / 10,79 | 1,449 | 13,34 | 0 (0) | 185 / 63 / 1,021 | 0 | 0 | SOLAPE |
| semilla_16 | W 4.52, sep 16.69/23.34, Rt 21.3/11.67, ladera 0.154, pothole | 10,34 / 10,77 | 1,453 | 11,04 | 0 (0) | 70 / 17 / 0,842 | 0 | 0 | SOLAPE |
| semilla_17 | W 4.21, sep 36.35/23.06, Rt 18.95/31.77, ladera 0.114 | 14,06 / 18,04 | 1,49 | 16,04 | 0 (0) | 0 / 0 / — | 0 | 0 | limpio |
| semilla_18 | W 10.34, sep 30.7/20.67/30.38, Rt 17.11/15.64/15.19, ladera 0.084 | 13,89 / 14,15 | 1,14 | 17,81 | 0 (0) | 94 / 49 / 0,456 | 0 | 0 | SOLAPE |
| semilla_19 | W 10.73, sep 17.82/13.9/30, Rt 8.91/10.88/15, ladera 0.146, bump | 7,22 / 8,56 | 1,851 | 13,26 | 2 (grass 2) | 854 / 356 / 1,344 | 0 | 0 | INVERTIDAS, SOLAPE |
| semilla_20 | W 7.92, sep 26.5/27.3/10.98, Rt 18.18/13.65/16.88, ladera 0.037 | 12,27 / 12,59 | 1,262 | 10,4 | 0 (0) | 391 / 96 / 0,452 | 0 | 0 | SOLAPE |
| semilla_21 | W 3.52, sep 27.46/29.33, Rt 35/21.11, ladera 0.216, jump | 20,12 / 20,26 | 0,952 | 8,54 | 0 (0) | 22 / 5 / 0,276 | 0 | 0 | SOLAPE |
| semilla_22 | W 6.96, sep 24.26/25.3/30.82, Rt 13.47/13.12/26.15, ladera 0.225, jump | 11,7 / 12,08 | 1,308 | 14,16 | 0 (0) | 45 / 24 / 1,042 | 0 | 0 | SOLAPE |
| semilla_23 | W 7.84, sep 11.09/12.56/26.75, Rt 6.23/6.28/14.14, ladera 0.063, jump | 4,71 / 6,8 | 2,443 | 10,42 | 38 (ditchside 2, grass 36) | 667 / 223 / 0,71 | 0 | 0 | INVERTIDAS, SOLAPE |
| semilla_24 | W 9.69, sep 21.28/34.37, Rt 23.56/17.18, ladera 0.036, jump | 16,13 / 16,25 | 1,043 | 15,76 | 0 (0) | 52 / 5 / 0,191 | 0 | 0 | SOLAPE |
| semilla_25 | W 6.11, sep 38.3/35.63, Rt 26.12/31.25, ladera 0.264 | 22,69 / 25,44 | 1,005 | 25,3 | 0 (0) | 0 / 0 / — | 0 | 0 | limpio |
| semilla_26 | W 11.51, sep 17.52/15.63, Rt 10.56/11.51, ladera 0.082, pothole | 8,92 / 9,67 | 1,589 | 14,31 | 0 (0) | 729 / 205 / 1,205 | 0 | 0 | SOLAPE |
| semilla_27 | W 11.96, sep 13.13/30.07, Rt 22.68/15.04, ladera 0.122, jump | 13,76 / 13,97 | 1,152 | 13,13 | 0 (0) | 609 / 271 / 1,894 | 0 | 0 | SOLAPE |
| semilla_28 | W 11.53, sep 26.53/10.42/36.2, Rt 13.27/18.21/18.1, ladera 0.096, bump | 11,83 / 12,21 | 1,292 | 10,43 | 0 (0) | 1372 / 703 / 1,526 | 0 | 0 | SOLAPE |
| semilla_29 | W 8.15, sep 24.34/23.71, Rt 18.83/16.75, ladera 0.001 | 15,63 / 15,79 | 1,036 | 17,2 | 0 (0) | 15 / 0 / -0,089 | 0 | 0 | limpio |
| semilla_30 | W 9.06, sep 29.84/18.53/39.37, Rt 14.92/26.71/25.81, ladera 0.281 | 13,61 / 13,86 | 1,154 | 12,7 | 0 (0) | 269 / 117 / 2,265 | 0 | 0 | SOLAPE |
| semilla_31 | W 7.79, sep 14.46/32.78, Rt 24.89/16.39, ladera 0.01, jump | 15,35 / 15,44 | 1,059 | 12,08 | 0 (0) | 147 / 28 / 0,265 | 0 | 0 | SOLAPE |
| semilla_32 | W 7.22, sep 10.35/21.16/16.68, Rt 7.5/10.59/16.83, ladera 0.135 | 5,73 / 7,23 | 2,134 | 9,76 | 13 (grass 13) | 359 / 179 / 1,36 | 0 | 0 | INVERTIDAS, SOLAPE |
| semilla_33 | W 4.98, sep 17.3/31.61, Rt 20.75/22.59, ladera 0.21, pothole | 19,78 / 19,89 | 0,843 | 10,69 | 0 (0) | 66 / 33 / 0,405 | 0 | 0 | SOLAPE |
| semilla_34 | W 11.83, sep 29.74/38.74/36.61, Rt 19.26/19.37/35.11, ladera 0.1 | 18,18 / 18,38 | 0,909 | 18,26 | 0 (0) | 37 / 17 / 0,661 | 0 | 0 | SOLAPE |
| semilla_35 | W 7.59, sep 16.05/14.54/29.2, Rt 8.04/8.79/14.6, ladera 0.195 | 6,34 / 7,86 | 2,018 | 11,69 | 14 (grass 14) | 387 / 157 / 1,666 | 0 | 0 | INVERTIDAS, SOLAPE |
| semilla_36 | W 8.85, sep 27.71/11.78/26.03, Rt 13.86/20.15/13.02, ladera 0.075, jump | 11,58 / 11,97 | 1,31 | 11,28 | 0 (0) | 360 / 133 / 0,678 | 0 | 0 | SOLAPE |
| semilla_37 | W 11.96, sep 35.18/28.24, Rt 17.59/26.18, ladera 0.203 | 16,43 / 16,61 | 0,99 | 22,77 | 0 (0) | 11 / 11 / 1,215 | 0 | 0 | SOLAPE |
| semilla_38 | W 4.16, sep 28.46/28.14/24.74, Rt 19.02/14.07/18.14, ladera 0.222 | 12,76 / 12,99 | 1,224 | 17,74 | 0 (0) | 0 / 0 / — | 0 | 0 | limpio |
| semilla_39 | W 4.77, sep 33.36/33.94/24.15, Rt 21.33/16.97/12.07, ladera 0.23 | 10,64 / 11,09 | 1,402 | 19,22 | 0 (0) | 0 / 0 / — | 0 | 0 | limpio |
| semilla_40 | W 3.22, sep 14.37/30.81/16.18, Rt 13.52/15.4/18.21, ladera 0.275 | 12,07 / 12,36 | 1,278 | 9,42 | 0 (0) | 84 / 30 / 0,792 | 0 | 0 | SOLAPE |
| semilla_41 | W 10.45, sep 37.51/13.18, Rt 18.75/30.91, ladera 0.045 | 17,7 / 17,88 | 0,929 | 12,8 | 0 (0) | 258 / 70 / 0,412 | 0 | 0 | SOLAPE |
| semilla_42 | W 7.15, sep 16.98/38.78, Rt 36.32/19.39, ladera 0.234, pothole | 18,43 / 18,55 | 0,901 | 11,35 | 0 (0) | 180 / 63 / 1,35 | 0 | 0 | SOLAPE |
| semilla_43 | W 9.18, sep 30.87/18.45/27.49, Rt 15.57/9.22/13.82, ladera 0.004, jump | 7,5 / 8,87 | 1,79 | 14,69 | 2 (ditchside 2) | 196 / 22 / 0,002 | 0 | 0 | INVERTIDAS, SOLAPE |
| semilla_44 | W 6.48, sep 37.44/37.64, Rt 21.66/18.91, ladera 0.151, pothole | 17,87 / 18,03 | 0,92 | — | 0 (0) | 0 / 0 / — | 0 | 0 | limpio |
| semilla_45 | W 4, sep 35.82/23.92/20.46, Rt 20.55/25.04/24.13, ladera 0.059 | 19,64 / 19,75 | 0,85 | 7,88 | 0 (0) | 68 / 19 / 0,207 | 0 | 0 | SOLAPE |
| semilla_46 | W 9.91, sep 36.23/39.18, Rt 19.38/19.59, ladera 0.295 | 18,32 / 18,46 | 0,905 | 34,38 | 0 (0) | 0 / 0 / — | 0 | 0 | limpio |
| semilla_47 | W 3.94, sep 17.66/28.4, Rt 14.53/15.3, ladera 0.044 | 13,05 / 13,45 | 1,667 | 12,09 | 0 (0) | 30 / 0 / -0,051 | 0 | 0 | limpio |
| semilla_48 | W 11.93, sep 32.2/15.89/18.43, Rt 16.1/8.73/9.21, ladera 0.194 | 7,07 / 8,35 | 1,86 | 14,8 | 2 (grass 2) | 746 / 292 / 2,138 | 0 | 0 | INVERTIDAS, SOLAPE |
| semilla_49 | W 11.78, sep 11.05/37.43, Rt 29.05/18.71, ladera 0.063 | 17,63 / 17,8 | 0,929 | 11,05 | 0 (0) | 1691 / 811 / 0,887 | 0 | 0 | SOLAPE |
| semilla_50 | W 6, sep 28.55/34.3/38.65, Rt 18.73/17.15/30.24, ladera 0.235 | 15,97 / 16,12 | 1,02 | 20 | 0 (0) | 0 / 0 / — | 0 | 0 | limpio |

## Hooks propuestos en `src/` (no se tocó)

1. **`editFns` puro en `src/app.js:3241`**: hoy depende del estado global `S` y no se carga en Node; `construir.js` tiene una réplica mínima (bump, pothole, jump, cattle, surface, section). Proponer `editFnsDe(edits, {total, closed, base})` exportable y que `editFns` lo use, así los escenarios usan exactamente el mismo código que la app.
2. **CHEQ / VALID (GEO-11)**: `entorno.js:197-230` puede llamar a `validar(r, ptsEntrada)` (es O(caras) + grilla de 10 m; ≈ 30–100 ms por km en Node) y mostrar caras invertidas por material, solape encima/dz y desvío del eje en `VALID.text` (`app.js:5822-5880`). Haría falta empaquetar `tools/geo_validador.js` en `build.py` o moverlo a `src/`.
3. **Polilínea de entrada en el resultado**: `buildRoute` no devuelve `o.pts`; el desvío se mide pasando `pts` aparte. Agregar `r.entrada = o.pts` simplificaría el chequeo en la app.

## Límites

- El solape solo mira mallas de costado con `ri` (no la malla de terreno ni las mezclas `blend`, que copian la de abajo) y `Lnc = W + 2·EX`: un pliegue dentro de la misma curva (GEO-01) se cuenta como invertida, no como solape.
- La normal se evalúa con el orden de índices tal como lo escribe `core.js` (CCW visto desde arriba = +Z); si un exportador da vuelta el winding, el criterio se invierte con él.
- Las cifras de GEO-02 dependen de la ladera porque el costado sigue el terreno; no se midió física en AC.

## E4 · arreglo de GEO-01 / GEO-02 / GEO-03 en `src/core.js` (13/12/2026)

Base: HEAD 505e5bc. Tests nuevos en `tests/geo_e4_costados.test.js`; en `escenarios.json` R5, R8, zigzag 14 y zigzag 20 con ladera 25 % pasaron de `conocido` a limpios y los techos de desvío bajaron (R5 1,6 · R8 1,35 · R12 1,25 · zigzags 1,1 m).

### Qué se cambió

- **GEO-01** (`pos()` → `latS()`): el límite del costado interno ya no sale solo de `K` (suavizado dos veces: R 5 m → 1/K ≈ 6,4 m). Se calcula también el pliegue **discreto real** entre estaciones seguidas: la fila a distancia `s` se invierte cuando `(C[i+1]−C[i])·t + s·(N[i+1]−N[i])·t ≤ 0`; se toma el 85 % de ese `s` y vale en ±2 estaciones. En vez de recortar en seco (todas las columnas del talud colapsaban en un punto → paredes verticales), las columnas se **comprimen** más allá de una rodilla `a = máx(0,7·L, L − 3)` con `a + (L−a)·u/(1+u)`: monótona, pendiente 1 en la rodilla, asíntota `L`. Lejos del límite la posición es idéntica a la de antes.
- **GEO-02** (`LNB`/`HNB`, grilla de estaciones de 8 m armada en `buildRoute`; `core.js` no tenía índice espacial para el eje): por la normal de cada costado se busca la calzada de otro tramo (separación por el eje > `W + 2·EX`, igual que el validador; se saltean los puentes `o.bridge`). El costado se comprime para terminar 0,5 m antes de ese borde (rodilla `máx(W/2, L − 5)`: la calzada propia nunca se toca) y, cerca del otro tramo, su altura no puede pasar `h_calzada_vecina − 0,25 m + 0,6·distancia` (`hCapLat`): el terraplén del tramo de arriba se entierra bajo la cuneta del de abajo en vez de quedar como alero.
- **GEO-03** (`limitaDesvio()` después de `smoothPts`): la componente **lateral** del corrimiento del eje respecto del trazado remuestreado se comprime suave entre 0,8 m (rodilla) y 1,2 m (techo); la corrección se suaviza igual que el eje (caja ±6 m, 2 pasadas) y se repite 3 veces. El corrimiento a lo largo (puntas de un recorrido abierto) no se toca. Parámetros en `Core.GEO03`.

### Antes / después

| escenario | antes: defectos (invertidas · solape encima) | después | desvío eje antes → después (m) | R geo antes → después (m) |
|---|---|---|---|---|
| horquilla_R5 | INVERTIDAS 30 (grass 22, ditchside 8) · SOLAPE 13 | limpio | 2,707 → 1,47 | 4,04 → 4,15 |
| horquilla_R8 | INVERTIDAS 6 (grass) | limpio | 1,96 → 1,207 | 6,43 → 6,67 |
| horquilla_R12 | limpio | limpio | 1,42 → 1,10 | 10,45 → 10,73 |
| zigzag_14 | SOLAPE 131 (grass), dz 0,84 m | limpio | 1,088 → 0,989 | — |
| zigzag_20 | limpio | limpio | 1,083 → 0,996 | — |
| zigzag_20_ladera25 | SOLAPE 45 (grass), dz 0,70 m | limpio | 1,083 → 0,996 | — |
| zigzag_24_ladera25 | limpio | limpio | 1,08 → 0,989 | — |
| rectas (cresta, cuneta, bache, lomo, salto, pisos) | limpio | limpio (misma malla) | 0 → 0 | — |

- **Calzada tapada por caras** (chequeo nuevo, más estricto que el conteo de vértices): R5 11 puntos → 0; zigzag 14: 625 (dz 0,89 m) → 0; zigzag 20 ladera 25 %: 68 (dz 0,75 m) → 0.
- **Caras de costado casi verticales (> 80°)**: R5 32 → 0, R8 18 → 0, R12 16 → 0 (eran las columnas colapsadas por el recorte en seco). Compromiso: en zigzag 14 quedan 183 caras entre 60° y 80° (antes 0): el talud de cada tramo entra en los 7 m entre calzadas con 3,5 m de desnivel.
- **Barrido de 50 semillas**: caras invertidas 89 en 10 semillas → **0**; solape 4900 vértices en 38 semillas → 863 en **2** (semillas 28 y 49, con separación entre ejes 10,4 / 11,05 m y ancho 11,5 / 11,8 m: las calzadas se pisan, no hay lugar para ningún costado). Desvío del eje: mejora en 46 semillas, no empeora en ninguna.
- **Grilla extra** (horquillas R 4–14 × ancho 5/7/9 × ladera 0/25 %, zigzag 12–20 m × ancho 5/7/9 × ladera 0/15/30 %): 55 casos con defectos → 2 (R4 con ancho 9: separación 8 m < ancho).
- **No regresión**: tres rutas normales (curvas R ≈ 140 m, R ≈ 40 m y casi recta, con ladera y pendiente) dan **el mismo hash** de malla (vértices a 1 mm, caras, nombres y materiales) que en 505e5bc; queda fijado en `tests/geo_e4_costados.test.js`. Tiempo de `buildRoute` en 6 km: 763 → 713 ms (ruido).

### Compromisos y riesgos

- GEO-03 no llega a 0: el techo de 1,2 m sobre el remuestreado más el suavizado de la corrección deja R5 en 1,47 m. Medido: rodilla/techo 0,3/0,6 m con 1 pasada deja R5 en 1,53 m y ya mueve las vueltas de R 16 m (zigzag 1,08 → 0,68 m); 0,8/1,2 m con 6 pasadas deja R5 en 1,23 m. Se dejó 0,8/1,2 m × 3 pasadas (solo actúa en curvas de R ≲ 15 m) (el salto máximo de curvatura entre estaciones no cambia: R5 0,0233 → 0,0230 1/m).
- El perfil `SP` (y `xe` en `routeSegs`) no cambia: solo se comprime su ubicación en planta y se baja su altura junto a otro tramo. `buildTerrain` sigue hundiendo el terreno hasta el `xe` sin comprimir; en el hueco entre el costado recortado y el tramo vecino lo cubre el costado del otro tramo, pero no se midió con terreno real.
- Las piedras/ramas del cordón (`cordonMesh`, excluidas del validador) usan `pos()`, así que siguen la compresión en planta, pero no el techo de altura `hCapLat`.
- Las calzadas que se pisan (separación entre ejes < ancho) siguen con solape: es un trazado de entrada imposible y se deja visible para el validador.

## Fase 3 · geometría y realismo (14/12/2026)

Base: `d81b1e8`. Todo medido en Node (`tools/geo_validador.js`, `Core.buildRoute` / `Core.buildTerrain`), sin navegador. Tests nuevos: `tests/geo_fase3_costuras.test.js`, `tests/geo06_compat.test.js`, `tests/geo07_formas_salto.test.js` (+ ajuste del extractor en `geo06_ediciones_puntuales.test.js`).

### 1. Repetición: 17 escenarios + 50 semillas

- Con el validador anterior: los 17 escenarios limpios; semillas 28 y 49 con `SOLAPE` (247 / 616 vértices encima, dz 1,00 / 0,84 m).
- **Semillas 28 y 49 = trazado inválido, defecto del GENERADOR del barrido (no de `buildRoute`)**: separación mínima entre ejes 10,46 m con ancho 11,53 m (28) y 11,05 m con ancho 11,78 m (49): las dos calzadas se pisan 1,07 / 0,73 m. `aleatorio()` sorteaba la separación (10–40 m) sin mirar el ancho. Arreglo: separación ≥ ancho + 2 m (`construir.js`); cambian las semillas 27, 28 y 49, las otras 47 quedan idénticas.
- **Aviso al usuario**: el validador marca `CALZADAS_SE_PISAN` (pares de estaciones no contiguas a menos de (W_i + W_j)/2) y `Core.buildRoute` devuelve `r.avisosTrazado` (`Core.calzadasSePisan(r)`): zonas km–km, solape en m y un texto listo para mostrar («Las calzadas se pisan: km 0,000–0,160 con km 0,292–0,451 (hasta 1,00 m)…»). No bloquea. **Falta conectarlo a la UI** (fuera de mi alcance): en `VALID.run` (`app.js`, junto a los chequeos 1–7) agregar `for (const z of r.avisosTrazado || []) add(i0, 'calzadas que se pisan', C.unk, z.solape, z.texto)` o mostrarlo en `CHEQ.report` (`entorno.js`).

### 2. Costuras nuevas en el validador

| chequeo | qué mide | defecto |
|---|---|---|
| rajas | borde libre de una malla sobre el borde libre de otra de la misma zona (≤ 4 m por el eje, < 3 mm en planta, también uniones en T) con > 1 cm de diferencia de altura | `RAJA` |
| huecos | puntos entre el eje y el borde exterior (cada estación y a mitad, cada 0,25 m) sin ningún triángulo encima y a > 10 cm de todo borde | `HUECO` |
| capas | mismo punto tapado dos veces por el mismo tramo con > 1 cm de diferencia (pliegue en planta) | métrica |
| agujas | triángulos con un ángulo < 0,5° | métrica |
| terreno | `terrenoDe()` / `bordeTerreno()` (async, `--terreno`): borde exterior de los costados contra `Core.buildTerrain` (grilla 4 m) 0,3 m más afuera | métrica |

**Hallazgo y arreglo (core.js, `hCapLat`)**: el techo de altura de GEO-02 (costado que no puede quedar encima de la calzada vecina) también bajaba la PRIMERA columna del costado, la que comparte el borde con la calzada propia. Con ladera fuerte y la vecina mucho más baja quedaba una raja vertical calzada/costado: 17 semillas, hasta 3130 puntos y **2,39 m** (semillas 1, 5, 9, 13, 19, 27, 30, 48…). Ahora el costado baja desde el borde propio a lo sumo 1:1 hasta llegar al techo. Resultado: rajas 0 en las 67 corridas, el solape no cambia (0 salvo 28/49 viejas), los hashes de las rutas normales (`geo_e4_costados.test.js`) son los mismos.

Barrido después de todo: **67/67 limpias** (17 escenarios + 50 semillas): 0 rajas, 0 huecos, 0 calzadas que se pisan, 0 agujas salvo `cambio_piso` (3, ángulo < 0,5° sin área nula); capas en las horquillas R5/R8 y en 9 semillas con horquilla cerrada (máx. 1,24 m en la 48, R ≈ 7 m: el talud interno comprimido se superpone en planta, sin caras invertidas). Tiempo del validador: ≈ 0,3–0,7 s por escenario (antes ≈ 0,1 s).

**Limitación conocida (no arreglada, la anoto con números)**: el terreno (`buildTerrain`) baja TODO lo que queda debajo de un costado hasta el nivel del borde de la calzada − 0,45 m y la grilla de 4 m interpola entre ese punto hundido y el terreno de afuera: detrás del borde del contratalud queda una zanja. Plano: el borde queda hasta 0,20–0,28 m por encima del terreno (mediana 3 cm). Ladera 10 / 25 / 40 %: hasta 0,85 / 1,50 / 6,5 m (grilla de 2 m: 3,5 m con 25 %). Zigzags: hasta 4,2 m del lado de afuera. Desde la calzada casi no se ve (queda detrás de la cresta del talud), sí desde arriba o desde otro tramo. Propuesta: debajo del costado, terreno = mínimo del perfil del costado en ± 1,5·res − margen (en vez del nivel del borde de la calzada) para que la interpolación no cave. Afecta el terreno de todas las pistas: decisión de Lucas.

### 3. GEO-06 compatibilidad (proyectos guardados)

Fixtures mínimos `tests/fixtures/geo06_{guardaganado,bache,lomo,salto}_viejo.pista.json` (solo las ediciones, sobre la recta sintética de 400 m). «Antes» = `core.js` + `editFns` de `0e1fd76` (padre de `7158da0`; para rectas igual que `505e5bc`).

| edición | antes (cada 2 m) | después sin compatibilidad (0,5 m) | dif. máx. colisión |
|---|---|---|---|
| guardaganado 2,6 m × 8 cm en 201,3 m | pozo de 5 m, quiebre 3,6 % (0,5 m) | pozo de 3 m, quiebre 13,3 % | 5,6 cm |
| bache 6 m × 0,30 m en 200,77 m | 0,254 m de fondo, en 200 m | 0,296 m, en 201 m | 7,3 cm |
| lomo 10 m × 0,50 m en 201 m | 0,452 m, en 200 m | 0,500 m, en 201 m | 4,8 cm |
| salto (loma) 1,2 m en 200,3 m | 30,5 m de huella, quiebre 11,4 % | 30 m, quiebre 4,6 % | 4,4 cm |

Continuidad (rajas calzada/costado) 0 en los tres casos. **Decisión implementada**: el cambio corrige un error (lo construido no coincidía con lo editado), pero cambia la colisión de pistas que Lucas ya manejó (hasta 7 cm, extremos corridos 1 m, el guardaganado pasa de suave a golpe). Igual que `patrones: 2`, lo guardado no cambia:

- `migrarEdits(edits, st.ediciones)`: si el proyecto no tiene `ediciones: 2`, sus lomos, baches, saltos, guardaganados, rasantes y subidas puntuales se marcan `muestreo: 'estaciones'` y se avisa en el registro. El proyecto se guarda siempre con `ediciones: 2`; la marca viaja en cada edición.
- `editFns` pasa `offsetFinoAt` (solo ediciones sin marca) y no agrega filas de quiebre para las marcadas; `core.js` usa `offsetFinoAt` para el resto fino. Lo que se agrega después a un proyecto viejo va fino.
- Test: con la marca, la malla de la calzada tiene **el mismo hash** que el código anterior a GEO-06 en los 4 fixtures; sin la marca, cambia.
- **Recomendación para Lucas**: dejarlo así y, si quiere pasar una pista vieja a la malla fina, borrar `"muestreo": "estaciones"` de esas ediciones (o pedir un botón «Pasar ediciones a la malla fina», no implementado) y volver a probar el guardaganado manejando.

### 4. GEO-07: formas de salto

Formas nuevas opcionales en `saltoGeo/saltoAt` (`app.js`) y selector «Forma» en el editor 3D (`editor3d.js`): **Loma suavizada (por defecto, sin cambios)**, Rampa con labio, Meseta (`top`, por defecto len/4), Rampa con recepción progresiva (quíntica: llega al camino con pendiente y curvatura cero). Con forma elegida aparecen «Pendiente del labio», «Pendiente al empezar la recepción» y, en la meseta, «Meseta». `edMake` sigue creando la loma; si el usuario eligió una forma en el selector antes de crear, la usa.

Perfiles con los valores de `edMake` (h 1,2 m, rampa 24 m, recepción 8 m; la recepción de las formas nuevas se alarga sola hasta curvatura ≤ 0,035 1/m):

| forma | largo total | labio | bajada máx. | quiebre máx. (cuerda 2 m) | curvatura cóncava máx. (compresión) | al pie de la recepción |
|---|---|---|---|---|---|---|
| loma (defecto) | 31,8 m | 0,3 % | 22,5 % | 14,1 % | **0,109 1/m** (en el pie) | salto de curvatura 0,109 → 0 |
| rampa | 33,1 m (recepción 10,2 m) | 15 % | 17,6 % | 31 % en el labio (arista convexa) | 0,034 1/m | salto 0,034 → 0 |
| meseta | 39,1 m (+ 6 m planos) | 15 % | 17,6 % | 17,4 % (borde de la meseta) | 0,034 1/m | salto 0,034 → 0 |
| progresiva | 33,4 m (recepción 10,7 m) | 15 % | 17,2 % | 31 % en el labio | 0,033 1/m (adentro) | **0** (entra de a poco) |

Vuelo estimado (masa puntual, sin rozamiento ni suspensión, g = 9,81; velocidades de ejemplo): «v normal» = velocidad contra el suelo al caer; «caída equiv.» = altura de caída libre con esa velocidad.

| forma | 40 km/h | 60 km/h | 80 km/h |
|---|---|---|---|
| loma | vuela 1,6 m, cae en la recepción (0,1 m/s) | vuela 7,9 m, cae al pie: 4,7 m/s (1,1 m) | 10,7 m, en plano: 4,9 m/s (1,2 m) |
| rampa | 6,1 m, en la recepción: 3,4 m/s (0,6 m) | 12,5 m, en plano: 5,4 m/s (1,5 m) | 19,8 m, en plano: 5,8 m/s (1,7 m) |
| meseta | 3 m, sobre la meseta: 1,5 m/s (0,1 m) | 11,5 m, en la recepción: 2,8 m/s (0,4 m) | 19,8 m, en plano: 5,8 m/s (1,7 m) |
| progresiva | igual que la rampa (± 0,1 m) | ídem | ídem |

Con recepción de 20 m: la loma ya no despega a ninguna de esas velocidades (curvatura de cresta 0,018 1/m); rampa 60 km/h cae en la recepción con 3,9 m/s, meseta 2,0 m/s, progresiva 4,1 m/s; a 80 km/h solo la meseta cae en la recepción (4,4 m/s).

Lectura técnica:
- **Riesgo de dañar el auto**: lo decide sobre todo DÓNDE cae (recepción en bajada contra plano) y no la forma de la curva. Con 8 m de recepción, a 60–80 km/h todas caen en plano (equivalente a soltar el auto de 1,1–1,7 m). La loma, además, tiene al pie una compresión de 0,109 1/m: a 60 km/h siguiendo el suelo son ≈ 3 g extra (v²·κ), contra ≈ 1 g de las formas nuevas.
- **Rampa**: despega por el labio (15 %), vuela más que la loma a igual velocidad → necesita recepción más larga.
- **Meseta**: la más segura para quien se queda corto (cae sobre el plano o al principio de la recepción); más larga (+6 m) y con dos aristas convexas (labio y borde).
- **Progresiva**: mismo vuelo que la rampa; solo saca el escalón de curvatura al pie (la compresión entra gradual). Diferencia chica con los valores por defecto; se nota con recepciones cortas y empinadas.
- Recomendación (no aplicada, decisión de Lucas): para saltos de rally a 60–80 km/h, recepción de 20 m o más; la meseta es la opción más tolerante. Estimar el vuelo para una velocidad objetivo y avisar si cae en plano sigue pendiente (GEO-07, propuesta de la auditoría). Conducción humana obligatoria para validar sensaciones.

## Integridad de mallas y del eje (14/12/2026)

Base: `7a8a8e2`. Chequeos nuevos en `tools/geo_validador.js` → `integridad(r)` (lo llama `validar` salvo `{ integridad: false }`; la CLI `--md` imprime una segunda tabla). Test: `tests/geo_integridad.test.js` (6 tests, ≈ 30 s). Todo en Node.

| chequeo | qué mide | defecto |
|---|---|---|
| índices | caras con índice no entero, < 0 o ≥ cantidad de vértices; aristas usadas por > 2 caras (métrica) | `INDICE_FUERA_RANGO` |
| bordes abiertos | aristas de 1 cara que no son el borde de la malla: lazos que no son el más largo de su componente (en un anillo, los dos más largos son borde), agujeros por Euler (χ = V − A + C; detecta también el agujero que toca el borde en un vértice) y costuras sin soldar (arista abierta en la misma posición que otra de la misma malla; con UV distinto es costura de textura y se cuenta aparte) | `BORDE_ABIERTO` |
| duplicados | vértices en la misma posición (0,1 mm) y mismo UV; caras con la misma terna (por índice o por posición) | `DUPLICADOS` |
| mallas repetidas | mismo nombre, o misma geometría (vértices a 1 mm + caras) | `MALLA_REPETIDA` |
| z-fighting | mallas visibles no calcomanía (sin `blend`, `DECAL_`, `LINES_`, `physOnly`, piedras): centro de un triángulo dentro de otro de otra malla, los 3 vértices a < 2 mm de su plano y normales paralelas (> 0,99). Distinto material = defecto; mismo material = métrica. Dos superficies que se CRUZAN no cuentan (antes de exigir los 3 vértices aparecían 1–9 falsos positivos en 11 semillas, todos cruces de costados de tramos distintos) | `ZFIGHT` |
| precisión | coordenada máxima (> 1e5 m = defecto), error al pasar a float32, saltos del eje (paso > 3 × la mediana o `dist` ≠ distancia en planta) | `PRECISION` |
| segmentos cortos | pasos del eje < 5 cm; aristas < 1 mm en caras no degeneradas (métrica) | `PASO_CORTO` |
| pendiente | quiebre de rasante en el eje (cambio de pendiente entre pasos seguidos de ≥ 0,4 m) > 15 % (`QUIEBRE_MAX`): métrica con el km; el test exige que solo aparezca a ≤ 20 m de una edición puntual | — |

### Resultados (17 escenarios + 50 semillas)

- **Antes de corregir**: `cambio_piso` 286 vértices repetidos / 288 aristas de costura sin soldar, `nieve_tierra` y `barro_ripio` 102 / 104 cada uno (mallas `nGRAVEL`, `nROAD`, `nLOOSE`, `nSNOW`, `nCLAY`, `nMUD` en los ±3 m del cambio de piso). Todo lo demás en 0: índices, aristas no variedad, agujeros, caras/mallas repetidas, saltos y pasos cortos del eje, aristas < 1 mm.
- **Precisión**: coordenada máxima 400 m (escenarios) / 271 m (semillas); error float32 máx. 1,5e‑5 m. Sin riesgo hasta ≈ 1e4 m del origen (a 2e5 m el error llega a 8 mm: el test lo inyecta).
- **Quiebres de rasante**: sin ediciones el máximo es 2,7 % (escenarios) y 3,7 % (semillas). Con ediciones: bache 22,5 %, lomo 20 %, rampa 31,2 %, loma de salto 11,3 %, guardaganado 4 %; semillas con lomo/bache/salto hasta 53 % (semilla 4, lomo). Todos a ≤ 20 m de la edición: son la forma pedida, no se tocan.
- **z-fighting conocido (no corregido, decisión de Lucas)**: en TODOS los escenarios y semillas con cuneta, el talud partido en parte baja (tierra) y parte alta (pasto) se superpone: `highU = cols.slice(bi − 1)` arranca una columna antes del límite `bi`, mientras `lowU = cols.slice(0, bi + 1)` llega hasta él (`core.js`, bloque «test35» de `routeSegs`; el comentario dice «columna límite COMPARTIDA»). La franja entre las columnas `bi − 1` y `bi` (≈ 0,25 m de ancho en la cresta) existe dos veces, idéntica, con materiales `verge`/`ditchside`/`ditchmud` y `grass`: 1160–1260 triángulos por escenario, 114 648 en las 50 semillas. Lo tapa en parte el fundido `DWALLG`. Arreglarlo (`slice(bi)`) cambia la malla de todas las pistas y los hashes de no regresión de `geo_e4_costados.test.js`, y no se sabe qué material se ve hoy en AC (depende del orden de dibujo): no se tocó. El test lo cuenta aparte (`zfightTaludPartido`) y avisa si desaparece.
- Otros z-fighting con distinto material: **0**.

### Corrección en `core.js` (CLIP, transición entre pisos)

`CLIP` recorta las celdas que corta la línea del cambio de piso y agregaba los vértices de cada polígono por separado: la malla de la transición era una sopa de polígonos sueltos (costuras sin soldar, el doble de vértices; las normales suaves de cada polígono no se promedian con las del vecino). Ahora los vértices con la misma posición y el mismo UV (1e‑5) se reutilizan y se descartan los triángulos que quedan con un vértice repetido.

- Forma: **la misma** (firma de triángulos por posición a 1 mm idéntica a `7a8a8e2` en los tres escenarios); vértices 21 119 → 20 833 (`cambio_piso`), 20 371 → 20 269.
- Las rutas sin cambio de piso no pasan por `CLIP`: los hashes de `geo_e4_costados.test.js` no cambian.
- El test `core.js: la transición entre pisos comparte vértices…` falla con el `core.js` de `7a8a8e2` y pasa ahora.
- `escenarios_geo.test.js` (barrido de 50 semillas) corre sin `integridad` para no pasar su límite de 45 s; el barrido de integridad está en `geo_integridad.test.js`.
