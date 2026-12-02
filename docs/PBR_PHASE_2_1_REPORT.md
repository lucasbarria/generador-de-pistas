# Fase 2.1 — Correcciones de auditoría PBR y vegetación

Rama: `pbr-materiales`. Estado inicial: `dd0bd02` (`Fase 2: consume ORM y clasifica vegetacion con evidencia`).
`main`: `10363a2`, sin cambios. No se hizo merge, push, tag, release ni modificación de la rama geográfica.
El commit de entrega es el que contiene este documento (`git log -1 --oneline` al cierre).

## 1. Problemas corregidos

| Hallazgo | Corrección | Verificación |
| --- | --- | --- |
| E1 — `treeEdgeFactor()` introducía ruido con los defaults | `boost == null` devuelve `3.5` fijo; el ruido de ~24 m requiere un `edgeBoost` explícito | Regresión nueva en `tests/pbr_vegetation.test.js`: tres coordenadas con default/`null` dan `3.5` |
| E2 — documento decía «5 fotos confirmadas» | Documentado: 12 fotos, 10 confirmadas, 2 sin confirmar; 3 confirmadas con lengas, 1 sin confirmar con lengas | `docs/PBR_VEGETATION_PHASE_2.md`, §4 |
| E3 — evidencia fotográfica presentada como identificación por sector | Aclarado: fotos sin GPS individual; evidencia general del radio de 25 km; `identificada` ≠ inventario de campo | `docs/PBR_VEGETATION_PHASE_2.md`, §4 y §6 |
| E4 — `detTrackAO` y uniforms sin liberar | Registro de texturas por material con conteo de usuarios; `pvDispose()` libera slots y uniforms, sin doble `dispose` ni liberación anticipada | Pruebas reales en `tests/pbr_materials.test.js` (uniform, compartida y doble dispose) |
| E5 — afirmación falsa sobre `MANIFIESTO.csv` | Documentado: el archivo no se modificó; las filas ya decían «en uso» en `main` | `docs/PBR_VEGETATION_PHASE_2.md`, §6 |

No se cambió el orden de canales, la firma pública de `Core.buildTrees()`, los formatos de exportación
AC/RBR ni el contrato de `uv2` del visor.

## 2. Archivos modificados

| Archivo | Motivo |
| --- | --- |
| `src/core.js` | E1: default histórico de `treeEdgeFactor()` y comentario del parámetro `edgeBoost` |
| `src/app.js` | E4: `PV_TEX_USERS`, `pvOwnTex()`, `pvReleaseTex()`, registro de uniforms/slots, `pvDispose()` y liberación de la máscara reemplazada |
| `tests/pbr_vegetation.test.js` | Regresión E1 y comprobación de que `buildTrees()` reenvía `o.edgeBoost` y la app sigue pasando `3` |
| `tests/pbr_materials.test.js` | Regresiones E4: textura de uniform, textura compartida, doble `dispose`, ciclos `PACK.changed()` / `refreshPreviewTextures()` |
| `docs/PBR_VEGETATION_PHASE_2.md` | Correcciones E2, E3, E5; versión exacta del build; límites de validación |
| `docs/POST_IMPLEMENTATION_AUDIT.md` | Seguimiento §12 del estado de E1–E5 sobre la auditoría original |
| `docs/PBR_PHASE_2_1_REPORT.md` | Este informe |
| `index.html`, `version.json` | Artefactos regenerados con `python build.py` |

`assets/MANIFIESTO.csv` **no** fue modificado.

## 3. Decisiones técnicas

### E1 — compatibilidad de árboles

- Se mantuvo `buildTrees(o, progress)` y el significado de `spacingAt` / `kindAt`.
- `edgeBoost` es un *sentinela por omisión*: si es `undefined` o `null`, la franja junto al camino usa
  el multiplicador histórico `3.5`; si llega un número (por ejemplo `3`), se activa la variación
  espacial de ~24 m. Así se conservan ambos comportamientos sin agregar parámetros ni cambiar la firma.
- La app continúa pasando `seed: vegSeed, jitter: 1.35, edgeBoost: 3, edgeShrub: 0.55`; la regresión
  verifica que ese llamado explícito sigue vivo.
- No se modificó la expectativa del test para aceptar el valor incorrecto: ahora el test exige `3.5`.

### E4 — texturas GPU

- Inventario de texturas auxiliares del visor revisado:
  - slots de material: `map`, `normalMap`, `aoMap`, `roughnessMap`, `bumpMap`, `alphaMap`, `emissiveMap`;
  - uniforms del shader de detalle: `detR`, `detG`, `detB`, `detA`, `detMask`;
  - uniform nuevo de Fase 2: `detTrackAO`;
  - bloques del terreno: `dR`, `dG`, `dB`, `dA`, `mk`;
  - fondo/HDRI y satélite ya tenían su propia liberación (`pvCielo()` y `loadSat()`); no se tocó ese flujo.
- `PV_TEX_USERS` es un `WeakMap<Texture, Set<Material>>`; cada material guarda su propio `Set` en
  `userData.pvTex`. `pvReleaseTex()` quita un usuario y sólo llama a `dispose()` cuando no quedan otros.
- `pvOwnTex()` usa `Set`, por lo que inscribir dos veces la misma textura en el mismo material no genera
  doble liberación. `pvDispose()` es idempotente: limpia el `Set` del material después de liberar.
- La `CanvasTexture` de máscara que se reemplaza por `DataTexture` ahora se libera antes de descartarla
  (antes quedaba como referencia intermedia en la rama de huella).
- `PACK.changed()` invalida `ORM_CACHE` y llama a `refreshPreviewTextures()`; ésta recorre `PV.mats`,
  llama a `pvDispose()` y vuelve a crear los materiales. Con el registro por material, cada ciclo libera
  texturas nuevas sin liberar una textura que otro material todavía esté usando.
