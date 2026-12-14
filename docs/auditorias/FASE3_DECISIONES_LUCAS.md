# Fase 3: decisiones para Lucas

## Resumen para decidir rápido (14/12/2026)
| Decisión | Qué afecta | Alternativas | Consecuencias | Evidencia que falta |
|---|---|---|---|---|
| **Color del barro** | Material MUD (visual) | (a) mantener el marrón grisáceo de IMG_7140, aprobado en test359–368; (b) marrón rojizo, como pedía un documento genérico | (a) sin cambios; (b) recolorear, perder lo aprobado y volver a capturar | Ninguna: la recomendación es (a), salvo que vos digas lo contrario |
| **Forma del salto por defecto (D-3)** | Ediciones «salto» nuevas | loma (actual) / rampa / meseta / recepción progresiva | La loma comprime ~3 g al aterrizar; las nuevas ~1 g (estimación de masa puntual) | Manejar un salto de cada forma |
| **Bombeo (TODO 1)** | Perfil transversal de la calzada | 0 % (actual, por los dos tonos de test45) / 2–4 % corrigiendo antes las normales | Más realismo y drenaje, con riesgo de que vuelvan los dos tonos | Captura en AC con sol bajo después de corregir las normales |
| **Terreno detrás del talud (D-4)** | `buildTerrain`, todas las pistas | Dejarlo / arreglar la zanja (hasta 1,5 m, 4,2 m en zigzags) | Cambia el terreno de todas las pistas exportadas | Captura antes/después en una ladera |
| **Controles sin función (D-5)** | 17 del panel «Entorno nuevo», `envSem`, `bordeOtra`, `gpsFile` (ocultos) | Conectarlos / quitarlos / dejarlos ocultos | Quitar limpia la interfaz; conectar requiere definir qué hacen | Tu definición del panel de entorno |
| **GEO-06 en pistas guardadas (D-2)** | Guardaganado, bache, lomo y salto de pistas viejas | Dejar el muestreo viejo (actual) / botón «pasar a malla fina» / aplicar a todas | Lo viejo construye el guardaganado de 2,6 m como un pozo de 5 m | Manejar una pista vieja convertida |
| **Agua del barro con seco (D-6)** | `aguaBarro` en clima «Seco» | Mantener (actual) / bajar al 29 % de «Húmedo» | Cambia los huellones aprobados | Tu preferencia |
| **Cordón, contratalud, cresta, SHAPE_SIZE (TODO 3, 5, 6, 8)** | Perfil del costado y GrassFX | Ver la sección «9 TODO» | Cambios de forma o de pasto | Capturas comparativas |
| **`rio_grande_produccion` (D-7)** | Respaldo y versionado | Decir dónde está; versionar o no | Sin el archivo no se puede respaldar | La ruta del archivo |
| **Física F-01 a F-05 (D-8)** | DAMPING y FRICTION de barro, nieve, charcos e hielo | Según lo que sientas manejando | — | Manejar (ver `PRUEBAS_CONDUCCION_PENDIENTES.md`) |

Fecha: 13/12/2026. Base: `d81b1e8`. Agente de consola (tests, tools, docs y escritura del KN5 en `src/app.js`).
Todo lo de abajo se midió ejecutando el código (`Core.buildRoute` con el fixture de `tests/tarea_f_perfil.test.js`, semillas 3 y 7). No se repitieron valores de memoria.

## 9 TODO

### Resumen

