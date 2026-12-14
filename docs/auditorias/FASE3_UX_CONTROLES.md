# Fase 3 · Auditoría de controles de la interfaz (UX)

Fecha: 13/12/2026 · Worktree `/tmp/wt_c` (base `d81b1e8`) · Alcance: `src/template.html`, `src/ui_v2.js`, `src/entorno_ui.js` y la lógica de interfaz de `src/app.js`.
Método: recorrido automático de `template.html` (`tests/helpers/controles_template.js`), búsqueda de cada id en `src/*.js` y seguimiento a mano del valor hasta su uso (generación, exportación, editor o solo interfaz). La tabla completa está al final.

## 1. Resumen

| Concepto | Cantidad |
|---|---|
| Controles con id en `template.html` (input, select, textarea, button) | **281** |
| Visibles al arrancar: Simple / Avanzado / solo Simple | 33 / 118 / 1 |
| Aparecen después de generar (editor lateral, recuperación, checkpoint) | 71 |
| Dentro de la vista 3D | 17 |
| Ocultos siempre (`display:none` en el template, sin código que los muestre) | 41 |
| Sin ninguna referencia en el código | **0** |
| Con código, pero su valor **no llega** a la generación ni a la exportación | **20** (todos ocultos) |
| Que llegan a la generación (G) / solo exportación (X) / parámetros del editor (E) | 103 / 24 / 65 |
| Interfaz y recorrido (U) / vista 3D (V) / procedencia (R) | 27 / 23 / 19 |
| Guardados por `projectState()` y restaurados por `loadProject()` | 182 (antes 181: faltaba el textarea `rgSect`) |
| Controles visibles sin ayuda (HELP o `title`) | antes **28**, ahora **0** |

Controles que crean los scripts (no están en el template): `ui_v2.js` crea la barra de modo (`#v2bar`), el riel de pasos, las pestañas móviles, los botones `?` de ayuda, `↺` (volver al automático), `#v2nuevo`, `#v2mainBtn`, los botones Deshacer del aviso y dos selects compuestos sin id (`data-v2="v2estado"` y `"v2dia"`) que escriben `relief/wear/traffic` y `agua_clima/snow*`: no se guardan porque derivan de los originales, que sí se guardan. `entorno_ui.js` no crea controles. `app.js` crea `#zbKeep/#zbSteppe` (aviso de zona), «Deshacer el reset», `#diagTexto`, los selects `data-role` del pack de texturas y los deslizadores `data-abp` de materiales de Aguas Blancas (estos dos se guardan en el navegador, no en el proyecto). Los controles del panel del visor (`#vpTools`, `#vpParams`) son del visor y no se auditaron.

### Validación de la cifra anterior («0 desconectados, 191 conectados sin validar», UX-08)

- **«0 desconectados» es cierto solo como «0 controles sin código»**: los 281 ids aparecen en el JS (literal, o por familia: `geo_*` vía `PHYSG.on(k)`, `envP1–5` vía `'env' + PKEYS[i]`, `rpGlobal*/rpClass*` vía `data-rp-*`). Ahora lo comprueba un test.
- **Siguiendo el valor hasta su uso hay 20 controles sin efecto** (columna «destino» = N): los 17 del panel «Entorno nuevo» (`#entornoPanel`, oculto con `display:none` y sin código que lo muestre), `envSem`, `bordeOtra` y `gpsFile`. Detalle en §2.1.
- **«191 conectados sin validar»** no sale del código sino de la matriz de `UX_V2_FINAL_HANDOFF.md`. Contado acá: 103 G + 24 X + 65 E = **192** controles cambian el resultado; es la misma población. Tienen test de comportamiento propio, entre otros, `semillaBordes`, hielo, rodadas, nieve, huella V2 y ahora los campos con rango. Los 20 `geo_*` siguen sin test de efecto (propuesta UX-08 vigente).

## 2. Hallazgos

### 2.1 Desconectados u ocultos sin efecto (decisión de Lucas: no se quitó nada)

| Control | Qué pasa | Propuesta |
|---|---|---|
| Panel «Entorno nuevo»: `envBosque`, `envDens`, `envSecas`, `envCaidos`, `envRamas`, `envRamasN`, `envRocasDens`, `envP1–P5`, `envCordAlto`, `envCordBase`, `envCordCortes`, `envMezclaRec`, `envSemRnd` | `ENTORNO_UI.valores()` solo se lee en `projectState()` (`entorno`) y en la huella de la V2. Ningún código de generación lo usa (`biblioteca.js`, `entorno.js`, `core.js` no lo leen). El panel tiene `display:none` fijo. | Quitar el panel y `st.entorno`, **o** conectarlo según `docs/integracion_20261124/HOOKS_ENTORNO_UI.md`. Un test impide que se vuelva visible sin conectarlo. |
| `envPreview` | Funciona (refresca la vista 3D), pero vive en el panel oculto. | Igual que el panel. |
| `envSem` | Lo escribe `aplicarVariante()` en cada Generar; nadie lo lee. | Quitar junto con el panel. |
| `bordeSeed` / `bordeOtra` | `bordeSeed` sí llega (`semillaBordes`), pero «Otra variante» escribe una semilla que `aplicarVariante()` pisa con el número de «Variante» al tocar Generar: el botón no hace nada. Ambos están en el panel oculto. | Sacar `bordeSeed` de `aplicarVariante()` cuando el usuario tocó «Otra variante» (con `dataset.manual`), o quitar el botón. |
| `wearSeed` | Oculto; `aplicarVariante()` lo pisa en cada Generar. Se guarda en el proyecto, pero el valor guardado no se usa. | Dejarlo como dato interno de «Variante» (no mostrar). |
| `gpsFile` | Input oculto sin `<label>` ni botón que lo abra: inalcanzable. Su manejador (`app.js:7732`) importa GoPro/GPX como recorrido; HELP todavía lo describe. | Decidir: exponerlo (botón «Usar GPX como recorrido») o quitar input, manejador y texto de HELP. |
| `photoTrees`, `demSrc`, servicios externos y revisión de fotos (`reconPhotos`, `reconReviewer`, `reconDerive`, `reconApplyEvidence`, `mlyToken`, `reconMly*`, `reconOv*`, `reconOverpass`) | Conectados pero ocultos. Riesgo: un proyecto viejo puede traer un valor distinto del de fábrica (p. ej. `demSrc = terrarium`, `photoTrees = true`) que cambia el resultado sin que se vea. | Si quedan ocultos para siempre, ignorarlos en `loadProject` o mostrarlos en modo Diagnóstico. |

### 2.2 Valores que no se guardaban o no se restauraban de verdad (corregido)

