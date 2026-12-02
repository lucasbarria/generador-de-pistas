# Validación P1-bis v6 en AC — pasos y evidencia

Estado: **preparado**. No declara aprobación: Lucas debe manejar y decidir.

## 1. Bundle y exportación

- `src/app.js` incluye el fix de `pvDetail()` (`mk` en ámbito de función).
- `python build.py` regeneró `index.html` → `2026.11.23+dbf6d3c`.
- Exportación real: `_tmp_e2e/v6_export2/rio_grande_visual_v6.zip`
  (SHA256 `715045D028020D7E81262A97D8E3E7D94D3B020946EAF804E112E3E8FABC1A34`).
  La corrida anterior con `2026.11.23+8951f5e` falló con `ReferenceError: mk is not defined`
  y quedó conservada en `_tmp_e2e/v6_export/console.log` como evidencia del bug.
- Auditoría KN5: `_tmp_e2e/v6_export2/auditoria_kn5_v6_final.json` → lectura completa,
  `v6_ok=true`, 40 materiales `ksMultilayer_fresnel_nm`, 34 máscaras `mk_*`,
  4 capas RGBA `ml_t_*` presentes, 0 normales nulas en 131 mallas `SIDEVIS`.
- Instalado en carpeta nueva `D:\steam\steamapps\common\assettocorsa\content\tracks\rio_grande_visual_v6`
  (sin sobrescribir nada).

## 2. Instalación y P1-bis

Tras auditar el ZIP/KN5, correr el pipeline con la pista ya instalada:

```bat
cd /d C:\Users\Lucas\generador-de-pistas
python -m tools.pipeline.run_pipeline ^
  --version rio_grande_visual_v6 ^
  --solo-prueba-capturas ^
  --track-zip <zip de _tmp_e2e\v6_export2> ^
  --base-zip docs\evidence\stage5_bc_rio_grande\real_execution\run_20261122_195319_export_visual_v3\zip\rio_grande_visual_v3.zip ^
  --before-captures tools\pipeline\runs\run_20261123_144211_881705_pipeline_rio_grande_visual_v5\capturas ^
  --perf-base docs\evidence\stage5_bc_rio_grande\real_execution\run_20261122_T6B_capturas_validas\p1bis\perf_base_v3.json ^
  --replay docs\evidence\stage5_bc_rio_grande\real_execution\run_20261122_T6B_capturas_validas\p1bis\replays\AC_v3_limpia_copia_p1bis.acreplay ^
  --old-track rio_grande_visual_v3 ^
  --csv-original docs\evidence\stage5_bc_rio_grande\real_execution\run_20261122_T6_v3_conductor\telemetria\v3_limpia_Lucas_rg_cal.csv ^
  --positions 0.1554,0.3076,0.4542,0.6156,0.759,0.9091,0.9893 ^
  --allow-camera-keys --camera-base-key F5 ^
  --primer-plano --poses-referencia --skip-control-sha ^
  --profile C:\Users\Lucas\AppData\Local\Temp\opencode\ac_v2_profile\Documents\Assetto Corsa
```

Nota `--skip-control-sha`: el `race.ini` personal tiene hoy el SHA
`B3F583A61DD2F71CD49965EF2D22CEF3864EC64770C6803C6E9815CB39618867`, distinto del
control histórico `DE8E022469C38F5803024A71EF47D9FAE363D5FD96805994254C5AA1368759C4`.
No se tocó ni se va a tocar: el flag solo evita comparar contra ese control viejo,
pero el pipeline sigue verificando que el archivo **no cambie durante la corrida**.
El hash previo quedó en `_tmp_e2e/p1bis_v6_personal_hash_before.txt`.

- 9 capturas canónicas + primer plano a 1,5 m + 2 poses comparativas
  (`encuadre_rbr_*`, `lejos_40m_*`) en la **misma** sesión de AC.
- Si una captura falla, se guarda con su nombre canónico, `.FAIL.json` y el frame
  rechazado; el pipeline sigue con los demás sectores y la compuerta reporta FAIL.

## 3. Medición y contactos

```bat
python -m tools.pipeline.road_rgb --images <capturas>\sector_01_pos1554.png <capturas>\sector_02_pos3076.png --out <eval>\rgb_v6.json
python -m tools.pipeline.crops_s2 --v3 <capturas_v5> --v4a <capturas_v6> --label-a v5 --label-b v6 --out <eval>\crops_s2_v5_v6
python -m tools.pipeline.contact_compare --item v3 <v3.png> --item v5 <v5.png> --item v6 <v6.png> --item RBR docs\evidence\captura_lucas_rbr_7006.png --out <eval>\contacto_v3_v5_v6_rbr.png
```

Objetivo RGB: mediana `138/138/132 ±8` en la franja central inferior.
Además revisar visualmente: desaparición de la losa negra/franja S2, piedras
individuales en primer plano y repetición del tile a 20–50 m.

## 4. Decisiones pendientes

1. Lucas maneja `rio_grande_visual_v6` y decide (no aprobación automática).
2. RBR 7007: solo con autorización explícita ejecutar
   `tools\rbr\ejecucion_v5\7007\CREAR_TRAMO_RBR.bat 7007`.
