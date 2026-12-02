# Resultado de la primera corrida P1-bis de `rio_grande_visual_v6` (23/11/2026 15:39–15:47)

Estado: **FAIL de compuertas automáticas. NO hay aprobación visual de v6.**
La aprobación la da Lucas manejando la pista, según `docs/RECHAZO_LUCAS_PISO_V5.md`.

## Qué se completó

- Export válido: `_tmp_e2e/v6_export2/rio_grande_visual_v6.zip`
  (SHA256 `715045D028020D7E81262A97D8E3E7D94D3B020946EAF804E112E3E8FABC1A34`).
- Auditoría KN5: `_tmp_e2e/v6_export2/auditoria_kn5_v6_final.json` → `v6_ok=true`,
  40 materiales `ksMultilayer_fresnel_nm`, 34 máscaras `mk_*`, 4 capas `ml_t_R/G/B/A.dds`,
  0 normales nulas en 131 mallas `SIDEVIS`.
- Instalado en carpeta nueva `D:\steam\steamapps\common\assettocorsa\content\tracks\rio_grande_visual_v6`.
- Corrida P1-bis: `tools/pipeline/runs/run_20261123_153953_976932_pipeline_rio_grande_visual_v6/`.
  Se capturaron las 9 canónicas + 1 primer plano + 2 poses comparativas (`encuadre_rbr_*`,
  `lejos_40m_*`). Ninguna captura se descartó ni se sobrescribió: las que fallaron quedaron
  con su PNG canónico y su motivo en `capturas.json`/`capturas/failed`. El pipeline **no abortó**
  y terminó con todas las compuertas reportadas.
- Hoja comparativa: `_tmp_e2e/v6_export2/contacto_v3_v5_v6_rbr.png`.
- AC cerrado, `D:\RBR\AC_EN_USO.lock` inexistente, sin proceso `acs.exe`.
  `C:\Users\Lucas\Documents\Assetto Corsa\cfg\race.ini` intacto
  (`B3F583A61DD2F71CD49965EF2D22CEF3864EC64770C6803C6E9815CB39618867` antes y después).

## Compuertas FAIL y lectura de cada una

`compuertas.json`: `capturas_validas`, `fps_sin_regresion`, `artefactos_no_regresan`.

### 1. «Bloques blancos uniformes» (10 capturas; 7/9 canónicas)

- `artefactos.json`: 7/9 imágenes con `uniform_bright_ratio` 0.050–0.158 (límite 0.04).
- Las celdas marcadas están en **y≈64–192 px de 720** (franja superior), con RGB≈235–251
  y desviación ≤6: es el **cielo**, no el piso. El reglón de carretera empieza ≈y=360.
- En la corrida v5 el cielo era levemente más azul (`≈[209,236,248]`) y no superaba el
  umbral; en esta corrida salió casi blanco (`≈[247,250,252]`). La regla actual de
  `image_audit.py` no distingue cielo de defecto.
- **No se tocó el umbral.** El defecto S2, en cambio, desapareció: el mayor cluster
  casi negro pasó de **4454 px (v5, rechazo) a 0 px (v6)** en la misma posición
  (`_tmp_e2e/v6_export2/crops_s2_v5rech_v6/metricas_s2.json`).

### 2. Regresión de FPS

- Actual: `fps_mean=361.12`, `fps_min=81.0`, 3283 muestras en **329.59 s**.
- Base v3: `fps_mean=271.82`, `fps_min=207.68`, 175 muestras en **17.39 s**.
- La media **mejoró** 32.8 %. El `fps_min` es el mínimo de ventanas de 1 s: con una
  sesión 19× más larga (12 capturas, reintentos, cambios de cámara) aparece al menos
  una ventana mala que la base corta no registró. No son mediciones comparables.
  No se cambió la regla ni se descartó el dato.

### 3. Color RGB del piso

- `_tmp_e2e/v6_export2/rgb_v6_default_crop.json` (crop por defecto 0.25–0.75 / 0.62–0.95):
  medianas 21–30 en las 7 canónicas, lejos del objetivo 138/138/132 ±8.
- Ese crop cae sobre el auto y su sombra, no sobre el ripio: en ambas versiones (v5 y v6)
  da ~20–30. En la referencia RBR 7006, en cambio, el piso medido por Lucas da ~138.
- Dentro de la imagen de AC, el ripio visible en la franja inferior da ≈[25,31,33]
  también en v5; es decir, **la calibración fotométrica contra la referencia sigue sin
  resolverse** y no puede declararse superada con estas capturas.
- Texturas embebidas: `ml_t_R.dds` mediana [164,159,148], `rs_0.dds` [82,77,66].
  No hay correspondencia directa entre esos valores y el objetivo medido en pantalla.

## Conclusión

- Lo que sí cambió respecto de v5: el piso ya no es una losa horneada de 80 m (ahora
  es multicapa tileada ≈1 m), la franja/losa negra S2 desapareció en la medición,
  y el KN5 pasa la auditoría del shader y las capas exactas.
- Lo que queda abierto: el error de medición del cielo, la comparación de FPS no
  equivalente, la calibración de color y, sobre todo, **la decisión visual de Lucas
  manejando `rio_grande_visual_v6`**.
- RBR 7007 sigue preparado pero sin exportar; requiere autorización explícita.
