# Auditoría de transiciones de terreno — diciembre 2026

Cada transición se separa en tres capas, porque el generador las resuelve por separado:

- **Geometría:** forma de la malla. Entre dos pisos del camino, `surfMix` (core.js) mezcla los multiplicadores de relieve de `MATDEF` en ±8 m (16 m en total).
- **Textura:** lo que se ve.
- **Física:** la clave de `surfaces.ini`. En AC cambia de golpe en el borde de la malla; AC no tiene agarre gradual.

Estados: APROBADO / CORREGIDO / IMPLEMENTADO — NO VALIDADO / PENDIENTE / BLOQUEADO / RECHAZADO. «Visual AC» solo se marca con captura de Assetto Corsa nombrada en `AUDITORIA_VISUAL.md`.

## 1. Inventario de transiciones reales del sistema

| # | Transición | Dónde se arma | Geometría | Textura | Física |
|---|---|---|---|---|---|
| T1 | Piso ↔ piso del camino (edición «Superficie»: los 9 `ROAD_KEYS`, 72 combinaciones) | `surfaceAt` + `surfMix` | Mezcla en 16 m | **Antes:** ninguna. La tira continua se pintaba siempre de ripio. **Ahora:** ripio/tierra/barro siguen en la tira; asfalto, mojado, nieve y hielo usan su material, con borde neto en el límite | Corte neto |
| T2 | Huella firme ↔ lomo y bordes sueltos (GRAVEL↔LOOSE, STONY↔STONYL, GRAVELN, STONYN) | Carriles a lo ancho del camino | Relieve propio de cada carril | Máscara `RGMASK` (grava suelta, canto grueso) mezclada en la misma tira: continua | Corte por carril (cada rueda tiene lo que pisa) |
| T3 | Ripio ↔ manchas de pedregoso (GRAVEL/LOOSE → STONY) | `floorKey`: manchas de ~3 m (`mancha_m`) | Mezcla de 16 m de `surfMix` | Tira continua: la máscara pedregosa ya está en la foto | Corte cada mancha |
| T4 | Camino ↔ banquina (`VERGE*`) ↔ cuneta (`DITCH*`, `SOFT*`) ↔ talud ↔ terreno | Bandas laterales `sb_*` (core.js, `sideKey`) | Perfil transversal propio | Banda pintada a lo ancho (cuneta, cordón, banquina) | Costado = piso del camino −3 / −4 / −15 % |
| T5 | Ripio ↔ barro de huellones (MUD) | `PHOTOMAT.rutZoneAt` (Aguas Blancas) | Mezcla de 16 m | Tira continua (barro pintado como ripio húmedo) | Corte |
| T6 | Ripio ↔ nieve por altura (SNOW) | `surfaceAt` con `snowRoad` y `snowAlt` | Mezcla de 16 m | Igual que T1 (ahora con material de nieve propio) | Corte. **Sin histéresis**: si el camino sube y baja alrededor de la cota, puede alternar tramos cortos |
| T7 | Camino ↔ charco (PUDDLE / POOL) | Agua del camino | Hueco del charco | Textura de charco | Corte |
| T8 | Terreno ↔ terreno (pasto, bosque, campo, humedal, roca, arena, hielo, agua) | Splat del terreno, orden `LAND_ORDER` | — | Mezcla por pesos del splat | Corte por malla |
| T9 | Camino ↔ puente | `onBridge` | Sin banquina ni cuneta | Material del puente | — |
| T10 | Seco ↔ lluvia | Clima global: texturas oscurecidas, charcos y `wetFriction` | — | Global | Global (no hay transición dentro de la pista) |

## 2. Hallazgos

