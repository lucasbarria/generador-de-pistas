# Auditoría física de superficies — diciembre 2026

Fuente: `surfacesIni()`, `SURF`, `SIDE_SURF`, `wetFriction()` y `acKeyMap()` de `src/app.js`, ejecutados en Node (test `tests/superficies_auditoria.test.js`). Valores completos en `INVENTARIO_COMPLETO.md`.

**Regla de esta auditoría:** no se inventó ningún coeficiente. Los valores del generador son ESTIMADOS del proyecto. Las referencias externas se usan solo para comparar el **orden** y el **rango**, no para copiar números: AC no usa un μ absoluto (FRICTION es un multiplicador del agarre de la cubierta, 1 = asfalto de referencia).

## 1. Qué controla cada parámetro en AC

| Parámetro | Efecto | Fuente |
|---|---|---|
| FRICTION | Multiplicador de agarre; igual en todas las direcciones (AC no separa longitudinal y lateral) | Documentación de modding de AC (sitio hagn99, `surfaces-ini`) |
| DAMPING | «Factor de frenado»: resistencia a la rodadura | Ídem |
| DIRT_ADDITIVE | Marca la superficie como sucia. Sin CSP las cubiertas acumulan tierra y pierden agarre (informado: ~300 m con 1,0; ~800 m con 0,3) | Foro assettocorsamods.net (prueba de un modder en Pikes Peak 1930); coincide con la prueba propia del proyecto (~250 m) |
| _EXT_SURFACE_TYPE | Con CSP activa la física de ripio/pasto; sin tipo explícito CSP la activa sola si DIRT_ADDITIVE ≥ 0,7, o ≥ 0,3 con FRICTION < 0,9 | Wiki de CSP «Tracks – Surface tweaks» |
| SIN_HEIGHT / SIN_LENGTH | Ondulación senoidal del piso (vibración) | Documentación de modding de AC |
| IS_VALID_TRACK | 0 = fuera de pista (penalizaciones) | Ídem |

## 2. Hallazgos

| # | Hallazgo | Evidencia | Estado |
|---|---|---|---|
| F1 | **Barro (MUD) y tierra arcillosa (CLAY) se exportaban con DIRT_ADDITIVE=1 siendo pisos del camino.** En AC sin CSP las cubiertas se ensucian a los pocos cientos de metros y se pierde agarre. El mismo código ya lo prohibía para el ripio, pero CLAY y MUD quedaron en la lista de «sucios». MUD además lo pone solo el generador en los huellones de Aguas Blancas. | Código (`surfacesIni`), comentario del propio código con la prueba de AC del ripio, informe externo de foro | **IMPLEMENTADO — NO VALIDADO** (falta manejar un tramo de barro de >500 m en AC) |
| F2 | Colisiones de claves AC (una clave dentro de otra): con todas las superficies y los 27 costados posibles no hay ninguna. | Test automático | **APROBADO** |
| F3 | Lluvia sobre el asfalto mojado (WET): con lluvia plena, el asfalto seco (ROAD) baja a 0,871 y el asfalto «mojado» (WET) a 0,702. Ver §2b: representan cosas distintas. | Cálculo de `wetFriction` | **PENDIENTE** (validación al manejar) |
| F4 | El pasto (GRASS) no cambia con lluvia: rama muerta en `wetFriction` (ver §2b). Sí bajan las banquinas (`VERGE*`, −15 %). | Cálculo + historial git | **PENDIENTE** (defecto de implementación sin efecto en el camino) |
| F5 | El comentario de `SIDE_SURF` decía −3 % para la cuneta; el valor real es −15 %. | Código | **CORREGIDO** (solo el comentario) |
| F6 | Orden de agarre en seco: asfalto 0,99 > ripio 0,85 > pedregoso 0,80 > barro 0,55 > nieve 0,50 > hielo 0,25. Coincide con el orden de las tablas de referencia (asfalto seco ~0,9; ripio seco 0,6–0,7; arcilla seca 0,5–0,6; hielo/nieve ~0,2; hielo mojado ~0,1). | Test automático + Engineering Toolbox | **APROBADO** (orden). Los valores absolutos siguen siendo ESTIMADOS |
| F7 | Hielo (0,25) y nieve (0,50) relativos al asfalto (0,99): la referencia pone hielo seco/nieve ~0,2 sobre asfalto seco ~0,9 (≈ 0,22 relativo). El hielo del generador está dentro del rango; la nieve pisada está en la parte alta. | Engineering Toolbox | **APROBADO con reserva** (manejar) |
| F8 | Costados: la cuneta siempre tiene menos agarre que su piso (test) y DAMPING bajo (0,04) para no hacer trompo al tocarla. | Test automático | **APROBADO** |
| F9 | Charcos: PUDDLE 0,66 / POOL 0,60 con DAMPING 0,03 / 0,12; sin textura propia en `MATDEF` (usan la geometría del charco). | Código | **IMPLEMENTADO — NO VALIDADO** |
| F10 | AC no simula grava que se desplaza ni distinto agarre lateral/longitudinal. El ripio suelto se aproxima con menos FRICTION y algo de DAMPING. Es una limitación del juego, no del generador. | Documentación de AC | **BLOQUEADO** (límite de AC sin CSP) |

