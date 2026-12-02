# Inventario de capacidades propias de realismo visual

- Fecha: 2026-11-21.
- Rama: `integration/phase-2-final` (`C:\Users\Lucas\generador-de-pistas`).
- Propósito: inventario técnico honesto y verificable de **lo que el proyecto hace por sí mismo** en realismo visual, organizado en las diez dimensiones del plan (`docs/PHASE_2_2_DELIVERY_PLAN.md:119-134`).
- **No hay comparación con la pista Drive de referencia.** El acceso requiere sign-in y devolvió HTTP 401 (`docs/REALISM_BENCHMARK_REPORT.md:15-44`); no se sustituyó por otra pista. Lo pendiente de esa referencia se aísla en la última sección.
- Alcance de la elaboración: **solo lectura**. No se ejecutaron build, tests, generación de pistas ni scripts. Los estados «VALIDADO» de este documento proceden de registros de ejecución ya existentes en el repositorio, no de una ejecución nueva.

## 0. Regla de lectura

### 0.1 Categorías

| Cat. | Nombre exacto | Criterio aplicado |
|---|---|---|
| 1 | implementado y VALIDADO | Existe código **y** un registro de ejecución (test ejecutado con resultado, captura o medición documentada). El mero test en el árbol no basta. |
| 2 | implementado sin validar | Existe código con evidencia localizable, pero no hay registro de ejecución visual, funcional o en simulador para esa característica. |
| 3 | parcial | Existe una parte del mecanismo, con lagunas declaradas (por ejemplo: solo vista previa, solo piloto, parámetros provisionales, semántica inferida). |
| 4 | falta | No hay implementación propia para esa característica. |
| 5 | depende de externos | El resultado depende de un servicio, dato, motor o complemento fuera del proyecto (DEM/OSM/Overpass/Mapillary, CDN, CSP, AC/RBR, clima del juego). |
| 6 | mejorable con procedimientos propios | Hay una base implementada y la mejora es alcanzable con código propio del proyecto, sin depender de la referencia ni de datos de campo nuevos. |

La regla explícita del plan se aplica literalmente: «la existencia de código no prueba que la característica funcione» (`docs/REALISM_BENCHMARK_REPORT.md:46-64`, `docs/PHASE_2_2_DELIVERY_PLAN.md:119-134`). En las tablas, `tests/...` es **código de validación**; `docs/PHASE_2_2_P0_VALIDATION.md` con un resultado es **registro de ejecución**. Solo lo segundo habilita la categoría 1.

### 0.2 Taxonomía (vocabulario cerrado, exacto)

| Token | Significado en este inventario | Respaldo |
|---|---|---|
| `measured` | Dato con fuente geográfica o instrumental trazable (ej. elevación de un DEM con atribución, hash de bytes reales). | `src/recon/model.js:11`, `src/recon/geotiff.js:212` |
| `observed` | Observación humana o fotográfica sin medición numérica verificable. | `src/recon/assist.js:26`, `src/recon/evidence.js:10-13` |
| `calculated` | Valor derivado por algoritmo determinista a partir de datos ya existentes en el proyecto. | `src/core.js:18-72`, `src/core.js:225-237` |
| `estimated` | Estimación a partir de fotos o experiencia, sin escala medida; incluye todo lo marcado `PROVISIONAL` o `ESTIMADO_DE_FOTOS`. | `config/parametros_fisicos.json:2`, `src/entorno.js:9` |
| `procedural` | Generado por la app con semilla/ruido, sin dato externo que lo respalde. | `src/core.js:961`, `src/recon/assist.js:114` |
| `unknown` | Origen no declarado o no verificable. | `src/recon/assist.js:8`, `src/recon/model.js:21` |

Nota de compatibilidad: `src/recon/evidence.js:10-13` conserva el alias legacy `generated`, mientras `src/recon/assist.js:114` lo mapea a `procedural`. En este documento solo se usan los seis tokens solicitados.

### 0.3 Estado global de la validación

- Registro de ejecución disponible: 69 tests pasados sobre la suite P0 (`docs/PHASE_2_2_P0_VALIDATION.md:44-51`) y prueba de humo de carga sin errores de consola (`docs/PHASE_2_2_P0_VALIDATION.md:53-71`).
- Límites declarados por el propio proyecto: sin pruebas visuales/manuales, sin render 3D revisado, sin ingesta real de archivos del usuario, sin V1 (carga en AC) ni V2 (conducción/fidelidad) (`docs/PHASE_2_2_P0_VALIDATION.md:73-83`, `docs/REALISM_BENCHMARK_REPORT.md:100-101`).
- Sin validación visual WebGL ni apariencia en AC/RBR (`docs/PBR_VEGETATION_PHASE_2.md:196-200`, `docs/PBR_PHASE_2_1_REPORT.md:133-163`).
- Consecuencia: **ninguna característica de apariencia visual alcanza la categoría 1**. La categoría 1 aparece solo en trazabilidad, esquema de evidencia y diagnóstico funcional de píxeles.

