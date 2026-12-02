# Plan RBR 7007 — hallazgos, cambios preparados y pasos pendientes

Fecha: 23/11/2026. Trabajo realizado **solo** en `C:\Users\Lucas\generador-de-pistas`.
**NO se ejecutó `CREAR_TRAMO_RBR.bat 7007`, NO se abrió AC/RBR, NO se tocó `src/`, `index.html`, `7006` ni `Tracks.ini`.**

## 1. Pedido de Lucas y alcance

`docs/PRUEBA_LUCAS_RBR_7006.md` pide, para un tramo nuevo `7007` (7006 queda como evidencia):

1. que el piso no se comporte como asfalto;
2. polvo;
3. huellas de neumático;
4. más baches, variación y marcas;
5. talud/costados con textura tileada;
6. generar por la vía real con `chequeo_previo.py` + `CREAR_TRAMO_RBR.bat 7007`.

Este documento deja el paquete 7007 listo y documentado; la exportación final queda **pendiente de autorización**.

---

## 2. Hallazgos concretos

### 2.1. La física exportada en 7006 NO es asfalto, pero es grava demasiado firme

Fuente: `rbr_construir.py` (mapeo `RBR_MAT` / `SIDE_RULE`) y el binario
`D:\RBR\Maps\7006-rio-grande-visual-v5-rbr\track-7006_M.mat`, decodificado con el enum
`MaterialID` del addon 0.3.3 (`rbr_track_formats/mat.py`).

- El `.mat` tiene 9 condiciones (`dry/damp/wet` × `new/normal/worn`) y 13 mapas de 16×16 por condición.
- **No aparece ningún ID de TARMAC** (37–39, 65–87, etc.). Los IDs presentes son exclusivamente grava, pasto, tierra y troncos:

| Uso en 7006 | IDs RBR (dry/damp/wet) | Material |
|---|---:|---|
| huella/limpio | 17/18/19 | `GRAVEL_FINE_SHALLOW_*` |
| ripio normal | 21/22/23 | `GRAVEL_MEDIUM_SHALLOW_*` |
| lomo/bordes | 13/14/15 | `GRAVEL_MEDIUM_DEEP_*` |
| banco | 5/6/7 | `GRAVEL_MEDIUM_DEEPER_*` |
| cuneta | 9/10/11 | `GRAVEL_FINE_DEEP_*` |
| banquina | igual al camino | — |
| pasto | 105/106/107 | `GRASS_MEDIUM_*` |
| tierra | 133–135 / 149–151 | `DIRT_HARD_*` / `DIRT_SOFT_*` |

- `Surface=1` en `Tracks7006.ini` es correcto: `StageSurface.GRAVEL = 1` en el addon.
- `internal.is_road_surface = False` (`rbr_construir.py`, líneas orig. 466 y 491) **no borra la física**: en el exportador (`collision_mesh.py`, líneas 138–199) solo hace que las tres edades usen la configuración `new`. Como el script ya ponía el mismo material en `new/normal/worn`, el resultado es idéntico. No es el culpable.
- Conclusión: Lucas siente "asfalto" porque la calzada usa **grava shallow/fina** (capa suelta compacta, behaves como ripio firme), no porque el material sea TARMAC. La corrección es pasar la calzada a `DEEP/DEEPER` (más capa suelta, menos agarre, más partículas), no cambiar un flag inexistente.

### 2.2. Partículas y huellas: RBR/RSF sí las soporta, se controlan desde el set de partículas

- El addon 0.3.3 no expone ningún flag de "skidmarks" ni de "polvo" en el exportador. Lo que existe es `export_settings.particles` (default `ps_british`) y se escribe como `Particles="Maps\<set>"` (`rbr_track_formats/tracks_ini.py`).
- 7006 usaba `ps_british`. En disco **sí existen** los sets reales: `D:\RBR\Maps\PS_British.ini`, `PS_USA.ini`, `PS_Australia.ini`, `PS_Poland.ini`, etc. No son carpetas: son `.ini`; no hace falta copiar nada.
- `PS_USA.ini` (verificado) tiene:
  - *Signal Handlers* para los materiales **17/18/19** con `us1_tirespray_*`, `us1_tiresmoke_*` y `us1_gravelspray_*` en seco, húmedo y mojado → polvo/gravilla.
  - *Skidmarks* con `USA_skid` (material 17), `USA_skid_DAMP` (18) y `USA_skid_WET` (19), además de aliases → marcas de neumático en grava.
  - *Material Aliases / Skidmark Aliases* que mapean los IDs de grava usados por este tramo (1, 5, 9, 13, 17, 21, 33, 41, 49, …) a 17/18/19.
