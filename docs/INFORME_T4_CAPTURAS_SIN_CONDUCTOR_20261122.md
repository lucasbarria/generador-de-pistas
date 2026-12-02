# Informe T4 — Capturas en AC sin conductor humano (2026-11-22)

Estado: **ejecutado con resultados parciales**. Repeticiones limpias reproducidas y capturadas sin HUD; prueba de IA documentada pero **sin PASS de conducción**.

Todo el trabajo se hizo en `C:\Users\Lucas\generador-de-pistas` (nunca en `-pbr`). No se hicieron commits, push, merge, rebase, cambio de rama ni `git reset/restore/stash/clean`. No se borraron ni sobrescribieron evidencias, ZIPs, backups ni originales.

## 1. Evidencia

Raíz: `docs\evidence\stage5_bc_rio_grande\real_execution\run_20261122_T4_capturas_sin_conductor\`

- `replays\` — copias verificadas de las dos repeticiones limpias.
- `capturas\capturas_v2_replay_175909\` — 7 capturas **con HUD** (primer intento, conservadas como diagnóstico).
- `capturas\capturas_v2_replay_175909_clean\` — 7 capturas **sin HUD** (finales).
- `capturas\capturas_v2_replay_181441_clean\` — 7 capturas **sin HUD** (finales).
- `capturas\lateral_v2\` — vistas laterales del replay 175909 (`lateral_F7.png`, `lateral_F5.png`, más `lateral_F3.png` con overlay).
- `capturas\lateral_v2_181441\` — vistas laterales del replay 181441 (con notificación del SO; ver §4).
- `capturas_ai_v2\`, `capturas_ai_v3\` — capturas de estado de las pruebas de IA.
- `telemetria\` — CSVs `rg_cal_*` archivados de cada sesión.
- `logs\` — logs de teclado, foco, setup de perfil, métricas de imagen, logs finales de AC/CSP y el reporte de crash de CSP.
- `scripts\` — scripts creados para el run (foco, teclas, clic, preparación de perfil, métricas).

### 1.1 Repeticiones (originales intactos)

| Repetición | Bytes | SHA-256 | Original verificado |
|---|---:|---|---|
| `AC_221126-175909_O_ks_audi_a1s1_rio_grande_visual_v2_.acreplay` | 1.369.349 | `5A33234E9954EBD4F165EC6016E967837A364FF4B4146584A511E37AFF38159C` | `C:\Users\Lucas\Documents\Assetto Corsa\replay\temp\` — SHA idéntico |
| `AC_221126-181441_O_ks_audi_a1s1_rio_grande_visual_v2_.acreplay` | 1.125.089 | `848AB17338A2C7BE2B7704F79378AB3C12A0B7EF5BCC36F11B94EAA63BBE0DE6` | `...\session_lucas_20261122\telemetria\aislado_181300\` — SHA idéntico |

### 1.2 `race.ini` personal

Antes y después de cada preparación de perfil, y al final de T4:

`C:\Users\Lucas\Documents\Assetto Corsa\cfg\race.ini` → SHA-256 `DE8E022469C38F5803024A71EF47D9FAE363D5FD96805994254C5AA1368759C4`

Sin cambios. Todas las modificaciones fueron en el perfil aislado `C:\Users\Lucas\AppData\Local\Temp\opencode\ac_v2_profile\Documents\Assetto Corsa\cfg`, con backups automáticos en `logs\`.

## 2. Qué funcionó

1. **Perfil aislado**: `setup_isolated_profile.py --mode replay --replay <archivo> --track rio_grande_visual_v2` configuró `race.ini`/`controls.ini` del perfil aislado sin tocar el personal. `python.ini` mantuvo `[RG_CAL] ACTIVE=1` para telemetría.
2. **Lanzamiento y foco**: `launch_ac_isolated.cmd` + `focus_ac5.ps1` (adjunta al hilo en primer plano) llevaron `acs.exe` al frente de forma fiable (PMI verificado antes de enviar cualquier tecla).
3. **Ocultar HUD**: `safe_keybd_event.ps1 -Combo 'CTRL+H' -HoldMs 220` ocultó el HUD. Verificación por OCR de Tesseract: capturas pasaron de `TC FUEL RPMS GEAR Essentials KMH ...` a `TEXT_START` / `TEXT_END` vacíos.
4. **Cámara**: `safe_keybd_event.ps1 -Combo 'C'` seleccionó cámara externa. Las 7 capturas finales de cada replay no contienen texto OCR.
5. **Captura por posición**: `capture_sectors.ps1` disparó 7/7 sectores en ambos replays, con telemetría `rg_cal_*` como disparador:
   - 175909: `pos=0.1754, 0.3086, 0.4529, 0.6123, 0.7619, 0.9142, 0.9949` → `END ... captured=7/7`.
   - 181441: `pos=0.1647, 0.3221, 0.4546, 0.6236, 0.7501, 0.9091, 0.9866` → `END ... captured=7/7`.
6. **Validez de imagen**: las 16 imágenes analizadas (14 sectores + 2 laterales) tienen dimensión 1536×864, SHAs distintos y métricas de luminancia/varianza coherentes con escenas reales (por ejemplo, `lum_sd` 88,9–101,6). `logs\image_metrics_t4.csv`.
7. **Vista lateral útil**: `lateral_v2\lateral_F7.png` y `lateral_v2\lateral_F5.png` capturadas tras la vuelta con el auto detenido; OCR solo residuo `n:se`, sin HUD de AC.
8. **IA — archivos**: `ai\fast_lane.ai` existe en v2 y v3 con el mismo SHA `B7975DCA22B413FA9C6F372B6304835A9A46FE5272327EA86A86849AAD7387C7` (123.120 B). Con `CARS=1` + `CTRL+C`, AC cargó ambos tracks sin el error `invalid race configuration` y el log registró `AI SETUP FOUND` / `AI car: selecting tyres`.
9. **Aislamiento**: no se modificó la instalación de AC salvo el perfil aislado y la lectura de los tracks; no se generó, exportó ni instaló nada nuevo.

## 3. Qué no funcionó / limitaciones

1. **`SendInput` no llega a AC**: `safe_sendkey.ps1` no logró ocultar HUD con `CTRL+H`, ni crear screenshot con `F8`, ni avanzar la pantalla de briefing con `ENTER`. Se usó `keybd_event` en su lugar.
2. **Teclas ALT prohibidas**: los scripts de foco originales y `capture.ps1 -TargetPid >0` pulsan `ALT` (`keybd_event(0x12)`) y abrieron Xbox Game Bar (PID 7600). Se evitaron; se usó `-TargetPid 0` y `focus_ac5.ps1`.
3. **`CTRL+H` con `SendInput` y `H` suelto** tampoco ocultó el HUD; solo `CTRL+H` con `keybd_event` y `HoldMs=220`.
4. **IA con `CARS=3`**: CSP 0.2.1.1 rechazó la configuración con `Can't launch the race: invalid race configuration` y generó `crash_20261123_003056.report` (copiado a `logs\crash_ai_cars3_20261123_003056.report`). Se probó `CARS=1` como alternativa.
5. **IA no inició la sesión**: en v2 y v3, AC quedó en la pantalla `PRACTICE / SESSION INFORMATION / Skip`. No arrancó la telemetría (`rg_cal_*.csv` de 0 bytes). `ENTER`, `SPACE`, `ESC`, clic en `Skip` (252,351), `CTRL+O` y `CTRL+C` no la abandonaron. Por tanto **no hay evidencia de conducción IA real**.
6. **Faltan archivos de IA en ambos tracks**: `ai\pit_lane.ai` y `data\ai_hints.ini` no existen en v2 ni en v3 (confirmado en logs: `NO PIT LANE FOUND`, `Hint file ... not available`).
7. **Vistas laterales del replay 181441**: `lateral_v2_181441\*.png` contienen una notificación transitoria de Windows (`La batería se está agotando…`), que **no es HUD de AC** pero impide usarlas como capturas limpias. Se usan las del replay 175909.
8. **`lateral_v2\lateral_F3.png`** muestra overlay de cámara Chase (`Lucas Audi S 7 Chase 1 Practice ...`); no sirve como vista limpia.
9. **Verificación visual limitada**: el modelo no puede leer imágenes directamente; la comprobación se hizo con OCR + métricas de píxel, no con inspección humana.
10. **Estado V1-07 / V2-06**: siguen `PENDING`. T4 aporta capturas reales sin HUD, pero no cierra el PASS visual ni la prueba V2-06 de conducción IA.

## 4. Cierre

- Procesos `acs.exe` finalizados; sin procesos residuales al final del run.
- `race.ini` personal verificado sin cambios (SHA al inicio y al final).
- Originales de replay verificados sin cambios (SHA idénticos a las copias).
- No se modificó `docs\ESTADO_PROYECTO.md` ni `docs\ROADMAP_REALISMO.md`: V1-07 y V2-06 permanecen pendientes hasta evidencia de conducción IA y revisión visual humana.

**Conclusión T4**: reproduce y captura correctamente los dos replays limpios sin HUD; la parte de IA queda documentada como intento fallido de arranque de sesión, sin PASS. Se avisa a Lucas del fin de T4 antes de iniciar T5.
