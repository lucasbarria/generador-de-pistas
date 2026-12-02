# Cámaras verificadas — diagnóstico y cambio (23/11/2026)

## Causa raíz

1. **El app `rg_cam_closeup` confirmaba sin verificar.** En la corrida v10, para
   `primer_plano_sector_02_pos3076.png` escribió `ok=true`, pero el ACK dice:
   - `camera_position_requested = [393.716, 5.631, 127.185]`
   - `camera_position_actual   = [395.709, 4.639, 130.048]`
   - error Euclidean ≈ **3,60 m**.

   Es decir, `ext_setCameraPosition` fue ignorado por el administrador de cámaras
   de AC y el app lo reportó como éxito. El pipeline no rechazó ese ACK.

2. **Nunca se cambiaba el modo de cámara.** El app viejo sólo llamaba a
   `ext_setCameraPosition` / `ext_setCameraDirection`; no llamaba a
   `ext_setCurrentCamera` ni a `setCameraMode`. El perfil aislado tiene
   `[LAST_CAMERA] MODE=0` y el `controls.ini` no enlaza F5/F7
   (`ACTION_CHANGE_CAMERA.KEY=0x43` = `C`). Las teclas F7/F5 enviadas por
   `capture_ac.py` no son una prueba de que AC adoptara otro encuadre.

3. **Las comparaciones no eran del mismo instante.** La "lateral ventanilla" de
   v10 es `lateral_sector_06_pos0909.png` (t=73,147 s), mientras que la base y el
   "frente cordón" son del sector 2 (t=34,188 s). Un ahash distinto podía venir
   del paisaje, no de la cámara.

4. **La compuerta C4 no comprobaba esta historia.** Sólo contaba 9 capturas y
   comparaba ahash consecutivos con umbral 4. No exigía tres vistas, ni modo de
   cámara confirmado, ni igualdad de instante de replay.

Evidencia adicional: con el ACK viejo simulado como válido, la nueva compuerta
rechaza v10 por `ahash demasiado parecido (umbral 16): F5/base↔ras_del_cordon=10`.
Los F7 del sector 3 están aún más cerca entre sí (2–5 bits de 256).

## Cambios aplicados

| Archivo | Hash SHA-256 | Qué hace |
| --- | --- | --- |
| `tools/pipeline/ac_apps/rg_cam_views/rg_cam_views.py` (nuevo) | `F87B8A8348F01482EF316BC54E76E9D7A10AFCDBAFB6DFCE30B62D8BECD8635D` | App CSP nuevo: fija modo libre, reaplica la pose cada cuadro, mide la cámara **real antes de aplicar**, exige N cuadros estables y sólo entonces escribe `ok=true`. Incluye release explícito. |
| `tools/pipeline/closeup_app.py` | antes `78E80E1CB6135E850FEB38173A3C61064DF8DDED917126D43691C07BF7B7BE17` → ahora `BAE18C3621DDFC5402A85A5396734C33CE64A8AAB4F269635976619971ED653D` | Instala/retira `rg_cam_views` (manifiesto `cam_views_app.json`). No toca el app viejo. |
| `tools/pipeline/capture_ac.py` | antes `E789B4065652FD1A6D56FBDA9A4945F03B979E7F479BADB945411925586486D7` → ahora `650B1192CF920A6330C4C9C3128D1F011DCDF94540CE53CDD3560652671740DF` | Modo `--vistas-camara`: 7 sectores + ventanilla + cordón, todos en el mismo `replay_time_s` del sector 2; dispara/verifica/libera el app; registra `view_camera` y `replay.view`. |
| `tools/pipeline/gates.py` | antes `25170B93044E255E505F397C9E878F128265D6673EB2D998B34633B3657F18F6` → ahora `6C26972A48012254FC354B4B2B267E804C580D8A9404914F08AB3FEA5456E4CC` | Nueva compuerta `vistas_tres_distintas`: exige base/ventanilla/cordón, mismo instante, ACK real y ahash pairwise ≥ 16/256. |
| `tools/pipeline/run_pipeline.py` | antes `2D3F3996DF9B09BFA876334C681D86FCDF022D678644181794AF3E3D451D4535` → ahora `4FCA5CCA583B54B9D630E7FF14BF4BA87D5E90B7C74879DBA06F973E7D76CBF1` | Nuevo flag `--vistas-camara` (`--primer-plano` queda como alias), instala el app y pasa `require_views=True` a C4. |
| `tools/pipeline/verify_views.py` (nuevo) | `3000DB62BCCE89091948269EB9AC700B32933E462A123B53F197CE9321E6701C` | Verificación C4 de una corrida sin abrir AC. |
| `tests/pipeline/test_cam_views.py` (nuevo) | `8276EE7449C8EC4479916D4D6EC4E2422BEFDA8749A082296B57E74810A3E891` | 9 tests: plan, geometría del app, gate PASS/FAIL, falso ACK e instante distinto. |
| `_descartados/rg_cam_closeup_original_1E3C4600.py` (copia) | `1E3C46007E355A8DE96C7712A50F50840888636FC676E77FC536C0FA2B91237B` | Copia de seguridad del app original. El original en `ac_apps/rg_cam_closeup/` sigue con el **mismo hash**; no se sobrescribió nada. |

