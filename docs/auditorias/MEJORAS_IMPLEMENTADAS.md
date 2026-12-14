# MEJORAS IMPLEMENTADAS — FASE 3

Commits locales sobre `d81b1e8` (cierre de la consolidación). Ninguno subido. Cada uno pasó la suite completa al integrarse; el estado de validación de cada ítem está en `ESTADO_108_HALLAZGOS.md`, `ERRORES_REPRODUCIDOS.md` y `VALIDACIONES_PENDIENTES_ASSETTO_CORSA.md`.

| Commit | Cambio |
|---|---|
| `4cd7d9a` | Fase 3 — inventario inicial y respaldo SEG-05 en D: |
| `3bc2099` | GEO-11, GEO-02, GEO-06, GEO-07 (Fase 3): costuras en el validador, aviso de calzadas que se pisan, compatibilidad de ediciones viejas y formas de salto |
| `bda6f61` | SEG-06: BUILD-1 deja de ser todo (adb8ee4 ya restauró el marcador /*BUILD*/null) |
| `b1c5152` | SEG-06: F1-continuidad y v10-colisión medidos de nuevo; cresta separada en redondeo (pasa) y bajada (todo) |
| `6b8c877` | AC-02: nodos del KN5 sin nombres repetidos y preflight que junta los puntos de AC por layout |
| `95bc64a` | AC-02: el horizonte far_* (≈21 km de radio por diseño) pasa de aviso a info en la auditoría del KN5 |
| `70d8a6e` | SEG-06, AC-02: decisiones de los 9 TODO y validaciones pendientes de la exportación a AC |
| `0013752` | UX-08 (Fase 3): inventario de controles, rangos con aviso, proyecto que restaura de verdad y ayuda en avanzados |
| `56e504e` | Auditoría independiente Fase 3: estado verificado de los 108 hallazgos y errores reproducidos (E2E) |
| `ca7d042` | CDET (regresión demostrada): pies y cresta del cordón por geometría con el perfil denso K2 |
| `3fed6ec` | CLI-04: hieloSitio mide la concavidad con ventana simétrica en los extremos de un recorrido abierto |
| `5fb9a55` | UX-03 (ERR-E2E-01): la huella de «listo» de la V2 incluye GPX de referencia, DEM propio y notas |
| `25312ba` | AC-05 (ERR-E2E-02) y SEG-08: el LEEME nombra las rutas reales con layouts; el hielo no se atribuye a la foto de nieve |
| `2313d5c` | ERR-E2E-03: el ZIP no repite nombres; kn5_preflight avisa (mismo contenido) o bloquea (distinto) con nombres repetidos |
| `0474423` | ERR-E2E-04: al cargar un proyecto los controles numéricos conservan el texto guardado («1.10») |
| `cf1722a` | GEO-07: saltoGeo no escribe _lip/_len/_land/_rec/_top en S.edits (caché aparte saltoEf); el proyecto se guarda sin esos campos |
| `b9864e8` | PROC-02/04: «Borrar todo» y «Nuevo proyecto» vuelven a S.patronesV2 = true (deshacer restaura la marca) |
| `9a88856` | UX-09 y Fase 3: el chequeo de sprites va como aviso; las calzadas que se pisan aparecen en el chequeo y en «Revisar la pista» sin bloquear |
| `540b4a6` | UX-09: color para los avisos del log |
| `20f28ba` | Fase 3: estado de correcciones, decisiones y validaciones pendientes |

Conteo al integrar todo: node 395 pass / 0 fail / 5 skip / 6 todo; pytest 95 pass / 2 skip.
