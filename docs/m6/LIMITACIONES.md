# M6 — Limitaciones (M6-A + circuito mínimo B1/B3/D/E/F)

Se actualiza en cada fase. Cada límite lleva su motivo técnico y el siguiente paso.

## Del formato y de la información disponible

| Límite | Motivo | Siguiente paso |
|---|---|---|
| Sin `surfaces.ini` no se recupera el agarre, la amortiguación ni la vibración | No están en el KN5 | Pedir la carpeta de la pista. Si no hay, el usuario elige la superficie de un catálogo documentado y el valor queda como «elegido», no como «recuperado». |
| La KEY física sin `surfaces.ini` es una inferencia | AC asocia por nombre `<dígitos><KEY>`; la regla exacta de prefijo no es pública | Mostrar «inferido». Con `surfaces.ini`, se elige la KEY más larga que coincide. |
| Las KEY por defecto de AC (ROAD, GRASS, KERB, SAND y WALL) pueden faltar en el `surfaces.ini` de la pista. Lo vimos en `drift` de Kunos: `1ROAD`, `nGRASS` y `nWALL` con un `surfaces.ini` que define solo TARMAC-DRIFT y KERB | Vienen de `system/data/surfaces.ini` del juego, que no está en la carpeta de la pista. Que AC complete así las que faltan se deduce de que la pista oficial funciona; no se probó en el juego | Se marcan `sistema AC`. No se editan en el lugar: sus valores no vienen con la pista y no se inventan. Para cambiar el agarre, se define una KEY propia y se asigna |
| Los parámetros de generación (semillas, perfiles, presets, fuente del DEM) no se recuperan en modo B | El KN5 solo tiene la geometría resultante | Reconstrucción por inferencia (M6-C) con confianza; el usuario corrige. |
| La altimetría en modo B tiene la precisión de la malla, no la de una fuente | No se puede saber de qué DEM salió | No se informa precisión. Se permite importar otra fuente (GPX, DEM) para mejorarla. |
| `ext_config.ini`, Lua y efectos CSP solo se recuperan si están en la carpeta | Viven fuera del KN5 | Se leen como texto y quedan desactivados hasta que el usuario decida. |
| Texturas externas: que AC busque texturas de pista fuera del KN5 **no está verificado** | Sin documentación oficial ni prueba en el juego | Al exportar, se embeben las texturas externas que se usen, si el usuario confirma que puede redistribuirlas. |
| PNG/JPG dentro de un KN5: el lector los reconoce (aparecen en un mod real, `obj2`: 3 JPG y 1 PNG), pero que AC los cargue **no está verificado** | Kunos usa DDS | Avisar y ofrecer conversión a DDS al exportar (M6-F). |
| Mallas con huesos (clase 3): se leen y se conservan intactas, pero no se editan | El generador no tiene esqueletos; 8 bytes de la cola no están documentados | Se copian byte a byte en la exportación por injerto. |
| `MisteryBytes` (8 B) de la clase 3 | Sin documentación (AcTools los copia sin interpretarlos) | Se conservan tal cual. |
| Un NaN con carga útil no estándar en una propiedad de material o en una matriz se reescribe como NaN canónico, **aunque no se haya editado** | El escritor vuelve a codificar propiedades y matrices desde números de JS. Los vértices e índices de mallas no tocadas sí se copian en bytes. | Ninguna fixture lo tiene y el preflight ya bloquea un NaN en propiedades. Si aparece en un KN5 real, guardar los bytes crudos de propiedades y matrices como se hace con los textos no UTF-8. |

## Del camino «regenerar con buildKN5» (medido en `tests/m6_kn5_buildkn5_ida_vuelta.test.js`)

`buildKN5` sobre mallas importadas conserva triángulos, UV y puntos AC. Pierde lo siguiente:

- **Jerarquía.** Queda plana.
- **Mallas con huesos.** Se omiten.
- **Normales y tangentes originales.** Se recalculan y se suavizan en las uniones del suelo.
- **Materiales.** Shaders, propiedades, alphaTest/blend y texturas originales: los reemplaza el catálogo del generador. Se conservaron 0 de 3, 0 de 4 y 0 de 8 texturas.
- **Nombres de mallas físicas de 400 caras o más.** Se parten en bloques de 100 m (`chunkMesh`).

**Colisión de nombres.** Un material importado con nombre del catálogo (`road`, `grass`, `tree`…) recibiría los shaders y texturas del generador.

**Decisión.** La exportación de M6 es **por injerto** (ver `ARQUITECTURA.md` §6): buildKN5 solo para lo regenerado, con los materiales renombrados si chocan.