| # | TODO (SEG-06) | Clase después de medir | Estado en el test | Quién decide |
|---|---|---|---|---|
| 9 | BUILD-1: id del build en `index.html` | **Error ya corregido** (`adb8ee4`) | `todo` eliminado: **pasa** | Nadie (cerrado) |
| 2 | F1-continuidad: escalón 0,215 m en d=966 | **Error de la medición** (el test comparaba puntos distintos) | `todo` eliminado: **pasa**, con el mismo tope de 0,21 m | Nadie (cerrado) |
| 7 | v10-colisión: física 9 cm bajo la cresta | **Medición incompleta**: la colisión existe, en otra malla. Queda un **defecto real de superficie** | Separado: «vértice físico en la cresta» **pasa**. «Superficie de cordón, no GRASS» queda `todo` | Lucas (o arreglo en `core.js`) |
| 4 | F2-detalle del cordón (CDET) | **Regresión demostrada** | Sigue `todo`: el arreglo va en `core.js`, fuera de mi alcance. Parche probado más abajo | Aplicar el parche |
| 5 | v10-cresta | Mitad **ya resuelta** (sin pico). Mitad **decisión de diseño** (bajada al pasto) | Separado: «sin pico» **pasa**. «Bajada > 0,1 m» queda `todo` | Lucas |
| 1 | F1-bombeo 2–4 % | Decisión de diseño (test45) | `todo` (GEO-04) | Lucas |
| 3 | F2-cordón: alto | Decisión de diseño (hay tres specs) | `todo` | Lucas |
| 6 | v10-cuneta B: contratalud 9,86 H:V | Decisión de diseño (suavizado de test187) | `todo` | Lucas |
| 8 | GrassFX SHAPE_SIZE | Decisión no documentada | `todo` | Lucas |

Conteo: `node --test tests/*.test.js` pasó de 353 pass / 9 todo a **357 pass / 0 fail / 5 skip / 7 todo** (369 tests). `pytest` pasó de 87 a **92 pass / 2 skip**. Los 7 `todo` que quedan: bombeo, cordón (alto), CDET, bajada al pasto, contratalud, superficie GRASS en la cresta y SHAPE_SIZE.

Nota sobre `docs/NIGHT_SESSION_STATUS.md:18`: dice que F1-continuidad, F2-cordón/detalle y v10-cuneta B son «decisión de diseño ya tomada con Lucas». Las mediciones no lo confirman para dos de ellos. La continuidad era un error del test. La pérdida del detalle (CDET) es una consecuencia no buscada del perfil denso K2, no una decisión.

---

### Errores demostrables

#### 9. BUILD-1: id del build en `index.html` (cerrado)

- **Problema:** el `todo` decía que `src/app.js` tenía un `const BUILD` fijo del 25/11 (id `05c9d68d9634`) desde `65063f3`. Por eso `build.py` no podía meter el id real.
- **Comportamiento actual:** `src/app.js:9426` dice `const BUILD = /*BUILD*/null;`. Lo restauró `adb8ee4` («SEG-06: BUILD vuelve a ser el marcador del build»). El test arma la app con un Git falso, lee `index.html` y encuentra el id del bundle. El marcador desaparece y el id viejo ya no está.
- **Acción:** se sacó el `todo` y la comprobación quedó como assert, sin aflojar nada. Commit `235a83a`.
- **Riesgo:** ninguno.

#### 2. F1-continuidad: «escalón de 0,215 m en d=966» (cerrado)

- **Problema:** el test comparaba el vértice `k` de la sección `i` con el vértice `k` de la sección `i−1`. En d=966 (lado 0) el perfil cambia de **26 puntos** (A puro, perfil denso K2) a **14 puntos** (mezcla A 0,986 + D 0,014, remuestreada a 10+2). El vértice 6 del perfil de 26 puntos está en x = 2,33 m (canal). El vértice 6 del de 14 está en x = 2,87 m (cresta). Son puntos distintos, así que los 0,215 m no son un escalón.
- **Medición de la superficie:** con offset fijo cada 1 cm en esa transición, el salto máximo es **0,096 m**. En las 5 transiciones denso↔mezcla del fixture, cada 5 cm hasta el faldón, también da 0,096 m. Si se comparan solo perfiles con la misma cantidad de puntos, el máximo es 0,192 m (d=212, vértice 9). Está por debajo del tope.
- **Acción:** el vértice `k` se compara solo entre perfiles con la misma cantidad de puntos. En los cambios de cantidad se barre la superficie en offset fijo. El tope sigue en 0,21 m. Commit `e77e18b`.
- **Alternativa descartada:** subir el tope. No hacía falta.
- **Riesgo:** bajo. El test ahora exige que el fixture cruce al menos un cambio denso↔mezcla, así que no puede pasar sin medir esa transición.

#### 7. v10-colisión: «la física queda 9 cm bajo la cresta»

