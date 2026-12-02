# S2 — identificación de la franja blanco/negro del costado derecho

## Localización

Captura: `sector_02_pos3076.png` de las corridas v8b. El monitor C3 informa
`pos≈0.304` (el plan pedía 0.3076). La ruta del proyecto tiene
`longitud ≈ 2569 m` (297 puntos GPX proyectados localmente), así que el punto
corresponde a `d ≈ 0.304 × 2569 ≈ 780 m`.

Las bandas visuales se generan con `PL = 100 m` y se nombran
`sb_<lado>_<p>` con `p = floor(d / PL)`; por tanto `p = 7`.

## Mallas y texturas exactas

| Elemento | Malla(s) KN5 | Material | Textura | Mediana DDS | p10–p90 |
|---|---|---|---|---|---|
| Franja oscura del costado derecho | **`SIDEVIS_R_7`** (2 piezas: 2254 y 574 vértices) | `sb_R_7` | **`sb_R_7.dds`** | `[74, 77, 41]` | `[49,52,19]` – `[115,110,95]` |
| Contiguas claras (calzada) | mallas `rs_9` / `rs_10` | `rs_9`, `rs_10` | **`rs_9.dds`, `rs_10.dds`** (= `det_ripio_T.dds`) | `[164, 159, 148]` | `[112,109,99]` – `[214,207,198]` |

Rangos de las dos piezas de `SIDEVIS_R_7` en el KN5:

- pieza 0: `x=[516.0, 575.8]`, `z=[-79.0, -21.6]`
- pieza 1: `x=[503.2, 518.0]`, `z=[-22.4, -6.7]`

Las mallas de calzada vecinas `rs_9`/`rs_10` cubren `x≈[452, 565]`,
`z≈[-64, 58]`, o sea el mismo tramo de mundo.

## Interpretación

El contraste no sale de una sola textura con franjas negras: sale del
**límite geométrico entre dos mallas casi coplanarias**:

- el lado oscuro es la banda visual `SIDEVIS_R_7` (`sb_R_7.dds`, verde oliva
  de cuneta/banquina, mediana luminancia ≈72);
- el lado claro es la calzada con la foto RBR (`rs_9.dds`/`rs_10.dds`),
  que al sol está sobreexpuesta (≈240 en la captura).

Cuando el borde de `SIDEVIS_R_7` y la calzada se alternan píxel a píxel por
z-fighting o por una transición de apenas unos centímetros, el resultado es
la “raya blanco/negro” que se ve en S2. La solución no es cambiar el color de
`sb_R_7.dds` sino:

1. calibrar el brillo de la calzada (para que el blanco baje a ≈140); y
2. revisar el solape/offset entre `SIDEVIS_R_7` y `rs_9`/`rs_10` en esa
   curva, de modo que la transición sea continua y con ruido, no un límite
   recto de dos mallas compitiendo.

## Experimento descartado

Se probó forzar `alpha=255` en los bloques DXT5 de las 34 texturas `rs_*`
del KN5 instalado (backup en `_tmp_e2e/v8b_installed_kn5_original.kn5`,
parche en `_tmp_e2e/v8b_installed_kn5_alpha255.kn5`). Los RGB comprimidos
quedaron idénticos y la mediana de alfa pasó de 157 a 255. Resultado: la
calzada siguió en ≈240. **El alpha DXT5 no es la causa del brillo.** El KN5
instalado ya fue restaurado al original.

## Corrección aplicada en v9

La transición quedó implementada en `src/app.js` (`paintSideBands.sample`):

- ancho ruidoso de `0,95–1,45 m` (antes 0,30 m fijo), con dos escalas de ruido;
- el muestreo estocástico cambia a celdas de `0,26 m` en el borde y reduce la
  ganancia de contraste de `1,9` a `0,42`, para que no aparezcan bloques
  claros/oscuros de 0,9 m que parecían rayas;
- el color se funde hasta un 85 % con la mediana de `det_ripio_T.dds`
  (`[164,159,148]`) y la máscara pasa a ripio (canal R) en ese tramo;
- en `src/core.js` el proxy visual se eleva 1,2 cm en los primeros 30 cm y la
  colisión queda en la altura real;
- en modo `photo` **todos los suelos** usan la misma curva de albedo, así
  `sb_R_7` ya no compite contra una calzada sobreexpuesta.

Pendiente: verificar en la corrida v9 que la raya desapareció.
