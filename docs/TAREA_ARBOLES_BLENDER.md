# Tarea I — Árboles reales de Tierra del Fuego hechos en Blender (pedido de Lucas, 23/11 23:01)

Pedido: "Hacé una auditoría de cómo se ven los árboles, revisá cómo mejorarlos; si es necesario crearlos de 0 con Blender, asignáselo a OpenCode con las fotos que tenemos."
Decisión de Claude: **sí, se crean de cero en Blender.** Los árboles actuales se reemplazan por una biblioteca de modelos.
Regla de aprobación (la misma de siempre): se aprueba solo viéndolo **en AC** al lado de las fotos de Lucas. Se itera las veces que haga falta.

## 1. Auditoría del sistema actual (código: `src/core.js` buildTrees, `src/app.js` makeTreeTex2/makeLeafAtlas/makeBarkTex/buildPhotoTreeAtlas)
| Pieza | Cómo está hoy | Problema contra las fotos |
|---|---|---|
| Tronco | Tubo de 5–8 lados, textura de corteza **pintada por código** | La lenga real tiene corteza gris clara con líquenes, manchas oscuras y musgo en la base (fotos 7010–7012). La corteza pintada no tiene eso. |
| Hojas | Láminas cruzadas con un atlas de "manchas" (6400 círculos pintados por código) | Se ve como confeti o puntos, no como follaje en pisos. No hay hoja real. |
| Lejos (más de 200 m) | 2 planos cruzados con dibujo de canvas (pino de triángulos, arbusto, lenga) | Es un dibujo, no una foto ni un render. Desde la ruta, el bosque del fondo es lo que más se ve (6979–6981, 6993–6996). |
| Forma | Lenga adulta: 4–25 m, copa ancha (60–90 % de la altura) | Al borde del camino real **casi no hay lengas adultas con copa ancha**. Lo que hay es "renoval": troncos finos (10–25 cm) y rectos, muy juntos (1–2 m), con la copa solo arriba y muchas ramas secas abajo (7008–7018, 6997, 7037). Las adultas de copa ancha aparecen en claros y praderas (6968–6970, 7043). |
| Borde del camino | Franja de "arbusto" denso | En las fotos los troncos llegan hasta el cordón o la cuneta, con hojarasca, ramas caídas y troncos tirados (7008, 7013, 7014). |
| Muertos y caídos | Tronco caído solo en 4 % de los casos (tier A); no hay árboles secos en pie | Los árboles secos grises en pie y los troncos caídos son típicos de TDF (7043, 7004). |
| Ñire y arbustos | Arbusto genérico de varios tallos | El ñire es bajo, retorcido y de copa irregular (6962–6964). El calafate y la mata negra son bolas densas. |
| AC | Hojas con ksPerPixelAT, sin capturas de árboles en AC hasta hoy | **No hay evidencia visual en AC**: Río Grande es estepa y no tiene bosque. Hay que armar una escena de prueba. |

Conclusión: el sistema de distribución (dónde van, densidad, claros, distancia al camino, niveles de detalle A/B/C) sirve y se mantiene. **Se reemplaza lo que se ve**: modelos, corteza, hojas y la versión lejana.

## 2. Qué crear en Blender (biblioteca `assets/arboles/`)
Blender 4.5 portable, que ya usamos. Generar por script Python (geometry nodes o malla procedural) para que sea reproducible por semilla. Sin modelos ni texturas de terceros sin licencia verificada.

| ID | Especie / forma | Fotos guía | Variantes |
|---|---|---|---|
| L_REN | Lenga renoval: tronco fino y recto, 8–14 m, copa solo en el tercio de arriba, ramas secas abajo | 7008–7018, 6997, 7037, 6978 | 6 |
| L_ADU | Lenga adulta: 15–25 m, tronco 40–80 cm, copa ancha en pisos horizontales | 6968, 6969, 6970, 7043 | 4 |
| L_SEC | Lenga seca en pie: gris plateado, sin hojas, ramas quebradas | 7043, 7004 | 3 |
| L_CAI | Tronco caído con ramas, sobre la hojarasca | 7013, 7014, 7008 | 3 |
| NIRE | Ñire: 2–6 m, retorcido, varios troncos, copa irregular | 6962–6964, 6999, 7001 | 4 |
| ARB | Calafate / mata negra: bola densa de 0,5–1,5 m | 6992, 7034, 7035 | 4 |
| PISO | Hojarasca, ramitas y musgo bajo el bosque (textura y calcos) | 7005–7009, 7010 | 1 set |