---

## 1. Geometría de carretera

| Característica | Cat. | Taxonomía | Evidencia de implementación | Evidencia de validación | Observación |
|---|---|---|---|---|---|
| Remuestreo, suavizado y tangentes del eje | 2 | `calculated` | `src/core.js:18-72` | Sin registro de ejecución geométrica ni conducción. | La malla depende de esta etapa; no se midió su error contra el trazado original fuera del diagnóstico de alineación en exportación. |
| Perfil vertical y ediciones de altura (incl. `parabola`) | 2 | `calculated` | `src/core.js:114-150` | — | Aplanado y rampas se aplican antes del ancho/peralte. |
| Caché geométrica y recálculo por región | 2 | `procedural` | `src/core.js:155-204`; `src/editor3d.js:234-276` | — | Parcheo en vivo; sin medición de coherencia de bordes. |
| Ancho y peralte derivados de curvatura | 2 | `calculated` | `src/core.js:225-237` | — | Suavizado dos veces; el peralte se deriva de `K[i]`, no de un límite de diseño verificado. |
| Corona fija del 2 % | 6 | `procedural` | `src/core.js:236-237` (`const crown = 0.02`) | — | Mejorable: exponerla y hacerla medible por tramo. |
| Cunetas, accesos y transiciones suaves | 3 | `estimated` | `src/core.js:238-274` | — | Modos `auto/both/none`, accesos OSM y procedurales; profundidades marcadas PROVISIONALES en `config/parametros_fisicos.json:2`. |
| Taludes y perfiles transversales A/B/C/D | 3 | `estimated` | `src/core.js:275-324` | — | Cuatro tipologías con transición suave, derivadas de fotos con `ESTIMADO_DE_FOTOS` (`src/core.js:277-280`); sin medición de campo. |
| Relieve de calzada: roderas, ondulación, baches, serrucho, charcos | 3 | `estimated` | `src/core.js:415-560`; `config/parametros_fisicos.json:109-160` | — | Todas las intensidades son PROVISIONALES (`config/parametros_fisicos.json:2`). |
| Piedras físicas y visuales con LOD | 2 | `procedural` | `src/core.js:472-535` | — | Se generan por semilla; no hay conteo ni validación visual publicada. |
| Separación de claves físicas para AC | 2 | `observed` | `src/app.js:5013-5029` | Comentario documenta una prueba en AC del 18/11/2026 (`src/app.js:5014`), sin artefacto de evidencia adjunto. | Evita colisiones tipo `GRAVEL ⊂ DITCHGRAVEL`. |
| Particionado de mallas físicas largas | 2 | `procedural` | `src/app.js:5725-5740` | — | Bloques de ~100 m para evitar atravesar el piso; sin prueba en simulador. |

## 2. Terreno

| Característica | Cat. | Taxonomía | Evidencia de implementación | Evidencia de validación | Observación |
|---|---|---|---|---|---|
| Elevación desde Copernicus GLO-30 con fallback Terrarium | 5 | `measured` | `src/app.js:647-705`; atribución en `src/app.js:648` | Tests de ingesta/GeoTIFF en `tests/recon_geotiff.test.js` y `tests/phase21_geotiff_multi.test.js` (código de validación). | Fuente externa; resolución del orden de 30 m, insuficiente para detalle de calzada (referencia conocida: `docs/REALISM_BENCHMARK_REPORT.md:109`). |
| GeoTIFF propio con CRS, hash e integridad | 2 | `measured` | `src/recon/geotiff.js:53-70`, `src/recon/geotiff.js:186-212`, `src/recon/geotiff.js:435-505` | `tests/recon_geotiff.test.js` (código); corrección de doble lectura documentada en `docs/PHASE_2_2_P0_VALIDATION.md:5-16`. | La corrección P0 está validada como lectura única del archivo y build, no visualmente. |
| Fusión carretera–entorno, aplanado y `edgeFix` | 2 | `calculated` | `src/core.js:776-851` | — | El terreno sigue el plano de ladera cerca del camino y vuelve al natural desde ~30 m (`src/core.js:831-838`). |
| Microrrelieve del terreno | 3 | `estimated` | `src/app.js:740-742`; `config/parametros_fisicos.json:2` | — | Ondulación de pocos cm sembrada, marcada PROVISIONAL. |
| Cauce y lagos: hundimiento y orilla aplanada | 2 | `procedural` | `src/core.js:853-861`; `src/objetos.js:117-121` | — | Se aplica tanto en la malla como en la edición en vivo. |
| Horizonte lejano desde DEM, curvatura y refracción | 2 | `calculated` | `src/entorno.js:4-9` | — | Grilla de celdas crecientes hasta 15 km; colores marcados `ESTIMADO_DE_FOTOS`. |
| Coberturas de suelo (OSM) para texturas del terreno | 5 | `observed` | `src/app.js:813-817`; `src/app.js:844-862` | — | La clasificación viene de etiquetas OSM/satélite; el color de cada textura es procedural. |

