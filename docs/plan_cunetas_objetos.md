# Cunetas en U y objetos de ambientación — auditoría y plan (06/12/2026)

Rama: `integration/phase-2-final`. Sin tocar el checkout PBR ni las evidencias de Parque Nacional.

## 1. Auditoría (cómo funciona hoy)

| Tema | Dónde | Estado |
|---|---|---|
| Perfil transversal de cuneta | `src/core.js` `sideProf()` → `prof.A/B/C/D` (10 puntos por tipo, mezcla vértice a vértice) | A = canal + cordón (`mound`), B = cuneta (honda/suave), C = banquina ancha + cordón, D = sin cuneta |
| Elección de forma | `ditchTypeAt` (edit `segc`, selector `#segForma`) + sorteo por tramos con transición `tr` | ok |
| Dimensiones por tramo | edit `section` (`#secD`, `#secW`, `#secT`) → `o.sectionAt` → `ov` en `sideProf` | **antes de hoy no llegaba a A/B (perfil C5)**: solo al perfil viejo |
| Suavizado longitudinal | `smooth1D` sobre profundidades, ruido `vn1` suavizado, transición de tipos `tr` m | ok, falta param. de irregularidad |
| Mallas | `ribbonMeshes` (S/B/W: ripio suelto, fondo, pared) + `fadeStrips` (fundidos con alfa) | normales por malla |
| Materiales | `MAP[ty][banda]` → física `CORDON|...`; export foto: `cunetaBytes/banqBytes/taludBytes`, `rbrPhotoBytes` | |
| Objetos | `src/objetos.js` `OB_TYPES` (árbol, casa, galpón, persona, público, piedra, cartel, cinta, cono, puente, lago) guardados en `S.placed` | sin troncos, ramas, arbustos, montículos, charcos, ni dispersión con semilla |
| Rocas/árboles de biblioteca | `src/biblioteca.js` (OBJ de rocas P2, árboles) | reutilizable para el catálogo |
| Exportación | `app.js` → KN5 (texturas, materiales, mallas), colisión por nombre (`WALL`, superficies física) | |
| Proyecto | `.pista.json` con `edits` + `placed` | compatible hacia atrás si los campos nuevos son opcionales |

## 2. Plan por etapas (cada una se valida en Assetto Corsa con capturas antes de seguir)

1. **Regla U + dimensiones editables** (en curso): A y B con fondo parabólico; profundidad, ancho y talud de la sección por tramo aplicados al perfil real; pared limitada a ≤ 45° (nunca zanja vertical). *test137/138*.
2. **Suavizado obligatorio y bordes**: labios redondeados (calzada→cuneta y cresta), suavizado longitudinal de profundidad/ancho por tramo editado, parámetros de irregularidad y erosión; sección «Cunetas» en la interfaz simple.
3. **Catálogo de objetos extensible** (`OB_CATALOG`: categoría, malla, material, colisión sí/no, enterrado %): rocas (chicas, medianas, grandes, grupos, semienterradas), troncos caídos, ramas, raíces, arbustos/calafate, matas, montículos, grava, barro/charco, pozos. Edición: mover, rotar, escalar, duplicar, borrar.
4. **Distribución procedural** con semilla reproducible (Poisson-disk + ruido), por zona (cuneta/talud/banquina/campo), densidad, escala y variación; sin patrones repetidos.
5. **Texturas y materiales nuevos** (corteza, madera, roca erosionada, barro, grava) con albedo + normal, escala física.
6. **Escenario de validación** (U de distintas medidas, objetos, erosión) + informe con capturas y estado real de la exportación.

Colisión: solo obstáculos relevantes (rocas medianas/grandes, troncos); lo chico es decoración.

## 3. Estado al 06/12 21:45 (fase 2 de Lucas: terreno con volumen)