Niveles de detalle (presupuesto máximo por árbol):
- **LOD0** (hasta 40 m): lenga hasta 4.000 triángulos, ñire hasta 2.500, arbusto hasta 800. Ramas reales y racimos de hojas en tarjetas con alfa.
- **LOD1** (40–200 m): hasta 25 % de LOD0.
- **LOD2** (más de 200 m): impostor de 3 planos con la imagen **renderizada en Blender del mismo modelo** (color + normal + alfa), no dibujado por código.

## 3. Texturas (todas de fotos propias de Lucas)
- **Corteza de lenga**: recortar de 7010, 7011, 7012 (troncos de frente). Pasar a textura que repita sin costura y probar con las compuertas G0, G1 y G2. Variante seca: gris plateado.
- **Hojas**: racimos de hojas de lenga (hoja de 2–3 cm, borde dentado, verde medio algo amarillento) modelados en Blender y horneados a un atlas con alfa. El color se calibra con la media y la varianza del follaje en 6969, 6995 y 7037. Versión otoño (rojo/ocre) e invierno (sin hojas), que ya existen como opción de época.
- **Piso del bosque**: hojarasca marrón-gris con ramitas, de 7005–7009.
- Compuerta G1: nada extraño en las texturas (celular, pie, auto). Las fotos 7006, 7007, 7047 tienen celular y pie: no usar esas zonas.

## 4. Integración (generador liviano, lo pesado en el ZIP)
- El generador solo guarda **posición, especie, variante, escala y giro** de cada árbol. El visor 3D usa la versión LOD2 o una simple: tiene que verse bien, no ideal.
- Las mallas LOD0/LOD1 se copian y se unen recién **al exportar** (AC KN5 y RBR), agrupadas por zona para que AC no dibuje de más.
- Se mantiene buildTrees (distribución), con cambios:
  - Borde del camino en zonas de bosque: renoval pegado al cordón (1–2 m entre troncos), con ramas caídas y algunos troncos tirados.
  - Mezcla por zona: renoval 60–70 %, adultas 10–15 % (más en claros), secas 5–10 %, ñire en bordes abiertos y laderas.
  - Pinos: fuera en Tierra del Fuego.
- Las especies y variantes se eligen con la semilla de variantes (Tarea H): no cambia el manejo, pero suma variedad entre sesiones.

## 5. Prueba en AC (obligatoria, sin tocar Parque Nacional)
- **Prohibido regenerar o exportar Parque Nacional.** Armar una escena de prueba nueva: `arboles_test` (nombre de 20 bytes o menos), recta de 400 m de ripio con bosque a los dos lados y un claro con lengas adultas.
- Capturas con el pipeline, misma cámara y altura que las fotos:
  1. camino adelante con túnel de bosque (comparar con 6978 y 7009);
  2. lateral desde la ventanilla al renoval (7011, 7015);
  3. claro con lengas adultas (6969);
  4. borde de bosque lejos, a más de 200 m (6993, 6995).
- Armar hoja lado a lado (foto real | AC) en `docs/evidence/arboles_v1/`.
- FPS: medir con el mismo auto y la misma vuelta. No puede bajar más de 10 % respecto de la escena con los árboles actuales.
- Repetir en RBR (tramo de prueba nuevo, sin tocar 7006/7007 ni Tracks.ini), cuando Lucas pueda probar.

## 6. Compuertas para darlo por bueno
1. Al lado de la foto se lee como lenga o ñire (forma, corteza, densidad), no como "árbol genérico".
2. No se ven puntos, discos ni láminas de canto desde la ruta. Cero árboles de láminas dentro de 40 m.
3. Repetición: no hay dos árboles iguales seguidos dentro de 30 m.
4. Luz: sin follaje negro ni blanco quemado. El tronco muestra relieve.
5. FPS dentro del margen.
6. Peso del generador: no aumenta más de 2 MB. Lo pesado va solo en el ZIP.

## 7. Entregables
- `tools/arboles/` con los scripts de Blender reproducibles, más `assets/arboles/` (modelos LOD0/1/2, texturas, `MANIFIESTO_ARBOLES.json` con origen y licencia de cada textura).
- `docs/arboles/INFORME_ARBOLES_V1.md` con hoja de contacto de modelos (render en Blender con 4 vistas) y hoja de comparación en AC.
- No commit, no push, no cambiar de rama. No sobrescribir nada existente.

Orden sugerido: 0) capturar en AC los árboles actuales en `arboles_test` como línea base → 1) L_REN + corteza → 2) prueba AC → 3) resto de especies → 4) impostores → 5) integración export.
