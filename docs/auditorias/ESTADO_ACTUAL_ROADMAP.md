# ESTADO ACTUAL DEL ROADMAP

Inventario de la Fase 0 (13/12 16:50) actualizado al cierre de la misión (13/12 21:15, Buenos Aires).

## Estado del repositorio

- Rama `integration/phase-2-final`, HEAD `34c05a8` (docs de auditoría). Sincronizada con `origin` (push autorizado 16:44).
- Cambios sin commit: solo `index.html` y `version.json` (salida de `build.py`). Ningún otro proceso modifica el repo en la nube; en la PC la cola está libre (último: test368 FIN).
- Diferencia respecto del estado auditado: ninguna en código (solo se agregaron los dos documentos de auditoría). Por eso todos los hallazgos siguen con el estado de la auditoría salvo lo indicado.
- Tests: `node --test` 216 pass / 17 fail (mismas fallas). `pytest` 63 pass / 1 fail (evidencia ausente).
- Cola local: `_tmp_e2e\cola\` en la PC, `GeneradorPistas_Cola`; pruebas visuales hasta test368 en `docs/coordinacion/REGISTRO_COLA.md`.
- Protegidos (no tocar): Parque Nacional y su evidencia (`PN_PERF_PROFILE.json`), `rio_grande_produccion`, `baseline_rio_grande_export.zip`, `_tmp_e2e/*.pista.json`, rama `pbr-materiales`.

## Estados usados

PENDIENTE · IMPLEMENTADO SIN VALIDAR · IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE · VALIDADO VISUALMENTE · VALIDADO FÍSICAMENTE · BLOQUEADO · REQUIERE AUTORIZACIÓN · YA RESUELTO

## Tabla de los 108 hallazgos

| ID | Hallazgo | Estado en auditoría | Prioridad | Estado actual | Nota |
|---|---|---|---|---|---|
| GEO-01 | Los costados se pliegan en horquillas de R ≤ 8 m (caras invertidas en el centro de la curv | PRESENTA DEFECTOS | P1 | VALIDADO VISUALMENTE | escenarios limpios + horquillas en AC (test373) |
| GEO-02 | No se detecta cuando dos tramos del mismo recorrido quedan cerca (zigzags y curvas en S pa | NO EXISTE | P1 | VALIDADO VISUALMENTE | zigzag 14/20 limpios; test373 |
| GEO-03 | El suavizado del eje corta las esquinas y no se mide contra el trazado dibujado | EXISTE PARCIALMENTE | P2 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | desvío R5 2,71→1,47 m; compromiso documentado |
| GEO-04 | El bombeo está apagado: la calzada es plana en todo su ancho | PRESENTA DEFECTOS | P2 | PENDIENTE |  |
| GEO-05 | El peralte automático viene en 0 y no tiene transición de diseño | EXISTE PERO NO ESTÁ VALIDADO | P2 | IMPLEMENTADO SIN VALIDAR |  |
| GEO-06 | Guardaganado, baches y lomos editados se muestrean cada 2 m (aliasing) | PRESENTA DEFECTOS | P1 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | ediciones en filas de 0,5 m; medidas ±1 % |
| GEO-07 | El «salto» es una loma suavizada sin rampa de despegue y con compresión brusca al aterriza | EXISTE PERO NO ESTÁ VALIDADO | P2 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | forma rampa disponible en código; falta UI |
| GEO-08 | Serrucho limitado por la resolución de la malla (limitación ya documentada) | EXISTE PARCIALMENTE | P3 | PENDIENTE |  |
| GEO-09 | Ancho variable sin sobreancho en curva y con transiciones fijas | EXISTE PARCIALMENTE | P3 | PENDIENTE |  |
| GEO-10 | Talud y desmonte acotados a ±1,2/1,5 m en laderas fuertes | REQUIERE INVESTIGACIÓN | P2 | PENDIENTE |  |
| GEO-11 | El chequeo automático no mira la geometría en planta | EXISTE PARCIALMENTE | P1 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | tools/geo_validador.js |
| GEO-12 | El suavizado vertical por defecto (40 m) aplana crestas cortas reales | EXISTE Y FUNCIONA | P2 | YA RESUELTO |  |
| PROC-01 | Semillas reproducibles: andan en el mismo motor, pero el hash con seno no es portable | EXISTE Y FUNCIONA | P3 | YA RESUELTO |  |
| PROC-02 | Patrones procedurales sin semilla: se repiten en todas las pistas y variantes | PRESENTA DEFECTOS | P2 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | solo proyectos nuevos (patrones: 2) |
| PROC-03 | La variedad de bordes (A/B/C/D y 6 variantes) solo existe en Río Grande | EXISTE PARCIALMENTE | P2 | PENDIENTE |  |
| PROC-04 | El tipo de borde se sortea sin mirar el terreno ni la curva | PRESENTA DEFECTOS | P2 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | solo proyectos nuevos |
| PROC-05 | «Variante de la pista» tiene solo 3 valores y usa la misma semilla para todo | EXISTE PARCIALMENTE | P3 | PENDIENTE |  |
| PROC-06 | Variantes entre sesiones (`variador`) existen fuera del generador y no están probadas en A | EXISTE PERO NO ESTÁ VALIDADO | P2 | IMPLEMENTADO SIN VALIDAR |  |
| PROC-07 | No existe una medida de dificultad | NO EXISTE | P3 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | dificultadTramo por km (pesos estimados) |
| PROC-08 | Faltan barridos automáticos de semillas y geometrías extremas | EXISTE PARCIALMENTE | P1 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | barrido de 50 semillas |
| PROC-09 | No hay una biblioteca de escenarios de prueba versionada | EXISTE PARCIALMENTE | P2 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | 15+2 escenarios |
| PROC-10 | El paisaje regional procedural se suma al DEM real | EXISTE PARCIALMENTE | P3 | PENDIENTE |  |
| PROC-11 | Generación procedural del trazado (sin mapa) | NO CONVIENE IMPLEMENTAR | ? | BLOQUEADO (no conviene) |  |
| TER-01 | El horizonte (15 km) es siempre estepa ocre, aunque el tramo sea bosque o montaña | PRESENTA DEFECTOS | P1 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | horizonte por cota/bosque/mar; sin validar en AC con bosque |
| TER-02 | No se detectan mallines ni turberas que OSM no tenga mapeados | EXISTE PARCIALMENTE | P1 | PENDIENTE |  |
| TER-03 | Los árboles ignoran el límite altitudinal del bosque (que sí existe para los costados) | PRESENTA DEFECTOS | P1 | PENDIENTE |  |
| TER-04 | La línea de nieve del terreno es una curva de nivel exacta, sin exposición ni ruido, y no  | EXISTE PARCIALMENTE | P2 | PENDIENTE |  |
| TER-05 | Exposición solar (solana/umbría) no existe en ninguna regla del ecosistema | NO EXISTE | P2 | PENDIENTE |  |
| TER-06 | Regla "más alto = más seco" del terreno es dudosa en relieve de montaña | REQUIERE INVESTIGACIÓN | P3 | PENDIENTE |  |
| TER-07 | Rocas: solo junto al camino, sin afloramientos ni litología | EXISTE PARCIALMENTE | P2 | PENDIENTE |  |
| TER-08 | "Paisaje regional" crea vegas y cañadones sin agua ni suelo húmedo, sobre el DEM real | EXISTE PERO NO ESTÁ VALIDADO | P2 | IMPLEMENTADO SIN VALIDAR |  |
| TER-09 | Viento: dirección fija "oeste" para cualquier lugar y misma inclinación en todo el bosque | EXISTE PERO NO ESTÁ VALIDADO | P2 | IMPLEMENTADO SIN VALIDAR |  |
| TER-10 | El hillshade horneado del campo lejano ilumina desde el sudeste | PRESENTA DEFECTOS | P3 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | luz del norte en el hemisferio sur |
| CLI-01 | "Nieve" en la UI simple no produce nieve en casi ninguna pista patagónica | PRESENTA DEFECTOS | P0 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | snowRoad + snowAlt 0; captura AC pendiente |
| CLI-02 | Charcos de cuneta de agua líquida junto a calzada con nieve/hielo | PRESENTA DEFECTOS | P1 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | sin charcos de cuneta sobre nieve/hielo |
| CLI-03 | La humedad del tramo sale del brillo relativo del satélite (por ranking), no del clima ni  | EXISTE PARCIALMENTE | P1 | PENDIENTE |  |
| CLI-04 | El hielo se ubica por ruido puro, no donde se forma | EXISTE PARCIALMENTE | P1 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | hielo por propensión |
| CLI-05 | Lluvia estática: agarre reducido global + RainFX dinámico pueden sumarse | EXISTE PERO NO ESTÁ VALIDADO | P1 | BLOQUEADO | RainFX no instalado: sin doble penalización hoy; revisar si se instala |
| CLI-06 | No hay evolución temporal: "Después de la lluvia" = lluvia × 0,7 en todos lados | NO EXISTE | P2 | PENDIENTE |  |
| CLI-07 | Oscurecido "mojado" global: alcanza todo el mapa (incl. horizonte) y no los DXT5; "Húmedo" | PRESENTA DEFECTOS | P2 | PENDIENTE |  |
| CLI-08 | Niebla y visibilidad solo existen en la vista web; la pista no comunica nada a AC | EXISTE PARCIALMENTE | P2 | PENDIENTE |  |
| CLI-09 | Estación, clima y nieve son controles independientes sin coherencia | EXISTE PARCIALMENTE | P3 | PENDIENTE |  |
| CLI-10 | Agua del barro aparece aun con clima "Seco" | EXISTE Y FUNCIONA | P3 | PENDIENTE | propuesta rechazada: cambiaría el aspecto aprobado por Lucas |
| SUP-01 | DAMPING de barro, nieve, tierra y charcos fuera de la calibración medida en AC | EXISTE PERO NO ESTÁ VALIDADO | P0 | IMPLEMENTADO SIN VALIDAR | DAMPING en json (escala 18/11); PENDIENTE DE CONDUCCIÓN F-01/F-04/F-05 |
| SUP-02 | Barro y tierra sin tipo de superficie CSP; MUD no existe en CSP | EXISTE PARCIALMENTE | P2 | PENDIENTE |  |
| SUP-03 | El mapa normal de barro, tierra y nieve sale del color, no de un relieve | PRESENTA DEFECTOS | P2 | PENDIENTE |  |
| SUP-04 | Repetición cada 3–4 m en los pisos con material propio | REQUIERE INVESTIGACIÓN | P2 | PENDIENTE |  |
| SUP-05 | En el barro, el «compactado» de la textura no coincide con las rodadas reales | EXISTE PARCIALMENTE | P3 | PENDIENTE |  |
| SUP-06 | Barro seco: grietas fuertes y surcos con agua al mismo tiempo | PRESENTA DEFECTOS | P3 | PENDIENTE |  |
| SUP-07 | Transición de calcos de rodada: corte recto y hueco de 2 m en cada cambio de piso | PRESENTA DEFECTOS | P2 | VALIDADO VISUALMENTE | fundido de calcos; captura test374 |
| SUP-08 | Nieve por altura sin histéresis (actualiza X5) | PRESENTA DEFECTOS | P3 | PENDIENTE |  |
| SUP-09 | Hielo: agarre sin definir y capa de hielo solo visual | EXISTE PERO NO ESTÁ VALIDADO | P1 | BLOQUEADO | decisión 0,25 vs 0,95 requiere conducción (F-03) |
| SUP-10 | Calcos transparentes apilados: orden y parpadeo no validados en movimiento | REQUIERE INVESTIGACIÓN | P2 | PENDIENTE |  |
| SUP-11 | Costo de geometría del barro: unas 8 veces más triángulos de piso por km que el ripio | REQUIERE INVESTIGACIÓN | P2 | PENDIENTE |  |
| SUP-12 | Tono de la huella en ripio seco: más oscura que el piso, contra la referencia | EXISTE PERO NO ESTÁ VALIDADO | P3 | IMPLEMENTADO SIN VALIDAR |  |
| HUE-01 | Surcos físicos del barro: hasta ~15,5 cm más labio de ~7 cm con «Camiones»; los tests no l | EXISTE PERO NO ESTÁ VALIDADO | P1 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | relieve físico ≤ 0,15 m; PENDIENTE DE CONDUCCIÓN F-02 |
| HUE-02 | En el barro, lo que se ve no coincide con lo que se pisa: lomos hasta 10 cm más altos que  | EXISTE PARCIALMENTE | P2 | PENDIENTE |  |
| HUE-03 | Surcos de 13 cm pegados al borde del camino: escalón con la banquina | REQUIERE INVESTIGACIÓN | P2 | PENDIENTE |  |
| HUE-04 | La compactación cambia la malla, pero el agarre solo sigue a la pasada principal en ripio | EXISTE PARCIALMENTE | P2 | PENDIENTE |  |
| HUE-05 | Frenadas y derrapes: solo existen en hielo con clavos y en nieve | NO EXISTE | P2 | PENDIENTE |  |
| HUE-06 | El material desplazado no se acumula: el máximo manda y desaparece bajo otras pasadas | EXISTE PARCIALMENTE | P3 | PENDIENTE |  |
| HUE-07 | El desfase lateral entre calco y surco vuelve cerca de los bordes | PRESENTA DEFECTOS | P3 | PENDIENTE |  |
| HUE-08 | Salidas al pasto y agua de los huellones: solo visuales | EXISTE PARCIALMENTE | P3 | PENDIENTE |  |
| HUE-09 | Huellones con «Camiones»: las pasadas de curva también se multiplican ×1,8 en barro | EXISTE PERO NO ESTÁ VALIDADO | P3 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | secK no se aplica a curvas/salidas |
| HUE-10 | Resolución de la malla física frente al surco: verificada sin defecto | EXISTE Y FUNCIONA | P3 | YA RESUELTO | sin defecto |
| HUE-11 | La documentación de huellas está desactualizada respecto del código | PRESENTA DEFECTOS | P3 | PENDIENTE |  |
| AC-01 | Dedupe de texturas: la lista de texturas usadas se arma con los alias de la exportación AN | PRESENTA DEFECTOS | P0 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | bug reproducido en Chrome headless y corregido |
| AC-02 | No hay una compuerta automática de «el KN5 carga» antes de llevarlo a AC | EXISTE PARCIALMENTE | P3 | VALIDADO VISUALMENTE | preflight en tests y sobre KN5 reales (test373/374 OK) |
| AC-03 | Hielo y nieve: el agarre se reduce dos veces si CSP SurfacesFX está activo | EXISTE PERO NO ESTÁ VALIDADO | P1 | BLOQUEADO | SurfacesFX apagado en la PC: sin doble penalización hoy |
| AC-04 | Lluvia: el agarre mojado fijo puede sumarse a RainFX, y RainFX no está instalado | EXISTE PERO NO ESTÁ VALIDADO | P2 | BLOQUEADO | igual que CLI-05 |
| AC-05 | El LEEME del ZIP se contradice con lo que exporta | PRESENTA DEFECTOS | P2 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | LEEME desde la lista real del ZIP |
| AC-06 | `map.png` hace caer la exportación si no hay contorno | PRESENTA DEFECTOS | P3 | PENDIENTE |  |
| AC-07 | Costados transitables con DIRT_ADDITIVE=1 y marcados como pista válida | EXISTE PERO NO ESTÁ VALIDADO | P2 | IMPLEMENTADO SIN VALIDAR |  |
| AC-08 | Colisiones: hay mucha geometría física, pero nadie midió cuántos triángulos ni cómo se com | EXISTE PERO NO ESTÁ VALIDADO | P2 | IMPLEMENTADO SIN VALIDAR |  |
| AC-09 | Biblioteca fusionada: una malla por material para todo el tramo, sin celdas y sin LOD | PRESENTA DEFECTOS | P1 | PENDIENTE |  |
| AC-10 | ext_config y materiales: código muerto y tests rotos sin resolver | EXISTE PARCIALMENTE | P3 | PENDIENTE |  |
| AC-11 | Tramos largos en AC: KN5 de varios GB y 20 km nunca llegó a cargarse | REQUIERE INVESTIGACIÓN | P1 | PENDIENTE |  |
| AC-12 | Texturas con alfa y normales del KN5 en BGRA32 sin comprimir | EXISTE PARCIALMENTE | P2 | PENDIENTE |  |
| REN-01 | Vista 3D en blanco en el tramo de 10 km: cada material con detalle sube 4 texturas propias | PRESENTA DEFECTOS | ? | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | medido: 2 km 2 589→152 MB; 10 km pendiente en la PC |
| REN-02 | Si se pierde el contexto WebGL, la vista se rearma igual y vuelve a caerse; no hay presupu | EXISTE PARCIALMENTE | P1 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | recuperación degradada |
| REN-03 | Fugas de texturas GPU al liberar o rearmar la vista | PRESENTA DEFECTOS | P1 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | liberación con conteo de referencias |
| REN-04 | El visor dibuja todas las mallas a cualquier distancia: ignora `m.lod` y no hace culling p | NO EXISTE | P1 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | culling por distancia |
| REN-05 | Exportar 20 km falla sin diagnóstico; no hay perfil de memoria por etapa | REQUIERE INVESTIGACIÓN | P1 | PENDIENTE |  |
| REN-06 | El perfil liviano arranca con > 10 km: un tramo de 10,0 km no lo activa, y no toca el viso | EXISTE PARCIALMENTE | P2 | PENDIENTE |  |
| REN-07 | Generación incremental: hay piezas, pero el recálculo completo sigue escalando con el larg | EXISTE PARCIALMENTE | P3 | PENDIENTE |  |
| REN-08 | Un objeto por cada 100 m y por material: muchas mallas en AC y en el visor (sin instancing | EXISTE PARCIALMENTE | P2 | PENDIENTE |  |
| UX-01 | Las fases 1 y 2 de la auditoría UX están hechas pero sin cerrar: los documentos no lo refl | PRESENTA DEFECTOS | P2 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | estado de la auditoría UX actualizado en la auditoría maestra |
| UX-02 | Hay dos interfaces vivas: la clásica (por defecto) y la V2 (`?ui=v2`), y lo mejor solo est | EXISTE PARCIALMENTE | P1 | PENDIENTE |  |
| UX-03 | La V2 dice «listo» aunque el resultado esté desactualizado: su huella no incluye hielo, ro | PRESENTA DEFECTOS | P1 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | huella completa |
| UX-04 | En la V2, la exportación por streaming (Chrome/Edge) nunca queda en «listo» | PRESENTA DEFECTOS | P1 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | streaming termina en listo (simulado) |
| UX-05 | Autoguardado de una sola ranura: puede pisar el trabajo que se ofrecía recuperar, y dos pe | EXISTE PARCIALMENTE | P2 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | 4 ranuras + pestañas |
| UX-06 | Si el autoguardado falla, la interfaz clásica no avisa | PRESENTA DEFECTOS | P2 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | aviso de fallo |
| UX-07 | El deshacer está partido en dos sistemas que no se hablan | EXISTE PARCIALMENTE | P2 | PENDIENTE |  |
| UX-08 | De los controles, 0 están desconectados pero 191 están «conectados sin validar» | EXISTE PERO NO ESTÁ VALIDADO | P2 | IMPLEMENTADO SIN VALIDAR |  |
| UX-09 | Diagnóstico de errores: 53 `catch` vacíos y ningún manejador global | PRESENTA DEFECTOS | P1 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | DIAG + botón copiar |
| UX-10 | Accesibilidad resuelta «por detrás», sin prueba humana | EXISTE PARCIALMENTE | P3 | PENDIENTE |  |
| SEG-01 | XSS almacenado: un `.pista.json` puede ejecutar código a través de los textos de las edici | PRESENTA DEFECTOS | P1 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | escape + lista blanca de kind |
| SEG-02 | `loadProject` no valida tipos ni rangos y no es transaccional | PRESENTA DEFECTOS | P1 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | ProyectoValida puro; carga transaccional |
| SEG-03 | El proyecto no registra la versión de la app, así que una pista guardada no se puede repro | NO EXISTE | P2 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | schema 2 + meta; aviso al abrir otra versión |
| SEG-04 | El build no se puede reproducir desde git: `index.html` sale sin las texturas aprobadas y  | PRESENTA DEFECTOS | P0 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | manifiesto de recursos; build falla nombrando el archivo |
| SEG-05 | Respaldo: 94 commits sin push y archivos clave sin versionar | PRESENTA DEFECTOS | P0 | REQUIERE AUTORIZACIÓN | push hecho 16:44; respaldo local abortado por disco lleno; falta versionar producción y assets |
| SEG-06 | Las 17 fallas de `node --test` no son «viejas» todas por igual: 6 faltan de entorno y 11 s | EXISTE PARCIALMENTE | ? | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | 18 fallas clasificadas; 9 todo esperan decisión de Lucas |
| SEG-07 | Los tests miran el texto del código, no su comportamiento, y no hay CI | PRESENTA DEFECTOS | P2 | IMPLEMENTADO SIN VALIDAR | 3 tests pasan a comportamiento; plan de reemplazo en CLASIFICACION_FALLAS_TESTS.md |
| SEG-08 | `LICENCIAS_DATOS.txt` del ZIP dice que las texturas son «generadas por la app», pero el mo | PRESENTA DEFECTOS | P1 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | LICENCIAS_DATOS con fuentes usadas |
| SEG-09 | `docs/LICENCIAS_ASSETS.md` quedó viejo con respecto a las dependencias | PRESENTA DEFECTOS | P2 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | LICENCIAS_ASSETS.md actualizado |
| SEG-10 | Dependencias: versiones al día salvo three r128; Google Fonts externo | EXISTE Y FUNCIONA | P3 | YA RESUELTO |  |
| SEG-11 | Integridad de la exportación: buena base, pero no hay control de finitud en el KN5 | EXISTE PARCIALMENTE | P2 | IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | finitud de mallas antes de escribir |
| SEG-12 | Token de Mapillary: corregido, con un riesgo que queda | EXISTE Y FUNCIONA | P3 | YA RESUELTO |  |

La columna «Estado actual» se actualiza a medida que avanza la misión; el estado final queda también en `INFORME_FINAL_CONSOLIDACION_GENERADOR.md`.
