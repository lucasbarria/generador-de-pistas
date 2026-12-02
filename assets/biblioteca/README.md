# Texturas de bosque — Claude v1 (24/11, mientras OpenCode Go estaba sin cuota)

Fuente: fotos propias de Lucas, Parque Nacional (HEIC en assets_fuente/fotos_parque_nacional/heic). Sin terceros.

| Archivo | Fuente | Tamaño | Uso |
|---|---|---|---|
| lenga_corteza_albedo.png / _normal.png | IMG_7010 (tronco central, 2 alturas unidas con costura de corte mínimo) | 512×735, periódica X/Y | corteza de lenga (L_REN/L_ADU), U alrededor del tronco |
| suelo_bosque_hojarasca_albedo.png / _normal.png | IMG_7005 (2 zonas sin la piedra grande ni objetos) | 1024×1024, periódica | piso de bosque bajo renoval |

Proceso (`tile.py`): sacar sombreado de baja frecuencia (cilindro/luz), unir zonas con costura de corte mínimo, hacer periódica con corte mínimo en X e Y, normal desde luminancia (Sobel).

Estado: BORRADOR de Claude, no aprobado en AC. Pendiente para OpenCode:
- Pasar compuertas G0/G1/G2. En el suelo se repite una rama grande a 2×2: probablemente falle G0; en AC usar tile ≥ 2 m y variación macro.
- Probar en AC sobre L_REN (Tarea I) y comparar con 7010/7011/7015.
- Variante seca (gris plateado) para L_SEC: desaturar y aclarar la corteza.

## Agregado 16:45 — campo lejano de estepa (reemplazo propuesto de estepa_ocre_lejana_v1, que fue rechazada)
- `estepa_lejana_macro_v1_2k.png` (2048², periódica): manchas grandes de paja, pasto y ocre oscuro, con vetas alargadas, pocas vegas verde apagado y puntos de coirón. Colores calibrados con lo medido en el informe del horizonte: paja [176,166,124] y pasto [152,144,104], llevados un poco más cálidos. Es procedural, no foto: en Río Grande no hay tomas del horizonte, son todas de cerca.
- Uso: solo en la malla lejana `far_terreno`, con la corrección de niebla y cielo del spec §5. No sirve para el campo cercano.
- Intenté también una cuneta desde la foto RG 6893 y la descarté yo: quedó lavada y con hojas repetidas.

## Agregado 17:00 — cuneta y roca (reemplazo de las texturas de bordes v5 rechazadas)
- `cuneta_tierra_ramitas_7013_albedo/_normal.png` (1024², periódica): de IMG_7013, la zona de la cuneta sin la camioneta ni la piedra grande. Tierra gris con ripio fino, ramitas y hojitas secas. Tapé la rama blanca grande, que se notaba al repetirse. Uso: fondo de cuneta y pie del cordón en Parque Nacional.
- `roca_piedra_grande_7006_albedo/_normal.png` (512², periódica): superficie de la piedra de IMG_7006 (sin el celular), blanco-grisácea con líquenes. Uso: piedras grandes v3c (bigstones) con mapeo triplanar, tono variable por piedra.
- Hoja: `hoja_contacto_claude_v2_cuneta_roca.jpg` (foto | textura 2×2).
- Estado: borrador de Claude; validar con G0/G1/G2 y en AC.

## Agregado 17:15 — L_REN v1 (lenga renoval) hecho en Blender 5.3 por Claude
- `L_REN_v1.blend` y `L_REN_v1_6variantes.obj/.mtl`: 6 variantes por semilla (100–105), de 9 a 13 m. Tronco fino curvado con UV cilíndrica, la corteza de 7010, ramas secas bajas con corteza seca y copa solo en el tercio de arriba, hecha de racimos en pisos casi horizontales.
- Peso: 890–1.160 triángulos por árbol, LOD0 muy por debajo del tope de 4.000.
- `lenga_hojas_atlas_2x2.png`: atlas de 4 ramitas en zigzag con hojas dentadas chicas, de colores medidos en el follaje de IMG_7011 (p10–p90). Procedural: no hay foto de hojas contra el cielo con resolución suficiente.
- Scripts reproducibles: `lren.py` (modelo y vista previa) y `hojas.py` (atlas).
- Vista previa: `L_REN_v1_preview.png` y `L_REN_v1_vs_foto7011.jpg`.
- Pendiente: LOD1/LOD2 (impostor), copas un poco más claras y abiertas, exportar a KN5 y probar en `arboles_test` de AC. Este v1 cubre solo la forma y los materiales.
- Autocrítica (Claude, comparando con 7011): NO aprobado. (1) En la foto los troncos son más oscuros, gris verdoso; en el render se ven blancos, por la corteza demasiado clara y la luz. (2) Las copas reales son verde claro y abiertas; las del render son manchas oscuras y compactas: hacen falta más racimos chicos y separados, y más translucidez. (3) El renoval real crece en matas de 2 a 5 troncos desde una misma base, a 0,5–1 m entre sí: falta agregarlo.

