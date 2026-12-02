# P1-bis v7 — CORTE TEMPRANO POR PISO NEGRO (NO APROBADO)

Estado: **FAIL**. Cumplida la instrucción de cortar y reportar si en las primeras
capturas el piso seguía negro o el pasto blanco.

## Resumen ejecutivo

- v7 se exportó con el material corregido, se auditó y se instaló en carpeta nueva.
- Se esperaron **3 minutos** antes de lanzar AC, según lo pedido.
- Primer intento de P1-bis: abortó antes de capturar por falta de `--allow-camera-keys`
  (sin consecuencias; AC cerró y lock se liberó).
- Segundo intento con `--allow-camera-keys`: **piso negro otra vez**. Se cortó tras
  las dos primeras capturas. El pasto no salió blanco.
- RBR 7007 quedó exportado correctamente en segundo plano.

## Export v7

Proyecto: `_tmp_e2e/rio_grande_visual_v7.pista.json` (`rio_grande_visual_v7`, 20 bytes).
ZIP: `_tmp_e2e/v7_export/rio_grande_visual_v7.zip` — 224.687.926 bytes
SHA256: `009A2D485896CD4D1D57EBDC47F56DD2DB925C126C2DC91E164C6F1F0F52C08C`
Instalado: `D:\steam\steamapps\common\assettocorsa\content\tracks\rio_grande_visual_v7` (carpeta nueva).

Auditoría del KN5: `ok=true`, 278 texturas, 143 materiales, 1365 mallas;
129 materiales `ksMultilayer_fresnel_nm`, 11 `ksPerPixel`, 3 `ksPerPixelAT`.
`ml_t_R/G/B/A.dds` y `ml_det_v6_firme*.dds` son 512×4096 con mediana ~128.
`rs_0`, `tc_0_0` y `sb_L_0` conservan multicapa con sus máscaras `mk_*`.

## P1-bis y corte

Comando: `python -m tools.pipeline.run_pipeline --solo-prueba-capturas ...`
con replay P1-bis original retargeteado a v7, CSV original, perfil aislado,
`--skip-control-sha --allow-camera-keys --primer-plano --poses-referencia`.

Run: `tools/pipeline/runs/run_20261123_164736_706231_pipeline_rio_grande_visual_v7/`
Log: `_tmp_e2e/p1bis_v7_run2.log`
Marcador de corte: `_tmp_e2e/p1bis_v7_abort.json`

Mediciones en las dos primeras capturas (ROI de calzada, mitad inferior de la imagen):

| captura | mediana RGB calzada | luminancia | blanco en mitad inferior | auditoría |
|---|---|---|---|---|
| `sector_01_pos1554.png` | `[3, 4, 6]` | 3.9 | 8 % | cluster negro S2 16619 px; bloques negros 0.271 |
| `sector_02_pos3076.png` | `[3, 4, 7]` | 4.0 | 10.5 % | — |

Referencia: v6 primera captura mediana `[22 29 29]`; RBR 7006 aprobada `[142 137 126]`.
El brillo del campo no apareció (solo 8–10 % de píxeles claros abajo), pero el piso
está **peor que antes**: prácticamente negro. Por eso se mató el `acs.exe` del
pipeline y se aborted el run antes de seguir capturando.

Tras el corte: AC cerrado, `D:\RBR\AC_EN_USO.lock` inexistente, app de cámara
retirada (`closeup_app.json` → `removed: true`), perfil aislado restaurado a su
estado previo y `race.ini` personal intacto:
SHA256 `B3F583A61DD2F71CD49965EF2D22CEF3864EC64770C6803C6E9815CB39618867`.

El aborto forced produjo el error esperado `GetWindowRect falló` al morir la
ventana durante la captura; no hay archivos sobrescritos.

## RBR 7007 (autorizado)

Ejecutado en segundo plano desde
`C:\Users\Lucas\generador-de-pistas\tools\rbr\ejecucion_v5\7007\CREAR_TRAMO_RBR.bat 7007`.

- ID exportado: **7007**.
- Carpeta: `D:\RBR\Maps\7007-rio-grande-visual-v6-rbr` (el sufijo `v6` viene del
  nombre del paquete, pero el ID del tramo es 7007).
- Archivos validados: `.lbs`, `.trk`, `.ini`, `_textures.rbz`, `.col`, `.mat`,
  `.dls`, `.fnc`, `Tracks7007.ini`, `TrackSettings7007.ini`.
- **0 errores**, 6 avisos (idénticos al chequeo previo de 7006: huecos, solapes,
  normales y escalones; ninguno nuevo).
- Superficie grava suelta/deep, partículas `ps_usa` con polvo/gravilla y 49
  depresiones nuevas, según `PREPARACION_7007.txt`.
- `D:\RBR\Maps\Tracks.ini` no fue modificado (RSF usa `Tracks7007.ini`).

## Pendiente

- No reexportar ni volver a correr P1-bis hasta entender por qué el piso sigue
  negro a pesar de tener atlas 512×4096 y multicapa correcto en el KN5.
- v7 queda como evidencia del FAIL; no entregar como aprobado.
- Lucas decide el siguiente paso.
