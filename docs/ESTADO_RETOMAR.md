# Estado para retomar — 23/11/2026 ~02:35 (histórico) · actualizado ~11:35

> Lucas autorizó apagar la PC. **No se corrigió nada tras la auditoría de Claude.**
> Todo lo que sigue es estado, evidencia y orden de retoma. Sin commit, push, merge,
> rebase, cambio de rama ni `git reset/restore/stash/clean`.

## ACTUALIZACIÓN 23/11 ~11:35 (sesión de corrección v4b)

- **v4a sigue RECHAZADA; no se sobrescribe.** Causa raíz confirmada: albedos
  “v4a” eran copias byte-idénticas de v3 y el parche S2 duplicaba columnas
  (`12.155` normales nulos). Corregido en `src/core.js` (`PAD_W = 0.12`,
  extrapolación) + aserción pre-export de normales en `src/app.js`.
- **Detector S2 definitivo implementado** en `tools/pipeline/image_audit.py`:
  luminancia `< 0.06`, componente 4-conectado `> 500 px`, ROI `x≥0.73`,
  `0.60≤y≤0.92`. Con él **v3 FAIL (9197 px)** y **v4a FAIL (3712 px)**.
  Recortes/contacto para revisión visual:
  `docs/evidence/stage5_bc_rio_grande/real_execution/s2_contacto_v3_v4a/`.
- **Piloto 4 de texturas APROBADO visualmente por Claude**
  (`docs/texturas/REVISION_CLAUDE_PILOTO4.md`). Maestros conectados al preset
  como `rg_*_v4b.png` (6 archivos nuevos, sin tocar los v4a); manifiesto con
  hashes en `docs/evidence/v4b_texturas_instaladas.json`. `SRC.road` revertido a
  `['det_road', ...]` (se quitó el `det_road_detail` de bajo contraste).
- **Tests en verde:** `node --test tests` 119/119; `python -m unittest discover
  -s tests/pipeline` 46/46.
- **Exportación v4b: hubo un build stale y se corrigió.** `index.html` es un
  bundle que genera `build.py`; el primer export usó el build viejo y salió con
  las mismas 12155 normales nulas de v4a. Se ejecutó `python build.py`
  (`2026.11.23+626fa50`), el export defectuoso se movió a
  `_descartados/run_20261123_v4b_export_stale_build_viejo/` y se reexportó.
  **Verificación del KN5 nuevo** (`run_20261123_v4b_export/verificacion_texturas_kn5.json`):
  `SIDEVIS` 131 mallas con **0 normales nulas**; **92/92 texturas clave**
  (`rs_*`, `sb_R_*`, `sb_L_*`, `ditchbot/ditchwall`, `ml_det_*`) con hash
  **distinto de v3** (0 copias). Geometría/superficies/IA idénticas a v3
  (`verificacion_zip.json`, `changed_vs_base=[]`). ZIP sha256
  `EB859686006077B03AF87F5615C663B605A4E6B43CCF4DE266520518EAB50BFD`.
- **Instalado en** `content/tracks/rio_grande_visual_v4b` (carpeta nueva,
  `overwrote=false`; v4a rechazada intacta). P1-bis contra v4b **falló**: el
  nombre de pista en el `.acreplay` es de longitud fija y `rio_grande_visual_v4b`
  tiene 21 bytes (v3 tiene 20). **No se parcheó el binario del replay** (decisión
  de Claude): se reempaquetó el mismo ZIP verificado como carpeta nueva de
  20 bytes `rio_grande_visual_v5` con `tools/pipeline/renombrar_track_zip.py`
  (solo cambian carpeta/nombre KN5/`ui_track.json.name`; KN5 byte-idéntico,
  sha `0a8bce96…`; ZIP v5 sha `7087412974BDE701A633CB2ED5B60B2DABD080E316D55D2838CFE4A2FBA99440`).
  Instalado en `content/tracks/rio_grande_visual_v5` (`overwrote=false`).
  **P1-bis en curso contra v5** con `--primer-plano --before-captures
  --perf-base --allow-camera-keys`, cámara F5, mismo replay v3 retargetado,
  sin `--allow-missing-optional`. De aquí en adelante: nombres de pista de
  20 bytes (v5, v6, …). La aceptación visual sigue pendiente de revisión en AC;
  no se declara aprobado por métricas.
