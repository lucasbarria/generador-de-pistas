# Inventario completo de superficies — diciembre 2026

Generado automáticamente desde `src/app.js` (tablas `SURF`, `MATDEF`, `SIDE_SURF`, `surfacesIni`, `wetFriction`) y `src/core.js` (`MAT`) el 10/12/2026, con el arreglo de DIRT_ADDITIVE ya aplicado. Nada de esta tabla está inventado: es lo que el generador escribe en `data/surfaces.ini` y en la malla.

**Origen de los valores físicos:** todos son ESTIMADOS por el proyecto (calibrados manejando en AC o elegidos a ojo). Ninguno sale de una medición del camino real. Ver `AUDITORIA_FISICA.md`.

## Resumen

- 30 superficies en `SURF` (física), 24 con definición central en `MATDEF` (física + geometría + textura).
- 9 elegibles en el editor de superficie (`ROAD_KEYS`): ROAD, STONY, GRAVEL, CLAY, WET, LOOSE, MUD, SNOW, ICE.
- 3 familias de costado generadas (cuneta `DITCH*`, cuneta húmeda `SOFT*`, banquina `VERGE*`) × el piso del camino → hasta 27 claves más.
- Además AC agrega siempre ROAD, GRASS, KERB y SAND (KERB y SAND con valores fijos en `surfacesIni`).

## Tabla de atributos (15 por superficie)

Columnas: 1 clave · 2 nombre · 3 categoría · 4 uso · 5 en editor · 6 material visual · 7 textura de detalle (cadena de respaldo) · 8 procedencia/licencia · 9 FRICTION seco · 10 FRICTION lluvia plena · 11 DAMPING · 12 SIN alto/largo · 13 DIRT_ADDITIVE · 14 IS_VALID_TRACK / CSP · 15 geometría (multiplicadores ≠ 1)