- Por tanto **no hay que inventar flags**: el mecanismo es que el ID físico del `.mat` coincida con los materiales atendidos por el `PS_*.ini`. 7007 usa `ps_usa` porque sus marcas y polvo son específicamente de grava y cubren las tres condiciones; `ps_british` también cubre 17/18/19 pero sus definiciones están pensadas para el entorno británico.
- Si en el juego sigue sin haber partículas ni marcas con `ps_usa`, la causa ya no es el tramo: hay que revisar la configuración global de RSF/plugin de partículas (está fuera de este paquete). No se afirmó lo contrario sin probarlo en juego.

### 2.3. Baches y variación

- 7006 ya llevaba 8 "pozos hondos" en `escalones_esperados` y microrelieve generado (baches sueltos, ondulación, roderas), pero Lucas los percibe pocos.
- En 7007 se añadieron **49 depresiones suaves nuevas** directamente en los vértices de calzada de los OBJ (13.021 vértices bajados, profundidad máxima 7,4 cm, largos 2,4–4,6 m, anchos 1,6–2,4 m). Son depresiones reales en la malla de colisión, con bordes `smoothstep` para no crear escalones.
- `chequeo_previo.py` ya corrido sobre 7007: los números base son los mismos que en 7006 (cobertura 10,69 %, 6 escalones a lo largo + 2 a lo ancho, 4.938 normales marcadas). No hay regresión; los solapes incluso bajan de 275 a 262. **El chequeo base ya venía con problemas y el exportador solo avisa**: no se presenta como "chequeo limpio".
- Variación de color: se agregó brillo suave en coordenadas de mundo (amplitud 0,075, escala 11 m) en el canal de vértices, de modo que no haya costuras entre mallas ni "todo igual".
- Para el talud se activó el segundo canal de textura (`DOUBLE_TEXTURE`) en `GRASS`, `DSLOPE`, `DWALL` y `CORDON` con tiles propios (6/4/3/3 m); la calzada conserva su tile de 2 m. No se movió geometría del talud, así que no aparecen escalones nuevos. Las manchas oscuras laterales pueden ser sombras/humedad de la textura base: esto **requiere verificación visual en RBR**, no se afirma que desaparezcan.

---

## 3. Cambios ya realizados (nada ejecutado de la exportación)

### 3.1. Código

`tools/rbr/ejecucion_v5/rbr_construir.py` (y su copia en `7007/`):

- `aplicar_materiales_override()`: lee `rbr_datos.json → rbr_materiales` y reemplaza entradas de `RBR_MAT`. Las reglas `SIDE_RULE` leen `RBR_MAT` en tiempo de ejecución, así que banquinas/cunetas derivadas también cambian. Si el campo no existe, no hace nada.
- `exportar()`: escribe `s.particles = D.get("particles_rbr", "ps_british")` y lo deja en el registro.
- `variacion_color()`: crea el atributo de vértices con ruido suave en coordenadas de mundo; si el campo no está activo, se mantiene el valor uniforme de antes.
- `detalle_calzada.tile_m_por_superficie`: tile del segundo canal por superficie; si no está, usa `tile_m = 2` de siempre.
- `LEEME_RBR.txt`: documenta las cuatro opciones nuevas.

### 3.2. Paquete nuevo

