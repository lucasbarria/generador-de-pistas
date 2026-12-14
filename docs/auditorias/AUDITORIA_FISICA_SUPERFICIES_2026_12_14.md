# Auditoría física de superficies — 14/12/2026 (solo lectura)

Rama `integration/phase-2-final`. No se tocó código ni valores. Scripts de medición en `/tmp/fis/` (`mallas.js`, `relieve.js`, `alturas.js`, `clay.js`): extraen `SURF`, el override de `config/parametros_fisicos.json`, `SIDE_SURF`/`surfDef`, `acKeyMap`, `wetFriction` y `surfacesIni` del texto de `src/app.js` y corren `Core.buildRoute` (+ `aguaMeshes`) en Node.

Etiquetas: **HECHO** (código o medición reproducible) · **HIPÓTESIS** (efecto en AC sin probar) · **ESTIMACIÓN** (cuenta con la regla del 18/11: resistencia extra ≈ 9,7·DAMPING·g, que es a su vez `ESTIMADO_EN_AC`, json:619).

Límites: `RELIEF.at` (baches, pozos, rodera RGMASK, serrucho) depende del navegador y no se pudo correr en Node. En los relieves de abajo solo están las rodadas (`rodadas.js`) con la réplica del factor de `app.js:5039`. `bandClass` (CURVAS) se reemplazó por una clasificación sintética.

## 1. Cobertura: ¿toda malla física tiene superficie configurada?

**HECHO.** Rutas de 1,0–1,4 km con GRAVEL, LOOSE, STONY, CLAY, MUD, SNOW, ICE, ROAD y WET, cunetas en los dos lados, rodadas, capa de hielo y huellones. Dos variantes: base, y bordes Río Grande + `cun5` + `sideVis` + `ditchFloorAt`.
- Base: 29 claves (en los costados aparecen DITCH*/VERGE*/SOFT* + piso). Bordes: 20 claves (DSLOPE, DBOT, DWALL, BLOOSE, BANQ, CORDON, DITCH…). **Todas se resuelven con `surfDef` o con `extra`.** `surfacesIni` no registró ningún «Superficie desconocida … se usa GRAVEL» (0 en las dos variantes).
- Las mallas `DECAL_*HIELO`, `DECAL_*RODADA` y `SIDEVIS_*` se marcan `sideVis` y quedan afuera de las claves (`app.js:7028`). `acKeyMap` no avisó de ninguna clave ambigua (DWALL⊃WALL, GRAVELN⊃GRAVEL, DITCHROAD⊃ROAD: se renombran).
- **Default silencioso: no hay.** Pero hay claves que existen solo con los valores fijos de `app.js`, sin recalibrar después del 18/11 (ver 2.1).

## 2. Coherencia de nombres y valores

### 2.1 Errores demostrables
1. **Las piedras y terrones del cordón usan la clave `DITCH`, con DAMPING 0,12** (**HECHO**). Pasa en `core.js:1378`: `surf = key === 'ditchwall' ? 'DITCH'`. En la medición: 11 mallas y 1 928 piedras con colisión. `DITCH` no está en el json, así que toma `app.js:850`: FRICTION 0,55, DAMPING 0,12, IS_VALID_TRACK 0, sin `_EXT_SURFACE_TYPE`. El cordón donde están apoyadas es CORDON (0,62 / 0,04), y la regla del 18/11 (json:615) pone como tope el fondo de la cuneta, con 0,08. **ESTIMACIÓN:** 0,12 equivale a unos 1,16 g de freno extra (el valor que el 13/12 se le sacó al MUD «por excesivo»). Las piedras del cordón frenan 3 veces más que el cordón.
2. **La cuneta húmeda (SOFT*, «barro y agua») agarra más y frena menos que la cuneta seca** (**HECHO**). Está en `SIDE_SURF` (`app.js:6796`): DITCH drop 0,15 / +0,04; SOFT drop 0,04 / +0,02. Con un piso GRAVEL: SOFTGRAVEL 0,864 / 0,02 contra DITCHGRAVEL 0,765 / 0,04. Con lluvia: 0,708 contra 0,650. SOFT sale cuando WETP > 0,55 (`core.js:1480,1503`). El orden contradice el nombre de la propia superficie (`SURF.SOFT` = 0,45 / 0,35).
3. **El selector de superficie muestra agarres viejos** (**HECHO**). `app.js:901` arma las opciones con `SURF[k].mu` antes del override del json (`app.js:4897-4898`). Por ejemplo, muestra Ripio 85 % y Pedregoso 80 %, pero se exporta 0,90 y 0,85. Lo mismo pasa con `#spRoad` en `app.js:6372`, solo con nombres. Los comentarios de `SURF` (`app.js:829,853-854`) también quedaron viejos: PUDDLE «~20 % menos que el ripio» hoy es −27 %, y POOL dice DAMPING 0,12 cuando el valor es 0,02.
4. **En el tramo CLAY, el 43 % del área física es LOOSE (ripio suelto, CSP GRAVEL)** (**HECHO**, `clay.js`). En `core.js:1008`, `BANDS(key)` usa `LK = 'LOOSE'` para todo lo que no es STONY. En d 220–380 m: CLAY 638 m² en las huellas, LOOSE 168 m² en el centro y 314 m² en los bordes. Con lluvia, el lomo LOOSE (0,702) agarra más que la huella CLAY (0,648), porque CLAY tiene −18 % y LOOSE −10 % en `wetFriction`. MUD no tiene este problema (`LKr = 'MUD'`, `core.js:1281`).
5. **Los charcos de la cuneta tienen colisión y levantan el piso** (**HECHO**, ya marcado el 10/12 en `realismo_2026_12/evidencias/INVESTIGACION_…:171`, sigue igual). Con «Lluvia» sale `9601POOL` (`agua.js:66`): un plano físico hasta **17,9 cm sobre el fondo de la cuneta** (medido). La rueda pisa el plano de agua con POOL (0,54 / 0,02) y no el fondo DBOT o DITCH*. `9602/9603PUDDLE` hacen lo mismo en huellas y pozos: el pozo físico queda a ~40 % de su profundidad (`agua.js:105`).
6. **La regla del 18/11 y los valores no coinciden** (**HECHO**, menor). La regla (json:615) dice «DAMPING chico (0,002–0,004)» para las huellas, el ripio normal y el lomo, y la validación usa 0,003. GRAVEL, GRAVELN, LOOSE, STONY, STONYN y STONYL tienen 0,0.

