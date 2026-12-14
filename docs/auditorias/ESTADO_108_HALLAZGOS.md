# ESTADO DE LOS 108 HALLAZGOS — AUDITORÍA INDEPENDIENTE (FASE 3)

Fecha: 13/12/2026 (noche) · Worktree `/tmp/wt_a`, HEAD `d81b1e8` (29 commits desde `34c05a8`) · Auditor independiente, sin modificar `src/` ni tests.

## Método

- Estado verificado **en el código actual**, no en los documentos: lectura del `git diff 34c05a8..HEAD -- src` completo (core.js, app.js, ui_v2.js, rodadas.js, entorno.js, editor3d.js, agua.js) y de cada función citada.
- Tests corridos en este HEAD: `node --test tests/*.test.js` → **353 pass / 0 fail / 5 skip / 9 todo**; `pytest` → **87 pass / 2 skip** (coincide con lo declarado). El test de navegador de AC-01 (`kn5_export_preflight.test.js`) corrió, no se salteó.
- Validador de proyectos (SEG-02) corrido sobre **todos** los `.pista.json` del disco (589 archivos: 580 reales de la PC sincronizados en `/mnt/attach/outputs/pc/` + fixtures): ningún proyecto real rechazado ni con cambios descartados.
- Prueba de punta a punta en Chrome headless (detalle en `ERRORES_REPRODUCIDOS.md`, sección E2E).
- Hallazgos PENDIENTES: se comprobó que el código citado por la auditoría no cambió (controles puntuales: `return 0 * (CMB…)` en core.js, `#autobank` = 0 y `#snowAlt` = 2500 en template.html, `LARGO.on = km > WARN_KM`, `#undo` y `edUndo` separados, `cunVar` limitado a Río Grande). Los números de línea de la columna 3 para los pendientes son los de la auditoría.

Los hallazgos que la tabla anterior daba como «IMPLEMENTADO SIN VALIDAR» sin cambios en esta misión (GEO-05, PROC-06, TER-08, TER-09, SUP-12, AC-07, AC-08, UX-08) figuran acá como PENDIENTE: el código existía antes y sigue sin la validación que pedía la auditoría.

## Estados usados

RESUELTO Y VALIDADO (corrección + validación automática suficiente para lo que el hallazgo pedía) · CORREGIDO, SIN VALIDACIÓN COMPLETA (falta validación visual/física/medición o queda un resto) · PENDIENTE · REPRODUCIDO (la corrección declarada tiene un defecto que reproduje) · OBSOLETO (ya resuelto antes / no conviene) · BLOQUEADO POR VALIDACIÓN EXTERNA (conducción, CSP, autorización).

Diferencias con `ESTADO_ACTUAL_ROADMAP.md`: UX-03 y AC-05 pasan de «validado automáticamente» a **REPRODUCIDO**; SUP-01 y HUE-01 quedan como bloqueados por conducción (el código cambió, la validación que piden es física); GEO-02, GEO-06, GEO-07, PROC-02/04, CLI-01/02/04, TER-01/10, REN-01..04, UX-04/06, SEG-08 bajan a «sin validación completa» por lo indicado en cada fila.

| Estado | Cantidad |
|---|---|
| PENDIENTE | 55 |
| CORREGIDO, SIN VALIDACIÓN COMPLETA | 25 |
| RESUELTO Y VALIDADO | 13 |
| BLOQUEADO POR VALIDACIÓN EXTERNA | 7 |
| OBSOLETO | 6 |
| REPRODUCIDO | 2 |

## Tabla