| 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| ROAD | Asfalto | calzada | camino | sí | asphalt | det_road: rg_west_dry_v4b → rg_west_dry_v4a → rg_west_dry → gravel_01_detail → rajatievix_detail → sora | Propia (fotos de Lucas, DECLARADO) + respaldo de Nikolas (permiso verbal, falta por escrito) | 0.99 | 0.871 | 0 | 0 / 0 | 0 | 1 | ondul 0.25, rut 0.12, berm 0, corrug 0, hole 0.12, deep 0.25, mound 0, erosion 0, water 0, morro 0.25, patch 1 |
| STONY | Pedregoso (huellas) | calzada | camino | sí | gravel | det_road_e: rg_east_dry_v4b → rg_east_dry | Propia (fotos de Lucas, DECLARADO) + respaldo de Nikolas (permiso verbal, falta por escrito) | 0.8 | 0.720 | 0.03 | 0.008 / 0.35 | 0 | 1 | mound 1.4 |
| STONYL | Pedregoso suelto (lomo y bordes) | calzada | camino | no | loose | det_road_e: rg_east_dry_v4b → rg_east_dry | Propia (fotos de Lucas, DECLARADO) + respaldo de Nikolas (permiso verbal, falta por escrito) | 0.74 | 0.666 | 0.05 | 0.012 / 0.3 | 0 | 1 | ondul 1.2, rut 0.6, berm 1.2, corrug 1.1, hole 0.9, mound 2 |
| GRAVEL | Ripio (huellas firmes) | calzada | camino | sí | gravel | det_road: rg_west_dry_v4b → rg_west_dry_v4a → rg_west_dry → gravel_01_detail → rajatievix_detail → sora | Propia (fotos de Lucas, DECLARADO) + respaldo de Nikolas (permiso verbal, falta por escrito) | 0.85 | 0.765 | 0.002 | 0.002 / 0.6 | 0 | 1 / GRAVEL FIRM | = ripio (todo 1) |
| DSLOPE | Cuneta: talud interior de ripio suelto | cuneta | costado/cuneta | no | — | det_loose: rg_gravel_loose | Propia (fotos de Lucas, DECLARADO) + respaldo de Nikolas (permiso verbal, falta por escrito) | 0.66 | 0.594 | 0.06 | 0.008 / 0.4 | 1 | 1 | = ripio (todo 1) |
| DBOT | Cuneta: fondo de tierra blanda | cuneta | costado/cuneta | no | — | det_ditch: rg_ditch_cracked_v4b → rg_ditch_cracked_v4a → oja | Propia (fotos de Lucas, DECLARADO) + respaldo de Nikolas (permiso verbal, falta por escrito) | 0.58 | 0.522 | 0.3 | 0.006 / 0.5 | 1 | 1 | = ripio (todo 1) |
| DWALL | Cuneta: talud exterior de tierra firme | cuneta | costado/cuneta | no | — | det_dirt: rg_tire_loose_soil → maasto_02 → maasto_01 → ruoho_p02 | Propia (fotos de Lucas, DECLARADO) + respaldo de Nikolas (permiso verbal, falta por escrito) | 0.7 | 0.630 | 0.02 | 0.004 / 0.6 | 1 | 1 | = ripio (todo 1) |
| GRAVELN | Ripio normal | calzada | camino | no | gravel | det_road: rg_west_dry_v4b → rg_west_dry_v4a → rg_west_dry → gravel_01_detail → rajatievix_detail → sora | Propia (fotos de Lucas, DECLARADO) + respaldo de Nikolas (permiso verbal, falta por escrito) | 0.79 | 0.711 | 0.035 | 0.005 / 0.5 | 0 | 1 | = ripio (todo 1) |
| BLOOSE | Borde: franja de ripio suelto | cuneta | costado/cuneta | no | — | det_loose: rg_gravel_loose | Propia (fotos de Lucas, DECLARADO) + respaldo de Nikolas (permiso verbal, falta por escrito) | 0.74 | 0.666 | 0.01 | 0.005 / 0.35 | 0 | 1 | = ripio (todo 1) |
| BANQ | Banquina ancha (tierra y ripio) | cuneta | costado/cuneta | no | — | det_dirt: rg_tire_loose_soil → maasto_02 → maasto_01 → ruoho_p02 | Propia (fotos de Lucas, DECLARADO) + respaldo de Nikolas (permiso verbal, falta por escrito) | 0.76 | 0.684 | 0.005 | 0.004 / 0.5 | 0 | 1 | = ripio (todo 1) |
| CORDON | Cordón de tierra removida | cuneta | costado/cuneta | no | — | det_dirt: rg_tire_loose_soil → maasto_02 → maasto_01 → ruoho_p02 | Propia (fotos de Lucas, DECLARADO) + respaldo de Nikolas (permiso verbal, falta por escrito) | 0.62 | 0.558 | 0.04 | 0.008 / 0.4 | 1 | 1 | = ripio (todo 1) |
| BANK | Banco de ripio (afuera de la curva) | calzada | camino | no | loose | det_road: rg_west_dry_v4b → rg_west_dry_v4a → rg_west_dry → gravel_01_detail → rajatievix_detail → sora | Propia (fotos de Lucas, DECLARADO) + respaldo de Nikolas (permiso verbal, falta por escrito) | 0.62 | 0.558 | 0.12 | 0.01 / 0.35 | 0 | 1 | ondul 1.2, rut 0.5, berm 1.5, corrug 1.2, hole 0.7, mound 2 |
| STONYN | Pedregoso normal | calzada | camino | no | gravel | det_road_e: rg_east_dry_v4b → rg_east_dry | Propia (fotos de Lucas, DECLARADO) + respaldo de Nikolas (permiso verbal, falta por escrito) | 0.77 | 0.693 | 0.045 | 0.01 / 0.32 | 0 | 1 | mound 1.4 |
| STONYB | Banco pedregoso (afuera de la curva) | calzada | camino | no | loose | det_road_e: rg_east_dry_v4b → rg_east_dry | Propia (fotos de Lucas, DECLARADO) + respaldo de Nikolas (permiso verbal, falta por escrito) | 0.6 | 0.540 | 0.14 | 0.014 / 0.3 | 0 | 1 | ondul 1.2, rut 0.5, berm 1.4, corrug 1.2, hole 0.8, mound 2.2 |
| WET | Mojado | calzada | camino | sí | wet | — | — (color/plantilla procedural) | 0.78 | 0.702 | 0 | 0 / 0 | 0 | 1 | ondul 0.25, rut 0.12, berm 0, corrug 0, hole 0.15, deep 0.25, mound 0, erosion 0, water 0.3, morro 0.25, patch 1 |
| CLAY | Tierra arcillosa | calzada | camino | sí | clay | det_dirt: rg_tire_loose_soil → maasto_02 → maasto_01 → ruoho_p02 | Propia (fotos de Lucas, DECLARADO) + respaldo de Nikolas (permiso verbal, falta por escrito) | 0.79 | 0.648 | 0.024 | 0.005 / 0.65 | 0 | 1 | rut 1.35, corrug 0.6, hole 1.25, mound 0.6, erosion 1.3, water 1.3 |
| LOOSE | Ripio suelto y piedras (centro y bordes) | calzada | camino | sí | loose | det_road: rg_west_dry_v4b → rg_west_dry_v4a → rg_west_dry → gravel_01_detail → rajatievix_detail → sora | Propia (fotos de Lucas, DECLARADO) + respaldo de Nikolas (permiso verbal, falta por escrito) | 0.78 | 0.702 | 0.004 | 0.003 / 0.5 | 0 | 1 / GRAVEL LOOSE | ondul 1.2, rut 0.6, berm 1.5, corrug 1.3, hole 0.8, mound 1.8 |
| MUD | Barro | calzada | camino | sí | mud | det_dirt: rg_tire_loose_soil → maasto_02 → maasto_01 → ruoho_p02 | Propia (fotos de Lucas, DECLARADO) + respaldo de Nikolas (permiso verbal, falta por escrito) | 0.55 | 0.451 | 0.12 | 0.012 / 0.9 | 0 | 1 | ondul 1.5, rut 1.8, corrug 0.3, hole 1.5, deep 1.3, mound 0.3, erosion 1.2, water 1.6 |
| SNOW | Nieve | calzada | camino | sí | snow | — | — (color/plantilla procedural) | 0.5 | 0.450 | 0.04 | 0.006 / 0.8 | 0 | 1 | ondul 0.6, rut 1.2, berm 0.4, corrug 0.2, hole 0.3, deep 0.2, mound 0.2, erosion 0, water 0, morro 0.5 |
| ICE | Hielo | calzada | camino | sí | ice | — | — (color/plantilla procedural) | 0.25 | 0.225 | 0 | 0 / 0 | 0 | 1 | ondul 0.3, rut 0.3, berm 0, corrug 0, hole 0.1, deep 0, mound 0, erosion 0, water 0, morro 0.3 |
| GRASS | Pasto | costado | fuera de pista | no | grass | det_grass: rg_edge_vegetation_v2 → rg_edge_vegetation → ruoho_02 → grass_01 … | Propia (fotos de Lucas, DECLARADO) + respaldo de Nikolas (permiso verbal, falta por escrito) | 0.6 | 0.600 | 0.03 | 0.01 / 0.7 | 1 | 0 / GRASS REGULAR | = ripio (todo 1) |
| POWDER | Nieve profunda | — | fuera de pista | no | powder | — | — (color/plantilla procedural) | 0.4 | 0.400 | 0.2 | 0.02 / 1.2 | 0 | 0 | sin MATDEF |
| ROCK | Roca | entorno | fuera de pista | no | — | det_rock: rg_shoulder_berm → kallio → kallio6 → kivet | Propia (fotos de Lucas, DECLARADO) + respaldo de Nikolas (permiso verbal, falta por escrito) | 0.85 | 0.850 | 0 | 0.015 / 0.6 | 0 | 0 | = ripio (todo 1) |
| SAND | Arena | — | fuera de pista | no | — | — | — (color/plantilla procedural) | 0.6 | 0.600 | 0.3 | 0.006 / 1 | 1 | 0 | sin MATDEF |
| DITCH | Cuneta | cuneta | fuera de pista | no | ditch | det_ditch: rg_ditch_cracked_v4b → rg_ditch_cracked_v4a → oja | Propia (fotos de Lucas, DECLARADO) + respaldo de Nikolas (permiso verbal, falta por escrito) | 0.55 | 0.550 | 0.12 | 0.012 / 0.6 | 0 | 0 | = ripio (todo 1) |
| WALL | Obstáculo | — | fuera de pista | no | — | — | — (color/plantilla procedural) | 0.3 | 0.300 | 0 | 0 / 0 | 0 | 0 | sin MATDEF |
| SOFT | Cuneta blanda (barro y agua) | cuneta | fuera de pista | no | — | det_ditch: rg_ditch_cracked_v4b → rg_ditch_cracked_v4a → oja | Propia (fotos de Lucas, DECLARADO) + respaldo de Nikolas (permiso verbal, falta por escrito) | 0.45 | 0.450 | 0.35 | 0.02 / 0.8 | 1 | 0 | = ripio (todo 1) |
| PUDDLE | Charco poco profundo | — | camino | no | — | — | — (color/plantilla procedural) | 0.66 | 0.594 | 0.03 | 0.004 / 0.6 | 0 | 1 | sin MATDEF |
| POOL | Charco profundo | — | camino | no | — | — | — (color/plantilla procedural) | 0.6 | 0.540 | 0.12 | 0.008 / 0.9 | 0 | 1 | sin MATDEF |
| WATER | Agua | — | fuera de pista | no | — | — | — (color/plantilla procedural) | 0.5 | 0.500 | 0.6 | 0.02 / 2 | 0 | 0 | sin MATDEF |

