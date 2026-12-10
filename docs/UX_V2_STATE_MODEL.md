# UX V2 — Modelo de estados (Etapa C.10/C.11)

## Huellas (fingerprints)
Se calculan con un hash barato (FNV-1a de 32 bits sobre JSON) en `ui_v2.js`, **sin regenerar nada**.

| Huella | Contenido | Se calcula |
|---|---|---|
| `fCfg` | `JSON.stringify(opt())` sin `tname` + `#variante` + `agua_clima` + `geo_*` (configuración efectiva) | al cambiar cualquier control (`change` en aside) |
| `fGeo` | `G.path`, `S.wps`, `S.rectBounds`, `S.side` | idem y en cada `drawTrace` (sondeo cada 1 s) |
| `fRes` | `fCfg + fGeo + JSON(S.edits)` **en el momento de generar** | al terminar `generate()` (cambia `S.result`) |
| `fVal` | `fRes` vigente cuando se corrió `valBtn` | clic en «Revisar la pista» |
| `fZip` | `fRes` vigente cuando se generó el ZIP (`#dl` visible) | al aparecer `#dl` |

## Estados derivados
| Paso | Listo | Aviso | Pendiente |
|---|---|---|---|
| 1 Proyecto | hay `tname` no vacío | `#recover` visible (recuperación pendiente) | sin nombre |
| 2 Recorrido | `S.routeGeom.length ≥ 2` **o** zona con `S.rectBounds` | `#kmWarn` visible | sin recorrido |
| 3 Entorno | siempre (hay defaults) | existe `#zonaBanner` (la zona quiere cambiar algo visible) | — |
| 4 Edición | `S.result` y `fRes == fCfg+fGeo+edits actuales` | `S.result` **desactualizado** (cambió configuración/geometría) o `ED.session` con cambios sin confirmar | sin resultado |
| 5 Revisión | `fVal == fRes` y sin rojos en `VALID` | `fVal == fRes` con amarillos, o validación vieja (`fVal != fRes`) | sin validar |
| 6 Exportación | `fZip == fRes` (ZIP vigente) | ZIP viejo (`fZip != fRes`) | sin ZIP |

**Invalidación en cascada:** si cambia `fCfg` o `fGeo`, Edición pasa a «desactualizado», Revisión a «validación vieja» y Exportación a «ZIP viejo». No se borra nada: solo se avisa y los estados se recalculan. Cambiar de paso o de modo **no** recalcula la pista.

## Guardado (encabezado)
| Indicador | Fuente real |
|---|---|
| Autoguardado local | hora del último `localStorage.setItem('generador-pistas-auto')` dentro de `saveAutoNow` (se agrega `S.lastAutoAt`); error si `setItem` falla (`S.lastAutoErr`) |
| Archivo de proyecto | nombre del último `.pista.json` guardado o abierto (`S.lastFile`, en `saveProj`/`openProj`) |
| ZIP | `fZip` vigente o viejo + tamaño de `#dl` |

## Recuperación
Se reutiliza la Fase 1:
- **Abrir**: `recoverYes`.
- **Empezar de cero**: `recoverNo`, que guarda una copia en `generador-pistas-auto-descartado`.
- V2 agrega un **toast de 10 s** con «Deshacer», que llama a la recuperación del descarte.
- Nunca toca archivos ni exportaciones. El token queda fuera (Fase 1).

## Modos
- `?ui=v2` → `body.ui-v2`.
- Modo: `body.modo-simple | modo-avanzado | modo-diag`. Se guarda en `localStorage.uiv2Modo`.
- `?diag=1` fuerza `modo-diag`. Sin `?ui=v2`, `?diag=1` no hace nada: la clásica no cambia.
- Simple ⇒ `body.simple` (compatibilidad con `.adv`). Avanzado/Diag ⇒ sin `body.simple`.
- Visibilidad por `data-modo` (simple/avanzado/diag) que pone `ui_v2.js` según la matriz. Cambiar de modo solo cambia clases: no toca valores, no genera, no modifica el proyecto.