## 2b. Investigación de los puntos pendientes (segunda pasada, 10/12)

**Asfalto seco (ROAD) y asfalto mojado (WET).**
- ROAD sale del modo Asfalto del tramo, de las calles OSM pavimentadas o de una edición de superficie.
- WET solo aparece si alguien lo elige en el editor de superficie («Mojado»). El generador nunca lo pone solo, ni con lluvia.
- WET representa un tramo de asfalto que está mojado siempre, con cualquier clima. Tiene la geometría del asfalto, con algo de surcos de agua (`water 0.3`) y las mismas líneas pintadas.
- Con Clima «Lluvia», a ROAD se le aplica −12 % (el patrón `ROAD|KERB|ASPH`). A WET se le aplica el −10 % genérico, porque la clave WET no entra en ese patrón. El resultado es 0,871 y 0,702.
- Los dos valores no se contradicen: uno es asfalto seco que se mojó y el otro un tramo con agua permanente más la lluvia. **No se unifican ni se cambian sin manejar.** Estado: **PENDIENTE (validación al manejar)**.

**Pasto fuera de pista (GRASS) con lluvia.**
- El commit af6cf6f anuncia «pasto −15 %», y la expresión de `wetFriction` incluye GRASS.
- Pero la misma función devuelve 1 antes, para toda superficie con `off: true`, y GRASS la tiene. La rama del pasto quedó muerta.
- Sí se aplica a las banquinas (`VERGE*`), que son el pasto y la tierra pegados al camino.
- Clasificación: **defecto de implementación** respecto de lo declarado (no es una limitación de AC ni una decisión documentada).
- No tiene efecto sobre el camino. El −15 % es una estimación sin medir, así que no se corrige hasta decidir si el pasto fuera de pista debe mojarse. Estado: **PENDIENTE**.

## 3. Valores en seco y con lluvia plena (pisos del editor)

| Piso | FRICTION seco | Con lluvia | DAMPING | DIRT_ADDITIVE (antes → ahora) |
|---|---|---|---|---|
| ROAD asfalto | 0,99 | 0,871 | 0 | 0 |
| WET asfalto mojado | 0,78 | 0,702 | 0 | 0 |
| GRAVEL ripio | 0,85 | 0,765 | 0,002 | 0 |
| STONY pedregoso | 0,80 | 0,720 | 0,03 | 0 |
| LOOSE ripio suelto | 0,78 | 0,702 | 0,004 | 0 |
| CLAY tierra | 0,79 | 0,648 | 0,024 | **1 → 0** |
| MUD barro | 0,55 | 0,451 | 0,12 | **1 → 0** |
| SNOW nieve | 0,50 | 0,450 | 0,04 | 0 |
| ICE hielo | 0,25 | 0,225 | 0 | 0 |

La lluvia solo cambia la física con Clima «Lluvia» o «Después de la lluvia». Los porcentajes de `wetFriction` (−10 % ripio, −12 % asfalto, −18 % barro y arcilla, −15 % costados) son ESTIMADOS del proyecto.

## 4. Referencias

- Documentación de `surfaces.ini` de AC (hagn99, Google Sites): https://www.sites.google.com/site/hagn99/assettocorsa/modding/tracks/data/surfaces-ini
- Wiki de CSP, «Tracks – Surface tweaks»: https://github.com/ac-custom-shaders-patch/acc-extension-config/wiki/Tracks-%E2%80%93-Surface-tweaks
- Foro assettocorsamods.net, DIRT_ADDITIVE y cubiertas sucias: https://www.assettocorsamods.net/goto/post?id=22852
- Engineering Toolbox, coeficientes de tracción de cubiertas: https://www.engineeringtoolbox.com/amp/tractive-effort-d_1783.html
- hpwizard, fricción y resistencia a la rodadura: https://hpwizard.com/tire-friction-coefficient.html