## Costados generados (cuneta, cuneta húmeda, banquina)

Se arman con `surfDef`: agarre del piso del camino menos un porcentaje fijo, un poco más de DAMPING y más vibración.

| Familia | Baja de agarre | DAMPING extra | Vibración × | DIRT_ADDITIVE |
|---|---|---|---|---|
| DITCH (Cuneta) | 15 % | +0.04 | 1.4 | 1 |
| SOFT (Cuneta húmeda) | 4 % | +0.02 | 1.6 | 1 |
| VERGE (Banquina) | 3 % | +0.005 | 1.2 | 0 |

Ejemplos (seco): DITCHGRAVEL FRICTION 0.722 DAMPING 0.042 · SOFTMUD FRICTION 0.528 DAMPING 0.14 · VERGEROAD FRICTION 0.960 DAMPING 0.005 · DITCHICE FRICTION 0.212 DAMPING 0.04.

**Nota:** el comentario del código sobre `SIDE_SURF` dice «−3 % / −4 % / −3 %», pero la cuneta (`DITCH`) baja 15 %. El valor vigente es el de la tabla (15 %); el comentario quedó viejo (desde el commit 65063f3); corregido el 10/12.

## Superficies sin definición central (`MATDEF`)

POWDER, SAND, WALL, PUDDLE, POOL, WATER: tienen física pero no textura de detalle ni multiplicadores de geometría propios. POWDER, SAND, WALL y WATER son de entorno/fuera de pista; PUDDLE y POOL los usa el agua del camino (charcos) con la geometría del charco.