## 3. Superficies y materiales

| Característica | Cat. | Taxonomía | Evidencia de implementación | Evidencia de validación | Observación |
|---|---|---|---|---|---|
| Definición central física + geometría + visual por superficie | 2 | `procedural` | `src/app.js:775-809` | — | Una sola clave gira `surfaces.ini`, relieve y textura; no se verificó en juego. |
| Texturas internas generadas por canvas | 2 | `procedural` | `src/app.js:822-862` | — | Ruido + manchas; sin comparación de apariencia. |
| Materiales derivados de fotos reales del piloto | 3 | `observed` | `src/app.js:864-1051`; `src/app.js:3956-3958` | — | `materiales.txt` declara que colores/piedras/huellas salen de fotos pero **alturas son estimación visual, no medida** (`src/app.js:3958`). |
| Mapas `*_ao_rough_h` en la vista previa | 3 | `unknown` | `src/app.js:2067-2095`; convención inferida R=AO, G=rugosidad, B=altura en `docs/PBR_VEGETATION_PHASE_2.md:18-33` | — | Solo afecta al visor; los exportadores mantienen sus slots actuales (`src/app.js:2068`). Mosaico aproximado (`src/app.js:2070`). |
| Diagnóstico medido de `*_ao_rough_h` contra manifiesto | 1 | `measured` | `src/recon/ao_diagnostic.js:8-51` | `tests/phase21_ao_diagnostic.test.js` (código); ejecución de regresión registrada en `docs/PHASE_2_2_P0_VALIDATION.md:69-70`. | El propio texto advierte que **no** se usan como AO/rugosidad/altura (`src/recon/ao_diagnostic.js:49`). Es validación del diagnóstico, no de PBR. |
| Biblioteca local de texturas DDS y roles | 3 | `unknown` | `src/app.js:1929-2039`, `src/app.js:2056-2065`, `src/app.js:2103-2114` | — | Se filtran solo `.dds` (`src/app.js:2037`); licencia de cada textura externa queda bajo responsabilidad del usuario (`src/app.js:5151`). |
| Materiales y texturas DDS del `.kn5` (incl. multilayer) | 2 | `procedural` | `src/app.js:5741-5766` | — | Shaders `ksPerPixel*`, máscaras y mapas de detalle generados; sin verificación de apariencia en AC. |
| Parámetros de detalle y mosaico | 3 | `estimated` | `src/app.js:2072-2075`; `docs/POST_IMPLEMENTATION_AUDIT_PBR.md:153-166` | — | `repeat=[4.5,40]`, `bumpScale=0.02`, factor AO de huella `0.35`: valores provisionales. |
| Calibración física PBR con semántica verificada | 4 | `unknown` | — | — | No hay contrato verificado de canales ni slots AC comprobados (`src/recon/ao_diagnostic.js:49`). |
| Consumo real de AO/rugosidad/altura en motores | 5 | `unknown` | — | — | Requiere motor/slots verificados; el proyecto solo diagnostica y previsualiza. |

## 4. Vegetación

