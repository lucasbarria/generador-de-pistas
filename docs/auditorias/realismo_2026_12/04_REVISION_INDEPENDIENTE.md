# Revisión independiente (agente revisor, solo lectura) — 10/12/2026

Un agente separado revisó `63facd3..37176ea` sin haber escrito el código, con scripts propios en `/tmp/rv` (`Core.buildRoute` con un relieve sintético). Resultado y qué se hizo con cada punto (commit `f27e30a`):

| # | Hallazgo del revisor | Gravedad | Verificación propia | Acción |
|---|---|---|---|---|
| 1 | Las filas intermedias de 0,5 m de la calzada **nunca recibían relieve** (`addRelief` usaba `W[i fraccionario]` → NaN): la malla era un «peine», con baches/huellas solo en las filas cada 2 m. Bug anterior a este proyecto. | ALTA | Confirmado: diferencia malla–`meshH` de 1,7 cm en filas intermedias, 0 en estaciones | **CORREGIDO**: ancho interpolado (`Wat`). Cambia la MALLA FÍSICA de todas las pistas (el relieve ahora es continuo, como decía el comentario original). **PENDIENTE DE VALIDACIÓN EN AC** (manejar). |
| 2 | Costo: `meshH` recalculaba `RELIEF.at` por cada vértice de calco (×13 llamadas) | ALTA | Confirmado | **CORREGIDO**: caché por fila (0,5 m) y columna de la malla; altura exacta a la de la malla (test `rodadas_core`: diferencia 0). Las llamadas de relieve suben ~×4 por el punto 1 (es el costo de la malla correcta). |
| 3 | Las bandas de 0,4–0,5 m se muestrean mal con columnas cada 0,35 m | MEDIA | De acuerdo | **CORREGIDO**: para la malla se usa una banda ≥ 0,34 m de medio ancho y labio más ancho (`at(..., geo=true)`); el calco visual conserva el ancho fino. |
| 4 | La rodada principal no coincidía con la huella hundida/pintada de la máscara | MEDIA | Confirmado | **CORREGIDO**: `RGMASK.centros(d, hw)` y la principal de RODADAS toma esos centros y esa separación (`sepArr`). La trocha del control afecta a las secundarias. |
| 5 | Proyectos viejos: rodadas encendidas por defecto; controles `rod_*` no se reponían al abrir otro proyecto; tooltip de tranquera decía 4 m | MEDIA | Confirmado | Reposición de valores por defecto al abrir proyectos sin esos controles y tooltip corregidos. **Decisión:** las rodadas quedan encendidas también en proyectos viejos (el pedido es que funcione en cualquier tramo); las tranqueras pasan a 3,5 m (corrección pedida). Documentado. |
| 6 | En zonas de huellones (`rutAt`) no se dibuja calco | MEDIA | Confirmado | **NO IMPLEMENTADO** (esas zonas tienen su propia malla de surcos); pendiente. |
| 7 | Previa ≠ export en asfalto/tierra/barro; barro doblemente oscurecido; textura generada recalculada en cada export | MEDIA | Confirmado | Barro sin el oscurecido de clima extra; caché de texturas generadas. Previa ≠ export: **documentado**, pendiente. |
| — | Calcos hasta 9 cm fuera del camino | BAJA | Confirmado | **CORREGIDO** (centro limitado por el medio ancho real del calco; test). |
| — | 3–4× más charcos por las huellas secundarias | BAJA | Confirmado | **CORREGIDO** (secundarias ×0,25). |
| — | `fade_rodada*` faltaba en `SOAKING_MATERIALS` (CSP RainFX) | BAJA | Confirmado | **CORREGIDO**. |
| — | Trocha vacía → 1,1 m | BAJA | Confirmado | **CORREGIDO** (vacío = 1,5). |
| — | Brillo de hielo/asfalto mojado en calcos (clase de material), circuitos cerrados (salto en la largada), máscara pintada oscurece secundarias (solo modo no-foto) | BAJA | — | **PENDIENTE** (documentado). |
| — | Tests débiles (curvas, 50 km solo de rodadas.js) | — | De acuerdo | Se agregó `tests/rodadas_core.test.js` (integración con el núcleo: sin NaN, calcos dentro del camino, altura exacta, compatibilidad sin rodadas, llamadas de relieve). |

Captura en AC (test282): las vistas «window» se ubican en el marco del auto estacionado y en línea recta: con la pista que sube 3 m quedaron bajo tierra a partir de ~130 m. No es un defecto de la pista. Se generaron vistas con altura y curva reales del trazado (`vistas_sup2.json`, `vistas_rod2.json`) para los tests 284/285.
