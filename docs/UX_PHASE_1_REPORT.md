# UX · Informe Fase 1 «Que no mienta» (10/12/2026)

Rama `integration/phase-2-final`. Verificado en el código actual antes de cada cambio. Pruebas: `node --test tests/*.test.js` → 135 bien / 17 fallas. Las 17 fallas ya existían antes (línea base 131/17); hay 4 pruebas nuevas en `tests/ux_fase1.test.js`. Hay además una prueba en el navegador sin pantalla (Playwright), con los resultados de abajo.

| Ítem | Estado | Qué se hizo | Evidencia |
|---|---|---|---|
| UX-004 token Mapillary | RESUELTO | `projectState` y el autoguardado excluyen `#mlyToken` y todo `input[type=password]` (`SECRET_INPUT`). `loadProject` no pisa el token con el de un proyecto viejo. El token queda solo en `localStorage` (mecanismo existente). | `token_en_projectState = null`, `token_en_autosave = false`, `load_no_pisa_token = true`. Test: ningún `.pista.json` versionado trae token. |
| UX-002 semilla de bordes | RESUELTO | `routeArgs.semillaBordes = bordeSeed()`. Las tres semillas se reemplazan por «Variante 1·2·3» (pedido de Lucas), que fija desgaste, bordes y entorno. Default 1 = mismo resultado que antes (el config ya usaba `semilla_bordes: 1`). | Prueba B en `tests/ux_fase1.test.js`: semilla 1 ≠ 2 en `__bordesTipos` izq/der; misma semilla = mismo resultado; sin semilla = resultado anterior. |
| UX-001 panel «Entorno nuevo» | OCULTO | Panel oculto (`display:none`), código intacto. Sus valores solo se guardan en el proyecto (`app.js` `projectState → entorno`); la generación no los lee. «Vista previa ligera» queda oculta con el panel. Para integrarlo hace falta que `opt()`/`core` lean `ENTORNO_UI.valores()` sin duplicar densidad/rocas del panel clásico. | Captura `/tmp/ux_inicio.png` en la nube (panel no visible). |
| UX-005 objetos automáticos | RESUELTO | «Objetos reales» y «Alambrados» quedan deshabilitados (y atenuados, con su valor guardado) si «Objetos automáticos» está apagado. Las piedras NO dependen de ese interruptor: Lucas pidió piedras al azar siempre. | `autoObj_off_fences_disabled = true`. |
| UX-011 Borrar todo | RESUELTO | «Borrar todo» guarda el recorrido; «Deshacer punto» lo recupera. | `tras_borrar = 0`, `tras_deshacer = 2`. |
| UX-012 Descartar | RESUELTO | «Descartar» borra el autoguardado (copia en `generador-pistas-auto-descartado`) y ofrece «Recuperar lo descartado». | `recover_visible_tras_descartar = false`. |
| UX-010/025 estados | RESUELTO | «Ver en 3D», «Validar» y «Ver selección en 3D» deshabilitados sin resultado. Tras cargar un GPX: `fitBounds` con `maxZoom 16` y se actualiza `#hint`. El GPX/KML ahora es solo referencia (pedido de Lucas). | `inicio_botones_off = [true, true]`. |
| UX-014 íconos de capas | RESUELTO | Agregados `assets_ui/images/*.png` de Leaflet 1.9.4 (npm oficial). | El ícono de capas carga sin 404. |
| UX-015 controles Leaflet en 3D | RESUELTO | `body.v3d` oculta `.leaflet-control-container` mientras el visor 3D está abierto y los vuelve a mostrar al cerrarlo. | `leaflet_oculto_en_3d = none`, `leaflet_vuelve = block`. |

## Cambios de defaults (pedidos explícitos de Lucas, no de esta fase)
- Piedras al costado: salen siempre (antes dependían de «Objetos automáticos»).
- El preset de zona (Río Grande) ya no pone densidad de árboles en 0. Manda el usuario y, en automático, el satélite tramo por tramo.
- Bioma automático por zona del tramo: castores solo en Tierra del Fuego; barba de viejo e inclinación por viento solo en Patagonia, salvo que el usuario los cambie a mano.

## Hallazgos que ya existían (fuera de alcance)
- `docs/arboles/claude_v1/*` (texturas de la biblioteca) no está en git: en la versión web publicada daría 404. Revisar antes de publicar.

## Bloqueos
- Las instrucciones recibidas terminan en el ítem 7 de la Fase 1 («Restaurarlos…»). Las Fases 2 a 4 no llegaron, así que no se implementaron.
- No se generó ni exportó Parque Nacional ni `rio_grande_produccion`. Sin releases ni GitHub Pages.

## Validación de Fase 1 (scripts de la auditoría re-ejecutados)
Copias en `docs/evidence/ux_fase1/scripts/` (la evidencia original de la auditoría no se pisa), salida en `docs/evidence/ux_fase1/evidencia/`.
- Parte A: `token_en_projectState` «MLY|…» → **null**; `token_en_autoguardado` true → **false**; `recover_visible_tras_descartar` true → **false**; el primer Tab ahora arranca en el encabezado (antes en el panel oculto «Entorno nuevo»). Alto del panel Avanzado: 4453 → 3200 px. Adaptaciones del script: clics por JS sobre controles ocultos; el GPX ya no define el recorrido (decisión de Lucas, 10/12 13:18).
- Parte B (generación real + ZIP, Río Grande, 0,41 km): con variante 1 los bordes son **idénticos** a la auditoría (`209:417:AAAA…`, izq A 209 / der C 152 D 57), o sea que el default no cambió la geometría. Con variante 2: izq A 115 B 94 / der D 101 B 68 C 40, **cambio real**. Árboles: 0 → 41 instancias (pedido de Lucas, ver «Cambios de defaults»). ZIP 252,7 MB, 60 archivos, sin token. Sin errores de página.
- Parte C: `apagados_tras_reset` = `apagados_al_iniciar` (`geo_lomo_central`, `geo_cunetas_v5`) → **igual al config** (antes el reset los prendía).
- `tools/pipeline/ux_tester.py`: 30/30 (incluye fases 1 y 2).
- `node --test`: 135 bien / 17 fallas que ya existían.

Estado: **APROBADO por pruebas automáticas.** Validación visual y en Assetto Corsa: PENDIENTE (Lucas).