| Característica | Cat. | Taxonomía | Evidencia de implementación | Evidencia de validación | Observación |
|---|---|---|---|---|---|
| Distribución estable por semilla y celdas | 2 | `procedural` | `src/core.js:958-1066` | — | La misma semilla reproduce el patrón; sin conteo ni validación visual. |
| Árboles 3D con LOD por malla (`lodIn/lodOut`) | 2 | `procedural` | `src/core.js:1048-1055` | — | Celdas de 90 m; niveles full/simple/card con rangos declarados. |
| Morfología de lenga/ñire, conífera y arbusto | 3 | `estimated` | `src/core.js:1074-1096`, `src/core.js:1097-1105` | — | "Coníferas raras en Patagonia sur" es una estimación de origen fotográfico (`src/core.js:1097`), no un censo. |
| Troncos caídos y arbustos de borde | 2 | `procedural` | `src/core.js:1053` (`nLogs`, `nShrub`); `src/core.js:1105` | — | Contadores en el generador, sin inventario validado. |
| Clasificación por OSM/fotos con fallback declarado | 3 | `observed` + `procedural` | `src/recon/evidence.js:829-847`; `src/app.js:3694-3723`, `src/app.js:4497` | `tests/recon_evidence.test.js` (código); suite P0 ejecutada (`docs/PHASE_2_2_P0_VALIDATION.md:47`). | Fuera del radio con evidencia el clasificador marca `procedural`; la P0 valida el contenedor de evidencia, no la botánica. |
| Piloto con fotos sin GPS individual | 3 | `observed` | `docs/PBR_VEGETATION_PHASE_2.md:191-195` | — | 12 fotos, 10 confirmadas; evidencia general del radio de 25 km, no por sector. |
| Alfa de hojas y atlas | 2 | `procedural` | `src/app.js:943-1051`; `src/app.js:5741` | — | Compatibilidad con r128 y alfa PNG verificada por código/tests, **no** visualmente (`docs/PBR_VEGETATION_PHASE_2.md:196-200`). |
| Especies y fenología validadas en campo | 4 | `unknown` | — | — | No hay juego de fotos botánicas de campo ni recorrido validado (`docs/PBR_VEGETATION_PHASE_2.md:193-195`). |
| Variación estacional y densidad por especie | 6 | `procedural` | `src/core.js:1052` (`season`); presets en `src/app.js:3373-3378` | — | Base implementada; mejorable con reglas propias generales, sin depender de un parque concreto. |

## 5. Objetos ambientales

| Característica | Cat. | Taxonomía | Evidencia de implementación | Evidencia de validación | Observación |
|---|---|---|---|---|---|
| Objetos a mano georreferenciados y editables | 2 | `procedural` | `src/objetos.js:1-10`, `src/objetos.js:11-25`, `src/objetos.js:54-125` | — | Se conservan por lat/lon al regenerar; sin prueba de edición visual documentada. |
| Casas, galpones, puentes, personas, público, piedras, lagos | 2 | `procedural` | `src/objetos.js:89-121` | — | Mallas propias con materiales internos. |
| Alambrados, tranqueras y edificios del entorno | 3 | `measured` + `procedural` | `src/app.js:2400-2423`, `src/app.js:2519-2613` | — | Usa Overpass/OSM cuando responde; si no, se generan según la zona (`src/app.js:2613`). Dependencia externa parcial. |
| Cartelería, largada, llegada y controles | 2 | `procedural` | `src/app.js:1056-1144`, `src/app.js:3457-3467` | — | Señales de curva y carteles generados por canvas. |
| Pasto con volumen en el visor web | 2 | `estimated` | `src/entorno.js:196-201` | — | Densidades `ESTIMADO_DE_FOTOS`; se rearma al mover la cámara más de 8 m. |
| GrassFX y geometría lejana en CSP | 5 | `procedural` | `src/entorno.js:180-193` | — | Requiere CSP ≥ 0.1.79 instalado; la pista solo emite `ext_config.ini`. |
| Water/buildings/power/tracks de Overpass lejano | 5 | `measured` | `src/entorno.js:19-25` | — | Servicio Overpass externo; sin verificación de cobertura en este inventario. |
| Modelos de alta fidelidad para objetos | 4 | `unknown` | — | — | No hay mallas detalladas propias más allá de cajas/billboards/icoesferas. |

## 6. Iluminación y atmósfera

| Característica | Cat. | Taxonomía | Evidencia de implementación | Evidencia de validación | Observación |
|---|---|---|---|---|---|
| Visor: luz hemisférica + direccional con sombras PCF | 2 | `procedural` | `src/app.js:5333-5351` | — | `shadowMap` 2048×2048, cámara de sombra seguidora (`src/app.js:5341-5346`). Sin captura revisada. |
| Cielo HDRI Poly Haven CC0 y luz derivada del panorama | 5 | `calculated` | `src/app.js:1157-1193` | — | Asset externo en Git LFS/CDN (`src/app.js:1162-1169`); versión 8-bit, intensidad aproximada (`src/app.js:1161`). |
| Cielo nublado dibujado | 2 | `estimated` | `src/app.js:1147-1156`, `src/app.js:1194-1208` | — | Colores `ESTIMADO_DE_FOTOS` de franja de cielo. |
| Bruma exponencial | 3 | `estimated` | `src/app.js:1182-1191` | — | `k=1.9e-4` estimado de fotos; parcheo de `ShaderChunk` con `try/catch` (`src/app.js:1184-1185`). |
| Iluminación en AC/RBR | 5 | `unknown` | `src/entorno.js:182-183`, `src/entorno.js:193` | — | El clima lo impone el juego/CSP; la pista solo recomienda nublado y emite `LIT_MULT`/`SPECULAR_MULT`. |
| Validación visual de luz, sombras y atmósfera | 4 | `unknown` | — | Ninguna captura; límites en `docs/PBR_VEGETATION_PHASE_2.md:196-200` y `docs/PHASE_2_2_P0_VALIDATION.md:75-80`. | La prueba de humo solo comprueba carga y consola (`docs/PHASE_2_2_P0_VALIDATION.md:58-67`). |
| Exponer y fijar preset de luz para capturas repetibles | 6 | `procedural` | `src/app.js:1186-1201` | — | Base implementada; mejorable con procedimientos propios de captura determinista. |

