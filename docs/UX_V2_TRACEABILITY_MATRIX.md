# UX v2 — Matriz de trazabilidad de controles (auditada)

Generada por `tools/pipeline/ux_auditoria_controles.py` (evidencia automática + reglas revisadas a mano). **271 controles con id.** Datos crudos: `docs/evidence/ux_v2/controles.json`.

- **Handler / Lee / Escribe**: archivo JS donde hay `on*=`/`addEventListener`, lectura `.value/.checked` o escritura. **Delegación**: `PHYSG.on(k)` → `geo_k`; `data-rp-*` → `render_profiles.js`; `ENTORNO_UI`.
- **Persistencia**: «proyecto» = `projectState()` guarda todo `aside input/select` (menos archivo, contraseña y token).
- **Funcional confirmado** = ejercitado por una prueba real (tester 30/30, partes A/B/C o tests node; la prueba figura en «Evidencia»). Lo demás conectado queda «Conectado pero no validado» hasta que la Etapa E lo pruebe.

## Resumen por clasificación

| Clasificación | Controles |
|---|---|
| Conectado pero no validado | 191 |
| Funcional confirmado | 31 |
| Funcional mediante delegación | 27 |
| Experimental | 18 |
| Funcional indirectamente | 3 |
| Obsoleto | 1 |

## Controles por paso y modo (configuración + acciones)

| Paso | Simple | Avanzado | Diagnóstico |
|---|---|---|---|
| 1 Proyecto | 8 | 1 | 13 |
| 2 Recorrido | 4 | 15 | 4 |
| 3 Entorno | 10 | 45 | 58 |
| 4 Edición | 32 | 50 | 4 |
| 5 Revisión | 1 | 2 | 0 |
| 6 Exportación | 1 | 10 | 13 |

Simple cuenta acciones (botones) y configuraciones; el límite de 12 de la spec se aplica a **controles de configuración visibles**: 1 Proyecto 1, 2 Recorrido 1, 3 Entorno 9, 4 Edición 5, 5 Revisión 0, 6 Exportación 0. El paso 4 (visor) son herramientas, no configuración.

## Matriz completa