| # | Hallazgo | Evidencia | Estado |
|---|---|---|---|
| X1 | **El piso elegido no cambiaba la textura del camino.** `buildRoadStrips` calcula `matAt` (material por distancia) y no lo usa: pinta todas las mallas del camino con la foto de ripio. En la pista de prueba, las mallas ROAD, WET, SNOW e ICE salían con materiales `rs_0`, `rs_1`, `rs_3`, `rs_4` (tira de ripio). El texto de `materialsReport` dice «la textura del camino mezcla los dos materiales en manchas de ~10 m»: eso no ocurre. | Export en la nube: `evidencias/nube_antes_mallas_camino_export.json` | **CORREGIDO** para asfalto, mojado, nieve y hielo (`STRIP_OWN_MAT`). Falta verlo en AC (test280/281) |
| X2 | Después del arreglo, entre ripio y asfalto/nieve/hielo la textura cambia con borde neto en el límite de la edición, mientras la geometría se mezcla en 16 m. Para asfalto es coherente (el pavimento empieza en una línea). Para nieve y hielo sobre ripio no: en la realidad la nieve se adelgaza en manchones. | Código | **PENDIENTE** (transición en manchones nieve↔ripio dentro de la tira) |
| X3 | Barro (MUD) y tierra arcillosa (CLAY) siguen pintados con la foto de ripio, con más humedad de la máscara. No tienen textura propia en la tira. | Código | **PENDIENTE** (necesitan texturas nuevas de barro y tierra, ver `PENDIENTES.md`) |
| X4 | Física en corte neto en todas las transiciones (limitación de AC: una clave por malla). Con ±8 m de geometría mezclada, el cambio de agarre llega antes o después que el cambio de forma. | Código | **BLOQUEADO** (AC); a validar manejando que no se sienta un escalón |
| X5 | Nieve por altura sin histéresis (T6). | Código | **PENDIENTE** (no hay evidencia de que pase en una pista real; probar con un tramo que cruce la cota varias veces) |
| X6 | Costados: el agarre de la cuneta y la banquina sigue al piso del camino de ese punto, así que una cuneta junto a hielo tiene agarre de hielo menos 15 %. Es coherente. | Test automático | **APROBADO** (física) |

## 3. Matriz de transiciones del camino (T1)

Filas: piso de origen; columnas: piso de destino. G = geometría mezclada (código, 16 m). Tx = textura después del arreglo: «tira» = continua dentro de la foto de ripio; «borde» = cambio neto de material. Ninguna celda tiene todavía validación visual en AC. Las capturas de test277/280 cubren solo las 8 uniones consecutivas de la pista de prueba: ROAD→WET→GRAVEL→STONY→LOOSE→CLAY→MUD→SNOW→ICE.

| de \ a | ROAD | WET | GRAVEL | STONY | LOOSE | CLAY | MUD | SNOW | ICE |
|---|---|---|---|---|---|---|---|---|---|
| ROAD | — | G, borde | G, borde | G, borde | G, borde | G, borde | G, borde | G, borde | G, borde |
| WET | G, borde | — | G, borde | G, borde | G, borde | G, borde | G, borde | G, borde | G, borde |
| GRAVEL | G, borde | G, borde | — | G, tira | G, tira | G, tira | G, tira | G, borde | G, borde |
| STONY | G, borde | G, borde | G, tira | — | G, tira | G, tira | G, tira | G, borde | G, borde |
| LOOSE | G, borde | G, borde | G, tira | G, tira | — | G, tira | G, tira | G, borde | G, borde |
| CLAY | G, borde | G, borde | G, tira | G, tira | G, tira | — | G, tira | G, borde | G, borde |
| MUD | G, borde | G, borde | G, tira | G, tira | G, tira | G, tira | — | G, borde | G, borde |
| SNOW | G, borde | G, borde | G, borde | G, borde | G, borde | G, borde | G, borde | — | G, borde |
| ICE | G, borde | G, borde | G, borde | G, borde | G, borde | G, borde | G, borde | G, borde | — |

Lectura: «tira» entre pisos de tierra/ripio es continua, pero también significa que **no se ve el cambio** (CLAY y MUD lucen como ripio: X3). «borde» es correcto para asfalto; para nieve y hielo es PENDIENTE (X2).
