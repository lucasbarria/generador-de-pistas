# Tarea G — Perfiles de render por destino: resultado (2026-11-23)

Pedido: separar **material** de **iluminacion**, con perfil automatico segun destino (ZIP AC / paquete RBR),
ajustable por el usuario sin reexportar el KN5, y calibrable por biseccion. Implementado sin tocar
`src/app.js` ni ningun archivo prohibido: v10 sigue exportandose en paralelo.

## 1. Estado de las compuertas

| Compuerta | Estado | Evidencia |
| --- | --- | --- |
| G1 materiales neutros + albedo de referencia por clase | Listo | `assets_fuente/**/ficha.json` con 11 clases declaradas; medidas reales donde existe foto, `pendiente_de_medicion` donde no. |
| G2 perfiles por destino, seleccion automatica | Listo (piezas) | `config/render/ac.json`, `config/render/rbr.json`; API `RenderProfiles.get/resolve/albedo/kn5Props`. El cableo final en `app.js` lo aplica el integrador (ver `_tmp_e2e/tarea_g_integration.md`). |
| G3 overrides como diferencia + panel | Listo | `renderOverrides` global / por clase / por tramo; panel `Luz y color` en `src/template.html`; boton `Restaurar perfil`. |
| G4 ext_config adicional sin reexportar | Listo | `RenderProfiles.extConfig()` + `lightOnlyZip()` (ZIP con un unico entry `content/tracks/<slug>/extension/ext_config.ini`). Sin duplicar `[GRASS_FX]`, `[Material_DistantGeometry]`, `[LIGHTING]`. |
| G5 calibracion por biseccion | Listo | `tools/pipeline/calibrar_render.py --destino ac|rbr`, `--simular/--dry-run`, `--mediciones`, `--salida`. No lanza juegos. |
| Tests | 6/6 en verde | `node --test tests/tarea_g_render.test.js`. |

## 2. Valores iniciales (v9 aprobado, no negociables)

### Assetto Corsa (`config/render/ac.json`)

- Calzada / materiales `rs_*`: `albedoGain 0.44`, `contrast 1.45`, `pivot 160`, `tint [1,1,1]`.
- `ksAmbient 0.26`, `ksDiffuse 0.40`, `ksSpecular 0.04`, `ksSpecularEXP 12`.
- Foto: `assets_fuente/texturas_rbr/det_ripio_T.dds` SHA256
  `bd2c834ffd63819d9478aff1fe92713186ddbf091ad47bdce72870847dc0d190`.
  Mediana original `[164,159,148]` -> exportada `[73,70,62]`; 34/34 `rs_*` byte-identicos a la curva.
- Shader aprobado declarado: `ksMultilayer_fresnel_nm`.
- Global: `exposure 0.74` (antes 0.85), perfil aislado de capturas, backup
  `exposure.ini.20261123_v10.bak`. Nunca escribir en `race.ini` ni `controls.ini` personales.
- Restricciones del perfil: `ksDiffuseMin 0.3`, `toleranciaLuminancia 8`.

Nota de contradiccion documental: `_tmp_e2e/audit_v9.py` registra `ksPerPixel` para el export en modo
`photo`. Prevalece el valor aprobado declarado por Lucas (`ksMultilayer_fresnel_nm`) como dato del perfil,
pero **no se cambia ningun shader** en este trabajo: se conserva el comportamiento del export validado
hasta que se revalide explicitamente.

### Richard Burns Rally (`config/render/rbr.json`)

- Referencia aprobada track 7006, ROI mediana `[141,135,125]`, `Y ~= 136`.
- Todas las clases: `albedoGain 1`, `contrast 1`, `pivot 128`, `tint [1,1,1]`: **sin gain extra**.
  El exportador RBR ya aplica su propio albedo/horneado; `extConfig('rbr')` devuelve cadena vacia.
- `factor_juego_simulado 0.854` solo alimenta la curva sintetica del `--simular`; NO es una captura.

### Clases y default

Clases requeridas: `calzada`, `banquina`, `cordon`, `cuneta`, `talud`, `pasto`, `campo_lejano`,
`objeto_madera`, `objeto_metal`, `vegetation`, `wet`. Cada perfil trae un objeto `default` completo y
documentado: cualquier material sin entrada explicita ni patron en `materialMap` cae a ese `default`.
No hay numeros de iluminacion escondidos en `src/*.js` (los unicos literales del modulo son identidades
neutras de override: `1` para factores, `0` para deltas).

## 3. API de `src/render_profiles.js`

| Funcion | Uso |
| --- | --- |
| `get(destino)` / `setProfiles({ac,rbr})` | Perfil incrustado; `get` lanza error visible si falta. |
| `setActive(destino)` / `getActive()` | selector AC/RBR del panel. |
| `resolve(clase, overrides?, destino?, opts?)` | perfil + diff. `opts.tramo` aplica override local. |
| `albedoGain(clase, destino?)` | ganancia efectiva (perfil x brightness). |
| `kn5Props(clase, destino?)` | `{ksAmbient, ksDiffuse, ksSpecular, ksSpecularEXP}`. |
| `albedo(clase, bytes?, destino?)` | descriptor si no hay bytes; si los hay aplica la curva a RGB crudos o DDS DXT1/DXT5. |
| `gradeByte(v, claseResuelta)` | curva pura por canal. |
| `extConfig(destino, existingIni?)` | bloque adicional `[SHADER_REPLACEMENT_*]` / `[MATERIAL_ADJUSTMENT_*]`; respeta headers existentes. |
| `setOverrides`, `serializeOverrides`, `setOverride` | proyectos y sliders. |
| `validate(destino)` / `guardExport(destino)` | validacion; `guardExport` bloquea la exportacion si falta o es invalido. |
| `lightOnlyZip(slug?, destino?)` | ZIP de un solo archivo para probar luz sin reexportar. |
| `initUI(document?)` | idempotente; ademas se auto-inicializa en `DOMContentLoaded`. |

