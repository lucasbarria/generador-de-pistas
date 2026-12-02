# Tarea F — informe del subagente (cunetas reales + cordón triangular)

Fecha: 2026-11-23 · Rama: `integration/phase-2-final` · Todo queda **sin commitear**.
Fuente de verdad: `docs/TAREA_CUNETAS_REALES.md`, incluido el agregado de Lucas
(18:44) que **mantiene el cordón triangular** y trata la cuneta honda como un tipo
más dentro de A/B/C/D.

## 0. Cumplimiento de restricciones

- Trabajé **solo** en `C:\Users\Lucas\generador-de-pistas`.
- **No** abrí AC, RBR, Chrome, Blender ni visores de imágenes; todo fue headless
  (archivos, texto y comandos).
- **No** ejecuté `python build.py`, ni exporté AC/RBR, ni toqué los archivos de
  calibración v8b.
- **No** modifiqué `src/app.js`, `build.py`, `index.html` ni `_tmp_e2e/**`. El
  `git status` los muestra modificados porque ya venían así del coordinador; este
  informe no los cambió. La integración que haría falta se entrega como snippet.
- No hice commit/push/merge/rebase/cambio de rama ni `git reset/restore/stash/clean`.
- No sobrescribí ni borré evidencia: los intentos fallidos de F2 están en
  `_descartados/intento_01`, `_descartados/intento_02` y
  `docs/texturas/contact_sheets/_descartados/tarea_f_intento_01` con sufijo.

## 1. Archivos modificados por esta tarea

| Archivo | Cambio |
|---|---|
| `src/core.js` | F1 (bombeo/perfil A-B-C-D), F2 (detalle del cordón) y elevación visual S2 de 1,2 cm. |
| `config/parametros_fisicos.json` | `costados.bordes_rio_grande.perfil_F`: bombeo, B revisado, bloque `cordon` y notas. |
| `tests/tarea_f_perfil.test.js` | 8 tests F1 + 2 tests F2 nuevos. |
| `tools/texturas/20261123_tarea_f/generar_cunetas_tarea_f.py` | Generador F2 nuevo (no sobrescribe sets v3/v4/v4a). |
| `assets_fuente/texturas_fotos/20261123_tarea_f_cunetas/` | 6 PNG + 6 DDS nuevos, prefijo `tf_`. |
| `docs/texturas/20261123_tarea_f/COMPUERTAS_TAREA_F.json` | Métricas antes/después de compuertas. |
| `docs/texturas/contact_sheets/contact_tf_*_3x3.png` | 6 mosaicos 3×3. |
| `docs/TAREA_CUNETAS_REALES_SUBAGENTE.md` | Este informe. |

## 2. F1 · perfil transversal real

- El eje `C`, el ancho `W`, el peralte `SL` y `surfH(i,0)` quedan **idénticos**:
  `surfH(i,s) = hs[i] − CROWN[i]·|s| + SL[i]·s`.
- Bombeo medido: **2,27–2,41 %** en recta, **4,00 %** en curva R60.
- Transiciones A/B/C/D simétricas de 20 m, pesos normalizados, semilla
  independiente por lado (545/601 secciones con tipo distinto).
- Continuidad: máximo Δ por paso de 2 m = **0,170 m** (antes 0,41 m).
- Pendientes: borde 0,13 · interior 1,17 · exterior 2,40.
- Tipos: A cordón 0,50 m · B canal 0,79 m (rango 0,28–0,8) · C banquina 3,34 m
  · D caída 0,00 m.
- `profileOnly` y `buildRoute` exponen `CROWN`, `crownAt`, `tipos` y `pesos`.

## 3. Agregado de Lucas · cordón triangular MANTENIDO

La forma sigue siendo la de las fotos 6970/6972 y la captura 6940:

`camino (bombeo) → ripio suelto → cordón triangular de ripio/tierra → baja al pasto/monte`.

- Altura del cordón A (CKL/CKR, sin corte): **0,23–0,50 m** (el rango pedido es
  0,25–0,5 m; 0,23 aparece en transiciones de `CF` con factor 0,92).
- Base: **0,81–1,49 m** (pedida 0,8–1,5 m).
- Altura y base varían cada pocos metros; cresta quebrada con ruido de 1,6–2,6 m;
  **144 cortes** en 1200 m de prueba (el triángulo se aplana o desaparece).
- La **cuneta honda B sigue viva** dentro de la mezcla: hasta **0,79 m** en 244
  secciones con peso B ≥ 0,8. No reemplaza al cordón.
- Tipo C conserva su cordón más bajo y a menudo cubierto de pasto (6975/6983/7032).

### Detalle corregido (lo que estaba mal en 6940)

