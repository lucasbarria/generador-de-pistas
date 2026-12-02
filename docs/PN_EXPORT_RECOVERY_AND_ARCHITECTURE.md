# Parque Nacional — recuperación de `S.result` y arquitectura de exportación controlada

**Fecha:** 2026-11-22  
**Estado:** auditoría de solo lectura + propuesta técnica. **No se implementó ningún cambio en producción.**  
**Restricciones respetadas:** no `generate()`, no reconstrucción de PN, no exportación, no cambios de geometría/materiales, no commits/push, no borrado de evidencia/cachés, no sobrescritura de `PN_PERF_PROFILE.json`.

## 1. Resumen ejecutivo

- **¿Existe una vía real de recuperación de `S.result`?** **No, con la evidencia persistida inspeccionada.** No se encontró serialización de `S.result`/mallas/KN5 intermedio en disco, IndexedDB de proyecto, caché persistente de resultado ni exportación parcial recuperable.
- **Qué sí existe:** entradas/reconstrucción (`_tmp_e2e/parque_nacional.pista.json`, `Temp/opencode/project_parque_nacional.json`), evidencia/proveniencia, y el perfil de rendimiento `docs/evidence/parque_nacional/PN_PERF_PROFILE.json`.
- **Qué obliga a regenerar:** obtener las mallas 3D, UVs, materiales asignados, vegetación colocada, objetos, normales finales y buffers KN5. Esos datos se crean en memoria durante `generate()` (`src/app.js:4179+`, asignación `S.result` en `:4510`) y no se guardan por `projectState()` (`:5922-5937`).
- **Implicación:** no repetir la generación de ~619 s / pico >5 GB sin resolver antes la exportación estructural.

## 2. Evidencia inspeccionada (solo lectura)

| Artefacto | Ubicación | Tamaño/estado | Permite recuperar `S.result` | Clasificación |
|---|---:|---|---|---|
| Perfil de rendimiento original | `docs/evidence/parque_nacional/PN_PERF_PROFILE.json` | 211.832 B, 2026-11-21 22:34:11 | No | **4. Métricas/log/perfil** |
| Registro de sesión perdida | `docs/evidence/parque_nacional/PN_EXPORT_SESSION_LOST.md` | creado esta etapa | No | **4. Registro** |
| Proyecto E2E PN | `_tmp_e2e/parque_nacional.pista.json` | 1.284.277 B | No directo | **3. Datos de entrada / proyecto** |
| Proyecto recon normalizado | `C:\Users\Lucas\AppData\Local\Temp\opencode\project_parque_nacional.json` | 2.068.785 B, schema `recon-project`, 2045 puntos | No directo | **3. Datos de entrada / reconstrucción** |
| Export Río Grande | `C:\Users\Lucas\AppData\Local\Temp\opencode\rio_grande_export.zip` | 121.191.983 B | No aplica a PN | Artefacto de otro caso |
| Evidencia PN | `docs/evidence/parque_nacional/*` | manifests, geojson, correlaciones, fotos/thumbs | No | **3/4. Evidencia y análisis** |
| Autosave navegador | `localStorage['generador-pistas-auto']` (`src/app.js:6455,6460`) | no inspeccionable fuera de sesión viva | No indica `S.result`; guarda `projectState()` | **3. Entrada/proyecto potencial** |
| IndexedDB `generador-pistas` | `src/app.js:634-640` stores `tiles,mats,refs,pack` | no inspeccionable sin sesión; por diseño no guarda resultado | Muy improbable | **3/infra de caché, no resultado** |

## 3. Auditoría de persistencia/serialización

### 3.1 Qué guarda el proyecto

`projectState()` (`src/app.js:5922-5937`) serializa: inputs, modo, pick path/steps/virtual, waypoints, edits, GPS, rect, spawn, side, placed, `recon`, view. **No incluye `S.result`, `S.base`, mallas, texturas generadas, KN5, ZIP, ni buffers.**

`saveProj` (`:6439-6443`) descarga ese JSON como `.pista.json`. `loadProject()` (`:5938+`) restaura inputs/recon/edits/wps/pick/side/placed; **no reconstruye `S.result`**.