### 2.2 Tabla efectiva (después del json), seco / después de la lluvia (0,7) / lluvia (1,0)
| Clave | FRICTION | DAMPING (≈ g extra, ESTIM.) | CSP |
|---|---|---|---|
| ROAD | 0,990 / 0,907 / 0,871 | 0 | — |
| WET | 0,780 / 0,725 / 0,702 | 0 | — |
| GRAVEL (compactado) | 0,900 / 0,837 / 0,810 | 0 | GRAVEL/FIRM |
| GRAVELN | 0,820 / 0,763 / 0,738 | 0 | GRAVEL/FIRM |
| LOOSE (suelto) | 0,780 / 0,725 / 0,702 | 0 | GRAVEL/REGULAR (json; `app.js:842` decía LOOSE) |
| BANK / STONYB | 0,660 / 0,614 / 0,594 | 0,05 (0,49) | GRAVEL/LOOSE |
| STONY / STONYN / STONYL | 0,85 / 0,82 / 0,78 | 0 | GRAVEL FIRM/REG/REG |
| CLAY | 0,790 / 0,690 / 0,648 | 0,004 (0,04) | — |
| MUD | 0,550 / 0,481 / 0,451 | 0,02 (0,19) | — |
| SNOW | 0,500 / 0,465 / 0,450 | 0,004 | SNOW |
| ICE (fijo en app.js) | 0,250 / 0,233 / 0,225 | 0 | ICE |
| PUDDLE / POOL | 0,66 / 0,60 (−10 % con lluvia) | 0,008 / 0,02 | — |
| DSLOPE / DBOT / DWALL | 0,72 / 0,62 / 0,70 | 0,01 / 0,08 / 0,03 | GRAVEL/LOOSE |
| BLOOSE / BANQ / CORDON | 0,74 / 0,76 / 0,62 | 0,01 / 0,005 / 0,04 | GRAVEL / GRAVEL / SAND |
| DITCH (piedras del cordón) | 0,55, sin cambio con lluvia (off) | **0,12 (1,16)** | — |
| DITCHGRAVEL / SOFTGRAVEL / VERGEGRAVEL | 0,765 / **0,864** / 0,873 | 0,04 / 0,02 / 0,005 | GRAVEL/LOOSE |

Otras observaciones:
- **HECHO.** MUD, CLAY, PUDDLE, POOL, WET, ROAD y DITCHMUD no tienen `_EXT_SURFACE_TYPE` y tienen DIRT_ADDITIVE 0. **HIPÓTESIS** (según el criterio de la wiki de CSP citado en `superficies_2026_12/AUDITORIA_FISICA.md` §1): CSP los trata como asfalto, sin el modelo de neumático en tierra.
- **HECHO.** El terreno «wetland» se exporta como MUD (`app.js:942`), con IS_VALID_TRACK 1 y DAMPING 0,02: el pantano fuera del camino frena menos que el pasto (0,03).
- **HECHO** (ya en F3/F4 de la auditoría del 10/12). ROAD con lluvia (0,871) agarra más que WET en seco (0,780). La rama de GRASS en `wetFriction` no hace nada (`s.off`).
- No hay un charco que frene más que la cuneta: POOL (0,02) frena menos que DITCHGRAVEL (0,04) y DBOT (0,08). En agarre, el charco está por debajo de la cuneta junto al ripio (0,66/0,60 contra 0,765). Es coherente («agua = menos agarre»), pero sin medir.