- **Problema:** el test buscaba la cresta solo en las mallas `physOnly`, es decir, las franjas BLOOSE, DBOT y CORDON.
- **Comportamiento medido:**
  - Las franjas físicas se arman con las primeras 10 columnas del perfil (`CUT_D = 9`, `core.js:1281`). Con el perfil denso K2 la cresta cae en la columna 12, 13 o 14 de 25/26.
  - Por eso la cresta queda en la cinta exterior `GRASS` (`core.js:1611`), que es física y visible y sale de los mismos `pts`.
  - Se midió en A y C puros con semillas 3 y 7, unas 150 crestas por caso. **Todas** tienen un vértice físico a menos de 1 mm de la altura dibujada. Ejemplo con A y semilla 7: 148 en GRASS y 2 en ROAD.
  - **No hay colisión 9 cm abajo:** el auto no se mete en el cordón.
- **Defecto real que queda:** en los tramos A/C puros, la cresta y la cara exterior del cordón **se conducen y se ven como pasto** (superficie `GRASS`, material de la cinta exterior), no como `CORDON|ditchwall`. El comentario v10 de `core.js` («la física cubre todo [el cordón con CORDON]») dejó de cumplirse cuando entró el perfil denso K2.
- **Acción:** el test se partió en dos (commit `e77e18b`):
  - «v10-colisión: la cresta visible tiene un vértice físico a su misma altura»: **pasa**, con más de 100 crestas.
  - «la cresta del cordón denso tiene superficie de cordón (no GRASS)»: queda `todo`.
- **Alternativas:**
  - (a) Calcular `cut` por sección: fin del montículo para el perfil denso y 9 para la mezcla. Toca `ribbonMeshes`, `sideBand` y el relleno a 10 columnas. Es un cambio mediano en `core.js`.
  - (b) Remuestrear siempre a 10+2, que era el criterio anterior a K2. Se pierde la suavidad del montículo.
  - (c) Aceptarlo: la cresta sería «cordón viejo con pasto», como pasa hoy con `cordon_viejo_con_pasto`.
- **Consecuencias y riesgo:** el agarre de la cresta es el de GRASS. En el visual, la textura del cordón termina en la cara interior. El riesgo de (a) es medio porque cambia la banda visual SIDEVIS.
- **Recomendación:** (a), en una tarea de geometría con captura de AC. **Decide Lucas** si lo quiere así o si acepta (c).

#### 4. F2-detalle del cordón (CDET): regresión demostrada

- **Problema:** el bloque CDET (`core.js:1385`) toma P[4], P[6] y P[9] como pie interior, cresta y pie exterior. Eso vale para el perfil de 10 puntos. Desde K2 punto 5, los tramos A/C puros usan el perfil denso de 25/26 puntos, y esos índices caen en la primera cara. El filtro `crest < 0.08` descarta casi todo.
- **Medición (d81b1e8):** `{"phys":16,"vis":16,"debris":16,"roots":7,"secs":5,"crestMax":0}`. Solo hay 5 secciones con detalle, y casi no quedan piedras con colisión, gravilla, ramas ni hojas en los cordones.
- **Evidencia:** el comentario de CDET dice «v10: pie interior k4, cresta redondeada k6/k7, pie exterior k9». El perfil denso entra con «Tarea K2 punto 5: si un SOLO tipo manda… su perfil denso… se usa tal cual» (`core.js:760`). Ningún registro dice que se haya querido sacar el detalle.
- **Parche propuesto (no aplicado: `core.js` está fuera de mi alcance):**

```diff
@@ src/core.js (bloque CDET, ~línea 1385)
       // v10: pie interior k4, cresta redondeada k6/k7, pie exterior k9 (antes 4/5/6)
-      const pI = P[4], pC = P[6], pO = P[9], base = pO[0] - pI[0], crest = pC[1] - Math.max(pI[1], pO[1]);
+      // Fase 3: con el perfil denso K2 (25/26 puntos) k4/k6/k9 caen en la primera cara. Se buscan por
+      // geometría, como los tests: cresta = punto más alto antes del faldón de 2 puntos; pies = lo más bajo a cada lado.
+      const Lc = P.length - 2; let kC = 2; for (let k = 2; k < Lc; k++) if (P[k][1] > P[kC][1]) kC = k;
+      let kI = kC; while (kI > 1 && P[kI - 1][1] <= P[kI][1]) kI--; // pie interior: fondo del canal junto al cordón
+      let kO = kC; while (kO + 1 < Lc && P[kO + 1][1] <= P[kO][1]) kO++; // pie exterior: hasta que el campo vuelve a subir
+      const pI = P[kI], pC = P[kC], pO = P[kO], base = pO[0] - pI[0], crest = pC[1] - Math.max(pI[1], pO[1]);
```