Autosave (`:6451-6467`) guarda `projectState()` en `localStorage` `generador-pistas-auto` cada 4 s; excluye estados vacíos y no guarda cambios pendientes de editor hasta OK (`:6429` comentario, `:6452-6456`).

### 3.2 Qué contiene `S.result`

Asignación en `:4510`:

```js
S.result = { o, meshes, spawnList, outline, length, P: B.P, h0: B.h0, bbox: B.bbox, ter, info, res, lat0: B.lat0, lon0: B.lon0, mode: B.mode, closed: B.closed };
```

Contiene geometría exportable (`meshes`), datos de ruta/terreno/resolución (`res`, `ter`), proyección (`P`), metadatos y opciones. `meshes` es el objeto pesado: en PN fueron 7.627 mallas, 12.335.684 vértices, 12.206.036 triángulos (según perfil).

### 3.3 Recuperabilidad

| Candidato | Hallazgo | Veredicto |
|---|---|---|
| Archivo con mallas/KN5/ZIP de PN | No encontrado en repo, `_tmp_e2e`, Temp/opencode ni docs/evidence salvo perfil/log | **No recuperable** |
| `.pista.json` | Contiene inputs, 2045 wps/pick, `recon`, edits; sin `result/meshes/routeGeom` | **3. Obliga a regenerar resultado** |
| `project_parque_nacional.json` | `recon-project` con 2045 puntos, anchor, sources/evidence schema; sin mallas | **3. Entrada de reconstrucción** |
| IndexedDB | Stores `tiles,mats,refs,pack` (`:634`) | **No resultado** |
| localStorage autosave | Serializa `projectState()` | **No resultado** |
| Buffers/temp/export parcial | No se halló `PN*.zip`, `PN*.kn5`, `PN_EXPORT_ATTEMPT_1.json` | **No recuperable** |
| `PN_PERF_PROFILE.json` | Métricas, muestras, log, config, conteos | **4. No recupera geometría** |

**Conclusión:** no existe representación persistida completa del resultado geométrico de PN. Tampoco existe una serialización intermedia suficiente para restaurar `S.result` sin ejecutar la generación pesada; como mínimo habría que regenerar mallas/texturas/vegetación/objetos.

## 4. Diagnóstico de exportación (por código + evidencia)

### 4.1 Construcción/serialización KN5

`buildKN5` (`src/app.js:5742-5824`):
- `meshes = R.meshes.flatMap(chunkMesh).flatMap(splitMesh)` (`:5747`) — duplica estructura de mallas para exportación.
- `canvasToDDS` por texturas extra/NM/materiales (`:5759-5766`, `:5827+`) genera mipmaps DDS; datos escritos a `BinW`.
- `Core.computeNormals(m)` por malla (`:5792`) crea arrays de normales.
- `BinW` (`:5698`) acumula el KN5 completo en memoria antes de devolver buffer/blob.
- Renombre temporal de meshes con `finally` (`:5129-5130`) — correcto, pero la sesión debe sobrevivir.

### 4.2 Paquete de archivos individuales

`buildZip` (`src/app.js:5112-5176`): arma ZIP con KN5, OBJ/MTL, RBR, fotos/materiales, `surfaces.ini`, `ext_config.ini`, `map.png`, `fast_lane.ai`, `preview.png`, `ui_track.json`, reportes, CSV/GPX/KML, relieve ASC/PNG, `LEEME.txt`. Cada entrada queda retenida por JSZip hasta `generateAsync`.

### 4.3 Compresión/materialización ZIP

`zip.generateAsync({type:'blob', compression:'DEFLATE', compressionOptions:{level:6}}, ...)` (`:5177`). Corre en main thread, actualiza progreso, **no ofrece aborto efectivo seguro**. El perfil mostró `Comprimiendo 9%` y pico 5.127 MB; `zipBlobs:0`.

### 4.4 Duplicaciones/retenciones probables

- `R.meshes` originales + mallas chunked/split + normales temporales por malla.
- DDS por textura + mipmaps + bytes en `BinW`.
- `BinW` completo del KN5 + blob/entrada en JSZip.
- JSZip: entradas sin comprimir/comprimidas + estructuras internas + blob final.
- Visor Three.js (geometrías/materiales/texturas/PVGRASS/HDRI/satélite) no necesario para exportar, pero retenido en la sesión anterior.