Carpeta creada: `tools\rbr\ejecucion_v5\7007\`

| Archivo | Origen / estado |
|---|---|
| `rbr_datos.json` | Copia modificada de 7006; `nombre=rio_grande_visual_v6_rbr`, `particles_rbr=ps_usa`, `rbr_materiales`, `variacion_color`, detalle de talud y 49 entradas nuevas en `escalones_esperados`. |
| `track_01.obj`, `track_02.obj`, `track_03.obj` | Copias con las depresiones extra aplicadas. |
| `texturas/*.dds` | 145 hardlinks a la carpeta padre (no se modificaron). |
| `rbr_construir.py`, `chequeo_previo.py`, `CREAR_TRAMO_RBR.bat`, `LEEME_RBR.txt`, `dds_alfa.py`, `track.mtl` | Copias independientes con el código actualizado. |
| `PREPARACION_7007.txt`, `preparado_7007.json`, `chequeo_previo.*` | Evidencia de lo preparado y del chequeo ya corrido. |
| `preparar_7007.py` | Script idempotente que generó el paquete; no llama a Blender. |

`surface_rbr` sigue siendo `GRAVEL`. El mapeo nuevo de materiales es:

```
GRAVEL  -> GRAVEL_FINE_DEEP_*        GRAVELN -> GRAVEL_MEDIUM_DEEP_*
LOOSE   -> GRAVEL_MEDIUM_DEEPER_*    BANK    -> GRAVEL_COARSE_DEEP_*
BLOOSE  -> GRAVEL_COARSE_DEEPER_*    DSLOPE/DITCH -> GRAVEL_FINE_DEEPER_*
STONY/STONYN -> GRAVEL_COARSE_DEEP_* STONYL/STONYB -> GRAVEL_COARSE_DEEPER_*
VERGE*  -> hereda la base (ahora más suelta)
```

---

## 4. Comandos exactos

Ya ejecutados (preparación; no vuelve a tocar nada si se repiten):

```bat
cd /d C:\Users\Lucas\generador-de-pistas
python tools\rbr\ejecucion_v5\7007\preparar_7007.py
python tools\rbr\ejecucion_v5\7007\chequeo_previo.py tools\rbr\ejecucion_v5\7007
```

**PENDIENTE — NO EJECUTAR HASTA AUTORIZACIÓN EXPLÍCITA:**

```bat
cd /d C:\Users\Lucas\generador-de-pistas\tools\rbr\ejecucion_v5\7007
CREAR_TRAMO_RBR.bat 7007
```

El `.bat` detecta solo Blender 4.5, el addon y `D:\RBR\Maps`. Si se prefiere el comando manual equivalente:

```bat
"%BLENDER%" --background --python "C:\Users\Lucas\generador-de-pistas\tools\rbr\ejecucion_v5\7007\rbr_construir.py" -- --datos "C:\Users\Lucas\generador-de-pistas\tools\rbr\ejecucion_v5\7007\rbr_datos.json" --maps "D:\RBR\Maps" --addon "C:\Users\Lucas\Downloads\Tramo_RBR\09_AUTOMATION_SCRIPTS\rbr-track-exporter-v0.3.3.zip" --id 7007
```

No hace falta tocar `D:\RBR\Maps\Tracks.ini`: el exportador crea `Tracks7007.ini` y el tramo aparece en *Test stages*.

---

## 5. Verificación posterior a la exportación (cuando se autorice)

1. Confirmar la carpeta `D:\RBR\Maps\7007-rio-grande-visual-v6-rbr\` y que `Tracks7007.ini` contenga:
   ```
   Particles="Maps\ps_usa"
   Surface=1
   ```
2. Revisar `rbr_registro.txt`: debe decir `Partículas: ps_usa` y `Materiales físicos personalizados: 11 superficies`.
3. Opcional, decodificar el `.mat` con el enum del addon para comprobar que ya no aparecen IDs `*_SHALLOW_*` en la calzada. El método es el mismo usado para 7006: leer el u32 de condiciones, el nombre terminado en NUL, el número de mapas y los 256 bytes por mapa; mapear cada byte con `MaterialID`.
4. Prueba real en RBR/RSF (seco): comprobar agarre de grava, polvo al acelerar/deslizar, marcas visibles, baches nuevos y talud. Comparar contra la captura evidencia de 7006. Si no hay partículas/marcas con `ps_usa`, revisar la configuración de partículas de RSF, no el `.mat` ni el `.ini` del tramo.
5. `7006` y `docs/evidence/captura_lucas_rbr_7006.png` deben quedar intactos.
