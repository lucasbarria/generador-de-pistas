# M6 — Informe final (borrador de la integración de UI, 16/12/2026)

Rama `m6-importacion`, sobre `origin/main` a9fba94. Solo commits de M6. Sin push.

## 1. Qué se entregó

| Parte | Archivos | Estado |
|---|---|---|
| Lector y escritor KN5 seguros | `src/kn5_lector.js`, `src/kn5_escritor.js` | Hecho (M6-A) |
| Proyecto intermedio, importador modos A/B, eje, clasificador | `src/m6_proyecto.js`, `m6_importador.js`, `m6_eje.js`, `m6_clasificador.js` | Hecho (M6-B1/B3) |
| Edición local con vista previa y deshacer/rehacer | `src/m6_edicion.js` | Mínimo hecho (M6-D) |
| Exportación por injerto y verificación | `src/m6_exportar.js` | Hecho (M6-F) |
| `.rallyproject` | `src/m6_rallyproject.js` | Hecho (M6-E) |
| **Integración de UI** | `src/m6_ui.js`, `src/m6_pistajson.js`, `build.py`, `src/template.html` | **Hecho (esta entrega)** |

## 2. La interfaz «Pistas existentes»

**Entrada.** Una sección en el panel del generador tiene dos botones: «Importar con proyecto original» y «Importar solamente KN5». Cada uno abre el asistente y el selector de archivos.

- La carpeta se elige con un input `webkitdirectory`, y también se pueden elegir varios archivos.
- La sección tiene la clase `v2keep`, así que se ve también con `?ui=v2`.
- El asistente es una capa aparte, fuera de `<aside>`: sus controles no entran en `projectState()` ni en la huella de UI_V2.

**Pasos** (todos los controles están conectados a una operación real):

1. **Importar.** Carpeta, varios archivos, solo KN5, o abrir un `.rallyproject` aportando el KN5 si no viene incluido.
2. **Analizar.**
   - Progreso real de lectura y verificación cancelable del KN5 (`leerAsync` + `AbortController`); después, inventario y clasificación.
   - Explica el modo detectado y si coincide con la entrada elegida.
   - Muestra lo encontrado: surfaces.ini, models.ini, ext_config, Lua (desactivados), texturas, KN5 adicionales y rutas rechazadas.
   - En modo avanzado se puede elegir otro KN5 principal.
3. **Revisar.** Lista por categoría con confianza media. Se puede elegir o resaltar una categoría. Informe de recuperabilidad con nivel, confianza y qué falta.
4. **Corregir.** Lista de objetos dudosos (sin identificar o con confianza < 50 %) y motivos en modo avanzado. «Asignar a la selección» llama a `cambiarCategoria`; la corrección queda como manual.
5. **Editar.**
   - Selección: por clic, por lista, por sector o por tramo [d0, d1] sobre el eje.
   - Forma: elevar, bajar, profundizar cuneta (U/V) o peralte, con transición. Hay vista previa en celeste en el visor, objetos afectados y excluidos, y aviso de sectores vecinos y escalones.
   - Apariencia: material, textura o textura nueva del usuario.
   - Física: asignar una KEY y, en modo avanzado, editar FRICTION y DAMPING. Si la KEY es compartida, se crea una KEY nueva.
   - Historial, más deshacer y rehacer (botones o Ctrl+Z / Ctrl+Y).
6. **Comparar.** Tabla de cambios. Botones «Ver el original» y «Pintar los cambios».
7. **Validar.** Pide un nombre nuevo, validado en vivo. Opciones avanzadas: embeber las texturas externas e incluir ext_config o Lua. El informe muestra bloqueantes, faltantes, avisos y cuántas mallas quedaron idénticas o modificadas.
8. **Exportar.** ZIP con el KN5 nuevo, surfaces.ini, models.ini y `m6_informe_validacion.txt/.json` (marcado «estática, no probado en AC»). Si hay problemas, exportar requiere confirmación explícita. El `.rallyproject` incluye el KN5 y los originales solo con la casilla de redistribución marcada.

**Modos.** El modo simple oculta lo técnico: valores de surfaces.ini, transición, perfil de cuneta, mapa de material, opciones de exportación y motivos de la clasificación. Arranca según el modo Simple o Avanzado del generador.

**Visor 3D.**

- Usa el mismo three.js r128 y OrbitControls que la vista 3D de la app, con una escena propia que se crea al importar y se libera al cerrar. No hay un segundo motor.
- Carga diferida: primero el camino, en tandas, y las mallas invisibles solo si se piden.
- Herramientas:
  - clic para elegir (con Ctrl o Shift suma a la selección);
  - ocultar, aislar y mostrar todo;
  - alambre;
  - color por categoría, material o cambios;
  - resaltar una categoría;
  - eje y tramo dibujados;
  - sección transversal en un punto del eje.

**Modo A con `.pista.json` real** (`m6_pistajson.js`). El eje en metros se calcula con la proyección de app.js: el recorrido `pick.path` pasa por `keyLL`, el origen va al centro de la caja del recorrido y se aplica `Core.makeProj`. Se agrega como `eje_local_m` a una copia del JSON, sin tocar el archivo del usuario.

## 3. Pruebas

**Validación estática vs. prueba en Assetto Corsa.** Todo lo de abajo es estático: código ejecutado sobre fixtures propias, el KN5 exportado releído y `tools/kn5_preflight.py`. **Nada se probó en Assetto Corsa.** Esa prueba la tiene que hacer Lucas con una pista propia (no Parque Nacional).