## 7. Detalles visuales

| Característica | Cat. | Taxonomía | Evidencia de implementación | Evidencia de validación | Observación |
|---|---|---|---|---|---|
| Huellas pintadas y hundidas con máscara compartida | 3 | `estimated` | `src/app.js:1726-1744`; `config/parametros_fisicos.json:4-107` | — | Separación 1,7 m, ancho 0,62 m y factor AO de huella son PROVISIONALES. |
| Relieve pintado: piedras, baches, bordos, charcos | 2 | `procedural` | `src/core.js:415-560`; `src/app.js:873-899` | — | La pintura deriva de la misma máscara que la malla. |
| Texturas de cuneta, banquina, tierra y barranca | 2 | `estimated` | `src/app.js:1215-1292` | — | Mezclas de pasto/piedras con gradientes; origen estimado de fotos. |
| Detalle fino multilayer, máscara y normal del detalle | 3 | `estimated` | `src/app.js:5749-5757`; `docs/POST_IMPLEMENTATION_AUDIT_PBR.md:153-166` | — | Slots generados, pero sin calibración ni apariencia verificada. |
| Líquenes y otros elementos finos | 3 | `procedural` | `src/app.js:1029` | — | Se retiraron los sueltos porque se veían como rayas flotando; decisión visual documentada en código, sin captura. |
| Matas de pasto, flores y rosetas en borde | 2 | `estimated` | `src/entorno.js:196-200` | — | Tamaños y densidades estimados. |
| Comparación visual de detalles con capturas | 4 | `unknown` | — | Sin capturas ni revisión humana documentada (`docs/PHASE_2_2_P0_VALIDATION.md:75-76`). | — |

## 8. LOD y estrategias de rendimiento implementadas

> Esta sección inventaria **mecanismos de LOD/caché** existentes. No reitera los hallazgos de la auditoría de rendimiento 3D ya realizada en `ses_dff51e651ffexDxuZ62r7b34sj`; esa auditoría se usa solo como referencia a través de `docs/REALISM_BENCHMARK_REPORT.md:103-109`.

| Característica | Cat. | Taxonomía | Evidencia de implementación | Evidencia de validación | Observación |
|---|---|---|---|---|---|
| LOD de vegetación por celda y rango | 2 | `procedural` | `src/core.js:1048-1055` | — | Cuatro niveles nominales; sin medición de coste ni de pops. |
| LOD de piedras | 2 | `procedural` | `src/core.js:472-480` | — | Mallas visuales con `lod=[0,25]`. |
| Caché de geometría y texturas ORM | 2 | `procedural` | `src/core.js:155-204`; `src/app.js:1929`, `src/app.js:2082-2089` | — | Se invalida con `PACK.changed` (`src/app.js:2032`). |
| Carga de blobs con caché local | 2 | `procedural` | `src/app.js:641-645` | — | `IndexedDB` para tiles; sin medición de aciertos. |
| Cesión de hilo en exportación DDS/KN5 | 2 | `procedural` | `src/app.js:5744`, `src/app.js:5759-5767` | — | `Core.yieldIfOver`; sin perfil de tiempos propio en este inventario. |
| Particionado y límite de mallas | 2 | `procedural` | `src/app.js:5712-5740`; `src/app.js:135` | — | 65.000 vértices por malla, bloques de 100 m y límite `MAX_KM = 20`. El límite ya está registrado en la auditoría de referencia; no se cuenta como hallazgo nuevo. |
| Medición propia de FPS / tiempo de carga / pops | 4 | `unknown` | — | — | No hay medición publicada en este repositorio; ver referencia de auditoría indicada arriba. |
| Perfil de LOD configurable y medible | 6 | `procedural` | `src/core.js:1051-1052` | — | Los rangos ya son parámetros; mejorable con contadores y capturas. |

## 9. Exportación `.kn5` / AC / CSP