| ID | Hallazgo | Archivo / función (código actual) | Estado verificado | Test asociado | Commits 34c05a8..HEAD | Riesgo / observación | Prioridad | Intervención necesaria |
|---|---|---|---|---|---|---|---|---|
| GEO-01 | Los costados se pliegan en horquillas de R ≤ 8 m (caras invertidas en  | core.js buildRoute: LAT/latS/pos (límite discreto + compresión) | RESUELTO Y VALIDADO | escenarios_geo.test.js,geo_e4_costados.test.js | 19bf872 | Bajo: 0 caras invertidas en 50 semillas; captura AC test373 declarada (no verificable desde la nube) | P1 | Ninguna; mantener escenarios en CI |
| GEO-02 | No se detecta cuando dos tramos del mismo recorrido quedan cerca (zigz | core.js buildRoute: LNB/HNB, hCapLat (índice de celdas 8 m) | CORREGIDO, SIN VALIDACIÓN COMPLETA | escenarios_geo.test.js,geo_e4_costados.test.js | 19bf872 | Medio: el informe admite 2/50 semillas con calzadas que se pisan; puentes excluidos por o.bridge | P1 | Decidir qué hacer cuando dos calzadas se solapan (aviso al usuario o rechazo) |
| GEO-03 | El suavizado del eje corta las esquinas y no se mide contra el trazado | core.js limitaDesvio (DESVIO rodilla 0,8 / techo 1,2) | CORREGIDO, SIN VALIDACIÓN COMPLETA | escenarios_geo.test.js,geo_e4_costados.test.js | 19bf872 | Bajo; R5 todavía 1,47 m de desvío (compromiso documentado) | P2 | Validar en AC con horquilla real |
| GEO-04 | El bombeo está apagado: la calzada es plana en todo su ancho | core.js crownAt: «return 0 * (CMB…)» sigue (l. 376) | PENDIENTE | tarea_f_perfil.test.js | — | Físico: sin escurrimiento ni bombeo; test F1 en todo | P2 | Reactivar bombeo con normales visuales verticales (decisión de Lucas) |
| GEO-05 | El peralte automático viene en 0 y no tiene transición de diseño | template.html #autobank=0; app.js editFns.bankAt pisa routeArgs.bankAt (sigue) | PENDIENTE | — | — | Medio; código muerto con el mismo nombre | P2 | Renombrar routeArgs.bankAt; regla de transición de peralte |
| GEO-06 | Guardaganado, baches y lomos editados se muestrean cada 2 m (aliasing) | core.js OFF/LAM/edRes/edRows/addEd; app.js editFns.offsetBreaks | CORREGIDO, SIN VALIDACIÓN COMPLETA | geo06_ediciones_puntuales.test.js | 7158da0 | Medio: código nuevo complejo (3 llamadas a levelApply para LAM); E2E: lomada de 0,3 m aparece en hs (d=150) | P1 | Prueba de conducción de guardaganado/bache; test de LAM con aplanar+pendiente sobre una edición |
| GEO-07 | El «salto» es una loma suavizada sin rampa de despegue y con compresió | app.js saltoGeo/saltoAt (forma «rampa») | CORREGIDO, SIN VALIDACIÓN COMPLETA | geo06_ediciones_puntuales.test.js | 7158da0 | Medio: la forma nueva no tiene UI (solo por proyecto); saltoGeo escribe _lip/_len/_land/_rec en el objeto de S.edits (se guardan en el proyecto) | P2 | Agregar UI; no mutar la edición (cachear aparte) |
| GEO-08 | Serrucho limitado por la resolución de la malla (limitación ya documen | config/parametros_fisicos.json serrucho 1,5 m; core.js filas 0,5 m | PENDIENTE | — | — | Bajo | P3 | Refinar filas en zonas de frenada |
| GEO-09 | Ancho variable sin sobreancho en curva y con transiciones fijas | core.js widthAt/W (sin sobreancho) | PENDIENTE | — | — | Bajo | P3 | Sobreancho opcional L²/2R |
| GEO-10 | Talud y desmonte acotados a ±1,2/1,5 m en laderas fuertes | core.js clamp talud [-1,2; 1,5] y SL ±0,6 | PENDIENTE | — | — | Medio en laderas | P2 | Escenario sintético de ladera 40 % (falta en escenarios.json) |
| GEO-11 | El chequeo automático no mira la geometría en planta | tools/geo_validador.js (puro) + escenarios | RESUELTO Y VALIDADO | escenarios_geo.test.js | f995433 | Bajo: el validador no está conectado al CHEQ de la app (solo tests/herramienta) | P1 | Conectar a CHEQ/VALID de la app para avisar al usuario |
| GEO-12 | El suavizado vertical por defecto (40 m) aplana crestas cortas reales | core.js hSmooth 40 m | OBSOLETO | — | — | Trade-off documentado | P2 | — |
| PROC-01 | Semillas reproducibles: andan en el mismo motor, pero el hash con seno | core.js hsh (seno) / hash2 | OBSOLETO | — | — | Bajo | P3 | — |
| PROC-02 | Patrones procedurales sin semilla: se repiten en todas las pistas y va | core.js PS/hA/sOff (o.semillaPatrones); app.js routeArgs.semillaPatrones si S.patronesV2!==false | CORREGIDO, SIN VALIDACIÓN COMPLETA | patrones_semilla_proc02_04.test.js | 9408622, ea35aed | Bajo-medio: solo proyectos nuevos; un proyecto viejo abierto deja S.patronesV2=false para todo lo que se haga después en esa sesión (incluido un recorrido nuevo) | P2 | Reiniciar S.patronesV2 al empezar un recorrido nuevo; validación visual |
| PROC-03 | La variedad de bordes (A/B/C/D y 6 variantes) solo existe en Río Grand | app.js cunVar deshabilitado fuera de ripio_rio_grande | PENDIENTE | — | — | Medio | P2 | Generalizar bordes por bioma |
| PROC-04 | El tipo de borde se sortea sin mirar el terreno ni la curva | core.js pesoTerreno (solo con semillaPatrones) | CORREGIDO, SIN VALIDACIÓN COMPLETA | patrones_semilla_proc02_04.test.js | 9408622 | Bajo; factores ESTIMADOS | P2 | Validación visual en ladera/terraplén |
| PROC-05 | «Variante de la pista» tiene solo 3 valores y usa la misma semilla par | template.html variante 1·2·3; app.js copia a wearSeed/bordeSeed/envSem | PENDIENTE | — | — | Bajo | P3 | Semillas derivadas por capa |
| PROC-06 | Variantes entre sesiones (`variador`) existen fuera del generador y no | tools/variador | PENDIENTE | — | — | Medio | P2 | Prueba en AC de dos sesiones |
| PROC-07 | No existe una medida de dificultad | core.js dificultadTramo; app.js rebuild → res.dificultad, leemeTexto | CORREGIDO, SIN VALIDACIÓN COMPLETA | dificultad_tramo.test.js | 0e1fd76 | Bajo: pesos sin calibrar; prevMax usa ventana corrida una estación (despreciable). E2E: 2,5 → 2,6 al agregar la lomada; aparece en log y LEEME | P3 | Calibración con tiempos reales (opcional) |
| PROC-08 | Faltan barridos automáticos de semillas y geometrías extremas | tests/escenarios_geo.test.js (barrido 50 semillas) | RESUELTO Y VALIDADO | escenarios_geo.test.js | f995433 | Bajo | P1 | — |
| PROC-09 | No hay una biblioteca de escenarios de prueba versionada | tests/escenarios/escenarios.json + construir.js | RESUELTO Y VALIDADO | escenarios_geo.test.js | f995433 | Bajo: faltan ladera, recta con bombeo y cambio de piso del pedido original | P2 | Completar escenarios faltantes |
| PROC-10 | El paisaje regional procedural se suma al DEM real | core.js paisaje regional (2 biomas) | PENDIENTE | — | — | Medio (relieve doble) | P3 | Limitar a λ < 60–90 m |
| PROC-11 | Generación procedural del trazado (sin mapa) | — | OBSOLETO | — | — | — | — | No conviene (decisión) |
| TER-01 | El horizonte (15 km) es siempre estepa ocre, aunque el tramo sea bosqu | entorno.js horizonte por bioma (cota/bosque/mar) | CORREGIDO, SIN VALIDACIÓN COMPLETA | horizonte_bioma_ter01_ter10.test.js | 0a5ce6e | Bajo; sin validar en AC con bosque | P1 | Captura AC en tramo de bosque |
| TER-02 | No se detectan mallines ni turberas que OSM no tenga mapeados | app.js humedad/mallines solo OSM | PENDIENTE | — | — | Medio | P1 | Detección por satélite/DEM |
| TER-03 | Los árboles ignoran el límite altitudinal del bosque (que sí existe pa | objetos.js/app.js spacingAt sin treeline | CORREGIDO, SIN VALIDACIÓN COMPLETA | — | — | Medio | P1 | Usar SIDECAT.tl en árboles |
| TER-04 | La línea de nieve del terreno es una curva de nivel exacta, sin exposi | core.js snowAlt curva de nivel exacta | PENDIENTE | — | — | Bajo | P2 | Ruido + exposición |
| TER-05 | Exposición solar (solana/umbría) no existe en ninguna regla del ecosis | — | PENDIENTE | — | — | Bajo | P2 | Exposición solar |
| TER-06 | Regla "más alto = más seco" del terreno es dudosa en relieve de montañ | regla altura→seco | PENDIENTE | — | — | Bajo | P3 | Investigar |
| TER-07 | Rocas: solo junto al camino, sin afloramientos ni litología | rocas solo junto al camino | PENDIENTE | — | — | Bajo | P2 | Afloramientos |
| TER-08 | "Paisaje regional" crea vegas y cañadones sin agua ni suelo húmedo, so | core.js paisaje regional (= PROC-10) | PENDIENTE | — | — | Medio | P2 | Ver PROC-10 |
| TER-09 | Viento: dirección fija "oeste" para cualquier lugar y misma inclinació | viento fijo oeste | PENDIENTE | — | — | Bajo | P2 | Dirección por lugar |
| TER-10 | El hillshade horneado del campo lejano ilumina desde el sudeste | entorno.js sombreado del campo lejano (sol del mediodía según latitud) | CORREGIDO, SIN VALIDACIÓN COMPLETA | horizonte_bioma_ter01_ter10.test.js | 0a5ce6e | Bajo | P3 | Validación visual |
| CLI-01 | "Nieve" en la UI simple no produce nieve en casi ninguna pista patagón | ui_v2.js UIV2_NIEVE.aplicar (snowRoad + snowAlt 0); template #snowAlt sigue 2500 en la clásica | CORREGIDO, SIN VALIDACIÓN COMPLETA | ui_v2_nieve.test.js | d79b446 | Bajo: solo la UI simple V2; la clásica sigue con 2500 m | P0 | Captura AC; decidir default de la clásica |
| CLI-02 | Charcos de cuneta de agua líquida junto a calzada con nieve/hielo | agua.js (sin charcos de cuneta sobre nieve/hielo) | CORREGIDO, SIN VALIDACIÓN COMPLETA | agua_cuneta_frio.test.js | e5075b4 | Bajo | P1 | Validación visual |
| CLI-03 | La humedad del tramo sale del brillo relativo del satélite (por rankin | app.js humedad por ranking satelital | PENDIENTE | — | — | Medio | P1 | Humedad por clima/terreno |
| CLI-04 | El hielo se ubica por ruido puro, no donde se forma | core.js hieloSitio + fbm con SITIO_K 0,3 | CORREGIDO, SIN VALIDACIÓN COMPLETA | hielo_sitio_cli04.test.js | 9408622, ea35aed | Bajo: en recorridos ABIERTOS la concavidad de los extremos se calcula con una ventana asimétrica ((hs[b]−hs[0])/L²): el primer y último ~16 m reciben propensión máxima si el tramo arranca en subida o termina en bajada (revisión de código, sin reproducir) | P1 | Ventana simétrica truncada en los extremos; validación visual |
| CLI-05 | Lluvia estática: agarre reducido global + RainFX dinámico pueden sumar | surfaces.ini lluvia fija vs RainFX | BLOQUEADO POR VALIDACIÓN EXTERNA | — | — | Sin doble penalización hoy (RainFX no instalado) | P1 | Revisar si se instala RainFX |
| CLI-06 | No hay evolución temporal: "Después de la lluvia" = lluvia × 0,7 en to | — | PENDIENTE | — | — | Bajo | P2 | Evolución temporal |
| CLI-07 | Oscurecido "mojado" global: alcanza todo el mapa (incl. horizonte) y n | oscurecido mojado global | PENDIENTE | — | — | Bajo | P2 | Limitar al tramo |
| CLI-08 | Niebla y visibilidad solo existen en la vista web; la pista no comunic | niebla solo en la web | PENDIENTE | — | — | Bajo | P2 | ext_config |
| CLI-09 | Estación, clima y nieve son controles independientes sin coherencia | controles independientes | PENDIENTE | — | — | Bajo | P3 | Coherencia estación/clima/nieve |
| CLI-10 | Agua del barro aparece aun con clima "Seco" | agua.js barro con clima Seco | PENDIENTE | — | — | Bajo (rechazado por aspecto aprobado) | P3 | — |
| SUP-01 | DAMPING de barro, nieve, tierra y charcos fuera de la calibración medi | config/parametros_fisicos.json DAMPING (escala 18/11) | BLOQUEADO POR VALIDACIÓN EXTERNA | test_build_manifest.py | 505e5bc | Físico: sin conducción (F-01/F-04/F-05) | P0 | Conducción |
| SUP-02 | Barro y tierra sin tipo de superficie CSP; MUD no existe en CSP | surfaces CSP | PENDIENTE | — | — | Bajo | P2 | Tipos CSP |
| SUP-03 | El mapa normal de barro, tierra y nieve sale del color, no de un relie | normales desde color | PENDIENTE | — | — | Bajo | P2 | Normal desde relieve |
| SUP-04 | Repetición cada 3–4 m en los pisos con material propio | repetición 3–4 m | PENDIENTE | — | — | Bajo | P2 | Investigar |
| SUP-05 | En el barro, el «compactado» de la textura no coincide con las rodadas | compactado del barro | PENDIENTE | — | — | Bajo | P3 | — |
| SUP-06 | Barro seco: grietas fuertes y surcos con agua al mismo tiempo | barro seco | PENDIENTE | — | — | Bajo | P3 | — |
| SUP-07 | Transición de calcos de rodada: corte recto y hueco de 2 m en cada cam | rodadas.js calcoPeso; core.js PERF_MAT/wC | CORREGIDO, SIN VALIDACIÓN COMPLETA | rodadas_transicion.test.js,rodadas_transicion_core.test.js | 7423dcf, ea35aed | Bajo; captura test374 declarada | P2 | — |
| SUP-08 | Nieve por altura sin histéresis (actualiza X5) | nieve sin histéresis | PENDIENTE | — | — | Bajo | P3 | — |
| SUP-09 | Hielo: agarre sin definir y capa de hielo solo visual | ICE agarre 0,25 vs 0,95 | BLOQUEADO POR VALIDACIÓN EXTERNA | — | — | Físico | P1 | Conducción F-03 |
| SUP-10 | Calcos transparentes apilados: orden y parpadeo no validados en movimi | calcos apilados | PENDIENTE | — | — | Medio | P2 | Prueba en movimiento |
| SUP-11 | Costo de geometría del barro: unas 8 veces más triángulos de piso por  | triángulos del barro | PENDIENTE | — | — | Medio | P2 | Medir |
| SUP-12 | Tono de la huella en ripio seco: más oscura que el piso, contra la ref | tono huella ripio | PENDIENTE | — | — | Bajo | P3 | Validación visual |
| HUE-01 | Surcos físicos del barro: hasta ~15,5 cm más labio de ~7 cm con «Camio | app.js RELIEF: min(1, fK) en malla física | BLOQUEADO POR VALIDACIÓN EXTERNA | barro_fisica_limite.test.js | 505e5bc | Físico: falta conducción F-02 | P1 | Conducción |
| HUE-02 | En el barro, lo que se ve no coincide con lo que se pisa: lomos hasta  | visible vs físico del barro | PENDIENTE | — | — | Medio | P2 | — |
| HUE-03 | Surcos de 13 cm pegados al borde del camino: escalón con la banquina | surcos junto al borde | PENDIENTE | — | — | Medio | P2 | — |
| HUE-04 | La compactación cambia la malla, pero el agarre solo sigue a la pasada | compactación/agarre | PENDIENTE | — | — | Bajo | P2 | — |
| HUE-05 | Frenadas y derrapes: solo existen en hielo con clavos y en nieve | frenadas/derrapes | PENDIENTE | — | — | Bajo | P2 | — |
| HUE-06 | El material desplazado no se acumula: el máximo manda y desaparece baj | material desplazado | PENDIENTE | — | — | Bajo | P3 | — |
| HUE-07 | El desfase lateral entre calco y surco vuelve cerca de los bordes | desfase calco/surco | PENDIENTE | — | — | Bajo | P3 | — |
| HUE-08 | Salidas al pasto y agua de los huellones: solo visuales | salidas/agua solo visual | PENDIENTE | — | — | Bajo | P3 | — |
| HUE-09 | Huellones con «Camiones»: las pasadas de curva también se multiplican  | rodadas.js secK no se aplica a curvas | CORREGIDO, SIN VALIDACIÓN COMPLETA | barro_fisica_limite.test.js | 505e5bc | Bajo | P3 | Conducción |
| HUE-10 | Resolución de la malla física frente al surco: verificada sin defecto | — | OBSOLETO | — | — | Sin defecto | P3 | — |
| HUE-11 | La documentación de huellas está desactualizada respecto del código | tools/tabla_huellas.js; 02_RODADAS_Y_MATERIALES.md | RESUELTO Y VALIDADO | hue11_tabla_huellas.test.js | 6a2e12d | Bajo | P3 | Ninguna (el test avisa si se desincroniza) |
| AC-01 | Dedupe de texturas: la lista de texturas usadas se arma con los alias  | app.js buildKN5: TEXDEDUP.clear() antes de TEXREFS | RESUELTO Y VALIDADO | kn5_export_preflight.test.js | 4c02548 | Bajo. E2E: preflight OK, ninguna textura en uso 4×4 | P0 | — |
| AC-02 | No hay una compuerta automática de «el KN5 carga» antes de llevarlo a  | tools/kn5_preflight.py | CORREGIDO, SIN VALIDACIÓN COMPLETA | kn5_export_preflight.test.js,test_kn5_preflight.py | 4c02548, 4c4815b | Medio: no detecta entradas duplicadas en el ZIP (E2E: 20 duplicadas, 9 MB) y no es compuerta automática de la exportación | P3 | Agregar chequeo de nombres duplicados; correrlo al final de runExportZip |
| AC-03 | Hielo y nieve: el agarre se reduce dos veces si CSP SurfacesFX está ac | ICE/SNOW + SurfacesFX | BLOQUEADO POR VALIDACIÓN EXTERNA | — | — | Sin doble penalización hoy | P1 | Revisar si se activa SurfacesFX |
| AC-04 | Lluvia: el agarre mojado fijo puede sumarse a RainFX, y RainFX no está | = CLI-05 | BLOQUEADO POR VALIDACIÓN EXTERNA | — | — | — | P2 | Ver CLI-05 |
| AC-05 | El LEEME del ZIP se contradice con lo que exporta | app.js leemeTexto/readme (lista real del ZIP) | RESUELTO Y VALIDADO | export_textos.test.js | e474091 | Bajo: con layouts ida/vuelta el LEEME omite data/surfaces.ini (está en ida/ y vuelta/, la búsqueda es exacta) pero el texto sigue diciendo «lo define data/surfaces.ini»; lista «ai/fast_lane.ai» como si estuviera en la raíz | P2 | Buscar los archivos también dentro de los layouts (como ya se hace con ai/ y cameras) |
| AC-06 | `map.png` hace caer la exportación si no hay contorno | app.js mapIniTexto, alignmentDiag, exportación map.png/outline.png | RESUELTO Y VALIDADO | ac06_mapa_sin_contorno.test.js | e84fe96 | Bajo | P3 | Ninguna |
| AC-07 | Costados transitables con DIRT_ADDITIVE=1 y marcados como pista válida | costados DIRT_ADDITIVE | PENDIENTE | — | — | Medio | P2 | Validar |
| AC-08 | Colisiones: hay mucha geometría física, pero nadie midió cuántos trián | tools/kn5_auditoria.py info.fisica; kn5_preflight.py (por km) | CORREGIDO, SIN VALIDACIÓN COMPLETA | test_kn5_preflight.py::test_ac08_* | a70255f | Medio: aud3_e2e 207 527 tris físicos/km, 4 527 caras < 10 cm (GRAVEL) | P2 | Prueba humana: cordón y choque con árbol |
| AC-09 | Biblioteca fusionada: una malla por material para todo el tramo, sin c | biblioteca una malla por material | PENDIENTE | — | — | Alto en tramos largos | P1 | Celdas + LOD |
| AC-10 | ext_config y materiales: código muerto y tests rotos sin resolver | entorno.js (reflejoCsp borrado) | RESUELTO Y VALIDADO | v10_horizonte_estepa.test.js (AC-10) | 5b14f24 | Bajo: ext_config idéntico byte a byte | P3 | Ninguna |
| AC-11 | Tramos largos en AC: KN5 de varios GB y 20 km nunca llegó a cargarse | KN5 de varios GB | PENDIENTE | — | — | Alto (E2E: 0,53 km → KN5 155 MB, ZIP 171 MB) | P1 | Investigar |
| AC-12 | Texturas con alfa y normales del KN5 en BGRA32 sin comprimir | BGRA32 sin comprimir | PENDIENTE | — | — | Medio | P2 | — |
| REN-01 | Vista 3D en blanco en el tramo de 10 km: cada material con detalle sub | app.js pvSharedTex/pvDetail/pvDefaultMask | CORREGIDO, SIN VALIDACIÓN COMPLETA | visor_ren.test.js | 4134ee3, c7eab8a | Bajo; 10 km sin medir | P1 | Medir 10 km en la PC |
| REN-02 | Si se pierde el contexto WebGL, la vista se rearma igual y vuelve a ca | app.js pvContextLost/pvContextRestored/pvSafeStep/PV.safe | CORREGIDO, SIN VALIDACIÓN COMPLETA | visor_ren.test.js | 4134ee3 | Medio: probado con dobles de THREE; ninguna pérdida de contexto real provocada (WEBGL_lose_context) en la nube | P1 | Prueba con WEBGL_lose_context en navegador |
| REN-03 | Fugas de texturas GPU al liberar o rearmar la vista | app.js exportReleasePreview/pvDispose/pvOwnTex; PVGRASS.dispose | CORREGIDO, SIN VALIDACIÓN COMPLETA | visor_ren.test.js | 4134ee3 | Bajo | P1 | Medir memoria GPU tras varios rearmados |
| REN-04 | El visor dibuja todas las mallas a cualquier distancia: ignora `m.lod` | app.js pvCull/pvCullLimit/pvFogFar | CORREGIDO, SIN VALIDACIÓN COMPLETA | visor_ren.test.js | 4134ee3 | Bajo (conservador) | P1 | — |
| REN-05 | Exportar 20 km falla sin diagnóstico; no hay perfil de memoria por eta | exportar 20 km | PENDIENTE | — | — | Alto | P1 | Perfil de memoria por etapa |
| REN-06 | El perfil liviano arranca con > 10 km: un tramo de 10,0 km no lo activ | app.js largoSet: LARGO.on = km > WARN_KM (sigue) | PENDIENTE | — | — | Medio | P2 | ≥ y visor |
| REN-07 | Generación incremental: hay piezas, pero el recálculo completo sigue e | generación incremental | PENDIENTE | — | — | Bajo | P3 | — |
| REN-08 | Un objeto por cada 100 m y por material: muchas mallas en AC y en el v | un objeto por 100 m | PENDIENTE | — | — | Medio | P2 | Instancing |
| UX-01 | Las fases 1 y 2 de la auditoría UX están hechas pero sin cerrar: los d | docs (auditoría maestra) | RESUELTO Y VALIDADO | — | 5282c7d | Documental | P2 | — |
| UX-02 | Hay dos interfaces vivas: la clásica (por defecto) y la V2 (`?ui=v2`), | dos interfaces (clásica y ?ui=v2) | PENDIENTE | — | — | Medio | P1 | Unificar |
| UX-03 | La V2 dice «listo» aunque el resultado esté desactualizado: su huella  | ui_v2.js UIV2_HUELLA + huellas()/huellaGeo() | CORREGIDO, SIN VALIDACIÓN COMPLETA | ui_v2_estado.test.js | b5816d4 | Medio: la huella no incluye el GPX de referencia (S.gpsRefTrack) ni el DEM propio (DEM.custom; #demFile está en FUERA) ni las notas del usuario: cambiar el GPX de referencia cambia las alturas de la pista y la V2 sigue diciendo «listo» (reproducido) | P1 | Agregar gpsRefTrack (hash), DEM.custom (nombre/tamaño) y userNotes (a exp) a la huella |
| UX-04 | En la V2, la exportación por streaming (Chrome/Edge) nunca queda en «l | ui_v2.js estadoZip + app.js S.lastZip | CORREGIDO, SIN VALIDACIÓN COMPLETA | ui_v2_estado.test.js | b5816d4 | Bajo: streaming solo simulado en test; fallback en memoria verificado E2E (S.lastZip con tamaño) | P1 | Probar streaming real en Chrome de la PC |
| UX-05 | Autoguardado de una sola ranura: puede pisar el trabajo que se ofrecía | app.js AUTOGUARDADO/AG (4 ranuras + BroadcastChannel) | RESUELTO Y VALIDADO | diag_autoguardado.test.js | b5816d4 | Bajo. E2E: ranura 0, recuperar tras cerrar el navegador deja el proyecto idéntico (salvo envCordBase "1.10"→"1.1") | P2 | — |
| UX-06 | Si el autoguardado falla, la interfaz clásica no avisa | app.js autoFallo/avisoAutoguardado | CORREGIDO, SIN VALIDACIÓN COMPLETA | diag_autoguardado.test.js | b5816d4 | Bajo: el fallo por cuota solo se probó con almacén simulado | P2 | — |
| UX-07 | El deshacer está partido en dos sistemas que no se hablan | app.js #undo (recorrido) y editor3d.js edUndo (ediciones): siguen separados | PENDIENTE | — | — | Medio | P2 | Una sola pila |
| UX-08 | De los controles, 0 están desconectados pero 191 están «conectados sin | app.js PHYSG/RELIEF.at/microAt | PENDIENTE (avance) | ux08_geo_interruptores.test.js | fc458bb | Medio: 18/19 geo_* comprobados; geo_serrucho_zonas sin efecto (bug `zs > 0`, arreglo cambia el KN5) | P2 | Decisión de Lucas (serrucho_zonas, envP*); test de los demás controles |
| UX-09 | Diagnóstico de errores: 53 `catch` vacíos y ningún manejador global | app.js DIAG + #diagCopy; quedan catch {} vacíos en app.js | CORREGIDO, SIN VALIDACIÓN COMPLETA | diag_autoguardado.test.js | b5816d4 | Bajo: el chequeo de calidad («sprites con alfa mal») se registra como error en DIAG (ruido); siguen catch (e) { } vacíos fuera de lo tocado | P1 | Bajar avisos de calidad a «warn»; seguir quitando catch vacíos |
| UX-10 | Accesibilidad resuelta «por detrás», sin prueba humana | accesibilidad | PENDIENTE | — | — | Bajo | P3 | Prueba humana |
| SEG-01 | XSS almacenado: un `.pista.json` puede ejecutar código a través de los | app.js editTxtPlano/editTxt/editsHtml | RESUELTO Y VALIDADO | seg_proyecto.test.js | 5a43795 | Bajo | P1 | — |
| SEG-02 | `loadProject` no valida tipos ni rangos y no es transaccional | app.js ProyectoValida.validar (bloque <proyecto_valida>) + loadProject transaccional | RESUELTO Y VALIDADO | seg_proyecto.test.js | 5a43795 | Bajo: 580 .pista.json reales (PC y nube) validados: ninguno rechazado; solo las 3 fixtures inválidas | P1 | — |
| SEG-03 | El proyecto no registra la versión de la app, así que una pista guarda | app.js PROYECTO_SCHEMA, metadatos, avisoVersion | RESUELTO Y VALIDADO | seg_proyecto.test.js | 5a43795 | Bajo. E2E: proyecto sin meta da el aviso y abre igual | P2 | — |
| SEG-04 | El build no se puede reproducir desde git: `index.html` sale sin las t | build.py validar_recursos + config/build_manifest.json | RESUELTO Y VALIDADO | phase21_build.test.js,test_build_manifest.py | 7f8b20c, adb8ee4 | Bajo: con --permitir-faltantes la app genera pero la exportación falla al final («Falta el tile de bordes tf_cordon_ripio») — esperable, pero el aviso llega recién tras generar | P0 | Avisar en la app al arrancar si el bundle tiene faltantes |
| SEG-05 | Respaldo: 94 commits sin push y archivos clave sin versionar | respaldo / push | BLOQUEADO POR VALIDACIÓN EXTERNA | — | — | Alto (respaldo local abortado) | P0 | Autorización de Lucas |
| SEG-06 | Las 17 fallas de `node --test` no son «viejas» todas por igual: 6 falt | docs/auditorias/CLASIFICACION_FALLAS_TESTS.md | RESUELTO Y VALIDADO | materials_lighting.test.js,p2_palette.test.js,pbr_manifest.test.js,pbr_materials.test.js,phase21_build.test.js,tarea_f_perfil.test.js,tarea_g_render.test.js,v10_horizonte_estepa.test.js,v10_huellas_variacion.test.js,test_c4.py | bd34b26, adb8ee4 | Bajo: node 353/0/5/9 todo verificado | — | Decisiones de Lucas sobre los 9 todo |
| SEG-07 | Los tests miran el texto del código, no su comportamiento, y no hay CI | tests (3 pasan a comportamiento) | CORREGIDO, SIN VALIDACIÓN COMPLETA | clavos.test.js | bd34b26 | Medio: sigue sin CI | P2 | CI |
| SEG-08 | `LICENCIAS_DATOS.txt` del ZIP dice que las texturas son «generadas por | app.js LIC_FUENTES/licenciasDatosTexto/exportFuentesUsadas | CORREGIDO, SIN VALIDACIÓN COMPLETA | export_textos.test.js | e474091 | Bajo: exportFuentesUsadas atribuye «nieve_propia» también cuando el piso usado es ice (PISO_FOTO.ice = foto Poly Haven «hielo») | P1 | Quitar ice de la condición de nieve_propia |
| SEG-09 | `docs/LICENCIAS_ASSETS.md` quedó viejo con respecto a las dependencias | docs/LICENCIAS_ASSETS.md | CORREGIDO, SIN VALIDACIÓN COMPLETA | — | 9b957c1 | Documental, sin test | P2 | — |
| SEG-10 | Dependencias: versiones al día salvo three r128; Google Fonts externo | — | OBSOLETO | — | — | — | P3 | — |
| SEG-11 | Integridad de la exportación: buena base, pero no hay control de finit | app.js kn5MeshFinite (posiciones; normales/UV al serializar) | RESUELTO Y VALIDADO | kn5_export_preflight.test.js,test_kn5_preflight.py | 4c02548 | Bajo. E2E: exportación real sin falsos positivos | P2 | — |
| SEG-12 | Token de Mapillary: corregido, con un riesgo que queda | — | OBSOLETO | — | — | — | P3 | — |

## Revisión del diff de la consolidación (posibles errores introducidos)

Sin regresiones de comportamiento en lo probado (tests verdes, E2E determinista: dos generaciones del mismo proyecto dan `hs`, `W`, largo y cantidad de mallas idénticos). Observaciones de código, de menor a mayor:

1. **UX-03 (medio, reproducido)** — `ui_v2.js huellas()`: la huella de «listo» no incluye el GPX de referencia, el DEM propio ni las notas. Ver ERR-E2E-01.
2. **AC-05 (bajo, reproducido)** — `app.js leemeTexto`: con layouts ida/vuelta no encuentra `data/surfaces.ini` (búsqueda exacta en la raíz de la pista) y lista `ai/fast_lane.ai` en la raíz. Ver ERR-E2E-02.
3. **CLI-04 (bajo, revisión)** — `core.js hieloSitio`: en recorridos abiertos, en los primeros/últimos `kk` puntos `a` o `b` coincide con `i`, y `cv = (hs[a]+hs[b]−2hs[i])/L²` mide pendiente, no concavidad: un arranque en subida o final en bajada queda como «bajo» (propensión 1) en ~16 m.
4. **SEG-08 (bajo, revisión)** — `app.js exportFuentesUsadas`: `pisos.includes('ice')` agrega «Piso de nieve: foto propia (IMG_1445)» cuando el piso usado es hielo, que según el mismo catálogo es Poly Haven.
5. **GEO-07 (bajo, revisión)** — `app.js saltoGeo` escribe `_lip/_len/_land/_rec` en el objeto de `S.edits` durante la generación: el proyecto guardado cambia solo por generar, y la forma «rampa» no tiene control en la UI.
6. **PROC-02/04 (bajo, revisión)** — `S.patronesV2` queda en `false` toda la sesión después de abrir un proyecto viejo, aunque después se trace un recorrido nuevo desde cero.
7. **PROC-07 (despreciable)** — `core.js dificultadTramo`: `prevMax/nextMax` corren el arreglo una posición pero la ventana se mide con `dist` sin correr (error de una estación, 2 m).
8. **UX-09 (bajo)** — el «Chequeo automático» (calidad de sprites) se escribe con clase `err` y queda como error en `DIAG` en toda generación normal: ruido en «Copiar diagnóstico».

Código muerto nuevo: no encontré (el `bankAt` de `routeArgs` pisado por `editFns` es anterior: GEO-05).


## Actualización del coordinador (14/12/2026, 01:10) — después de las correcciones de la Fase 3
Cambios de estado verificados contra el código y los tests de `5c2c885` (node 410 pass / 0 fail / 5 skip / 6 todo; pytest 95 pass / 2 skip):

| ID | Antes | Ahora | Evidencia |
|---|---|---|---|
| AC-05 | REPRODUCIDO | RESUELTO Y VALIDADO | ERR-E2E-02 corregido (`c4406b2`), `export_textos.test.js` |
| UX-03 | REPRODUCIDO | CORREGIDO, SIN VALIDACIÓN COMPLETA | ERR-E2E-01 corregido (`f61af17`), `ui_v2_estado.test.js`; falta probarlo en la V2 con un GPX real |
| TER-03 | PENDIENTE | CORREGIDO, SIN VALIDACIÓN COMPLETA | VEG-01: límite del bosque en los árboles, solo proyectos nuevos (`be61835`), `veg05_veg01_arboles.test.js`; falta captura en AC |

Además se corrigieron errores que no estaban entre los 108: CDET (regresión), SIDEVIS duplicados, `hCapLat` (rajas), XSS al importar bibliotecas (SEG3-01) y XML de GPX/KML (SEG3-04). Ver `ERRORES_REPRODUCIDOS.md`.

**Conteo actualizado:**

| Estado | Cantidad |
|---|---|
| PENDIENTE | 54 |
| CORREGIDO, SIN VALIDACIÓN COMPLETA | 27 |
| RESUELTO Y VALIDADO | 14 |
| BLOQUEADO POR VALIDACIÓN EXTERNA | 7 |
| OBSOLETO | 6 |
| REPRODUCIDO | 0 |


## Actualización 14/12/2026 (tarde) — cierre de los «solucionables sin el usuario» (`/tmp/wt_c`, desde `1389a27`)

| ID | Antes | Ahora | Evidencia |
|---|---|---|---|
| AC-06 | PENDIENTE | RESUELTO Y VALIDADO | e84fe96, `ac06_mapa_sin_contorno.test.js` |
| AC-10 | PENDIENTE | RESUELTO Y VALIDADO | 5b14f24, ext_config idéntico byte a byte, test AC-10 |
| HUE-11 | PENDIENTE | RESUELTO Y VALIDADO | 6a2e12d, `hue11_tabla_huellas.test.js` |
| AC-08 | PENDIENTE | CORREGIDO, SIN VALIDACIÓN COMPLETA | a70255f, medición en el preflight + pytest; falta prueba humana |
| UX-08 | PENDIENTE | PENDIENTE (avance) | fc458bb, 19 interruptores geo_* probados; hallazgo `serrucho_zonas` |

Tests: node 461 pass / 0 fail / 5 skip / 7 todo; pytest 96 pass / 2 skip.

Hallazgo nuevo: las zonas de serrucho al azar nunca se aplicaron (`RELIEF.at`: `if (zs > 0)` con `zs` objeto). No se corrigió porque cambia el KN5 (decisión de Lucas). Detalle y motivos de los 19 no cerrados en `CIERRE_108_HALLAZGOS_2026_12_14.md`.

**Conteo actualizado:**

| Estado | Cantidad |
|---|---|
| PENDIENTE | 50 |
| CORREGIDO, SIN VALIDACIÓN COMPLETA | 28 |
| RESUELTO Y VALIDADO | 17 |
| BLOQUEADO POR VALIDACIÓN EXTERNA | 7 |
| OBSOLETO | 6 |
| REPRODUCIDO | 0 |