## 3. Transiciones físicas
- **HECHO.** Hay una malla por tramo y por clave (`core.js:1116-1121`), así que FRICTION cambia de golpe. Solo se mezclan la geometría (16 m, `surfMix`, `core.js:1031`) y el perfil de rodadas. El límite entre tramos es irregular, ±min(3 m, L/3) (`core.js:1200`): en `clay.js` la huella izquierda cambia en 199 m y la derecha en 198,25 m. No hay celdas mezcladas ni claves intermedias. Las únicas «celdas» son las franjas laterales T/N/L/B de `bandClass`, y son discretas.
- Saltos típicos en seco: ROAD→GRAVEL −9 %; GRAVEL→LOOSE −13 % (también a lo ancho, cada vez que la rueda cruza el lomo); GRAVEL→CLAY −12 %; GRAVEL→MUD **−39 %**; CLAY→MUD −30 %; GRAVEL→SNOW −44 %; SNOW→ICE −50 %; GRAVEL→ICE **−72 %**; ROAD→WET −21 %; GRAVEL→BANK −27 %; GRAVEL→DITCHGRAVEL −15 %.
- **HIPÓTESIS.** Un salto de −39 % a −72 % en 0 m, con una rueda en cada piso durante ~1 m, puede generar un tirón de dirección.

## 4. Profundidades y alturas físicas
- **Barro (HECHO, solo las rodadas).** `profFis 0,09 + labioFis 0,04 = 0,13 m` (`rodadas.js:36`; el comentario «física 13 cm / labio 6 cm» quedó viejo). Medido de cresta a fondo en una fila: 7,7 cm (tránsito 0), **12,8 cm** (tránsito 1 y 2). Va de −10,0 a +4,5 cm respecto del plano: ≤ 0,15 m se cumple **para las rodadas**.
- **ESTIMACIÓN.** Sumando la rodera RGMASK (≤ 3 cm, `app.js:5036`, misma zona de huella) se llega a ~15,8 cm. Faltan además los baches del MUD (×1,5 sobre 0,02 + 0,08 húmedo) y los pozos (×1,3 sobre 0,08–0,14), que no se midieron. **El tope de 0,15 m no está verificado para la malla física completa.** `tests/barro_fisica_limite.test.js` solo acota el componente de rodadas.
- **HUE-02 (HECHO, réplica en Node).** Lo visible queda por encima de lo físico hasta **+6,4 cm** (tránsito 0), **+10,3** (1) y **+12,9 cm** (2). Por debajo, hasta −4,7 / −7,8 / −11,2 cm. El repo no define un umbral X. Con X = 3 cm (el criterio del 7 % de la auditoría maestra) no se cumple con ningún tránsito.
- **Cordón (HECHO, bordes RG).** Cresta de 0,12–0,22 m sobre los pies, base de 1,2–4,3 m. Piedras de la calzada con colisión: sobresalen hasta 4,4 cm (GRAVEL), 4,6 (STONY) y 5,6 (CLAY, LOOSE).

## 5. Asfalto y ripio
- ROAD 0,99 / 0 / sin CSP; con lluvia 0,871 (−12 %). WET 0,78 fijo; con lluvia 0,702.
- Ripio compactado (GRAVEL): 0,90 / 0 / GRAVEL FIRM; con lluvia 0,81. Suelto (LOOSE): 0,78 / 0 / GRAVEL REGULAR; con lluvia 0,702. El orden FIRM > REGULAR > LOOSE (banco) es coherente. Los valores son PROVISIONALES (json).

## 6. Pruebas de manejo que lo decidirían (sin cambiar valores por intuición)
1. **Piedras del cordón (DITCH 0,12):** con la app rg_cal, recta con una rueda sobre el cordón a 60 km/h, CORDON solo contra CORDON con piedras. Comparar la pérdida de velocidad en 100 m. Si supera ~2× la del cordón, la clave de las piedras está mal.
2. **SOFT contra DITCH:** paso lateral a la cuneta, a 50 y 80 km/h, por un tramo seco y uno húmedo. ¿Se recupera mejor en la húmeda? Lo que se perciba decide si SOFT tiene que tener menos agarre que DITCH.
3. **CLAY con lomo LOOSE:** slalom en CLAY con lluvia, mirando la telemetría de la superficie por rueda. Ver si el cambio CLAY↔LOOSE se siente como tirones.
4. **Transición GRAVEL→MUD y SNOW→ICE:** entrar en recta a 80 km/h con el volante libre. Medir el ángulo de volante o la guiñada en el cruce (límite irregular contra recto).
5. **POOL:** cuneta con agua en lluvia, comparar la altura de la rueda (suspensión) con la cuneta seca. Si la rueda no baja, el agua es piso.
6. **HUE-01 completo:** en la app, medir la altura de rueda en MUD con «Camiones» de fondo a cresta, con baches y pozos activos. Ver si pasa de 15 cm.
7. **ICE A/B** (0,25 contra 0,95 con el tipo CSP ICE) y **ROAD lluvia contra WET**: siguen pendientes de la auditoría del 10/12.
