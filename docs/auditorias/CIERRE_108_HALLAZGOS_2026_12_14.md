# CIERRE DE LOS 108 HALLAZGOS (14/12/2026)

Clasificación pedida en la misión del 14/12. Parte del estado verificado en `ESTADO_108_HALLAZGOS.md` (auditor independiente + actualización del 14/12) y separa los PENDIENTES según quién o qué los destraba. No se cambió ningún estado para mejorar las estadísticas: un PENDIENTE sigue pendiente aunque se sepa cómo resolverlo.

| ID | Hallazgo | Estado verificado | Categoría de cierre | Nota |
|---|---|---|---|---|
| Categoría | Cantidad |
|---|---|
| Corregido, pendiente de validación | 28 |
| Pendiente, solucionable sin el usuario | 20 |
| Pendiente de decisión de Lucas | 21 |
| Pendiente de prueba en Assetto Corsa | 16 |
| Resuelto y validado | 17 |
| Ya no aplica | 6 |

Total: 108. (Conteo actualizado el 14/12 después de la tarea de cierre de los «solucionables sin Lucas»: ver la sección final.)

| GEO-01 | Los costados se pliegan en horquillas de R ≤ 8 m (caras invertidas en | RESUELTO Y VALIDADO | Resuelto y validado |  |
| GEO-02 | No se detecta cuando dos tramos del mismo recorrido quedan cerca (zigz | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| GEO-03 | El suavizado del eje corta las esquinas y no se mide contra el trazado | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| GEO-04 | El bombeo está apagado: la calzada es plana en todo su ancho | PENDIENTE | Pendiente de decisión de Lucas | bombeo (D) |
| GEO-05 | El peralte automático viene en 0 y no tiene transición de diseño | PENDIENTE | Pendiente de decisión de Lucas | peralte automático: valor por defecto |
| GEO-06 | Guardaganado, baches y lomos editados se muestrean cada 2 m (aliasing) | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| GEO-07 | El «salto» es una loma suavizada sin rampa de despegue y con compresió | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| GEO-08 | Serrucho limitado por la resolución de la malla (limitación ya documen | PENDIENTE | Pendiente, solucionable sin el usuario | serrucho limitado por malla (documentado) · 14/12: no se hizo: refinar filas en frenadas cambia la malla física (KN5) de pistas existentes y pide conducción |
| GEO-09 | Ancho variable sin sobreancho en curva y con transiciones fijas | PENDIENTE | Pendiente de decisión de Lucas | sobreancho en curva: cambia la forma |
| GEO-10 | Talud y desmonte acotados a ±1,2/1,5 m en laderas fuertes | PENDIENTE | Pendiente de decisión de Lucas | taludes más altos: cambia la forma (relacionado con D-4) |
| GEO-11 | El chequeo automático no mira la geometría en planta | RESUELTO Y VALIDADO | Resuelto y validado |  |
| GEO-12 | El suavizado vertical por defecto (40 m) aplana crestas cortas reales | OBSOLETO | Ya no aplica |  |
| PROC-01 | Semillas reproducibles: andan en el mismo motor, pero el hash con seno | OBSOLETO | Ya no aplica |  |
| PROC-02 | Patrones procedurales sin semilla: se repiten en todas las pistas y va | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| PROC-03 | La variedad de bordes (A/B/C/D y 6 variantes) solo existe en Río Grand | PENDIENTE | Pendiente de decisión de Lucas | bordes A/B/C/D fuera de Río Grande: cambia el aspecto |
| PROC-04 | El tipo de borde se sortea sin mirar el terreno ni la curva | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| PROC-05 | «Variante de la pista» tiene solo 3 valores y usa la misma semilla par | PENDIENTE | Pendiente de decisión de Lucas | variantes de pista: diseño |
| PROC-06 | Variantes entre sesiones (`variador`) existen fuera del generador y no | PENDIENTE | Pendiente de decisión de Lucas | variador entre sesiones: alcance |
| PROC-07 | No existe una medida de dificultad | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| PROC-08 | Faltan barridos automáticos de semillas y geometrías extremas | RESUELTO Y VALIDADO | Resuelto y validado |  |
| PROC-09 | No hay una biblioteca de escenarios de prueba versionada | RESUELTO Y VALIDADO | Resuelto y validado |  |
| PROC-10 | El paisaje regional procedural se suma al DEM real | PENDIENTE | Pendiente de decisión de Lucas | paisaje regional sobre el DEM: diseño |
| PROC-11 | Generación procedural del trazado (sin mapa) | OBSOLETO | Ya no aplica |  |
| TER-01 | El horizonte (15 km) es siempre estepa ocre, aunque el tramo sea bosqu | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| TER-02 | No se detectan mallines ni turberas que OSM no tenga mapeados | PENDIENTE | Pendiente, solucionable sin el usuario | mallines por topografía (grande) · 14/12: no se hizo: cambia la imagen del terreno de pistas existentes (grande) |
| TER-03 | Los árboles ignoran el límite altitudinal del bosque (que sí existe pa | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| TER-04 | La línea de nieve del terreno es una curva de nivel exacta, sin exposi | PENDIENTE | Pendiente, solucionable sin el usuario | línea de nieve con exposición (visual) · 14/12: no se hizo: cambia la imagen (nieve) de pistas existentes |
| TER-05 | Exposición solar (solana/umbría) no existe en ninguna regla del ecosis | PENDIENTE | Pendiente, solucionable sin el usuario | solana/umbría (grande) · 14/12: no se hizo: cambia vegetación e imagen de pistas existentes (grande) |
| TER-06 | Regla "más alto = más seco" del terreno es dudosa en relieve de montañ | PENDIENTE | Pendiente de decisión de Lucas | regla altura/seco: criterio ecológico |
| TER-07 | Rocas: solo junto al camino, sin afloramientos ni litología | PENDIENTE | Pendiente, solucionable sin el usuario | afloramientos (grande) · 14/12: no se hizo: agrega geometría al KN5 de pistas existentes (grande) |
| TER-08 | "Paisaje regional" crea vegas y cañadones sin agua ni suelo húmedo, so | PENDIENTE | Pendiente de decisión de Lucas | paisaje regional: diseño |
| TER-09 | Viento: dirección fija "oeste" para cualquier lugar y misma inclinació | PENDIENTE | Pendiente, solucionable sin el usuario | viento por lugar · 14/12: no se hizo: cambia la inclinación de la vegetación (KN5) de pistas existentes |
| TER-10 | El hillshade horneado del campo lejano ilumina desde el sudeste | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| CLI-01 | "Nieve" en la UI simple no produce nieve en casi ninguna pista patagón | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| CLI-02 | Charcos de cuneta de agua líquida junto a calzada con nieve/hielo | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| CLI-03 | La humedad del tramo sale del brillo relativo del satélite (por rankin | PENDIENTE | Pendiente, solucionable sin el usuario | humedad topográfica (grande) · 14/12: no se hizo: cambia humedad, colores y pisos de pistas existentes (grande) |
| CLI-04 | El hielo se ubica por ruido puro, no donde se forma | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| CLI-05 | Lluvia estática: agarre reducido global + RainFX dinámico pueden sumar | BLOQUEADO POR VALIDACIÓN EXTERNA | Pendiente de prueba en Assetto Corsa |  |
| CLI-06 | No hay evolución temporal: "Después de la lluvia" = lluvia × 0,7 en to | PENDIENTE | Pendiente, solucionable sin el usuario | evolución temporal (grande) · 14/12: no se hizo: cambia agarre e imagen con lluvia (grande) |
| CLI-07 | Oscurecido "mojado" global: alcanza todo el mapa (incl. horizonte) y n | PENDIENTE | Pendiente, solucionable sin el usuario | oscurecido mojado global · 14/12: no se hizo: cambia la imagen mojada aprobada de pistas existentes |
| CLI-08 | Niebla y visibilidad solo existen en la vista web; la pista no comunic | PENDIENTE | Pendiente, solucionable sin el usuario | niebla a CSP por pista · 14/12: no se hizo: cambia el ext_config y el aspecto en AC; la niebla de CSP depende del clima del juego |
| CLI-09 | Estación, clima y nieve son controles independientes sin coherencia | PENDIENTE | Pendiente de decisión de Lucas | coherencia estación/clima/nieve: diseño de UI |
| CLI-10 | Agua del barro aparece aun con clima "Seco" | PENDIENTE | Pendiente de decisión de Lucas | agua del barro con seco (D-6) |
| SUP-01 | DAMPING de barro, nieve, tierra y charcos fuera de la calibración medi | BLOQUEADO POR VALIDACIÓN EXTERNA | Pendiente de prueba en Assetto Corsa |  |
| SUP-02 | Barro y tierra sin tipo de superficie CSP; MUD no existe en CSP | PENDIENTE | Pendiente de prueba en Assetto Corsa | tipo CSP para barro/tierra: depende de SurfacesFX (apagado) |
| SUP-03 | El mapa normal de barro, tierra y nieve sale del color, no de un relie | PENDIENTE | Pendiente de decisión de Lucas | normales de barro/nieve: cambia el aspecto aprobado |
| SUP-04 | Repetición cada 3–4 m en los pisos con material propio | PENDIENTE | Pendiente de decisión de Lucas | repetición: cambia texturas aprobadas |
| SUP-05 | En el barro, el «compactado» de la textura no coincide con las rodadas | PENDIENTE | Pendiente de decisión de Lucas | compactado vs rodadas: aspecto |
| SUP-06 | Barro seco: grietas fuertes y surcos con agua al mismo tiempo | PENDIENTE | Pendiente de decisión de Lucas | barro seco con grietas y agua: aspecto aprobado |
| SUP-07 | Transición de calcos de rodada: corte recto y hueco de 2 m en cada cam | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| SUP-08 | Nieve por altura sin histéresis (actualiza X5) | PENDIENTE | Pendiente de prueba en Assetto Corsa | histéresis de nieve: visual en AC |
| SUP-09 | Hielo: agarre sin definir y capa de hielo solo visual | BLOQUEADO POR VALIDACIÓN EXTERNA | Pendiente de prueba en Assetto Corsa |  |
| SUP-10 | Calcos transparentes apilados: orden y parpadeo no validados en movimi | PENDIENTE | Pendiente de prueba en Assetto Corsa | calcos en movimiento: AC |
| SUP-11 | Costo de geometría del barro: unas 8 veces más triángulos de piso por | PENDIENTE | Pendiente, solucionable sin el usuario | costo de geometría del barro (optimización) · 14/12: triángulos ya medidos (a5.js); lo que falta es FPS en 3–5 km de barro dentro de AC. Reducir la piel cambia el KN5 y el barro aprobado |
| SUP-12 | Tono de la huella en ripio seco: más oscura que el piso, contra la ref | PENDIENTE | Pendiente de decisión de Lucas | tono de huella en ripio: aspecto aprobado |
| HUE-01 | Surcos físicos del barro: hasta ~15,5 cm más labio de ~7 cm con «Camio | BLOQUEADO POR VALIDACIÓN EXTERNA | Pendiente de prueba en Assetto Corsa |  |
| HUE-02 | En el barro, lo que se ve no coincide con lo que se pisa: lomos hasta | PENDIENTE | Pendiente de decisión de Lucas | reducir lo visible o subir lo físico: requiere aprobar y manejar |
| HUE-03 | Surcos de 13 cm pegados al borde del camino: escalón con la banquina | PENDIENTE | Pendiente de decisión de Lucas | surcos junto al borde: cambia la forma |
| HUE-04 | La compactación cambia la malla, pero el agarre solo sigue a la pasada | PENDIENTE | Pendiente de prueba en Assetto Corsa | agarre por celdas: sentirlo manejando |
| HUE-05 | Frenadas y derrapes: solo existen en hielo con clavos y en nieve | PENDIENTE | Pendiente de prueba en Assetto Corsa | frenadas/derrapes: visual + manejo |
| HUE-06 | El material desplazado no se acumula: el máximo manda y desaparece baj | PENDIENTE | Pendiente, solucionable sin el usuario | acumulación de material (visual) · 14/12: no se hizo: cambia la imagen del barro/ripio aprobada |
| HUE-07 | El desfase lateral entre calco y surco vuelve cerca de los bordes | PENDIENTE | Pendiente, solucionable sin el usuario | desfase calco/surco cerca de bordes · 14/12: no se hizo: cambia la posición de los calcos (imagen) en pistas existentes |
| HUE-08 | Salidas al pasto y agua de los huellones: solo visuales | PENDIENTE | Pendiente de prueba en Assetto Corsa | salidas y agua físicas: manejo |
| HUE-09 | Huellones con «Camiones»: las pasadas de curva también se multiplican | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| HUE-10 | Resolución de la malla física frente al surco: verificada sin defecto | OBSOLETO | Ya no aplica |  |
| HUE-11 | La documentación de huellas está desactualizada respecto del código | RESUELTO Y VALIDADO | Resuelto y validado | 14/12 6a2e12d: tabla generada desde RODADAS.PERFIL (tools/tabla_huellas.js) en 02_RODADAS_Y_MATERIALES.md; hue11_tabla_huellas.test.js la mantiene al día |
| AC-01 | Dedupe de texturas: la lista de texturas usadas se arma con los alias | RESUELTO Y VALIDADO | Resuelto y validado |  |
| AC-02 | No hay una compuerta automática de «el KN5 carga» antes de llevarlo a | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| AC-03 | Hielo y nieve: el agarre se reduce dos veces si CSP SurfacesFX está ac | BLOQUEADO POR VALIDACIÓN EXTERNA | Pendiente de prueba en Assetto Corsa |  |
| AC-04 | Lluvia: el agarre mojado fijo puede sumarse a RainFX, y RainFX no está | BLOQUEADO POR VALIDACIÓN EXTERNA | Pendiente de prueba en Assetto Corsa |  |
| AC-05 | El LEEME del ZIP se contradice con lo que exporta | RESUELTO Y VALIDADO | Resuelto y validado |  |
| AC-06 | `map.png` hace caer la exportación si no hay contorno | RESUELTO Y VALIDADO | Resuelto y validado | 14/12 e84fe96: sin contorno el ZIP sale sin map.png/outline.png, con aviso y map.ini neutro; ac06_mapa_sin_contorno.test.js corre el tramo real de la exportación |
| AC-07 | Costados transitables con DIRT_ADDITIVE=1 y marcados como pista válida | PENDIENTE | Pendiente de prueba en Assetto Corsa | DIRT_ADDITIVE en costados: manejo |
| AC-08 | Colisiones: hay mucha geometría física, pero nadie midió cuántos trián | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación | 14/12 a70255f: el preflight mide triángulos físicos, por km y caras < 10 cm (aud3_e2e: 207 527 tris/km, 4 527 caras chicas en GRAVEL). Falta la prueba humana (cordón, choque con árbol) |
| AC-09 | Biblioteca fusionada: una malla por material para todo el tramo, sin c | PENDIENTE | Pendiente, solucionable sin el usuario | biblioteca por celdas/LOD (grande) · 14/12: no se hizo: reagrupar BIB por celdas cambia la estructura del KN5 |
| AC-10 | ext_config y materiales: código muerto y tests rotos sin resolver | RESUELTO Y VALIDADO | Resuelto y validado | 14/12 5b14f24: reflejoCsp borrado; ext_config idéntico byte a byte (6 casos); tests del exportador ya resueltos en SEG-06; test en v10_horizonte_estepa |
| AC-11 | Tramos largos en AC: KN5 de varios GB y 20 km nunca llegó a cargarse | PENDIENTE | Pendiente de prueba en Assetto Corsa | tramos largos en AC: carga real |
| AC-12 | Texturas con alfa y normales del KN5 en BGRA32 sin comprimir | PENDIENTE | Pendiente, solucionable sin el usuario | texturas BGRA32 sin comprimir (requiere medir calidad) · 14/12: medido en superficies_barro23: 17 texturas BGRA32 = 45,3 MB de 136,5 MB (fade_road, tuft, tree, leaves×3, banner 5,6 MB c/u). Comprimir cambia el KN5 y el alfa del follaje: no se hizo |
| REN-01 | Vista 3D en blanco en el tramo de 10 km: cada material con detalle sub | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| REN-02 | Si se pierde el contexto WebGL, la vista se rearma igual y vuelve a ca | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| REN-03 | Fugas de texturas GPU al liberar o rearmar la vista | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| REN-04 | El visor dibuja todas las mallas a cualquier distancia: ignora `m.lod` | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| REN-05 | Exportar 20 km falla sin diagnóstico; no hay perfil de memoria por eta | PENDIENTE | Pendiente, solucionable sin el usuario | diagnóstico por etapa (instrumentación en curso) · 14/12: instrumentación existe (EXPORT.mark + mem, EXPORT_PERF); falta correr 8 km en Chrome (no entra en la memoria de esta nube) |
| REN-06 | El perfil liviano arranca con > 10 km: un tramo de 10,0 km no lo activ | PENDIENTE | Pendiente, solucionable sin el usuario | umbral del perfil liviano (> 10 vs ≥ 10 km) · 14/12: no se hizo: «≥ 10» solo cambia el caso de 10,000 km exactos; el escalonado propuesto cambia la exportación (KN5) de pistas existentes |
| REN-07 | Generación incremental: hay piezas, pero el recálculo completo sigue e | PENDIENTE | Pendiente, solucionable sin el usuario | generación incremental (grande) · 14/12: no se hizo: grande y con riesgo de determinismo byte a byte |
| REN-08 | Un objeto por cada 100 m y por material: muchas mallas en AC y en el v | PENDIENTE | Pendiente, solucionable sin el usuario | mallas por objeto (grande) · 14/12: no se hizo: fusionar mallas visuales cambia la estructura del KN5 |
| UX-01 | Las fases 1 y 2 de la auditoría UX están hechas pero sin cerrar: los d | RESUELTO Y VALIDADO | Resuelto y validado |  |
| UX-02 | Hay dos interfaces vivas: la clásica (por defecto) y la V2 (`?ui=v2`), | PENDIENTE | Pendiente de decisión de Lucas | fusionar V2 y clásica |
| UX-03 | La V2 dice «listo» aunque el resultado esté desactualizado: su huella | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| UX-04 | En la V2, la exportación por streaming (Chrome/Edge) nunca queda en «l | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| UX-05 | Autoguardado de una sola ranura: puede pisar el trabajo que se ofrecía | RESUELTO Y VALIDADO | Resuelto y validado |  |
| UX-06 | Si el autoguardado falla, la interfaz clásica no avisa | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| UX-07 | El deshacer está partido en dos sistemas que no se hablan | PENDIENTE | Pendiente de decisión de Lucas | deshacer unificado: diseño de interacción |
| UX-08 | De los controles, 0 están desconectados pero 191 están «conectados sin | PENDIENTE | Pendiente, solucionable sin el usuario | 14/12 fc458bb: los 19 geo_* probados con RELIEF.at/microAt reales (ux08_geo_interruptores.test.js). Hallazgo: geo_serrucho_zonas sin efecto (bug `zs > 0`), arreglo cambia el KN5 ⇒ Lucas. Faltan los demás controles; envP* = controles sin función (Lucas) |
| UX-09 | Diagnóstico de errores: 53 `catch` vacíos y ningún manejador global | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| UX-10 | Accesibilidad resuelta «por detrás», sin prueba humana | PENDIENTE | Pendiente de prueba en Assetto Corsa | accesibilidad: prueba humana |
| SEG-01 | XSS almacenado: un `.pista.json` puede ejecutar código a través de los | RESUELTO Y VALIDADO | Resuelto y validado |  |
| SEG-02 | `loadProject` no valida tipos ni rangos y no es transaccional | RESUELTO Y VALIDADO | Resuelto y validado |  |
| SEG-03 | El proyecto no registra la versión de la app, así que una pista guarda | RESUELTO Y VALIDADO | Resuelto y validado |  |
| SEG-04 | El build no se puede reproducir desde git: `index.html` sale sin las t | RESUELTO Y VALIDADO | Resuelto y validado |  |
| SEG-05 | Respaldo: 94 commits sin push y archivos clave sin versionar | BLOQUEADO POR VALIDACIÓN EXTERNA | Pendiente de prueba en Assetto Corsa |  |
| SEG-06 | Las 17 fallas de `node --test` no son «viejas» todas por igual: 6 falt | RESUELTO Y VALIDADO | Resuelto y validado |  |
| SEG-07 | Los tests miran el texto del código, no su comportamiento, y no hay CI | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| SEG-08 | `LICENCIAS_DATOS.txt` del ZIP dice que las texturas son «generadas por | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| SEG-09 | `docs/LICENCIAS_ASSETS.md` quedó viejo con respecto a las dependencias | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| SEG-10 | Dependencias: versiones al día salvo three r128; Google Fonts externo | OBSOLETO | Ya no aplica |  |
| SEG-11 | Integridad de la exportación: buena base, pero no hay control de finit | RESUELTO Y VALIDADO | Resuelto y validado |  |
| SEG-12 | Token de Mapillary: corregido, con un riesgo que queda | OBSOLETO | Ya no aplica |  |


## Actualización 14/12/2026 — cierre de los 24 «solucionables sin el usuario»

Worktree `/tmp/wt_c` desde `1389a27`. Regla: no cambiar física, visuales aprobados ni el KN5/imagen de pistas existentes; lo que lo haría queda documentado en la fila.

| ID | Antes | Ahora | Evidencia | Commit |
|---|---|---|---|---|
| AC-06 | Pendiente, solucionable | Resuelto y validado | `tests/ac06_mapa_sin_contorno.test.js` (4): ejecuta el tramo real de la exportación con `R.outline = []`; con contorno `map.ini` sale idéntico | e84fe96 |
| AC-10 | Pendiente, solucionable | Resuelto y validado | `reflejoCsp` borrado; `cspExtConfig` idéntico byte a byte en 6 combinaciones; test nuevo en `v10_horizonte_estepa.test.js` | 5b14f24 |
| HUE-11 | Pendiente, solucionable | Resuelto y validado | `tools/tabla_huellas.js` + `tests/hue11_tabla_huellas.test.js` (2) | 6a2e12d |
| AC-08 | Pendiente, solucionable | Corregido, pendiente de validación | `info.fisica` en kn5_auditoria/preflight + pytest; medido en aud3_e2e y superficies_rodadas3/barro23 | a70255f |
| UX-08 | Pendiente, solucionable | Pendiente, solucionable (avance) | `tests/ux08_geo_interruptores.test.js` (20 + 1 todo): 18/19 geo_* con efecto comprobado | fc458bb |

**Hallazgo nuevo (UX-08):** `RELIEF.at` (`src/app.js`) hace `const zs = this.serr(d); if (zs > 0) …` y `serr()` devuelve un objeto dentro de la zona: la comparación es siempre falsa, así que las «zonas de serrucho al azar» (`geometria.serrucho_zonas`) nunca se aplicaron (desde `65063f3`) y `geo_serrucho_zonas` no hace nada. Con `if (zs)` los 20 casos pasan. No se corrigió: agrega serrucho a la malla física de todas las pistas (cambia el KN5) ⇒ decisión de Lucas.

**No cerrados (19):** GEO-08, TER-02, TER-04, TER-05, TER-07, TER-09, CLI-03, CLI-06, CLI-07, CLI-08, HUE-06, HUE-07, AC-09, REN-08 (cambian el KN5 o la imagen de pistas existentes o el aspecto aprobado); SUP-11 (falta FPS en AC), AC-12 (medido; comprimir cambia el KN5 y el alfa del follaje), REN-05 (falta correr 8 km en Chrome: no entra en esta nube), REN-06 (el ≥ solo afecta 10,000 km exactos; el escalonado cambia la exportación), REN-07 (grande, riesgo de determinismo). Motivo de cada uno en su fila.

Tests al cierre: `node --test tests/*.test.js` = 461 pass / 0 fail / 5 skip / 7 todo (antes 435/0/5/6; el todo nuevo es serrucho_zonas); `pytest` = 96 pass / 2 skip (antes 95/2).
