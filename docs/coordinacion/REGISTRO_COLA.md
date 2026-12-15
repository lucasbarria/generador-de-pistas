# Registro de trabajos de la cola local (PC de Lucas)

Mecanismo: el script `_tmp_e2e\cola\<nombre>.ps1` se sube con `device_commit_files`. Una tarea programada corre los scripts de a uno, en orden alfabético, y anota inicio, fin y código de salida en `_tmp_e2e\cola\cola_log.txt`. Después mueve cada script a `cola\hecho\`. Los resultados se leen trayendo los logs con `device_stage_files`.

Reglas:
- Un solo coordinador (Claude principal).
- Un trabajo pesado (export, instalación o AC) a la vez.
- Cada script verifica el HEAD esperado antes de aplicar parches y tiene un log propio.
- Un trabajo no cuenta como COMPLETADO hasta leer el log.
- Nada destructivo se reintenta solo.

Estados: PREPARADO, ENVIADO, EN EJECUCIÓN, COMPLETADO, FALLIDO, CANCELADO, BLOQUEADO.

| Id | Descripción | Script | Enviado | Depende de | Estado | Resultado | Logs |
|---|---|---|---|---|---|---|---|
| test303 | Pisos vs fotos (barro, nieve, relieve) | claude_test303.ps1 | 11/12 12:58 | HEAD 2da9f2e | COMPLETADO | exit 0, HEAD 3f13c63, capturas revisadas | claude_test303_log.txt |
| test304 | Tierra seca/mezclada | claude_test304.ps1 | 11/12 13:28 | HEAD 3f13c63 | FALLIDO | git am: el parche incluía index.html/version.json; abortado sin cambios | claude_test304_am_log.txt |
| test304b | Igual que test304, con el parche solo de `src/` | claude_test304b.ps1 | 11/12 13:49 | HEAD 3f13c63 | COMPLETADO | exit 0, HEAD 2494bac; cámaras fuera del camino (pista base equivocada: cuneta_test26) | claude_test304b_log.txt |
| zpiloto01 | Piloto inocuo: rama, HEAD, status, disco, procesos de AC, cola | claude_zpiloto01.ps1 | 11/12 13:58 | después de test304b | COMPLETADO | rama ok, HEAD 2494bac, C libre 8,9 GB | claude_zpiloto01_log.txt |
| test305 | Tierra seca (rodadas20 = rodadas18 con clima seco) + auditoría | claude_test305.ps1 | 11/12 14:12 | HEAD 2494bac | COMPLETADO | exit 0, HEAD e7d5eb8; tierra seca mezclada visible | claude_test305_log.txt |
| zinventario01 | Inventario de tamaños (solo lectura) | claude_zinventario01.ps1 | 11/12 14:33 | — | COMPLETADO | 934 filas, CSV | claude_zinventario01.csv |
| zborrar01 | Borrado de pistas/exports/corridas de prueba (autorizado por Lucas 14:36) | claude_zborrar01.ps1 | 11/12 14:36 | AC cerrado | COMPLETADO | 541 borradas, 0 errores; +36 GB en C, +58 GB en D | claude_zborrar01_log.txt |
| test306 | Clima lluvia sin cambios de código (rodadas21) | claude_test306.ps1 | 11/12 14:37 | HEAD e7d5eb8 | EN EJECUCIÓN | — | claude_test306_log.txt |
| test307 | Reflejo CSP en hielo/barro/tierra mojada, lluvia (rodadas22) | claude_test307.ps1 | 11/12 14:40 | HEAD e7d5eb8 + pisos_fix9 | ENVIADO | — | claude_test307_log.txt |
| test307 | Reflejo vía SHADER_REPLACEMENT de CSP | claude_test307.ps1 | 11/12 14:40 | e7d5eb8 + fix9 | COMPLETADO | exit 0 pero SIN efecto visual (brillo idéntico); RECHAZADO como vía | claude_test307_log.txt |
| test308 | Huellas propias en tierra mojada y barro | claude_test308.ps1 | 11/12 15:06 | commit test307 + fix10 | COMPLETADO | huellas sin tono oliva; tierra mojada menos saturada | claude_test308_log.txt |
| zdiag01 | ext_config de test307 + versión CSP (solo lectura) | claude_zdiag01.ps1 | 11/12 15:19 | — | COMPLETADO | la sección llegó; CSP 0.2.11 | claude_zdiag01_log.txt |
| test309 | Reflejo dentro del kn5 (ksPerPixelMultiMap) | claude_test309.ps1 | 11/12 15:38 | commit test308 + fix11 | COMPLETADO | hielo refleja el cielo (+27 % de brillo); APARIENCIA COMPROBADA en capturas; física no evaluada | claude_test309_log.txt |
| test310 | Hielo universal fase 1 (ksPerPixelMultiMap_AT) | claude_test310.ps1 | 11/12 16:20 | commit test309 + fix12 | COMPLETADO | hielo OPACO y bordes en escalera; RECHAZADO | claude_test310_log.txt |
| test311 | Hielo translúcido + bordes curvos + clavos | claude_test311.ps1 | 11/12 16:51 | + fix13 | FALLIDO | export abortó: normales nulos (triángulos degenerados del marching squares); exit 0 engañoso del script | claude_test311_log.txt |
| test312 | Igual + limpieza de triángulos | claude_test312.ps1 | 11/12 17:51 | + fix14 | COMPLETADO | bordes curvos OK; alpha-to-coverage = casi binario (opaco o invisible), clavos invisibles | claude_test312_log.txt |
| test313 | Mezcla alfa real (modo 1) en hielo y clavos | claude_test313.ps1 | 11/12 18:16 | + fix15 | COMPLETADO | translúcido de verdad; clavos visibles pero bandas muy blancas; ripio con hielo aún claro; sin parpadeo visible en las capturas fijas | claude_test313_log.txt |
| test314–320 | Iteración de la capa de hielo (ver INFORME_HIELO.md) | claude_test314–320.ps1 | 11/12 18:41–21:15 | cadena de fix16–fix22 | COMPLETADO | test318: causa raíz (malla opaca); test320: estado actual | claude_test3xx_log.txt |
| test321 | Pistas de manejo hielo_fisA/B (_EXT_SURFACE_TYPE=ICE) | claude_test321.ps1 | 11/12 22:08 | + fix23 | FALLIDO (install) | export OK; install falló porque el nombre de la pista sale en minúsculas | claude_test321_log.txt |
| test321b | Instalar hielo_fisa/fisb | claude_test321b.ps1 | 11/12 22:39 | exports de test321 | COMPLETADO parcial | instaladas; error al editar el surfaces.ini ($T y $t son la misma variable en PowerShell) | claude_test321b_log.txt |
| test321c | Reintento de la instalación | claude_test321c.ps1 | 11/12 22:41 | — | FALLIDO | las pistas ya existían (install no sobrescribe): sin cambios | claude_test321c_log.txt |
| test321d | FRICTION 0,95 en el ICE de hielo_fisb + verificación | claude_test321d.ps1 | 11/12 22:43 | — | COMPLETADO | fisa 0,25 / fisb 0,95, las dos con _EXT_SURFACE_TYPE=ICE | claude_test321d_log.txt |
| test322 | Agua en los surcos del barro (aguaBarro) | claude_test322.ps1 | 11/12 23:08 | + fix24 | COMPLETADO | aparece agua, pero en placas rectangulares azules (material puddle) | claude_test322_log.txt |
| test323 | Nieve: manchones, tile 4 m, media 158 | claude_test323.ps1 | 11/12 23:27 | + fix25 | COMPLETADO | más relieve, pero blanca y arrugada | claude_test323_log.txt |
| test324 | Agua del barro en punta, material puddle_barro | claude_test324.ps1 | 12/12 00:12 | + fix26 | COMPLETADO | marrón y con forma redondeada; beige plano | claude_test324_log.txt |
| test325 | Nieve: media 132, relieve 2,0 | claude_test325.ps1 | 12/12 00:31 | + fix27 | COMPLETADO | menos arrugada, gris azulada suave: aceptable | claude_test325_log.txt |
| test326 | Agua del barro más oscura y con brillo | claude_test326.ps1 | 12/12 00:50 | + fix28 | COMPLETADO | algo más oscura; sigue plana. El piso de barro de abajo parece ripio gris oliva, no barro (pendiente) | claude_test326_log.txt |
| test327 | Barro rehecho, sin agua | claude_test327.ps1 | 12/12 01:44 | + fix29 | COMPLETADO | barro marrón, sin aspecto de ripio; plano | claude_test327_log.txt |
| test328 | Barro + agua clara + huellas de nieve (atlas) | claude_test328.ps1 | 12/12 02:08 | + fix30 | COMPLETADO | agua beige turbia; huellas de nieve casi invisibles; clavos en ICE muy blancos | claude_test328_log.txt |
| test329 | Clavos sobre la capa de hielo | claude_test329.ps1 | 12/12 02:27 | — | FALLIDO (script) | control de HEAD mal escrito | claude_test329_am_log.txt |
| test329b | Ídem | claude_test329b.ps1 | 12/12 02:50 | — | FALLIDO (script) | el script se mataba a sí mismo (patrón de limpieza de procesos con su propio nombre) | — |
| test329c | Ídem | claude_test329c.ps1 | 12/12 03:13 | — | COMPLETADO | clavos visibles sobre la capa en todos los pisos, pero como rayas blancas macizas | claude_test329c_log.txt |
| test330 | Barro con volumen + clavos tenues + nieve más contrastada | claude_test330.ps1 | 12/12 03:38 | + fix31 | COMPLETADO | clavos finos y tenues (bien); surcos hondos casi no se notan desde la cámara; huellas de nieve todavía muy tenues | claude_test330_log.txt |

## test331 — PENDIENTE (PC desconectada del puente)
- Cambios: agua del barro con UV que cruza la tira (orilla oscura ~[40,29,20] → centro claro ~[96,84,70]), clase `agua_barro` specular 0,6 / exp 90; huellas en nieve con CMP [72,80,100], SHD [46,58,90], alfa compactada 0,8 y columnas suaves con piso 0,35.
- Archivos listos: `pisos_fix32.mbox` (docs cfbfe8d + este commit, sobre "Barro con volumen"), `claude_test331.ps1`, `superficies_barro04.pista.json`.
- Nube: tests 210/17 (17 fallas viejas); generar + exportar barro04 OK (33 tramos de agua en surcos).
- Falta: copiar a la PC y correr la cola cuando el puente vuelva.

## test332 — PENDIENTE (preparado; va después de test331)
- Pista nueva `curvas_rodadas01` (704 m, 3 horquillas de radio 28 m: grava, barro húmedo, hielo con clavos) para ver las pasadas extra en curvas y las salidas al pasto.
- Vistas `vistas_curvas01.json`: elevada, cenital y borde exterior por horquilla. Están en el marco del spawn, suponiendo spawn ≈ d 43 como en las pistas sup3.
- Sin parche propio: test331 aplica `pisos_fix32` (5 commits, incluido el de curvas/salidas) y test332 comprueba que HEAD sea "Rodadas: pasadas extra en curvas*".

## Resultados test331–335 (12/12, mañana)
- **test331** (run_20261212_095503): CORREGIDO, NO APROBADO. Las huellas en nieve se ven más (bandas grises), todavía suaves. El agua del barro mantiene el mismo aspecto.
- **test332** (run_20261212_101913): la pista curvas_rodadas01 se instaló bien, pero las cámaras no apuntaban a las curvas.
- **test334** (run_20261212_102547): con el lado izquierdo/derecho invertido (`right_m` positivo es la izquierda) se ven las rectas, pero las horquillas quedaban más adelante.
- **test335** (run_20261212_104646): con el spawn en d ≈ 12 se ven las 3 horquillas desde arriba.
  - En hielo con clavos se ven muchas pasadas distintas que se abren y cierran en la curva. En ripio, las huellas casi no se ven desde 55 m.
  - Las salidas al pasto no se distinguen a esa distancia. Las vistas cercanas fallaron: una quedó dentro del pasto y otra mirando el montículo central.
  - Encontrado: la sombra de los árboles sobre el barro sale casi negra. Corregido en test336 (más luz ambiente y menos difusa).
- **test333** (run_20261212_104017): el kn5 tiene `puddle_barro` con ksPerPixelMultiMap, txMaps y txNormal (verificado leyendo el kn5), pero en la captura el agua no cambió.
  - **Diagnóstico después de 5 intentos con el agua (test322, 324, 327, 331, 333):**
    - las tiras de agua miden ≤ 0,4 m de ancho y se ven como placas beige lisas;
    - el reflejo del cielo de AC no aparece con este sol y este ángulo;
    - el color "más claro que el barro" sin reflejo real se lee como una tabla, no como agua.
  - **Cambio de estrategia propuesto, pendiente:**
    - agua oscura marrón-gris (como el barro mojado, más lisa) que dependa del reflejo;
    - charcos más anchos que llenen el surco entero en tramos;
    - o usar los charcos de CSP (RainFX `PUDDLES_MATERIALS`), que reflejan de verdad cuando hay humedad en el clima.
- **test336** (run_20261212_111403, curvas_rodadas02): el parche se aplicó (head e560623).
  - La sombra de los árboles sobre el barro **sigue casi negra**: el cambio de ambient/diffuse no alcanzó. Puede ser que CSP no use ksAmbient con ksPerPixelMultiMap; queda PENDIENTE.
  - Las vistas desde afuera del vértice muestran las horquillas enteras. Las salidas al pasto no se distinguen en la captura; hace falta una vista más baja y cerca, o subirles el contraste.

## test337–338 (12/12, tarde): charcos A vs B
- **test337** (barro06):
  - **A**, el agua propia: opaca, color café con leche, con espuma y orilla fina, según las fotos IMG_7134–7137 de Lucas. La textura ya se parece a las fotos.
  - **B**, los charcos de CSP: `PUDDLES_MATERIALS` + mud/puddle_barro, capturado con lluvia (`--weather-type 7 --rain 0.6`). El cielo cambió a nublado, pero **no apareció ningún charco de CSP**.
  - **Decisión (Lucas me dejó elegir): A.** B queda configurado: no molesta y puede sumar con lluvia real en una sesión larga.
- **test338** (barro07): saqué la sombra del agua en el kn5 (castShadows 0). Al lado de cada tira **sigue la franja oscura rayada**, así que no era la sombra del agua.
  - Hipótesis siguiente: es la sombra del labio dentro del surco de 13 cm, con acné de sombra (rayas) sobre la piel del barro.
  - Las tiras parecen apoyadas sobre el lomo y no dentro del surco. En la nube, el agua cae en el fondo del surco de la piel (comprobado con `meshHAt` contra los vértices de BARRO_SURCO), así que la diferencia está en cómo se ve en AC. PENDIENTE.
- **test339** (sol arriba, SUN_ANGLE 0): la franja oscura siguió igual, así que **no es una sombra**. Es la huella decal `fade_rodada_barro`, demasiado oscura (k 0,7 + húmedo 0,3) y con las rayas del dibujo de la cubierta.
- **test340** (barro08): con k 0,9, húmedo 0,15 y alfa 0,6, la huella pasó de casi negra a marrón húmedo con rayas de cubierta, y el agua ya no parece una tabla flotando sobre un pozo negro. CORREGIDO, falta validación visual de Lucas.
  - Sigue habiendo un desfase lateral chico entre el agua (fondo del surco) y el centro de la huella.

## test341–342 (12/12, noche): curvas de cerca
- **test341** (run_20261212_180647): vistas a 6 m de altura en las 3 horquillas, usando la posición real del spawn (d 55, sacada de `S.result.res.zone`).
  - En la horquilla de hielo había ~14 pasadas paralelas con rayas de clavos blancas macizas: parecía un disco de vinilo.
  - Una salida dejaba una barra blanca (calco de nieve) dentro del camino.
- **test342** (run_20261212_183415, curvas_rodadas03): las pasadas de curva serpentean (λ 14–40 m, amplitud 0,5–1,1 m) y los clavos tienen alfa máx. 0,24.
  - Las rayas blancas bajaron. Las pasadas siguen bastante concéntricas en la horquilla, aunque ahora se cruzan algo.
  - En ripio, las huellas casi no se ven desde 55 m de altura.
  - Las salidas al pasto **todavía no se distinguen** en las capturas: el pasto alto del borde y las matas las tapan. PENDIENTE: una vista a ras del suelo, o subirles el contraste.
  - Visto: en la horquilla de barro hay una franja azul (agua de cuneta) del lado de adentro. Revisar si invade la calzada.

## test343–344 (12/12, noche): salidas al pasto visibles
- **test343**: material propio `fade_salida`, que CSP no cubre con pasto 3D (OCCLUDING_MATERIALS_ALPHA). Por primera vez se ve la salida de la horquilla de ripio (corte por adentro), pero en color tierra colorada (rojizo).
- **test344** (run_20261212_194845): color tierra marrón. La salida se ve como trazos oscuros cortados sobre el borde. Es angosta porque la cuneta interna limita cuánto puede salir (`fueraMax` ≈ 0,2–0,5 m).
  - Las vistas a 1,8 m quedaron debajo del terreno o dentro del pasto (descartadas).
  - PENDIENTE: que la salida se lea como un auto que se fue al pasto. Hace falta una huella más ancha y continua en banquinas sin cuneta y aplastar las matas 3D (tufts) en su recorrido. Ver una salida hacia afuera en ripio (en esta semilla la de afuera cayó en el hielo).

## test345–349 (12/12, noche)
- **test345**: con semilla 11 (`rod_semilla`) hay una salida hacia afuera en la horquilla de ripio. Donde el auto pisó ya no hay matas, pero el calco no se veía.
- **test346**: la cola quedó trabada en la exportación de 20:28 a 21:49. Lucas finalizó la tarea y `zprobe01` confirmó que la cola volvió a correr.
- **test347** (run_20261212_221445): sombra sobre barro con ambiente 1,0 / difusa 0,23. La sombra de los árboles ya no sale negra, sale gris como en el ripio: CORREGIDO. La salida seguía invisible.
- **test348**: la salida quedó 7 cm sobre el perfil y seguía invisible. Al leer el kn5 encontré la causa: el calco `fade_salida` existe, pero solo el 12 % del atlas tiene alfa > 0,5, y con alpha-to-coverage AC descarta el resto.
- **test349** (run_20261212_231259): con alfa ×2,4 (`aMul`) **la salida se ve**: una franja de tierra oscura sobre la banquina del lado de afuera de la horquilla, de unos 40 m. Pendiente: color algo rojizo, tramos con tonos escalonados, y falta la validación de Lucas.
- Nota: la franja azul de la horquilla de barro es el hielo del tramo siguiente (las ediciones van por d del eje y del lado de adentro empiezan antes). No es un error.
- Posible causa de que en ripio las huellas casi no se vean: igual que en la salida, el alfa de su atlas cae bajo 0,5 y alpha-to-coverage lo corta. Sin tocar hasta que Lucas lo valide.
- **test350**: falló el `git am`, porque el parche llevaba commits de docs que no estaban en la PC. **test350b** (run_20261213_000448), solo con el commit de código: todas las huellas pasan de alpha-to-coverage a mezcla real (blend 1 + malla transparente), igual que el hielo. En ripio pasan de ~0 % visible a verse suaves.
- **test351** (run_20261213_003026): huellas de ripio con k 0,8 y alfa ×1,5. **Se ven claramente**, varias pasadas en la recta y en la horquilla: CORREGIDO, falta validación de Lucas.
  - Con la mezcla real, la salida al pasto dejó de verse. Probablemente la tapa la banda de banquina (sideVis), que se dibuja después. PENDIENTE: dejar la salida con alpha-to-coverage (aMul 2,4 ya la hace opaca) o dibujarla después de la banda.
- **test352** (run_20261213_005406): la salida vuelve a alpha-to-coverage (opaca, aMul 2,4, color fijo de tierra) y **se ve otra vez**: una franja marrón pareja sobre la banquina de afuera de la horquilla. Las huellas de ripio siguen visibles. CORREGIDO, falta validación de Lucas.

## 13/12 mañana
- **Patrón en el barro (Lucas):** venía del agua del surco: lentes iguales en todas las pasadas, incluidas las de curva.
  - **test353:** solo 3 pasadas y tramos de 0,8–7,8 m. Seguía el patrón.
  - **test356** (run_20261213_093150): solo la principal y la secundaria más marcada, con tramos de 2–14 m y huecos variables. Quedan pocos charcos largos e irregulares y **el patrón desapareció**. CORREGIDO, falta validación de Lucas.
- **FPS** (test354/355, `fps_muestra.py` lee acpmf_graphics.packetId durante la captura con cámara libre): curvas_rodadas14 (huellas transparentes) mediana **192 fps**, p10 158. curvas_rodadas02 (antes) mediana 189 fps, p10 112. **Sin pérdida medible.** Es una medición aproximada: cámara libre, no manejando.
- **test357** (run_20261213_113719): pozos y charcos aleatorios, a pedido de Lucas.
  - Pozos: radio 0,22–1,5 m con muchos chicos y pocos grandes, alargamiento 1–3,6×, y un 22 % sale en grupos de 2–3.
  - Charcos en huellas: 0,35–5,4 m de largo, con cola larga.
  - Agua del surco del barro: tramos de 0,6–14 m.
  - En la horquilla de barro ahora hay tiras cortas y largas y un pozo grande irregular con agua. Falta la validación de Lucas.
- **test358** (run_20261213_120309): huellones como en IMG_7140 de Lucas.
  - Visual 15 cm de hondo con labio de 9 cm; la física sigue en 7,5 cm.
  - Dibujo de cubierta en V marcado (tread 0,42) y red de grietas de secado (Voronoi, fuerte en seco y nada con lluvia).
  - Agua de charcos y cunetas marrón turbia con la clase agua_barro, ya no azul.
- **test359** (run_20261213_122453): barro marrón más grisáceo, más parecido a la foto. Falta la validación de Lucas.

## test360 / test361 — 13/12 — Huellones que se sienten
- Cambio (pisos_fix54, commit afd90f8 en PC): barro profFis 0.075→0.13, labioFis 0.03→0.06, prinFis 0.5→0.8, secundarias ×1,8 (varios huellones), más cobertura de agua en surcos.
- test360: pista.json no copiada a tarea_j → se generó la plantilla rio_grande (capturas en pasto). Sin valor; corregido en test361.
- test361 (superficies_barro13, run_20261213_131624_011249): agua en canales largos dentro de los surcos, labios levantados, grietas. **Vista APROBADA (captura). Física IMPLEMENTADO — NO VALIDADO (falta manejo de Lucas).**

## test362–366 — 13/12 — Agua de los huellones
- 362: agua más oscura + nivel variable + 3 pasadas → se confundía con el barro y quedaban cadenas de hojas. RECHAZADO.
- 363/364: nivel parejo / sigue el fondo → mismas hojas (la causa eran tramos mojados de 0,6–2 m con huecos chicos).
- 365: color café con leche más cálido (OK), hojas siguen.
- 366 (superficies_barro18, run_20261213_151118_633133): tramos ≥ 2,5 m, huecos ≥ 0,6 m, puntas cortas, sin charquitos < 1,2 m → canales largos de ancho irregular. **CORREGIDO Y APROBADO (vista).** Física: IMPLEMENTADO — NO VALIDADO.
- Pendiente menor: puntas algo rectas en vista cenital.

## test367 / test368 — 13/12 — Puntas del agua y horquilla de barro
- 367 (curvas_rodadas17, run_20261213_155101_976591): puntas 0,7–1,5 m aguzadas; horquilla de barro (vistas_curvas12 h2): canales siguiendo las rodadas curvas. APROBADO (vista).
- 368 (curvas_rodadas18, run_20261213_162101_070810): descarta tiras < 7 cm; diferencia visual mínima (0,3 % píxeles). APROBADO.
- Física de huellones e hielo: IMPLEMENTADO — NO VALIDADO (manejo de Lucas).

## MISIÓN CONSOLIDACIÓN — E0 (13/12, 16:50–17:25)
| ID | Hallazgo | Archivos | Cambio | Tests | Resultado |
|---|---|---|---|---|---|
| e0-seg04 | SEG-04 | build.py, config/build_manifest.json, tests/test_build_manifest.py | Manifiesto de recursos; valida existencia, tamaño mínimo y sha256 (versionados) antes de escribir; falla nombrando el archivo; `--permitir-faltantes` solo para obligatorios no versionados | pytest 10 | VALIDADO AUTOMÁTICAMENTE. index.html idéntico byte a byte con los mismos recursos |
| e0-cli01 | CLI-01 | src/ui_v2.js, tests/ui_v2_nieve.test.js | «Nieve» en UI simple activa snowRoad y snowAlt 0 m sin pisar valores manuales | node 4 | VALIDADO AUTOMÁTICAMENTE; captura AC pendiente. Riesgo: applyBiome desmarca #snow si el bioma no es montaña |
| e0-cli02 | CLI-02 | src/agua.js, tests/agua_cuneta_frio.test.js | Sin charcos de cuneta sobre nieve/hielo | node 5 | VALIDADO AUTOMÁTICAMENTE |
| e0-seg01-03 | SEG-01/02/03 | src/app.js, src/editor3d.js, tests/seg_proyecto.test.js, tests/fixtures/proyecto_* | Escape + lista blanca de `kind` (#edits, #vpNear, #vpParams, historial); validador puro `ProyectoValida`; loadProject valida antes de tocar la UI; `schema: 2` + `meta` (versión, commit, buildId, idGeneracion) y aviso al abrir otra versión. Corrige clave `bank` duplicada en EDIT_TXT | node 11 | VALIDADO AUTOMÁTICAMENTE; prueba en navegador real pendiente |
| e0-ac01 | AC-01, AC-02, SEG-11 | src/app.js (buildKN5, kn5MeshFinite), tools/kn5_auditoria.py, tools/kn5_preflight.py, tests/kn5_export_preflight.test.js, tests/test_kn5_preflight.py | Limpieza de TEXDEDUP antes de TEXREFS (bug reproducido en Chrome headless y corregido); finitud de mallas antes de escribir; preflight de KN5/ZIP con código de salida | node 2, pytest 13 | VALIDADO AUTOMÁTICAMENTE |
Conteo tras integrar: node 238 pass / 17 fail (mismas 17); pytest 86 pass / 1 fail / 1 skip. Commits locales (cherry-pick desde worktrees aislados): ver `git log` 34c05a8..4c02548.
- resp01 (cola PC): SEG-05 respaldo local en `C:\Users\Lucas\respaldos_generador\respaldo_20261213\` — en curso. PC: 82 commits locales no en origin (son los mismos cambios aplicados por `git am`, con otros hashes; origin ya tiene el contenido equivalente).

## MISIÓN — E1 y E3 (13/12, 17:25–17:50)
| ID | Hallazgo | Archivos | Cambio | Tests | Resultado |
|---|---|---|---|---|---|
| e1-geo | GEO-11, PROC-08, PROC-09 | tools/geo_validador.js, tests/escenarios/*, tests/escenarios_geo.test.js, docs/auditorias/RESULTADOS_VALIDADOR_GEOMETRICO.md | Validador geométrico puro + 15 escenarios + barrido de 50 semillas (12 limpias, 28 solape, 10 caras invertidas+solape). Hallazgo nuevo: zigzag 20 m con ladera 25 % también se solapa | node (5 todo = defectos conocidos) | VALIDADO AUTOMÁTICAMENTE |
| e1-seg06 | SEG-06, SEG-07 | tests/**, package.json, docs/auditorias/CLASIFICACION_FALLAS_TESTS.md | 18 fallas clasificadas: 7 de entorno (skip solo si falta el archivo), 6 obsoletas con evidencia, 9 para decisión de Lucas (`todo`). 3 tests pasan a ejecutar código | node 257/0 en el worktree | VALIDADO AUTOMÁTICAMENTE; decisiones pendientes de Lucas en el doc |
| e1-build | (regresión destapada por SEG-06) | src/app.js | `const BUILD` estaba fijo del 25/11 desde 65063f3 → vuelve el marcador `/*BUILD*/null` | node | CORREGIDO Y APROBADO (index.html lleva el id real) |
| e3-sup01 | SUP-01 | config/parametros_fisicos.json | MUD 0,12→0,02, SNOW 0,04→0,004, CLAY 0,024→0,004, PUDDLE 0,03→0,008, POOL 0,12→0,02, derivados de la escala medida el 18/11 (≈ 9,7·DAMPING·g) | build | IMPLEMENTADO — PENDIENTE DE CONDUCCIÓN (F-01, F-04, F-05) |
| e3-hue01 | HUE-01, HUE-09 | src/rodadas.js, src/app.js, tests/barro_fisica_limite.test.js | Barro físico 9 cm + labio 4 cm; tránsito acotado a ×1 en la malla física; secK no se aplica a curvas/salidas | node 7 (relieve medido ≤ 0,15 m con tránsito 0/1/2) | VALIDADO AUTOMÁTICAMENTE; PENDIENTE DE CONDUCCIÓN (F-02) |
| e3-sup09 / cli05 / ac03 | SUP-09, CLI-05, AC-03, AC-04 | docs/auditorias/PRUEBAS_CONDUCCION_PENDIENTES.md | Sin cambio de valores: en la PC SurfacesFX está apagado y RainFX no está instalado → hoy no hay doble penalización. Prueba F-03 preparada | — | PENDIENTE DE CONDUCCIÓN |
Conteo: node 284 pass / 0 fail / 5 skip / 14 todo; pytest 86 pass / 2 skip.
- **Incidente resp01:** el respaldo local copió ~11 GB y empezó un `git bundle --all`; llenó el disco de la PC (device_commit_files: «device disk full»). Se pidió a Lucas borrar `C:\Users\Lucas\respaldos_generador\respaldo_20261213` (carpeta creada por Claude, incompleta). test369 (sync E0–E3 + export barro19 + preflight) preparado y sin enviar.

## MISIÓN — E4 geometría y sincronización con la PC (13/12, 17:50–19:50)
| ID | Hallazgo | Archivos | Cambio | Tests | Resultado |
|---|---|---|---|---|---|
| e4-geo | GEO-01, GEO-02, GEO-03 | src/core.js, tests/escenarios/escenarios.json, tests/geo_e4_costados.test.js, RESULTADOS_VALIDADOR_GEOMETRICO.md | Costado interno limitado por el pliegue real; grilla espacial de 8 m: el costado termina 0,5 m antes de otra calzada y no la supera en altura; corrimiento del eje comprimido (0,8–1,2 m) | node 7 nuevos; no-regresión: 3 rutas normales con hash de malla idéntico | VALIDADO AUTOMÁTICAMENTE (R5/R8/zigzag14/zigzag20 ladera limpios; 50 semillas: 0 caras invertidas, 2 solapes por calzadas que se pisan). Captura AC pendiente |
| test369/370 | — | cola | Sync E0–E3 por `git apply`: el diff se aplicó pero el `git add` se cortó (el runner trata stderr de git como error) | — | RECHAZADO (sin commit) |
| test371 | — | cola | Commit del sync con `cmd /c` (PC HEAD cf1ced9). Export falló 3 veces: ENOSPC (C: 0 GB) | — | BLOQUEADO por disco |
| zdisk01 / zclean01 | — | cola | Diagnóstico (C: 0 GB; `_tmp_e2e\tarea_j` 18 GB) y, con autorización de Lucas, borrado de 63 carpetas `export_cuneta_test3xx` de Claude → C: 16,96 GB libres | — | APROBADO |
| test372 | SUP-01, HUE-01, AC-02 | cola | Build con manifiesto OK (PC), export `superficies_barro22` OK, install OK, captura `vistas_huellon` | preflight | Export/instalación OK. **Preflight se cayó en Windows** (consola cp1252 y '→') → corregido en tools/kn5_preflight.py + test. Visual de huellones igual a test366 (VALIDADO VISUALMENTE). Física: PENDIENTE DE CONDUCCIÓN en `superficies_barro22` |

## MISIÓN — E2, E5 parcial, licencias y test373 (13/12, 19:50–20:40)
| ID | Hallazgo | Archivos | Cambio | Tests | Resultado |
|---|---|---|---|---|---|
| e2-ren | REN-01..04 | src/app.js, src/entorno.js, tests/visor_ren.test.js, docs/auditorias/MEDICIONES_VISOR_REN.md | 4 texturas de detalle compartidas con conteo de referencias; liberación completa; recuperación degradada del contexto WebGL; culling por distancia | node 7 | VALIDADO AUTOMÁTICAMENTE. Medido (SwiftShader): 2 km 2 589 → 152 MB de texturas referenciadas; 5 km 225 MB. 10 km no medible en la nube → prueba en PC pendiente |
| e5-lic | AC-05, SEG-08, SEG-09 | src/app.js, docs/LICENCIAS_ASSETS.md, tests/export_textos.test.js | LEEME desde la lista real del ZIP; LICENCIAS_DATOS solo con fuentes usadas y marca «no verificada» donde corresponde | node 6 | VALIDADO AUTOMÁTICAMENTE; revisar con un ZIP real |
| e5-sup07 | SUP-07 | src/rodadas.js, src/core.js, tests/rodadas_transicion*.test.js | Fundido de calcos ±3 m con borde irregular, sin hueco | node 7 (el de core falla con el código viejo: hueco 2,00 m) | VALIDADO AUTOMÁTICAMENTE; captura pendiente |
| e5-ter | TER-01, TER-10, CLI-04, PROC-02/04 | src/entorno.js, src/core.js, src/app.js, tests/{horizonte_bioma,hielo_sitio,patrones_semilla}*.test.js | Horizonte según cota/bosque/mar; luz del norte en el hemisferio sur; hielo por propensión (bajos, umbría, puentes) con la misma cobertura; accesos/cunetas con semilla y borde según terreno **solo en proyectos nuevos** (`patrones: 2`) | node 13 | VALIDADO AUTOMÁTICAMENTE; colores estimados, sin validar en AC |
| e5-cli10 | CLI-10 | — | Propuesta de bajar el agua del barro en «Seco» (cov 0,58 → 0,3) **RECHAZADA por el coordinador**: las pistas de huellones aprobadas por Lucas usan clima «Seco»; cambiaría un aspecto aprobado | — | RECHAZADO (sin cambio) |
| test373 | GEO-01/02/03, REN, AC-02 | cola | Sync E4+REN (PC 4c58fd2), export `curvas_rodadas19` OK, **preflight OK sobre KN5 real** (avisos: 18 texturas 512×8192, nodos SIDEVIS duplicados, sin nodos AC_START/PIT/HOTLAP), install OK, captura de horquillas; export temporal borrado al final | preflight | VALIDADO VISUALMENTE: horquillas sin pliegues ni costados sobre la calzada |
Conteo: node 324 pass / 0 fail / 5 skip / 9 todo.

## MISIÓN — UX, GEO-06/07, dificultad y test374 (13/12, 20:40–21:15)
| ID | Hallazgo | Archivos | Cambio | Tests | Resultado |
|---|---|---|---|---|---|
| ux | UX-03/04/05/06/09 | src/app.js, src/ui_v2.js, src/template.html, tests/diag_autoguardado.test.js, tests/ui_v2_estado.test.js | Huella V2 completa; ZIP por streaming termina en «listo»; autoguardado en 4 ranuras con id de pestaña y BroadcastChannel; aviso si falla; DIAG (últimos 50 errores, onerror/unhandledrejection) y botón «Copiar diagnóstico» | node 14; ux_tester 30/30, ux_v2_tester 39/39 (headless) | VALIDADO AUTOMÁTICAMENTE |
| geo06 | GEO-06, GEO-07 | src/core.js, src/app.js, tests/geo06_ediciones_puntuales.test.js, tests/escenarios/* | Ediciones puntuales en filas de 0,5 m (guardaganado 2,6 m: huella 3,75–5,75 → 3,725 m; bache: prof. 0,225–0,300 → 0,297–0,300 m); salto `forma:'rampa'` (labio +15 %, quiebre máx. 1,6 %); saltos viejos conservan la forma | node 7 | VALIDADO AUTOMÁTICAMENTE. Falta UI para crear la rampa; cambia la geometría de pistas guardadas con estas ediciones (es el arreglo) |
| e6-dif | PROC-07 (innovación 11.2) | src/core.js (`dificultadTramo`), src/app.js (línea en el log + sección en LEEME), tests/dificultad_tramo.test.js | Índice 1–10 por km y global; pesos estimados, no calibrados | node 6 | VALIDADO AUTOMÁTICAMENTE |
| test374 | SUP-07, TER, PROC, licencias, UX | cola | Sync E5+UX (PC «Mision E5-UX»), export `superficies_barro23` (13,4 min para 0,53 km), preflight OK, install OK, captura | preflight | VALIDADO VISUALMENTE: las huellas del hielo se funden sobre el barro sin hueco (con reparo: quedan vetas blancas sobre el barro en ~3 m). Horizonte de estepa igual que antes |
Conteo final: node 353 pass / 0 fail / 5 skip / 9 todo; pytest 87 pass / 2 skip. La PC no tiene todavía GEO-06/07 ni la dificultad (sync pendiente).

## FASE 3 (13/12, 21:13–00:xx) — agentes y cola
| ID | Agente / cola | Tarea | Resultado |
|---|---|---|---|
| fase3a | cola | Inventario de la PC + respaldo SEG-05 en `D:\respaldos_generador\respaldo_20261213_2114` | APROBADO: 11 054 archivos (15,0 GB), sha256 iguales, relectura OK; bundle de 854 MB verificado |
| aud | Auditor independiente | 108 hallazgos re-verificados + recorrido completo con Chrome headless | 5 errores reproducidos y 2 hallazgos reabiertos (UX-03, AC-05) → corregidos por el agente de correcciones |
| geo | Geometría | Semillas 28/49 (trazado inválido del generador del barrido), aviso de calzadas que se pisan, RAJA/HUECO en el validador, `hCapLat` (rajas de 2,39 m en 17 semillas), GEO-06 compatible con pistas guardadas, GEO-07 meseta/progresiva + selector | VALIDADO AUTOMÁTICAMENTE (67/67 corridas limpias) |
| ui | Interfaz | 281 controles inventariados: 20 sin efecto (ocultos); rangos, guardado de `rgSect`, sincronización al cargar, 28 ayudas, responsive 380/390/1280 | VALIDADO AUTOMÁTICAMENTE + capturas headless |
| con | Consola | 9 TODO (2 cerrados, CDET regresión, 4 de diseño); SIDEVIS duplicados corregidos; AC_START en layouts (falso aviso) | VALIDADO AUTOMÁTICAMENTE |
| fix | Correcciones | ERR-E2E-01..04, CLI-04 en los extremos, SEG-08, GEO-07, PROC-02/04, UX-09, aviso de calzadas en VALID | VALIDADO AUTOMÁTICAMENTE |
| vis | Auditoría visual y seguridad (solo lectura) | VEG/VIS/SEG3 | Documentado; SEG3-01..06/09, VEG-05 y VEG-01 corregidos después |
| seg3 | Correcciones de seguridad y vegetación | XSS de la biblioteca, nombres de archivo, XML de GPX/KML, timeouts de fetch, carteles, promesas; VEG-05 árboles faltantes; VEG-01 límite del bosque (solo proyectos nuevos) | VALIDADO AUTOMÁTICAMENTE |
| fase3b/c | cola | Rendimiento 1 km y 3 km: export 22,8 / 60,4 min, ZIP 306 / 655 MB, FPS de captura 316 / 310 de mediana | Medido |
| fase3d | cola | Rendimiento 5 km | en curso |
| fase3e | cola | Sync de la Fase 3 + pista de nieve `nieve_f04` (F-04, V-01) | en cola |
| drive | — | Pistas a Drive: el conector limita a ~7 MB; zips entregados en el chat y en `_tmp_e2e\para_drive\`; LEEME de pruebas subido a la carpeta de Drive | PARCIAL |
Conteo: node 410 pass / 0 fail / 5 skip / 6 todo; pytest 95 pass / 2 skip.

## PUBLICACIÓN (14/12, 00:16–00:50) — autorizada por Lucas («Subí lo que tengamos a github y a la rama main, para que lo puedan probar»)
- Build completo en la nube con los 3 DDS opcionales traídos de la PC (cuneta, talud, banquina): sin recursos faltantes, versión `2026.12.14+3c4f425`; node 410 pass / 0 fail.
- Push de `integration/phase-2-final` (34c05a8 → 52d074e) y merge `--no-ff` en `main` (eb0a996 → 0a988b0 → 825c44c). El árbol de main quedó igual al de la rama, sin conflictos (main era el árbol de 65063f3 + el merge del PR #3).
- GitHub Pages ya sirve `2026.12.14+3c4f425` (verificado con version.json).
- **Error propio:** el commit `5282c7d` («Registro: E1, E3…») hizo `git add docs` y versionó `docs/audits/UX_INTEGRAL_2026/` (37 archivos), `docs/PRUEBA_PRODUCCION.md` y `docs/evidence/prueba_produccion/` (4 PNG), que no debían subirse. Se sacaron del árbol (`git rm --cached`, quedan locales, agregados a `.git/info/exclude`) y se volvió a publicar; **siguen en el historial de GitHub**. Borrarlos del historial requiere reescribirlo y forzar el push: pendiente de decisión de Lucas.
- Pendiente de publicar: correcciones del agente SEG3/VEG (en curso).
- **Historial reescrito (14/12 00:45, autorizado por Lucas):** `git filter-branch --index-filter` sobre los 49 commits desde `5282c7d^` para quitar `docs/audits/UX_INTEGRAL_2026/`, `docs/PRUEBA_PRODUCCION.md` y `docs/evidence/prueba_produccion/`. Árbol final idéntico. Push forzado con `--force-with-lease`: rama c8ec600 → 40c65d9, main 825c44c → a929560 (nuevo merge sobre eb0a996). Ningún commit alcanzable desde las ramas contiene esos archivos. Respaldo local de las refs viejas en `refs/respaldo/antes_reescritura_*`. GitHub puede conservar los objetos viejos sin referencia por un tiempo (solo accesibles con el hash exacto).

## MISIÓN 14/12 (cierre de pendientes) — verificación y publicación
| ID | Qué | Resultado |
|---|---|---|
| zverif01 | PC con el código igual a origin (commit «Mision F4»), build completo, export `superficies_barro24` con la exportación optimizada (REN-05), preflight, install, captura | Export **8,0 min** (antes 13,4 min la misma pista en test374), ZIP **175 MB** (antes ~320 MB), PREFLIGHT OK, install OK, captura de huellones igual a test372/374. VALIDADO VISUALMENTE |
| pub2 | Publicación autorizada por Lucas (01:23 «publica a main y web las correcciones») | Push de la rama + merge en `main`; ver versión en version.json |
| apagado | Apagado normal de la PC pedido por Lucas al terminar | Por la cola (`shutdown /s /t 60`, no forzado) |

## MISIÓN 2 (14/12) — optimización final
| ID | Qué | Resultado |
|---|---|---|
| — | PC apagada hasta las 17:58 | Hasta entonces, sin publicar |
| zverif02 (18:02) | Sync a origin 80d8259, build, export `superficies_barro25` | Export 3,1 min, preflight OK, install OK. **Captura no válida**: el pista.json se armó desde `rio_grande_cuneta_test26` (otro recorrido, sin ediciones) y las vistas de `vistas_huellon.json` son del recorrido de barro24 → cámaras sobre el campo. Error de armado del script, no del código |
| zverif03 (18:11) | Mismo proyecto que barro24 (solo cambia el nombre) → `superficies_barro26` | Export **4,7 min** (zverif01: 8,0; test374: 13,4). KN5 236 335 167 B, 625 mallas, 91 texturas: igual a barro24. ZIP 175 MB, PREFLIGHT OK, install OK, captura `huellon_bajo` igual a zverif01. VALIDADO |
| pub3 (18:21) | Publicación (condiciones de la Misión 2 cumplidas) | Build `2026.12.14+13b7bf7`, merge `--no-ff` en `main` (a9fba94 → 67fcd94), Pages sirve `2026.12.14+13b7bf7` (verificado) |
| apagado | — | No se apagó: Lucas está usando la PC |

## Pistas largas sin congelar (14/12 noche) — Lucas: «proba, una vez que ya esté todo subilo»
| ID | Qué | Resultado |
|---|---|---|
| zverif04 (20:17) | Código de 8498d01 aplicado en la PC por diff (sin push previo), build | OK |
| zverif04 a | Re-export del proyecto de `superficies_barro26` | 3,9 min; KN5 **idéntico** al instalado (SHA-256 `b0ce62a2…c4c4`, 236 335 167 B); PREFLIGHT OK |
| zverif04 b | Generar + exportar `perf3_5km` (4,93 km), sin instalar | **17,1 min** (FASE3: 93,6 min); ZIP 953 MB, KN5 727 MB, 2401 mallas; PREFLIGHT OK. Export temporal borrado |
| pub4 | Push de la rama + merge en `main` | ver version.json |

## Pistas largas — iteración 15/12
| ID | Qué | Resultado |
|---|---|---|
| zverif05 | 8 km (código 8498d01) | 28,1 min, PREFLIGHT OK, KN5 1,27 GB. 20 km: chrome_export colgado (sin salida) → Lucas cerró Node.js |
| zverif06 | — | Falló al instante: bug mío en chrome_export (timeout-ms como texto) → corregido (dbcfc33) |
| zverif07 | Código dbcfc33 | barro26 KN5 **idéntico**; 5 km (`perf3_5km_v2`) 17,2 min, PREFLIGHT OK, instalada; captura falló (Administrador de tareas encima de AC). 20 km: se congela en «Plantando vegetación» con 3,7 GB → corte por tope a los 100 min |
| zverif08 | Captura de `perf3_5km_v2` en AC | OK (3 vistas) |
| zverif09 | Código f1b72f1 (REN-07: memoria de generar) | barro26 KN5 **idéntico**; 8 km **25,9 min**, PREFLIGHT OK, sin aviso de mallas extendidas; 20 km: el proceso se cortó a los 17 min (sin salida; ver nota) |
| zverif10 | 20 km (código 831ff57) | Genera completa (22 min) pero se cuelga exportando a 5,3 GB → corte por tope a los 100 min |
| zverif11 | FASE3-10 (control de memoria al exportar, KN5 por piezas, perfil liviano >10 km) | barro26 KN5 **idéntico**; 8 km **cortada** por el control nuevo (92 %/97 %: performance.memory incluye ArrayBuffer) → regresión |
| zverif12 | Umbral corregido: 115 % sostenido 3 s / 125 % | 8 km OK de nuevo (27,8 min, PREFLIGHT OK). 20 km en curso |
