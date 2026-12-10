# Optimización de texturas — línea base (10/12/2026)

Medición **real** sobre la exportación de la PC de Lucas `rio_grande_ux256.zip` (test256: Río Grande, 0,41 km, otoño, con paquete RBR), analizada con `tools/pipeline/kn5_texturas.py`. Esta herramienta lee el KN5: cabecera DDS de cada textura, materiales y samplers, nodos y mallas, y un hash para detectar duplicados.

## Tamaños

- **ZIP: 309.8 MB**, 123 archivos; descomprimido 386.9 MB.
- **KN5: 254.5 MB**, guardado sin comprimir dentro del ZIP (*stored*). Por eso la compresión del ZIP no altera las comparaciones del KN5.
- **Texturas dentro del KN5: 218.7 MB (86 %)**. Geometría y materiales: 35.8 MB.
- 77 texturas, 57 materiales. El 90 % del peso de texturas lo hacen 40 archivos.
- El paquete RBR suma unos 40 MB descomprimidos (`track_01.obj` 76 MB → 11 MB comprimido). No es parte de este análisis.

## Hallazgos que corrigen la propuesta anterior
1. **La misma textura está guardada 7 veces.** `loose.dds` y `rs_0…rs_5.dds` son **byte a byte iguales** (md5 `ce57fc1842cd`): la foto del ripio, un tile de 8 m a 4096² en DXT1 (11,18 MB cada copia). Son 78,3 MB, de los que **67,1 MB son copias**. El largo del tramo agrega más copias: hay una `rs_k` cada 80 m.
2. `ditchbot.dds` = `ditchwall.dds` (2,8 MB duplicado), y `ml_t_R/G/B/A.dds` son 4 copias de la misma.
3. La propuesta anterior («ripio, cuneta y banquina a 2048, hoy 11 MB») salió de una exportación hecha en la nube, sin los DDS de cuneta y banquina, así que todo caía en la foto del camino. **En la PC `verge` y `ditchbot` ya son 2048² (2,8 MB).**
4. **`bsign.dds` (carteles) es la textura más pesada: 22,4 MB**, 1024×4096 en BGRA32 sin comprimir. Es el atlas de carteles que se agrandó para los mojones de km.
5. **Las hojas y la pancarta ya son 1024²**, pero en BGRA32 sin comprimir (5,6 MB cada una). La pancarta a 2048 no aplica, porque ya es más chica.

## Superficie y distancia de visión (de la geometría y las UV)
- Camino (`rs_*`, `loose`): UV de mundo / 8 m (`PHOTO_TILE_M`). Un tile cuadrado de 8×8 m a 4096 px = **2 mm por píxel**. Se ve desde 1–30 m (cámara del auto). Mipmaps completos (13).
- Banquina (`verge`) y cuneta (`ditchbot`/`ditchwall`): 2048² DXT1, tiles de mundo. Se ven a 2–10 m.
- Bandas de borde `sb_L/R_k`: 512×8192 DXT1, una por cada tramo de 80 m.
- Pancarta (`banner`): 2 mallas en largada y llegada. Se ve de frente desde 5–50 m.
- Carteles (`bsign`): atlas de 1024×4096. Cada cartel ocupa una celda; se leen desde 5–40 m.

## Tabla completa (de mayor a menor)