- **Prueba del parche (en una copia, `/tmp/f3/w`):**
  - Resultado: `{"phys":502,"vis":502,"debris":478,"roots":227,"secs":161,"crestMin":0.120,"crestMax":0.185}`.
  - «F2-detalle del cordón» **pasa** sin cambiar el test.
  - Los 24 archivos de tests que usan `core.js` dan el mismo resultado que sin el parche. UX-004 falló en la copia solo porque faltaban `_tmp_e2e/*.pista.json`.
- **Consecuencias:** en el tramo de prueba de 1,2 km vuelven 502 piedras y terrones con colisión, 502 de gravilla visual, 227 rastreras y 478 hojas.
  - También cambia **dónde** se ponen las piedras en las secciones de mezcla: los pies se buscan por geometría y ya no por k4/k9. El resultado sigue siendo determinista con la semilla, pero distinto al de hoy.
  - `baseMax` llega a 4,0 m en algunas secciones C (banquina ancha). Solo afecta la estadística `cordonDetalle.baseMax`, no la malla.
- **Riesgo:** bajo-medio. Agrega mallas `STONES_C*` y `SIDEVIS_CORDON_*` (más draw calls) y piedras físicas al pie del cordón.
- **Recomendación:** aplicar el parche y sacar el `todo`. Validar con una captura de AC de un tramo A (cordón).

---

### Decisiones de diseño (las decide Lucas)

#### 1. F1-bombeo: spec 2–4 %

- **Problema:** el test original pedía que el borde cayera 2–4 % y llegara a ~4 % en curva cerrada.
- **Comportamiento actual:** `CROWN` vale 0 en recta y en curva. `core.js:372` dice `return 0 * (…)`. La sección es eje + peralte y el peralte sigue mandando en las curvas (ese test pasa).
- **Evidencia:** test45 («sin bombeo; con sol bajo la mitad izquierda quedaba en sombra (dos tonos)»), `docs/NIGHT_SESSION_STATUS.md:18`, GEO-04 en `ROADMAP_MEJORAS_PRIORIZADO.md:53` y `ESTADO_ACTUAL_ROADMAP.md:25` (PENDIENTE). Las normales de la calzada ya se escriben casi verticales en el KN5 (`flatN`, test43, `app.js` buildKN5).
- **Alternativas:**
  - (a) Dejar 0: la calzada es plana y el agua no escurre.
  - (b) GEO-04: volver a 2–4 % con las normales casi verticales que ya existen (`flatN`) y probar en AC con sol bajo.
  - (c) Bombeo chico (~1 %) como término medio.
- **Consecuencias:** con bombeo cambian la física (la rueda siente el centro alto), el charco de las huellas y la capa de agua.
- **Riesgo:** medio. Vuelve el problema de los «dos tonos» si `flatN` no lo cubre en todos los materiales de la calzada.
- **Recomendación:** (b) dentro de GEO-04, con captura AC. Hasta entonces, `todo`.

#### 3. F2-cordón: alto del cordón

- **Problema:** hay tres specs que no coinciden:
  - El comentario de `core.js:661` dice 0,25–0,5 m, «medido con la funda (6970/6972)».
  - El código hace `ckh = min(0,40, alto·0,75)` (`core.js:677`). El factor 0,75 no está documentado.
  - K2 punto 5 (`docs/RETOMAR_20261125.md:6`) pide cresta de 0,15–0,35 m y base de 1,1–1,8 m.
