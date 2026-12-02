# Paso A bis — v8b (paridad real con RBR 7006)

## Objetivo

Corregir el diagnóstico de Lucas sobre v8:

> “v8 NO es paridad con RBR: el piso es una crema lisa sin ninguna piedra ni grano, porque `txDiffuse` es `rs_*` de 64×512 (macro low-pass), no la foto.”

La referencia aprobada es `docs/evidence/captura_lucas_rbr_7006.png` (RBR 7006, mediana de calzada ≈ `[142,137,126]`).

## Textura exacta que usa RBR 7006

Del paquete `D:\RBR\Maps\7006-rio-grande-visual-v5-rbr\track-7006_M_textures.rbz`:

| Archivo | Uso en RBR | Tamaño / formato | Mediana RGB | Desvío |
|---|---|---|---|---|
| `stone_LOOSE_T.dds` | base de ripio | — | — | — |
| `rs_0_STONY_T.dds` | macro decal | 256×2048 | `[142,137,126]` | bajo |
| **`det_ripio_T.dds`** | **detalle fino de calzada (Gravel/Loose/Bank)** | **1024² DXT5** | **`[164,159,148]`** | **`~39`** |
| `det_pedregoso_T.dds` | detalle fino STONY | 1024² DXT5 | `[148,141,129]` | `~38` |
| `tc_600_180_GRASS_T.dds` | terreno | 1024² | `[84,87,46]` | `~7` |

`tools/rbr/rbr_construir.py` aplica el detalle con `UV_DIFFUSE_2 = world.xy / tile_m`, `tile_m = 2`. Es decir: **la misma foto repetida cada 2 m en coordenadas de mundo**.

`det_ripio_T.dds` se copió a `assets_fuente/texturas_rbr/det_ripio_T.dds` (1.398.224 bytes, DXT5 1024²) y `build.py` la incrusta en `index.html` como data URL. SHA256 del archivo fuente y de la copia: `bd2c834ffd63819d9478aff1fe92713186ddbf091ad47bdce72870847dc0d190` (byte-idénticos).

## Cambios en v8b

1. `src/app.js`, modo `EXPORT_MATERIAL_MODE = 'photo'`:
   - Sin `ksMultilayer_*` ni normales: los materiales siguen siendo `ksPerPixel` con un solo slot `txDiffuse`, igual que v8.
   - Para los materiales de calzada `rs_*`, `txDiffuse` = bytes **idénticos** a `det_ripio_T.dds`.
   - UV de esos materiales = `(v[0] / 2, v[1] / 2)`, donde `v` es la posición de mundo en metros; idéntico a RBR. Antes era `(s+HW)/(2HW), (d-d0)/80`, o sea un tile cada 80 m.
2. `src/app.js`, `terrainLibOn()` devuelve `false` en modo `photo`:
   - El horneado del terreno deja de usar la base de luz `228` pensada para multicapa y vuelve a pintar el color real de las fotos.
   - Esto ataca el **campo izquierdo blanco** de S1, que en v8 era `tc_*` con mediana `[198,195,173]` y se veía ≈`200–215` en la captura.

## Diagnóstico de S1 y S2 en v8 (evidencia conservada)

Fuente: `tools/pipeline/runs/run_20261123_171743_596178_pipeline_rio_grande_visual_v8/capturas/`. Cuadrícula de luminancia (media ponderada de la mediana RGB de cada celda), recortada al campo útil:

### S1 — `sector_01_pos1554.png`

```
       0   80  160  240  320  400  480  560  640  720  800  880  960
y419 115 153 233 234 234 233 202  11  13  14  14  14  15   6  17
y479 197 196 197 201 201 197 183  11  15   3   3  12   8  13   9
y569 215 215 214  67  26  25  24  22  22  22  22  22  23  24  26
y659 203 203 204 203 177  25  26  27  28  28  28  28  28  28  29
y719 203 203 205 206 208 212 202  28  28  29  29  53 216 216 216
```

- `≈203–234`: campo/banquina horneada con base multicapa sin capas (blanca).
- `≈24–29`: banda lateral `sb_*` con color real pero muy oscuro frente al campo.
- Referencia RBR en la misma zona: `≈130–145`, sin escalones de 200 a 25.