- **Bug del primer plano corregido**: el primer intento v5 abortó con
  `No se encontró RG_CAM_CLOSEUP.ACTIVE` porque `ensure_ini_section` creaba la
  sección vacía en `python.ini` y `ini_set` solo reemplaza claves existentes.
  Fix: `ini_set_or_add` en `tools/pipeline/common.py` (crea sección+clave si
  faltan), usado por `session_profile.prepare_profile`; test de regresión en
  `tests/pipeline/test_ac_lock.py`. Tests 47/47 OK. El intento fallido quedó en
  `runs/run_20261123_115406_767969_pipeline_rio_grande_visual_v5/` (app efímera
  retirada y perfil restaurado por el `finally`; AC nunca se lanzó).
- **Bloqueo ambiental (Steam)**: el segundo intento v5
  (`runs/run_20261123_115828_311090…`) lanzó AC (pid 9652) pero `acs.exe` murió
  en ~1–4 s con **exit code 53**, antes de crear ventana. Diagnóstico
  (`_tmp_e2e/diag_ac_launch.py` → `_tmp_e2e/ac_launch_diag.json`, lock propio
  adquirido/liberado, sin teclas): mismo exit 53. Causa: **Steam no está
  logueado** — `D:\steam\logs\console_log.txt` muestra cliente reiniciado
  11:58:32 y `LogonFailure No Connection` repetido; `connection_log.txt` con
  `[U:1:0]` (sin cuenta). La red funciona (pings a CM OK). Las corridas
  exitosas de la madrugada (01:57–02:24) tenían Steam conectado. **Requiere a
  Lucas**: iniciar sesión en Steam (o modo offline estable). No se reintenta en
  bucle. Al resolverlo, relanzar el mismo comando P1-bis v5 (todo lo demás ya
  está verificado e instalado).
- **UI D1+D2 entregadas** (solo lectura): `docs/ui/INVENTARIO_UI.md`,
  `docs/ui/inventario_ui.csv`, `docs/ui/medicion_base.json`,
  `tools/ui_perf/medir.js`. FPS del visor quedó `NO_MEDIDO` (hook de
  `WebGLRenderer.render` falló); rAF 56.45. **D3/D4 no se ejecutan**; la propuesta
  la decide Lucas.
- **RBR sigue en pausa.** `race.ini` personal intacto (SHA de control arriba).

## 0. Comprobación inmediata antes del apagado

| Item | Resultado verificado |
|---|---|
| Subagentes | **Ninguno activo.** Los dos agentes de texturas (piloto 3 y piloto 4) terminaron y dejaron informe; no hay llamadas en segundo plano pendientes en esta sesión. No fue necesario interrumpir ningún trabajo a mitad de camino. |
| Procesos de trabajo | Sin `acs.exe`, sin Blender, sin `node` de build, sin generadores de texturas. Se encontró y detuvo un `python -m http.server 8794 --bind 127.0.0.1 --directory C:\Users\Lucas\generador-de-pistas` huérfano (PID 16732) del intento RBR; era proceso propio del repositorio. |
| AC / lock | `acs.exe = 0`; `tools\pipeline\AC_EN_USO.lock` **no existe**. |
| `race.ini` personal | SHA256 `DE8E022469C38F5803024A71EF47D9FAE363D5FD96805994254C5AA1368759C4` (intacto). |
| Perfil aislado | `C:\Users\Lucas\AppData\Local\Temp\opencode\ac_v2_profile\Documents\Assetto Corsa` sin sesión abierta. |
| Rama / Git | `integration/phase-2-final`, sin commits nuevos; todos los cambios siguen sin commitear (`git status --short` con `M`/`??`). |
| Último comando de auditoría | `git log -1` = `601473e Integrate geographic and PBR Phase 2.1 improvements`. |