## Del circuito mínimo (importar → clasificar → editar → exportar → .rallyproject)

| Límite | Motivo | Siguiente paso |
|---|---|---|
| La importación corre en el hilo principal, **por tandas** (cierre M6): lectura, verificación (`leerAsync`), inventario, eje y clasificación ceden al event loop cada ~12 ms y se cancelan con `AbortController` (`importarAsync`/`clasificarAsync`). La salida es la misma que la versión síncrona (mismo generador; tests con f09, una sintética estilo Kunos y una de 2 km). Dentro de una tanda, una malla muy grande se procesa entera (`rasgos` de una malla no se parte) | Worker descartado por ahora: habría que transferir el modelo (ArrayBuffer) y reconstruir el inventario del otro lado; es un cambio de arquitectura que no hace falta para cancelar | Si una sola malla enorme congela la página más de ~1 s, partir `rasgos` por bloques de vértices o pasar a un Worker |
| Clasificación con nombres ofuscados: 53 % de acierto en f09 (4 desconocidos, 12 errores, sobre 34) | Sin nombres, banquina, cuneta y talud del generador se parecen mucho en geometría (franjas casi planas a 3,5–6 m del eje). La verdad sale de los nombres físicos, que a veces no coinciden con la forma (`10010DITCHROAD` es una franja plana) | El usuario corrige a mano (`cambiarCategoria`, no se pisa). Mejorar con la continuidad entre mallas vecinas (bordes compartidos) y la textura media. En pistas reales los nombres físicos `<n><KEY>` siempre están: AC los necesita |
| El eje reconstruido sigue **un** camino | La cadena de celdas no modela cruces ni ramales: las zonas sin visitar bajan la confianza y se informan | Partir en varios ejes cuando sobran más del 10 % de celdas; marcarlo a mano |
| Modo A con `.pista.json` real: el eje se calcula desde `pick.path` (o `wps` en «Línea libre») con la proyección de app.js (centro de la caja del recorrido + `Core.makeProj`). En «Ruta automática» el camino lo trazó OSRM y no queda en el proyecto: el eje se reconstruye desde el KN5 (inferido) | El proyecto guarda solo los puntos de paso | Guardar `routeGeom` en el `.pista.json` |
| El eje del proyecto supone que el KN5 salió de ese proyecto sin moverlo (origen = centro del recorrido); si se exportó con otro margen o se movió en un editor externo, no coincide | El KN5 no guarda su georreferencia | Comparar con el eje reconstruido y avisar si difieren más de 1 m |
| Visor: colores por categoría/material, no las texturas reales (DDS) | three r128 de la app no trae cargador DDS; decodificarlas costaría memoria | Subir DXT con `WEBGL_compressed_texture_s3tc` solo para las mallas visibles |
| «Ocultar» en el visor es solo de vista (no cambia la pista exportada); eliminar/ocultar en AC no tiene botón | `m6_edicion` no tiene esa operación | Agregar `ocultar`/`eliminar` con historial |
| La sección transversal es un corte simple de las mallas visibles (±30 m, ±2 m de tramo) | Herramienta de inspección, no de medición | — |
| .rallyproject de terceros: el sha256 del manifiesto no prueba el origen (quien arma el archivo lo recalcula) | No hay firma | Se valida el contenido: rutas del historial sin `__proto__`/`constructor`/`prototype`, tipos de objetos, sectores y del informe, categorías de la lista. La interfaz escapa todo texto que viene de un archivo (tests `m6_rallyproject_malicioso` y Chrome) |
| El peralte, la cuneta y la elevación son **deformaciones verticales** de las mallas existentes | No hay segundo motor de terreno (misión §13). Regenerar un sector con `Core.buildRoute` + `buildKN5` e injertarlo queda para la fase siguiente | Injerto de mallas regeneradas (ARQUITECTURA §6, paso 4) |
| Normales: se recalculan solo en los vértices movidos, con las caras de la propia malla | En las uniones entre mallas distintas la normal no promedia con la malla vecina: puede verse una costura de luz leve | Promediar con los vértices coincidentes de las mallas vecinas afectadas |
| El peralte cambia la geometría de las mallas físicas (en el generador la calzada visible es la física), pero no toca `surfaces.ini` | Es lo que AC usa para conducir: la pendiente está en la malla | — |
| Una KEY nueva (`M<letra><KEY>`, por ejemplo `MAROAD`) copia los valores de la KEY de origen y cambia solo lo pedido | No se inventan valores físicos | El catálogo de superficies del generador (SURF) se puede ofrecer como origen en la UI |
| `.rallyproject` sin compresión y sin ZIP64 (máximo 4 GB) | Se lee sin dependencias en el navegador; el KN5 y los DDS casi no comprimen | Si hace falta, DEFLATE con `CompressionStream` en el navegador |
| Lo excluido por no redistribuible hay que aportarlo al abrir (se reconoce por sha256) | Es la regla de la misión §10 | — |
| Rendimiento con KN5 reales (`evidencias/m6/prueba_kn5_reales.md`). `drift` (179,5 MB, 1,2 M de triángulos): análisis de 6 a 8 s en la UI, visor completo en 10 a 11 s, validar 4 s, ZIP en 5 a 11 s, heap final de unos 470 MB y unos 2,3 GB de RSS en Chromium. `obj2`: 1,1 s; `aero`: 0,3 s | — | — |
| Un KN5 de ~800 MB (como `fafenew`) entra en los límites (UI: 1 GB por archivo), pero **no se midió**. Se estiman 2,5 a 3,5 GB de heap entre análisis, validación y descarga | El archivo real no estaba disponible. La pista y el KN5 exportado conviven en memoria durante la validación | Medirlo con el archivo real. Si no alcanza: exportar sin validar en memoria (escribir por partes al Blob) y mover la importación a un Worker. Con 8 GB, cerrar el visor antes de exportar |
| Cancelación de la clasificación (cierre M6): **resuelta**. «Cancelar» corta en la tanda siguiente; no queda proyecto presentado como válido (proyecto, modelo, bytes, selección y mallas del visor se sueltan; los pasos que necesitan proyecto se deshabilitan) y la siguiente importación funciona. Probado en Node (AbortController a mitad) y en Chrome (cancelar a mitad de una pista sintética de 10 km). **No se midió con `drift`** (los KN5 reales ya no están) | Al empezar otra importación se suelta la pista anterior aunque tenga cambios sin guardar: guardar el `.rallyproject` antes | Pedir confirmación si hay cambios sin guardar |
| En circuitos o explanadas (`drift`) el eje reconstruido es **una** línea con confianza baja (0,45; ancho mediano 27 m; 48 zonas de calzada fuera del eje) | El eje modela un solo camino, no una red de calles ni un circuito con boxes | Las ediciones por zona son aproximadas. Usar ediciones por objeto (material, superficie, categoría). Siguiente paso: varios ejes o trazar el eje a mano |
| Pistas de Kunos y mods (cierre M6): reglas por nombre, material y shader (`KSBB_`, neumáticos `tyre/tires/gomme`, vehículos, público, banderas y shader `ksFlags`, tribunas, árboles, fondo) que solo se aplican a lo «desconocido» o con confianza automática menor a 0,6. Nunca cambian lo de confianza alta, las mallas físicas `<n><KEY>`, los `AC_*`, las invisibles ni las correcciones manuales. Confianza 0,55 a 0,7 con su motivo. En una fixture sintética que imita esos nombres los desconocidos pasan de 7 a 1. **No se volvió a medir con `drift`** (137 de 308 antes): los archivos reales ya no están | Las convenciones documentadas de AC son `AC_*`, `<n><KEY>` y los shaders `ks*`. `KSBB_` se observó en `drift` (tribunas y carteles) y no tiene documentación pública. Las palabras en inglés son heurísticas: un nombre engañoso da una categoría equivocada (con confianza media, corregible) | Medir con `drift` cuando esté disponible. Una categoría propia «tribuna o neumático» si hace falta |
| Mallas de más de 65 535 vértices (índices de 16 bits) que **ya trae** el original, como `aero` (mod): se conservan y se avisan, pero no bloquean. Si una edición las genera, sí bloquea | Problema del archivo original, no de la exportación | — |
| Las mallas con huesos se conservan, pero ninguna operación las edita | — | — |

## De este entorno

- No hay Assetto Corsa. Toda validación es **estática**: lectura completa, conteos contra la auditoría Python y `tools/kn5_preflight.py`. Nada se probó en el juego.
- `Kn5Reader` de AcTools no es público: la lectura se dedujo del escritor de AcTools y del de este repo. Se verificó con fixtures propias y, el 16/12, con **tres KN5 reales**: `drift` de Kunos (v6, 179,5 MB) y `obj2` y `aero` de un mod (v5). Los tres se leen sin errores y salen **byte-idénticos** de lector → escritor (`evidencias/m6/prueba_kn5_reales.md`).
- Validación estática del KN5 exportado de `drift` con `tools/kn5_preflight.py`: OK. **No hubo prueba en Assetto Corsa.**
