# E1 — Física efectiva de las superficies (10/12/2026)

## Cómo se arma el valor que llega a AC
1. `SURF` en `src/app.js` declara FRICTION/DAMPING/SIN de cada clave.
2. `build.py` incrusta `config/parametros_fisicos.json` en la app (`/*PHYS*/`).
3. Al cargar, `if (PHYS && PHYS.superficies)` **pisa** `SURF[k]` con friction/damping/sin/dirt/tipo CSP de ese archivo.
4. `surfacesIni()` escribe `data/surfaces.ini` (con `wetFriction` si el clima es Lluvia/Después de la lluvia) y `acKeyMap()` intercala `_` en las claves que contienen a otra.

Herramienta reproducible: `node tools/pipeline/superficies_efectivas.js [surfaces.ini instalado]` (aplica el paso 3 igual que la app y compara).

## Las claves corregidas en el inventario
`parametros_fisicos.json` define 14 claves; **11 cambian FRICTION o DAMPING** (STONY, STONYL, GRAVEL, GRAVELN, LOOSE, BANK, STONYN, STONYB, DSLOPE, DBOT, DWALL) y **3 solo agregan tipo CSP y DIRT** (BLOOSE, BANQ, CORDON). El informe del 10/12 hablaba de «13»: el número exacto es 11 + 3 = 14. El inventario de `superficies_2026_12` (commit 3bf2a04) mostraba los valores declarados, no los efectivos: queda reemplazado por esta tabla (no se reescribe el archivo viejo).