### S2 — `sector_02_pos3076.png`

```
       0   40   80  120  160  200  240  280  320  400  480  560  640  720  800  880
y419 199 201 205 208 213 214 208   9  12  13  13  12  13   7   7   6   8
y509  25  24  24  24  24  22  21  19  17  14  13  12  13  15  39 189 194
y569  26  26  27  27  27  26  25  25  25  24 125 201 199 197 197 198 199
y629 209 208 207 207 205 202 202 201 200 200 200 199 199 198 195 195 195
y719 207 205 203 202 200 200 200 200 200 199 198 198 198 198 196 192 191
```

- Es la misma alternancia `≈200` (campo/blanco) vs `≈7–27` (banda lateral/color real), con un límite diagonal que sigue el borde del camino, no un artefacto de compresión.
- Las texturas `tc_*` del KN5 v8 tienen mediana `[198,195,173]` y desvío `~13`: son lisas y claras, sin piedra.
- Las `sb_L_*` tienen mediana `[74,76,40]`: el otro extremo de la franja.

Conclusión: en v8 el contraste blanco/negro no venía de la calzada sino del **terreno horneado en modo multicapa sin sus texturas de detalle**, más las bandas laterales pintadas con color real. v8b mantiene el cambio de calzada y additionally corrige el horneado para que el campo deje de ser blanco.

## Auditoría del KN5 (export diagnóstico, bundle `b04e954`)

`_tmp_e2e/v8b_export/rio_grande_visual_8b.zip` (221.108.543 bytes, SHA256 `951A0C62...D0949BC`):

- KN5 leído completo; 143 texturas, 143 materiales.
- **34/34 texturas `rs_*` son byte-idénticas** a `det_ripio_T.dds` (SHA256 `bd2c834f...47dc0d190`, DXT5 1024²).
- 34 materiales `rs_*`, todos con un único slot `txDiffuse`; 140 shaders `ksPerPixel` + 3 `ksPerPixelAT`.
- **0 texturas** `ml_*`, `mk_*` o `*_nm.dds`.
- 177.648 vértices de calzada con UV exacto `u = x/2`, `v = -z_KN5/2` (es decir `y_mundo/2`); 0 fuera de lugar.
- Veredicto: **PASS para la calzada**. El campo seguía blanco porque ese export se hizo antes del fix de `terrainLibOn()`.

Se regeneró el bundle con `python build.py` → `2026.11.23+101ccc9` (incluye el fix de terreno) y se exportó la versión final a `_tmp_e2e/v8b_export_final/` sin sobrescribir el diagnóstico.

## Auditoría del KN5 final

ZIP `_tmp_e2e/v8b_export_final/rio_grande_visual_8b.zip`, 226.086.540 bytes, SHA256 `69B708213C09A5DA1872336134AAD02766E1CF84F724059AF8DB9ED52F910067`, `verification=true`.

- 145 texturas, 145 materiales; solo aparecen 2 texturas nuevas frente al diagnóstico (`grass.dds`, `side_c.dds`), consecuencia de hornear el terreno con color real.
- **34/34 `rs_*` byte-idénticas** a `det_ripio_T.dds`.
- 142 `ksPerPixel` + 3 `ksPerPixelAT`; **0** `ml_*`/`mk_*`/`*_nm.dds`.
- 177.648 vértices de calzada con UV mundo/2 m; 0 malos.
- Veredicto: **PASS**. Queda la comprobación visual en AC del grano y del campo (S1/S2).

## Verificación pendiente

- [x] `node --check src/app.js`
- [x] `python build.py` (bundle final `2026.11.23+101ccc9`)
- [x] `node --test tests/*.test.js` (119/119) y `python -m unittest discover -s tests/pipeline` (51/51)
- [x] Auditar KN5 de la calzada: `rs_*` byte-idéntico a `det_ripio_T.dds`, UV mundo/2 m, sin `ml_*`/`mk_*`/`*_nm`, `ksPerPixel`.
- [x] Auditar el KN5 final (mismo chequeo + campo con color real).
- [ ] Corrida AC corta F5 con aviso previo de 3 minutos y comparación contra la referencia RBR.
- [ ] Confirmación de Lucas antes de pasar al catálogo / RBR 7008 / editor de pisos.