| ID | Nombre actual | Tipo | Clase | Handler | Lee | Delegación | opt() | Persistencia | Ayuda | Oculto | Paso V2 | Modo V2 | Clasificación | Evidencia | Estado V2 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `q` | Buscar lugar o coordenadas (ej. Paso de Jama) | input:text | configuración | — | app.js | — | — | — | — | — | 2 Recorrido | Simple | Funcional confirmado | parte A (búsqueda) | Pendiente (D) |
| `closeViewer` | ← Mapa | button | acción | app.js | app.js(helper) | — | — | — | sí | — | 4 Edición | Avanzado | Funcional confirmado | parte B | Pendiente (D) |
| `drive` | ▶ Recorrer | button | acción | app.js | app.js(helper) | — | — | — | sí | — | 4 Edición | Simple | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `editCurves` | ✏️ Editor | button | acción | editor3d.js | editor3d.js(helper) | — | — | — | sí | — | 4 Edición | Simple | Conectado pero no validado | editor3d.js, editor3d.js(helper) | Pendiente (D) |
| `navLow` | 👁 Piso | button | acción | editor3d.js | editor3d.js(helper) | — | — | — | — | — | 4 Edición | Simple | Conectado pero no validado | editor3d.js, editor3d.js(helper) | Pendiente (D) |
| `navTop` | ⬇ Arriba | button | acción | editor3d.js | editor3d.js(helper) | — | — | — | — | — | 4 Edición | Simple | Conectado pero no validado | editor3d.js, editor3d.js(helper) | Pendiente (D) |
| `mapBtn` | 🗺 | button | acción | — | editor3d.js(helper) | — | — | — | — | — | 4 Edición | Simple | Conectado pero no validado | editor3d.js(helper) | Pendiente (D) |
| `profBtn` | 📈 | button | acción | — | editor3d.js(helper) | — | — | — | — | — | 4 Edición | Avanzado | Conectado pero no validado | editor3d.js(helper) | Pendiente (D) |
| `helpBtn` | ? | button | acción | editor3d.js | editor3d.js(helper) | — | — | — | — | — | 4 Edición | Simple | Conectado pero no validado | editor3d.js, editor3d.js(helper) | Pendiente (D) |
| `cielo` | Cielo Nublado TdF · HDRI gris en capas Nublado claro · HDRI  | select | configuración del visor | — | app.js(helper) | — | — | localStorage | — | — | 4 Edición | Simple | Conectado pero no validado | app.js(helper) | Pendiente (D) |
| `pvQual` | Vista Rápida Media Final | select | configuración del visor | — | app.js(helper) | — | — | localStorage | — | — | 4 Edición | Simple | Conectado pero no validado | app.js(helper) | Pendiente (D) |
| `dragR` | Alcance 15 m 30 m 50 m 100 m 200 m | select | configuración del visor | editor3d.js | editor3d.js | — | — | — | sí | — | 4 Edición | Avanzado | Conectado pero no validado | editor3d.js | Pendiente (D) |
| `edUndoB` | ↶ | button | acción | editor3d.js | editor3d.js(helper) | — | — | — | — | — | 4 Edición | Simple | Conectado pero no validado | editor3d.js, editor3d.js(helper) | Pendiente (D) |
| `edRedoB` | ↷ | button | acción | editor3d.js | editor3d.js(helper) | — | — | — | — | — | 4 Edición | Simple | Conectado pero no validado | editor3d.js, editor3d.js(helper) | Pendiente (D) |
| `edHistB` | Historial | button | acción | editor3d.js | editor3d.js(helper) | — | — | — | — | — | 4 Edición | Avanzado | Conectado pero no validado | editor3d.js, editor3d.js(helper) | Pendiente (D) |
| `edCancel` | ✕ Cancelar | button | acción | editor3d.js | editor3d.js(helper) | — | — | — | — | — | 4 Edición | Simple | Conectado pero no validado | editor3d.js, editor3d.js(helper) | Pendiente (D) |
| `edOk` | ✓ OK | button | acción | editor3d.js | editor3d.js(helper) | — | — | — | — | — | 4 Edición | Simple | Conectado pero no validado | editor3d.js, editor3d.js(helper) | Pendiente (D) |
| `vhelpX` | ✕ | button | acción | editor3d.js | editor3d.js(helper) | — | — | — | — | sí | 4 Edición | Simple | Conectado pero no validado | editor3d.js, editor3d.js(helper) | Pendiente (D) |
| `vpMin` | ▾ | button | acción | — | editor3d.js(helper) | — | — | — | — | sí | 4 Edición | Simple | Conectado pero no validado | editor3d.js(helper) | Pendiente (D) |
| `navKm` | Ir al 0.00 km | input:range | configuración del visor | — | app.js(helper),editor3d.js(helper),objetos.js(helper) | — | — | — | — | — | 4 Edición | Avanzado | Conectado pero no validado | app.js(helper), editor3d.js(helper), objetos.js(helper) | Pendiente (D) |
| `modeSimple` | Simple | button | acción | app.js | app.js(helper) | — | — | — | — | — | 1 Proyecto | Simple | Funcional confirmado | parte A | Pendiente (D) |
| `modeAdv` | Avanzado | button | acción | app.js | app.js(helper) | — | — | — | — | — | 1 Proyecto | Simple | Funcional confirmado | parte A | Pendiente (D) |
| `recoverYes` | Recuperar | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 1 Proyecto | Simple | Funcional confirmado | tester | Pendiente (D) |
| `recoverNo` | Descartar | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 1 Proyecto | Simple | Funcional confirmado | tester + parte A | Pendiente (D) |
| `saveProj` | 💾 Guardar proyecto | button | acción | app.js | app.js(helper) | — | — | — | sí | — | 1 Proyecto | Simple | Funcional confirmado | tester (projectState) | Pendiente (D) |
| `openProj` | 📂 Abrir proyecto | input:file | acción | app.js | app.js(helper) | — | — | — | sí | — | 1 Proyecto | Simple | Funcional confirmado | tester (loadProject) | Pendiente (D) |
| `reconName` | Nombre del proyecto | input:text | configuración | app.js | app.js | — | — | proyecto | — | — | 1 Proyecto | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `reconNew` | Nuevo proyecto | button | acción | app.js | app.js(helper) | — | — | — | — | — | 1 Proyecto | Simple | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `reconPilot` | Cargar piloto Aguas Blancas | button | acción | app.js | app.js(helper) | — | — | — | — | — | 1 Proyecto | Diagnóstico | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `reconElev` | Descargar elevación | button | acción | app.js | app.js(helper) | — | — | — | — | — | 2 Recorrido | Avanzado | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `reconPhotos` | Buscar fotos | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 1 Proyecto | Diagnóstico | Conectado pero no validado | oculto por decisión de Lucas (sin fotos, 10/12) | Pendiente (D) |
| `reconValidate` | Validar tramo | button | acción | app.js | app.js(helper) | — | — | — | — | — | 5 Revisión | Avanzado | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `reconTif` | 📐 Importar GeoTIFF al proyecto | input:file | acción | app.js | app.js(helper) | — | — | — | sí | — | 2 Recorrido | Avanzado | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `reconTifCrs` | CRS alternativa | input:text | configuración | — | app.js | — | — | proyecto | — | — | 2 Recorrido | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `reconReviewer` | Revisado por | input:text | configuración | — | app.js | — | — | proyecto | — | sí | 1 Proyecto | Diagnóstico | Conectado pero no validado | oculto por decisión de Lucas (sin fotos, 10/12) | Pendiente (D) |
| `reconDerive` | Derivar materiales y vegetación | button | acción | app.js | app.js(helper) | — | — | — | sí | sí | 1 Proyecto | Diagnóstico | Conectado pero no validado | oculto por decisión de Lucas (sin fotos, 10/12) | Pendiente (D) |
| `reconApplyEvidence` | Aplicar evidencia a la vista 3D | button | acción | app.js | app.js(helper) | — | — | — | sí | sí | 1 Proyecto | Diagnóstico | Conectado pero no validado | oculto por decisión de Lucas (sin fotos, 10/12) | Pendiente (D) |
| `mlyToken` | Mapillary Client Token | input:password | configuración | app.js | app.js | — | — | localStorage | sí | sí | 1 Proyecto | Diagnóstico | Funcional confirmado | tester (fuera del proyecto) | Pendiente (D) |
| `reconMlyLicense` | Acepto los Mapillary Terms of Use para usar sus fotos como r | input:checkbox | configuración | app.js | app.js | — | — | proyecto | — | sí | 1 Proyecto | Diagnóstico | Conectado pero no validado | oculto por decisión de Lucas (sin fotos, 10/12) | Pendiente (D) |
| `reconMlyStatus` | Estado Mapillary | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 1 Proyecto | Diagnóstico | Conectado pero no validado | oculto por decisión de Lucas (sin fotos, 10/12) | Pendiente (D) |
| `reconMlySearch` | Buscar fotos cerca | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 1 Proyecto | Diagnóstico | Conectado pero no validado | oculto por decisión de Lucas (sin fotos, 10/12) | Pendiente (D) |
| `reconOvTag` | Overpass: etiqueta highway natural landuse waterway | select | configuración | — | app.js | — | — | proyecto | — | sí | 1 Proyecto | Diagnóstico | Conectado pero no validado | app.js | Pendiente (D) |
| `reconOvRadius` | Radio de búsqueda (m) | input:number | configuración | — | app.js | — | — | proyecto | — | sí | 1 Proyecto | Diagnóstico | Conectado pero no validado | app.js | Pendiente (D) |
| `reconOverpass` | Consultar OpenStreetMap | button | acción | app.js | app.js(helper) | — | — | — | sí | sí | 1 Proyecto | Diagnóstico | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `reconDetect` | Detectar problemas | button | acción | app.js | app.js(helper) | — | — | — | sí | — | 1 Proyecto | Diagnóstico | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `undo` | Deshacer punto | button | acción | app.js | app.js(helper) | — | — | — | sí | — | 2 Recorrido | Simple | Funcional confirmado | tester | Pendiente (D) |
| `clear` | Borrar todo | button | acción | app.js | app.js(helper),objetos.js(helper) | — | — | — | sí | — | 2 Recorrido | Simple | Funcional confirmado | tester | Pendiente (D) |
| `traceMode` | Cómo marcar Calle por calle Línea libre Ruta automática | select | configuración | app.js | app.js | — | — | proyecto | — | — | 2 Recorrido | Avanzado | Funcional confirmado | tester | Pendiente (D) |
| `stA` | Inicio: -54.6262612, -67.2421884 | input:text | configuración | — | app.js | — | — | proyecto | sí | — | 2 Recorrido | Diagnóstico | Conectado pero no validado | app.js | Pendiente (D) |
| `stB` | Fin (opcional) | input:text | configuración | — | app.js | — | — | proyecto | sí | — | 2 Recorrido | Diagnóstico | Conectado pero no validado | app.js | Pendiente (D) |
| `goStage` | Ir al tramo | button | acción | app.js | app.js(helper) | — | — | — | sí | — | 2 Recorrido | Diagnóstico | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `avoidMain` | Evitar rutas principales | input:checkbox | configuración | — | app.js | — | — | proyecto | sí | — | 2 Recorrido | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `findAlt` | Buscar caminos reales | button | acción | app.js | app.js(helper) | — | — | — | sí | — | 2 Recorrido | Avanzado | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `gpsRef` | 🧭 GPX / KML de referencia | input:file | acción | app.js | app.js(helper) | — | — | — | — | — | 2 Recorrido | Avanzado | Funcional confirmado | tester | Pendiente (D) |
| `gpsFile` |  | input:file | acción | app.js | app.js(helper) | — | — | — | sí | sí | 2 Recorrido | Simple | Funcional confirmado | tester + parte A | Pendiente (D) |
| `gpsRefClear` | ✕ | button | acción | app.js | app.js(helper) | — | — | — | — | — | 2 Recorrido | Avanzado | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `variante` | Variante de la pista 1 2 3 | select | configuración | — | app.js | — | — | proyecto | — | — | 3 Entorno | Simple | Funcional confirmado | parte B (bordes cambian) + test ux_fase1 | Pendiente (D) |
| `closed` | Circuito cerrado | input:checkbox | configuración | app.js | app.js | — | sí | proyecto | sí | — | 2 Recorrido | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `loadNet` | Recargar calles de la vista | button | acción | app.js | app.js(helper) | — | — | — | sí | — | 2 Recorrido | Diagnóstico | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `freePts` | Puntos libres (tramo sin calle en el mapa) | input:checkbox | configuración | — | app.js | — | — | proyecto | sí | — | 2 Recorrido | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `sideRoads` | Marcar caminos laterales | input:checkbox | configuración | app.js | app.js | — | — | proyecto | sí | — | 2 Recorrido | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `clearSide` | Borrar laterales | button | acción | app.js | app.js(helper) | — | — | — | sí | — | 2 Recorrido | Avanzado | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `drawRect` | Dibujar zona | button | acción | app.js | app.js(helper) | — | — | — | sí | — | 2 Recorrido | Avanzado | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `loadWays` | Ver calles | button | acción | app.js | app.js(helper) | — | — | — | sí | — | 2 Recorrido | Avanzado | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `pickSpawn` | Marcar salida | button | acción | app.js | app.js(helper) | — | — | — | sí | — | 2 Recorrido | Avanzado | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `biome` | Bioma / región Automático (según el satélite del lugar) Pata | select | configuración | app.js | app.js | — | — | proyecto | sí | — | 3 Entorno | Simple | Funcional confirmado | tester + parte A | Pendiente (D) |
| `relief` | Relieve del piso (baches, surcos, morros) Liso Suave Real (s | select | configuración | — | app.js | — | — | proyecto | sí | — | 3 Entorno | Simple | Funcional confirmado | tester (precedencia) | Pendiente (D) |
| `wear` | Desgaste del camino (0 = nuevo · 2 = muy castigado) | input:range | configuración | — | app.js(helper) | — | — | proyecto | — | — | 3 Entorno | Simple | Conectado pero no validado | app.js(helper) | Pendiente (D) |
| `geo_ondulacion_general` | Ondulación general | input:checkbox | configuración | — | — | PHYSG.on/k('ondulacion_general') ×5 | — | proyecto | — | — | 3 Entorno | Diagnóstico | Funcional mediante delegación | PHYSG.on/k('ondulacion_general') ×5 | Pendiente (D) |
| `geo_ondulacion_longitudinal` | Ondulación longitudinal | input:checkbox | configuración | — | — | PHYSG.on/k('ondulacion_longitudinal') ×3 | — | proyecto | — | — | 3 Entorno | Diagnóstico | Funcional mediante delegación | PHYSG.on/k('ondulacion_longitudinal') ×3 | Pendiente (D) |
| `geo_roderas` | Roderas (huellas hundidas) | input:checkbox | configuración | — | — | PHYSG.on/k('roderas') ×5 | — | proyecto | — | — | 3 Entorno | Diagnóstico | Funcional mediante delegación | PHYSG.on/k('roderas') ×5 | Pendiente (D) |
| `geo_lomo_central` | Lomo central | input:checkbox | configuración | — | — | PHYSG.on/k('lomo_central') ×2 | — | proyecto | — | — | 3 Entorno | Diagnóstico | Funcional mediante delegación | PHYSG.on/k('lomo_central') ×2 | Pendiente (D) |
| `geo_cordones` | Cordones de ripio | input:checkbox | configuración | — | — | PHYSG.on/k('cordones') ×5 | — | proyecto | — | — | 3 Entorno | Diagnóstico | Funcional mediante delegación | PHYSG.on/k('cordones') ×5 | Pendiente (D) |
| `geo_serrucho` | Serrucho (calaminas) | input:checkbox | configuración | — | — | PHYSG.on/k('serrucho') ×4 | — | proyecto | — | — | 3 Entorno | Diagnóstico | Funcional mediante delegación | PHYSG.on/k('serrucho') ×4 | Pendiente (D) |
| `geo_baches` | Baches (húmedo) | input:checkbox | configuración | — | — | PHYSG.on/k('baches') ×3 | — | proyecto | — | — | 3 Entorno | Diagnóstico | Funcional mediante delegación | PHYSG.on/k('baches') ×3 | Pendiente (D) |
| `geo_baches_sueltos` | Baches sueltos | input:checkbox | configuración | — | — | PHYSG.on/k('baches_sueltos') ×5 | — | proyecto | — | — | 3 Entorno | Diagnóstico | Funcional mediante delegación | PHYSG.on/k('baches_sueltos') ×5 | Pendiente (D) |
| `geo_pozos_hondos` | Pozos hondos | input:checkbox | configuración | — | app.js(helper) | PHYSG.on/k('pozos_hondos') ×5 | — | proyecto | — | — | 3 Entorno | Diagnóstico | Funcional mediante delegación | PHYSG.on/k('pozos_hondos') ×5 | Pendiente (D) |
| `geo_montoncitos` | Montoncitos | input:checkbox | configuración | — | — | PHYSG.on/k('montoncitos') ×4 | — | proyecto | — | — | 3 Entorno | Diagnóstico | Funcional mediante delegación | PHYSG.on/k('montoncitos') ×4 | Pendiente (D) |
| `geo_erosion` | Surcos de erosión | input:checkbox | configuración | — | — | PHYSG.on/k('erosion') ×2 | — | proyecto | — | — | 3 Entorno | Diagnóstico | Funcional mediante delegación | PHYSG.on/k('erosion') ×2 | Pendiente (D) |
| `geo_surcos_agua` | Surcos de agua | input:checkbox | configuración | — | — | PHYSG.on/k('surcos_agua') ×2 | — | proyecto | — | — | 3 Entorno | Diagnóstico | Funcional mediante delegación | PHYSG.on/k('surcos_agua') ×2 | Pendiente (D) |
| `geo_morros` | Morros | input:checkbox | configuración | — | — | PHYSG.on/k('morros') ×4 | — | proyecto | — | — | 3 Entorno | Diagnóstico | Funcional mediante delegación | PHYSG.on/k('morros') ×4 | Pendiente (D) |
| `geo_deformaciones_locales` | Deformaciones locales (grava) | input:checkbox | configuración | — | — | PHYSG.on/k('deformaciones_locales') ×4 | — | proyecto | — | — | 3 Entorno | Diagnóstico | Funcional mediante delegación | PHYSG.on/k('deformaciones_locales') ×4 | Pendiente (D) |
| `geo_cunetas` | Cunetas (profundidad automática) | input:checkbox | configuración | — | — | PHYSG.on/k('cunetas') ×5 | — | proyecto | — | — | 3 Entorno | Diagnóstico | Funcional mediante delegación | PHYSG.on/k('cunetas') ×5 | Pendiente (D) |
| `geo_serrucho_zonas` | Serrucho en zonas al azar | input:checkbox | configuración | — | — | PHYSG.on/k('serrucho_zonas') ×2 | — | proyecto | — | — | 3 Entorno | Diagnóstico | Funcional mediante delegación | PHYSG.on/k('serrucho_zonas') ×2 | Pendiente (D) |
| `geo_cunetas_v5` | Cuneta con caída suave (fotos) | input:checkbox | configuración | — | — | PHYSG.on/k('cunetas_v5') ×2 | — | proyecto | — | — | 3 Entorno | Diagnóstico | Funcional mediante delegación | PHYSG.on/k('cunetas_v5') ×2 | Pendiente (D) |
| `geo_taludes` | Taludes (encajonado / terraplén) | input:checkbox | configuración | — | — | PHYSG.on/k('taludes') ×3 | — | proyecto | — | — | 3 Entorno | Diagnóstico | Funcional mediante delegación | PHYSG.on/k('taludes') ×3 | Pendiente (D) |
| `geo_terreno` | Terreno: suavizado y microrrelieve | input:checkbox | configuración | — | — | PHYSG.on/k('terreno') ×4 | — | proyecto | — | — | 3 Entorno | Diagnóstico | Funcional mediante delegación | PHYSG.on/k('terreno') ×4 | Pendiente (D) |
| `geo_curvas` | Curvas: banco de ripio y huellas adentro | input:checkbox | configuración | — | — | PHYSG.on/k('curvas') ×6 | — | proyecto | — | — | 3 Entorno | Diagnóstico | Funcional mediante delegación | PHYSG.on/k('curvas') ×6 | Pendiente (D) |
| `traffic` | Tránsito Poco (camino rural) Normal Camiones / mucho tránsit | select | configuración | — | app.js(helper) | — | — | proyecto | — | — | 3 Entorno | Simple | Conectado pero no validado | app.js(helper) | Pendiente (D) |
| `stones` | Piedras en el ripio (0 = sin · 1 = normal · 2 = muchas) | input:range | configuración | — | app.js | — | — | proyecto | — | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `wearSeed` | Semilla del desgaste (mismo número = mismos baches) | input:number | configuración | — | app.js | — | — | proyecto | — | sí | 3 Entorno | Diagnóstico | Funcional indirectamente | fijado por #variante en generate() (aplicarVariante) | Pendiente (D) |
| `veg` | Vegetación y suelos reales | input:checkbox | configuración | — | app.js | — | sí | proyecto | sí | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `snow` | Nieve | input:checkbox | configuración | app.js | app.js | — | sí | proyecto | sí | — | 3 Entorno | Simple | Conectado pero no validado | app.js | Pendiente (D) |
| `snowAlt` | Nieve desde (m s.n.m.) | input:number | configuración | — | app.js | — | sí | proyecto | sí | sí | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `snowRoad` | Nieve también en el camino | input:checkbox | configuración | — | app.js | — | sí | proyecto | sí | sí | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `autoWidth` | Ancho automático (satélite) | input:checkbox | configuración | — | app.js | — | sí | proyecto | sí | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `width` | Ancho fijo / por defecto (m) | input:number | configuración | — | app.js | — | sí | proyecto | sí | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `autobank` | Peralte en curvas, máximo (°) | input:number | configuración | — | app.js | — | sí | proyecto | sí | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `hsmooth` | Suavizado de subidas y bajadas (m) | input:number | configuración | — | app.js | — | sí | proyecto | sí | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `gpsAlt` | Altura del camino desde el GPS (si hay) | input:checkbox | configuración | — | app.js | — | sí | proyecto | sí | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `edgeFix` | Terreno de los costados según la altura real | input:checkbox | configuración | — | app.js | — | sí | proyecto | sí | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `ditch` | Cunetas Sin cunetas Automática (según la ladera) Ambos lados | select | configuración | — | app.js | — | sí | proyecto | sí | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `cunVar` | Forma de la cuneta Automática (sorteo por tramos) A · con co | select | configuración | — | app.js | — | — | proyecto | — | — | 3 Entorno | Avanzado | Funcional confirmado | tester | Pendiente (D) |
| `access` | Accesos y entradas laterales (cortan la cuneta) | input:checkbox | configuración | — | app.js | — | — | proyecto | sí | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `surface` | Superficie Automática (mapa + satélite) Asfalto Tierra / rip | select | configuración | — | app.js | — | sí | proyecto | sí | — | 3 Entorno | Simple | Conectado pero no validado | app.js | Pendiente (D) |
| `clay` | Tierra en el ripio (arcilla) Automático (por tramo) Poco (ri | select | configuración | — | app.js | — | sí | proyecto | sí | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `lines` | Líneas pintadas | input:checkbox | configuración | — | app.js | — | sí | proyecto | sí | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `rocks` | Piedras al costado Ninguna Pocas Según el terreno Muchas | select | configuración | — | app.js | — | sí | proyecto | sí | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `cordon_piedras` | Piedras del cordón de ripio (por metro) 1.2 | input:range | configuración | — | app.js | — | — | proyecto | — | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `forest` | Tipo de bosque Automático (según altura) De hoja (lenga, ñir | select | configuración | — | app.js | — | sí | proyecto | sí | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `season` | Época del año Primavera (brotes verde claro) Verano (con hoj | select | configuración | app.js | app.js | — | — | proyecto | sí | — | 3 Entorno | Simple | Conectado pero no validado | app.js | Pendiente (D) |
| `density` | Densidad de árboles Sin árboles (estepa) Baja Media Alta | select | configuración | — | app.js | — | sí | proyecto | sí | — | 3 Entorno | Avanzado | Funcional confirmado | parte B (árboles 41) | Pendiente (D) |
| `treeClear` | Árboles desde el borde (m) | input:number | configuración | — | app.js | — | sí | proyecto | sí | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `treeHit` | Árboles con choque | input:checkbox | configuración | — | app.js | — | sí | proyecto | sí | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `treeLean` | Árboles inclinados por el viento No Poco Normal (viento del  | select | configuración | — | app.js | — | sí | proyecto | sí | — | 3 Entorno | Avanzado | Funcional confirmado | tests arboles_tdf | Pendiente (D) |
| `castor` | Bosque afectado por castores No Moderado (solo junto al agua | select | configuración | — | app.js | — | sí | proyecto | sí | — | 3 Entorno | Avanzado | Funcional confirmado | tester (auto por zona) | Pendiente (D) |
| `usnea` | Barba de viejo en las ramas Sin Normal Mucha | select | configuración | — | app.js | — | sí | proyecto | sí | — | 3 Entorno | Avanzado | Funcional confirmado | tests arboles_tdf | Pendiente (D) |
| `photoTrees` | Árboles de fotos (experimental) | input:checkbox | configuración | app.js | app.js | — | — | proyecto | sí | sí | 3 Entorno | Diagnóstico | Conectado pero no validado | oculto por decisión de Lucas (sin fotos, 10/12) | Pendiente (D) |
| `grassType` | Pasto Automático según la zona (satélite) Verde Seco (patagó | select | configuración | app.js | app.js | — | — | proyecto | sí | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `pisoPreset` | Preset de piso Automático (según la zona) Ripio – Río Grande | select | configuración | — | app.js | — | — | proyecto | — | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `gravelStyle` | Tipo de ripio Automático según la zona (satélite) Bosque (ma | select | configuración | app.js | app.js | — | — | proyecto | sí | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `autoObj` | Objetos automáticos (carteles, troncos, alambrados) | input:checkbox | configuración | — | app.js | — | — | proyecto | — | — | 3 Entorno | Avanzado | Funcional confirmado | tester | Pendiente (D) |
| `objects` | Objetos reales (casas, alambrados, tranqueras) | input:checkbox | configuración | — | app.js | — | sí | proyecto | sí | — | 3 Entorno | Avanzado | Funcional confirmado | tester | Pendiente (D) |
| `water` | Ríos, arroyos y puentes | input:checkbox | configuración | — | app.js | — | sí | proyecto | sí | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `bridgeRamp` | Rampas de los puentes Sin desnivel Suave (1 m) Empinada (2 m | select | configuración | — | app.js | — | sí | proyecto | sí | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `fences` | Alambrados Automático (campo/estepa, no en bosque) En todo e | select | configuración | — | app.js | — | sí | proyecto | sí | — | 3 Entorno | Avanzado | Funcional confirmado | tester | Pendiente (D) |
| `envBosque` | Tipo de bosque Renoval (matas de lenga) Adulto (lengas grand | select | configuración | — | entorno_ui.js(helper) | — | — | proyecto | — | sí | 3 Entorno | Diagnóstico | Experimental | panel «Entorno nuevo» oculto: ENTORNO_UI guarda/restaura, la generación no lo lee (UX-001) | Pendiente (D) |
| `envDens` | Densidad del bosque | input:range | configuración | — | entorno_ui.js(helper) | — | — | proyecto | — | sí | 3 Entorno | Diagnóstico | Experimental | panel «Entorno nuevo» oculto: ENTORNO_UI guarda/restaura, la generación no lo lee (UX-001) | Pendiente (D) |
| `envSecas` | % de secas | input:range | configuración | — | entorno_ui.js(helper) | — | — | proyecto | — | sí | 3 Entorno | Diagnóstico | Experimental | panel «Entorno nuevo» oculto: ENTORNO_UI guarda/restaura, la generación no lo lee (UX-001) | Pendiente (D) |
| `envCaidos` | % de caídos | input:range | configuración | — | entorno_ui.js(helper) | — | — | proyecto | — | sí | 3 Entorno | Diagnóstico | Experimental | panel «Entorno nuevo» oculto: ENTORNO_UI guarda/restaura, la generación no lo lee (UX-001) | Pendiente (D) |
| `envRamas` | Ramas sobre el camino (sin colisión) | input:checkbox | configuración | — | entorno_ui.js(helper) | — | — | proyecto | — | sí | 3 Entorno | Diagnóstico | Experimental | panel «Entorno nuevo» oculto: ENTORNO_UI guarda/restaura, la generación no lo lee (UX-001) | Pendiente (D) |
| `envRamasN` | Ramas por árbol del borde (máx.) 0 (sin ramas) Hasta 1 Hasta | select | configuración | — | entorno_ui.js(helper) | — | — | proyecto | — | sí | 3 Entorno | Diagnóstico | Experimental | panel «Entorno nuevo» oculto: ENTORNO_UI guarda/restaura, la generación no lo lee (UX-001) | Pendiente (D) |
| `envRocasDens` | Piedras: densidad | input:range | configuración | — | entorno_ui.js(helper) | — | — | proyecto | — | sí | 3 Entorno | Diagnóstico | Experimental | panel «Entorno nuevo» oculto: ENTORNO_UI guarda/restaura, la generación no lo lee (UX-001) | Pendiente (D) |
| `envP1` | P1 bloque anguloso (%) | input:number | configuración | — | — | — | — | proyecto | — | sí | 3 Entorno | Diagnóstico | Experimental | panel «Entorno nuevo» oculto: ENTORNO_UI guarda/restaura, la generación no lo lee (UX-001) | Pendiente (D) |
| `envP2` | P2 canto redondeado (%) | input:number | configuración | — | — | — | — | proyecto | — | sí | 3 Entorno | Diagnóstico | Experimental | panel «Entorno nuevo» oculto: ENTORNO_UI guarda/restaura, la generación no lo lee (UX-001) | Pendiente (D) |
| `envP3` | P3 laja plana (%) | input:number | configuración | — | — | — | — | proyecto | — | sí | 3 Entorno | Diagnóstico | Experimental | panel «Entorno nuevo» oculto: ENTORNO_UI guarda/restaura, la generación no lo lee (UX-001) | Pendiente (D) |
| `envP4` | P4 piedra partida (%) | input:number | configuración | — | — | — | — | proyecto | — | sí | 3 Entorno | Diagnóstico | Experimental | panel «Entorno nuevo» oculto: ENTORNO_UI guarda/restaura, la generación no lo lee (UX-001) | Pendiente (D) |
| `envP5` | P5 piedrita (%) | input:number | configuración | — | — | — | — | proyecto | — | sí | 3 Entorno | Diagnóstico | Experimental | panel «Entorno nuevo» oculto: ENTORNO_UI guarda/restaura, la generación no lo lee (UX-001) | Pendiente (D) |
| `envMezclaRec` | Mezcla recomendada | button | acción | — | entorno_ui.js(helper) | — | — | — | — | sí | 3 Entorno | Diagnóstico | Experimental | panel «Entorno nuevo» oculto: ENTORNO_UI guarda/restaura, la generación no lo lee (UX-001) | Pendiente (D) |
| `envCordAlto` | Cordón: alto (m) | input:number | configuración | — | entorno_ui.js(helper) | — | — | proyecto | — | sí | 3 Entorno | Diagnóstico | Experimental | panel «Entorno nuevo» oculto: ENTORNO_UI guarda/restaura, la generación no lo lee (UX-001) | Pendiente (D) |
| `envCordBase` | Cordón: base (m) | input:number | configuración | — | entorno_ui.js(helper) | — | — | proyecto | — | sí | 3 Entorno | Diagnóstico | Experimental | panel «Entorno nuevo» oculto: ENTORNO_UI guarda/restaura, la generación no lo lee (UX-001) | Pendiente (D) |
| `envCordCortes` | % de cortes del cordón | input:range | configuración | — | entorno_ui.js(helper) | — | — | proyecto | — | sí | 3 Entorno | Diagnóstico | Experimental | panel «Entorno nuevo» oculto: ENTORNO_UI guarda/restaura, la generación no lo lee (UX-001) | Pendiente (D) |
| `bordeSeed` | Semilla de bordes (variantes de cuneta) | input:number | configuración | — | app.js(helper) | — | — | proyecto | — | sí | 3 Entorno | Diagnóstico | Funcional indirectamente | fijado por #variante en generate() (aplicarVariante) | Pendiente (D) |
| `bordeOtra` | Otra variante | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 3 Entorno | Diagnóstico | Obsoleto | reemplazado por Variante 1·2·3 (oculto); la Variante fija bordeSeed al generar | Pendiente (D) |
| `envSem` | Semilla del entorno 🎲 | input:number | configuración | — | app.js(helper),entorno_ui.js(helper) | — | — | proyecto | — | sí | 3 Entorno | Diagnóstico | Funcional indirectamente | fijado por #variante en generate() (aplicarVariante); envSem no lo lee la generación (solo ENTORNO_UI) | Pendiente (D) |
| `envSemRnd` | Semilla del entorno 🎲 | button | acción | — | entorno_ui.js(helper) | — | — | — | — | sí | 3 Entorno | Diagnóstico | Experimental | panel «Entorno nuevo» oculto: ENTORNO_UI guarda/restaura, la generación no lo lee (UX-001) | Pendiente (D) |
| `envPreview` | Vista previa ligera | button | acción | — | entorno_ui.js(helper) | — | — | — | — | sí | 3 Entorno | Diagnóstico | Experimental | panel «Entorno nuevo» oculto: ENTORNO_UI guarda/restaura, la generación no lo lee (UX-001) | Pendiente (D) |
| `photoMat` | Usar materiales de fotos reales Automático (tramos de Aguas  | select | configuración | — | app.js | — | — | proyecto | — | — | 3 Entorno | Diagnóstico | Conectado pero no validado | app.js | Pendiente (D) |
| `roadTex` | Textura continua del camino | input:checkbox | configuración | — | app.js | — | sí | proyecto | sí | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `packFiles` | Elegir archivos | input:file | acción | app.js | app.js(helper) | — | — | — | — | sí | 3 Entorno | Diagnóstico | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `packDir` | Elegir carpeta | input:file | acción | app.js | app.js(helper) | — | — | — | — | sí | 3 Entorno | Diagnóstico | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `packClear` | Quitar todas | button | acción | app.js | app.js(helper) | — | — | — | — | — | 3 Entorno | Diagnóstico | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `packOn` | Usar el pack | input:checkbox | configuración | app.js | app.js | — | — | proyecto | — | — | 3 Entorno | Diagnóstico | Conectado pero no validado | app.js | Pendiente (D) |
| `rgSect` | 0,545 E 0,996 E 2,148 O 2,568 O | textarea | configuración | — | app.js(helper) | — | — | — | — | — | 3 Entorno | Diagnóstico | Conectado pero no validado | app.js(helper) | Pendiente (D) |
| `rgTrans` | Largo de la transición (m; 0 = todo el tramo sin datos) | input:number | configuración | — | app.js(helper) | — | — | proyecto | — | — | 3 Entorno | Diagnóstico | Conectado pero no validado | app.js(helper) | Pendiente (D) |
| `rgStones` | Piedras sueltas extra del este (por m²) | input:number | configuración | — | app.js(helper) | — | — | proyecto | — | — | 3 Entorno | Diagnóstico | Conectado pero no validado | app.js(helper) | Pendiente (D) |
| `rgTracks` | Intensidad de las huellas | input:range | configuración | — | app.js(helper) | — | — | proyecto | — | — | 3 Entorno | Diagnóstico | Conectado pero no validado | app.js(helper) | Pendiente (D) |
| `demSrc` | Elevación base Copernicus GLO-30 (si no hay, Terrarium) Terr | select | configuración | — | app.js | — | — | proyecto | sí | sí | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `demFile` | 📐 Importar elevación (GeoTIFF: MDE-Ar del IGN, LiDAR…) | input:file | acción | app.js | app.js(helper) | — | — | — | sí | — | 3 Entorno | Diagnóstico | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `tname` | Nombre de la pista | input:text | configuración | — | app.js,render_profiles.js | — | sí | proyecto | sí | — | 1 Proyecto | Simple | Funcional confirmado | parte B | Pendiente (D) |
| `gen` | Generar pista | button | acción | app.js | app.js(helper) | — | — | — | sí | — | 3 Entorno | Simple | Funcional confirmado | parte B (genera) | Pendiente (D) |
| `resetDefaults` | Volver a los valores por defecto | button | acción | app.js | app.js(helper) | — | — | — | — | — | 3 Entorno | Avanzado | Funcional confirmado | tester + parte C | Pendiente (D) |
| `valBtn` | Validar contra los datos | button | acción | app.js | app.js(helper) | — | — | — | — | — | 5 Revisión | Simple | Funcional confirmado | parte B (valida) + tester | Pendiente (D) |
| `valOk` | Revisé las zonas y apruebo el tramo | input:checkbox | configuración | — | app.js | — | — | proyecto | — | — | 5 Revisión | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `zipBtn` | Preparar descarga (ZIP) | button | acción | app.js | app.js(helper) | — | — | — | sí | sí | 6 Exportación | Simple | Funcional confirmado | parte B (ZIP 252,7 MB) | Pendiente (D) |
| `exportResumeZip` | Reanudar ZIP desde checkpoint | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 6 Exportación | Diagnóstico | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `exportSaveKn5` | Guardar KN5 del checkpoint | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 6 Exportación | Diagnóstico | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `exportClearCheckpoint` | Descartar checkpoint | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 6 Exportación | Diagnóstico | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `openViewer` | Ver en 3D | button | acción | app.js | app.js(helper) | — | — | — | sí | — | 4 Edición | Simple | Funcional confirmado | parte B + tester | Pendiente (D) |
| `pozos` | Pozos en la ruta Ninguno Pocos Normal Muchos | select | configuración | — | app.js | — | — | proyecto | — | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `paisaje` | Región Como el satélite (sin agregar) Estepa (Río Grande): l | select | configuración | — | app.js(helper) | — | — | proyecto | — | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js(helper) | Pendiente (D) |
| `suavizado` | Suavizado de cunetas % | input:number | configuración | — | app.js | — | — | proyecto | — | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `paisajeK` | Intensidad | input:number | configuración | — | app.js(helper) | — | — | proyecto | — | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js(helper) | Pendiente (D) |
| `paisajeSeed` | Semilla | input:number | configuración | — | app.js(helper) | — | — | proyecto | — | — | 3 Entorno | Diagnóstico | Conectado pero no validado | app.js(helper) | Pendiente (D) |
| `agua_clima` | Clima Seco (sin charcos) Húmedo Lluvia Después de la lluvia | select | configuración | — | agua.js(helper) | — | — | proyecto | — | — | 3 Entorno | Simple | Conectado pero no validado | agua.js(helper) | Pendiente (D) |
| `agua_dens` | Cantidad de charcos | input:number | configuración | — | agua.js(helper) | — | — | proyecto | — | — | 3 Entorno | Avanzado | Conectado pero no validado | agua.js(helper) | Pendiente (D) |
| `agua_tam` | Tamaño | input:number | configuración | — | agua.js(helper) | — | — | proyecto | — | — | 3 Entorno | Diagnóstico | Conectado pero no validado | agua.js(helper) | Pendiente (D) |
| `agua_seed` | Semilla | input:number | configuración | — | agua.js(helper) | — | — | proyecto | — | — | 3 Entorno | Diagnóstico | Conectado pero no validado | agua.js(helper) | Pendiente (D) |
| `agua_cun` | en cunetas | input:checkbox | configuración | — | agua.js(helper) | — | — | proyecto | — | — | 3 Entorno | Avanzado | Conectado pero no validado | agua.js(helper) | Pendiente (D) |
| `agua_hue` | en huellas | input:checkbox | configuración | — | agua.js(helper) | — | — | proyecto | — | — | 3 Entorno | Avanzado | Conectado pero no validado | agua.js(helper) | Pendiente (D) |
| `agua_dep` | en pozos | input:checkbox | configuración | — | agua.js(helper) | — | — | proyecto | — | — | 3 Entorno | Avanzado | Conectado pero no validado | agua.js(helper) | Pendiente (D) |
| `withRBRs` | También para Richard Burns Rally | input:checkbox | configuración | app.js | app.js | — | — | proyecto | — | — | 6 Exportación | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `rallyZones` | Largada, llegada y controles (pancartas y reloj) | input:checkbox | configuración | — | app.js | — | sí | proyecto | sí | — | 6 Exportación | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `layouts` | Layouts ida y vuelta | input:checkbox | configuración | — | app.js | — | — | proyecto | — | — | 6 Exportación | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `aiRacing` | IA con trazada de carrera | input:checkbox | configuración | — | app.js | — | — | proyecto | — | — | 6 Exportación | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `pits` | Lugares de salida | input:number | configuración | — | app.js | — | sí | proyecto | sí | — | 6 Exportación | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `mlDetail` | Detalle fino de cerca (shader multicapa) | input:checkbox | configuración | app.js | app.js(helper) | — | — | proyecto | sí | — | 6 Exportación | Diagnóstico | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `invertSpawn` | Invertir dirección de salida | input:checkbox | configuración | — | app.js | — | — | proyecto | sí | — | 6 Exportación | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `withSrc` | Incluir archivos fuente (OBJ) | input:checkbox | configuración | — | app.js | — | — | proyecto | sí | — | 6 Exportación | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `withRBR` | Incluir paquete para Richard Burns Rally | input:checkbox | configuración | app.js | app.js | — | — | proyecto | — | — | 6 Exportación | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `res` | Resolución del terreno (m) 2 3 4 6 8 12 | select | configuración | — | app.js | — | sí | proyecto | sí | — | 3 Entorno | Diagnóstico | Conectado pero no validado | app.js | Pendiente (D) |
| `zoom` | Detalle de elevación Bajo Medio Alto Máximo | select | configuración | — | app.js | — | sí | proyecto | sí | — | 3 Entorno | Diagnóstico | Conectado pero no validado | app.js | Pendiente (D) |
| `autoMargin` | Terreno automático (menos en bosque) | input:checkbox | configuración | — | app.js | — | sí | proyecto | sí | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `margin` | Terreno a cada lado (m) | input:number | configuración | — | app.js | — | sí | proyecto | sí | — | 3 Entorno | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `rpDestino` | Assetto Corsa (ZIP) Richard Burns Rally | select | configuración | — | render_profiles.js(helper) | — | — | proyecto | — | — | 6 Exportación | Avanzado | Conectado pero no validado | render_profiles.js(helper) | Pendiente (D) |
| `rpGlobalBrightness` |  | input:range | configuración | — | — | render_profiles data-rp-* | — | proyecto | — | — | 6 Exportación | Diagnóstico | Funcional mediante delegación | render_profiles.js:419-476 | Pendiente (D) |
| `rpGlobalContrast` |  | input:range | configuración | — | — | render_profiles data-rp-* | — | proyecto | — | — | 6 Exportación | Diagnóstico | Funcional mediante delegación | render_profiles.js:419-476 | Pendiente (D) |
| `rpGlobalSaturation` |  | input:range | configuración | — | — | render_profiles data-rp-* | — | proyecto | — | — | 6 Exportación | Diagnóstico | Funcional mediante delegación | render_profiles.js:419-476 | Pendiente (D) |
| `rpGlobalWarmth` |  | input:range | configuración | — | — | render_profiles data-rp-* | — | proyecto | — | — | 6 Exportación | Diagnóstico | Funcional mediante delegación | render_profiles.js:419-476 | Pendiente (D) |
| `rpClase` | Clase calzada banquina cordon cuneta talud pasto campo_lejan | select | configuración | — | render_profiles.js(helper) | — | — | proyecto | — | — | 6 Exportación | Diagnóstico | Conectado pero no validado | render_profiles.js(helper) | Pendiente (D) |
| `rpClassBrightness` |  | input:range | configuración | — | — | render_profiles data-rp-* | — | proyecto | — | — | 6 Exportación | Diagnóstico | Funcional mediante delegación | render_profiles.js:419-476 | Pendiente (D) |
| `rpClassContrast` |  | input:range | configuración | — | — | render_profiles data-rp-* | — | proyecto | — | — | 6 Exportación | Diagnóstico | Funcional mediante delegación | render_profiles.js:419-476 | Pendiente (D) |
| `rpClassTint` |  | input:range | configuración | — | — | render_profiles data-rp-* | — | proyecto | — | — | 6 Exportación | Diagnóstico | Funcional mediante delegación | render_profiles.js:419-476 | Pendiente (D) |
| `rpUpdateLight` | Actualizar solo luz (AC) | button | acción | — | render_profiles.js(helper) | — | — | — | — | — | 6 Exportación | Diagnóstico | Conectado pero no validado | render_profiles.js(helper) | Pendiente (D) |
| `rpRestore` | Restaurar perfil | button | acción | — | render_profiles.js(helper) | — | — | — | — | — | 6 Exportación | Avanzado | Conectado pero no validado | render_profiles.js(helper) | Pendiente (D) |
| `edUndo2` | ↶ | button | acción | editor3d.js | editor3d.js(helper) | — | — | — | — | sí | 4 Edición | Simple | Conectado pero no validado | editor3d.js, editor3d.js(helper) | Pendiente (D) |
| `edRedo2` | ↷ | button | acción | editor3d.js | editor3d.js(helper) | — | — | — | — | sí | 4 Edición | Simple | Conectado pero no validado | editor3d.js, editor3d.js(helper) | Pendiente (D) |
| `edCancel2` | Cancelar | button | acción | editor3d.js | editor3d.js(helper) | — | — | — | — | sí | 4 Edición | Simple | Conectado pero no validado | editor3d.js, editor3d.js(helper) | Pendiente (D) |
| `edOk2` | OK | button | acción | editor3d.js | editor3d.js(helper) | — | — | — | — | sí | 4 Edición | Simple | Conectado pero no validado | editor3d.js, editor3d.js(helper) | Pendiente (D) |
| `viewSel` | Ver selección en 3D | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `dh` | metros (negativo = bajar) | input:number | configuración | — | app.js(helper) | — | — | proyecto | — | sí | 4 Edición | Simple | Conectado pero no validado | app.js(helper) | Pendiente (D) |
| `tRaise` | Subir / bajar | button | acción | app.js | app.js(helper) | — | — | — | sí | sí | 4 Edición | Simple | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `tSmooth` | Suavizar | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `flatRef` | a la altura inicial a la altura final al promedio a una altu | select | configuración | — | app.js | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `flatH` | m | input:number | configuración | — | app.js(helper) | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js(helper) | Pendiente (D) |
| `flatK` | intensidad % | input:number | configuración | — | app.js(helper) | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js(helper) | Pendiente (D) |
| `tFlat` | Aplanar | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `gradeV` |  | input:number | configuración | — | app.js(helper) | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js(helper) | Pendiente (D) |
| `gradeMode` | % m de desnivel | select | configuración | — | app.js | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `tUp` | Subida constante | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `tDown` | Bajada constante | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `flatF` | metros de transición a cada lado | input:number | configuración | — | app.js(helper) | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js(helper) | Pendiente (D) |
| `fh` | altura en metros | input:number | configuración | — | app.js(helper) | — | — | proyecto | — | sí | 4 Edición | Simple | Conectado pero no validado | app.js(helper) | Pendiente (D) |
| `tBump` | Lomada | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 4 Edición | Simple | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `tJump` | Salto | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 4 Edición | Simple | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `tPot` | Bache | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 4 Edición | Simple | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `ew` | metros | input:number | configuración | — | app.js(helper) | — | — | proyecto | — | sí | 4 Edición | Simple | Conectado pero no validado | app.js(helper) | Pendiente (D) |
| `tWidth` | Aplicar ancho | button | acción | app.js | app.js(helper) | — | — | — | sí | sí | 4 Edición | Simple | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `spRoad` | camino sin cambiar | select | configuración | — | app.js | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `spCun` | cuneta igual al camino cuneta de tierra cuneta con pasto cun | select | configuración | — | app.js | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `spSide` | los dos lados izquierda derecha | select | configuración | — | app.js | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `tPiso` | Aplicar al tramo | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 4 Edición | Simple | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `eb` | grados; negativo = en contra | input:number | configuración | — | app.js(helper) | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js(helper) | Pendiente (D) |
| `tBank` | Aplicar peralte | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `surfKey` |  | select | configuración | app.js | app.js,editor3d.js | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js, editor3d.js | Pendiente (D) |
| `tSurf` | Aplicar | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `floorType` | Pedregoso (piedras grandes) Ripio suelto | select | configuración | — | app.js | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `floorLen` | largo de cada transición (m, PROVISIONAL) | input:number | configuración | — | app.js | — | — | proyecto | — | sí | 4 Edición | Diagnóstico | Conectado pero no validado | app.js | Pendiente (D) |
| `floorIrr` | irregularidad del borde de la transición (0 = recto, 1 = muy | input:number | configuración | — | app.js | — | — | proyecto | — | sí | 4 Edición | Diagnóstico | Conectado pero no validado | app.js | Pendiente (D) |
| `tFloor` | Aplicar al tramo | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `tFloorMove` | Mover el elegido | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `tFloorMap` | Mapa de pisos | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 4 Edición | Diagnóstico | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `secSide` | ambos lados izquierda derecha | select | configuración | — | app.js | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `secDitch` | automática sin cuneta profundidad → | select | configuración | — | app.js | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `secD` | profundidad de la cuneta (m) | input:number | configuración | — | app.js(helper) | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js(helper) | Pendiente (D) |
| `secW` | ancho × | input:number | configuración | — | app.js(helper) | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js(helper) | Pendiente (D) |
| `secB` | banquina m | input:number | configuración | — | app.js(helper) | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js(helper) | Pendiente (D) |
| `secE` | erosión × | input:number | configuración | — | app.js(helper) | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js(helper) | Pendiente (D) |
| `secS` | suavizado % | input:number | configuración | — | app.js(helper) | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js(helper) | Pendiente (D) |
| `secH` | alto talud m | input:number | configuración | — | app.js(helper) | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js(helper) | Pendiente (D) |
| `secT` | talud H:V | input:number | configuración | — | app.js(helper) | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js(helper) | Pendiente (D) |
| `tSec` | Aplicar al tramo | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `estrTipo` | Puente Túnel | select | configuración | — | app.js | — | — | proyecto | — | sí | 4 Edición | Simple | Conectado pero no validado | app.js | Pendiente (D) |
| `estrProf` | Puente: cuánto se cava el terreno debajo (m) | input:number | configuración | — | app.js | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `tEstr` | Aplicar al tramo | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 4 Edición | Simple | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `barrTipo` | Guardarraíl Muro de hormigón Alambrado Quitar | select | configuración | — | app.js | — | — | proyecto | — | sí | 4 Edición | Simple | Conectado pero no validado | app.js | Pendiente (D) |
| `barrSide` | ambos lados izquierda derecha | select | configuración | — | app.js | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `tBarr` | Aplicar al tramo | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 4 Edición | Simple | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `segPasto` | auto con pasto sin pasto | select | configuración | — | app.js | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `segDens` | densidad × | input:number | configuración | — | app.js(helper) | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js(helper) | Pendiente (D) |
| `segAlt` | altura m | input:number | configuración | — | app.js(helper) | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js(helper) | Pendiente (D) |
| `tSeg` | Aplicar al tramo | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `segForma` | forma auto A · con cordón A · cordón con cortes B · honda B  | select | configuración | — | app.js | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `segMorro` | morro auto tierra sola con piedras al azar | select | configuración | — | app.js | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `segPied` | piedras × | input:number | configuración | — | app.js | — | — | proyecto | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js | Pendiente (D) |
| `tSegC` | Aplicar al tramo | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `tLockDato` | Al dato medido | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `tLockNow` | A la altura actual | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `showGrip` | Mostrar mapa de agarre en el mapa | input:checkbox | configuración | app.js | app.js | — | — | proyecto | sí | sí | 4 Edición | Diagnóstico | Conectado pero no validado | app.js | Pendiente (D) |
| `tApply` | Aplicar ajustes de arriba | button | acción | app.js | app.js(helper) | — | — | — | sí | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
| `tClearEd` | Borrar todos los cambios | button | acción | app.js | app.js(helper) | — | — | — | — | sí | 4 Edición | Avanzado | Conectado pero no validado | app.js, app.js(helper) | Pendiente (D) |