| Textura | Dimensiones | Formato | Mips | MB | % texturas | Materiales·slot | Mallas | Idéntica a |
|---|---|---|---|---|---|---|---|---|
| bsign.dds | 1024×4096 | BGRA32 | 13 | 22.37 | 10.23 | bsign·txDiffuse | 2 |  |
| loose.dds | 4096×4096 | DXT1 | 13 | 11.18 | 5.11 | loose·txDiffuse | 10 | rs_0.dds, rs_1.dds, rs_2.dds, rs_3.dds |
| rs_0.dds | 4096×4096 | DXT1 | 13 | 11.18 | 5.11 | rs_0·txDiffuse | 5 | loose.dds, rs_1.dds, rs_2.dds, rs_3.dds |
| rs_1.dds | 4096×4096 | DXT1 | 13 | 11.18 | 5.11 | rs_1·txDiffuse | 5 | loose.dds, rs_0.dds, rs_2.dds, rs_3.dds |
| rs_2.dds | 4096×4096 | DXT1 | 13 | 11.18 | 5.11 | rs_2·txDiffuse | 6 | loose.dds, rs_0.dds, rs_1.dds, rs_3.dds |
| rs_3.dds | 4096×4096 | DXT1 | 13 | 11.18 | 5.11 | rs_3·txDiffuse | 4 | loose.dds, rs_0.dds, rs_1.dds, rs_2.dds |
| rs_4.dds | 4096×4096 | DXT1 | 13 | 11.18 | 5.11 | rs_4·txDiffuse | 8 | loose.dds, rs_0.dds, rs_1.dds, rs_2.dds |
| rs_5.dds | 4096×4096 | DXT1 | 13 | 11.18 | 5.11 | rs_5·txDiffuse | 5 | loose.dds, rs_0.dds, rs_1.dds, rs_2.dds |
| fade_road.dds | 256×4096 | BGRA32 | 13 | 5.59 | 2.56 | fade_road·txDiffuse | 4 |  |
| tuft.dds | 2048×512 | BGRA32 | 12 | 5.59 | 2.56 | tuft·txDiffuse | 5 |  |
| tree.dds | 2048×512 | BGRA32 | 12 | 5.59 | 2.56 | tree·txDiffuse | 23 |  |
| leavesb.dds | 1024×1024 | BGRA32 | 11 | 5.59 | 2.56 | leavesb·txDiffuse | 7 |  |
| leaves.dds | 1024×1024 | BGRA32 | 11 | 5.59 | 2.56 | leaves·txDiffuse | 9 |  |
| leavesc.dds | 1024×1024 | BGRA32 | 11 | 5.59 | 2.56 | leavesc·txDiffuse | 7 |  |
| banner.dds | 1024×1024 | BGRA32 | 11 | 5.59 | 2.56 | banner·txDiffuse | 2 |  |
| ml_t_nm.dds | 256×2048 | BGRA32 | 12 | 2.80 | 1.28 | loose·txDetailNM, ditchbot·txDetailNM, verge·txDetailNM | 25 |  |
| verge.dds | 2048×2048 | DXT1 | 12 | 2.80 | 1.28 | verge·txDiffuse | 7 |  |
| ditchbot.dds | 2048×2048 | DXT1 | 10 | 2.80 | 1.28 | ditchbot·txDiffuse | 8 | ditchwall.dds |
| ditchwall.dds | 2048×2048 | DXT1 | 10 | 2.80 | 1.28 | ditchwall·txDiffuse | 5 | ditchbot.dds |
| side_c.dds | 2048×2048 | DXT1 | 10 | 2.80 | 1.28 | side_c·txDiffuse | 17 |  |
| farland.dds | 2048×2048 | DXT1 | 10 | 2.80 | 1.28 | farland·txDiffuse | 1 |  |
| sb_L_0.dds | 512×8192 | DXT1 | 8 | 2.80 | 1.28 | sb_L_0·txDiffuse | 1 |  |
| sb_L_1.dds | 512×8192 | DXT1 | 8 | 2.80 | 1.28 | sb_L_1·txDiffuse | 1 |  |
| sb_L_2.dds | 512×8192 | DXT1 | 8 | 2.80 | 1.28 | sb_L_2·txDiffuse | 1 |  |
| sb_L_3.dds | 512×8192 | DXT1 | 8 | 2.80 | 1.28 | sb_L_3·txDiffuse | 1 |  |
| sb_L_4.dds | 512×8192 | DXT1 | 8 | 2.80 | 1.28 | sb_L_4·txDiffuse | 1 |  |
| sb_R_0.dds | 512×8192 | DXT1 | 8 | 2.80 | 1.28 | sb_R_0·txDiffuse | 1 |  |
| sb_R_1.dds | 512×8192 | DXT1 | 8 | 2.80 | 1.28 | sb_R_1·txDiffuse | 1 |  |
| sb_R_2.dds | 512×8192 | DXT1 | 8 | 2.80 | 1.28 | sb_R_2·txDiffuse | 1 |  |
| sb_R_3.dds | 512×8192 | DXT1 | 8 | 2.80 | 1.28 | sb_R_3·txDiffuse | 1 |  |
| sb_R_4.dds | 512×8192 | DXT1 | 8 | 2.80 | 1.28 | sb_R_4·txDiffuse | 1 |  |
| bark.dds | 512×735 | BGRA32 | 10 | 2.01 | 0.92 | bark·txDiffuse | 16 |  |
| fade_huella.dds | 128×2048 | BGRA32 | 12 | 1.40 | 0.64 | fade_huella·txDiffuse | 2 |  |
| boulder.dds | 512×512 | BGRA32 | 10 | 1.40 | 0.64 | boulder·txDiffuse | 2 |  |
| bwall.dds | 512×512 | BGRA32 | 10 | 1.40 | 0.64 | bwall·txDiffuse | 1 |  |
| broofr.dds | 512×512 | BGRA32 | 10 | 1.40 | 0.64 | broofr·txDiffuse | 1 |  |
| bconc.dds | 512×512 | BGRA32 | 10 | 1.40 | 0.64 | bconc·txDiffuse | 2 |  |
| broofs.dds | 512×512 | BGRA32 | 10 | 1.40 | 0.64 | broofs·txDiffuse | 1 |  |
| fpost.dds | 512×512 | BGRA32 | 10 | 1.40 | 0.64 | fpost·txDiffuse | 3 |  |
| brail.dds | 512×512 | BGRA32 | 10 | 1.40 | 0.64 | brail·txDiffuse | 2 |  |
| fwire.dds | 512×512 | BGRA32 | 10 | 1.40 | 0.64 | fwire·txDiffuse | 1 |  |
| fgate.dds | 512×512 | BGRA32 | 10 | 1.40 | 0.64 | fgate·txDiffuse | 1 |  |
| ml_det_v6_firme.dds | 512×4096 | DXT1 | 8 | 1.40 | 0.64 | ditchwall·txDetailR, ditchwall·txDetailG, ditchwall·txDetailB … | 444 |  |
| ml_det_v6_firme_g.dds | 512×4096 | DXT1 | 8 | 1.40 | 0.64 |  | 0 |  |
| ml_det_v6_firme_b.dds | 512×4096 | DXT1 | 8 | 1.40 | 0.64 |  | 0 |  |
| ml_det_v6_firme_a.dds | 512×4096 | DXT1 | 8 | 1.40 | 0.64 |  | 0 |  |
| stone.dds | 1024×1024 | DXT1 | 11 | 0.70 | 0.32 | stone·txDiffuse | 16 |  |
| nbark.dds | 256×512 | BGRA32 | 10 | 0.70 | 0.32 | nbark·txDiffuse | 1 |  |
| usnea.dds | 512×256 | BGRA32 | 10 | 0.70 | 0.32 | usnea·txDiffuse | 1 |  |
| ml_t_R.dds | 1024×1024 | DXT1 | 9 | 0.70 | 0.32 | loose·txDetailR, loose·txDetailG, loose·txDetailB … | 100 | ml_t_G.dds, ml_t_B.dds, ml_t_A.dds |
| ml_t_G.dds | 1024×1024 | DXT1 | 9 | 0.70 | 0.32 |  | 0 | ml_t_R.dds, ml_t_B.dds, ml_t_A.dds |
| ml_t_B.dds | 1024×1024 | DXT1 | 9 | 0.70 | 0.32 |  | 0 | ml_t_R.dds, ml_t_G.dds, ml_t_A.dds |
| ml_t_A.dds | 1024×1024 | DXT1 | 9 | 0.70 | 0.32 |  | 0 | ml_t_R.dds, ml_t_G.dds, ml_t_B.dds |
| tc_0_0.dds | 1024×1024 | DXT1 | 9 | 0.70 | 0.32 | tc_0_0·txDiffuse | 9 |  |
| tc_60_0.dds | 1024×1024 | DXT1 | 9 | 0.70 | 0.32 | tc_60_0·txDiffuse | 11 |  |
| tc_0_60.dds | 1024×1024 | DXT1 | 9 | 0.70 | 0.32 | tc_0_60·txDiffuse | 13 |  |
| tc_60_60.dds | 1024×1024 | DXT1 | 9 | 0.70 | 0.32 | tc_60_60·txDiffuse | 15 |  |
| tc_120_60.dds | 1024×1024 | DXT1 | 9 | 0.70 | 0.32 | tc_120_60·txDiffuse | 17 |  |
| mk_rs_0.dds | 128×512 | BGRA32 | 10 | 0.35 | 0.16 |  | 0 |  |
| mk_rs_1.dds | 128×512 | BGRA32 | 10 | 0.35 | 0.16 |  | 0 |  |
| mk_rs_2.dds | 128×512 | BGRA32 | 10 | 0.35 | 0.16 |  | 0 |  |
| mk_rs_3.dds | 128×512 | BGRA32 | 10 | 0.35 | 0.16 |  | 0 |  |
| mk_rs_4.dds | 128×512 | BGRA32 | 10 | 0.35 | 0.16 |  | 0 |  |
| mk_rs_5.dds | 128×512 | BGRA32 | 10 | 0.35 | 0.16 |  | 0 |  |
| fade_pozo.dds | 256×256 | BGRA32 | 9 | 0.35 | 0.16 | fade_pozo·txDiffuse | 1 |  |
| puddle.dds | 256×256 | BGRA32 | 9 | 0.35 | 0.16 | puddle·txDiffuse | 3 |  |
| ml_det_v6_firme_nm.dds | 256×2048 | DXT1 | 7 | 0.35 | 0.16 | ditchwall·txDetailNM, side_c·txDetailNM, tc_0_0·txDetailNM … | 111 |  |
| tc_120_0.dds | 512×512 | DXT1 | 8 | 0.17 | 0.08 | tc_120_0·txDiffuse | 5 |  |
| tc_180_60.dds | 512×512 | DXT1 | 8 | 0.17 | 0.08 | tc_180_60·txDiffuse | 2 |  |
| tc_0_120.dds | 512×512 | DXT1 | 8 | 0.17 | 0.08 | tc_0_120·txDiffuse | 1 |  |
| tc_60_120.dds | 512×512 | DXT1 | 8 | 0.17 | 0.08 | tc_60_120·txDiffuse | 8 |  |
| tc_120_120.dds | 512×512 | DXT1 | 8 | 0.17 | 0.08 | tc_120_120·txDiffuse | 6 |  |
| tc_180_120.dds | 512×512 | DXT1 | 8 | 0.17 | 0.08 | tc_180_120·txDiffuse | 1 |  |
| ml_flat.dds | 64×64 | DXT1 | 5 | 0.00 | 0.0 | rs_0·txDetailR, rs_0·txDetailG, rs_0·txDetailB … | 132 |  |
| ml_flat_nm.dds | 4×4 | BGRA32 | 3 | 0.00 | 0.0 | rs_0·txDetailNM, rs_1·txDetailNM, rs_2·txDetailNM … | 33 |  |
| ml_mask.dds | 4×4 | DXT1 | 1 | 0.00 | 0.0 | loose·txMask, ditchbot·txMask, ditchwall·txMask … | 169 |  |
| ml_black.dds | 4×4 | DXT1 | 1 | 0.00 | 0.0 |  | 0 |  |