## Valores declarados → efectivos → instalados en ux254
| Clave interna | Clave AC | Declarado SURF (FRICTION / DAMPING) | parametros_fisicos.json | Compilado y exportado hoy | DIRT | Pista válida | CSP | Con lluvia plena | Instalado en ux254 (FRICTION / DAMPING / DIRT) |
|---|---|---|---|---|---|---|---|---|---|
| ROAD | ROAD | 0.99 / 0 | — | 0.99 / 0 | 0 | 1 | — | 0.871 | 0.99 / 0 / dirt 0 |
| STONY | STONY | 0.8 / 0.03 | 0.85 / 0 **(pisa)** | 0.85 / 0 | 0 | 1 | GRAVEL FIRM | 0.765 | 0.85 / 0 / dirt 0 |
| STONYL | ST_ON_YL | 0.74 / 0.05 | 0.78 / 0 **(pisa)** | 0.78 / 0 | 0 | 1 | GRAVEL REGULAR | 0.702 | 0.78 / 0 / dirt 0 |
| GRAVEL | GRAVEL | 0.85 / 0.002 | 0.9 / 0 **(pisa)** | 0.9 / 0 | 0 | 1 | GRAVEL FIRM | 0.81 | 0.9 / 0 / dirt 0 |
| DSLOPE | DSLOPE | 0.66 / 0.06 | 0.72 / 0.01 **(pisa)** | 0.72 / 0.01 | 0 | 1 | GRAVEL LOOSE | 0.648 | 0.72 / 0.01 / dirt 0 |
| DBOT | DBOT | 0.58 / 0.3 | 0.62 / 0.08 **(pisa)** | 0.62 / 0.08 | 1 | 1 | GRAVEL LOOSE | 0.558 | 0.62 / 0.08 / dirt 1 |
| DWALL | DW_AL_L | 0.7 / 0.02 | 0.7 / 0.03 **(pisa)** | 0.7 / 0.03 | 1 | 1 | GRAVEL LOOSE | 0.63 | 0.7 / 0.03 / dirt 1 |
| GRAVELN | GR_AV_EL_N | 0.79 / 0.035 | 0.82 / 0 **(pisa)** | 0.82 / 0 | 0 | 1 | GRAVEL FIRM | 0.738 | 0.82 / 0 / dirt 0 |
| BLOOSE | BL_OO_SE | 0.74 / 0.01 | 0.74 / 0.01 | 0.74 / 0.01 | 0 | 1 | GRAVEL LOOSE | 0.666 | 0.74 / 0.01 / dirt 0 |
| BANQ | BANQ | 0.76 / 0.005 | 0.76 / 0.005 | 0.76 / 0.005 | 0 | 1 | GRAVEL REGULAR | 0.684 | 0.76 / 0.005 / dirt 0 |
| CORDON | CORDON | 0.62 / 0.04 | 0.62 / 0.04 | 0.62 / 0.04 | 1 | 1 | SAND LOOSE | 0.558 | 0.62 / 0.04 / dirt 1 |
| BANK | BANK | 0.62 / 0.12 | 0.66 / 0.05 **(pisa)** | 0.66 / 0.05 | 0 | 1 | GRAVEL LOOSE | 0.594 | 0.66 / 0.05 / dirt 0 |
| STONYN | ST_ON_YN | 0.77 / 0.045 | 0.82 / 0 **(pisa)** | 0.82 / 0 | 0 | 1 | GRAVEL REGULAR | 0.738 | 0.82 / 0 / dirt 0 |
| STONYB | ST_ON_YB | 0.6 / 0.14 | 0.66 / 0.05 **(pisa)** | 0.66 / 0.05 | 0 | 1 | GRAVEL LOOSE | 0.594 | 0.66 / 0.05 / dirt 0 |
| WET | WET | 0.78 / 0 | — | 0.78 / 0 | 0 | 1 | — | 0.702 | 0.78 / 0 / dirt 0 |
| CLAY | CLAY | 0.79 / 0.024 | — | 0.79 / 0.024 | 0 | 1 | — | 0.648 | 0.79 / 0.024 / dirt 1 |
| LOOSE | LOOSE | 0.78 / 0.004 | 0.78 / 0 **(pisa)** | 0.78 / 0 | 0 | 1 | GRAVEL REGULAR | 0.702 | 0.78 / 0 / dirt 0 |
| MUD | MUD | 0.55 / 0.12 | — | 0.55 / 0.12 | 0 | 1 | — | 0.451 | 0.55 / 0.12 / dirt 1 |
| SNOW | SNOW | 0.5 / 0.04 | — | 0.5 / 0.04 | 0 | 1 | — | 0.45 | 0.5 / 0.04 / dirt 0 |
| ICE | ICE | 0.25 / 0 | — | 0.25 / 0 | 0 | 1 | — | 0.225 | 0.25 / 0 / dirt 0 |
| GRASS | GRASS | 0.6 / 0.03 | — | 0.6 / 0.03 | 1 | 0 | GRASS REGULAR | 0.6 | 0.6 / 0.03 / dirt 1 |
| POWDER | POWDER | 0.4 / 0.2 | — | 0.4 / 0.2 | 0 | 0 | — | 0.4 | no está |
| ROCK | ROCK | 0.85 / 0 | — | 0.85 / 0 | 0 | 0 | — | 0.85 | no está |
| SAND | SAND | 0.6 / 0.3 | — | 0.6 / 0.3 | 1 | 0 | — | 0.6 | 0.6 / 0.3 / dirt 1 |
| DITCH | DITCH | 0.55 / 0.12 | — | 0.55 / 0.12 | 0 | 0 | — | 0.55 | no está |
| WALL | WALL | 0.3 / 0 | — | 0.3 / 0 | 0 | 0 | — | 0.3 | 0.3 / 0 / dirt 0 |
| SOFT | SOFT | 0.45 / 0.35 | — | 0.45 / 0.35 | 1 | 0 | — | 0.45 | no está |
| PUDDLE | PUDDLE | 0.66 / 0.03 | — | 0.66 / 0.03 | 0 | 1 | — | 0.594 | 0.66 / 0.03 / dirt 0 |
| POOL | POOL | 0.6 / 0.12 | — | 0.6 / 0.12 | 0 | 1 | — | 0.54 | 0.6 / 0.12 / dirt 0 |
| WATER | WATER | 0.5 / 0.6 | — | 0.5 / 0.6 | 0 | 0 | — | 0.5 | 0.5 / 0.6 / dirt 0 |
| DITCHROAD | DI_TC_HR_OA_D | derivada | — | 0.842 / 0.04 | 1 | 1 | — | 0.715 | no está |
| DITCHSTONY | DI_TC_HS_TO_NY | derivada | — | 0.722 / 0.04 | 1 | 1 | GRAVEL LOOSE | 0.614 | no está |
| DITCHGRAVEL | DI_TC_HG_RA_VE_L | derivada | — | 0.765 / 0.04 | 1 | 1 | GRAVEL LOOSE | 0.65 | no está |
| DITCHCLAY | DI_TC_HC_LA_Y | derivada | — | 0.671 / 0.064 | 1 | 1 | — | 0.571 | no está |
| DITCHWET | DI_TC_HW_ET | derivada | — | 0.663 / 0.04 | 1 | 1 | — | 0.564 | no está |
| DITCHLOOSE | DI_TC_HL_OO_SE | derivada | — | 0.663 / 0.04 | 1 | 1 | GRAVEL LOOSE | 0.564 | no está |
| DITCHMUD | DI_TC_HM_UD | derivada | — | 0.468 / 0.16 | 1 | 1 | — | 0.397 | no está |
| DITCHSNOW | DI_TC_HS_NO_W | derivada | — | 0.425 / 0.08 | 1 | 1 | — | 0.361 | no está |
| DITCHICE | DI_TC_HI_CE | derivada | — | 0.212 / 0.04 | 1 | 1 | — | 0.181 | no está |
| SOFTROAD | SO_FT_RO_AD | derivada | — | 0.95 / 0.02 | 1 | 1 | — | 0.779 | no está |
| SOFTSTONY | SO_FT_ST_ON_Y | derivada | — | 0.816 / 0.02 | 1 | 1 | GRAVEL LOOSE | 0.669 | no está |
| SOFTGRAVEL | SO_FT_GR_AV_EL | derivada | — | 0.864 / 0.02 | 1 | 1 | GRAVEL LOOSE | 0.708 | no está |
| SOFTCLAY | SO_FT_CL_AY | derivada | — | 0.758 / 0.044 | 1 | 1 | — | 0.622 | no está |
| SOFTWET | SO_FT_WE_T | derivada | — | 0.749 / 0.02 | 1 | 1 | — | 0.614 | no está |
| SOFTLOOSE | SO_FT_LO_OS_E | derivada | — | 0.749 / 0.02 | 1 | 1 | GRAVEL LOOSE | 0.614 | no está |
| SOFTMUD | SO_FT_MU_D | derivada | — | 0.528 / 0.14 | 1 | 1 | — | 0.433 | no está |
| SOFTSNOW | SO_FT_SN_OW | derivada | — | 0.48 / 0.06 | 1 | 1 | — | 0.394 | no está |
| SOFTICE | SO_FT_IC_E | derivada | — | 0.24 / 0.02 | 1 | 1 | — | 0.197 | no está |
| VERGEROAD | VE_RG_ER_OA_D | derivada | — | 0.96 / 0.005 | 0 | 1 | — | 0.816 | no está |
| VERGESTONY | VE_RG_ES_TO_NY | derivada | — | 0.825 / 0.005 | 0 | 1 | GRAVEL LOOSE | 0.701 | no está |
| VERGEGRAVEL | VE_RG_EG_RA_VE_L | derivada | — | 0.873 / 0.005 | 0 | 1 | GRAVEL LOOSE | 0.742 | 0.873 / 0.005 / dirt 0 |
| VERGECLAY | VE_RG_EC_LA_Y | derivada | — | 0.766 / 0.029 | 0 | 1 | — | 0.651 | no está |
| VERGEWET | VE_RG_EW_ET | derivada | — | 0.757 / 0.005 | 0 | 1 | — | 0.643 | no está |
| VERGELOOSE | VE_RG_EL_OO_SE | derivada | — | 0.757 / 0.005 | 0 | 1 | GRAVEL LOOSE | 0.643 | 0.757 / 0.005 / dirt 0 |
| VERGEMUD | VE_RG_EM_UD | derivada | — | 0.533 / 0.125 | 0 | 1 | — | 0.453 | 0.533 / 0.125 / dirt 0 |
| VERGESNOW | VE_RG_ES_NO_W | derivada | — | 0.485 / 0.045 | 0 | 1 | — | 0.412 | 0.485 / 0.045 / dirt 0 |
| VERGEICE | VE_RG_EI_CE | derivada | — | 0.242 / 0.005 | 0 | 1 | — | 0.206 | 0.242 / 0.005 / dirt 0 |