## 5. Comparación de alternativas

| Alternativa | Cambios arquitectónicos | Memoria estimada | Coste dev | Compatibilidad | Riesgo de divergencia | Validación de equivalencia |
|---|---|---:|---:|---|---|---|
| **A. KN5 por chunks con escritura incremental** | Refactorizar `buildKN5` para escribir header/tablas/texturas/nodos en stream o archivo incremental; evitar `BinW` monolítico; mantener orden y offsets KN5. | Media-baja si se hace bien: O(textura actual + chunk de mallas), no O(KN5 completo). | Alto | Media: formato KN5 binario sensible a offsets/tamaños. | Alto si se reimplementa el layout; bajo si se reutiliza el escritor con backend de escritura. | Comparar estructura KN5: versión, conteos de texturas/materiales/nodos, vértices/índices por nodo, propiedades de material, bounding/sizes; hash por recurso DDS donde aplique. |
| **B. Separar KN5 y auxiliares, evitar duplicaciones** | Generar KN5 primero, soltar buffers intermedios, liberar preview; luego añadir auxiliares; no retener copias duplicadas de strings/binarios; pasar `Uint8Array`/Blob por referencia. | Media: baja pico simultáneo, pero ZIP final puede seguir grande. | Medio | Alta con JSZip; mejor con streaming ZIP. | Bajo si reutiliza `buildKN5/buildZip` por etapas. | Igual estructura de paquete; tamaños esperados; hash de archivos auxiliares deterministas; KN5 estructural. |
| **C. ZIP por streaming a disco** | Reemplazar `generateAsync` blob por ZIP streaming (p. ej. escritor incremental/ZIP64/StreamSaver/File System Access API en Chromium, o backend Node). Emitir entradas secuencialmente. | Media-baja en navegador Chromium con FS Access; depende de implementación. | Medio-alto | Media: soporte navegador/permiso de usuario; Node tiene mejor control. | Bajo para contenido de entradas; medio para metadatos ZIP/timestamps. | Validar ZIP: `zipinfo`/lectura, todos los archivos presentes, tamaños descomprimidos, CRC/hash de entradas, carga en AC. |
| **D. Exportador Node/headless reutilizando código** | Extraer pipeline puro de generación/export a módulos comunes; correr en Node con `--max-old-space-size`; usar streams de fs para KN5/ZIP; evitar DOM/Three preview. | Alta disponible configurable; uso real puede seguir alto si no se hace streaming. | Alto | Alta para CI/offline; requiere adaptar dependencias browser (canvas, Image, JSZip, DOM). | Medio: diferencias canvas/DDS/tiempos/fuentes. | Golden fixtures de pequeño/mediano; comparar conteos, KN5 estructural, hashes de auxiliares, prueba de carga AC. |

**No elegir sólo por “más memoria”:** D da margen de heap, pero si conserva el mismo diseño monolítico puede repetir el pico. La opción robusta combina **B + C**, y evalúa **A** si el KN5 sigue siendo el dominante.

## 6. Arquitectura recomendada

### Recomendación: B + C primero, A como fase 2 si hace falta

1. **Separar etapas y propiedad de buffers (B).**
   - Exportar con contrato explícito: `buildKN5(result) -> {blob/stream, stats}`; luego `buildPackage(kn5, result, options) -> zip stream`.
   - Liberar preview/Three/caches antes de exportar (reversible).
   - Evitar copias: no retener DDS intermedios tras escribir; no duplicar `R.meshes` si se puede iterar por chunks con vista.
   - Medir heap antes/después de KN5, antes/después de ZIP.

2. **ZIP streaming a disco (C).**
   - En navegador Chromium: File System Access API (`showSaveFilePicker`) + escritor ZIP incremental/streaming. Evita `Blob` final gigante en RAM.
   - Fallback: descarga por chunks sólo si la librería lo soporta realmente; no simular streaming con Blob final.
   - Registrar progreso por bytes/entradas, no sólo porcentaje JSZip.

