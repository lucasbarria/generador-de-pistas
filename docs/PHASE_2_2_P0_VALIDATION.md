# Validación de cierre de P0 — Fase 2.2

Fecha: 2026-11-21. Rama: `integration/phase-2-final`. Base: `601473e0f00b79c7fa84fc7127456f640c710afe`.

## 1. Doble lectura del GeoTIFF — resuelta

`src/app.js:6152` lee el `File` una sola vez (`const bytes = await f.arrayBuffer()`) y reutiliza
ese mismo `ArrayBuffer` para:

1. `Recon.sha256Bytes(bytes, ...)` → `imported.meta.integrity` (antes de `attachRaster`).
2. `Recon.openGeoTIFF(bytes, ...)` → el módulo `geotiff.js` acepta `ArrayBuffer` directamente
   (`toArrayBuffer()` en `src/recon/geotiff.js:107-112`), por lo que ya no vuelve a leer el `File`.
3. `readGeoTIFF(bytes, f.name)` → lector legacy de DEM.

No se modificó `geotiff.js`. `git diff` muestra una sola llamada `f.arrayBuffer()` dentro del
handler `#reconTif` (además de las dos rutas legacy `#demFile`/textura, ajenas a este cambio).

## 2. Revisión completa del diff

- `git diff --check`: sin errores de whitespace.
- `git diff --stat`: `src/app.js` (17 líneas), `src/recon/assist.js` (41), `src/recon/evidence.js`
  (36), `src/recon/model.js` (53), `tests/recon_evidence.test.js` (5), más los artefactos
  generados `index.html` y `version.json` tras `python build.py`.
- Revisados hunk por hunk los cinco archivos fuente: sólo cambios P0 previstos. Sin cambios
  accidentales en `core.js`, `editor3d.js`, `template.html`, `config/`, guardianes
  `*_ao_rough_h`, `build.py` ni en la taxonomía legacy.
- `tests/recon_evidence.test.js`: único cambio es la aserción que codificaba la brecha C1
  (`plain.evidence === undefined` → preservación de `evidence`), obligada por el nuevo contrato.
- Las pruebas nuevas (`tests/phase22_p0.test.js`) usan datos sintéticos y vectores SHA-256
  estándar; no incluyen evidencia real ni accesos de red.

## 3. Build

Comando: `python build.py` → `index.html listo · 2026.11.22+6abaa3f`.

- `version.json`: `id=6abaa3f831b0`, `version=2026.11.22+6abaa3f`, `base=601473e…`,
  `baseStatus=ok`. Es el comportamiento normal del build (versión derivada de la huella del
  código), no un cambio manual de versión del esquema (`model.js.VERSION` sigue en `1`).
- `index.html`: sin marcadores `/*APP*/`, `/*CORE*/` ni `/*BUILD*/` sin sustituir.
- El bundle contiene `EVIDENCE_SCHEMA_VERSION`, `sha256Bytes`, `normalizeEvidenceType`,
  `remote-unhashed`, `sourceKind: 'osm'`, `PROVENANCE.PROCEDURAL` y los siete contadores
  `byProvenance`.

## 4. Tests tras las correcciones

- Suite P0 (todos salvo `phase22_p1.test.js`, cuya implementación está en curso):
  `node --test <69 archivos>` → **69 tests, 69 pass, 0 fail**.
- Suite completa con P1 en curso: fallan los 7 tests de P1 porque las APIs `upsertEvidenceItem`
  y compañeras aún no están implementadas. **No es una regresión de P0**: el agente de P1 está
  trabajando en esos archivos; se volverá a ejecutar la suite completa al cerrar P1.
- Verificación independiente previa de P0: 19/19 en los archivos P0, sin hallazgos bloqueantes.

## 5. Prueba de humo de la aplicación generada

Servidor local temporal `python -m http.server 8765` sobre el repo, tab de navegador abierta
sobre `http://127.0.0.1:8765/index.html`, luego cerrada y servidor detenido.

| Comprobación | Resultado |
|---|---|
| Carga del documento | `loading:false`, sin `loadError`, título «Generador de Pistas — del mapa real al simulador» |
| Consola del navegador | `0` errores |
| API global `window.Reconstruction` | presente |
| `typeof Reconstruction.sha256Bytes` | `function` |
| `Reconstruction.EVIDENCE_SCHEMA_VERSION` | `2` |
| `blankProject({name:'SYNTH smoke'})` → `normalizeProject(JSON)` | nombre conservado |
| `sha256Bytes(Uint8Array[abc], crypto.subtle)` en navegador | `ba7816bf…f20015ad`, `status:ok`, `byteLength:3` |
| Elementos interactivos | 94 botones renderizados |

Las funcionalidades previas comprobadas por regresión automatizada siguen pasando (GPX/KML,
DEM, fotos, asistente, manifiesto AO/RGBH, editor de textos). No se comprobó visualmente cada
panel ni se importó un archivo real del usuario.

## 6. Qué NO quedó validado todavía

- **Pruebas visuales/manuales:** inspección de paneles, render 3D, texturas y apariencia; ninguna
 截图 o revisión humana de las 78 fotos del piloto.
- **Ingesta real en navegador:** importar un GPX/GeoTIFF del usuario y verificar hash y UI; sólo
  se probó el helper con bytes sintéticos.
- **V1 (carga en simulador) y V2 (conducción/fidelidad en Assetto Corsa):** sin ejecutar. No se
  declarará cumplido el objetivo B hasta probarlo en el simulador.
- **Exportación a Assetto Corsa:** pendiente del inventario del pipeline y de la herramienta de
  exportación (etapas A2/B1 del plan de entrega).
- **Segundo tramo independiente:** pendiente de localizar evidencia real distinta del piloto.

## 7. Estado Git

Sin commit ni push. Modificados: `index.html`, `version.json`, `src/app.js`,
`src/recon/{assist,evidence,model}.js`, `tests/recon_evidence.test.js`. Sin seguimiento:
`tests/phase22_p0.test.js`, `tests/phase22_p1.test.js` (en curso), los tres documentos de
plan/validación y `docs/evidence/` (evidencia derivada consolidada).
