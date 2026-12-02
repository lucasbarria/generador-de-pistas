# v8b — calibración de brillo al sol (sin reexportar)

Referencia aprobada por Lucas (`docs/evidence/captura_lucas_rbr_7006.png`), ROI central de calzada:
**mediana RGB `[141, 135, 125]`, luminancia Y≈136**. La captura de AC se mide en dos ROI de calzada
(`x=2–18 %` e `x=78–96 %`, `y=78–97 %`) con `_tmp_e2e/compare_v8b.py`.

Todas las iteraciones usaron la **misma** corrida corta P1-bis, F5, replay de siempre y perfil aislado;
no se reexportó el ZIP. Cada corrida dejó su directorio propio en `tools/pipeline/runs/`.

| Prueba | `ksAmbient` | `ksDiffuse` | Albedo | S1 izq. Y | S1 der. Y | Observación |
|---|---:|---:|---|---:|---:|---|
| v8b original | 0.26 | 0.40 | foto RBR sin cambios | 234 | 242 | camino casi blanco |
| alpha DXT5 → 255 | 0.26 | 0.40 | RGB intacto | 232 | 241 | el alpha **no** es la causa; KN5 restaurado |
| calibración 1 | 0.15 | 0.23 | foto RBR | 202 | 219 | sigue claro |
| calibración 2 | 0.05 | 0.08 | foto RBR | 125 | 142 | brillo correcto, pero sombras casi negras (clusters de 20–40 k px) y toast en C3 |
| calibración 3 | 0.15 | 0.04 | foto RBR | — | — | AC no abrió ventana; sin capturas |
| albedo 0.60 | 0.26 | 0.40 | foto RBR con endpoints DXT5 ×0,60 | 205 | 220 | C3 PASS, 0 fallos; aún claro |
| albedo 0.30 | 0.26 | 0.40 | foto RBR con endpoints DXT5 ×0,30 | 161 | 181 | S2 izq. 135 y S6 izq. 145 (en rango); reaparecen clusters negros pequeños |
| albedo 0.20 + amb 0.40 | 0.40 | 0.40 | foto RBR con endpoints DXT5 ×0,20 | 125 | 155 | C3 FAIL: bloques blancos uniformes; S5 izq. Y=17 |

## Corrección v9 (según Lucas, 19:15)

- ×0,30 dejó el camino **gris liso como asfalto, sin grano**; ×0,60 era demasiado claro. El
  tonemapping de AC no es lineal: se fija **×0,44 con contraste local 1,45 alrededor de 160**
  (mismasiendas piedras claras/oscuras) y se mantienen `ksAmbient=0.26` / `ksDiffuse=0.4`.
- La banquina salía blanca porque `sb_*` se exportaba con ganancia 0,86. En modo `photo`
  **todos los materiales de suelo** (calzada, banquina, cordón, cuneta) pasan por la misma
  curva `SOIL_GRADE` (`src/app.js`).
- Cielo y campo lavados: el perfil aislado tenía `exposure.ini VALUE=1`, `FILTER=default`,
  glare/rayos/shimmer activos, igual que el perfil personal. Se ajusta **solo el perfil
  aislado** a `VALUE=0,85`, `FILTER=default_dark`, glare/rayos/shimmer en 0; backup en
  `_tmp_e2e/profile_pp_backup/`. El `race.ini` personal no se toca.
- S2: la transición de `paintSideBands` pasa de 0,30 m a ~1 m con borde ruidoso, grano fino
  (celda 0,26 m) y ganancia de contraste reducida al 22 % en el borde; se funde con el tono de
  `det_ripio_T.dds`, no con un color medio.

## Diagnóstico

Bajar `ksDiffuse` a 0,04–0,08 hace que el ripio al sol cuadre, pero **apaga el relieve**: la luz directa
deja de modelar las piedras y las sombras del auto se vuelven clusters casi negros. Por indicación de
Claude/Lucas se cambia el enfoque: mantener los materiales en los valores históricos y **oscurecer el
albedo de la foto al exportar** (ganancia 0,55–0,65), que es lo que ocurre físicamente en RBR.

Experimento sin reexportar: `_tmp_e2e/patch_rs_albedo.py` escala los endpoints RGB565 de los bloques
DXT5 (incluidos mips) de las 34 texturas `rs_*` del KN5 instalado, sin tocar índices ni alpha; la
mediana de `rs_0.dds` pasa de `[164,159,148]` a `[98,95,90]`. Backup original intacto en
`_tmp_e2e/v8b_installed_kn5_original.kn5`.

## Hallazgo S2

La franja blanco/negro del costado derecho no es una textura con rayas: es el límite entre
`SIDEVIS_R_7` (`sb_R_7.dds`, mediana `[74,77,41]`) y la calzada `rs_9`/`rs_10` (`rs_*.dds` = foto RBR).
Detalle, rangos y experimentos descartados en `docs/S2_FRANJA_IDENTIFICACION.md`.
La Tarea F (subagente de cunetas) incluye corregir esa transición.

## Fallos de exportación v9 (diagnosticados, no ocultos)

`v9_export`, `v9b_export` y `v9c_export` fallaron con `runExportZip no dejó el blob`.
Se amplió el mensaje de `tools/pipeline/chrome_export.js` para incluir el log de la app
(`v9d_export`): causa real `Cannot read properties of undefined (reading '__dxt')`.
El detalle F2 del subagente creaba mallas de colisión con material `STONYL`, que no
existe en `TEX`; se cambió a `stone` (`ditchwall` se conserva donde corresponde) en
`src/core.js` y se agregó una compuerta en `tests/tarea_f_perfil.test.js`.
`v9e_export` falló con `Cannot read properties of undefined (reading 'side')`: la malla
física del detalle F2 se llamaba `…ditchwall` (minúsculas) y `surfDef()` no reconoce esa
clave de superficie. Se renombró a `…DITCH` en `src/core.js` (manteniendo el material de
textura `ditchwall`), se agregó un aviso visible en `surfacesIni` y una compuerta en el
test. Los ZIP fallidos (`v9_export` … `v9e_export`) se movieron a `_tmp_e2e/_descartados/`,
sin borrar nada; el válido sigue en `_tmp_e2e/v9f_export` y es la única base de v10.

## Pendiente

1. ~~Auditar el KN5 de `v9e_export`~~ — hecho sobre el export válido `v9f_export`
   (`_tmp_e2e/v9f_export/auditoria_v9_v9f_export.json`, veredicto `true`).
2. ~~Instalar `rio_grande_visual_v9` y hacer una sola corrida corta F5 con aviso de 3 minutos~~ —
   hecho; Lucas manejó v9 y **no lo aprobó** (`docs/RECHAZO_LUCAS_V9.md`). v10 conserva su grano/tono/piedras.
3. Pendiente real: comparar las capturas de v10 contra RBR 7006 y las fotos de Lucas antes de entregársela.