| Fase | Estado | Validación |
|---|---|---|
| A auditoría | hecha (arriba) | — |
| B taludes con volumen | hecho: `taludes.encajonado` 1,3/1,7 m, `uso_modelo` 0,15; en A/C el campo sigue al talud y 2 puntos extra suben ~0,8 m en ~1 m tras el cordón; cresta de B redondeada; alto por tramo (`#secH`) | test143/146 (vista a lo largo: talud visible) |
| C suavizado/transiciones | degradé de color ripio→cuneta (fadeCanvas `SM`), fundido ripio 1 m sobre el fondo, suavizado de perfil existente | test136/137 |
| D cuneta en U | B en U (parábola), canal A en U, pared ≤45°, sección por tramo aplicada a A/B | test137/138, tests de perfil sin fallas nuevas |
| E microrrelieve | primer paso: 3 escalas (30 m / 5 m / 1,2 m) solo fuera de la cuneta, `o.microRelieve` | test147 |
| F materiales | ripio v5 beige, cuneta v4 marrón, banquina v2, talud v4 oliva (texturas de fotos) | test146 |
| G vegetación | pasto alto 70 % sobre todo el talud (3–5,8 m) | test146 |
| H interfaz | fila «Cuneta y talud» visible en modo simple (profundidad, ancho, banquina, alto y pendiente del talud por tramo); herramientas 🪵 Naturaleza y 🎲 Ambientación | — |
| Objetos (spec 1, §2–3) | hecho: `NAT_T` en `src/objetos.js` (tronco y roca semienterrada chocan; ramas, arbusto, calafate, piedras, montículo decorativos), duplicar/tamaño/giro/tipo, `natScatter` con semilla, grupos irregulares, zona cuneta/talud/campo | test148: 28 objetos exportados al KN5 (troncos `93xxWALL`, roca `9250WALL`, resto `OBJECTS_NAT_*`), apoyados en el terreno |
| Pendiente | texturas propias de corteza/barro, charcos, raíces, erosión editable por tramo, LOD | — |
| I/J export e informe | export KN5 verificado en cada test (cola automática) | capturas en `tools/pipeline/runs/` |

Backups: `_tmp_e2e/backups/core_pre_etapa1.js`, `core_pre_faseB.js`.

## 4. Auditoría geométrica (spec 3, 06/12 23:10) — causas del aspecto artificial

| # | Causa | Dónde | Efecto visible |
|---|---|---|---|
| 1 | Perfil transversal de pocos puntos (10 + 2 colas, A con montículo ~20) y secciones cada 2 m | `core.js` `sideProf`, `step = 2` | quiebres rectos a lo largo: cada columna es una línea paralela al camino |
| 2 | Materiales asignados POR COLUMNA del perfil (ripio suelto / fondo / pared / pasto) | `ribbonMeshes` + `cell()`/`MAP[ty][banda]` | franjas de color de ancho constante, sobre todo la marrón de la cuneta |
| 3 | Fundidos = tiras alfa paralelas al borde, ancho fijo (0,3–1 m) | `fadeStrips` | la transición también es una franja recta |
| 4 | Ruido longitudinal suave pero con poca amplitud transversal; el borde de cada material sigue la misma columna en todo el tramo | `vn1` en perfiles | bordes "de regla" |
| 5 | Terreno exterior en grilla de 4 m que se suma al perfil en `xe` | `core.js` ~1494 (`o.res`) | la ladera lejana es lisa y facetada, sin redondeos |
| 6 | Pasto 3D como planos cruzados verticales, no se inclinan con la normal; altura uniforme por fila | `app.js` TREES_tufts | matas "pinchadas" sobre la superficie, filas visibles |
| 7 | Curva de color del export (SOIL_GRADE + PHOTO_GAIN) satura amarillos/marrones; texturas tintadas a mano | `app.js` export foto | colores amarillentos/marrones intensos |
| 8 | Normales: cada malla (cinta) calcula las suyas; en las uniones entre cintas no se promedian | export KN5 | costuras de luz entre franjas |

### Plan propuesto (sin duplicar sistemas)
C. Perfil: remuestreo transversal adaptativo (más puntos en cunetas/crestas, menos en planos) + suavizado por spline monótona; normales promediadas en las uniones.
D. Taludes/cunetas: el límite entre materiales deja de ser una columna fija — se mueve con ruido 2D (±0,4 m) y se reparte por vértice (máscara), no por cinta.
E. Pasto inclinado según la normal, alturas por grupos, claros; piedras/troncos ya apoyados (test148).
F. Curva de color: bajar saturación del grade para suelos, textura de mezcla tierra+pasto con máscara en vez de tiras.
G. Escenario de prueba con 6 vistas (A–F) y medición del KN5 (pendientes, escalones, normales).

## 5. Estado spec 3 (06/12 23:45)
- Hecho: fundidos de ancho variable a lo largo (0,25–1,65 m, `fnz`), suelos 25–30 % menos saturados (cuneta v5, talud v5, banquina v3), normales promediadas en las uniones de mallas de suelo (antes del KN5), raíces expuestas y charcos en el catálogo. test150–152: export e instalación OK.
- Pendiente: perfil con más puntos en curvas, pasto inclinado según la pendiente, texturas propias de corteza/barro, erosión editable por tramo, LOD, escenario de 6 vistas.
- Backups: `_tmp_e2e/backups/core_pre_spec3.js`.