---

## 1. Estado real de cada tarea

| Tarea | Estado real | Detalle |
|---|---|---|
| P1-bis v2 vs v3 | **Completado y válido** | Misma repetición/cámara, 9/9 capturas por versión, OCR limpio, `overlaps []`. `mae_rgb 10.0288`, `frac_cambiada 0.1595`. S6 quedó corregido; **S2 quedó sin corregir**. |
| v4a — generación/exportación | **Completada técnicamente, RECHAZADA visualmente** | ZIP exportado por la app, geometría idéntica, instalado solo en `D:\steam\steamapps\common\assettocorsa\content\tracks\rio_grande_visual_v4`. Claude comparó recortes S1/S2/S6 a resolución completa y rechazó el piso y S2. |
| v4a — capturas A/B | **Completas pero no aceptables como evidencia de calidad** | 9/9 OCR limpias, `pos` ±0.005, `overlaps []`, 7/7 compuertas PASS reales, FPS media 345.09 / mín 223.0, artefactos 0/9, `ab_contacto.png`. Sirven como evidencia de ejecución, **no de aprobación visual**: el piso es más claro/liso/borroso que v3 y las manchas negras de S2 siguen. |
| Causa raíz S2 | **Abierta** | El cambio en `src/core.js` (SIDEVIS/padding) no eliminó la franja negra con manchas blancas en el render. Hipótesis a verificar en `src/`: alfa del DDS, UV fuera de rango, normales invertidas, z-fighting o material sin textura en la cuneta/talud S2. |
| Detector de negro S2 / umbral | **INVALIDADO por la auditoría** | Se había bajado `black_cluster_lum_max` de `0.10` a `0.03` en `tools/pipeline/image_audit.py` y se había escrito `calibracion_detector_negro_S2.json`. Claude lo rechaza explícitamente: **el umbral no se ajusta para aprobar al candidato**. Ese JSON es evidencia de calibración inválida, no de aceptación. La regla a implementar es por defecto visible: **cualquier franja con >500 px casi negros contiguos fuera de la máscara auto/sombra = FAIL**, validando que FALLA en v3 y en la v4a rechazada; no usar MAE como criterio. |
| Ocultamiento de barra de replay | **Aprobado por la auditoría; conservar** | `hide_replay_bar()` en `win32_window.py` y su uso en `capture_ac.py` mueven el puntero arriba del área cliente. No debilita el OCR. |
| Frames rechazados | **Aprobado por la auditoría; conservar** | Se conservan como `*.rechazado_intentoN.png` y se excluyen del conteo de capturas válidas en `artifacts.py`. |
| Test de calibración S2 | **A revisar/reescribir** | `tests/pipeline/test_c4.py::test_calibracion_detector_negro_s2_falla_v3_y_pasa_v4a` está basado en el criterio inválido; reemplazarlo por el criterio de defecto visible (>500 px contiguos). |
| Texturas — piloto 3 | **Terminado, `PENDIENTE_REVISION`** | Detectores FAIL(v2)/PASS(v3) y 3x3 listos. Pending de revisión visual humana. No declarar aprobado. |
| Texturas — piloto 4 | **G0–G3 PASS, `PENDIENTE_REVISION` visual** | Corregidos pedregoso este, compactado oeste v4b, cuneta S6 y variantes 2; coirón v4 procedural con Blender 5.3 solo para vegetación. El agente no puede ver imágenes: falta revisión humana de las hojas de contacto y validación en AC. |
| RBR | **En pausa** | No se descargó ni instaló nada; `D:\RBR\Maps` intacto; servidor local detenido. Esperar a que Lucas avise que puede probar. |
| Manejo con IA real (C2b) | **Pendiente** | No iniciado en esta etapa. |

---

## 2. Rutas de evidencia