- **Medido (A puro, semilla 7, 679 secciones):**
  - `ckh` (alto pedido): 0,176 / 0,270 / 0,375 m (mín / mediana / máx).
  - Alto real de la cresta sobre el pie interior: 0,025 / 0,197 / 0,289 m. `mound()` lo recorta para cumplir el tope de 38° y el quiebre ≤ 15° en la base disponible. El comentario de `mound()` ya avisa que «cresta 0,15-0,35 y quiebre ≤15 son geométricamente incompatibles en base 1,1-1,8».
- **Alternativas:**
  - (a) Spec K2, 0,15–0,35 m: el código casi la cumple. Habría que cambiar el test a ese rango y medir el alto real.
  - (b) Spec de la funda, 0,25–0,5 m: sacar el 0,75 y aceptar caras más empinadas o una base más ancha.
  - (c) Dejar el 0,75 y documentarlo.
- **Consecuencias:** el alto del cordón cambia cuánto «salta» el auto al pisarlo y la sombra que tira.
- **Riesgo:** bajo para (a) y (c). Medio para (b), porque choca con el limitador de 38°.
- **Recomendación:** (a), que es lo último pedido (K2). Falta que Lucas lo confirme.

#### 5. v10-cresta: cresta redondeada y bajada al pasto

- **Parte resuelta:** el `todo` decía «cresta en pico de 38°». Medido hoy, **ninguna** sección A/C tiene la cresta en pico (0 de 631 en A): la pendiente junto a la cresta es menor que el 50 % de tan 38°. Lo resolvió el «fix cresta» de K2 punto 5 en `mound()` (las dos caras cierran en la misma cresta, con rampa de pendiente que llega a 0 en la cresta). Esa mitad quedó como test que **pasa**.
- **Parte abierta:** la caída de la cresta al pasto es mayor que 0,1 m solo en 137 de 631 secciones. Valores: p10 / p50 / p90 = 0,006 / 0,067 / 0,121 m. Causa: «06/12 fase B: el campo sube con el talud junto al cordón» (`core.js`, `campo = … + max(0,E)·1,2`), y no hay un umbral nuevo documentado.
- **Alternativas:**
  - (a) Bajar el umbral del test, por ejemplo a 0,03 m (es una decisión, no un arreglo).
  - (b) Limitar cuánto sube el campo detrás del cordón, para que siempre haya una bajada visible.
  - (c) Aceptar que en terraplén el cordón «se apoya» en el campo.
- **Riesgo:** bajo.
- **Recomendación:** (b) o (c), según cómo se vea en AC. Decide Lucas.

#### 6. v10-cuneta B: contratalud

- **Problema:** el test pide un contratalud de 0,8–1,5 H:V. La primera sección medida da 9,86.
- **Medido (B puro, semilla 3), H:V p10 / p50 / p90 según `o.suavizado`:**
  - 0 → 2,23 / 2,61 / 2,95. Coherente con test186, «pared más tendida», hvE ≥ 1,7.
  - 0,3 → 4,19 / 4,92 / 5,64.
  - 0,6 (por defecto) → 8,29 / 10,31 / 12,46. Es una cuneta casi sin pared.
- **Evidencia:**
  - La U de «06/12 etapa 1» y test216 («corte en V, debe ser U suave») está documentada.
  - El suavizado por defecto de 0,6 viene de test187 («todas deberían tener suavizado, editable»).
  - Ningún registro dice cuánto puede tumbar la pared el suavizado.
- **Alternativas:**
  - (a) Nuevo rango del contratalud con suavizado 0 (≈ 1,7–3,5 H:V) y que el suavizado no toque la pared exterior de B.
  - (b) Bajar el suavizado por defecto (por ejemplo a 0,3).
  - (c) Aceptar la cuneta tendida y cambiar el test a la U medida.
- **Consecuencias:** con la pared tendida, la cuneta B casi no «encajona» y el auto entra y sale sin castigo.
- **Riesgo:** bajo.
- **Recomendación:** (a). Mantiene la U suave del fondo y devuelve la pared de la foto 6896. Decide Lucas.

#### 8. GrassFX SHAPE_SIZE