Todo se genera desde los **mismos puntos `SP`** que la colisión, así que no hay
detalle flotante ni una física distinta de lo dibujado:

- **Cara y pie del cordón:** 800 piedras/terrones 3D de 4–14 cm con colisión real
  (malla visible = colisión en AC), 788 gravillas visuales de 1,2–3 cm.
- **Lado del monte:** 357 raíces/rastreras alargadas con colisión baja y
  750 tarjetas livianas de hojas, ramitas y plantas rastreras de hoja redonda
  (`SIDEVIS_CORDON_L/R_*`, sin sombras, LOD 0–30 m).
- **Borde ripio→pasto irregular:** la franja suelta ya usa `BLOOSE|loose`
  (menos agarre que el centro) y el límite se desplaza con ruido en
  `paintSideBands`; la cresta del cordón ya no es una línea recta.
- **S2 en la unión con la calzada:** el proxy visual se eleva 1,2 cm solo en los
  primeros 30 cm; la malla `physOnly` queda en la altura real.

Código aplicado en `src/core.js` (dentro de `sideBand`):

```js
              if (zf > 0 && am > 0) h += am * zf * (clodN(d, arc, side) - 0.45);
              // S2: separa el proxy visual de la calzada 1,2 cm en los primeros 30 cm; la colisión
              // (ribbon physOnly) queda en la altura real. Así no compiten dos mallas casi coplanarias.
              if (arc < 0.3) h += 0.012 * (1 - arc / 0.3);
              out.push({ x, y, h, d, arc }); }
```

Fotos usadas como referencia de escala y detalle: `IMG_6968`, `IMG_6970`,
`IMG_6972`, `IMG_6975`, `IMG_6982`, `IMG_6983`, `IMG_6992`, `IMG_6994`,
`IMG_7011`, `IMG_7014`, `IMG_7017`, `IMG_7018`, `IMG_7032`, `IMG_7036`,
`IMG_7039`, `IMG_7042`, `IMG_7043` y `juego_AC_IMG_6940.jpg`, en
`assets_fuente/fotos_bordes_lucas_20261123/`. La funda del celular en 6970/6972
(149,5 × 74,5 mm) da la escala de alto/base y de las piedras (error ±30 %).

## 4. F2 · set de texturas tileables (nuevo, sin sobrescribir)

Generador: `python tools/texturas/20261123_tarea_f/generar_cunetas_tarea_f.py`.
Reutiliza `seamless.tile_final`, `compuertas.analizar_costuras`,
`compuertas.detectar_rectangulo_oscuro`, `detector_repeticion.analizar_imagen` y
`dds_writer.write_dxt1` (mismo escritor que el exportador de AC). Umbrales de
compuertas **sin tocar**. Resolución 1k, DXT1 con mipmaps, escala ~1 m/tile salvo
la transición (6,4 m transversales × 100 m longitudinales).

| Salida | Fuente | Costuras | Objeto extraño | Repetición (MAE / pico) | Pasa |
|---|---|---|---|---|---|
| `tf_cuneta_fondo_1k` | `cuneta_finos_rectificados_s6_v4` (aprobado) | PASS | PASS | 0,1867 / 0,0358 | sí |
| `tf_cuneta_pared_1k` | variante v4 aprobada | PASS | PASS | 0,1858 / 0,0358 | sí |
| `tf_cordon_ripio_1k` | `piso_ripio_pedregoso_este_v4` | PASS | PASS | 0,1524 / 0,0505 | sí |
| `tf_pasto_ralo_1k` | `pasto_estepa_seca_etapaB` | PASS (antes FAIL) | PASS | 0,1156 / 0,0524 | sí |
| `tf_coiron_1k` | pasto estepa + paleta del atlas v4 | PASS (antes FAIL) | PASS | 0,1355 / 0,0524 | sí |
| `tf_transicion_1k` | 5 materiales anteriores | PASS (eje y) | PASS | 0,1688 / 0,0481 | sí |

`pasa_todo = true` en `docs/texturas/20261123_tarea_f/COMPUERTAS_TAREA_F.json`.

Notas:

- `tf_coiron`: el atlas v4 es una grilla de 8 tarjetas (no un tile); repetirlo daba
  retícula visible. Se derivó un tile desde la foto de pasto con la paleta del
  atlas aprobado y contraste aumentado; pasa G0/G1/G2.
- `tf_transicion`: franjas camino→ripio→cuneta→pared→pasto con límites desplazados
  ±0,035 por ruido periódico y mezcla de 0,10 (0,64 m), más `reparar_saltos`
  extra. La coordenada transversal `u` se excluye de G2 porque en AC va con
  `ClampToEdge`: el borde road↔pasto es intencional y se funde con ruido.
