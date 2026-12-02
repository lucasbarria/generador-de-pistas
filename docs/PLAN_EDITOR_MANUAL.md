# PLAN_EDITOR_MANUAL — editor de tramos a mano (DISEÑO, sin implementar)

Claude, 1/12/2026. Pedido de Lucas: poder **recrear un tramo a mano**: por tramo/segmento
elegir pasto (sí/no, tipo, densidad, altura), árboles (tipo, cantidad), cunetas (forma A/B/C/D,
profundidad) y piso (textura/variante), con UI en el generador. Este documento diseña la
solución sobre la arquitectura actual; NO toca código todavía.

## 0. Reglas del diseño

- Cada edición es **por tramo (d0..d1) y por lado** (izq/der/ambos). Los tramos conviven con
  lo automático: donde no hay edición manda lo de siempre (OSM + procedural + ruido).
- Todo entra por los mecanismos QUE YA EXISTEN: `S.edits` + `edPushUndo` (undo/redo),
  `o.sectionAt(d, sd)` (overlays de sección), `o.bordes.variantes` (sorteo por tramos) y el
  `.pista.json` (`edits` ya se guarda/carga). Nada de rutas nuevas ni formatos paralelos.
- La física (race.ini/controls.ini personales) y las pistas instaladas no se tocan: el editor
  cambia la GEOMETRÍA/VISUAL del proyecto, no el entorno de captura.

## 1. Modelo de datos (en el .pista.json, lista `edits`)

Nuevo tipo de edit `seg` (hoy `edits` ya persiste cambios de tramo):

```jsonc
{ "t": "seg", "d0": 120, "d1": 260, "lado": "ambos",   // | "izq" | "der"
  "pasto":   { "on": true, "tipo": "corto|coiron|alto|mata", "densidad": 0..2, "altura_m": 0..0.8 },
  "arboles": { "tipo": "lenga|nire|muerto|mixto", "cantidad": 0..3 },   // multiplicador del bosque
  "cuneta":  { "forma": "A|B|C|D|ninguna", "profundidad_m": 0.03..0.30, "cordon": true },
  "piso":    { "variante": "tierra|ripio|pedregoso|barro", "tono": -25..+25, "piedras": 0..2 } }
```

- Todo opcional: lo que no está en el bloque hereda lo automático de ese tramo.
- Un tramo editado **parte** el rango si se solapa con otro (mismo recorte que hace hoy
  `sectionAt` con las secciones de cuneta).
- La `d` se mide sobre el eje del recorrido (misma métrica que el slider de trazado actual),
  así el editor y las capturas hablan del mismo "km".

## 2. Integración con lo existente (dónde se engancha cada cosa)

| Pedido | Mecanismo actual | Cambio previsto |
|---|---|---|
| Cuneta forma/prof | `core.js` perfiles A/B/C/D + `variantes_cuneta` (sorteo por tramos) + `o.sectionAt` (override manual de `ditch` por sección) | extender `sectionAt` para devolver también `forma` y `prof` (hoy sólo `ditch`); el sorteo de variantes consulta primero los tramos editados |
| Pasto por tramo | `SIDECAT.typeAt(d, sd)` elige side_a..d con ruido; matas `TREES_tufts` usan `SIDECAT.TYPES[..]`; GrassFX usa materiales | un `segAt(d, sd)` lookup antes de `typeAt`: si el tramo dice `pasto.on=false` no se siembran matas ni GrassFX en ese tramo; `tipo` fuerza un side_* fijo; `densidad`/`altura` escalan `tp.tuft` y `sz` (ya son parámetros del bucle de matas) |
| Árboles por tramo | bosque por OSM/ruido (`forestAt`), BIB_* por densidad global | `segAt(d).arboles`: `cantidad=0` corta la siembra en el tramo; `tipo` elige la variante BIB (lenga/nire/muerto) del catálogo ya cargado |
| Piso por tramo | tiras `rs_*` pintadas por `buildRoadStrips` + máscara `mk_rs_*` con zonas `zM.stony` (v18) | `segAt(d).piso` fija `variante/tono/piedras` de la tira: reusa el campo `zM.stony` (ya mezcla tierra fina ↔ piedra por tramos de 80-300 m) y el `tono` macro (ya existe `tono` en el pintado); `variante` cambia la curva/SD del tile, no el DDS (mismo piso base) |
| Undo/persistencia | `S.edits` + `edPushUndo` + guardar/cargar `.pista.json` | igual que los edits actuales: apilar/quitar/serializar |

Nada de esto requiere tocar el export ni el KN5: son los mismos productores de mallas, sólo
parametrizados por tramo.

## 3. UI en el generador

Panel nuevo "Tramos a mano" en el aside (patrón de `entorno_ui.js` / panel de entorno,
`ENTORNO_UI` ya es el precedente de panel externo montado por build.py):

1. **Selección del tramo**: dos sliders d0/d1 sobre el largo del recorrido + botones
   "tramo actual de la cámara"/"tomar del clic en la vista 3D" (ray-cast sobre la malla del
   camino; el visor ya tiene picking de objetos). Mostrar el tramo resaltado en el visor
   (una franja de color sobre el suelo, mesh efímero como el `outline` actual).
2. **Lado**: selector izq/der/ambos (igual que el selector de lado del panel de cunetas).
3. **Controles por grupo** (todos con defaults "auto" y visible sólo si se despliega):
   - Pasto: sí/no, tipo (corto/coirón/alto/mata), densidad 0-2, altura 0-0,8 m.
   - Árboles: tipo, cantidad 0-3 (escala del bosque).
   - Cuneta: forma A/B/C/D/ninguna, profundidad 3-30 cm, cordón sí/no.
   - Piso: variante (tierra/ripio/pedregoso/barro), tono ±25 %, piedras 0-2.
4. **Aplicar** regenera SOLO las mallas afectadas (los generadores ya repintan por rango:
   `repaintStrips(range)`); log con `log()` como el resto; **Deshacer** vía `edPushUndo`.
5. Listado de tramos editados (d0-d1, lado, resumen) con editar/borrar cada uno.

## 4. Orden de implementación propuesto (cuando se apruebe)

1. `segAt(d, sd)` + serialización en `edits` (sin UI: probar por consola con un .pista.json).
2. Cuneta por tramo (extender `sectionAt`; ya tiene la estructura de override).
3. Pasto y árboles (filtros en los bucles de siembra; barato).
4. Piso por tramo (enganchar en `buildRoadStrips`/`zM`).
5. UI del panel (último, sobre lo ya funcional).
6. Sonda headless de verificación (como `tests/side_profiles.test.js`: aplicar un edit y
   assert de lo que cambia/no cambia) + una captura AC de control.

## 5. Riesgos y límites declarados

- El sorteo automático sigue existiendo FUERA de los tramos editados: dos tramos contiguos
  con y sin edición pueden diferir en el borde; se pide transición (ya existe el fundido de
  5-15 m de `variantes_cuneta`, se reutiliza).
- `piso.variante` cambia TONO/piedras del mismo DDS base (no hay DDS por tramo: mantendría
  el requisito de Lucas de "un solo piso").
- La UI no toca el modo `pick`/GPX ni el flujo de export; si un proyecto no tiene `edits`
  el archivo no cambia (compatibilidad total hacia atrás).
- Todo PROVISIONAL como el resto de la config (marcado `estado` en el JSON).
