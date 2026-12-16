# M6-A — Matriz de recuperabilidad

Niveles (mismos que el informe que verá el usuario, misión §5):

- **R** = recuperado directamente, está en los bytes;
- **A** = reconstruido automáticamente con un procedimiento determinista a partir de lo recuperado;
- **I** = inferido con incertidumbre, se muestra con su nivel de confianza;
- **M** = requiere intervención manual;
- **N** = no recuperable con los datos disponibles.

La columna «Modo A» supone que además del KN5 están el `.pista.json` del generador y los archivos de la carpeta de la pista.

La columna «Verificado» dice con qué test se comprobó. «—» significa que todavía no se comprobó.

## Formato y geometría

| Componente | Solo KN5 (modo B) | Modo A | Cómo / por qué | Verificado |
|---|---|---|---|---|
| Versión, cabecera | R | R | bytes 0–13 | m6_kn5_lector (f03 v6) |
| Jerarquía de nodos y nombres | R | R | árbol en preorden | f05, f06 |
| Matrices locales y de mundo | R (local) / A (mundo) | R/A | producto `local·padre` | f05 (TREE_3) |
| Vértices: posición, normal, UV, tangente | R | R | 44 B por vértice | ida y vuelta byte a byte |
| Índices / triángulos | R | R | u16; si están fuera de rango se marcan y no se usan | f08 |
| Mallas con huesos (pesos, huesos, 8 bytes finales) | R (se conservan) | R | clase 3; el generador **no** las edita | f05 |
| Caja local y de mundo | A | A | se calcula desde los vértices | f01, f05 |
| Esfera de recorte, LOD, sombras, visible, transparente, renderizable, capa | R | R | campos de la malla | f05 (LOD 0/400) |
| Coordenadas en ejes del generador | A | A | `(x, -z, y)`, inversa exacta de buildKN5 | f01, buildkn5_ida_vuelta |
| Geometría sin pérdida al reexportar objetos no tocados | R | R | KN5ESCRITOR copia los bytes originales | prueba «editar 10002ROAD» |
| Geometría al reexportar por buildKN5 | A (triángulos y UV iguales) | A | las normales se recalculan, la jerarquía se aplana, las mallas físicas grandes se parten y **renombran** | buildkn5_ida_vuelta |

## Materiales y texturas

| Componente | B | A | Cómo / por qué | Verificado |
|---|---|---|---|---|
| Shader, blend, alphaTest, depth | R | R | | f03 |
| Propiedades (ksAmbient…, fresnel, mult*, valores A/B/C/D) | R | R | 40 B por propiedad | f03 |
| Mapas de textura (nombre, slot, archivo) | R | R | | f03 |
| Texturas embebidas (bytes exactos) | R | R | vista sin copia; se reescriben idénticas | ida y vuelta |
| Formato y dimensiones del DDS/PNG/JPG | R (cabecera) | R | sin decodificar píxeles | f01 |
| Texturas externas (archivo con el mismo nombre en la carpeta) | I | I | solo si el usuario elige la carpeta; que AC las use **no está verificado** | f04 |
| Texturas faltantes | N (se informan) | N/M | el usuario tiene que aportarlas | f07 |
| Textura y shader originales al pasar por buildKN5 | **N** | **N** | buildKN5 arma los materiales con el catálogo del generador (`TEX`, `MAT_SHADER`, `DETAIL`) | buildkn5_ida_vuelta: 0/3, 0/4 y 0/8 texturas conservadas; alphaTest perdido |
| Clase visual del material (asfalto, ripio, pasto…) | I | R (mat del generador) | modo B: nombre, shader, color medio y uso | — (M6-C) |

## Física y configuración

| Componente | B | A | Cómo / por qué | Verificado |
|---|---|---|---|---|
| Qué mallas son físicas y su KEY | I (sin surfaces.ini) / R (con él) | R | nombre `<dígitos><KEY>`; regla de prefijo inferida | f02, f10 |
| Agarre, amortiguación, vibración, validez (`surfaces.ini`) | **N** sin el archivo / R con él | R | no está en el KN5 | f10 (lectura de las KEY) |
| Puntos AC_* (salida, boxes, cronometraje) | R | R | nodos base; posición y dirección | f01, buildkn5_ida_vuelta |
| Línea de IA (`ai/fast_lane.ai`), cámaras, mapa | N (no están en el KN5) | R si están en la carpeta | archivos aparte; se detectan pero todavía no se leen | — |
| Efectos CSP (`ext_config.ini`, `_EXT_SURFACE_TYPE`) | N / R como texto | R como texto | se detectan; se analizan como texto | f10 |
| Scripts Lua | R como texto, **desactivados** | igual | nunca se ejecutan | f10 |

## Componentes de la pista (lo que el editor necesita)

| Componente | B | A | Cómo / por qué | Verificado |
|---|---|---|---|---|
| Trazado (eje del camino) | I | R si el proyecto trae la polilínea local; si no, I | modo B: desde la calzada (`m6_eje.js`); sin nombres, por geometría | m6_importacion_clasificacion (f09 vs f10: 0,08 m de error medio) |
| Ancho de calzada | I | R | modo B: sección transversal de la malla ROAD | m6_importacion_clasificacion (7,0 vs 7 m) |
| Altimetría del eje | A (la de la malla) | R (DEM y parámetros) | modo B: alturas de la geometría; **sin** la fuente ni su precisión | — |
| Peralte | I | I (medido; los parámetros están en el proyecto) | inclinación transversal de cada sección | informe de recuperabilidad; sin fixture peraltada todavía |
| Cunetas y banquinas (perfil) | I | R | modo B: secciones de las mallas DITCH/VERGE/SIDEVIS con nombres del generador; en KN5 ajenos, desde la geometría | — |
| Terreno cercano y lejano | I | R | por material, posición y distancia al eje | — |
| Vegetación, piedras, objetos | I (nombre, shader AT, tamaño) | R (parámetros de biblioteca y densidad) | modo B: mallas, no instancias paramétricas | — |
| Huellones, agua, barro (M3/M4) | I (mallas `fade_rodada*`, `puddle*`, `mud` del generador) / N (KN5 ajenos) | R (`rodadas`, `inputs`) | | — |
| Sectores (M5) | A (se crean de nuevo sobre el eje inferido) | A (M5 no está en main) | cada 100 m sobre el eje; objeto → sector por el centro de su tramo | m6_importacion_clasificacion |
| Parámetros de generación (semillas, perfiles, presets) | **N** | R | no quedan en el KN5 | — |
| Historial de cambios | N | N en el KN5; R en el `.rallyproject` | | m6_rallyproject |

**Regla.** Todo lo que figura como **I** se muestra como «estimado» y con su confianza. Nunca se presenta como «recuperado» (misión §4).
