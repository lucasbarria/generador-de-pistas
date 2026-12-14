# CIERRE DE LOS 108 HALLAZGOS (14/12/2026)

Clasificación pedida en la misión del 14/12. Parte del estado verificado en `ESTADO_108_HALLAZGOS.md` (auditor independiente + actualización del 14/12) y separa los PENDIENTES según quién o qué los destraba. No se cambió ningún estado para mejorar las estadísticas: un PENDIENTE sigue pendiente aunque se sepa cómo resolverlo.

| ID | Hallazgo | Estado verificado | Categoría de cierre | Nota |
|---|---|---|---|---|
| Categoría | Cantidad |
|---|---|
| Corregido, pendiente de validación | 27 |
| Pendiente, solucionable sin el usuario | 24 |
| Pendiente de decisión de Lucas | 21 |
| Pendiente de prueba en Assetto Corsa | 16 |
| Resuelto y validado | 14 |
| Ya no aplica | 6 |

Total: 108.

| GEO-01 | Los costados se pliegan en horquillas de R ≤ 8 m (caras invertidas en | RESUELTO Y VALIDADO | Resuelto y validado |  |
| GEO-02 | No se detecta cuando dos tramos del mismo recorrido quedan cerca (zigz | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| GEO-03 | El suavizado del eje corta las esquinas y no se mide contra el trazado | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| GEO-04 | El bombeo está apagado: la calzada es plana en todo su ancho | PENDIENTE | Pendiente de decisión de Lucas | bombeo (D) |
| GEO-05 | El peralte automático viene en 0 y no tiene transición de diseño | PENDIENTE | Pendiente de decisión de Lucas | peralte automático: valor por defecto |
| GEO-06 | Guardaganado, baches y lomos editados se muestrean cada 2 m (aliasing) | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| GEO-07 | El «salto» es una loma suavizada sin rampa de despegue y con compresió | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| GEO-08 | Serrucho limitado por la resolución de la malla (limitación ya documen | PENDIENTE | Pendiente, solucionable sin el usuario | serrucho limitado por malla (documentado) |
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
| TER-02 | No se detectan mallines ni turberas que OSM no tenga mapeados | PENDIENTE | Pendiente, solucionable sin el usuario | mallines por topografía (grande) |
| TER-03 | Los árboles ignoran el límite altitudinal del bosque (que sí existe pa | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| TER-04 | La línea de nieve del terreno es una curva de nivel exacta, sin exposi | PENDIENTE | Pendiente, solucionable sin el usuario | línea de nieve con exposición (visual) |
| TER-05 | Exposición solar (solana/umbría) no existe en ninguna regla del ecosis | PENDIENTE | Pendiente, solucionable sin el usuario | solana/umbría (grande) |
| TER-06 | Regla "más alto = más seco" del terreno es dudosa en relieve de montañ | PENDIENTE | Pendiente de decisión de Lucas | regla altura/seco: criterio ecológico |
| TER-07 | Rocas: solo junto al camino, sin afloramientos ni litología | PENDIENTE | Pendiente, solucionable sin el usuario | afloramientos (grande) |
| TER-08 | "Paisaje regional" crea vegas y cañadones sin agua ni suelo húmedo, so | PENDIENTE | Pendiente de decisión de Lucas | paisaje regional: diseño |
| TER-09 | Viento: dirección fija "oeste" para cualquier lugar y misma inclinació | PENDIENTE | Pendiente, solucionable sin el usuario | viento por lugar |
| TER-10 | El hillshade horneado del campo lejano ilumina desde el sudeste | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| CLI-01 | "Nieve" en la UI simple no produce nieve en casi ninguna pista patagón | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| CLI-02 | Charcos de cuneta de agua líquida junto a calzada con nieve/hielo | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| CLI-03 | La humedad del tramo sale del brillo relativo del satélite (por rankin | PENDIENTE | Pendiente, solucionable sin el usuario | humedad topográfica (grande) |
| CLI-04 | El hielo se ubica por ruido puro, no donde se forma | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| CLI-05 | Lluvia estática: agarre reducido global + RainFX dinámico pueden sumar | BLOQUEADO POR VALIDACIÓN EXTERNA | Pendiente de prueba en Assetto Corsa |  |
| CLI-06 | No hay evolución temporal: "Después de la lluvia" = lluvia × 0,7 en to | PENDIENTE | Pendiente, solucionable sin el usuario | evolución temporal (grande) |
| CLI-07 | Oscurecido "mojado" global: alcanza todo el mapa (incl. horizonte) y n | PENDIENTE | Pendiente, solucionable sin el usuario | oscurecido mojado global |
| CLI-08 | Niebla y visibilidad solo existen en la vista web; la pista no comunic | PENDIENTE | Pendiente, solucionable sin el usuario | niebla a CSP por pista |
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
| SUP-11 | Costo de geometría del barro: unas 8 veces más triángulos de piso por | PENDIENTE | Pendiente, solucionable sin el usuario | costo de geometría del barro (optimización) |
| SUP-12 | Tono de la huella en ripio seco: más oscura que el piso, contra la ref | PENDIENTE | Pendiente de decisión de Lucas | tono de huella en ripio: aspecto aprobado |
| HUE-01 | Surcos físicos del barro: hasta ~15,5 cm más labio de ~7 cm con «Camio | BLOQUEADO POR VALIDACIÓN EXTERNA | Pendiente de prueba en Assetto Corsa |  |
| HUE-02 | En el barro, lo que se ve no coincide con lo que se pisa: lomos hasta | PENDIENTE | Pendiente de decisión de Lucas | reducir lo visible o subir lo físico: requiere aprobar y manejar |
| HUE-03 | Surcos de 13 cm pegados al borde del camino: escalón con la banquina | PENDIENTE | Pendiente de decisión de Lucas | surcos junto al borde: cambia la forma |
| HUE-04 | La compactación cambia la malla, pero el agarre solo sigue a la pasada | PENDIENTE | Pendiente de prueba en Assetto Corsa | agarre por celdas: sentirlo manejando |
| HUE-05 | Frenadas y derrapes: solo existen en hielo con clavos y en nieve | PENDIENTE | Pendiente de prueba en Assetto Corsa | frenadas/derrapes: visual + manejo |
| HUE-06 | El material desplazado no se acumula: el máximo manda y desaparece baj | PENDIENTE | Pendiente, solucionable sin el usuario | acumulación de material (visual) |
| HUE-07 | El desfase lateral entre calco y surco vuelve cerca de los bordes | PENDIENTE | Pendiente, solucionable sin el usuario | desfase calco/surco cerca de bordes |
| HUE-08 | Salidas al pasto y agua de los huellones: solo visuales | PENDIENTE | Pendiente de prueba en Assetto Corsa | salidas y agua físicas: manejo |
| HUE-09 | Huellones con «Camiones»: las pasadas de curva también se multiplican | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| HUE-10 | Resolución de la malla física frente al surco: verificada sin defecto | OBSOLETO | Ya no aplica |  |
| HUE-11 | La documentación de huellas está desactualizada respecto del código | PENDIENTE | Pendiente, solucionable sin el usuario | documentación de huellas |
| AC-01 | Dedupe de texturas: la lista de texturas usadas se arma con los alias | RESUELTO Y VALIDADO | Resuelto y validado |  |
| AC-02 | No hay una compuerta automática de «el KN5 carga» antes de llevarlo a | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| AC-03 | Hielo y nieve: el agarre se reduce dos veces si CSP SurfacesFX está ac | BLOQUEADO POR VALIDACIÓN EXTERNA | Pendiente de prueba en Assetto Corsa |  |
| AC-04 | Lluvia: el agarre mojado fijo puede sumarse a RainFX, y RainFX no está | BLOQUEADO POR VALIDACIÓN EXTERNA | Pendiente de prueba en Assetto Corsa |  |
| AC-05 | El LEEME del ZIP se contradice con lo que exporta | RESUELTO Y VALIDADO | Resuelto y validado |  |
| AC-06 | `map.png` hace caer la exportación si no hay contorno | PENDIENTE | Pendiente, solucionable sin el usuario | map.png sin contorno |
| AC-07 | Costados transitables con DIRT_ADDITIVE=1 y marcados como pista válida | PENDIENTE | Pendiente de prueba en Assetto Corsa | DIRT_ADDITIVE en costados: manejo |
| AC-08 | Colisiones: hay mucha geometría física, pero nadie midió cuántos trián | PENDIENTE | Pendiente, solucionable sin el usuario | medir triángulos de colisión (herramienta) |
| AC-09 | Biblioteca fusionada: una malla por material para todo el tramo, sin c | PENDIENTE | Pendiente, solucionable sin el usuario | biblioteca por celdas/LOD (grande) |
| AC-10 | ext_config y materiales: código muerto y tests rotos sin resolver | PENDIENTE | Pendiente, solucionable sin el usuario | código muerto de ext_config |
| AC-11 | Tramos largos en AC: KN5 de varios GB y 20 km nunca llegó a cargarse | PENDIENTE | Pendiente de prueba en Assetto Corsa | tramos largos en AC: carga real |
| AC-12 | Texturas con alfa y normales del KN5 en BGRA32 sin comprimir | PENDIENTE | Pendiente, solucionable sin el usuario | texturas BGRA32 sin comprimir (requiere medir calidad) |
| REN-01 | Vista 3D en blanco en el tramo de 10 km: cada material con detalle sub | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| REN-02 | Si se pierde el contexto WebGL, la vista se rearma igual y vuelve a ca | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| REN-03 | Fugas de texturas GPU al liberar o rearmar la vista | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| REN-04 | El visor dibuja todas las mallas a cualquier distancia: ignora `m.lod` | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| REN-05 | Exportar 20 km falla sin diagnóstico; no hay perfil de memoria por eta | PENDIENTE | Pendiente, solucionable sin el usuario | diagnóstico por etapa (instrumentación en curso) |
| REN-06 | El perfil liviano arranca con > 10 km: un tramo de 10,0 km no lo activ | PENDIENTE | Pendiente, solucionable sin el usuario | umbral del perfil liviano (> 10 vs ≥ 10 km) |
| REN-07 | Generación incremental: hay piezas, pero el recálculo completo sigue e | PENDIENTE | Pendiente, solucionable sin el usuario | generación incremental (grande) |
| REN-08 | Un objeto por cada 100 m y por material: muchas mallas en AC y en el v | PENDIENTE | Pendiente, solucionable sin el usuario | mallas por objeto (grande) |
| UX-01 | Las fases 1 y 2 de la auditoría UX están hechas pero sin cerrar: los d | RESUELTO Y VALIDADO | Resuelto y validado |  |
| UX-02 | Hay dos interfaces vivas: la clásica (por defecto) y la V2 (`?ui=v2`), | PENDIENTE | Pendiente de decisión de Lucas | fusionar V2 y clásica |
| UX-03 | La V2 dice «listo» aunque el resultado esté desactualizado: su huella | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| UX-04 | En la V2, la exportación por streaming (Chrome/Edge) nunca queda en «l | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| UX-05 | Autoguardado de una sola ranura: puede pisar el trabajo que se ofrecía | RESUELTO Y VALIDADO | Resuelto y validado |  |
| UX-06 | Si el autoguardado falla, la interfaz clásica no avisa | CORREGIDO, SIN VALIDACIÓN COMPLETA | Corregido, pendiente de validación |  |
| UX-07 | El deshacer está partido en dos sistemas que no se hablan | PENDIENTE | Pendiente de decisión de Lucas | deshacer unificado: diseño de interacción |
| UX-08 | De los controles, 0 están desconectados pero 191 están «conectados sin | PENDIENTE | Pendiente, solucionable sin el usuario | 191 controles: test de efecto (parcial en FASE3_UX_CONTROLES) |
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