## L_REN v2 (17:25): correcciones de la autocrítica
- Corteza v2 (`lenga_corteza_v2_albedo.png`), gris verdosa más oscura. Base: tronco medido en IMG_7011 [78,73,61], subido para la luz de sol de AC.
- Hojas v2 (`lenga_hojas_v2_atlas_2x2.png`) más claras (p50–p90 de 7011), traslucidez 0,55 y racimos más chicos y separados.
- Matas de 2 a 5 troncos por base, con troncos más finos (radio 4,5–8,5 cm) inclinados hacia el camino. Ramas secas finas, oscuras y quebradas.
- Escena de prueba `L_REN_v2_escena.blend`: franja de bosque de 40 m al borde del camino, 187 troncos. Vista desde 1,5 m de altura como la foto: `L_REN_v2_vs_foto7011.jpg`.
- Estado: mejoró mucho en forma, densidad e inclinación. Pendiente: (1) las copas de la fila se ven como una pared verde compacta; en la foto entra luz entre las hojas, así que hay que espaciar más los racimos y hacer que algunos árboles tengan menos hojas. (2) Hacer el impostor LOD2 y exportar a KN5 para probar en AC.
- v3 (17:35): la densidad de hojas varía por árbol (0,35–0,9) y los racimos están más abiertos (`L_REN_v3_vs_foto7011.jpg`). A lo lejos todavía se ve la pared verde compacta. El próximo paso conviene hacerlo en AC con LOD e impostor: en Cycles, sin niebla ni cielo, no se puede juzgar del todo.

## L_REN v4 (17:50), pedido de Lucas: más aleatoriedad, árboles caídos y ramas sobre el camino
- Posiciones irregulares, con distancia mínima de 1,3 m entre matas, claros y bordes desparejos. Las matas tienen 1 a 5 troncos de alturas distintas (6–14 m) e inclinación propia.
- 12 % de lengas secas en pie: sin hojas, con corteza seca.
- 14 troncos caídos (L_CAI) con muñones de ramas, de 2,5 a 8 m. Algunos llegan hasta el borde de la cuneta.
- Los árboles del borde (x < 4,2 m) tienen 0 a 3 ramas bajas (1–3 m de alto) que se meten 1,5–3,2 m hacia el camino, con curva, ramitas y algunas hojas. Si el auto va muy pegado a la cuneta las roza. DECISIÓN DE LUCAS (16:53): estas ramas van SIN colisión ni golpe, solo visuales. El auto las atraviesa.
- Archivos: `lren4.py`, `L_REN_v4_escena.blend`, `L_REN_v4_vista_camino.png`, `L_REN_v4_vs_foto7011.jpg`.

## Impostor LOD2 (18:00)
- `L_REN_impostor_LOD2_atlas.png` (2048×512 RGBA): 4 matas típicas de lenga renoval, cada una de frente y de costado, con cámara ortográfica de 15 m de alto. Renderizado del mismo modelo, no dibujado. Uso: árboles a más de 200 m, en 2 o 3 planos cruzados; la base de la imagen es el suelo. Script: `imp.py`.

## ÑIRE v1 (18:15)
- `NIRE_v1_4variantes.obj` y `nire.py`: arbusto o arbolito de 2,2 a 4,5 m. Tiene 3 a 7 tallos retorcidos desde la base, abiertos hacia los costados, y la copa densa, redondeada e irregular, como la mata verde oscura de IMG_6963. Usa los mismos materiales que L_REN v2.
- Peso: unos 2.240 triángulos por planta, debajo del tope de 2.500 para el ñire.
- Comparación: `NIRE_v1_vs_foto6963.jpg`. Pendiente: copa un poco más clara y bordes menos recortados; probarlo en AC en bordes abiertos y laderas.