**Comparación con el `surfaces.ini` instalado de `rio_grande_ux254`:** coincide en todas las claves salvo DIRT_ADDITIVE de CLAY y MUD (1 instalado → 0 hoy), que es el arreglo del 10/12 (se conserva). Las claves que figuran «no está» son pisos o costados que ux254 no usó.

Estado: **IMPLEMENTADO Y VALIDADO EN CÓDIGO** (inventario efectivo). **PENDIENTE DE VALIDACIÓN EN AC** (aplicado al conducir).

## Mallas del KN5 → clave de superficie
- Reproducción en la nube (pista de superficies de 0,43 km, mismo código): 543 mallas, 271 físicas (nombre con número), **0 sin clave, 0 ambiguas**. Detalle por clave y material: `evidencias/nube_kn5_mallas_por_clave.json`. Herramienta: `python -m tools.pipeline.kn5_mallas <kn5> <surfaces.ini> <salida.json>` (lee en streaming, sirve para KN5 de >1 GB).
- **KN5 instalado de `rio_grande_ux254` (1,14 GB), leído en la PC en solo lectura (20:01): 2050 mallas, 1117 físicas, 0 sin clave, 0 ambiguas.** Cada piso tiene sus mallas con su clave (ROAD 10, WET 9, GRAVEL 37, STONY 18, LOOSE 77, CLAY 27, MUD 11, SNOW 9, ICE 9) y **todas las del camino usan materiales `rs_*`** (la tira con la foto de ripio): la física estaba bien asignada y lo visual era igual en todos los pisos. Evidencia: `evidencias/ux254_kn5_mallas_por_clave.json`. Estado: **APROBADO (asignación física en el KN5)**.

## CSP
`extension\config\surfaces_fx.ini` (configuración base): `ENABLED=0` → `_EXT_SURFACE_TYPE` no cambia la física. No se tocó ninguna configuración global. Si Lucas activó SurfacesFX en `Documentos\Assetto Corsa\cfg\extension\`, cambia: no se pudo ver (carpeta no conectada).

## Telemetría por rueda
App Lua nueva y aislada `tools/ac_apps/rg_superficies/` (no se tocó `rg_cal`, que es Python y está fuera de las carpetas conectadas): por rueda, `surfaceType`, `surfaceSectorID`, `surfaceGrip`, `tyreDirty`, `slipRatio`, `slipAngle`, `ndSlip`, `angularSpeed`; más tiempo, distancia, posición, km/h y pedales, a 20 Hz, a CSV. Los campos que la versión de CSP no exponga quedan vacíos (lectura con `pcall`). Resumen: `python -m tools.pipeline.analizar_rg_superficies <csv> <largo_m>`. Estado: **IMPLEMENTADO, NO PROBADO EN AC** (los nombres de campo salen del SDK de CSP; no se pudo leer la definición exacta de `ac.StateWheel` desde acá).

## Matriz de conducción (para Lucas) — ver `03_PRUEBAS_EN_AC.md`