| Característica | Cat. | Taxonomía | Evidencia de implementación | Evidencia de validación | Observación |
|---|---|---|---|---|---|
| Escritor directo de `.kn5` v5 | 2 | `procedural` | `src/app.js:5695-5769` | — | Formato según Kn5Writer (Y arriba, V invertida, índices 16 bit); sin carga real en AC. |
| ZIP con `content/tracks/<slug>` y carpetas auxiliares | 2 | `procedural` | `src/app.js:5112-5145`, `src/app.js:5176-5177` | — | Incluye fuente OBJ opcional y paquete RBR opcional. |
| `surfaces.ini` con FRICTION, DAMPING y vibración | 2 | `calculated` | `src/app.js:4996-5029` | — | Valores derivados de `SURF`; sin comportamiento de conducción validado. |
| Línea de IA y notas para copiloto CSP | 2 | `procedural` | `src/app.js:5032-5064` | — | Formato v7 de Kunos; `generador_pacenotes.rc-notes` version 3. |
| `ext_config.ini` para CSP | 2 | `procedural` | `src/entorno.js:180-193`, enganche en `src/app.js:5133` | — | GrassFX, `Material_DistantGeometry` y `LIGHTING`. Requiere CSP externo para tener efecto (categoría 5 en ejecución). |
| Paquete RBR/BTB (OBJ + DDS) | 3 | `procedural` | `src/app.js:4868-4994`; `src/app.js:3956-3958` | — | RBR usa solo color; normal/altura quedan como material de apoyo. Sin prueba en RBR. |
| Diagnóstico de alineación calculado al exportar | 2 | `calculated` | `src/app.js:5065-5084`, `src/app.js:5141` | — | Compara minimapa, línea de IA y malla; es un cálculo propio, no una validación independiente. |
| Reportes de materiales, vegetación, licencias y validación | 2 | `procedural` | `src/app.js:5148-5152` | — | `MATERIALES.txt`, `VEGETACION.txt`, `VALIDACION.txt`, `LICENCIAS_DATOS.txt`. |
| Exportación verificada de extremo a extremo en simulador | 4 | `unknown` | — | `docs/PHASE_2_2_P0_VALIDATION.md:79-82`; `docs/POST_IMPLEMENTATION_AUDIT_PBR.md:393-396` | Sin V1/V2, sin ZIP real verificado con todos los artefactos. |
| Apariencia dentro de AC/RBR | 5 | `unknown` | — | `docs/PBR_VEGETATION_PHASE_2.md:199-200` | No hay simulador instalado; se verificó que formatos/slots no cambiaron, no cómo se ve. |

## 10. Trazabilidad

| Característica | Cat. | Taxonomía | Evidencia de implementación | Evidencia de validación | Observación |
|---|---|---|---|---|---|
| Taxonomía cerrada de evidencia | 1 | `procedural` | `src/recon/assist.js:8`, `src/recon/assist.js:26`; `src/recon/model.js:11-21`; `src/recon/evidence.js:10-13` | Registro de ejecución y bundle verificado en `docs/PHASE_2_2_P0_VALIDATION.md:40-42`. | Alias legacy `generated` documentado en `src/recon/assist.js:114`. |
| Hash SHA-256 de bytes sin inventar valores | 1 | `measured` | `src/recon/model.js:64-90` | Hash de `abc` verificado en navegador: `docs/PHASE_2_2_P0_VALIDATION.md:66`; suite P0 en `:47`. | Degrada a `status:'unavailable'` si falta `crypto`. |
| Esquema de evidencia, claims y regla de no promoción | 1 | `measured` | `src/recon/evidence.js:993-1011`, `src/recon/evidence.js:1260-1295`, `src/recon/evidence.js:1357-1358` | `tests/recon_evidence.test.js` (código); 69/69 ejecutados en `docs/PHASE_2_2_P0_VALIDATION.md:47`. | Una observación o foto no medida no habilita geometría/elevación. |
| Ancla geográfica verificada | 1 | `measured` | `src/recon/model.js:139-147` | Fecha y fuente declaradas en la propia línea `src/recon/model.js:139`. | El trazado real **no** se inventa: `src/recon/model.js:147`. |
| Ingesta GPX/KML/GeoJSON y GeoTIFF | 2 | `measured` | `src/recon/formats.js:119-121`; `src/recon/geotiff.js:53-70` | `tests/recon_hito1.test.js`, `tests/recon_geotiff.test.js` (código). | No se importó un archivo real del usuario (`docs/PHASE_2_2_P0_VALIDATION.md:77-78`). |
| Asistente con planes, evidencia citada y deshacer | 2 | `procedural` | `src/recon/assist.js:157-168`, `src/recon/assist.js:374-404`, `src/recon/assist.js:445-503` | `tests/recon_assist.test.js`, `tests/phase22_p0.test.js` (código). | El plan queda desactualizado si cambia el proyecto (`src/recon/assist.js:430-433`). |
| Trazas exportadas en el ZIP | 2 | `calculated` | `src/app.js:5153-5164` (`eje_camino.csv/.gpx/.kml`, `zonas_superficie.csv`, `puntos_criticos.csv`) | — | Misma conversión de ejes declarada en `src/app.js:5082`. |
| Diagnóstico de píxeles contra manifiesto | 1 | `measured` | `src/recon/ao_diagnostic.js:37-51` | `tests/phase21_ao_diagnostic.test.js` (código); ejecución registrada en `docs/PHASE_2_2_P0_VALIDATION.md:70`. | No promueve mapas a PBR. |
| Historial de edición de la sesión | 2 | `procedural` | `src/editor3d.js:158-221` | — | `undo/redo` con `Date.now()` y hasta 200 entradas; no es persistente. |
| Manifiesto por archivo exportado con hash propio | 6 | `procedural` | `src/app.js:5151` declara fuentes pero no hash por artefacto. | — | Mejorable: incluir hash y versión de esquema por textura/asset del ZIP. |