- `tests/m6_pistajson_modoA.test.js` (3, Node).
- `tests/m6_ui_chrome.test.js` (2, Chrome headless). Recorre todo el flujo por la interfaz con f09 (modo B) y con la carpeta f10 (modo A). Ver `PLAN_DE_TESTS.md`.
- Capturas del flujo en `evidencias/m6/ui/` (8 JPEG, unos 450 KB en total).
- `tests/m6_clasificacion_cierre.test.js` (5, Node) y `tests/m6_ui_cierre_chrome.test.js` (1, Chrome): corrección manual, reglas de pistas de AC y cancelación (ver §3.2).
- Suite completa (cierre M6): `node --test tests/*.test.js` **475 pass / 0 fail / 5 skip / 6 todo** (antes 469). pytest **95 pass / 2 skip**. Siguen pasando los tests de seguridad del `.rallyproject` (historial con `__proto__` y HTML escapado) y la prueba fundamental en modos A y B.

### 3.1 Prueba con KN5 reales de terceros (16/12)

Detalle en `evidencias/m6/prueba_kn5_reales.md`. Ahí hay solo métricas: los archivos tienen copyright y no están en el repo.

- **Lector.** `drift` de Kunos (v6, 179,5 MB, 308 mallas, 1,2 M de triángulos) y `obj2` y `aero` de un mod (v5, 48 y 66 MB) se leen sin errores en 70 a 110 ms.
- **Ida y vuelta.** Lector → escritor da un archivo **byte-idéntico** en los tres.
- **Modo B en `drift`.** Eje inferido con confianza 0,45 (es una explanada de drift, no un camino) y 137 de 308 objetos «desconocido».
- **Prueba fundamental en `drift`.** Se cambiaron una zona de 30 m, una superficie (KEY nueva `MAKERB`) y un material. Al exportar con nombre nuevo, 279 mallas quedaron idénticas en bytes y el original intacto. `tools/kn5_preflight.py`: OK. El `.rallyproject` sin el KN5 pesa 339 KB y se reabre aportándolo; se reexporta idéntico.
- **Interfaz en Chrome headless con `drift`.** Analizar, editar, validar, exportar el ZIP de 179,5 MB y pasar el preflight: OK, sin errores de página.
- **Correcciones encontradas con los archivos reales**, cada una con un test sintético en `tests/m6_kn5_variantes_reales.test.js`:
  - KEY por defecto de AC (ROAD, GRASS y WALL) que bloqueaban la exportación de `drift`.
  - Mallas de más de 65 535 vértices del original de `aero`, que bloqueaban aun sin cambios.
  - Puntos AC duplicados en el informe.
  - Importación de `obj2` en 162 s: ahora 1,1 s, porque `proyectar` recorría celdas vacías.
  - Una copia menos de la pista al descargar el ZIP.
- **Sin medir.** Un KN5 de ~800 MB (`fafenew`) entra en los límites, pero no estaba disponible: la memoria se estimó (ver `LIMITACIONES.md`).
- **Alcance.** Todo esto es **validación estática**. **No se probó en Assetto Corsa.**

### 3.2 Cierre de M6 (16/12): clasificación y cancelación

- **Clasificación manual.** Marcar «Sin identificar» o cambiar la categoría no toca la geometría y el KN5 exportado sale byte-idéntico al original. Queda marcada `manual`: una clasificación automática no la pisa y una zona no mueve un «desconocido». Se guarda en el `.rallyproject` y persiste al reabrirlo. También se puede deshacer después de reabrir. Probado en Node y en Chrome por la interfaz.
- **Clasificación automática para pistas de Kunos y mods.** Reglas por nombre, material y shader: `KSBB_`, neumáticos, vehículos, público, banderas (`ksFlags`), tribunas, árboles y fondo. Se aplican solo a lo «desconocido» o con confianza menor a 0,6, con confianza de 0,55 a 0,7 y su motivo. No cambian nada en las fixtures del generador. En una fixture sintética estilo Kunos, los desconocidos bajan de 7 a 1. **No se volvió a medir con `drift`**: los KN5 reales ya no están.
- **Cancelación.** La importación y la clasificación corren por tandas (`importarAsync`/`clasificarAsync`), ceden al event loop y se cancelan con `AbortSignal`. La salida es idéntica a la versión síncrona porque es el mismo generador. Al cancelar no queda proyecto ni referencias, y la interfaz vuelve a un estado limpio. Se descartó un Worker (ver `LIMITACIONES.md`).
- **Prueba en Assetto Corsa: PENDIENTE.** No se hizo.

## 4. Pendiente

- **Prueba en Assetto Corsa: PENDIENTE** (no se hizo; la tiene que hacer Lucas).
- Regenerar un sector con `Core.buildRoute` e injertar buildKN5.
- Huellones, agua, barro y vegetación (M3/M4).
- Sectores de M5.
- Cancelación medida con un KN5 real grande (probada con sintéticas de hasta 10 km); Worker solo si una malla enorme congela la página.
- Texturas DDS en el visor.
- Ocultar o eliminar objetos en la pista exportada.
- Mejor clasificación sin nombres (53 % en f09 ofuscado). Medir con `drift` las reglas nuevas de Kunos (137 desconocidos antes de las reglas).
- Medir un KN5 real de ~800 MB (`fafenew`) en la UI y, si no alcanza la memoria, exportar sin validar en memoria y usar un Worker.
- Varios ejes o eje trazado a mano para circuitos y explanadas.
