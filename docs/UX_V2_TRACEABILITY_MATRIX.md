# UX v2 — Matriz de trazabilidad de controles

Generada automáticamente desde `src/template.html` y los handlers JS (commit actual). 271 controles con id.
Estado de implementación v2: **Pendiente (Fase 3)** para todos. Test de regresión: se escribe al implementar cada paso; hoy no hay ninguno.
«Conexión» = el id aparece en el JS (handler o lectura). No prueba que la acción llegue a la generación; eso se verifica control por control en Fase 3.

## Controles por paso y modo

| Paso | Simple | Avanzado | Diagnóstico |
|---|---|---|---|
| 1 Proyecto | 1 | 7 | 12 |
| 2 Recorrido | 8 | 12 | 0 |
| 3 Entorno | 0 | 64 | 30 |
| 3 Entorno / Generar | 10 | 7 | 1 |
| 4 Edición | 0 | 64 | 2 |
| 4 Edición (visor 3D) | 21 | 4 | 0 |
| 5 Validación | 0 | 2 | 0 |
| 6 Exportación | 4 | 16 | 6 |

Los pasos con más de 12 controles en Simple tienen que bajar a Avanzado en el diseño (ver `UX_V2_DESIGN_SPEC.md`).

## Matriz completa

| ID | Nombre actual | Sección actual | Handler | Conexión | Paso v2 | Nombre v2 | Modo v2 | Estado v2 | Test |
|---|---|---|---|---|---|---|---|---|---|
| `q` | Buscar lugar o coordenadas (ej. Paso de Jama) | (encabezado) | app.js:615 | OK | 1 Proyecto | = | Simple | Pendiente | — |
| `closeViewer` | ← Mapa | (visor 3D) | app.js:6740 | OK | 4 Edición (visor 3D) | = | Simple | Pendiente | — |
| `drive` | ▶ Recorrer | (visor 3D) | app.js:6727 | OK | 4 Edición (visor 3D) | = | Simple | Pendiente | — |
| `editCurves` | ✏️ Editor | (visor 3D) | editor3d.js:809 | OK | 4 Edición (visor 3D) | = | Simple | Pendiente | — |
| `navLow` | 👁 Piso | (visor 3D) | editor3d.js:1259 | OK | 4 Edición (visor 3D) | = | Simple | Pendiente | — |
| `navTop` | ⬇ Arriba | (visor 3D) | editor3d.js:1258 | OK | 4 Edición (visor 3D) | = | Simple | Pendiente | — |
| `mapBtn` | 🗺 | (visor 3D) | editor3d.js:1248 | OK | 4 Edición (visor 3D) | = | Simple | Pendiente | — |
| `profBtn` | 📈 | (visor 3D) | editor3d.js:1249 | OK | 4 Edición (visor 3D) | = | Simple | Pendiente | — |
| `helpBtn` | ? | (visor 3D) | editor3d.js:1242 | OK | 4 Edición (visor 3D) | = | Simple | Pendiente | — |
| `cielo` | Cielo Nublado TdF · HDRI gris en capas Nublado claro · HDRI Nublado (d | (visor 3D) | app.js:6689 | OK | 4 Edición (visor 3D) | = | Simple | Pendiente | — |
| `pvQual` | Vista Rápida Media Final | (visor 3D) | app.js:6701 | OK | 4 Edición (visor 3D) | = | Simple | Pendiente | — |
| `dragR` | Alcance 15 m 30 m 50 m 100 m 200 m | (visor 3D) | editor3d.js:585 | OK | 4 Edición (visor 3D) | = | Simple | Pendiente | — |
| `edUndoB` | ↶ | (visor 3D) | editor3d.js:227 | OK | 4 Edición (visor 3D) | = | Simple | Pendiente | — |
| `edRedoB` | ↷ | (visor 3D) | editor3d.js:227 | OK | 4 Edición (visor 3D) | = | Simple | Pendiente | — |
| `edHistB` | Historial | (visor 3D) | editor3d.js:1236 | OK | 4 Edición (visor 3D) | = | Simple | Pendiente | — |
| `edCancel` | ✕ Cancelar | (visor 3D) | editor3d.js:228 | OK | 4 Edición (visor 3D) | = | Simple | Pendiente | — |
| `edOk` | ✓ OK | (visor 3D) | editor3d.js:228 | OK | 4 Edición (visor 3D) | = | Simple | Pendiente | — |
| `vhelpX` | ✕ | (visor 3D) | editor3d.js:1253 | OK | 4 Edición (visor 3D) | = | Avanzado (hoy oculto) | Pendiente | — |
| `vpMin` | ▾ | (visor 3D) | editor3d.js:1250 | OK | 4 Edición (visor 3D) | = | Avanzado (hoy oculto) | Pendiente | — |
| `navKm` | Ir al 0.00 km | (visor 3D) | app.js:1864 | OK | 4 Edición (visor 3D) | = | Simple | Pendiente | — |
| `modeSimple` | Simple | (visor 3D) | app.js:7066 | OK | 4 Edición (visor 3D) | = | Simple | Pendiente | — |
| `modeAdv` | Avanzado | (visor 3D) | app.js:7066 | OK | 4 Edición (visor 3D) | = | Simple | Pendiente | — |
| `recoverYes` | Recuperar | (visor 3D) | app.js:8116 | OK | 4 Edición (visor 3D) | = | Avanzado (hoy oculto) | Pendiente | — |
| `recoverNo` | Descartar | (visor 3D) | app.js:8117 | OK | 4 Edición (visor 3D) | = | Avanzado (hoy oculto) | Pendiente | — |
| `saveProj` | 💾 Guardar proyecto | (visor 3D) | app.js:8091 | OK | 4 Edición (visor 3D) | = | Simple | Pendiente | — |
| `openProj` | 📂 Abrir proyecto | (visor 3D) | app.js:8096 | OK | 4 Edición (visor 3D) | = | Simple | Pendiente | — |
| `reconName` | Nombre del proyecto | 0 · Proyecto de reconstrucción | app.js:7640 | OK | 1 Proyecto | = | Avanzado | Pendiente | — |
| `reconNew` | Nuevo proyecto | 0 · Proyecto de reconstrucción | app.js:7662 | OK | 1 Proyecto | = | Avanzado | Pendiente | — |
| `reconPilot` | Cargar piloto Aguas Blancas | 0 · Proyecto de reconstrucción | app.js:7670 | OK | 1 Proyecto | = | Diagnóstico | Pendiente | — |
| `reconElev` | Descargar elevación | 0 · Proyecto de reconstrucción | app.js:7680 | OK | 1 Proyecto | = | Avanzado | Pendiente | — |
| `reconPhotos` | Buscar fotos | 0 · Proyecto de reconstrucción | app.js:7693 | OK | 1 Proyecto | = | Diagnóstico | Pendiente | — |
| `reconValidate` | Validar tramo | 0 · Proyecto de reconstrucción | app.js:7706 | OK | 1 Proyecto | Revisar la pista | Avanzado | Pendiente | — |
| `reconTif` | 📐 Importar GeoTIFF al proyecto | 0 · Proyecto de reconstrucción | app.js:7800 | OK | 1 Proyecto | = | Diagnóstico | Pendiente | — |
| `reconTifCrs` | CRS alternativa | 0 · Proyecto de reconstrucción | app.js:7802 | OK | 1 Proyecto | = | Diagnóstico | Pendiente | — |
| `reconReviewer` | Revisado por | 0 · Proyecto de reconstrucción | app.js:7780 | OK | 1 Proyecto | = | Avanzado (hoy oculto) | Pendiente | — |
| `reconDerive` | Derivar materiales y vegetación | 0 · Proyecto de reconstrucción | app.js:7832 | OK | 1 Proyecto | = | Avanzado (hoy oculto) | Pendiente | — |
| `reconApplyEvidence` | Aplicar evidencia a la vista 3D | 0 · Proyecto de reconstrucción | app.js:7842 | OK | 1 Proyecto | = | Avanzado (hoy oculto) | Pendiente | — |
| `mlyToken` | Mapillary Client Token | 0 · Proyecto de reconstrucción | app.js:7549 | OK | 1 Proyecto | = | Diagnóstico | Pendiente | — |
| `reconMlyLicense` | Acepto los Mapillary Terms of Use para usar sus fotos como referencia | 0 · Proyecto de reconstrucción | app.js:7752 | OK | 1 Proyecto | = | Diagnóstico | Pendiente | — |
| `reconMlyStatus` | Estado Mapillary | 0 · Proyecto de reconstrucción | app.js:7874 | OK | 1 Proyecto | = | Diagnóstico | Pendiente | — |
| `reconMlySearch` | Buscar fotos cerca | 0 · Proyecto de reconstrucción | app.js:7880 | OK | 1 Proyecto | = | Diagnóstico | Pendiente | — |
| `reconOvTag` | Overpass: etiqueta highway natural landuse waterway | 0 · Proyecto de reconstrucción | app.js:7897 | OK | 1 Proyecto | = | Diagnóstico | Pendiente | — |
| `reconOvRadius` | Radio de búsqueda (m) | 0 · Proyecto de reconstrucción | app.js:7897 | OK | 1 Proyecto | = | Diagnóstico | Pendiente | — |
| `reconOverpass` | Consultar OpenStreetMap | 0 · Proyecto de reconstrucción | app.js:7893 | OK | 1 Proyecto | = | Diagnóstico | Pendiente | — |
| `reconDetect` | Detectar problemas | 0 · Proyecto de reconstrucción | app.js:8079 | OK | 1 Proyecto | = | Diagnóstico | Pendiente | — |
| `undo` | Deshacer punto | 1 · Trazado y mapa | app.js:89 | OK | 2 Recorrido | = | Simple | Pendiente | — |
| `clear` | Borrar todo | 1 · Trazado y mapa | app.js:100 | OK | 2 Recorrido | = | Simple | Pendiente | — |
| `traceMode` | Cómo marcar Calle por calle Línea libre Ruta automática | 1 · Trazado y mapa | app.js:77 | OK | 2 Recorrido | = | Avanzado | Pendiente | — |
| `stA` | Inicio: -54.6262612, -67.2421884 | 1 · Trazado y mapa | app.js:3554 | OK | 2 Recorrido | = | Avanzado | Pendiente | — |
| `stB` | Fin (opcional) | 1 · Trazado y mapa | app.js:3554 | OK | 2 Recorrido | = | Avanzado | Pendiente | — |
| `goStage` | Ir al tramo | 1 · Trazado y mapa | app.js:6886 | OK | 2 Recorrido | = | Avanzado | Pendiente | — |
| `avoidMain` | Evitar rutas principales | 1 · Trazado y mapa | app.js:3556 | OK | 2 Recorrido | = | Avanzado | Pendiente | — |
| `findAlt` | Buscar caminos reales | 1 · Trazado y mapa | app.js:8246 | OK | 2 Recorrido | = | Avanzado | Pendiente | — |
| `gpsRef` | 🧭 GPX / KML de referencia | 1 · Trazado y mapa | app.js:7012 | OK | 2 Recorrido | Agregar alturas de otro GPX | Simple | Pendiente | — |
| `gpsFile` |  | 1 · Trazado y mapa | app.js:7011 | OK | 2 Recorrido | = | Avanzado (hoy oculto) | Pendiente | — |
| `gpsRefClear` | ✕ | 1 · Trazado y mapa | app.js:7094 | OK | 2 Recorrido | = | Simple | Pendiente | — |
| `variante` | Variante de la pista 1 2 3 | 1 · Trazado y mapa | app.js:2717 | OK | 2 Recorrido | = | Simple | Pendiente | — |
| `closed` | Circuito cerrado | 1 · Trazado y mapa | app.js:114 | OK | 2 Recorrido | = | Avanzado | Pendiente | — |
| `loadNet` | Recargar calles de la vista | 1 · Trazado y mapa | app.js:110 | OK | 2 Recorrido | = | Avanzado | Pendiente | — |
| `freePts` | Puntos libres (tramo sin calle en el mapa) | 1 · Trazado y mapa | app.js:464 | OK | 2 Recorrido | = | Avanzado | Pendiente | — |
| `sideRoads` | Marcar caminos laterales | 1 · Trazado y mapa | app.js:537 | OK | 2 Recorrido | = | Avanzado | Pendiente | — |
| `clearSide` | Borrar laterales | 1 · Trazado y mapa | app.js:590 | OK | 2 Recorrido | = | Avanzado | Pendiente | — |
| `drawRect` | Dibujar zona | 1 · Trazado y mapa | app.js:593 | OK | 2 Recorrido | = | Simple | Pendiente | — |
| `loadWays` | Ver calles | 1 · Trazado y mapa | app.js:595 | OK | 2 Recorrido | = | Simple | Pendiente | — |
| `pickSpawn` | Marcar salida | 1 · Trazado y mapa | app.js:594 | OK | 2 Recorrido | = | Simple | Pendiente | — |
| `biome` | Bioma / región Automático (según el satélite del lugar) Patagonia bosq | 2 · Entorno y bioma | app.js:2725 | OK | 3 Entorno | Tipo de paisaje | Avanzado | Pendiente | — |
| `relief` | Relieve del piso (baches, surcos, morros) Liso Suave Real (según humed | 2 · Entorno y bioma | app.js:4343 | OK | 3 Entorno | Estado del camino | Avanzado | Pendiente | — |
| `wear` | Desgaste del camino (0 = nuevo · 2 = muy castigado) | 2 · Entorno y bioma | app.js:4367 | OK | 3 Entorno | Estado del camino | Avanzado | Pendiente | — |
| `geo_ondulacion_general` | Ondulación general | 2 · Entorno y bioma | — | SIN HANDLER (revisar) | 3 Entorno | = | Diagnóstico | Pendiente | — |
| `geo_ondulacion_longitudinal` | Ondulación longitudinal | 2 · Entorno y bioma | — | SIN HANDLER (revisar) | 3 Entorno | = | Diagnóstico | Pendiente | — |
| `geo_roderas` | Roderas (huellas hundidas) | 2 · Entorno y bioma | — | SIN HANDLER (revisar) | 3 Entorno | = | Diagnóstico | Pendiente | — |
| `geo_lomo_central` | Lomo central | 2 · Entorno y bioma | — | SIN HANDLER (revisar) | 3 Entorno | = | Diagnóstico | Pendiente | — |
| `geo_cordones` | Cordones de ripio | 2 · Entorno y bioma | — | SIN HANDLER (revisar) | 3 Entorno | = | Diagnóstico | Pendiente | — |
| `geo_serrucho` | Serrucho (calaminas) | 2 · Entorno y bioma | — | SIN HANDLER (revisar) | 3 Entorno | = | Diagnóstico | Pendiente | — |
| `geo_baches` | Baches (húmedo) | 2 · Entorno y bioma | — | SIN HANDLER (revisar) | 3 Entorno | = | Diagnóstico | Pendiente | — |
| `geo_baches_sueltos` | Baches sueltos | 2 · Entorno y bioma | — | SIN HANDLER (revisar) | 3 Entorno | = | Diagnóstico | Pendiente | — |
| `geo_pozos_hondos` | Pozos hondos | 2 · Entorno y bioma | app.js:6033 | OK | 3 Entorno | Pozos y baches | Diagnóstico | Pendiente | — |
| `geo_montoncitos` | Montoncitos | 2 · Entorno y bioma | — | SIN HANDLER (revisar) | 3 Entorno | = | Diagnóstico | Pendiente | — |
| `geo_erosion` | Surcos de erosión | 2 · Entorno y bioma | — | SIN HANDLER (revisar) | 3 Entorno | = | Diagnóstico | Pendiente | — |
| `geo_surcos_agua` | Surcos de agua | 2 · Entorno y bioma | — | SIN HANDLER (revisar) | 3 Entorno | = | Diagnóstico | Pendiente | — |
| `geo_morros` | Morros | 2 · Entorno y bioma | — | SIN HANDLER (revisar) | 3 Entorno | = | Diagnóstico | Pendiente | — |
| `geo_deformaciones_locales` | Deformaciones locales (grava) | 2 · Entorno y bioma | — | SIN HANDLER (revisar) | 3 Entorno | = | Diagnóstico | Pendiente | — |
| `geo_cunetas` | Cunetas (profundidad automática) | 2 · Entorno y bioma | — | SIN HANDLER (revisar) | 3 Entorno | = | Diagnóstico | Pendiente | — |
| `geo_serrucho_zonas` | Serrucho en zonas al azar | 2 · Entorno y bioma | — | SIN HANDLER (revisar) | 3 Entorno | = | Diagnóstico | Pendiente | — |
| `geo_cunetas_v5` | Cuneta con caída suave (fotos) | 2 · Entorno y bioma | — | SIN HANDLER (revisar) | 3 Entorno | = | Diagnóstico | Pendiente | — |
| `geo_taludes` | Taludes (encajonado / terraplén) | 2 · Entorno y bioma | — | SIN HANDLER (revisar) | 3 Entorno | = | Diagnóstico | Pendiente | — |
| `geo_terreno` | Terreno: suavizado y microrrelieve | 2 · Entorno y bioma | — | SIN HANDLER (revisar) | 3 Entorno | = | Diagnóstico | Pendiente | — |
| `geo_curvas` | Curvas: banco de ripio y huellas adentro | 2 · Entorno y bioma | — | SIN HANDLER (revisar) | 3 Entorno | = | Diagnóstico | Pendiente | — |
| `traffic` | Tránsito Poco (camino rural) Normal Camiones / mucho tránsito | 2 · Entorno y bioma | app.js:4367 | OK | 3 Entorno | Estado del camino | Avanzado | Pendiente | — |
| `stones` | Piedras en el ripio (0 = sin · 1 = normal · 2 = muchas) | 2 · Entorno y bioma | app.js:3680 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `wearSeed` | Semilla del desgaste (mismo número = mismos baches) | 2 · Entorno y bioma | app.js:2718 | OK | 3 Entorno | Semilla del proyecto (Diagnóstico: por sistema) | Diagnóstico | Pendiente | — |
| `veg` | Vegetación y suelos reales | 2 · Entorno y bioma | app.js:2642 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `snow` | Nieve | 2 · Entorno y bioma | app.js:1377 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `snowAlt` | Nieve desde (m s.n.m.) | 2 · Entorno y bioma | app.js:2641 | OK | 3 Entorno | = | Avanzado (hoy oculto) | Pendiente | — |
| `snowRoad` | Nieve también en el camino | 2 · Entorno y bioma | app.js:2641 | OK | 3 Entorno | = | Avanzado (hoy oculto) | Pendiente | — |
| `autoWidth` | Ancho automático (satélite) | 2 · Entorno y bioma | app.js:2639 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `width` | Ancho fijo / por defecto (m) | 2 · Entorno y bioma | app.js:2637 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `autobank` | Peralte en curvas, máximo (°) | 2 · Entorno y bioma | app.js:2640 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `hsmooth` | Suavizado de subidas y bajadas (m) | 2 · Entorno y bioma | app.js:2638 | OK | 3 Entorno | Perfil del camino: suavizado | Avanzado | Pendiente | — |
| `gpsAlt` | Altura del camino desde el GPS (si hay) | 2 · Entorno y bioma | app.js:2639 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `edgeFix` | Terreno de los costados según la altura real | 2 · Entorno y bioma | app.js:2639 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `ditch` | Cunetas Sin cunetas Automática (según la ladera) Ambos lados | 2 · Entorno y bioma | app.js:1349 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `cunVar` | Forma de la cuneta Automática (sorteo por tramos) A · con cordón A cor | 2 · Entorno y bioma | app.js:5039 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `access` | Accesos y entradas laterales (cortan la cuneta) | 2 · Entorno y bioma | app.js:5040 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `surface` | Superficie Automática (mapa + satélite) Asfalto Tierra / ripio | 2 · Entorno y bioma | app.js:2637 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `clay` | Tierra en el ripio (arcilla) Automático (por tramo) Poco (ripio suelto | 2 · Entorno y bioma | app.js:1939 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `lines` | Líneas pintadas | 2 · Entorno y bioma | app.js:2638 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `rocks` | Piedras al costado Ninguna Pocas Según el terreno Muchas | 2 · Entorno y bioma | app.js:2646 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `forest` | Tipo de bosque Automático (según altura) De hoja (lenga, ñire, eucalip | 2 · Entorno y bioma | app.js:312 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `season` | Época del año Primavera (brotes verde claro) Verano (con hojas) Otoño  | 2 · Entorno y bioma | app.js:983 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `density` | Densidad de árboles Sin árboles (estepa) Baja Media Alta | 2 · Entorno y bioma | app.js:2642 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `treeClear` | Árboles desde el borde (m) | 2 · Entorno y bioma | app.js:2643 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `treeHit` | Árboles con choque | 2 · Entorno y bioma | app.js:2642 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `treeLean` | Árboles inclinados por el viento No Poco Normal (viento del oeste, com | 2 · Entorno y bioma | app.js:2644 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `castor` | Bosque afectado por castores No Moderado (solo junto al agua) Fuerte | 2 · Entorno y bioma | app.js:2645 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `usnea` | Barba de viejo en las ramas Sin Normal Mucha | 2 · Entorno y bioma | app.js:2644 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `photoTrees` | Árboles de fotos (experimental) | 2 · Entorno y bioma | app.js:1727 | OK | 3 Entorno | = | Diagnóstico | Pendiente | — |
| `grassType` | Pasto Automático según la zona (satélite) Verde Seco (patagónico) | 2 · Entorno y bioma | app.js:929 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `pisoPreset` | Preset de piso Automático (según la zona) Ripio – Río Grande (Tierra d | 2 · Entorno y bioma | app.js:2703 | OK | 3 Entorno | Piso medido de la zona | Avanzado | Pendiente | — |
| `gravelStyle` | Tipo de ripio Automático según la zona (satélite) Bosque (marrón, con  | 2 · Entorno y bioma | app.js:1980 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `autoObj` | Objetos automáticos (carteles, troncos, alambrados) | 2 · Entorno y bioma | app.js:2651 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `objects` | Objetos reales (casas, alambrados, tranqueras) | 2 · Entorno y bioma | app.js:2639 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `water` | Ríos, arroyos y puentes | 2 · Entorno y bioma | app.js:304 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `bridgeRamp` | Rampas de los puentes Sin desnivel Suave (1 m) Empinada (2 m) Muy empi | 2 · Entorno y bioma | app.js:2639 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `fences` | Alambrados Automático (campo/estepa, no en bosque) En todo el tramo Si | 2 · Entorno y bioma | app.js:2639 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `envBosque` | Tipo de bosque Renoval (matas de lenga) Adulto (lengas grandes) Mixto  | 2 · Entorno y bioma | entorno_ui.js:38 | OK | 3 Entorno | = | Avanzado (hoy oculto) | Pendiente | — |
| `envDens` | Densidad del bosque | 2 · Entorno y bioma | entorno_ui.js:38 | OK | 3 Entorno | = | Avanzado (hoy oculto) | Pendiente | — |
| `envSecas` | % de secas | 2 · Entorno y bioma | entorno_ui.js:38 | OK | 3 Entorno | = | Avanzado (hoy oculto) | Pendiente | — |
| `envCaidos` | % de caídos | 2 · Entorno y bioma | entorno_ui.js:38 | OK | 3 Entorno | = | Avanzado (hoy oculto) | Pendiente | — |
| `envRamas` | Ramas sobre el camino (sin colisión) | 2 · Entorno y bioma | entorno_ui.js:39 | OK | 3 Entorno | = | Avanzado (hoy oculto) | Pendiente | — |
| `envRamasN` | Ramas por árbol del borde (máx.) 0 (sin ramas) Hasta 1 Hasta 2 Hasta 3 | 2 · Entorno y bioma | entorno_ui.js:39 | OK | 3 Entorno | = | Avanzado (hoy oculto) | Pendiente | — |
| `envRocasDens` | Piedras: densidad | 2 · Entorno y bioma | entorno_ui.js:39 | OK | 3 Entorno | = | Avanzado (hoy oculto) | Pendiente | — |
| `cordon_piedras` | Piedras del cordón (por metro) 1.2 | 2 · Entorno y bioma | app.js:4281 | OK | 3 Entorno | = | Avanzado (hoy oculto) | Pendiente | — |
| `envP1` | P1 bloque anguloso (%) | 2 · Entorno y bioma | — | SIN HANDLER (revisar) | 3 Entorno | = | Avanzado (hoy oculto) | Pendiente | — |
| `envP2` | P2 canto redondeado (%) | 2 · Entorno y bioma | — | SIN HANDLER (revisar) | 3 Entorno | = | Avanzado (hoy oculto) | Pendiente | — |
| `envP3` | P3 laja plana (%) | 2 · Entorno y bioma | — | SIN HANDLER (revisar) | 3 Entorno | = | Avanzado (hoy oculto) | Pendiente | — |
| `envP4` | P4 piedra partida (%) | 2 · Entorno y bioma | — | SIN HANDLER (revisar) | 3 Entorno | = | Avanzado (hoy oculto) | Pendiente | — |
| `envP5` | P5 piedrita (%) | 2 · Entorno y bioma | — | SIN HANDLER (revisar) | 3 Entorno | = | Avanzado (hoy oculto) | Pendiente | — |
| `envMezclaRec` | Mezcla recomendada | 2 · Entorno y bioma | entorno_ui.js:160 | OK | 3 Entorno | = | Avanzado (hoy oculto) | Pendiente | — |
| `envCordAlto` | Cordón: alto (m) | 2 · Entorno y bioma | entorno_ui.js:40 | OK | 3 Entorno | = | Avanzado (hoy oculto) | Pendiente | — |
| `envCordBase` | Cordón: base (m) | 2 · Entorno y bioma | entorno_ui.js:40 | OK | 3 Entorno | = | Avanzado (hoy oculto) | Pendiente | — |
| `envCordCortes` | % de cortes del cordón | 2 · Entorno y bioma | entorno_ui.js:40 | OK | 3 Entorno | = | Avanzado (hoy oculto) | Pendiente | — |
| `bordeSeed` | Semilla de bordes (variantes de cuneta) | 2 · Entorno y bioma | app.js:2718 | OK | 3 Entorno | Semilla del proyecto (Diagnóstico: por sistema) | Diagnóstico | Pendiente | — |
| `bordeOtra` | Otra variante | 2 · Entorno y bioma | app.js:4277 | OK | 3 Entorno | = | Avanzado (hoy oculto) | Pendiente | — |
| `envSem` | Semilla del entorno 🎲 | 2 · Entorno y bioma | app.js:2718 | OK | 3 Entorno | Semilla del proyecto (Diagnóstico: por sistema) | Diagnóstico | Pendiente | — |
| `envSemRnd` | Semilla del entorno 🎲 | 2 · Entorno y bioma | entorno_ui.js:161 | OK | 3 Entorno | Semilla del proyecto (Diagnóstico: por sistema) | Diagnóstico | Pendiente | — |
| `envPreview` | Vista previa ligera | 2 · Entorno y bioma | entorno_ui.js:162 | OK | 3 Entorno | = | Avanzado (hoy oculto) | Pendiente | — |
| `photoMat` | Usar materiales de fotos reales Automático (tramos de Aguas Blancas) S | 2 · Entorno y bioma | app.js:4539 | OK | 3 Entorno | = | Diagnóstico | Pendiente | — |
| `roadTex` | Textura continua del camino | 2 · Entorno y bioma | app.js:2639 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `packFiles` | Elegir archivos | 2 · Entorno y bioma | app.js:2621 | OK | 3 Entorno | = | Diagnóstico | Pendiente | — |
| `packDir` | Elegir carpeta | 2 · Entorno y bioma | app.js:2626 | OK | 3 Entorno | = | Diagnóstico | Pendiente | — |
| `packClear` | Quitar todas | 2 · Entorno y bioma | app.js:2628 | OK | 3 Entorno | = | Diagnóstico | Pendiente | — |
| `packOn` | Usar el pack | 2 · Entorno y bioma | app.js:2575 | OK | 3 Entorno | = | Diagnóstico | Pendiente | — |
| `rgSect` | 0,545 E
0,996 E
2,148 O
2,568 O | 2 · Entorno y bioma | app.js:2317 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `rgTrans` | Largo de la transición (m; 0 = todo el tramo sin datos) | 2 · Entorno y bioma | app.js:2317 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `rgStones` | Piedras sueltas extra del este (por m²) | 2 · Entorno y bioma | app.js:2317 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `rgTracks` | Intensidad de las huellas | 2 · Entorno y bioma | app.js:2317 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `demSrc` | Elevación base Copernicus GLO-30 (si no hay, Terrarium) Terrarium (SRT | 2 · Entorno y bioma | app.js:683 | OK | 3 Entorno | = | Avanzado (hoy oculto) | Pendiente | — |
| `demFile` | 📐 Importar elevación (GeoTIFF: MDE-Ar del IGN, LiDAR…) | 2 · Entorno y bioma | app.js:8247 | OK | 3 Entorno | = | Avanzado | Pendiente | — |
| `tname` | Nombre de la pista | 3 · Generación y exportación | app.js:2637 | OK | 6 Exportación | = | Simple | Pendiente | — |
| `gen` | Generar pista | 3 · Generación y exportación | app.js:2656 | OK | 3 Entorno / Generar | = | Simple | Pendiente | — |
| `resetDefaults` | Volver a los valores por defecto | 3 · Generación y exportación | — | SIN HANDLER (revisar) | 3 Entorno / Generar | = | Avanzado | Pendiente | — |
| `valBtn` | Validar contra los datos | 3 · Generación y exportación | app.js:2711 | OK | 5 Validación | Revisar la pista | Avanzado | Pendiente | — |
| `valOk` | Revisé las zonas y apruebo el tramo | 3 · Generación y exportación | app.js:5455 | OK | 5 Validación | = | Avanzado | Pendiente | — |
| `zipBtn` | Preparar descarga (ZIP) | 3 · Generación y exportación | app.js:5356 | OK | 6 Exportación | = | Avanzado (hoy oculto) | Pendiente | — |
| `exportResumeZip` | Reanudar ZIP desde checkpoint | 3 · Generación y exportación | app.js:5524 | OK | 6 Exportación | = | Diagnóstico | Pendiente | — |
| `exportSaveKn5` | Guardar KN5 del checkpoint | 3 · Generación y exportación | app.js:5530 | OK | 6 Exportación | = | Diagnóstico | Pendiente | — |
| `exportClearCheckpoint` | Descartar checkpoint | 3 · Generación y exportación | app.js:5531 | OK | 6 Exportación | = | Diagnóstico | Pendiente | — |
| `openViewer` | Ver en 3D | 3 · Generación y exportación | app.js:2711 | OK | 3 Entorno / Generar | = | Simple | Pendiente | — |
| `pozos` | Pozos en la ruta Ninguno Pocos Normal Muchos | 3 · Generación y exportación | app.js:4358 | OK | 3 Entorno / Generar | Pozos y baches | Simple | Pendiente | — |
| `paisaje` | Región Como el satélite (sin agregar) Estepa (Río Grande): lomas bajas | 3 · Generación y exportación | app.js:5811 | OK | 6 Exportación | = | Simple | Pendiente | — |
| `suavizado` | Suavizado de cunetas % | 3 · Generación y exportación | app.js:5039 | OK | 3 Entorno / Generar | = | Simple | Pendiente | — |
| `paisajeK` | Intensidad | 3 · Generación y exportación | app.js:5811 | OK | 6 Exportación | = | Simple | Pendiente | — |
| `paisajeSeed` | Semilla | 3 · Generación y exportación | app.js:5811 | OK | 6 Exportación | Semilla del proyecto (Diagnóstico: por sistema) | Diagnóstico | Pendiente | — |
| `agua_clima` | Clima Seco (sin charcos) Húmedo Lluvia Después de la lluvia | 3 · Generación y exportación | agua.js:14 | OK | 3 Entorno / Generar | Condición del día | Simple | Pendiente | — |
| `agua_dens` | Cantidad de charcos | 3 · Generación y exportación | agua.js:15 | OK | 3 Entorno / Generar | = | Simple | Pendiente | — |
| `agua_tam` | Tamaño | 3 · Generación y exportación | agua.js:15 | OK | 3 Entorno / Generar | = | Simple | Pendiente | — |
| `agua_seed` | Semilla | 3 · Generación y exportación | agua.js:15 | OK | 3 Entorno / Generar | Semilla del proyecto (Diagnóstico: por sistema) | Diagnóstico | Pendiente | — |
| `agua_cun` | en cunetas | 3 · Generación y exportación | agua.js:15 | OK | 3 Entorno / Generar | = | Simple | Pendiente | — |
| `agua_hue` | en huellas | 3 · Generación y exportación | agua.js:15 | OK | 3 Entorno / Generar | = | Simple | Pendiente | — |
| `agua_dep` | en pozos | 3 · Generación y exportación | agua.js:15 | OK | 3 Entorno / Generar | Pozos y baches | Simple | Pendiente | — |
| `withRBRs` | También para Richard Burns Rally | 3 · Generación y exportación | app.js:7069 | OK | 6 Exportación | = | Simple | Pendiente | — |
| `rallyZones` | Largada, llegada y controles (pancartas y reloj) | 3 · Generación y exportación | app.js:2639 | OK | 3 Entorno / Generar | = | Avanzado | Pendiente | — |
| `layouts` | Layouts ida y vuelta | 3 · Generación y exportación | app.js:6360 | OK | 6 Exportación | = | Avanzado | Pendiente | — |
| `aiRacing` | IA con trazada de carrera | 3 · Generación y exportación | app.js:6200 | OK | 6 Exportación | = | Avanzado | Pendiente | — |
| `pits` | Lugares de salida | 3 · Generación y exportación | app.js:2639 | OK | 6 Exportación | = | Avanzado | Pendiente | — |
| `mlDetail` | Detalle fino de cerca (shader multicapa) | 3 · Generación y exportación | app.js:2387 | OK | 6 Exportación | = | Diagnóstico | Pendiente | — |
| `invertSpawn` | Invertir dirección de salida | 3 · Generación y exportación | app.js:6368 | OK | 6 Exportación | = | Avanzado | Pendiente | — |
| `withSrc` | Incluir archivos fuente (OBJ) | 3 · Generación y exportación | app.js:6330 | OK | 3 Entorno / Generar | = | Avanzado | Pendiente | — |
| `withRBR` | Incluir paquete para Richard Burns Rally | 3 · Generación y exportación | app.js:6345 | OK | 6 Exportación | = | Avanzado | Pendiente | — |
| `res` | Resolución del terreno (m) 2 3 4 6 8 12 | 3 · Generación y exportación | app.js:2638 | OK | 3 Entorno / Generar | = | Avanzado | Pendiente | — |
| `zoom` | Detalle de elevación Bajo Medio Alto Máximo | 3 · Generación y exportación | app.js:2639 | OK | 3 Entorno / Generar | = | Avanzado | Pendiente | — |
| `autoMargin` | Terreno automático (menos en bosque) | 3 · Generación y exportación | app.js:2646 | OK | 3 Entorno / Generar | = | Avanzado | Pendiente | — |
| `margin` | Terreno a cada lado (m) | 3 · Generación y exportación | app.js:2638 | OK | 3 Entorno / Generar | = | Avanzado | Pendiente | — |
| `rpDestino` | Assetto Corsa (ZIP) Richard Burns Rally | Luz y color (perfil segun destino) | render_profiles.js:415 | OK | 6 Exportación | = | Avanzado | Pendiente | — |
| `rpGlobalBrightness` |  | Luz y color (perfil segun destino) | — | SIN HANDLER (revisar) | 6 Exportación | = | Avanzado | Pendiente | — |
| `rpGlobalContrast` |  | Luz y color (perfil segun destino) | — | SIN HANDLER (revisar) | 6 Exportación | = | Avanzado | Pendiente | — |
| `rpGlobalSaturation` |  | Luz y color (perfil segun destino) | — | SIN HANDLER (revisar) | 6 Exportación | = | Avanzado | Pendiente | — |
| `rpGlobalWarmth` |  | Luz y color (perfil segun destino) | — | SIN HANDLER (revisar) | 6 Exportación | = | Avanzado | Pendiente | — |
| `rpClase` | Clase calzada banquina cordon cuneta talud pasto campo_lejano objeto_m | Luz y color (perfil segun destino) | render_profiles.js:427 | OK | 6 Exportación | = | Avanzado | Pendiente | — |
| `rpClassBrightness` |  | Luz y color (perfil segun destino) | — | SIN HANDLER (revisar) | 6 Exportación | = | Avanzado | Pendiente | — |
| `rpClassContrast` |  | Luz y color (perfil segun destino) | — | SIN HANDLER (revisar) | 6 Exportación | = | Avanzado | Pendiente | — |
| `rpClassTint` |  | Luz y color (perfil segun destino) | — | SIN HANDLER (revisar) | 6 Exportación | = | Avanzado | Pendiente | — |
| `rpUpdateLight` | Actualizar solo luz (AC) | Luz y color (perfil segun destino) | render_profiles.js:442 | OK | 6 Exportación | = | Diagnóstico | Pendiente | — |
| `rpRestore` | Restaurar perfil | Luz y color (perfil segun destino) | render_profiles.js:458 | OK | 6 Exportación | = | Avanzado | Pendiente | — |
| `edUndo2` | ↶ | 4 · Editar el camino | editor3d.js:231 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `edRedo2` | ↷ | 4 · Editar el camino | editor3d.js:231 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `edCancel2` | Cancelar | 4 · Editar el camino | editor3d.js:231 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `edOk2` | OK | 4 · Editar el camino | editor3d.js:231 | OK | 4 Edición | = | Diagnóstico | Pendiente | — |
| `viewSel` | Ver selección en 3D | 4 · Editar el camino | app.js:2711 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `dh` | metros (negativo = bajar) | 4 · Editar el camino | app.js:5660 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `tRaise` | Subir / bajar | 4 · Editar el camino | app.js:5660 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `tSmooth` | Suavizar | 4 · Editar el camino | app.js:5661 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `flatRef` | a la altura inicial a la altura final al promedio a una altura (m s.n. | 4 · Editar el camino | app.js:5662 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `flatH` | m | 4 · Editar el camino | app.js:5662 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `flatK` | intensidad % | 4 · Editar el camino | app.js:5662 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `tFlat` | Aplanar | 4 · Editar el camino | app.js:5662 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `gradeV` |  | 4 · Editar el camino | app.js:5663 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `gradeMode` | % m de desnivel | 4 · Editar el camino | app.js:5663 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `tUp` | Subida constante | 4 · Editar el camino | app.js:5665 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `tDown` | Bajada constante | 4 · Editar el camino | app.js:5666 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `flatF` | metros de transición a cada lado | 4 · Editar el camino | app.js:5662 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `fh` | altura en metros | 4 · Editar el camino | app.js:5667 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `tBump` | Lomada | 4 · Editar el camino | app.js:5667 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `tJump` | Salto | 4 · Editar el camino | app.js:5668 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `tPot` | Bache | 4 · Editar el camino | app.js:5669 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `ew` | metros | 4 · Editar el camino | app.js:5701 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `tWidth` | Aplicar ancho | 4 · Editar el camino | app.js:5701 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `spRoad` | camino sin cambiar | 4 · Editar el camino | app.js:5688 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `spCun` | cuneta igual al camino cuneta de tierra cuneta con pasto cuneta con pi | 4 · Editar el camino | app.js:5689 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `spSide` | los dos lados izquierda derecha | 4 · Editar el camino | app.js:5689 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `tPiso` | Aplicar al tramo | 4 · Editar el camino | app.js:5688 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `eb` | grados; negativo = en contra | 4 · Editar el camino | app.js:5702 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `tBank` | Aplicar peralte | 4 · Editar el camino | app.js:5702 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `surfKey` |  | 4 · Editar el camino | app.js:826 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `tSurf` | Aplicar | 4 · Editar el camino | app.js:5708 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `floorType` | Pedregoso (piedras grandes) Ripio suelto | 4 · Editar el camino | app.js:5704 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `floorLen` | largo de cada transición (m, PROVISIONAL) | 4 · Editar el camino | app.js:5703 | OK | 4 Edición | = | Diagnóstico | Pendiente | — |
| `floorIrr` | irregularidad del borde de la transición (0 = recto, 1 = muy | 4 · Editar el camino | app.js:5703 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `tFloor` | Aplicar al tramo | 4 · Editar el camino | app.js:5703 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `tFloorMove` | Mover el elegido | 4 · Editar el camino | app.js:5705 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `tFloorMap` | Mapa de pisos | 4 · Editar el camino | app.js:5707 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `secSide` | ambos lados izquierda derecha | Sección transversal | app.js:5672 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `secDitch` | automática sin cuneta profundidad → | Sección transversal | app.js:5671 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `secD` | profundidad de la cuneta (m) | Sección transversal | app.js:5672 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `secW` | ancho × | Sección transversal | app.js:5672 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `secB` | banquina m | Sección transversal | app.js:5672 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `secE` | erosión × | Sección transversal | app.js:5672 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `secS` | suavizado % | Sección transversal | app.js:5672 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `secH` | alto talud m | Sección transversal | app.js:5672 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `secT` | talud H:V | Sección transversal | app.js:5672 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `tSec` | Aplicar al tramo | Sección transversal | app.js:5671 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `estrTipo` | Puente Túnel | Sección transversal | app.js:5684 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `estrProf` | Puente: cuánto se cava el terreno debajo (m) | Sección transversal | app.js:5684 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `tEstr` | Aplicar al tramo | Sección transversal | app.js:5683 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `barrTipo` | Guardarraíl Muro de hormigón Alambrado Quitar | Sección transversal | app.js:5690 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `barrSide` | ambos lados izquierda derecha | Sección transversal | app.js:5690 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `tBarr` | Aplicar al tramo | Sección transversal | app.js:5690 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `segPasto` | auto con pasto sin pasto | Sección transversal | app.js:5692 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `segDens` | densidad × | Sección transversal | app.js:5692 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `segAlt` | altura m | Sección transversal | app.js:5692 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `tSeg` | Aplicar al tramo | Sección transversal | app.js:5691 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `segForma` | forma auto A · con cordón A · cordón con cortes B · honda B · suave C  | Sección transversal | app.js:5680 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `segMorro` | morro auto tierra sola con piedras al azar | Sección transversal | app.js:5680 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `segPied` | piedras × | Sección transversal | app.js:5679 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `tSegC` | Aplicar al tramo | Sección transversal | app.js:5679 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `tLockDato` | Al dato medido | Sección transversal | app.js:5699 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `tLockNow` | A la altura actual | Sección transversal | app.js:5700 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `showGrip` | Mostrar mapa de agarre en el mapa | Agarre | app.js:5597 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `tApply` | Aplicar ajustes de arriba | Cambios ( 0 ) | app.js:5710 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
| `tClearEd` | Borrar todos los cambios | Cambios ( 0 ) | app.js:5709 | OK | 4 Edición | = | Avanzado (hoy oculto) | Pendiente | — |