---

## Las cinco mejoras de mayor impacto

Criterio aplicado: **impacto visual verificable × viabilidad web × reutilización general**. Se excluyen soluciones específicas de un parque, tramo o piloto concreto; cada mejora lleva una comprobación observable que permitiría pasar de categoría 2/3 a categoría 1.

1. **Captura visual repetible y verificable del visor.** Fijar cámara, cielo/HDRI y semilla; generar un conjunto pequeño de capturas por versión y compararlas con una métrica simple de diferencia de píxeles. Impacto alto porque convierte todas las afirmaciones de apariencia en evidencia; viabilidad alta porque el visor ya existe y ya produce `preview.png` (`src/app.js:5145`); reutilizable en cualquier tramo. Verificación: capturas con diff y registro de ejecución, sustituyendo el vacío documentado en `docs/PBR_VEGETATION_PHASE_2.md:196-200` y `docs/PHASE_2_2_P0_VALIDATION.md:75-76`.

2. **Contrato PBR verificable de extremo a extremo.** Sustituir la convención inferida R/G/B (`src/app.js:2069`, `docs/PBR_VEGETATION_PHASE_2.md:18-33`) por una declaración comprobada y extenderla del visor a los slots exportados, reutilizando el mediador que ya mide píxeles (`src/recon/ao_diagnostic.js:8-51`). Impacto visual alto sobre piedras, cunetas y banquinas; viabilidad web alta (el análisis de canales y el diagnóstico ya están implementados); general porque no depende de un material local. Verificación: el mismo archivo de prueba debe dar `match=true` y producir un slot con valores medidos, no `unknown` (`src/app.js:2144-2149`).

3. **Continuidad medible carretera–terreno en los bordes.** Convertir los ajustes de `edgeFix` y del perfil lateral (`src/core.js:811-848`, `src/core.js:275-324`) en un control con un número verificable: desnivel máximo entre el borde de la calzada y el terreno a 1, 5 y 15 m, por sector. Impacto visual alto (evita paredones falsos y escalones); viabilidad web alta (es geometría pura y ya existe el editor de sección); reutilizable en cualquier tramo. Verificación: un CSV de continuidad dentro del ZIP, con límites explícitos, en lugar de solo el diagnóstico de alineación actual (`src/app.js:5065-5084`).

4. **Vegetación con variedad y LOD auditables.** Aprovechar los niveles y la semilla existentes (`src/core.js:1048-1055`, `src/core.js:958-1066`) para exponer densidad, altura y mezcla de formas por regla general, y emitir contadores por nivel (`n3d`, `nSimple`, `nCard`, `nLogs`, `nShrub`, ya presentes en `src/core.js:1053`). Impacto visual alto; viabilidad web media-alta; reutilizable porque no fija especies por lugar. Verificación: conteo por celda y captura en tres distancias, sin depender del piloto ni de fotos botánicas nuevas.

5. **Convertir parámetros PROVISIONALES en parámetros trazables.** El archivo declara que todo es provisional (`config/parametros_fisicos.json:2`) y los factores de detalle también (`docs/POST_IMPLEMENTATION_AUDIT_PBR.md:153-166`). Proponer un panel donde cada valor lleve token de taxonomía, fuente y fecha, y donde `MATERIALES.txt` (`src/app.js:5148`) exporte esa procedencia. Impacto visual indirecto pero alto porque permite atribuir cambios de apariencia; viabilidad web alta; reutilizable en cualquier configuración. Verificación: cada parámetro del informe llevaría `estimated|calculated|procedural` y un registro reproducible, en lugar de `PROVISIONAL` sin origen.

