# Auditoría — Proyecto integral de realismo (09/12/2026)

Estado de cada punto del pedido de Lucas contra el código de `integration/phase-2-final`.
Leyenda: **HAY** = ya existe en el código · **NUEVO** = agregado en esta sesión · **FALTA** = no existe · **SIN VALIDAR** = compila y pasa tests, pero no se vio en Assetto Corsa.

| # | Sistema | Estado | Dónde / evidencia |
|---|---|---|---|
| 1-3 | Superficies, huellas, ripio suelto | HAY (validado visualmente test231–234) | `core.js` zonas huella/centro/entreHuellaYBorde/banquina/banco con densidad de piedras propia; `huellaCanvas` (app.js); franjas físicas T/N/L/B (`BKEY`) |
| 4-5 | Tierra y barro / huellones | HAY (sin validar físicamente) | `SURF` CLAY/MUD, `o.rutAt` → malla de 21 columnas con surcos (core.js) |
| 6 | Física por superficie | HAY, validación manejando PENDIENTE | `docs/FLOOR_PHYSICS_AUDIT.md` |
| — | Serrucho | HAY (geometría, no solo normal map) | `GEO_DEF.corrug`, contexto `BZ` (frenada) y `K` (curvas) en `ctxAt`; secciones cada 0,5 m (`subSecs`) |
| 7-8 | Lluvia, charcos, cunetas | HAY la parte del generador; RainFX BLOQUEADO (CSP 0.2.11 sin RainFX) | `entorno.js [RAIN_FX]`, `docs/RAIN_SYSTEM.md` |
| 9 | Vegetación regional | HAY biblioteca L_REN/L_ADU/NIRE/ARB/L_CAI + coirón/calafate | `biblioteca.js`, `objetos.js NAT_T` |
| 11 | Árboles inclinados por viento | NUEVO, SIN VALIDAR | `treeLean` (0/0,6/1/1,4), dirección `windAz` (0 = copas al este por viento del oeste); biblioteca y procedurales; base y choque fijos |
| — | Barba de viejo (Usnea) | NUEVO, SIN VALIDAR | material `usnea` (alpha), `makeUsneaTex()`, mechones en corteza >1,6 m; se moja con lluvia |
| 12 | Turberas y mallines | HAY (bioma "Zona húmeda", `landAt === 'wetland'`) | ubicación según mapa, no al azar |
| 13 | Bosque con castores | NUEVO, SIN VALIDAR | `castorAt` (app.js): solo bosque a <35 m de agua/mallín del mapa; árboles muertos en pie (variantes secas), troncos caídos, claros; nunca a <45 m del camino. Selector Moderado/Fuerte |
| 14 | Estaciones | Verano/invierno HAY · Otoño NUEVO (lengas rojas/naranjas/amarillas por manchones) · Primavera FALTA como época propia | `autumnTint()` |
| 15 | Nieve por altura | HAY (`snow`, `snowAlt`, bioma Montaña) | |
| 16-17 | Alambrados, carteles, tranqueras, guardaganados | HAY (carteles km/texto, tranqueras, guardaganado en relieve) | Límite: 8 textos propios por pista (atlas) → mojones automáticos FALTA |
| 18 | Perfil Tierra del Fuego | NUEVO ("Tierra del Fuego" y "· otoño") | `BIOMES.tdf/tdfo` |
| 19 | Vista previa 3D | HAY editor 3D (`editor3d.js`); selector rápida/media/final FALTA | |
| 21 | Notas de copiloto | HAY (`paceNotes`, export RBR) | edición en UI: revisar |
| 11b | Alambrados por límites reales | FALTA importar GeoJSON/KML de límites | |
| 8.6 | Luz de latitud alta | PARCIAL (perfiles de render) | |

## Resultados en el juego (Río Grande, pruebas 239–242)

| Elemento | Resultado | Prueba |
|---|---|---|
| Otoño: lengas rojas/naranjas/amarillas, distinto color por árbol | APROBADO (visual) | test240/241 |
| Otoño: pasto y talud pajizos | APROBADO (visual) | test241 |
| Primavera: verde claro | APROBADO (visual, a revisar con Lucas: verde algo saturado) | test242 |
| Árboles inclinados | APROBADO (visual). El cilindro de choque ya no se ve (solo física), verificado en test243 | test242/243 |
| Forma del renoval cercano (palo fino con copa en paraguas) | RECHAZADO (feo); a mejorar | test242/243 |
| Barba de viejo | PENDIENTE: en test243 se ven mechones chicos en la copa del renoval, falta verlos en una lenga adulta; no se distingue en las capturas (árbol de prueba ralo); en test240 salía blanca en bloques → atenuada | test240/242 |
| Rombos de curva | APROBADO (visual) tras corregir el símbolo acostado | test241/242 |
| Chevron blanco | APROBADO (visual) | test242 |
| Carteles: texto, KM, chevron blanco y amarillo, rombos | APROBADO (visual) | test250 |
| Alambrado (postes e hilos), alcantarilla, tocón puestos a mano | APROBADO (visual) tras apoyarlos en el talud visible (antes quedaban enterrados); tranquera PENDIENTE (fuera de cámara) | test249/250 |
| Lengas renovales cerca del camino | Variantes 2000/2004 (palo con copa en paraguas) fuera del sorteo; siguen ralas → PENDIENTE mejorar | test244 |
| Ñire de la biblioteca | APROBADO (visual): la causa era la UV de las hojas (índice de vértice en vez del de textura) y el pie corrido hasta 9 m; corregido, copa tupida | test251 |
| Notas del copiloto editables | APROBADO (prueba de interfaz automatizada en navegador: borrar, editar, mover, agregar, volver) | navegador |
| Vista previa Rápida/Media/Final | IMPLEMENTADO; tiempos reales PENDIENTES de medir en la PC de Lucas (acá no hay GPU) | navegador |
| Importar alambrado GeoJSON/KML/GPX | APROBADO (prueba de parseo); visual en juego PENDIENTE | node |
| Vista 3D: recuperación si se pierde la placa de video | APROBADO (forzando la pérdida en navegador) | navegador |
| Objetos automáticos apagados | APROBADO (sin piedras al costado, troncos ni carteles de curva automáticos) | test240 |
| Castores | PENDIENTE: requiere pista con agua o mallín junto a bosque | — |
| Física (ripio suelto, barro, serrucho) | PENDIENTE: requiere manejar | — |

## Bloqueos
- Lluvia dinámica: el CSP de la PC no trae RainFX (preview de Patreon, USD 1, decisión de Lucas).
- Validación física manejando: requiere piloto; no se declara aprobada.

## Pruebas en juego
- test239: bioma TdF otoño + barba de viejo + inclinación (pista Río Grande ux239).