### Overrides

```json
{
  "ac": {
    "global": { "brightness": 0.95, "contrast": 0.1, "saturation": 1, "warmth": 0 },
    "clases": { "calzada": { "brightness": 0.9, "contrast": 0.05, "tint": 0.03 } },
    "tramos": { "slug@1234": { "clases": { "cordon": { "brightness": 0.95 } } } }
  },
  "rbr": { "clases": { "pasto": { "contrast": -0.04 } } }
}
```

Multiplicativos: `albedoGain`, `brightness`, `saturation`, `exposure`, `tileScale`, `detailIntensity`.
Aditivos: `contrast`, `warmth`, `tint` (por componente; el slider escalar calienta R y enfria B) y `ks*`.
`projectState()` debe guardar `RenderProfiles.serializeOverrides()`; `loadProject()` debe restaurarlo con
`setOverrides()`. Un perfil nuevo no pisa lo que Lucas ajusto.

## 4. Calibracion (`tools/pipeline/calibrar_render.py`)

```powershell
python tools/pipeline/calibrar_render.py --destino ac --simular
python tools/pipeline/calibrar_render.py --destino ac --mediciones mis_rois.json --evidencia "captura v11"
python tools/pipeline/calibrar_render.py --destino ac --simular --salida config/render/ac_prueba.json
```

- Biseccion monotona de 48 iteraciones sobre la ganancia; rango inicial `[0.05, 1.8]` (no parte del valor
  actual del perfil). Objetivo: `|Y(medida) - Y(referencia)| <= 8` con `Y = 0.299R+0.587G+0.114B`.
- Nunca baja `ksDiffuse` del minimo declarado en el perfil (`0.3`): lo clamp y lo informa en el reporte.
- `--simular/--dry-run` usa una curva sintetica y no es evidencia; sin `--salida` no escribe nada.
- Sin `--simular` y sin `--mediciones`, imprime el **pasaje manual** (capturar con el pipeline existente /
  medir RBR a mano) y termina sin escribir: no inventa capturas ni resultados.
- Con `--mediciones`, usa el pipeline existente como fuente de ROI; el script no lanza AC ni RBR,
  no toca `race.ini`/`controls.ini`.
- Escribe `calibracion` con fecha, fichas, hashes SHA256 y resultados; preserva `overrides` word-for-word.

Resultado simulado verificado: AC calzada `ganancia 0.439648` (v9 = 0.44), `Y 70.099` vs objetivo `70`,
`diferencia 0.099`, `ksDiffuse 0.4`. RBR calzada `ganancia 1.000195` (sin gain extra), `Y ~= 136`.

## 5. Archivos creados / modificados

Creados:
- `config/render/ac.json`, `config/render/rbr.json`
- `src/render_profiles.js`
- `tools/pipeline/calibrar_render.py`
- `tests/tarea_g_render.test.js`
- `docs/TAREA_PERFILES_RENDER_RESULTADO.md`
- `assets_fuente/texturas_rbr/ficha.json`
- `assets_fuente/texturas_fotos/20261123_tarea_f_cunetas/ficha.json`
- `_tmp_e2e/tarea_g_integration.md`

Modificados (unicamente bloques nuevos):
- `src/template.html`: estilos del panel + seccion `Luz y color` + `<script>/*RENDER_MODULE*/</script>`.
- `build.py`: bloque nuevo al final que incrusta ambos JSON dentro de `render_profiles.js` y el modulo
  en el placeholder del template. No se reordeno ni edito TF_PHOTOS / RBR_PHOTO_DDS / phys / recon
  (esos cambios ya estaban sin commitear por otros agentes).

No se tocaron: `src/app.js`, `src/core.js`, `src/entorno.js`, `src/objetos.js`, `src/editor3d.js`,
`index.html`, `config/parametros_fisicos.json`, tests existentes, `tools/pipeline/run_pipeline.py`,
`capture_ac.py`, `session_profile.py`, `_tmp_e2e/*.pista.json`, scripts v10, ZIPS/capturas/evidencia.

## 6. Pruebas corridas

```
node --check src/render_profiles.js
node --check tests/tarea_g_render.test.js
node --test tests/tarea_g_render.test.js     # 6/6 en verde
python tools/pipeline/calibrar_render.py --destino ac --simular
python tools/pipeline/calibrar_render.py --destino rbr --simular
```

No se corrio la suite completa ni `build.py` (queda para el integrador, segun instruccion).

## 7. Pendiente de integracion en app.js

Ver `_tmp_e2e/tarea_g_integration.md` con snippets y numeros de linea aproximados:
1. `projectState()` (~6620): `renderOverrides: RenderProfiles.serializeOverrides()`.
2. `loadProject()` (~6637): `RenderProfiles.setOverrides(st.renderOverrides)`.
3. `buildZip()` (~5563/5583/5585): elegir destino por artefacto y llamar `guardExport()`.
4. `ext_config.ini` (~5604): concatenar `RenderProfiles.extConfig('ac', cspExtConfig(R))`.
5. `kn5MatProps()` y ganancia foto (~5239, ~6355, ~6436): usar `kn5Props` / `albedo` / `resolve`,
   conservando la curva y el shader del export validado.
6. Opcional: `window.__RENDER_PROFILES_SLUG__ = slug` para el ZIP de "solo luz".

El panel ya se inicializa solo; no hace falta tocar el arranque de la app.