- El parche rectangular oscuro que aún aparecía en v4 se evitó usando la
  corrección v4a como fuente; no se tocó ningún archivo v3/v4/v4a.

### Nombres de versión de 20 bytes (para futura exportación AC/RBR)

```
tf_cuneta_fondo_____
tf_cuneta_pared_____
tf_cordon_ripio_____
tf_pasto_ralo_______
tf_coiron___________
tf_transicion_______
```

Son exactamente 20 bytes ASCII cada uno. **No se exportó nada todavía.**

## 5. Diagnóstico S2 y snippets para integración (NO aplicados)

El diagnóstico confirmado en `docs/S2_FRANJA_IDENTIFICACION.md` es:

- `SIDEVIS_R_7` / `sb_R_7.dds`: mediana `[74,77,41]`, p10–p90 `[49,52,19]`–`[115,110,95]`.
- `rs_9` / `rs_10` (= `det_ripio_T.dds`): mediana `[164,159,148]`, p10–p90 `[112,109,99]`–`[214,207,198]`.
- La raya blanco/negro no es una textura con franjas: es el límite casi
  coplanario entre dos mallas (z-fighting) más la calzada sobreexpuesta en AC
  (~240 en la captura). Cambiar solo `sb_R_7.dds` **no la arregla**.
- Forzar `alpha=255` en los `rs_*` ya se descartó: no cambió el brillo.

Ya está aplicada la parte que corresponde a `core.js` (lift visual de 1,2 cm).
Para el coordinador, si decide aplicar el resto:

### 5.1 `src/app.js` · transición continua y con ruido en `paintSideBands`

Insertar justo después del cálculo de `col[0..2]` (actual línea ~3301) y antes de
`msk[0] = ...`:

```js
      // Tarea F2/S2: funde el primer 0,30 m de la banda con el ripio de la calzada
      // usando un ancho ruidoso; evita el límite recto y el contraste z-fighting.
      const borde = 0.30 + 0.10 * (vn(d / 1.7, 11.7, 909) - 0.5)
                          + 0.04 * (vn(d / 0.45, 3.1, 911) - 0.5);
      const kEdge = Math.max(0, Math.min(0.75, 1 - arc / Math.max(0.12, borde))) * 0.55;
      if (kEdge > 0) for (let c = 0; c < 3; c++) col[c] = col[c] * (1 - kEdge) + S0.loose[c] * kEdge;
```

`vn` y `S0.loose` ya existen en esa función; no hace falta importar nada.

### 5.2 `src/app.js` · bajar el brillo de `rs_*` (calzada)

Cambiar la constante global (actual línea ~4171):

```js
const ROAD_MACRO_GAIN = 0.72; // antes 0.88; S2: mediana rs_* 164 → ~134
```

Y en `tileAtlas` (actual línea ~4190), si además se quiere quitar el realce del
detalle:

```js
  for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] = 128 + (d[i + c] * k[c] - 128) * 1.0; // antes 1.25
```

Requiere repintar `rs_*` y revalidar en AC; **no está aplicado**.

### 5.3 `build.py`

Sin cambios. Ya incrusta `config/parametros_fisicos.json` en la línea 74, así que
el bloque `perfil_F.cordon` llega solo a la app. Este informe no agrega texturas
al ZIP porque todavía no hay mapeo de materiales AC/RBR decidido para `tf_*`.

## 6. Comandos ejecutados y resultados

| Comando | Resultado |
|---|---|
| `node --check src/core.js` | sin errores |
| `node --test tests/side_profiles.test.js tests/tarea_f_perfil.test.js` | **14/14 pass** |
| `node --test tests/*.test.js` | **127/127 pass**, 0 fail, 0 skip |
| `python -m unittest discover -s tests/pipeline` | **51 tests, OK** (un aviso no fatal de `rgb.json` ya existente en un temp compartido) |
| `python tools/texturas/20261123_tarea_f/generar_cunetas_tarea_f.py` | `pasa_todo=True` |

## 7. Pendiente para cuando se autorice exportar

1. Asignar los DDS `tf_*` a los materiales de cordón/cuneta/transición y ajustar
   el mapeo UV: los tiles sueltos a ~1 m; la transición a 6,4 m × 100 m con
   `ClampToEdge` en `u` y repetido en `v`.
2. Repintar `sb_*` y `rs_*` con los snippets 5.1/5.2 y verificar S2 en AC
   (`SIDEVIS_R_7`, `sb_R_7`, `rs_9`, `rs_10`).
3. Confirmar en el juego que el cordón se sube/encaja (colisión de las piedras y
   de las mallas `physOnly`) y que la franja suelta tiene menos agarre.
4. Recién entonces exportar AC y RBR con los nombres de 20 bytes de la sección 4.
