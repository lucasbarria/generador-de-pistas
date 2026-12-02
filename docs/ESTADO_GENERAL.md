# Estado general — Generador de pistas (Río Grande) — actualizado 30/11/2026 14:55 (Claude)

Pedido de Lucas: en cada reporte, incluir estas tres listas (Ya tenemos / Falta / Se puede mejorar).

## Reporte 30/11 16:35 (Claude)
- Árboles: los OBJ de la biblioteca salían ACOSTADOS (eje Y de Blender leído como norte). Corregido en biblioteca.js; a <40 m ya no se dibuja el árbol procedural encima (test18).
- Pasto: más matas de coirón 3D (0,2–0,8 m, hasta 16 m del borde) y GrassFX ya no las oculta; GrassFX más alto (SHAPE_SIZE 1,6) (test19).
- Camino: huellas y franja central emparejadas en la máscara (test20).
- Capturas: el "cartel" era el menú de pausa de AC; clic en Reanudar lo saca (queda la app Essentials abajo). Lucas pidió no seguir con esto.
- Pendiente: piso por zonas, S3/cordón/pasto, RBR 7008, UI P0, Gol Power.

## Reporte 30/11 15:45 (Claude)
- Piso del camino: tierra compactada beige con piedras ralas, tile 8 m (det_ripio_T_tierra_8m_v1.dds); lomo central suavizado en la máscara del export (sin línea en el medio). Color en AC 151/145/133 (foto 7040 más clara/neutra).
- Relieve: piedras 3D visuales de 3–12 cm, más en el borde, LOD 40 m (stone: 172k tris).
- Fundidos calzada→borde (fade_road oscurecido 0,78), banquina/fondo→pared, pared→pasto.
- Campo lejano tc_*: ya no recibe la curva de calzada; media [95,88,54] ocre (antes [26,23,15] casi negro). test17.
- Pendiente: franja clara entre huellas (si molesta), S3/cordón/pasto, piso por zonas, cartel de sesión en capturas, RBR 7008, UI P0, Gol Power.

## Reporte 30/11 14:55 (Claude, con la terminal de OpenCode sin usar el modelo)
- PBR: revertidos core.js y parametros_fisicos.json del incidente 24/11; borrada assets_fuente\texturas_fotos\20261125_opencode (autorizado por Lucas).
- Costados NEGROS: causa = mips rotos (~4x mas oscuros) en las tiles tf_* de origen. Mips regenerados (nivel 0 intacto). Resuelto (test08).
- Cuneta pixelada: la foto tf_cuneta_pared/fondo estaba dañada. Reemplazada por ripio con piedras derivado del S2 pedregoso (test09).
- Patrón del piso: tile del camino de 2 m → 8 m (4096 px, parches al azar rotados y fundidos, mismo tono). build.py + PHOTO_TILE_M=8 (test10).
- Transiciones: franjas de fundido visuales (alfa con ruido) en cada cambio de franja: calzada→borde, ripio→fondo→pared/banquina, pared→pasto (core.fadeStrips, app.fadeCanvas). test13 sin línea blanca.
- Suite: mismos 14 fallos preexistentes. Respaldos en _tmp_e2e/respaldos_20261130/. Pistas nuevas test08–test13 en AC.
- Pendiente: el cartel SESSION INFO/CONTROL en las capturas automáticas (no es el mouse ni ESC; solo afecta las capturas, no la pista). Terreno lejano (tc_*) oscuro y a 4 px/m.

## Reporte 30/11 (OpenCode sin tokens; sigue Claude)
- test07 (build 2026.11.30+a55cb8a) revisado por Claude contra fotos 7040/7013/6896: **RECHAZADO**.
  - Camino S2 pedregoso: piedras visibles, va bien (lo mejor del test).
  - La UI de AC sigue visible en las capturas (el informe decía "sin UI": falso).
  - Costados del camino casi negros (panel 21) y terreno oscuro con ruido sobre la cuneta (panel 22).
  - Dentro de la cuneta (panel 23): textura pixelada/en bloques (mips o UV de la cuneta), nada que ver con 6896.
  - Cielo azul de dibujo vs. fotos nubladas.
- Sombras duras: se ACEPTAN (7040/7013 son de sol). No invertir en controlador Lua de WFX.

## ✅ Ya tenemos
- Fusión biblioteca en KN5 (BIB_BARK/LEAVES/ROCK).
- NaN 187 → 0. UV isotrópico (fin del piso estirado).
- Cuneta del generador con variantes aleatorias, montículo y piedras P1–P5 (colisión ≥25 cm); test02 sin caras >60°.
- Camino v2 S2 pedregoso (det_ripio_T_s2pedregoso_v1.dds) con piedras visibles.
- Pipeline AC: export, instalación como pista nueva, capturas, paneles contra fotos.
- Piso RBR 7006/7007 aprobado; cielo nublado 8_rio_grande_nublado aprobado.

## ⏳ Falta
- Ocultar el cartel de sesión en las capturas automáticas.
- Terreno lejano tc_* oscuro (26,23,15) y de baja resolución.
- Usar clima nublado aprobado en las capturas para comparar con 6896/6872.
- Texturas: S3 gris-beige, cara del cordón (falla G2), pasto ocre (v2 candidato).
- Piso por zonas visible en AC; UI P0 del generador; prueba RBR 7008.
- Decisiones de Lucas (PBR): revertir 2 archivos del incidente 24/11 y borrar carpeta assets_fuente\texturas_fotos\20261125_opencode\ en pbr.
- Baja prioridad: velocidad Gol Power 170–180 km/h (docs/TAREA_VELOCIDAD_GOL.md).

## 💡 Se puede mejorar
- Lengas: copas más abiertas (v2).
- Brillo del camino al sol algo alto.
- Coirón con GrassFX en AC.
- Tiempo de generar (~9 min) → meta < 1 min.
- Chequeo automático antes de exportar (BIB_ > 0, sin NaN, sin caras >60°).