### Auditoría y decisión
- `docs\AUDITORIA_V4A_20261123_0230.md` — **fuente de verdad del rechazo y de los pendientes**.
- `docs\AUDITORIA_20261123_0125.md` — auditoría previa que fijó el orden de prioridades.
- `docs\pipeline\V4_PLAN.md` — plan v4a/v4b; contiene el aviso de v4a "completo", **ya supersedido por el rechazo visual**.
- `docs\pipeline\COMPUERTAS_V4A.md` — compuertas previstas.
- `docs\pipeline\RBR_FALTANTES.md` — estado de RBR en pausa.

### Pipeline y A/B
- Corrida v4a ejecutada: `tools\pipeline\runs\run_20261123_022130_816978_pipeline_rio_grande_visual_v4\`
  - `pipeline_result.json`, `compuertas.json`, `informe_rio_grande_visual_v4.md`
  - `capturas\capturas.json`, `capturas\capture_log.jsonl`
  - `artefactos.json`, `perf_medido.json`, `hoja_contacto.png`, `ab_contacto.png`
  - `plan.json` — argumentos exactos de la corrida; reutilizar con la nueva versión/carpeta.
- Corridas fallidas previas (conservadas): `run_20261123_015724_121320_*`, `run_20261123_020228_492815_*`, `run_20261123_020643_934915_*`, `run_20261123_021237_966150_*` (barra de replay / detector viejo).
- Base P1-bis v3: `tools\pipeline\runs\run_20261123_010551_994283_pipeline_rio_grande_visual_v3\capturas\`
- Informe P1-bis: `docs\evidence\stage5_bc_rio_grande\real_execution\run_20261122_T6B_capturas_validas\p1bis\INFORME_P1BIS_20261123.md`
- Replay aprobado: `...\p1bis\replays\AC_v3_limpia_copia_p1bis.acreplay` (SHA `553DCB993F552CCB2760C5BEAF84D7D3295661B961372669EA02E151CAA0349E`).
- Base FPS: `...\p1bis\perf_base_v3.json` (media 271.82 / mín 207.68).
- Calibración **inválida** a reemplazar: `...\p1bis\calibracion_detector_negro_S2.json`.

### ZIP / geometría / instalación
- ZIP v4a: `docs\evidence\stage5_bc_rio_grande\real_execution\run_20261123_v4a_export_v2\rio_grande_visual_v4.zip`
- Geometría: `...\run_20261123_v4a_export_v2\reverificacion_geometria\verificacion_zip.json`
- Instalado (rechazado): `D:\steam\steamapps\common\assettocorsa\content\tracks\rio_grande_visual_v4`

### Código tocado en esta sesión
- `src\core.js`, `src\app.js`, `src\editor3d.js` — S2 SIDEVIS y roles de texturas v4a.
- `presets\pisos\ripio_rio_grande\preset.json` y `texturas\rg_*_v4a.png`.
- `tools\pipeline\win32_window.py`, `capture_ac.py`, `artifacts.py`, `image_audit.py`, `export_app.py`, `verify_zip.py`.
- `tests\pipeline\test_c3.py`, `test_c4.py`, `test_replay_clock.py`, `tests\pbr_materials.test.js`, `tests\pipeline\test_c1.py`.
- Últimos tests conocidos: `python -m unittest discover -s tests/pipeline` 44/44 OK; `node --test tests` OK.

### Texturas
- Piloto 3: `docs\texturas\INFORME_PILOTO_V3.md`, `docs\texturas\MANIFIESTO_PILOTO_V3g.json`,
  `docs\texturas\RESULTADO_DETECTOR_REPETICION.json`, `docs\texturas\contact_sheets\contact_v3_*.png`,
  `assets_fuente\texturas_fotos\sets_pbr\`.
- Piloto 4: `docs\texturas\20261123_piloto4\REPORTE_PILOTO_V4.md`,
  `COMPUERTAS_PILOTO_V4_FINAL.json`, `MANIFIESTO_PILOTO_V4_FINAL.json`,
  `docs\texturas\20261123_piloto4\contact_sheets\`,
  `assets_fuente\texturas_fotos\20261123_piloto4\sets_pbr\`, `...\sets_pbr_v4b\`,
  `...\atlas\coiron_procedural_v4\`.

---

## 3. Pendientes, en el orden de la auditoría de Claude

1. **Arreglar v4a según la auditoría.** Instalar la corrección como carpeta nueva `rio_grande_visual_v4b` (preferible); solo reemplazar `rio_grande_visual_v4` si se conserva backup. Dentro de este punto:
   - Verificar en orden: (a) KN5 referencia la textura nueva y hash contra `piso_ripio_compactado_oeste_v3_albedo`; (b) escala UV/texel (objetivo ≤1 cm/px + detail); (c) sobreexposición del material / tinte P2 / conversión DDS sRGB; (d) `useDetail` / `detailUVMultiplier` activos.
   - Captura adicional de **primer plano a 1,5 m del suelo** con cámara libre fija, además de las 9 de siempre.
   - S2: encontrar la causa raíz en `src/` y eliminar la franja negra **visible**; documentar causa y evidencia.
   - Dejar sin efecto el umbral `0.03` y su test; implementar la regla de >500 px contiguos casi negros fuera de máscara auto/sombra, con FAIL demostrado en v3 y en la v4a rechazada.
   - Criterio de aceptación: piedras individuales nítidas en el primer plano, gris medio coherente con P2 (mediana ≈ RGB 138/138/132), S2 sin franja negra **a ojo**, y el resto de compuertas igual que ahora.
2. **v4b:** pasto/GrassFX/coirón, bordes orgánicos, objetos rurales, microrelieve. Solo después de que v4a pase la revisión visual.
3. **Texturas:** rehacer ripio pedregoso este sin celular; corregir parche pegado en cuneta S6 v3 y costuras de variantes 2; coirón con más color. Revisión humana de las hojas de contacto sigue pendiente antes de integrar.
4. **RBR:** en pausa hasta que Lucas avise.
5. **Manejo con IA real (C2b).**
6. No usar `mae_rgb 10.1` como criterio de calidad; es solo diagnóstico de cambio.

---

## 4. Cómo retomar la sesión

1. Abrir el repositorio **`C:\Users\Lucas\generador-de-pistas`** (no el `-pbr`). Rama actual `integration/phase-2-final`; **no hacer commit, push, merge, rebase ni cambio de rama**. No borrar ni sobrescribir evidencia, ZIPs, backups ni grabaciones; lo descartado va a `_descartados\`.
2. Leer en este orden: `docs\AUDITORIA_V4A_20261123_0230.md` → este archivo → `docs\pipeline\V4_PLAN.md`.
3. Comprobar el entorno antes de tocar nada: `acs.exe = 0`, sin `AC_EN_USO.lock`, SHA del `race.ini` personal igual al control, y que no queden procesos propios (`http.server`, Blender, generadores). Si AC va a usarse, usar solo el perfil aislado y el lock del pipeline; **nunca robar foco ni enviar teclas mientras Lucas use AC/RBR**.
4. Confirmar por separado la revisión visual humana pendiente de las hojas de contacto de texturas; pilotos 3/4 no están aprobados para integración.
5. Empezar por el pendiente 1. El punto de partida técnico es `tools\pipeline\runs\run_20261123_022130_816978_pipeline_rio_grande_visual_v4\plan.json`, cambiando versión/carpeta a `rio_grande_visual_v4b`. Mantener el método P1-bis: mismo replay retargetado, reloj de repetición, cámara F5, 7 posiciones, laterales S3 F7 y S6 F5, `--before-captures` con la base v3, `--perf-base` real y **sin** `--allow-missing-optional`.
6. Solo declarar v4a terminado cuando: primer plano muestre piedras nítidas, P2/mediana ≈ RGB 138, S2 sin franja negra a ojo, 9/9 capturas OCR limpias, `overlaps []`, geometría idéntica y 7/7 compuertas PASS reales. Después avisar a Lucas y recién entonces pasar a v4b.
7. RBR sigue en pausa; no reanudar sin autorización explícita.