Archivos NO modificados: `src/`, `config/`, `docs/evidence/`, `build.py`, `index.html`,
`_tmp_e2e/v10_export`, ZIP/pistas instaladas, corridas anteriores. No se hicieron
operaciones git.

## Comando para la próxima corrida (NO ejecutado por este agente)

Reutiliza los mismos archivos de entrada de v10, pero **cambia la versión** para
no sobrescribir la corrida anterior:

```powershell
python -m tools.pipeline.run_pipeline `
  --version rio_grande_visual_11 `
  --solo-prueba-capturas `
  --profile "C:\Users\Lucas\AppData\Local\Temp\opencode\ac_v2_profile\Documents\Assetto Corsa" `
  --track-zip _tmp_e2e\v10_export\rio_grande_visual_10.zip `
  --old-track rio_grande_visual_v3 `
  --replay "docs\evidence\stage5_bc_rio_grande\real_execution\run_20261122_T6B_capturas_validas\p1bis\replays\AC_v3_limpia_copia_p1bis.acreplay" `
  --csv-original "docs\evidence\stage5_bc_rio_grande\real_execution\run_20261122_T6_v3_conductor\telemetria\v3_limpia_Lucas_rg_cal.csv" `
  --camera-base-key F5 --camera-mode 0 --lead-s 0.25 --tol-time-s 0.8 `
  --skip-control-sha --vistas-camara
```

Notas:
- **No hace falta** `--allow-camera-keys` ni `--poses-referencia` en este modo.
- `--primer-plano` solo también habilita el modo verificado (alias retrocompatible).
- Si se quiere SKIP de `fps_sin_regresion` / `artefactos_no_regresan` (como es
  habitual con `--solo-prueba-capturas`), añadir `--allow-missing-optional`. Sin
  ese flag esas dos compuertas seguirán en FAIL, como en v10; la de vistas se
  evalúa igualmente.
- Si CSP no puede poner la cámara libre (`ALLOW_FREE_CAMERA=0` en
  `system\cfg\assetto_corsa.ini`), el app escribirá `ok=false` con el error
  medido y la corrida fallará temprano con un motivo accionable. No se modificó
  esa configuración global.

## Verificación realizada SIN AC/Chrome

```
python -m unittest discover -s tests/pipeline -v
→ Ran 60 tests ... OK

python -m tools.pipeline.verify_views --run-dir tools\pipeline\runs\run_20261123_210901_843420_pipeline_rio_grande_visual_10 --legacy
→ status FAIL: las tres vistas no son del mismo instante (34.188 / 73.147 / 34.188)
```

Con el mismo conjunto forzado a un instante común y un ACK optimista como el
viejo, la compuerta también FALLA: `base↔cordón=10` (< 16). Por tanto la corrida
v10 queda rechazada por la compuerta nueva antes de cualquier revisión visual.

## Hashes de evidencia v10 (sin modificar)

| Imagen | SHA-256 | ahash (256 bits) |
| --- | --- | --- |
| `sector_02_pos3076.png` (base) | `4EA769B2DE59F17722088F62F35A3867B8249B675D0C03D3DBA9D51B8CF4F5F5` | `1111…1111001111111100110000011111…` (ver `capturas.json`) |
| `primer_plano_sector_02_pos3076.png` (cordón v10) | `1FBC94536A98051D477E799775DA3BED211E7C45FA0BC6535FCF0F59347573D5` | distancia a base = **10** |
| `lateral_sector_06_pos0909.png` (ventanilla v10) | `AB7C5F3081A97CC8A933BF6AC4E62CF18C548B7AC572CDED61D3986D73432344` | distancia a base = 57; a cordón = 51 |
| `lateral_sector_03_pos0454.png` (F7 v10) | `070C9C799190236854830F96CBB651C608CD0EC0FE024857ACD20D461BFE4A4D` | distancia a `encuadre_rbr` = 3; a `lejos_40m` = 5 |

Los ahash completos están en los JSON de cada captura y en
`tools/pipeline/runs/.../capturas/capturas.json`; no se reescribieron.
