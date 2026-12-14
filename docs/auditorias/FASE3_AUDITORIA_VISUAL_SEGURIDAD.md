# Fase 3 · Auditoría visual (vegetación de TdF, superficies, lluvia/CSP) y seguridad (Fase 10)

- Fecha: 13/12/2026 · rama `integration/phase-2-final` · auditoría **solo lectura** (no se tocó código).
- Método: lectura de `src/` (core.js, app.js, entorno.js, objetos.js, biblioteca.js, agua.js, recon/*), `assets/biblioteca/catalogo.json`, `docs/coordinacion/REGISTRO_COLA.md` (test331–374), `docs/RAIN_SYSTEM.md`, `docs/auditorias/PRUEBAS_CONDUCCION_PENDIENTES.md`. Sin Chrome headless (por indicación): **ningún hallazgo se reprodujo en un navegador**. Cuando digo «real» es que existe una ruta de datos concreta a la línea citada.
- Estados: EXISTE · PARCIAL · NO EXISTE · DEFECTO · RIESGO REAL · TEÓRICO · OK · DECISIÓN DE LUCAS.
- Prioridad: P1 (afecta credibilidad o seguridad ya), P2 (mejora clara, costo medio), P3 (detalle).

---

## 1. Vegetación y entorno de Tierra del Fuego

### 1.1 Inventario: qué existe de verdad

| Elemento | Estado | Dónde | Distribución / escala / orientación | Colisión | LOD / transparencia / costo |
|---|---|---|---|---|---|
| **Lenga** (renoval) | EXISTE | Biblioteca `L_REN_v5` (10 variantes: 8 vivas + 2 secas) `biblioteca.js:76-79`; procedural `broadleaf` `core.js:2346-2370` | Grilla con jitter (base 3 m) y espaciado por cubierta OSM (`app.js:5902`: bosque 3,6 m, matorral 11, pasto 70…), manchones/claros con ruido 60 m + 18 m (`core.js:2296-2300`). Escala ×0,8–1,2 y giro 0–360 (`biblioteca.js:~196`); la lenga de biblioteca además ×0,8 (`core.js:2413`). Inclinación por viento del oeste (`core.js:2386-2388`), barba de viejo solo en la biblioteca (`biblioteca.js:428`) | Cilindro WALL a <30 m del camino (`core.js:2311-2320`), sin choque en ramas (decisión de Lucas 16:53) | ≤40 m: OBJ de biblioteca (máx. 400); procedural A 0–110 m, simple 110–320 m, láminas cruzadas >320 m (`core.js:2324`). Hojas con alpha test (`MAT_SHADER`, `app.js:8018`) |
| **Ñire** | PARCIAL | `NIRE_v1` 4 variantes; procedural `shrub` para kind 2 | Mitad de los árboles cercanos al camino salen ñire **al azar** (`core.js:2413`: `bibRng() < 0.5`), más todos los arbustos de borde (kind 2) | Sin choque (kind 2 nunca lleva WALL, `core.js:2314`) | Igual que la lenga |
| **Lenga adulta / guindo** | NO SE USA | `L_ADU` en catálogo; sacada por pedido de Lucas («ralo y espinoso», `core.js:2413`) | — | — | — |
| **Coirón / pasto de estepa** | EXISTE | Visor: `PVGRASS` instanciado (`entorno.js:329-380`). AC: matas `tuft` de SIDECAT (`app.js:5892`) + GrassFX de CSP (`entorno.js:310-316`) | Visor: 14 matas/m² a 10 m → 0,3 a 70 m; coirón 20–45 cm donde `u>0.82 && dry>0.5`; tono forzado R ≥ G > B | Sin choque | En AC sin CSP solo quedan las matas `tuft` y la textura del suelo (ver §3) |
| **Calafate** | PARCIAL | Manual («Naturaleza → Calafate», `objetos.js:37,231`) y reparto aleatorio (`objetos.js:697`, peso 3) | Solo a mano/«Repartir»; reusa material de hojas genérico | No | `ARB_v1` (calafate/mata negra, catálogo `catalogo.json` → `ARB`) **nunca se instancia** en `buildTrees` |
| **Mata negra** | NO EXISTE | Solo mencionada en el uso de `ARB` (`biblioteca.js:289`) | — | — | — |
| **Mallines** | PARCIAL | OSM `wetland` → piso `MUD` + textura `wetland` [70,84,52] (`app.js:877, 923`); horizonte apenas más oscuro (`entorno.js:158-159`) | En mallín `kindAt` devuelve **arbusto** con espaciado 12 m (`app.js:5902, 5921`) | — | Ver VEG-05 |
| **Turba / turbera** | NO EXISTE como bioma | Solo un material opcional de la biblioteca libre «Turba y musgo» (Poly Haven `brown_mud_leaves_01`, `app.js:2326`) | — | — | — |
| **Rocas** | EXISTE | 5 tipos P1–P5 con mezcla (`biblioteca.js:91-97`), al pie del cordón (`core.js:2501-2530`); SIDECAT (lomas/taludes); manual «Roca semienterrada» | Manchones de 5–30 m, hundidas 20–40 %, inclinación ±(5–20)° | WALL si ≥25 cm (`core.js` rocas) — el catálogo dice >20 cm (inconsistencia menor) | Fusionadas a ≤40 m |
| **Troncos caídos** | EXISTE | Procedural tier A (`core.js:2421-2425`, 4 % de las lengas a 5–30 m) + `L_CAI` en el manifiesto | Dirección al azar, apoyados en el terreno | **Sin choque**: van a la malla `bark` visual; el catálogo pedía choque «si R>0,1 y fuera del camino» | Solo tier A (cerca) |
| **Árboles muertos en pie** | DECISIÓN DE LUCAS | `secas_pct: 0` (`biblioteca.js:~131`, «árboles pelados feos») | Solo por castor y a >45 m del camino (`core.js:2402`) | — | — |
| **Efecto castor** | PARCIAL | `castorAt` (`app.js:5915`) | Bosque OSM a <35 m de agua/mallín OSM: secos en pie, troncos caídos, claros (60 % de los lejanos desaparece) | — | Sin diques, sin embalses, sin tocones en punta de lápiz; depende de que OSM tenga el agua |
| **Alambrados** | EXISTE | OSM `barrier=fence` + tranqueras + guardaganado (`app.js:3534-3712`); reglas automáticas (no en bosque/agua/mallín/urbano, `app.js:3637`); horizonte fuera del tramo (`entorno.js:235-250`); manual e importado GeoJSON/KML/GPX (`objetos.js:675`) | OSM: poste cada **4 m**, 1,3 m, paño `fwire` alfa de 5 hilos; horizonte: cada 5 m, uno de hierro cada 4, algunos torcidos | Sin choque | `fwire` con alfa (ksPerPixelAT) |
| **Postes de luz** | EXISTE | Solo donde OSM tiene `power=line`, cada 80 m (`entorno.js:231-234`) | — | — | Horizonte |
| **Cascos de estancia** | EXISTE | OSM `place=farm`/edificios; si no hay y «Objetos automáticos» está activo, al azar con semilla (`entorno.js:221-228`) | máx. 3, a >400 m del camino | — | Cajas simples |

### 1.2 Hallazgos de vegetación

**VEG-01 · Los árboles no respetan el límite del bosque · DEFECTO · P1**
- Evidencia: `SIDECAT.treeline(lat)` existe (TdF ≈ 600 m, `app.js:4606-4611`) y la usan los costados (`app.js:4622`) y el horizonte (`entorno.js:46-70`), pero `spacingAt`/`kindAt` de la vegetación (`app.js:5905-5926`) y `buildTrees` (`core.js:2287-2300`) no miran la altura. En un tramo de montaña (Garibaldi, Valle de Tierra Mayor) puede haber bosque procedural por encima de ~600 m mientras el costado ya es «roca y tierra».
- En la realidad, en Tierra del Fuego el bosque de lenga termina en altura con una franja de lenga achaparrada (krummholz) de 1–2 m.
- Propuesta: en `spacingAt`, si `h+B.h0 > tl + ruido(±60 m)` devolver 0; en la franja `tl-80…tl`, kind 2 con altura ×0,3–0,5 (lenga achaparrada). Barato: un número por candidato.

**VEG-02 · Mallín con arbustos y sin vegetación propia · DEFECTO · P1**
- Evidencia: `kindAt` devuelve 2 (arbusto) en `wetland` y `SP.wetland = 12` (`app.js:5902, 5921`): sale un matorral ralo dentro del mallín. El suelo es oliva genérico [70,84,52] (`app.js:877`).
- Un mallín fueguino real es una pradera húmeda baja, verde intenso en verano y pajiza en otoño, con juncos y charcos, y ñire solo en el borde. Una turbera de *Sphagnum* tiene tonos ocres y rojizos, con montículos.
- Propuesta: (a) en `wetland`, espaciado 0 en el interior y ñire (kind 2) solo en una franja de 5–15 m del borde; (b) tono por estación (verde → pajizo) y manchas de agua chicas (ya existe `puddle`); (c) variante «turbera» con un tono ocre-rojizo cuando OSM tenga `wetland=bog`. Todo con los materiales que ya existen.

**VEG-03 · Calafate y mata negra no salen solos · PARCIAL · P2**
- Evidencia: `ARB_v1_4variantes` (0,5–1,5 m, «calafate/mata negra en estepa y bordes» según el catálogo) está cargado, pero `buildTrees` solo sortea `NIRE`, `L_REN` y `L_CAI` (`core.js:2413, 2423`). Los arbustos de borde son ñire o el `shrub` procedural genérico.
- Propuesta: en kind 2, en estepa o en un borde abierto (`landAt` en grass/scrub/none), sortear `ARB` 40–60 % y `NIRE` el resto; en bosque cerrado, NIRE. Sin assets nuevos.

**VEG-04 · Ñire repartido al azar y no por ambiente · PARCIAL · P2**
- Evidencia: `core.js:2413` reparte 50 % ñire y 50 % lenga cerca del camino en cualquier bosque.
- El ñire domina en bordes de estepa, suelos mal drenados y alrededor de mallines; la lenga, en bosque cerrado y en laderas.
- Propuesta: la probabilidad de ñire sube cerca de `wetland`/`grass` (se puede reusar `castorAt` o el muestreo de `landAt` en 8 direcciones) y baja dentro de bosque OSM profundo.

**VEG-05 · El tope de 400 instancias se comparte con rocas y troncos (posible hueco de árboles cerca del camino) · PROBABLE DEFECTO, sin reproducir · P1 para verificar**
- Evidencia:
  - `buildTrees` marca `bibFull` en los **400 árboles** más cercanos (dr ≤ 40) y **no dibuja su versión procedural** (`core.js:2417-2419, 2427`).
  - La fusión toma las **400 instancias más cercanas de cualquier tipo**, rocas y `L_CAI` incluidos (`biblioteca.js:~432`: `inst.filter(dr<=40).sort(dr).slice(0,400)`, sobre `bibInstancias`, que junta rocas y árboles en `app.js:5954`).
  - Las rocas BIB tienen dr ≈ 5–8 m (`core.js:2509`), así que entran primero.
  - Si hay R rocas y troncos, los árboles con rango mayor que 400 − R quedan sin geometría: ni BIB ni procedural.
- Verificación sugerida (barata): en un tramo de bosque, comparar `window.__rkDebug.registered` con el log «Biblioteca fusión: N instancias». Si `N < 400` árboles con dr ≤ 40, hay hueco.
- Propuesta: el tope de la fusión cuenta solo árboles (rocas y troncos con su propio tope), o `buildTrees` recibe la lista final de árboles fusionados.

**VEG-06 · Mallas de la biblioteca sin LOD ni celdas · DEFECTO de costo · P2**
- Evidencia: `instanciasAMallas` arma **una malla por material** para todo el tramo (`biblioteca.js`, `grp(mat)`), sin `lod` y sin agrupar por celda, a diferencia del procedural (celdas de 90 m con lodIn/lodOut, `core.js:2324-2327`). En AC, la caja que envuelve esa malla cubre todo el tramo, así que nunca se descarta por vista ni por distancia.
- Costo: hasta 400 árboles de ~1 000 triángulos, más la barba de viejo, siempre dibujados.
- Propuesta: agrupar por celda de 90 m y poner `lod = [0, 150]` (más allá ya está la lámina procedural).

**VEG-07 · Castor sin firma visual propia · PARCIAL · P2**
- Evidencia: `castorAt` (`app.js:5915`) solo convierte árboles en secos o los quita, y solo si OSM tiene agua o mallín a <35 m.
- La imagen típica de TdF: valles con lagunas de dique, árboles grises ahogados en pie dentro del agua, tocones en punta de lápiz y pastizal exótico donde el dique se abandonó. El castor ocupa el 95 % de las cuencas de la isla y afectó unas 30 000 ha (~4 %) de bosque nativo ([argentina.gob.ar](https://www.argentina.gob.ar/node/264585)).
- Propuesta (respetando la decisión de Lucas de no tener secos a <45 m): (a) tocones bajos (el objeto `stump` ya existe) a 10–45 m del agua; (b) árboles secos grises dentro de `water`/`wetland` chicos y no solo en el borde; (c) troncos caídos apilados en la orilla. Todo lejos del camino.

**VEG-08 · Troncos caídos sin choque · INCONSISTENCIA · P3**
- Evidencia: tubos en `bark` visual (`core.js:2422-2423`), sin WALL. El catálogo `L_CAI.colision` dice «solo si R>0,1 y fuera del camino». Hoy están a >CL+2 m del camino, así que el impacto es bajo.
- Propuesta: WALL de caja simple para los troncos de radio >0,1 m, o documentar que se decidió no ponerle choque.

**VEG-09 · Alambrados demasiado regulares · P3**
- Evidencia: postes cada 4 m todos iguales en los de OSM (`app.js:3697-3704`, 1,6 m con 0,3 enterrado); en el horizonte, cada 5 m (`entorno.js:243-247`).
- Un alambrado de campo patagónico tiene postes cada ~10–15 m con varillas finas entre medio y algún esquinero o puntal.
- Propuesta: postes cada 10–12 m más 3–4 varillas (cajas de 3 cm) y algún esquinero en los quiebres. El costo de triángulos baja, porque hay menos postes gruesos.

**VEG-10 · Repetición · OK con reparos · P3**
- Procedural: cada árbol es único (hash por posición), con 3 colores de hoja (`LVAR`).
- Biblioteca: 10 lengas y 4 ñires con escala y giro, más la inclinación del viento, que rompe la repetición. A ≤40 m se podrían notar las 4 variantes de ñire si el 50 % sale ñire (VEG-04). Sin acción urgente.

**VEG-11 · «Agujas de pino» en el costado `side_b` · P3**
- `app.js:4602` nombra «Talud de tierra con agujas de pino». En TdF casi no hay coníferas: probablemente es hojarasca de lenga. Solo cambia la etiqueta y, como mucho, el tono.

**Prioridad para un paisaje fueguino creíble (no un bosque genérico):** VEG-05 (verificar) → VEG-01 → VEG-02 → VEG-03/04 → VEG-06 → VEG-07 → VEG-08/09.

---

## 2. Superficies visuales (barro, ripio, hielo, nieve, agua)

| ID | Superficie | Estado (código + REGISTRO_COLA) | Prioridad / propuesta |
|---|---|---|---|
| VIS-01 | **Barro / huellones** | Color marrón **grisáceo** tomado de IMG_7140 (`app.js:1380`, test359). Huellón visual de 15 cm con labio, dibujo de cubierta en V y grietas de secado (test358); física 9 cm + labio 4 cm (HUE-01). Vista **APROBADA** (test361, test366, test372: «VALIDADO VISUALMENTE»). Física: **PENDIENTE DE CONDUCCIÓN** (F-02). | **DECISIÓN DE LUCAS.** Un pedido genérico de «marrón rojizo» contradice la aprobación de IMG_7140: no es un defecto. El comentario de `app.js:1356-1360` todavía dice «algo rojizo como mucho» y «saturado más rojizo»: conviene actualizarlo para que nadie lo «corrija». |
| VIS-02 | **Agua del barro** | Opaca, **café con leche** (`agua.js:30-36`, `puddleBarroCanvas`, test337 A elegida por Lucas, test365 «color OK»); canales largos ≥2,5 m, puntas aguzadas (test366–368 **APROBADO**). Agua de charcos y cunetas marrón turbia, ya no azul (`agua.js:22`). | **DECISIÓN DE LUCAS.** No volver a un agua oscura o azul con reflejo. Pendiente menor: puntas algo rectas desde arriba (test366). CLI-10 (menos agua en clima «Seco») se rechazó a propósito porque cambiaba lo aprobado. |
| VIS-03 | **Ripio** | Huellas con mezcla alfa real: pasaron de invisibles a «se ven claramente» (test350b/351). FPS sin pérdida medible (test354/355). **Falta la validación de Lucas.** | P2: que Lucas valide en un tramo largo. |
| VIS-04 | **Salida al pasto** (`fade_salida`) | Visible desde test349/352 con alpha-to-coverage y aMul 2,4. Color «algo rojizo» (test349) → tierra marrón (test344). Angosta por `fueraMax`. Falta validación. | P3: tono alineado con el barro aprobado; ancho. |
| VIS-05 | **Hielo** | Capa `fade_hielo` con mezcla real y atlas de 8 variantes; clavos por maniobra (INFORME_HIELO). En test374 las huellas del hielo se funden sobre el barro sin hueco, **con un reparo: vetas blancas en ~3 m**. Física PENDIENTE DE CONDUCCIÓN. | P2: las vetas blancas sobre el barro (bajar el alfa de los clavos donde cae sobre `mud`). |
| VIS-06 | **Nieve** | Huellas «se ven más (bandas grises), todavía suaves», CORREGIDO y NO APROBADO (test331). CLI-01: «Nieve» en la UI simple activa `snowRoad`, con el riesgo de que `applyBiome` desmarque `#snow`. Sin charcos sobre nieve/hielo (CLI-02). | P2: captura de validación; revisar el riesgo de `applyBiome`. |
| VIS-07 | **Sombra sobre el barro** | Ya no sale negra (test347: ambiente 1,0, difusa 0,23). | OK. |
| VIS-08 | **Arcilla «marrón rojizo» automática** | `app.js:3934` (heurística satelital `clay`) y `PISOS clay` [128,104,80] son genéricos de la detección, no el barro aprobado. | P3: si se usa en TdF, que tome la paleta del barro aprobado y no un rojizo. |

---

## 3. Lluvia y CSP: qué depende de qué

Estado de la PC: CSP 0.2.11 con **RainFX ausente** (`docs/RAIN_SYSTEM.md:18-24`) y **SurfacesFX apagado** (`PRUEBAS_CONDUCCION_PENDIENTES.md:6`). GrassFX: no consta como activo.

| Función | Depende de | Sin CSP / sin RainFX |
|---|---|---|
| Pasto 3D en el terreno (`[GRASS_FX]`, `entorno.js:310-316`) | CSP GrassFX | Sin pasto 3D de CSP. Quedan las matas `tuft` exportadas (SIDECAT) y la textura. La estepa se ve más chata. |
| Charcos dinámicos y suelo que se moja (`[RAIN_FX]` PUDDLES/SOAKING/ROUGH, `entorno.js:321-326`) | CSP + RainFX + clima con lluvia | **Sin efecto** en la PC (test337 B: no apareció ningún charco). |
| Reflejo de hielo/barro mojado (`[SHADER_REPLACEMENT_*]`, `reflejoCsp`, `entorno.js:283-290`) | CSP | Sin efecto; el reflejo base va en el kn5 (`txMaps`, test307), que funciona sin CSP. |
| Campo lejano hasta 15 km (`[Material_DistantGeometry]`) | CSP | Sin CSP el horizonte puede quedar cortado por la distancia de dibujo de AC. |
| `_EXT_SURFACE_TYPE` ICE/SNOW en surfaces.ini | SurfacesFX | Apagado: hoy no hay doble penalización de agarre (CLI-05/AC-03). Si Lucas lo activa, hay que revisar F-03. |
| Lluvia visible (gotas, cielo) | CSP + WeatherFX (Sol/Pure) | AC vanilla no tiene lluvia. |
| **Clima del generador** (`agua_clima`: seco/húmedo/lluvia/después, `agua.js:9-16`; `tierraHum` en la textura del barro y la tierra, `app.js:1337-1408`) | Nada | **Funciona sin CSP**: humedad, charcos, agua de cunetas y huellas, oscurecimiento y grietas quedan **horneados** en el kn5. Es estático (se elige al generar). |
| Física (surfaces.ini: agarre y DAMPING por superficie, SUP-01) | Nada | Funciona; el agarre con lluvia **no** cambia sin CSP. |

Conclusión: todo lo **aprobado por Lucas** (barro, huellones, agua café con leche) es horneado y **no depende de CSP**. Lo que depende de CSP (GrassFX, RainFX, reflejos extra, horizonte lejano) está configurado pero hoy no se ve en la PC. **SEG/VIS-CSP-01 (P3):** el LEEME debería decir explícitamente «sin CSP: sin pasto 3D, sin charcos dinámicos, horizonte limitado».

---

## 4. Seguridad y robustez (Fase 10)

Ya corregido y fuera de este barrido: SEG-01..03 (`EDIT_TXT`/`#edits`/`#vpNear`/`#vpParams`/historial con escape y lista blanca; `ProyectoValida` antes de tocar la UI). `log()` usa `textContent` (`app.js:5`): **todo lo que va al log es seguro**. Recon (Mapillary, Overpass, issues, GeoTIFF) usa `escHtml` en todas sus salidas (`app.js:8719-8992, 9113-9142`): OK.

### 4.1 Hallazgos

| ID | Tipo | Archivo:línea | Ruta de datos | Estado | Prio | Propuesta |
|---|---|---|---|---|---|---|
| **SEG3-01** | XSS **persistente** | `app.js:2371-2375` (`MATLIB.importZip`) → `app.js:2382-2383` (`renderLibInfo`: `${r.name}`, `${r.license}`, `href="${r.url}"` sin escapar) | «Importar biblioteca» (`#libImp`, `app.js:9514`) con un ZIP cuyo `biblioteca.json` trae `materiales:[{key,name:'<img src=x onerror=…>',url:'javascript:…',cat:'camino',sizeM:1,license:''}]` y `key_diff.jpg`. Se guarda en IndexedDB `mats` y se ejecuta **cada vez** que se dibuja el panel. No depende del sistema operativo (va en el contenido, no en el nombre del archivo). | RIESGO REAL (ruta completa; no ejecutado en navegador) | **P1** | `escHtml` en name/license; `url` solo si empieza con `https://`; validar `man.materiales` (lista, `key` con `/^[\w-]{1,64}$/`, `sizeM` número). Si no, `r.sizeM.toFixed` rompe el panel. |
| **SEG3-02** | XSS por nombre de archivo | `app.js:2996` (`${it.name}` en el texto y en `title`) ← `app.js:2962` (`f.name`), persistido en `LOCAL 'pack'` (`app.js:2970`) | «Pack de texturas» con un archivo llamado `<img src=x onerror=…>.dds` | TEÓRICO en Windows (no admite `< > "` en nombres); RIESGO REAL en macOS/Linux | P2 | `escHtml(it.name)` |
| **SEG3-03** | Inyección de atributo | `app.js:2294` (`title="${r.name}"`) ← `app.js:2239` (`file.name`), persistido en `LOCAL 'refs'` | Foto de referencia con `"` en el nombre | TEÓRICO en Windows; real en macOS/Linux | P3 | `escHtml(r.name)` |
| **SEG3-04** | XML roto en el export | `app.js:7065-7066` (`<name>${o.name}</name>` en GPX/KML) | Nombre de pista con `&` o `<` (p. ej. «Ruta 3 & 21»), también desde `inputs.tname` de un proyecto (≤10 000 caracteres) | **RIESGO REAL reproducible**: el GPX/KML del ZIP queda inválido | P2 | Escape XML (`& < > " '`). Revisar también `app.js:6873`, que solo quita `"`. |
| **SEG3-05** | Panel que se rompe con un proyecto manipulado | `objetos.js:550` y `:590` (`SIGN_T[o.t][1]`) | `ProyectoValida` acepta cualquier `o.t` string ≤64 (`app.js:8511`); un cartel con `t:"x"` tira TypeError al seleccionarlo. El render sí tiene respaldo (`objetos.js:281`). | RIESGO REAL (robustez, sin inyección) | P3 | `SIGN_T[o.t] \|\| SIGN_T.curvaD`, o lista blanca de `t` por `k` en `motivoObjeto` |
| **SEG3-06** | fetch sin timeout | `app.js:180` (OSRM), `309`, `327` (teselas vectoriales), `676`/`685` (Photon/Nominatim), **`704` `LOCAL.fetchBlob`** (DEM Copernicus/Terrarium `726`, `753`; medios `1951`, `3112`), `2336-2338` (Poly Haven), `7587`, `7662` (ArcGIS), `9560-9561` (GitHub); `recon/photos.js:34`, `recon/dem.js:62` | Un servidor que acepta la conexión y no responde deja colgada la generación (la DEM es secuencial). Tienen timeout: Overpass (`app.js:3537`, `entorno.js:92`) y `recon/networks.js:264-270`. | RIESGO REAL (disponibilidad), sin efecto de seguridad | P2 | Un `fetchT(url, init, ms)` con AbortController (20–30 s; 60 s para DEM) y que `fetchBlob` lo use |
| **SEG3-07** | Caché de respuestas sin validar | `app.js:704-705` | `fetchBlob` guarda en IndexedDB cualquier respuesta `r.ok` (p. ej. una página HTML de un portal cautivo con 200) y la reutiliza para siempre como tesela | TEÓRICO/operativo | P3 | Guardar solo si `blob.type` es `image/*` o el tipo esperado |
| **SEG3-08** | Archivos grandes sin tope | `app.js:9479`, `9490` (GeoTIFF/ortofoto: `f.arrayBuffer()` entero), `8880-8884`, `9173` (proyecto `f.text()`), `objetos.js:572` (alambrado), `app.js:7880` (GPX de referencia: `file.text()` + regex) | El usuario elige archivos de cientos de MB: la pestaña se cae por memoria. Lo que sí se cuida: el video se lee por partes (`app.js:7730`) y la autoguarda controla la cuota (`app.js:9240`). | RIESGO REAL (por error propio, no por un atacante) | P3 | Aviso y confirmación arriba de 300 MB (GeoTIFF) y 50 MB (texto) |
| **SEG3-09** | Promesas sin catch | `app.js:2171`, `2173` (`aplicarTexturasSuelo/Vegetacion().then` dentro de un `.then` cuyo `.catch` no las cubre); `app.js:1842` | Si falla un PNG de la biblioteca: `unhandledrejection` (ahora lo registra DIAG, UX-09) | Bajo | P3 | `return Promise.all([...])` o `.catch` propio |
| **SEG3-10** | Deshacer vacío | `objetos.js:572` (`edPushUndoPlaced()` antes de `fenceImport`) | Un archivo inválido deja un paso de deshacer sin cambios | Bajo | P3 | Mover el push después del parse |
| **SEG3-11** | localStorage | `app.js:8937` (`mlyToken` en texto plano) | Excluido del proyecto (`app.js:8584, 8596`) y de la UI v2 (`ui_v2.js:33`). Es el patrón esperado para un client token. | OK | — | — |
| **SEG3-12** | JSON.parse | Sin try pero protegidos por quien llama: `app.js:9247` (`leer` → try en `9325`), `2372` (→ try en `9514`), `7800` (→ try en `7878`), `objetos.js:679` (→ try en `572-576`), `render_profiles.js:83` (entrada interna). Con try: `app.js:5077`, `9202`, `9211`, `9251`, `9332`, `9557`, `editor3d.js:1260`, `ui_v2.js:387`, `recon/*`. `editor3d.js:188/222/295` parsean snapshots internos propios. | — | OK | — | — |
| **SEG3-13** | innerHTML con datos internos | `app.js:882, 2270, 4093, 4146, 4872, 4915, 5264` (`AB_REF` constante), `6059` (`z.why` generado), `6189, 6219, 9498, 9551` (BUILD propio); `editor3d.js:847-880` (números); `objetos.js:550` (texto del cartel con `"` escapado: suficiente para el atributo) | Sin datos externos | OK | — | — |

### 4.2 Resumen de riesgo
- **Real y explotable:** solo SEG3-01, a través de un ZIP de biblioteca importado (persistente). Es una app local sin sesión ni secretos de servidor; lo más expuesto es el token de Mapillary en localStorage, que ese script podría leer.
- **Real de robustez:** SEG3-04 (GPX/KML inválido con `&`), SEG3-06 (generación colgada), SEG3-05 (panel roto con un proyecto manipulado).
- **Teórico en la PC de Lucas (Windows):** SEG3-02 y SEG3-03.

---

## 5. Prioridades sugeridas (orden de trabajo)
1. **SEG3-01** (escape y validación del ZIP de biblioteca): 15 líneas.
2. **VEG-05**: medir si el tope compartido de 400 deja huecos de árboles; si se confirma, separar los topes.
3. **VEG-01** (límite del bosque + lenga achaparrada) y **VEG-02** (mallín sin arbustos, ñire en el borde, tono por estación).
4. **SEG3-04** y **SEG3-06** (escape XML, `fetchT` con timeout).
5. **VEG-03/04** (ARB en estepa y bordes; ñire por ambiente) y **VEG-06** (LOD y celdas de la biblioteca).
6. Validaciones pendientes de Lucas: ripio (VIS-03), nieve (VIS-06), vetas del hielo sobre el barro (VIS-05), conducción F-02/F-03.
7. Ni el barro marrón grisáceo (IMG_7140) ni el agua café con leche son defectos: decisiones aprobadas por Lucas (VIS-01/02).