- `rgSect` (textarea con los puntos de sector rg_*) **no entraba en el proyecto**: `projectState()` solo recorría `input` y `select`. Ahora entra (salvo `#diagTexto`). La huella de la V2 también lo cuenta.
- `loadProject()` escribe el valor de cada control **sin disparar sus eventos**. Tres controles guardan su efecto en otro lado, así que mostraban el valor del proyecto mientras la generación usaba el anterior, en silencio: `packOn` → `PACK.on`, `rgTrans/rgStones/rgTracks/rgSect` → `RGLIB.cfg` (que además vive en el navegador) y `rpDestino` → perfil activo de `RenderProfiles`. Ahora `sincronizarControlesCargados()` les avisa.
- Los números al lado de los deslizadores (`.rngv`, `cordon_piedras_val`) quedaban con el valor viejo después de abrir un proyecto. Ahora se refrescan; al panel de luz no se le manda «input» porque crearía ajustes nuevos.
- Fuera del proyecto a propósito: `cielo`, `pvQual`, `dragR`, `navKm` (preferencias de la vista 3D), el modo Simple/Avanzado (en el navegador), archivos, token. `valOk` («Revisé y apruebo») **sí** viaja en el archivo: la aprobación de una generación queda marcada en la siguiente. Propuesta: no guardarlo.

### 2.3 Rangos y validación (corregido donde rompía la generación)

Antes, `opt()` hacía `+campo.value`. Un campo vacío, o con texto que el navegador no entiende (en `type=number`, «7,5» puede dar `value = ''`), daba **0**: ancho 0 m o suavizado 0. Un valor fuera de rango pasaba tal cual: un margen de 5000 m dispara la descarga de elevación y la memoria. Cambios:

- `UI_RANGOS` (lógica pura en `ui_v2.js`) acota con los **min/max del propio template**, sin valores nuevos. `numCtl()` (`app.js`) lo usa en `opt()` para `width`, `margin`, `hsmooth`, `treeClear` y `snowAlt` (vacío → 2500, el valor de fábrica; «0» se respeta porque es la nieve «en todo el tramo» de la V2), y en `paisajeCfg()` para `paisajeK`. **Bug:** `+k.value || 1` convertía la intensidad 0 en 1.
- Aviso al salir del campo: todo `input[type=number]` del panel que tenga min/max y quede fuera de rango o ilegible se lleva al límite (o al valor de fábrica) y se avisa en el log («Ancho fijo / por defecto»: 500 está fuera del rango 3–20; se usa 20.). Vacío sigue siendo «automático» y no se toca. Corre en fase de captura, así los manejadores propios (entorno, rg_*, luz) ya ven el valor corregido. Cubre también `agua_*`, `hielo_*` y `rod_trocha` (`agua.js` no se tocó).
- Siguen sin máximo, sin riesgo: las semillas (`paisajeSeed`, `agua_seed`, `hielo_seed`, `rod_semilla`), `rgTrans` (≥ 0 al leer) y `snowAlt` (cualquier cota es válida). Ya estaban acotados al leer: `pits`, `autobank`, `suavizado`, `rod_trocha`, `hielo_cob`, `reconOvRadius`, `rgStones`, `rgTracks`.
- Parámetros del editor (`dh`, `fh`, `flatH`, `gradeV`, `flatF`…): son del agente de ediciones. Los que tienen min/max quedan cubiertos por el aviso genérico; no se tocó `editFns`.

### 2.4 Otros casos de «falla en silencio» (sin cambiar, documentados)

- `rocks`, `objects`, `fences` dependen de «Objetos automáticos». `objects` y `fences` se deshabilitan; `rocks` no (UX-005 parcial).
- `lines` solo pinta sobre asfalto o mojado; en ripio no hace nada y no se deshabilita.
- `stones` vale 0 en la práctica con Relieve = Liso.
- `cunVar` solo sirve con el preset Río Grande: se deshabilita y el title explica por qué.
- `density` la cambian el bioma y el preset, con aviso (`zonaBanner`).
- `resetDefaults()` no vuelve atrás los textarea (`rgSect`).

### 2.5 Ayudas

Se agregó `title` breve, en español, a los 28 controles visibles que no tenían HELP ni title: proyecto de reconstrucción (5), `wear`, `traffic`, `cordon_piedras`, `photoMat`, pack de texturas (4), sectores rg_* (3), `valOk`, panel de luz (9) y recuperación (2). Los textos salen del código que usa cada control. Siguen sin ayuda 22 controles ocultos, del visor o del editor/checkpoint (scope de otros agentes): `navKm`, los 7 ocultos de servicios externos y revisión de fotos, `wearSeed`, `exportResumeZip`, `exportSaveKn5`, `exportClearCheckpoint`, `edCancel2`, `edOk2`, `viewSel`, `tFlat`, `gradeV`, `gradeMode`, `tUp`, `tDown`, `surfKey` y `tSec`.

## 3. Responsive (380–390 px y 1280 px)

Medido con Chrome headless (emulación de dispositivo vía DevTools, una corrida corta por tamaño, pantalla inicial sin generar). Se buscaron elementos del panel que se salgan del ancho, en Simple y en Avanzado con todos los `<details>` abiertos.

| Problema | Antes | Arreglo (CSS mínimo) |
|---|---|---|
| `#helpbar` medía 390 px fijos con `right:0` | A 380 px quedaba 10 px afuera por la izquierda (texto cortado) | `≤ 800 px`: ancho completo, máximo 3 líneas, letra de 12 px |
| `#gen` (Generar) es sticky con `bottom:8px`, pero `#helpbar` es fijo y tapa los ~56 px de abajo (z-index igual y va después en el DOM) | En móvil el botón quedaba **detrás** de la barra de ayuda al llegar a la sección 3. A 1280 × 800, la barra tapaba 14 px del botón | `bottom:64px` y `z-index:6` (`#prog`: `bottom:120px`). El botón queda siempre por encima de la barra |
| Desborde horizontal del panel | Ninguno a 380, 390 ni 1280 px (Simple y Avanzado) | — |

Límite que queda (no se rediseñó): el sticky de `#gen` solo actúa dentro de su sección. En Avanzado, con la sección 2 abierta, el botón está a ~10.000 px del principio del panel y no se ve hasta llegar a la sección 3. Para que esté «siempre a mano» habría que sacarlo de la sección (barra inferior fija, como `#v2main` de la V2 en móvil). Queda como propuesta.

Capturas (`docs/auditorias/fase3_ux/`): `antes_390x844.jpg`, `despues_390x844.jpg`, `despues_390x844_gen.jpg` (sección 3 en pantalla: Generar por encima de la barra), `antes_1280x800.jpg`, `despues_1280x800.jpg`. En la prueba del navegador: `opt().width` con 500 → 20 y aviso en el log; `treeClear` vacío → 0,8; al abrir un proyecto con `rgSect`/`rgTrans`, `RGLIB.cfg` queda igual al proyecto y el número de `wear` se actualiza. Sin excepciones de JS al arrancar.

## 4. Tests

`tests/fase3_controles.test.js` (9 tests):