## Texturas y procedencia

**Corrección del 10/12 (segunda pasada):** la columna 7 (`MATDEF.lib.det`) **no decide qué se ve**. Solo se usa en el informe de materiales. Lo que se ve en el camino exportado es esto:
- Ripio, pedregoso, ripio suelto, banco, tierra arcillosa y barro: la **tira continua del camino** (`rs_*`), pintada con la biblioteca de Río Grande (`RGLIB`), más la multicapa `ml_*` del modo foto.
- Asfalto, asfalto mojado, nieve y hielo: desde el arreglo de esta auditoría, su propio material (`asphalt`, `wet`, `snow`, `ice`). Antes también salían en la tira de ripio (ver `AUDITORIA_TRANSICIONES.md`, X1).
- Cunetas, banquinas y cordón: bandas laterales `sb_*` y texturas `ditchwall`, `ditchbot`, `verge`, `side_c`.

Por eso, el «asfalto con textura de detalle de ripio» del inventario es solo una etiqueta del informe, no un defecto visual por sí mismo. El defecto real era la tira.


La cadena de respaldo (columna 7) se resuelve en `RGLIB.PREF`: se usa la primera que exista. En la exportación normal (Río Grande y, desde el 10/12, cualquier lugar que no sea asfalto) gana siempre la primera `rg_*`, derivada de fotos propias de Lucas (fotos 6865/6866/6902 y otras, ver `assets/MANIFIESTO.csv` y `docs/LICENCIAS_ASSETS.md`). Las de respaldo (`maasto`, `ruoho`, `kallio`, `oja`, `rajatievix`…) vienen de la carpeta de Nikolas: permiso confirmado de palabra el 18/11/2026, **falta el permiso por escrito**.

No hay texturas duplicadas por lugar: cada superficie usa la misma textura en cualquier zona (pedido del 10/12).
