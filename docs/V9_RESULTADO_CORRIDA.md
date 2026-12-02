# v9 — resultado de la corrida corta F5 (23/11/2026, 19:52)

## Qué se validó

- ZIP `_tmp_e2e/v9f_export/rio_grande_visual_v9.zip`, verificación interna `true`.
- Auditoría KN5 `_tmp_e2e/v9f_export/auditoria_v9_v9f_export.json`: **veredicto `true`**.
  - 34/34 `rs_*.dds` byte-idénticos a `det_ripio_T.dds` con la curva final
    (albedo ×0,44, contraste local 1,45, pivote 160). Mediana foto: `[164,159,148]` → exportada `[73,70,62]`.
  - 177.648 vértices de calzada con UV mundo/2; 0 UV malos.
  - `ksAmbient=0,26`, `ksDiffuse=0,4` (se quitó el override 0,40 del experimento ×0,20).
  - Suelos balanceados; 104 mallas del cordón de la Tarea F; sin texturas prohibidas.
- Instalación en carpeta nueva `rio_grande_visual_v9` (sin sobrescribir).
- Corrida única con el replay de siempre retargeteado (`rio_grande_visual_v3` → `rio_grande_visual_v9`, offsets 27 / 3984056) y cámara F5.
- `race.ini` personal: SHA256 `B3F583…8867` **intacto**. `controls.ini`: `8F8C44…B236C`.

## Medición frente a RBR 7006

Referencia aprobada: mediana `[141,135,125]`, Y≈136.

| sector | Y izq. | Y der. |
|---|---:|---:|
| 01 | 95 | 181 |
| 02 | 20 | 117 |
| 03 | 196 | 21 |
| 04 | 179 | 163 |
| 05 | 18 | 186 |
| 06 | 23 | 190 |
| 07 | 191 | 168 |

Observaciones:

- Los valores ~20 son el capó azul oscuro del auto en F5, **no piso negro**.
- La calzada iluminada queda en **Y≈180–196**, todavía por encima de la referencia (136).
- No hay bloques blancos uniformes (`uniform_bright_ratio=0`) ni clusters negros de piso
  (`black_cluster_area_ratio≈3e-5`). El grano está presente en la foto exportada.
- Cielo sigue claro (`~[203,231,241]`) pese a `exposure=0,85` + `FILTER=default_dark`.

## Compuertas

- `capturas_validas`: **FAIL** por 2 sectores (3 y 7) marcados como "toast esquina inferior derecha".
  Al inspeccionar los píxeles, esa esquina es **el capó del auto** (mediana `[18,26,38]`),
  no un aviso de CSP: es un falso positivo del auditor al cambiar la posición del auto en el cuadro.
  Las 9 posiciones de replay están dentro de tolerancia (máx. error ≈0,003).
- `fps_sin_regresion`: FAIL **solo por falta de métrica base** (no se pasó `--perf-base`);
  FPS medido: media 382,69 / mín 21,0.
- `artefactos_no_regresan`: FAIL **solo por falta de métrica base** (no se pasó `--artifacts-base`).

Informe: `tools/pipeline/runs/run_20261123_195249_382880_pipeline_rio_grande_visual_v9/informe_rio_grande_visual_v9.md`.
Comparativa: `.../comparacion_rbr.png` y `.../comparacion_rbr.json`.

## Estado

No se abrirá AC otra vez sin aviso previo de 3 minutos y sin la decisión de Lucas.
Queda pendiente decidir si se ajusta exposición/PP del perfil aislado para bajar Y≈190 → ≈140,
o si se acepta el nivel actual. La foto y la geometría ya están validadas y son estables.