## L_ADU v1 y ARB v1 (18:25)
- `L_ADU_v1_2variantes.obj`: lenga adulta de 15 a 22 m. El tronco de 50–75 cm se abre en 2 a 4 ramas gruesas a 3–6 m y la copa es ancha, en pisos horizontales (rasgo típico de la lenga). Pesa unos 3.500 triángulos, debajo del tope de 4.000. Comparación: `L_ADU_v1_vs_foto6969.jpg`.
- `ARB_v1_4variantes.obj`: calafate o mata negra, bola densa de 0,5 a 1,5 m. Pesa unos 300 triángulos.
- Script: `adulta.py`. Pendiente: copa adulta más espesa y oscura en la parte de adentro, ramas que caen y tronco más oscuro.

## Cordón y pasto (17:15), reemplazo de tf_cordon_ripio_v5 y tf_pasto_ralo_v5
- `cordon_ripio_7040_albedo/_normal.png` (1024², periódica): ripio suelto amontonado del cordón de IMG_7040, sin espejo ni auto. Tapé la piedra grande, que se repetía. Uso: caras del cordón en triángulo y la banquina.
- `pasto_verde_7022_albedo/_normal.png` (1024², periódica): pasto verde con hojas de IMG_7022 (Parque Nacional), sin la franja del camino. Reemplacé los dientes de león con pasto vecino para que no se repitan manchas amarillas. Uso: pasto al costado del cordón en Parque Nacional. Para la estepa de Río Grande hace falta un pasto ocre seco cercano; para lo lejano está la estepa macro.
- Hoja: `hoja_contacto_claude_v3_cordon_pasto.jpg` (foto | textura 2×2, para cada una).

## MAQUETA de borde v1 (17:40): cómo debería verse en AC (objetivo visual para OpenCode)
- `MAQUETA_borde_v1.blend` y `maqueta.py`: 40 m de camino con la sección del SPEC_CORDON_TRIANGULAR (franja de ripio suelto, cordón en triángulo con cresta que varía, cortes y caída al pasto), piedras al pie con la textura de roca 7006 y el renoval v4 pegado al cordón, con ramas sobre el camino.
- Comparación: `MAQUETA_borde_v1_vs_foto7016.jpg`.
- Pendiente: (1) el camino usa la misma textura que el cordón; en AC va el piso de ripio aprobado, más liso y con huellas. (2) Faltan las piedras grandes sobre la cara del cordón y el sotobosque oscuro de ramas secas entre los troncos (en 7016 es muy notorio). (3) Cielo y niebla.
- MAQUETA v2 (17:50): agregué piedras grandes sobre la cara interior del cordón, sotobosque de ramas secas entre troncos (0–2 m, más denso junto al borde) y hojarasca oscura bajo el bosque. Archivos: `maqueta2.py`, `MAQUETA_borde_v2.blend`, `MAQUETA_borde_v2_vs_foto7016.jpg`. El sotobosque todavía se ve menos denso que en la foto: en AC conviene sumarle tarjetas de ramitas con alfa, que pesan menos que los tubos.

## ROCAS: 5 tipos × 3 variantes (pedido de Lucas, 17:26)
| Tipo | Tamaño | Forma | Tri | Texturas |
|---|---|---|---|---|
| P1_bloque_anguloso | 0,40–0,65 m | bloque partido de caras planas | 320 | blanca 7006 / gris 7013 / ocre |
| P2_canto_redondeado | 0,15–0,28 m | canto rodado liso | 320 | gris / blanca / gris oscuro |
| P3_laja_plana | 0,30–0,50 m | laja chata con bordes rotos | 320 | gris / gris oscuro / ocre |
| P4_piedra_partida | 0,12–0,22 m | piedra mediana angulosa | 80 | blanca / gris / ocre |
| P5_piedrita | 0,05–0,10 m | ripio grueso | 80 | gris / blanca / gris oscuro |
- Cada piedra sale enterrada un 25 % (no flota). El material usa mapeo triplanar (Box): no se estira en ninguna cara.
- Archivos: `ROCAS_<tipo>.obj` (las 3 variantes en cada uno), `ROCAS_5tipos.blend`, `rocas.py`, textura nueva `roca_gris_7013_albedo/_normal.png`, presentación `ROCAS_5tipos_presentacion.png` y `ROCAS_5tipos_vs_foto7016.jpg`.
- Para el generador: al repartirlas, sortear tipo, variante, giro (0–360°), escala ×0,7–1,4 e inclinación ±15° por semilla. Así 15 mallas dan miles de piedras distintas. Mezcla sugerida para el pie del cordón: P5 50 %, P4 25 %, P2 12 %, P3 8 %, P1 5 %. Las P1 y P3 grandes solo en cuneta y cordón.