- No se encontraron asignaciones de `PV.mats[k]` fuera de `pvMat()`, por lo que todos los materiales de
  ese mapa pasan por el registro nuevo.

### Materiales y documentación

- Se conservó `R = AO`, `G = rugosidad`, `B = altura`. El orden sigue inferido de nombres y estadísticas
  del repo; no hay calibración física nueva que justifique cambiarlo.
- La alfa PNG sigue usando `createImageBitmap(blob, { premultiplyAlpha: 'none' })` con fallback y
  `cv.__alpha`; no se modificó.
- La compatibilidad con Three.js r128 y `uv2` para `aoMap` se revisó por código y tests de fuente; no se
  ejecutó un render.
- E2, E3 y E5 se corrigieron con datos verificables del repo; no se agregaron fotos, GPS, especies ni
  sectores.

## 4. Pruebas ejecutadas

Comandos reales (Node `C:\Program Files\nodejs\node.exe`, Python 3.12, Git en PATH):

```powershell
node --check src/app.js
node --check src/core.js
node tests/editor_textos.test.js
node tests/pbr_vegetation.test.js
node tests/pbr_materials.test.js
python build.py
git status --short
git diff --check
```

| Comando | Exit | Resultado |
| --- | --- | --- |
| `node --check src/app.js` | 0 | Sin salida |
| `node --check src/core.js` | 0 | Sin salida |
| `node tests/editor_textos.test.js` | 0 | `OK: sin NaN en los textos y cambios fuera del tramo recortados/borrados` |
| `node tests/pbr_vegetation.test.js` | 0 | 22 líneas `ok`; `OK: distribución y clasificación verificadas con datos reales del repo` |
| `node tests/pbr_materials.test.js` | 0 | 37 líneas `ok`; `OK: materiales PBR verificados con el código real` |
| `python build.py` | 0 | `index.html listo • 2026.11.20+8770047` (el carácter `•` se mostró como reemplazo en la consola) |
| `git diff --check` | 0 | Sin errores de whitespace |

Salidas nuevas relevantes:

```text
ok  edgeBoost omitido = multiplicador histórico constante 3,5 → 3.5 3.5 3.5
ok  franja junto al camino con claros (multiplicador variable) → 4.29 2.59 2.18 3.05 2.71
ok  buildTrees reenvía edgeBoost explícito; omitirlo mantiene el default histórico
ok  una textura de uniform se libera una sola vez → 1
ok  una textura compartida sigue viva al liberar el primer material → 0
ok  la textura compartida se libera al descartar el último material → 1
ok  un segundo pvDispose no vuelve a liberar la textura → 1
ok  PACK.changed invalida caché ORM y fuerza reconstrucción de materiales
ok  refreshPreviewTextures libera materiales y los reconstruye
```

`version.json` después del build:

```json
{
 "id": "87700470490b",
 "date": "2026-11-20T22:44:40Z",
 "version": "2026.11.20+8770047",
 "base": "dd0bd021e44e30c5f455bfadbace836ced071050"
}
```

El `base` es `dd0bd02` porque el build se ejecutó antes de crear el commit de Fase 2.1, igual que en
Fase 2 el build usó como base al padre `10363a2`. Después del build, `git status --short` mostró sólo
los archivos esperados: fuentes, tests, documentos y los artefactos `index.html` / `version.json`.
No hubo cambios inesperados ni archivos nuevos fuera de los listados en §2.

## 5. Validación de materiales (estado real)

| Punto | Estado |
| --- | --- |
| R = AO, G = Roughness, B = Height | Sin cambios; verificado por `ormChannelData()` y las cuatro reglas `*_ao_rough_h` |
| Transparencia PNG | Sin cambios; `takeAlpha()` y `createImageBitmap(..., premultiplyAlpha: 'none')` cubiertos por tests |
| Three.js r128 | Revisión estática: `uv2` se copia de `uv` cuando hay `aoMap`; no se ejecutó WebGL |
| `uv2` para AO | Verificado por test de fuente; geometría exportable intacta |
| Liberación GPU | Verificada con funciones reales del registrador; no se midió memoria en navegador |
| Apariencia en AC/RBR | **No validada**: no hay simuladores instalados; slots/formatos sin cambios |

No se simuló ninguna prueba visual ni se capturó un render.

## 6. Problemas todavía pendientes

1. Prueba visual en navegador/WebGL con el preset `ripio_rio_grande` cargado.
2. Validación en AC y RBR cuando haya simuladores disponibles.
3. Generar un ZIP con un tramo real y revisar `VEGETACION.txt` completo, no sólo `report()`.
4. Integrar con la rama de GeoTIFF/elevación respetando los contratos de `PBR_VEGETATION_PHASE_2.md`.
5. Activar o retirar explícitamente `MATLIB` (`active = false`, sin controles DOM).
6. Alinear el selector del Pack (`accept=".dds"`) con `PACK.add()`, que acepta PNG/JPG/WebP.
7. Hacer que `PRESETS.list` lea `presets/pisos/ripio_rio_grande/preset.json` en vez de duplicarlo.
8. Resolver la entrada histórica `texturas_v5.json` en `assets/MANIFIESTO.csv` (no tocada).
9. PR #2, tags y releases requieren autorización nueva; no se interactuó con ellos.

## 7. Conclusión

E1 y E4 están corregidos en código con regresiones ejecutadas. E2, E3 y E5 están corregidos en la
documentación con datos reales del repo. El build es reproducible y las pruebas disponibles pasan.
La validación sigue siendo estática/funcional: **no** hay prueba visual en navegador ni en simuladores,
por lo que Fase 2.1 no debe presentarse como validación visual de PBR ni de vegetación en campo.