- **Problema:** `src/entorno.js:309` escribe `SHAPE_SIZE = 1.3` («v17 (Claude 30/11, Lucas: 'el pasto es chato')»). `docs/ESTADO_GENERAL.md:7` (reporte del 30/11 16:35) dice «GrassFX más alto (SHAPE_SIZE 1,6) (test19)».
- **Evidencia:** `git log -S` encuentra 1.3 desde el primer commit que tiene ese archivo (`65063f3`, squash del 02/12). No hay ningún registro de 1,6 en el código ni del cambio de 1,6 a 1,3.
  - Según `docs/H4_ASSETS_PROPUESTA.md:116`, un SHAPE_SIZE más alto da hojas más grandes y **menos** densidad (el default es 1,0).
- **Alternativas:**
  - (a) Confirmar 1,3 y corregir el doc.
  - (b) Volver a 1,6.
- **Riesgo:** bajo y solo visual (CSP).
- **Recomendación:** que Lucas mire una captura con cada valor. Si no la hay, (a).

## Archivos y commits de esta fase

- `235a83a`: `tests/phase21_build.test.js` (BUILD-1 cerrado).
- `e77e18b`: `tests/tarea_f_perfil.test.js` (continuidad, colisión y cresta medidas de nuevo; comentario de CDET con el parche).
- `217769d`: `src/app.js` (`kn5NodeNames` en buildKN5), `tools/kn5_preflight.py`, `tools/kn5_auditoria.py`, `tests/kn5_export_preflight.test.js` y `tests/test_kn5_preflight.py` (ver `VALIDACIONES_PENDIENTES_ASSETTO_CORSA.md`).
- `1abf29f`: `tools/kn5_auditoria.py` y `tests/test_kn5_preflight.py` (el horizonte `far_*` pasa de aviso a info).

## Otras decisiones pendientes (coordinador, 13/12 23:00)
| # | Tema | Situación | Opciones | Recomendación |
|---|---|---|---|---|
| D-1 | Push de los commits locales y publicación en GitHub Pages | Todo está en la rama local; la web sigue con la vista 3D en blanco en tramos largos | Autorizar el push y publicar, o solo el push | Autorizar el push ya (respaldo), y publicar después de probar el `index.html` local en la PC |
| D-2 | GEO-06 en pistas guardadas | Hoy las pistas guardadas conservan el muestreo viejo (marca por edición) | (a) dejarlo así; (b) botón «pasar a la malla fina»; (c) aplicar a todas | (b): con el muestreo viejo, el guardaganado de 2,6 m se construye como un pozo de 5 m |
| D-3 | GEO-07 forma de salto por defecto | Hoy es «loma». Se agregaron rampa, meseta y recepción progresiva | Elegir la forma por defecto | Meseta o recepción progresiva: la loma comprime ~3 g al aterrizar y las nuevas ~1 g. Estimación de masa puntual, hay que probarlo manejando |
| D-4 | Terreno detrás del talud (`buildTerrain`) | Zanja de hasta 1,5 m con ladera del 25 % y 4,2 m en zigzags | Arreglarlo (cambia el terreno de todas las pistas) o dejarlo | Arreglarlo con una prueba visual previa |
| D-5 | Controles que no hacen nada (17 del panel «Entorno nuevo», `envSem`, `bordeOtra`, `gpsFile`) | Están ocultos; no se quitó ninguno | Conectarlos o quitarlos | Quitar `gpsFile` y `envSem`; decidir si el panel de entorno nuevo se conecta |
| D-6 | CLI-10: agua del barro con clima «Seco» | Se propuso bajarla al 29 % de «Húmedo»; no se aplicó porque cambiaba los huellones que aprobaste | Mantener o bajar | Mantener, salvo que quieras el barro seco más seco |
| D-7 | SEG-05: versionar `rio_grande_produccion.pista.json` y los assets aprobados | El `.pista.json` no aparece en el repo, en `C:\Users\Lucas` ni en `D:\` (búsqueda de 5 niveles); los assets ya están respaldados en D: | Decir dónde está; decidir LFS o no | Indicar la ruta. Los 15 GB de fotos en LFS no convienen; alcanza con los DDS aprobados (unos 28 MB) |
| D-8 | Física (F-01 a F-05) | Valores nuevos sin manejar | Manejar y devolver comentarios | Ver `PRUEBAS_CONDUCCION_PENDIENTES.md` |