3. **KN5 incremental (A) solo si B+C no basta.**
   - Necesario si el propio KN5 serializado en `BinW` supera el margen seguro. PN: 12.3M vértices / 12.2M triángulos, 7.627 mallas; el KN5 puede ser el objeto dominante.
   - Implementar escritor KN5 con backend `Uint8Array` (compat) y backend `stream/file` (nuevo), con tests de layout.

4. **Node/headless (D) como carril de contingencia/controlado, no como primer parche ciego.**
   - Útil para casos extremos y CI. Debe reutilizar el mismo generador/exportador, no una reimplementación.

## 7. Plan de validación de equivalencia

### 7.1 Antes de implementar

- Fijar fixture pequeño/mediano: Río Grande (`_tmp_e2e/rio_grande.pista.json`) ya generado/exportado como referencia.
- Capturar baseline del exportador actual: estructura ZIP, lista de entradas, tamaños, hashes de auxiliares deterministas, metadatos KN5.

### 7.2 Equivalencia estructural KN5

No exigir byte-a-byte total si hay campos variables (timestamps, orden no significativo, padding). Comparar:
- Header/version KN5.
- Conteo de texturas, materiales, nodos.
- Por nodo: nombre, tipo, material, conteo vértices/índices, flags, bounds.
- Buffers: hash de índices y vértices normalizados si el orden es estable; si no, comparar multiconjunto/estadísticas y carga.
- Materiales: shader, propiedades, nombres de textura.
- DDS: tamaño, formato, mip levels, hash por textura generada determinísticamente.

### 7.3 Equivalencia de paquete

- ZIP legible, sin errores.
- Entradas requeridas AC: `.kn5`, `ui/ui_track.json`, `data/surfaces.ini`, `data/map.ini`/`map.png` según pipeline, `ai/fast_lane.ai`, `extension/ext_config.ini`, `models.ini` si aplica.
- Conteos y hashes de auxiliares deterministas (CSV/KML/GPX/textos generados con mismos inputs).
- `surfaces.ini`/`ext_config.ini` semánticamente equivalentes.

### 7.4 Equivalencia de resultado

- Misma geometría base: conteos de mallas exportables, vértices, triángulos, longitud, bbox, spawn.
- Mismo GPS/peraltes/anchos/pendientes: comparar datos fuente y metadatos, no simplificación.
- Validación AC: carga V1 y conducción V2 cuando haya ZIP válido.

## 8. Riesgos y autorizaciones necesarias

| Riesgo | Impacto | Mitigación | Autorización necesaria |
|---|---|---|---|
| Regenerar PN para probar exportador | ~619 s + >5 GB pico, puede fallar otra vez | No hacer sin resolver exportación | **Explícita** si se quiere regenerar |
| Cambiar `buildKN5`/ZIP | Regresión de compatibilidad AC | Golden tests + fixture Río Grande + V1 | Para implementar en código |
| Streaming ZIP depende de navegador | Puede no estar en todos los entornos | Feature-detect FS Access; fallback Node/headless | Para elegir ruta UX |
| Liberación agresiva de preview | Pérdida de inspección visual en sesión | Liberación reversible, sólo antes de exportar | Para intento controlado |
| Campos no deterministas en KN5/ZIP | Falsos negativos en hash | Comparación estructural, no sólo byte-a-byte | Acordar criterio |

## 9. Cierre solicitado por etapa

1. **Vía real de recuperación de `S.result`:** no encontrada en artefactos persistidos inspeccionados.
2. **Artefactos:** `.pista.json`/recon/evidencia/perfil permiten entender entradas y resultado esperado; **no** restauran mallas.
3. **Alternativas:** B+C recomendada; A si KN5 domina; D como carril controlado/CI.
4. **Arquitectura recomendada:** separar KN5/paquete/ZIP, eliminar duplicaciones, streaming a disco, validación estructural.
5. **Plan de pruebas:** baseline Río Grande, equivalencia estructural KN5/ZIP, V1/V2 AC.
6. **Riesgos:** no regenerar PN sin autorización; no implementar exportador nuevo sin revisión.

**Siguiente autorización requerida:** aprobar arquitectura B+C (y alcance de A/D), o autorizar explícitamente una regeneración controlada de PN sólo después de definir el mecanismo de exportación seguro. Parque Nacional **no está terminado**: faltan exportación válida, instalación, V1 y V2 en Assetto Corsa.
