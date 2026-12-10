# Investigación — superficies, agua, texturas y objetos (10/12/2026)

**Fase:** solo investigación. No se cambió código, no se generó ni exportó ninguna pista, no hubo push.
**Repositorio:** `integration/phase-2-final`, HEAD `63facd3` (sin cambios en esta fase).
**Pistas analizadas (solo lectura):** `rio_grande_ux254` instalada en AC, más los análisis previos del KN5 de `ux254` (`_tmp_e2e\claude_ana254*.json`) y de texa…texf.

Clasificación: **CONFIRMADO** · **PROBABLE** · **NO DEMOSTRADO** · **REQUIERE PRUEBA EN AC** · **BLOQUEADO POR FALTA DE EVIDENCIA**.

---

## 0. Antes que nada: dos correcciones a lo que te dije hoy

1. **Sí hubo cambios en la física de los autos hoy.** Te dije que no, y me equivoqué. En `content\cars\INFORME_FWD_FISICAS_2.md` (10/12, una sesión anterior mía) se cambiaron 12 autos tracción delantera. Los originales están en `content\cars\_backup_fisicas_fwd_20261210\`. Los cambios:
   - `BRAKE_DX_MOD` −0,2/−0,3 → −0,05 en todos;
   - embrague automático 2500/4000 rpm;
   - `gol_power_n7_ripio`: masa 1415 → 1030 kg;
   - curvas de potencia suavizadas;
   - barras estabilizadoras del `gol_n6_trend`.

   Esto cambia cómo se siente el auto en cualquier pista, y hay que tenerlo en cuenta al leer lo que notaste manejando.
2. **Los valores de agarre de mi auditoría de superficies (commit 3bf2a04) están mal en 13 claves.** El generador pisa la tabla `SURF` con `config/parametros_fisicos.json` (`PHYS.superficies`) al compilar, y yo leí la tabla sin aplicar ese archivo.
   - Ejemplos: ripio 0,90 (no 0,85), pedregoso 0,85 (no 0,80), fondo de cuneta 0,62/0,08 (no 0,58/0,30).
   - El arreglo de DIRT_ADDITIVE de barro y tierra sí vale: ese archivo no los toca.
   - Hay que corregir el inventario y la auditoría física (etapa 1 del plan).

---

## 1. Física de los pisos — PRIORIDAD 1

### 1.1 Qué tenía `ux254`
`rio_grande_ux254.pista.json` tiene 9 ediciones de superficie de ~368 m cada una, en este orden:

| Tramo (km) | Piso | Tramo (km) | Piso |
|---|---|---|---|
| 0,03–0,40 | ROAD | 1,87–2,24 | CLAY |
| 0,40–0,77 | WET | 2,24–2,61 | MUD |
| 0,77–1,13 | GRAVEL | 2,61–2,97 | SNOW |
| 1,13–1,50 | STONY | 2,97–3,34 | ICE |
| 1,50–1,87 | LOOSE | | |

### 1.2 Tabla: configurado → exportado → asignado en AC → percibido

Lectura de las columnas:
- **Clave AC** y **Grip / Damping / Dirt / CSP exportados:** del `ida\data\surfaces.ini` instalado.
- **Material KN5:** del análisis del KN5 de ux254.
- **Asignación:** cómo arma los nombres de malla el código. Se comprobó en el KN5 de una exportación en la nube de la pista de prueba de superficies (0,43 km, mismo código): 271 mallas físicas y **cada una coincide con una sola clave**, sin ambigüedades. El pasto que hay debajo del camino queda a ≥ 0,25 m: no le gana al camino.

| Superficie | Material KN5 en ux254 | Clave AC | Grip exportado | Damping | Dirt | CSP | Evidencia |
|---|---|---|---|---|---|---|---|
| Asfalto | `rs_*` (foto de ripio) | ROAD | 0,990 | 0 | 0 | — | surfaces.ini + KN5 |
| Asfalto mojado | `rs_*` | WET | 0,780 | 0 | 0 | — | ídem |
| Ripio huella | `rs_*` | GRAVEL | 0,900 | 0 | 0 | GRAVEL FIRM | ídem |
| Ripio normal | `rs_*` | GR_AV_EL_N | 0,820 | 0 | 0 | GRAVEL FIRM | ídem |
| Pedregoso huella | `rs_*` | STONY | 0,850 | 0 | 0 | GRAVEL FIRM | ídem |
| Pedregoso normal | `rs_*` | ST_ON_YN | 0,820 | 0 | 0 | GRAVEL REGULAR | ídem |
| Pedregoso lomo | `rs_*` | ST_ON_YL | 0,780 | 0 | 0 | GRAVEL REGULAR | ídem |
| Ripio suelto | `rs_*` | LOOSE | 0,780 | 0 | 0 | GRAVEL REGULAR | ídem |
| Tierra arcillosa | `rs_*` | CLAY | 0,790 | 0,024 | **1** | — | ídem (antes del arreglo) |
| Barro | `rs_*` | MUD | 0,550 | **0,12** | **1** | — | ídem (antes del arreglo) |
| Nieve | `rs_*` | SNOW | 0,500 | 0,04 | 0 | — | ídem |
| Hielo | `rs_*` | ICE | 0,250 | 0 | 0 | — | ídem |
| Banco de ripio / pedregoso | `rs_*` | BANK / ST_ON_YB | 0,660 | 0,05 | 0 | GRAVEL LOOSE | ídem |
| Borde suelto | `rs_*` | BL_OO_SE | 0,740 | 0,01 | 0 | GRAVEL LOOSE | ídem |
| Talud interior de cuneta | `sb_*` / `loose` | DSLOPE | 0,720 | 0,01 | 0 | GRAVEL LOOSE | ídem |
| Fondo de cuneta | `ditchbot` | DBOT | 0,620 | 0,08 | 1 | GRAVEL LOOSE | ídem |
| Pared de cuneta | `ditchwall` | DW_AL_L | 0,700 | 0,03 | 1 | GRAVEL LOOSE | ídem |
| Cordón | `sb_*` | CORDON | 0,620 | 0,04 | 1 | SAND LOOSE | ídem |
| Banquina | `verge` | BANQ | 0,760 | 0,005 | 0 | GRAVEL REGULAR | ídem |
| Banquinas junto a cada piso | `verge` | VE_RG_E* | 0,24–0,87 | 0,005–0,125 | 0 | según el piso | ídem |
| Pasto | terreno | GRASS | 0,600 | 0,03 | 1 | GRASS | ídem (fuera de pista) |
| Charco / charco profundo | `puddle` | PUDDLE / POOL | 0,66 / 0,60 | 0,03 / 0,12 | 0 | — | ídem |
| Agua de río | `water` | WATER | 0,500 | **0,6** | 0 | — | ídem (fuera de pista) |

**Conclusiones (separadas como pediste):**
- **Diferencia configurada: CONFIRMADO.** El agarre va de 0,25 a 0,99 y el DAMPING de 0 a 0,12.
- **Diferencia exportada: CONFIRMADO.** El `surfaces.ini` instalado la tiene completa.
  - Las claves «sospechosas» (`GR_AV_EL_N`, `VE_RG_E…`) son el arreglo del 18/11 para que AC no confunda claves que contienen a otras (STONY dentro de STONYN, por ejemplo).
- **Asignación a las mallas: CONFIRMADO por código y por un KN5 reproducido.**
  - Lo que falta es leer los nombres de malla del KN5 de ux254 en sí. Pesa 1,14 GB y la herramienta de archivos tiene un tope de 400 MB.
  - La lectura es un script de 1 minuto en la PC. Va en la etapa 1 y no genera nada.
- **Aplicado por AC: REQUIERE PRUEBA EN AC.**
  - CSP no cambia la física de los pisos con tu configuración: en `extension\config\surfaces_fx.ini` está `ENABLED=0`, así que `_EXT_SURFACE_TYPE` no tiene efecto físico.
  - Si en `Documentos\Assetto Corsa\cfg\extension\surfaces_fx.ini` lo activaste, cambia. Esa carpeta no está conectada y no la pude ver.
- **Percibido: tu prueba con teclado no notó diferencias.** Hay un dato que no cierra. Según la calibración del 18/11 (`parametros_fisicos.json`), un DAMPING de 0,01 bajó la velocidad de 144 a 118 km/h en una recta de 600 m. El barro tiene DAMPING 0,12, doce veces más. Si AC lo aplica, en los 368 m de barro (km 2,24–2,61) el auto tendría que frenarse muchísimo, casi como si lo trabaran.
  - **Pregunta clave:** ¿pasaste por el km 2,2–2,6? Si pasaste y no se frenó, el problema es de aplicación en AC, no de valores. Si no llegaste, la prueba no fue concluyente.

**Por qué con teclado y en ripio casi no se nota (PROBABLE):**
- Asfalto 0,99 → ripio 0,90 → suelto 0,78 son diferencias del 10–20 %.
- El teclado de AC filtra y limita el volante según la velocidad. Además, el control de tracción y el ABS (activos en el perfil de capturas) cortan justo antes del límite.
- Con eso, el auto casi nunca llega a la zona donde el agarre se nota.
- Lo que sí tendría que notarse con cualquier control: el freno del DAMPING en barro y nieve, y la distancia de frenado en hielo.

**Qué parámetros de AC sirven para diferenciar pisos, además del agarre:**
- **DAMPING:** resistencia a la rodadura. Medido en AC: ≈ 9,7·DAMPING × m·g.
- **SIN_HEIGHT / SIN_LENGTH:** ondulación que la suspensión copia.
- **Relieve real de la malla:** baches, serrucho y huellas; ya existe.
- **DIRT_ADDITIVE:** ensucia las cubiertas. Sin CSP baja mucho el agarre, así que solo sirve en zonas para castigar.
- **Vibración y force feedback:** `VIBRATION_GAIN` / `_LENGTH`.
- **Sonido:** `WAV`. Hoy está vacío en todos los pisos; el sonido del piso ayuda mucho a percibirlo y es gratis.
- **Con CSP SurfacesFX activo y autos compatibles:** física de grava o de hielo distinta por neumático (`_EXT_SURFACE_TYPE`).
- AC sin CSP **no** separa agarre longitudinal y lateral ni tiene grava que se desplace.

---

## 2. Nieve y hielo — PRIORIDAD 2

**Hipótesis A (piso): NO DEMOSTRADO.**
- La clave existe, está en el `surfaces.ini` (SNOW 0,50 / 0,04 y ICE 0,25 / 0) y la malla se nombra con la clave correcta.
- CSP no la pisa: `surfaces_fx` está apagado y la pista no tiene secciones de superficie en su `ext_config.ini`.

**Hipótesis B (auto y controles): PROBABLE.** «Muy poco agarre pero nunca patina» es lo esperable con:
- control de tracción, que corta el patinamiento al acelerar;
- ABS, que evita bloquear al frenar;
- volante de teclado filtrado: con agarre bajo el auto se abre de trompa (subviraje) y no se cruza.

Además, el auto que manejaste tuvo cambios hoy (punto 0).

**Prueba controlada para separar auto y piso.** Mismo lugar, mismas condiciones, comparando el tramo ROAD (km 0,1) contra el ICE (km 3,1) de ux254:

| # | Auto | Ayudas | Prueba | Qué medir | Esperado si el piso funciona |
|---|---|---|---|---|---|
| 1 | VW de las pruebas (sin tocarlo) | Todas apagadas (TC, ABS, ESC) | Largada en 1.ª a fondo | ¿Patinan las ruedas? Tiempo 0–60 | En hielo patina mucho y tarda ≥ 3× más |
| 2 | Ídem | Todas apagadas | Frenada a fondo desde 60 km/h | Distancia hasta parar | Hielo ≈ 4× más que asfalto |
| 3 | Ídem | Todas apagadas | Volantazo a 50 km/h | ¿Se cruza o sigue derecho? | En hielo se va de trompa o de cola |
| 4 | Auto Kunos de referencia (`ks_toyota_ae86`, tracción trasera, de fábrica) | Todas apagadas | 1 a 3 | Ídem | Ídem: si este patina y el VW no, el problema es del VW |
| 5 | Cualquiera | Ídem | Atravesar el barro (km 2,24–2,61) sin acelerar más | Velocidad al entrar y al salir | Caída fuerte por el DAMPING 0,12 |

Métricas observables sin instrumentos: la velocidad del velocímetro en puntos fijos (los carteles de km) y cuántos segundos tarda en frenar.

**Mejor opción (para aprobar):** agregar a la app de telemetría `rg_cal` el registro por rueda de `surfaceGrip`, el tipo de superficie y el patinamiento. La API Lua de CSP los expone. Así se ve qué piso aplica AC en cada rueda, sin depender de la sensación.

---

## 3. ux254: el piso elegido no cambia la textura — PRIORIDAD 3

**Causa: CONFIRMADO.** Seguí el flujo completo:

1. **Selección del tipo de camino y asignación de superficies** (`surfaceAt` + `floorKey`): correctas. Cada sector tiene su clave.
2. **Geometría:** cada piso cambia el relieve (`MATDEF.geo`), con una mezcla de 16 m en las uniones (`surfMix`). Correcto.
3. **Materiales:** el núcleo asigna `asphalt`, `wet`, `snow`, `ice`, `clay` y `mud` según la clave (`Core.MAT`). Correcto.
4. **«Textura continua del camino» (`buildRoadStrips`): ACÁ SE PIERDE TODO.**
   - Reemplaza el material de **todas** las mallas del camino por tiras `rs_N`, pintadas igual sin mirar el piso. Calcula el material por distancia (`matAt`) y nunca lo usa.
   - El KN5 de ux254 **no tiene** materiales `asphalt`, `wet`, `snow`, `ice`, `clay` ni `mud` (`claude_ana254.json`).
5. **Exportación en modo foto (`EXPORT_MATERIAL_MODE = 'photo'`):** cada `rs_N` lleva **la misma** foto de ripio tileada, de 4096², y en ux254 había 44 copias idénticas de esa foto. Además:
   - la máscara multicapa (`ml_mask`) es una textura plana de 4×4;
   - los detalles son planos (`ml_flat`).

   **No hay variación a lo largo ni a lo ancho que dependa del piso:** todo el camino es una sola foto repetida. La única variación a lo ancho es la de las bandas de costado `sb_*` (cuneta y cordón pintados).
6. **Costados:** las fotos son propias del costado (cuneta y banquina, de las fotos de Lucas) y no cambian con el piso del camino.
7. **Física en AC:** correcta (sección 1). **Conclusión: los pisos físicos están bien asignados, pero todos se ven iguales.**

Arreglo parcial ya hecho antes de esta fase (commit 63facd3, no probado en AC): asfalto, mojado, nieve y hielo vuelven a su material propio. Sigue faltando lo de fondo:
- barro, tierra, pedregoso y suelto siguen viéndose como el ripio;
- los materiales propios de asfalto, nieve y hielo son texturas procedurales, no fotos, así que su calidad está por verse.

**Propuesta: un sistema de materiales reutilizable, no un cambio de color.**
- **Biblioteca única por familia de piso:** asfalto, ripio firme, ripio suelto, pedregoso, tierra, barro, nieve y hielo. Cada uno con color + normal + detalle, de fuentes CC0 o fotos propias, en metros de mundo y sin atarlo a Río Grande ni a Parque Nacional.
- **Los pisos de tierra comparten la tira continua,** pero con una **máscara de verdad por tira** (RGBA = pesos de 4 capas: firme / suelto / barro-húmedo / pedregoso), calculada de `matAt` + `surfMix`. El shader `ksMultilayer_fresnel_nm` de AC ya hace esto sin CSP. La infraestructura existe (`mk_rs_*`, `ml_t_*`), pero en modo foto quedó apagada (máscara 4×4).
- **Asfalto, nieve y hielo como materiales aparte,** con una franja de transición (decal con fundido, ya existe `fade_road`) en lugar de un borde neto.
- **Transición según la composición del terreno:** ripio → barro por manchones húmedos que crecen; ripio → nieve por manchones que se adelgazan; ripio → asfalto con borde de pavimento.

---

## 4. Agua — PRIORIDAD 4

| Capa | Qué existe hoy | Archivo / función | Estado |
|---|---|---|---|
| 1. Agua visual | Ríos de OSM: cinta plana a nivel fondo + 0,3 m, material `water`. Charcos `puddle` (gris turbio, ksPerPixel brillante) en cuneta, huellas y pozos. Con CSP, cambio de shader para `wet`/`ice`/`water` | `waterMeshes` (app.js), `aguaMeshes` (agua.js), `ext_config.ini [SHADER_REPLACEMENT_TAREA_G_WET]` | CONFIRMADO |
| 2. Humedad del material | Texturas oscurecidas según el clima (`dxtWet`); `RAIN_FX PUDDLES_MATERIALS` para CSP | app.js, entorno.js | CONFIRMADO (solo visual) |
| 3. Superficie mojada | `wetFriction`: −10 a −18 % de agarre con Lluvia o Después de la lluvia (estimado) | app.js | CONFIRMADO en archivo; sin manejar |
| 4. Agua acumulada en la geometría | `9601POOL` (cuneta), `9602PUDDLE` (huellas), `9603PUDDLE` (pozos): lámina plana **física** al nivel del agua | agua.js | CONFIRMADO |
| 5. Lluvia dinámica | Solo CSP (RainFX / WeatherFX). La pista no se seca ni junta agua mientras manejás | — | Depende de CSP |

**Por qué «el agua no tiene física» (CONFIRMADO):**
- Toda el agua es una **lámina sólida**. La rueda apoya **arriba** del agua, no se hunde hasta el fondo. El río tiene un DAMPING de 0,6 que frena de golpe, como una pared blanda.
- AC no simula fluidos: no hay flotación, ni arrastre según la profundidad, ni salpicaduras físicas.

**Arquitectura propuesta:**
- La lámina de agua pasa a ser **solo visual** (nombre de malla sin número, así no es física).
- La **física va en el fondo** del cauce o del charco, con su propia clave:
  - `WATERBED`: agarre bajo y DAMPING que crece con la profundidad, en franjas;
  - para charcos de huella, el piso del camino −20 % y DAMPING chico.
- Así la rueda se hunde visualmente y el auto se frena en proporción a lo hondo.
- Las salpicaduras y el brillo mojado quedan para CSP (RainFX), como capa opcional.

---

## 5. Huellas — PRIORIDAD 5

Qué hay (CONFIRMADO por código):
- **Hundimiento físico en la malla del camino:** 1,2 cm de base, hasta 3 cm con tránsito o humedad (`geometria.roderas`, `rutD = min(0.03, …)`). Es poco: una huella real de ripio marcada tiene varios centímetros.
- **Ancho en la máscara:** 0,62 m, con centros a 1,7 m (`mascaras.ancho_huella`, `separacion_huellas`); el código lo pisa a 0,52 / 1,5 m.
- **Calco visual `DECAL_HUELLA`:**
  - una cinta de ~0,9 m de ancho (`half = rw + 0,22`) que flota 12 mm sobre el camino;
  - lleva un recorte de la foto del camino estirado a lo largo;
  - **es solo visual** (su nombre no empieza con número).

Hacia los costados pisa ~0,2 m de más a cada lado, y por eso se ve «demasiada textura hacia los costados». Al ser una cinta casi plana, con la foto estirada, se ve «lisa».

Diagnóstico: **PROBABLE** que la primera foto que mandaste (banda verde oliva lisa, de bordes rectos) sea esta cinta. Para confirmarlo hace falta el km donde la sacaste.

Propuesta:
- **Calco:**
  - más angosto, del ancho de la máscara (~0,5 m);
  - bordes irregulares con transparencia (`ksPerPixelAT`, sin CSP);
  - textura propia de huella: tierra compactada con marcas de dibujo, no la foto estirada.
- **Relieve:** hundimiento de 3 a 6 cm según el piso, con labio de material suelto al costado:
  - barro: hondo y con labios;
  - ripio: poco hondo;
  - nieve: hondo y blando.
- **Agua:** se junta solo en las partes hondas (ya existe `9602PUDDLE`).
- Antes, revisar la física: cuánto puede hundirse sin que el auto «enganche» rieles. Requiere prueba en AC.

---

## 6. Líneas grises y textura marrón — PRIORIDAD 6

- **Franja gris clara de bordes recortados junto a la rueda trasera (segunda foto): PROBABLE.** Es un charco de huella (`9602PUDDLE`). El material `puddle` es gris opaco (pensado para reflejar cielo nublado) y sin RainFX de CSP no refleja nada, así que se ve como pintura gris en la banda de la rueda. Sus bordes son recortados a propósito (`agua.js`: «cortados e irregulares»).
- **Banda marrón-naranja entre el agua de la cuneta y la banquina: PROBABLE.** Es la franja de barro de la cuneta (`OBJECTS_BARRO_CUNETA`, material `ditchbot`) con el teñido de cuneta (`DITCH_TINT` → `dxtTint`), que sobresale del nivel del agua en la orilla. Tiene ancho uniforme y bordes netos, como en la foto.
- Otras opciones descartadas por ahora (NO DEMOSTRADO):
  - z-fighting: no hay parpadeo en la foto;
  - normales invertidas: la iluminación es pareja.

**Para confirmarlo hace falta:**
- el km o la ubicación de cada foto;
- una captura con la app de CSP «Object inspector» (Developer apps) apuntando a la franja: muestra nombre de malla y material.

Si no, queda **BLOQUEADO POR FALTA DE EVIDENCIA**.

---

## 7. Tranqueras y alcantarillas — PRIORIDAD 7

| Objeto | Tamaño actual (código, objetos.js) | Ajuste | Referencia real | Estado |
|---|---|---|---|---|
| Tranquera | Hoja de 4,0 × 1,3 m (de 0,15 a 1,45 m del suelo); postes de 16 × 16 cm y 1,6 m visibles | Escala por objeto `s` (no aparece en el panel) | En el mercado argentino las tranqueras de campo van de 1,2–1,5 m (peatonales) a 2,5–3,5 m de largo. La «tipo Vialidad» es de 3,50 m | **PROBABLE** que esté grande: 4 m está por encima del rango común; altura razonable |
| Alcantarilla | Dos cabeceras de 2,6 m de largo × 0,3 m × 1,3 m de alto (0,6 m sobre el suelo), solera de 3,0 × 0,9 m, boca Ø 0,8 m, a ancho del camino + 5 m | Solo la distancia entre cabeceras; sin escala | Un plano de Santa Fe indica alas de L 1,20 m × H 1,20 m para caños de 1,00 m. Los caños comunes van de 0,50 a 1,20 m. Ver fuentes al final | **PROBABLE** que esté grande: cabecera de 2,6 m para un caño de 0,8 m; en ripio rural es común Ø 0,6 m con cabecera chica o sin cabecera |
| Carteles, postes | Tamaños fijos en código | `s` en algunos | Faltan medidas de Vialidad | **BLOQUEADO** hasta tener una referencia (foto con algo de tamaño conocido o plano tipo) |

Propuesta:
- **Tabla de tamaños por tipo de objeto** en un archivo de configuración, con medida real y fuente. Por ejemplo:
  - tranquera 3,5 × 1,2 m;
  - alcantarilla con caño Ø 0,6 / 0,8 / 1,0 m y cabecera proporcional (largo ≈ 2·Ø + 0,4 m, alto ≈ Ø + 0,4 m);
  - poste de alambrado de 1,2 m visibles.
- **Ajuste manual avanzado por objeto:** escala y diámetro de caño en el panel.
- No cambié nada.

---

## 8. TEXA contra TEXE — PRIORIDAD 9

Qué cambia entre las dos (medido el 10/12, `TEXTURE_OPTIMIZATION_COMPARISON.md`):
- **72 de los 86 MB de ahorro son sin pérdida:** son texturas repetidas que se guardan una sola vez. No cambia ni un píxel; ya es el comportamiento por defecto.
- **Los 14 MB restantes tienen pérdida:**
  - camino 4096×4096 → 4096×2048 (mitad en el sentido de marcha, recodificado DXT1);
  - pancarta 512²;
  - banquina 1024²;
  - fondo y pared de cuneta 1024².

  No se tocan los mapas normales, la transparencia ni los mipmaps (se rehacen completos; el chequeo de integridad da OK).
- **Por eso es lógico que no veas diferencias:** casi todo el ahorro es sin pérdida, y lo con pérdida son texturas que se ven a más de 2–3 m.
  - Donde más podría notarse: el camino mirado muy de cerca o en una toma baja, con la mitad de detalle a lo largo.
  - Con lluvia el oscurecido es el mismo en las dos.
- **Conclusión: TEXE puede ser el estándar.** Antes, una sola comprobación: una captura del camino a 1 m del piso con lluvia, A contra E. Es la etapa 5 del plan.

## 9. TEXF: bajar más los carteles — PRIORIDAD 8

El atlas de carteles (`bsign`) es una sola textura de 1024×4096 sin comprimir (BGRA, 22,4 MB con mipmaps). Lo ocupan:
- símbolos en casillas de 256 px;
- 8 carteles de texto de 512×256;
- 64 placas de km de 256×128, con el número en letra de 70 px.

La mitad inferior son solo placas de km, y una pista de 3,4 km usa 4 de las 64. La boca de la alcantarilla también sale de este atlas.

Legibilidad: un cartel de ~0,6 m a 30 m ocupa unos 19 px en pantalla (1080p, 60° de campo visual), así que 128 px por cartel sobran hasta unos 5 m.

| Variante | Resolución / formato | Peso aprox. | Píxeles por símbolo | Letra del km | Riesgo de legibilidad |
|---|---|---|---|---|---|
| A (original) | 1024×4096 BGRA | 22,4 MB | 256 | 70 px | — |
| F (probada, la leés bien) | 512×2048 BGRA | 5,6 MB | 128 | 35 px | Validado por Lucas |
| **F2 — atlas a medida** | Solo las filas usadas (p. ej. 512×1152 BGRA para ≤ 8 km) | ~3,2 MB | 128 | 35 px | **Nulo** (mismos píxeles que F) |
| F3 | 512×2048 DXT5 | 1,4 MB | 128 | 35 px | Medio: la compresión en bloques de 4×4 ensucia los bordes de letras y flechas |
| F4 | F2 en DXT5 | ~0,8 MB | 128 | 35 px | Medio |
| F5 | 256×1024 BGRA | 1,4 MB | 64 | 17 px | Alto: los números de km dejan de leerse a menos de ~10 m |

Recomendación: **F2** (sin riesgo) como siguiente variante experimental, sin tocar TEXF. F3/F4 solo con una captura de cerca antes. Falta confirmar si algún cartel usa transparencia: si ninguno la usa, DXT1 pesa la mitad que DXT5.

---

## 10. Qué depende de quién

| Tema | Generador | AC | CSP | Auto | Necesita manejar |
|---|---|---|---|---|---|
| Pisos iguales a la vista | ✔ (tira, modo foto) | | | | No |
| Diferencia física poco perceptible | Parcial (sonido, relieve) | ✔ (un solo agarre, teclado) | SurfacesFX apagado | ✔ (ayudas, cambios de hoy) | **Sí** |
| Nieve / hielo sin patinar | | | | ✔ (probable) | **Sí** |
| Agua sin física | ✔ (lámina sólida) | ✔ (sin fluidos) | Salpicaduras / RainFX | | Sí |
| Huellas lisas | ✔ | | | | Visual sí; físico sí |
| Franjas gris y marrón | ✔ (probable) | | Sin RainFX | | No (falta la ubicación) |
| Objetos grandes | ✔ | | | | No |
| Carteles / TEXE | ✔ | | | | Una captura |

## 11. Plan de implementación por etapas (para aprobar)

1. **Etapa 1 — medir antes de cambiar** (riesgo nulo).
   - Leer los nombres de malla del KN5 de ux254 con un script en la PC (solo lectura).
   - Corregir el inventario y la auditoría física con los valores reales de `parametros_fisicos.json`.
   - Sumar a `rg_cal` el registro de agarre y superficie por rueda.
   - Que vos hagas la matriz de prueba de la sección 2 (15 minutos).
2. **Etapa 2 — sistema de materiales del camino** (riesgo medio: cambia el aspecto de todas las pistas de ripio).
   - Máscara real por tira en modo foto, con 4 capas.
   - Texturas de barro, tierra, nieve, hielo y asfalto con licencia verificada.
   - Transiciones por tipo de piso.
   - Comparativa antes/después en AC con la pista de superficies.
3. **Etapa 3 — sentir los pisos** (riesgo bajo).
   - Sonido por piso (`WAV`).
   - Vibración y relieve diferenciados.
   - Revisar los valores solo con la telemetría de la etapa 1.
4. **Etapa 4 — agua.** Lámina visual + fondo físico con su clave (riesgo medio: cambia cómo se maneja en charcos y ríos).
5. **Etapa 5 — huellas.** Calco angosto con bordes irregulares + hundimiento según el piso (riesgo medio: riel físico).
6. **Etapa 6 — objetos.** Tabla de tamaños reales y escala por objeto (riesgo bajo).
7. **Etapa 7 — texturas.** Una captura de cerca con lluvia A contra E → E como estándar; atlas de carteles a medida (F2) (riesgo bajo).

## Estado de la cola de la PC durante esta fase

- Para cumplir «no generar ni exportar», dejé **en espera** las pruebas 276–281 (Pozo del Amor y las pistas de superficies). Las copias originales están en `_tmp_e2e\cola_en_espera\` y en `cola\` quedaron scripts vacíos.
- La exportación de 20 km (test275), que arrancó antes de esta fase, sigue hasta su tope de 4 h. Ya no reintenta.
- Borré la tarea programada que iba a continuar la auditoría de superficies con exportaciones.

## Fuentes externas

- Tranqueras: Agrofy (tipo Vialidad 3,50 m; 3 y 2,5 m) — https://www.agrofy.com.ar/tranqueras/ano-2026
- Tranquera de 1,5 × 1,2 m — https://www.mercadolibre.com.ar/shorts/clips/FiIyUX/tranquera-entrada-auto-estilo-campo-xm2
- Alcantarillas (alas L 1,20 × H 1,20 para caños de 1,00 m) — Provincia de Santa Fe, planimetría de proyecto: https://www.santafe.gob.ar/var/plain/storage/original/application/21ddfc6cf381c2705ffbab631c4de1a5.pdf
- Diámetros de caño 0,50–1,20 m — MEVIR, alcantarilla tipo Z: https://www.rocha.gub.uy/portal/archivos/2021/05/11/202105117756aclar_llamado_865133_2.pdf
- `surfaces.ini` de AC: https://www.sites.google.com/site/hagn99/assettocorsa/modding/tracks/data/surfaces-ini
- CSP, Surface tweaks: https://github.com/ac-custom-shaders-patch/acc-extension-config/wiki/Tracks-%E2%80%93-Surface-tweaks