- `UI_RANGOS.acotar/aviso`.
- `numCtl` y `sincronizarControlesCargados`, copiados de `app.js` y ejecutados con un DOM mínimo.
- `opt()` y `paisajeCfg()` usan `numCtl` donde hace falta.
- `projectState` guarda textarea y `loadProject` sincroniza.
- Template: ids únicos y valores de fábrica dentro de su min/max.
- **Ningún control sin código que lo use.**
- Los 20 desconectados conocidos siguen ocultos y la generación no lee `ENTORNO_UI`.
- Todo control visible tiene ayuda.

Helper: `tests/helpers/controles_template.js`, que recorre el template sin dependencias.

## 5. Tabla completa

Destino: **G** generación · **X** solo exportación · **E** parámetro del editor (entra por `S.edits` al aplicar) · **U** interfaz o acción · **V** vista 3D · **R** procedencia (`S.recon`) · **N** no llega a nada. Vis.: dónde se ve al arrancar. «Guarda/restaura»: `projectState()` → `loadProject()`. Rango: atributos del template. 1.ª referencia: primera línea de `src/` que nombra el id (numeración después de esta fase).

| id | tipo | vis. | destino del valor (seguido en el código) | guarda/restaura | rango (min…max / step) | validación al leer | ayuda | falla en silencio | 1.ª referencia |
|---|---|---|---|---|---|---|---|---|---|
| `q` | text | Simple | V · visor | no (fuera de aside: preferencia de vista) | — |  | sí |  | app.js:668 |
| `closeViewer` | button | visor | V · visor | — | — |  | sí |  | app.js:7478 |
| `drive` | button | visor | V · visor | — | — |  | sí |  | app.js:7465 |
| `editCurves` | button | visor | V · visor | — | — |  | sí |  | editor3d.js:809 |
| `navLow` | button | visor | V · visor | — | — |  | sí |  | editor3d.js:1264 |
| `navTop` | button | visor | V · visor | — | — |  | sí |  | editor3d.js:1263 |
| `mapBtn` | button | visor | V · visor | — | — |  | sí |  | editor3d.js:1253 |
| `profBtn` | button | visor | V · visor | — | — |  | sí |  | editor3d.js:1254 |
| `helpBtn` | button | visor | V · visor | — | — |  | sí |  | editor3d.js:1247 |
| `cielo` | select | visor | V · solo vista previa (no exporta) | no (fuera de aside: preferencia de vista) | 4 opciones |  | sí |  | app.js:7423 |
| `pvQual` | select | visor | V · solo vista previa (no exporta) | no (fuera de aside: preferencia de vista) | 3 opciones |  | sí |  | app.js:7433 |
| `dragR` | select | visor | E · alcance del arrastre (edit shape.r) | no (fuera de aside: preferencia de vista) | 5 opciones |  | sí |  | editor3d.js:585 |
| `edUndoB` | button | visor | V · visor | — | — |  | sí |  | editor3d.js:227 |
| `edRedoB` | button | visor | V · visor | — | — |  | sí |  | editor3d.js:227 |
| `edHistB` | button | visor | V · visor | — | — |  | sí |  | editor3d.js:1241 |
| `edCancel` | button | visor | V · visor | — | — |  | sí |  | editor3d.js:228 |
| `edOk` | button | visor | V · visor | — | — |  | sí |  | editor3d.js:228 |
| `vhelpX` | button | OCULTO | V · visor | — | — |  | sí |  | editor3d.js:1258 |
| `vpMin` | button | OCULTO | V · visor | — | — |  | sí |  | editor3d.js:1255 |
| `navKm` | range | visor | V · visor | no (fuera de aside: preferencia de vista) | 0…1000 |  | **no** |  | app.js:2281 |
| `modeSimple` | button | Simple | U · modo de la interfaz (localStorage) | — | — |  | sí |  | app.js:7804 |
| `modeAdv` | button | Simple | U · modo de la interfaz (localStorage) | — | — |  | sí |  | app.js:7804 |
| `recoverYes` | button | tras generar | U · proyecto | — | — |  | sí |  | app.js:9233 |
| `recoverNo` | button | tras generar | U · proyecto | — | — |  | sí |  | app.js:9238 |
| `saveProj` | button | Simple | U · proyecto | — | — |  | sí |  | app.js:9075 |
| `openProj` | file | Simple | U · proyecto | no (a propósito) | — |  | sí |  | app.js:9080 |
| `reconName` | text | Avanzado | R · S.recon (procedencia) | sí | — |  | sí |  | app.js:3170 |
| `reconNew` | button | Avanzado | R · S.recon (procedencia) | — | — |  | sí |  | app.js:8646 |
| `reconPilot` | button | Avanzado | R · S.recon (procedencia) | — | — |  | sí |  | app.js:8654 |
| `reconElev` | button | Avanzado | R · S.recon (procedencia) | — | — |  | sí |  | app.js:8664 |
| `reconPhotos` | button | OCULTO | R · S.recon (procedencia) | — | — |  | **no** |  | app.js:8677 |
| `reconValidate` | button | Avanzado | R · S.recon (procedencia) | — | — |  | sí |  | app.js:8690 |
| `reconTif` | file | Avanzado | R · S.recon (procedencia) | no (a propósito) | — |  | sí |  | app.js:8784 |
| `reconTifCrs` | text | Avanzado | R · S.recon (procedencia) | sí | — |  | sí |  | app.js:8786 |
| `reconReviewer` | text | OCULTO | R · S.recon (procedencia) | sí | — |  | **no** |  | app.js:3170 |
| `reconDerive` | button | OCULTO | R · S.recon (procedencia) | — | — |  | sí |  | app.js:8816 |
| `reconApplyEvidence` | button | OCULTO | R → G · ajusta #density/preset con confirmación | — | — |  | sí |  | app.js:8826 |
| `mlyToken` | password | OCULTO | R · S.recon (procedencia) | no (a propósito) | — |  | sí |  | app.js:3170 |
| `reconMlyLicense` | checkbox | OCULTO | R · S.recon (procedencia) | sí | — |  | **no** |  | app.js:8736 |
| `reconMlyStatus` | button | OCULTO | R · S.recon (procedencia) | — | — |  | **no** |  | app.js:8858 |
| `reconMlySearch` | button | OCULTO | R · S.recon (procedencia) | — | — |  | **no** |  | app.js:8864 |
| `reconOvTag` | select | OCULTO | R · S.recon (procedencia) | sí | 4 opciones |  | **no** |  | app.js:8881 |
| `reconOvRadius` | number | OCULTO | R · S.recon (procedencia) | sí | 50…10000 / 50 | clamp 50–10000 | **no** |  | app.js:8881 |
| `reconOverpass` | button | OCULTO | R · S.recon (procedencia) | — | — |  | sí |  | app.js:8877 |
| `reconDetect` | button | Avanzado | R · S.recon (procedencia) | — | — |  | sí |  | app.js:9063 |
| `undo` | button | Simple | U · arma el recorrido (G por la geometría) | — | — |  | sí |  | app.js:136 |
| `clear` | button | Simple | U · arma el recorrido (G por la geometría) | — | — |  | sí |  | app.js:147 |
| `traceMode` | select | Avanzado | U · arma el recorrido (G por la geometría) | sí | 3 opciones |  | sí |  | app.js:124 |
| `stA` | text | Avanzado | U · arma el recorrido (G por la geometría) | sí | — |  | sí |  | app.js:4069 |
| `stB` | text | Avanzado | U · arma el recorrido (G por la geometría) | sí | — |  | sí |  | app.js:4069 |
| `goStage` | button | Avanzado | U · arma el recorrido (G por la geometría) | — | — |  | sí |  | app.js:7624 |
| `avoidMain` | checkbox | Avanzado | U · arma el recorrido (G por la geometría) | sí | — |  | sí |  | app.js:4071 |
| `findAlt` | button | Avanzado | U · arma el recorrido (G por la geometría) | — | — |  | sí |  | app.js:9384 |
| `gpsRef` | file | Simple | G · alturas del GPX de referencia | no (a propósito) | — |  | sí |  | app.js:7750 |
| `gpsFile` | file | OCULTO | N · input oculto sin botón que lo abra (inalcanzable) | no (a propósito) | — |  | sí | inalcanzable | app.js:7749 |
| `gpsRefClear` | button | Simple | U · arma el recorrido (G por la geometría) | — | — |  | sí |  | app.js:7832 |
| `variante` | select | Simple | G · aplicarVariante(): escribe wearSeed/bordeSeed/envSem al generar | sí | 3 opciones |  | sí |  | app.js:3147 |
| `closed` | checkbox | Avanzado | G · opt().closed | sí | — |  | sí |  | app.js:161 |
| `loadNet` | button | Avanzado | U · arma el recorrido (G por la geometría) | — | — |  | sí |  | app.js:157 |
| `freePts` | checkbox | Avanzado | U · arma el recorrido (G por la geometría) | sí | — |  | sí |  | app.js:517 |
| `sideRoads` | checkbox | Avanzado | U · arma el recorrido (G por la geometría) | sí | — |  | sí |  | app.js:590 |
| `clearSide` | button | Avanzado | U · arma el recorrido (G por la geometría) | — | — |  | sí |  | app.js:643 |
| `drawRect` | button | Simple | U · arma el recorrido (G por la geometría) | — | — |  | sí |  | app.js:646 |
| `loadWays` | button | Simple | U · arma el recorrido (G por la geometría) | — | — |  | sí |  | app.js:648 |
| `pickSpawn` | button | Simple | U · arma el recorrido (G por la geometría) | — | — |  | sí |  | app.js:647 |
| `biome` | select | Avanzado | G · applyBiome() escribe 9–11 controles | sí | 8 opciones |  | sí |  | app.js:3155 |
| `relief` | select | Avanzado | G · RELIEF / relieve del piso | sí | 4 opciones |  | sí |  | app.js:4879 |
| `wear` | range | Avanzado | G · RELIEF / relieve del piso | sí | 0…2 / 0.1 |  | sí |  | app.js:4906 |
| `geo_ondulacion_general` | checkbox | Avanzado | G · PHYSG.on() | sí | — |  | sí |  |  |
| `geo_ondulacion_longitudinal` | checkbox | Avanzado | G · PHYSG.on() | sí | — |  | sí |  |  |
| `geo_roderas` | checkbox | Avanzado | G · PHYSG.on() | sí | — |  | sí |  |  |
| `geo_lomo_central` | checkbox | Avanzado | G · PHYSG.on() | sí | — |  | sí |  |  |
| `geo_cordones` | checkbox | Avanzado | G · PHYSG.on() | sí | — |  | sí |  |  |
| `geo_serrucho` | checkbox | Avanzado | G · PHYSG.on() | sí | — |  | sí |  |  |
| `geo_baches` | checkbox | Avanzado | G · PHYSG.on() | sí | — |  | sí |  |  |
| `geo_baches_sueltos` | checkbox | Avanzado | G · PHYSG.on() | sí | — |  | sí |  |  |
| `geo_pozos_hondos` | checkbox | Avanzado | G · PHYSG.on() | sí | — |  | sí |  | app.js:6605 |
| `geo_montoncitos` | checkbox | Avanzado | G · PHYSG.on() | sí | — |  | sí |  |  |
| `geo_erosion` | checkbox | Avanzado | G · PHYSG.on() | sí | — |  | sí |  |  |
| `geo_surcos_agua` | checkbox | Avanzado | G · PHYSG.on() | sí | — |  | sí |  |  |
| `geo_morros` | checkbox | Avanzado | G · PHYSG.on() | sí | — |  | sí |  |  |
| `geo_deformaciones_locales` | checkbox | Avanzado | G · PHYSG.on() | sí | — |  | sí |  |  |
| `geo_cunetas` | checkbox | Avanzado | G · PHYSG.on() | sí | — |  | sí |  |  |
| `geo_serrucho_zonas` | checkbox | Avanzado | G · PHYSG.on() | sí | — |  | sí |  |  |
| `geo_cunetas_v5` | checkbox | Avanzado | G · PHYSG.on() | sí | — |  | sí |  |  |
| `geo_taludes` | checkbox | Avanzado | G · PHYSG.on() | sí | — |  | sí |  |  |
| `geo_terreno` | checkbox | Avanzado | G · PHYSG.on() | sí | — |  | sí |  |  |
| `geo_curvas` | checkbox | Avanzado | G · PHYSG.on() | sí | — |  | sí |  |  |
| `rod_on` | checkbox | Avanzado | G · rodadasCfg() | sí | — |  | sí |  | app.js:1562 |
| `rod_pasadas` | select | Avanzado | G · rodadasCfg() | sí | 5 opciones |  | sí |  | app.js:1562 |
| `rod_disp` | range | Avanzado | G · rodadasCfg() | sí | 0…2 / 0.1 |  | sí |  | app.js:1563 |
| `rod_trocha` | number | Avanzado | G · rodadasCfg() | sí | 1.1…2 / 0.05 | clamp 1,1–2 | sí |  | app.js:1563 |
| `rod_semilla` | number | Avanzado | G · rodadasCfg() | sí | –…– / 1 |  | sí |  | app.js:1563 |
| `traffic` | select | Avanzado | G · RELIEF / relieve del piso | sí | 3 opciones |  | sí |  | app.js:1565 |
| `stones` | range | Avanzado | G · RELIEF / relieve del piso | sí | 0…2 / 0.1 |  | sí | 0 efectivo si Relieve = Liso | app.js:4202 |
| `wearSeed` | number | OCULTO | G · RELIEF.SD (oculto; lo pisa «Variante» en cada Generar) | se guarda, pero «Variante» lo pisa al generar | –…– / 1 |  | **no** | pisado por Variante | app.js:1559 |
| `veg` | checkbox | Avanzado | G · opt() | sí | — |  | sí |  | rgmask.js:125 |
| `snow` | checkbox | Avanzado | G · opt() | sí | — |  | sí |  | core.js:215 |
| `snowAlt` | number | OCULTO | G · opt() | sí | –…– / 50 | FASE3 numCtl (vacío = 2500) | sí |  | app.js:3064 |
| `snowRoad` | checkbox | OCULTO | G · opt() | sí | — |  | sí |  | app.js:3064 |
| `autoWidth` | checkbox | Avanzado | G · opt() | sí | — |  | sí |  | app.js:3062 |
| `width` | number | Avanzado | G · opt() | sí | 3…20 / 0.5 | FASE3 numCtl | sí | vacío → 0 m (corregido) | app.js:3060 |
| `autobank` | number | Avanzado | G · opt() | sí | 0…20 / 1 | clamp 0–20 | sí |  | app.js:3063 |
| `hsmooth` | number | Avanzado | G · opt() | sí | 0…200 / 5 | FASE3 numCtl | sí |  | app.js:3061 |
| `gpsAlt` | checkbox | Avanzado | G · opt() | sí | — |  | sí |  | app.js:3062 |
| `edgeFix` | checkbox | Avanzado | G · opt() | sí | — |  | sí |  | app.js:3062 |
| `ditch` | select | Avanzado | G · opt() | sí | 3 opciones |  | sí |  | core.js:215 |
| `cunVar` | select | Avanzado | G · bordes.forzar (solo preset Río Grande; deshabilitado afuera) | sí | 7 opciones |  | sí | deshabilitado fuera de Río Grande (con aviso en title) | app.js:3141 |
| `access` | checkbox | Avanzado | G · procAccess | sí | — |  | sí |  | app.js:5588 |
| `surface` | select | Avanzado | G · opt() | sí | 3 opciones |  | sí |  | app.js:3060 |
| `clay` | select | Avanzado | G · opt() | sí | 4 opciones |  | sí |  | core.js:215 |
| `lines` | checkbox | Avanzado | G · opt() | sí | — |  | sí | solo pinta sobre asfalto/mojado: en ripio no hace nada | core.js:2529 |
| `rocks` | select | Avanzado | G · opt() | sí | 4 opciones |  | sí | requiere «Objetos automáticos» (no se deshabilita) | rgmask.js:125 |
| `cordon_piedras` | range | Avanzado | G · cordonPiedras / SEGC_PIED | sí | 0…3 / 0.1 |  | sí |  | app.js:4817 |
| `forest` | select | Avanzado | G · opt() | sí | 3 opciones |  | sí |  | app.js:365 |
| `season` | select | Avanzado | G · texturas (onchange) + opt | sí | 4 opciones |  | sí |  | app.js:1036 |
| `density` | select | Avanzado | G · opt() | sí | 4 opciones |  | sí | el bioma/preset la cambian (con aviso zonaBanner) | app.js:3065 |
| `treeClear` | number | Avanzado | G · opt() | sí | 0.3…20 / 0.5 | FASE3 numCtl | sí |  | app.js:3066 |
| `treeHit` | checkbox | Avanzado | G · opt() | sí | — |  | sí |  | app.js:3065 |
| `treeLean` | select | Avanzado | G · opt() | sí | 4 opciones |  | sí |  | app.js:3067 |
| `castor` | select | Avanzado | G · opt() | sí | 3 opciones |  | sí |  | app.js:3068 |
| `usnea` | select | Avanzado | G · opt() | sí | 3 opciones |  | sí |  | app.js:3067 |
| `photoTrees` | checkbox | OCULTO | G · árboles de fotos (control oculto) | sí | — |  | sí |  | app.js:2144 |
| `grassType` | select | Avanzado | G · texturas (onchange) + opt | sí | 3 opciones |  | sí |  | app.js:982 |
| `pisoPreset` | select | Avanzado | G · PRESETS.pick() | sí | 3 opciones |  | sí |  | app.js:3126 |
| `gravelStyle` | select | Avanzado | G · texturas (onchange) + opt | sí | 4 opciones |  | sí |  | app.js:2397 |
| `autoObj` | checkbox | Avanzado | G · AUTO_OBJ() | sí | — |  | sí |  | app.js:3074 |
| `objects` | checkbox | Avanzado | G · opt() | sí | — |  | sí | deshabilitado sin «Objetos automáticos» | app.js:3062 |
| `water` | checkbox | Avanzado | G · opt() | sí | — |  | sí |  | app.js:357 |
| `bridgeRamp` | select | Avanzado | G · opt() | sí | 4 opciones |  | sí |  | app.js:3062 |
| `fences` | select | Avanzado | G · opt() | sí | 3 opciones |  | sí | deshabilitado sin «Objetos automáticos» | app.js:3062 |
| `envBosque` | select | OCULTO | N · solo projectState.entorno y la huella V2; la generación no lee ENTORNO_UI | sí | 4 opciones |  | sí | sí: no hace nada | entorno_ui.js:38 |
| `envDens` | range | OCULTO | N · solo projectState.entorno y la huella V2; la generación no lee ENTORNO_UI | sí | 0…100 / 1 |  | sí | sin efecto | entorno_ui.js:38 |
| `envSecas` | range | OCULTO | N · solo projectState.entorno y la huella V2; la generación no lee ENTORNO_UI | sí | 0…100 / 1 |  | sí | sí: no hace nada | entorno_ui.js:38 |
| `envCaidos` | range | OCULTO | N · solo projectState.entorno y la huella V2; la generación no lee ENTORNO_UI | sí | 0…100 / 1 |  | sí | sí: no hace nada | entorno_ui.js:38 |
| `envRamas` | checkbox | OCULTO | N · solo projectState.entorno y la huella V2; la generación no lee ENTORNO_UI | sí | — |  | sí | sí: no hace nada | entorno_ui.js:39 |
| `envRamasN` | select | OCULTO | N · solo projectState.entorno y la huella V2; la generación no lee ENTORNO_UI | sí | 4 opciones |  | sí | sí: no hace nada | entorno_ui.js:39 |
| `envRocasDens` | range | OCULTO | N · solo projectState.entorno y la huella V2; la generación no lee ENTORNO_UI | sí | 0…100 / 1 |  | sí | sí: no hace nada | entorno_ui.js:39 |
| `envP1` | number | OCULTO | N · solo projectState.entorno y la huella V2; la generación no lee ENTORNO_UI | sí | 0…100 / 1 |  | sí | sí: no hace nada |  |
| `envP2` | number | OCULTO | N · solo projectState.entorno y la huella V2; la generación no lee ENTORNO_UI | sí | 0…100 / 1 |  | sí | sí: no hace nada |  |
| `envP3` | number | OCULTO | N · solo projectState.entorno y la huella V2; la generación no lee ENTORNO_UI | sí | 0…100 / 1 |  | sí | sí: no hace nada |  |
| `envP4` | number | OCULTO | N · solo projectState.entorno y la huella V2; la generación no lee ENTORNO_UI | sí | 0…100 / 1 |  | sí | sí: no hace nada |  |
| `envP5` | number | OCULTO | N · solo projectState.entorno y la huella V2; la generación no lee ENTORNO_UI | sí | 0…100 / 1 |  | sí | sí: no hace nada |  |
| `envMezclaRec` | button | OCULTO | N · escribe el panel de entorno (sin efecto en la generación) | — | — |  | sí | sí: no hace nada | entorno_ui.js:160 |
| `envCordAlto` | number | OCULTO | N · solo projectState.entorno y la huella V2; la generación no lee ENTORNO_UI | sí | 0.25…0.5 / 0.05 |  | sí | sí: no hace nada | entorno_ui.js:40 |
| `envCordBase` | number | OCULTO | N · solo projectState.entorno y la huella V2; la generación no lee ENTORNO_UI | sí | 0.8…1.5 / 0.05 |  | sí | sí: no hace nada | entorno_ui.js:40 |
| `envCordCortes` | range | OCULTO | N · solo projectState.entorno y la huella V2; la generación no lee ENTORNO_UI | sí | 0…40 / 1 |  | sí | sí: no hace nada | entorno_ui.js:40 |
| `bordeSeed` | number | OCULTO | G · semillaBordes (oculto; lo pisa «Variante» en cada Generar) | se guarda, pero «Variante» lo pisa al generar | 1…– / 1 |  | sí | pisado por Variante | app.js:3148 |
| `bordeOtra` | button | OCULTO | N · su semilla la pisa aplicarVariante() al generar (y está oculto) | — | — |  | sí | su efecto se pierde al generar | app.js:4813 |
| `envSem` | number | OCULTO | N · lo escribe aplicarVariante(); nadie lo lee | se guarda, pero «Variante» lo pisa al generar | 1…– / 1 |  | sí | sí: no hace nada | app.js:3148 |
| `envSemRnd` | button | OCULTO | N · escribe el panel de entorno (sin efecto en la generación) | — | — |  | sí | sí: no hace nada | entorno_ui.js:161 |
| `envPreview` | button | OCULTO | V · refreshPreviewTextures() | — | — |  | sí |  | entorno_ui.js:162 |
| `photoMat` | select | Avanzado | G · PHOTOMAT.active()/zonas | sí | 3 opciones |  | sí |  | app.js:5080 |
| `roadTex` | checkbox | Avanzado | G · opt().roadTex | sí | — |  | sí |  | app.js:3062 |
| `packFiles` | file | Avanzado | G · PACK (texturas del pack local) | no (a propósito) | — |  | sí |  | app.js:3038 |
| `packDir` | file | Avanzado | G · PACK (texturas del pack local) | no (a propósito) | — |  | sí |  | app.js:3043 |
| `packClear` | button | Avanzado | G · PACK (texturas del pack local) | — | — |  | sí |  | app.js:3045 |
| `packOn` | checkbox | Avanzado | G · PACK (texturas del pack local) | restaurado (FASE3: ahora también PACK.on) | — |  | sí | proyecto ≠ estado (corregido) | app.js:2992 |
| `rgSect` | textarea | Avanzado | G · RGLIB.cfg (onchange) | FASE3: antes NO se guardaba (textarea) | — |  | sí | no viajaba en el proyecto (corregido) | app.js:2734 |
| `rgTrans` | number | Avanzado | G · RGLIB.cfg (onchange) | restaurado (FASE3: ahora también RGLIB.cfg) | 0…– / 10 | ≥ 0 | sí |  | app.js:2734 |
| `rgStones` | number | Avanzado | G · RGLIB.cfg (onchange) | restaurado (FASE3: ahora también RGLIB.cfg) | 0…80 / 1 | clamp 0–80 | sí |  | app.js:2734 |
| `rgTracks` | range | Avanzado | G · RGLIB.cfg (onchange) | restaurado (FASE3: ahora también RGLIB.cfg) | 0…1.5 / 0.05 | clamp 0–1,5 | sí |  | app.js:2734 |
| `demSrc` | select | OCULTO | G · dataKey/DEM (control oculto) | sí | 2 opciones |  | sí |  | app.js:736 |
| `demFile` | file | Avanzado | G · DEM.custom | no (a propósito) | — |  | sí |  | app.js:9385 |
| `tname` | text | Simple | G/X · nombre de la pista | sí | — |  | sí |  | app.js:3060 |
| `gen` | button | Simple | U · Generar | — | — |  | sí |  | app.js:3079 |
| `resetDefaults` | button | Avanzado | U · resetDefaults() | — | — |  | sí |  | app.js:3196 |
| `valBtn` | button | Avanzado | U · VALID.run | — | — |  | sí |  | app.js:3140 |
| `valOk` | checkbox | Avanzado | X · línea en VALIDACION.txt | se guarda (la aprobación viaja con el archivo) | — |  | sí |  | app.js:6012 |
| `zipBtn` | button | OCULTO | X · exportación | — | — |  | sí |  | app.js:5913 |
| `exportResumeZip` | button | tras generar | X · exportación | — | — |  | **no** |  | app.js:6085 |
| `exportSaveKn5` | button | tras generar | X · exportación | — | — |  | **no** |  | app.js:6091 |
| `exportClearCheckpoint` | button | tras generar | X · exportación | — | — |  | **no** |  | app.js:6092 |
| `openViewer` | button | Simple | V · abrir vista 3D | — | — |  | sí |  | app.js:3140 |
| `pozos` | select | Simple | G · RELIEF / relieve del piso | sí | 4 opciones |  | sí |  | app.js:4894 |
| `paisaje` | select | Simple | G · paisajeCfg()/routeArgs.suavizado | sí | 3 opciones |  | sí |  | app.js:6383 |
| `suavizado` | number | Simple | G · paisajeCfg()/routeArgs.suavizado | sí | 0…100 / 10 | clamp 0–100 | sí |  | app.js:5587 |
| `paisajeK` | number | Simple | G · paisajeCfg()/routeArgs.suavizado | sí | 0…3 / 0.25 | FASE3 numCtl (0 ya no es 1) | sí | 0 → 1 (corregido) | app.js:6383 |
| `paisajeSeed` | number | Simple | G · paisajeCfg()/routeArgs.suavizado | sí | 1…– / 1 |  | sí |  | app.js:6383 |
| `agua_clima` | select | Simple | G · aguaCfg() (agua.js) | sí | 4 opciones |  | sí |  | agua.js:14 |
| `agua_dens` | number | Simple | G · aguaCfg() (agua.js) | sí | 0…3 / 0.25 |  | sí |  | agua.js:15 |
| `agua_tam` | number | Simple | G · aguaCfg() (agua.js) | sí | 0.3…2.5 / 0.1 |  | sí |  | agua.js:15 |
| `agua_seed` | number | Simple | G · aguaCfg() (agua.js) | sí | 1…– / 1 |  | sí |  | agua.js:15 |
| `agua_cun` | checkbox | Simple | G · aguaCfg() (agua.js) | sí | — |  | sí |  | agua.js:15 |
| `agua_hue` | checkbox | Simple | G · aguaCfg() (agua.js) | sí | — |  | sí |  | agua.js:15 |
| `agua_dep` | checkbox | Simple | G · aguaCfg() (agua.js) | sí | — |  | sí |  | agua.js:15 |
| `hielo_cob` | number | Simple | G · hieloCfg()/hieloClavos() | sí | 0…1 / 0.05 | clamp 0–1 | sí |  | app.js:1606 |
| `hielo_var` | select | Simple | G · hieloCfg()/hieloClavos() | sí | 9 opciones |  | sí |  | app.js:1606 |
| `hielo_seed` | number | Simple | G · hieloCfg()/hieloClavos() | sí | 1…– / 1 |  | sí |  | app.js:1606 |
| `hielo_clavos` | checkbox | Simple | G · hieloCfg()/hieloClavos() | sí | — |  | sí |  | app.js:1665 |
| `withRBRs` | checkbox | solo Simple | X · exportación | sí | — |  | sí |  | app.js:7807 |
| `rallyZones` | checkbox | Avanzado | X · exportación | sí | — |  | sí |  | app.js:3062 |
| `layouts` | checkbox | Avanzado | X · exportación | sí | — |  | sí |  | app.js:6934 |
| `aiRacing` | checkbox | Avanzado | X · exportación | sí | — |  | sí |  | app.js:6774 |
| `pits` | number | Avanzado | X · exportación | sí | 1…24 | clamp 1–24 | sí |  | app.js:3062 |
| `mlDetail` | checkbox | Avanzado | X · exportación | sí | — |  | sí |  | app.js:2804 |
| `invertSpawn` | checkbox | Avanzado | X · exportación | sí | — |  | sí |  | app.js:6942 |
| `withSrc` | checkbox | Avanzado | X · exportación | sí | — |  | sí |  | app.js:6904 |
| `withRBR` | checkbox | Avanzado | X · exportación | sí | — |  | sí |  | app.js:6919 |
| `res` | select | Avanzado | G · opt() | sí | 6 opciones |  | sí |  | rgmask.js:123 |
| `zoom` | select | Avanzado | G · opt() | sí | 4 opciones |  | sí |  | app.js:3062 |
| `autoMargin` | checkbox | Avanzado | G · opt() | sí | — |  | sí |  | app.js:3069 |
| `margin` | number | Avanzado | G · opt() | sí | 20…1000 / 10 | FASE3 numCtl | sí |  | app.js:3061 |
| `rpDestino` | select | Avanzado | X · elige qué perfil se edita | restaurado (FASE3: ahora también el perfil activo) | 2 opciones |  | sí | proyecto ≠ perfil activo (corregido) | app.js:8542 |
| `rpGlobalBrightness` | range | Avanzado | X · RenderProfiles.overrides (guardado aparte: renderOverrides) | sí | 0.5…1.5 / 0.01 |  | sí |  |  |
| `rpGlobalContrast` | range | Avanzado | X · RenderProfiles.overrides (guardado aparte: renderOverrides) | sí | -0.5…0.5 / 0.01 |  | sí |  |  |
| `rpGlobalSaturation` | range | Avanzado | X · RenderProfiles.overrides (guardado aparte: renderOverrides) | sí | 0.5…1.5 / 0.01 |  | sí |  |  |
| `rpGlobalWarmth` | range | Avanzado | X · RenderProfiles.overrides (guardado aparte: renderOverrides) | sí | -0.25…0.25 / 0.01 |  | sí |  |  |
| `rpClase` | select | Avanzado | U · elige la clase que se edita | sí | 11 opciones |  | sí |  | render_profiles.js:427 |
| `rpClassBrightness` | range | Avanzado | X · RenderProfiles.overrides (guardado aparte: renderOverrides) | sí | 0.5…1.5 / 0.01 |  | sí |  |  |
| `rpClassContrast` | range | Avanzado | X · RenderProfiles.overrides (guardado aparte: renderOverrides) | sí | -0.5…0.5 / 0.01 |  | sí |  |  |
| `rpClassTint` | range | Avanzado | X · RenderProfiles.overrides (guardado aparte: renderOverrides) | sí | -0.25…0.25 / 0.01 |  | sí |  |  |
| `rpUpdateLight` | button | Avanzado | X · perfiles de luz | — | — |  | sí |  | render_profiles.js:442 |
| `rpRestore` | button | Avanzado | X · perfiles de luz | — | — |  | sí |  | render_profiles.js:458 |
| `edUndo2` | button | tras generar | E · sesión del editor | — | — |  | sí |  | editor3d.js:231 |
| `edRedo2` | button | tras generar | E · sesión del editor | — | — |  | sí |  | editor3d.js:231 |
| `edCancel2` | button | tras generar | E · sesión del editor | — | — |  | **no** |  | editor3d.js:231 |
| `edOk2` | button | tras generar | E · sesión del editor | — | — |  | **no** |  | editor3d.js:231 |
| `viewSel` | button | tras generar | V · abrir vista 3D | — | — |  | **no** |  | app.js:3140 |
| `dh` | number | tras generar | E · parámetro de herramienta (S.edits) | sí | –…– / 0.5 |  | sí |  | app.js:6232 |
| `tRaise` | button | tras generar | E · parámetro de herramienta (S.edits) | — | — |  | sí |  | app.js:6232 |
| `tSmooth` | button | tras generar | E · parámetro de herramienta (S.edits) | — | — |  | sí |  | app.js:6233 |
| `flatRef` | select | tras generar | E · parámetro de herramienta (S.edits) | sí | 4 opciones |  | sí |  | app.js:6234 |
| `flatH` | number | tras generar | E · parámetro de herramienta (S.edits) | sí | –…– / 0.5 |  | sí |  | app.js:6234 |
| `flatK` | number | tras generar | E · parámetro de herramienta (S.edits) | sí | 0…100 / 10 |  | sí |  | app.js:6234 |
| `tFlat` | button | tras generar | E · parámetro de herramienta (S.edits) | — | — |  | **no** |  | app.js:6234 |
| `gradeV` | number | tras generar | E · parámetro de herramienta (S.edits) | sí | 0…– / 0.5 |  | **no** |  | app.js:6235 |
| `gradeMode` | select | tras generar | E · parámetro de herramienta (S.edits) | sí | 2 opciones |  | **no** |  | app.js:6235 |
| `tUp` | button | tras generar | E · parámetro de herramienta (S.edits) | — | — |  | **no** |  | app.js:6237 |
| `tDown` | button | tras generar | E · parámetro de herramienta (S.edits) | — | — |  | **no** |  | app.js:6238 |
| `flatF` | number | tras generar | E · parámetro de herramienta (S.edits) | sí | 2…– / 5 |  | sí |  | app.js:6234 |
| `fh` | number | tras generar | E · parámetro de herramienta (S.edits) | sí | 0.1…– / 0.1 |  | sí |  | app.js:6239 |
| `tBump` | button | tras generar | E · parámetro de herramienta (S.edits) | — | — |  | sí |  | app.js:6239 |
| `tJump` | button | tras generar | E · parámetro de herramienta (S.edits) | — | — |  | sí |  | app.js:6240 |
| `tPot` | button | tras generar | E · parámetro de herramienta (S.edits) | — | — |  | sí |  | app.js:6241 |
| `ew` | number | tras generar | E · parámetro de herramienta (S.edits) | sí | 3…25 / 0.5 |  | sí |  | app.js:6273 |
| `tWidth` | button | tras generar | E · parámetro de herramienta (S.edits) | — | — |  | sí |  | app.js:6273 |
| `spRoad` | select | tras generar | E · parámetro de herramienta (S.edits) | sí | 1 opciones |  | sí |  | app.js:6260 |
| `spCun` | select | tras generar | E · parámetro de herramienta (S.edits) | sí | 6 opciones |  | sí |  | app.js:6261 |
| `spSide` | select | tras generar | E · parámetro de herramienta (S.edits) | sí | 3 opciones |  | sí |  | app.js:6261 |
| `tPiso` | button | tras generar | E · parámetro de herramienta (S.edits) | — | — |  | sí |  | app.js:6260 |
| `eb` | number | tras generar | E · parámetro de herramienta (S.edits) | sí | -15…25 / 1 |  | sí |  | app.js:6274 |
| `tBank` | button | tras generar | E · parámetro de herramienta (S.edits) | — | — |  | sí |  | app.js:6274 |
| `surfKey` | select | tras generar | E · parámetro de herramienta (S.edits) | sí | 0 opciones |  | **no** |  | app.js:879 |
| `tSurf` | button | tras generar | E · parámetro de herramienta (S.edits) | — | — |  | sí |  | app.js:6280 |
| `floorType` | select | tras generar | E · parámetro de herramienta (S.edits) | sí | 2 opciones |  | sí |  | app.js:6276 |
| `floorLen` | number | tras generar | E · parámetro de herramienta (S.edits) | sí | 0…400 / 10 |  | sí |  | app.js:6275 |
| `floorIrr` | number | tras generar | E · parámetro de herramienta (S.edits) | sí | 0…1 / 0.1 |  | sí |  | app.js:6275 |
| `tFloor` | button | tras generar | E · parámetro de herramienta (S.edits) | — | — |  | sí |  | app.js:6275 |
| `tFloorMove` | button | tras generar | E · parámetro de herramienta (S.edits) | — | — |  | sí |  | app.js:6277 |
| `tFloorMap` | button | tras generar | E · parámetro de herramienta (S.edits) | — | — |  | sí |  | app.js:6279 |
| `secSide` | select | tras generar | E · parámetro de herramienta (S.edits) | sí | 3 opciones |  | sí |  | app.js:6244 |
| `secDitch` | select | tras generar | E · parámetro de herramienta (S.edits) | sí | 3 opciones |  | sí |  | app.js:6243 |
| `secD` | number | tras generar | E · parámetro de herramienta (S.edits) | sí | 0.13…1.5 / 0.05 |  | sí |  | app.js:6244 |
| `secW` | number | tras generar | E · parámetro de herramienta (S.edits) | sí | 0.4…3 / 0.1 |  | sí |  | app.js:6244 |
| `secB` | number | tras generar | E · parámetro de herramienta (S.edits) | sí | 0…3 / 0.1 |  | sí |  | app.js:6244 |
| `secE` | number | tras generar | E · parámetro de herramienta (S.edits) | sí | 0…4 / 0.25 |  | sí |  | app.js:6244 |
| `secS` | number | tras generar | E · parámetro de herramienta (S.edits) | sí | 0…100 / 10 |  | sí |  | app.js:6244 |
| `secH` | number | tras generar | E · parámetro de herramienta (S.edits) | sí | -1.5…3 / 0.1 |  | sí |  | app.js:6244 |
| `secT` | number | tras generar | E · parámetro de herramienta (S.edits) | sí | 0.3…4 / 0.1 |  | sí |  | app.js:6244 |
| `tSec` | button | tras generar | E · parámetro de herramienta (S.edits) | — | — |  | **no** |  | app.js:6243 |
| `estrTipo` | select | tras generar | E · parámetro de herramienta (S.edits) | sí | 2 opciones |  | sí |  | app.js:6256 |
| `estrProf` | number | tras generar | E · parámetro de herramienta (S.edits) | sí | 1…30 / 1 |  | sí |  | app.js:6256 |
| `tEstr` | button | tras generar | E · parámetro de herramienta (S.edits) | — | — |  | sí |  | app.js:6255 |
| `barrTipo` | select | tras generar | E · parámetro de herramienta (S.edits) | sí | 4 opciones |  | sí |  | app.js:6262 |
| `barrSide` | select | tras generar | E · parámetro de herramienta (S.edits) | sí | 3 opciones |  | sí |  | app.js:6262 |
| `tBarr` | button | tras generar | E · parámetro de herramienta (S.edits) | — | — |  | sí |  | app.js:6262 |
| `segPasto` | select | tras generar | E · parámetro de herramienta (S.edits) | sí | 3 opciones |  | sí |  | app.js:6264 |
| `segDens` | number | tras generar | E · parámetro de herramienta (S.edits) | sí | 0…2 / 0.1 |  | sí |  | app.js:6264 |
| `segAlt` | number | tras generar | E · parámetro de herramienta (S.edits) | sí | 0.05…0.8 / 0.05 |  | sí |  | app.js:6264 |
| `tSeg` | button | tras generar | E · parámetro de herramienta (S.edits) | — | — |  | sí |  | app.js:6263 |
| `segForma` | select | tras generar | E · parámetro de herramienta (S.edits) | sí | 7 opciones |  | sí |  | app.js:6252 |
| `segMorro` | select | tras generar | E · parámetro de herramienta (S.edits) | sí | 4 opciones |  | sí |  | app.js:6252 |
| `segPied` | number | tras generar | E · parámetro de herramienta (S.edits) | sí | 0…3 / 0.1 |  | sí |  | app.js:6251 |
| `tSegC` | button | tras generar | E · parámetro de herramienta (S.edits) | — | — |  | sí |  | app.js:6251 |
| `tLockDato` | button | tras generar | E · parámetro de herramienta (S.edits) | — | — |  | sí |  | app.js:6271 |
| `tLockNow` | button | tras generar | E · parámetro de herramienta (S.edits) | — | — |  | sí |  | app.js:6272 |
| `showGrip` | checkbox | tras generar | V · mapa de agarre (solo vista) | sí | — |  | sí |  | app.js:6158 |
| `tApply` | button | tras generar | E · ediciones | — | — |  | sí |  | app.js:6282 |
| `tClearEd` | button | tras generar | E · ediciones | — | — |  | sí |  | app.js:6281 |
| `diagCopy` | button | Simple | U · diagnóstico | — | — |  | sí |  | app.js:9253 |