---

## Riesgos técnicos y de rendimiento

- **No se reitera la auditoría de rendimiento 3D** ya realizada en `ses_dff51e651ffexDxuZ62r7b34sj`. Sus riesgos conocidos (CDN Three.js r128 sin vendorizar, coste en hilo principal, object URLs, `MAX_KM`, DEM ~30 m) están registrados en `docs/REALISM_BENCHMARK_REPORT.md:103-109` y se consultan ahí. Los mecanismos propios de LOD/caché se enumeran únicamente en la sección 8, no como hallazgos de auditoría.
- **Riesgo de atribución:** los valores de relieve, cunetas y detalle son PROVISIONALES (`config/parametros_fisicos.json:2`, `docs/POST_IMPLEMENTATION_AUDIT_PBR.md:153-166`). Cualquier mejora visual no puede declararse «más realista» solo por cambiarlos; necesita una medición o captura.
- **Riesgo semántico:** la correspondencia de canales AO/rugosidad/altura es inferida y el propio diagnóstico niega usarla como PBR (`docs/PBR_VEGETATION_PHASE_2.md:18-33`, `src/recon/ao_diagnostic.js:49`). Hay convertibilidad aparente sin contrato.
- **Riesgo de dependencia externa:** DEM, OSM, Overpass, Mapillary, HDRI y CDN pueden fallar o cambiar (`src/app.js:647-705`, `src/entorno.js:19-24`, `src/app.js:1162-1167`). La app tiene fallbacks y caché, pero la procedencia del resultado variará según qué fuente responda (`src/app.js:2613`).
- **Riesgo de motor:** CSP y el clima no los impone la pista (`src/entorno.js:182-183`); sin CSP, `ext_config.ini` no tiene efecto y el pasto volumétrico no aparece.
- **Riesgo de cierre de ciclo:** no hay V1/V2 ni ZIP verificado en simulador (`docs/PHASE_2_2_P0_VALIDATION.md:79-82`, `docs/POST_IMPLEMENTATION_AUDIT_PBR.md:393-396`); la apariencia final puede diferir del visor aunque los formatos sean correctos.
- **Riesgo de muestra:** no hay segundo tramo independiente ni ingesta real de archivos del usuario (`docs/PHASE_2_2_P0_VALIDATION.md:77-83`), por lo que una conclusión de calidad no puede generalizarse.

## Pendiente de la referencia

- La carpeta Drive indicada (`Texturas`) **sí se pudo leer** tras iniciar sesión en el navegador, pero contiene **exclusivamente 15 archivos `.jpg`**: no hay `.kn5`, ZIP ni carpeta de pista. El usuario aclaró que **la referencia son únicamente esas 15 imágenes** (`docs/REALISM_BENCHMARK_REPORT.md:15-44`). Por decisión explícita no se sustituyó por otra pista. Este inventario, por tanto, **no contiene ninguna comparación ni veredicto de paridad** con esa referencia.
- La transferencia de las imágenes al entorno local no se logró por `fetch` (CORS) ni por navegación a `drive.google.com/uc?export=download` (`ERR_FAILED`). El usuario indicó que **no se insista con ese mecanismo**; quedó preparado el procedimiento para incorporarlas como archivos locales (`docs/REALISM_BENCHMARK_REPORT.md`, sección 10).
- Queda pendiente, en este orden:
  1. Obtener acceso legítimo a la carpeta y confirmar la lista de archivos y su licencia de uso.
  2. Seleccionar capturas equivalentes (mismo tipo de vía, condición de luz, resolución y cámara) sin inventar puntos de comparación.
  3. Ejecutar V0 sobre un tramo propio y capturar las mismas vistas (`docs/REALISM_BENCHMARK_REPORT.md:100-101`).
  4. Ejecutar V1 (carga en AC) y V2 (conducción/fidelidad) antes de declarar cualquier objetivo de realismo cumplido (`docs/PHASE_2_2_P0_VALIDATION.md:79-80`, `docs/REALISM_BENCHMARK_REPORT.md:95-101`).
  5. Registrar diferencias concretas por dimensión y convertirlas en mejoras con evidencia, no en impresiones.
  6. Repetir el flujo en un segundo tramo geográfico independiente (`docs/REALISM_BENCHMARK_REPORT.md:98`, `docs/PHASE_2_2_P0_VALIDATION.md:83`).
- Si la referencia sigue inaccesible, el estado de toda comparación debe permanecer como `unknown` en la taxonomía; no se debe inferir semejanza ni superioridad a partir del código propio.
