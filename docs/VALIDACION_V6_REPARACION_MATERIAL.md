# v6 — reparación de material y verificación mínima (NO APROBADO)

Estado: **FAIL / PENDIENTE DE DECISIÓN DE LUCAS**. No declarar v6 aprobado ni entregarlo.

## Cambios aplicados en `src/app.js`

1. `tileAtlas()` nueva: genera un atlas de **512×4096 (8 celdas)** a partir del detalle,
   centrado en gris 128. Con `ROAD_TILE_MULT=10` sobre `STRIP_LEN=80 m`, cada celda
   mide ~1 m (antes: textura 512×512 repetida → celdas de ~8 m, manchas poligonales).
2. `DETAIL._make()` usa `tileAtlas()` para R/G/B/A y exported channels; antes usaba
   `scaleCanvas(...,512,512)`.
3. Se restauró `ksMultilayer_fresnel_nm` en materiales no-road `tc_*` y `sb_*`
   (v6 los había dejado en `ksPerPixel`), con sus máscaras `mk_*` y los canales de
   detalle del atlas v6.
4. `python build.py` ejecutado → bundle `2026.11.23+327c52f`.
5. Regresiones: `node --test tests/*.test.js` → OK (119/119).

## Export mínimo auditado (sin AC)

Proyecto derivado: `_tmp_e2e/v6_mini50.pista.json` (~47 m, un solo tramo).
ZIP: `_tmp_e2e/v6_mini50_capture_export/rg_v6_mini50_capture.zip`
SHA256: `C32155E34932B297F32F47CFD68277691429F3A1EF7901E7FF5BFB43EAEE0611`
Instalado en carpeta nueva: `D:\steam\steamapps\common\assettocorsa\content\tracks\rg_v6_mini50_capture`.

Auditoría del KN5 embebido:

- `ml_t_R/G/B/A.dds` y `ml_det_v6_firme*.dds`: **512×4096**, mediana RGB ~128.
- `ml_t_nm.dds`: 256×2048.
- `rs_0`, `tc_0_0`, `sb_L_0`: los tres con shader `ksMultilayer_fresnel_nm`,
  máscara `mk_*` y mapas de detalle/normal.
- Conteo de shaders: 16 `ksMultilayer_fresnel_nm`, 10 `ksPerPixel`, 2 `ksPerPixelAT`.

## Captura en AC — inválida como verificación de material

Se reutilizó el replay P1-bis completo retargeteado al nombre de la pista mínima
(`_tmp_e2e/v6_mini50_capture_export/mini50_retarget.acreplay`). El reloj de
repetición exige 7 sectores, por lo que se generaron 7 capturas; todas quedaron
marcadas FAIL por el auditor (`_tmp_e2e/v6_mini50_capture_export/verificacion_captura/`).

**Esta prueba NO es comparable:** el replay recorre 2,5 km y la pista mínima mide
47 m, así que las posiciones del replay no corresponden al recorrido corto. La
mediana RGB del «piso» en `sector_01_pos1554.png` fue `[31 43 39]`, frente a
`[22 29 29]` en la corrida v6 completa y `[142 137 126]` en la referencia RBR
7006 aprobada. No se puede concluir nada sobre el color real del material a
partir de esta captura.

AC cerró solo; `D:\RBR\AC_EN_USO.lock` no existe; no quedó proceso `acs.exe`.
`race.ini` personal intacto: SHA256 `B3F583A61DD2F71CD49965EF2D22CEF3864EC64770C6803C6E9815CB39618867`.

## Pendiente

- Repetir la verificación con una pista mínima **cuyo nombre y recorrido coincidan
  con un replay corto real**, o generar un replay nuevo de 50 m con perfil aislado.
- No reexportar v6 completo ni correr P1-bis hasta que la captura mínima sea válida.
- RBR 7007 sigue sin exportar; requiere autorización explícita.
- Lucy decide.
