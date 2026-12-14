# Pruebas para Lucas en Assetto Corsa (no se manejó en su nombre)

## 0. Preparación (una vez)
- Copiar `tools\ac_apps\rg_superficies\` a `D:\steam\steamapps\common\assettocorsa\apps\lua\rg_superficies\` y activar la app «RG Superficies» en la sesión. Graba un CSV por sesión en `apps\lua\rg_superficies\logs\`.
- Anotar: auto (carpeta), neumáticos elegidos, ayudas (ABS, TC, ESC), control (teclado/volante/joystick), si CSP está activo y su versión.
- Las pistas nuevas de prueba se instalan solas con la cola de la PC: `superficies_rodadas` (recta de 0,43 km con los 9 pisos) y `curvas_rodadas` (0,85 km con curvas: ripio, tierra 330–520 m, barro 520–640 m, nieve 640–760 m). Para la física también sirve `rio_grande_ux254` (pisos de 368 m).

## 1. Matriz de conducción ROAD / ICE / MUD (ux254)
Ayudas apagadas para la prueba principal. Repetir cada fila 2 veces. Mismo auto en todas.

| # | Piso (km en ux254) | Maniobra | Qué anotar | Qué espera la física configurada |
|---|---|---|---|---|
| 1 | ROAD (0,1–0,3) | Largada a fondo en 1.ª desde parado | Tiempo 0–60 km/h; ¿patinan? | Referencia |
| 2 | ICE (3,0–3,3) | Igual | Tiempo 0–60; ¿patinan? | Mucho patinamiento; 0–60 ≥ 3× más lento |
| 3 | ROAD | Frenada a fondo desde 60 km/h (sin ABS) | Distancia (entre carteles de km o por la app) | Referencia |
| 4 | ICE | Igual | Distancia | ≈ 4× la de asfalto (agarre 0,25 vs 0,99) |
| 5 | ROAD / ICE | Volantazo a 50 km/h | ¿Sigue derecho, se cruza? | En hielo se va de trompa o de cola |
| 6 | MUD (2,24–2,61) | Entrar a 60 km/h y soltar el acelerador | Velocidad al salir (2,61) | Cae muy fuerte: DAMPING 0,12 (con 0,01 ya bajó de 144 a 118 km/h en la calibración del 18/11) |
| 7 | MUD | Atravesarlo a fondo | ¿Pasa? ¿a qué velocidad? | Muy lento |
| 8 | Repetir 1–7 con un auto Kunos de fábrica (`ks_toyota_ae86` o `ks_abarth500_assetto_corse`) | | | Si el Kunos patina y el VW no, el problema es del VW, no del piso |

Variables separadas: superficie (fila), vehículo (fila 8), neumáticos/ayudas/control/CSP (anotados en el paso 0). La app registra qué superficie y qué agarre aplica AC en cada rueda: con eso se separa «valor del archivo» de «lo que AC aplica» sin depender de la sensación.

## 2. Visual (pistas `superficies_rodadas` y `curvas_rodadas`)
Mirar desde la cámara de manejo, de cerca (bajarse con la cámara libre) y desde arriba:
- ¿Se distinguen asfalto, ripio, tierra, barro, nieve y hielo?
- Rodadas: ¿hay una principal y otras secundarias? ¿Se abren y se cierran en las curvas? ¿Se borran por tramos? ¿Se ven como bandas compactadas (no líneas negras ni cintas pintadas)?
- Piedritas: ¿hay menos sobre las rodadas y algo más a sus costados, sin cordones continuos?
- Cambios de piso: ¿el corte se ve natural?
- Rendimiento: FPS en esas pistas contra `rio_grande_texa`.
Las capturas automáticas de la cola (tests 282 y 283) no reemplazan esta mirada: son vistas fijas.

## Capturas test285 / test286 (10/12, noche)

- **Vistas desplazadas:** el auto aparece ~38 m más adelante de lo que suponían las vistas, así que cada vista de `vistas_sup2` mostró la superficie siguiente. Para test287 generé `vistas_sup3.json` con 38 m menos. Las vistas `rod2_*` de test285 desde 420 m quedaron bajo tierra o en el pasto: sin evidencia útil de rodadas en curvas.
- **Asfalto mojado (WET):** se ve gris oscuro y deja de parecer ripio. El arreglo de 774e051 funciona.
- **Tierra y barro:** siguen blancos con piedras. La causa no era el detalle ML. El `materialMap` los ponía en las clases `calzada` y `cuneta`, cuyo `SHADER_REPLACEMENT` de CSP los cambia a `ksMultilayer_fresnel_nm` sin máscara ni detalle. Al asfalto le pasaba lo mismo. Arreglo: nueva clase `piso_propio` (ksPerPixel, sin reemplazo de CSP, ambient 0,26 / diffuse 0,3). Pendiente de verificar en test287.
- **Nieve y hielo:** los dos se ven casi blancos, poco distinguibles. Es una mejora pendiente: el hielo tendría que ser más oscuro o vidrioso.
- **Rodadas:** en ripio son marcas tenues. En tierra las rodadas oscuras sí se ven, sobre el piso todavía blanco.

## test287 / test288 (vistas_sup3, alineadas)

| Piso | Resultado en AC (captura, auto quieto) |
|---|---|
| ROAD (asfalto) | Gris con líneas: se reconoce como asfalto ✔ |
| WET | Gris oscuro, con charco: se distingue del asfalto seco ✔ |
| GRAVEL / STONY / LOOSE | Ripio de foto; las rodadas son franjas tenues, ya no parecen pintadas ✔ |
| CLAY / MUD | test287: color tierra pero claro y con manchones. test288 (más oscuro, contraste ×0,5 y ×0,35): tierra marrón creíble, con rodadas visibles ✔. Barro apenas más oscuro que la tierra (mejorable) |
| SNOW | Blanco ✔. Un charco azul oscuro sobre la nieve: defecto, el agua no debería poner charcos en nieve o hielo |
| ICE | Todavía casi blanco aunque la textura es gris azulada (118–146): falta bajar el ambient de su clase. Pendiente |

Sin validar todavía: la física (manejar) y las rodadas en curvas (las vistas rod2 de test285 cayeron fuera del camino).

## test290–test294 (pisos de foto, 10–11/12)

- test290: fotos CC0 (asfalto, tierra) y nieve de Lucas. El asfalto ya no está estirado; tierra colorada correcta; mojado igual de claro que el seco; nieve y hielo blancos; charco azul sobre la nieve.
- test291: mojado oscuro ✔, sin charcos en nieve ✔, sin calco de pozo sobre asfalto ✔; hielo blanco de cerca (reflejo del sol).
- test293: hielo negro (escarcha en manchones parecidos a pinceladas), dibujo del neumático en las rodadas de barro ✔.
- test294: mapas normales en el KN5 (asphalt, wet, clay, snow, ice con txNormal) ✔; la nieve muestra relieve; escarcha del hielo en vetas finas.
- test295 (curvas_rodadas3): instalada y capturada, pero las 18 vistas cayeron en el pasto o en el cielo; las vistas de una pista con curvas necesitan la posición real de salida. Sin evidencia de las rodadas en curva.
