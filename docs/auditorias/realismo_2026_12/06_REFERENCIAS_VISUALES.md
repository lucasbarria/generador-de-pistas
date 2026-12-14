# 06 — Referencias visuales: análisis técnico y estado (11/12/2026)

Fuente: 13 fotos de referencia enviadas por Lucas el 11/12 (anexo «Referencias visuales obligatorias»).
Las fotos de referencia **no están en el repositorio** (licencia desconocida): solo se usan para estudiar y comparar.
Las texturas del generador salen de fotos CC0 (Poly Haven) aprobadas por Lucas y de su propia foto de nieve
(ver `assets_fuente/pisos/LICENCIAS.md`).

Canales que AC puede usar hoy en el generador: color (txDiffuse), brillo (ksSpecular/EXP por clase), **geometría**
(malla del camino con las rodadas talladas, que también es la malla física) y calcos con transparencia. El generador
**todavía no exporta mapas normales ni roughness** para los pisos de foto (pendiente: shader ksPerPixelNM).

## Análisis por referencia

| # | Qué es | Estado | Escala | Relieve | Agregados | Tránsito | Luz (no es material) | Cómo se representa |
|---|---|---|---|---|---|---|---|---|
| 1 | Barro con huellas de tractor | húmedo | ~1,5 m de ancho visible | surcos 8–15 cm, lomos con bloques del dibujo | casi sin piedra, terrones | 2 huellas paralelas, dibujo en V | sol rasante, reflejo húmedo | geometría (surco + lomo), calco con dibujo, color oscuro húmedo |
| 2 | Tierra colorada mojada con charcos | mojado | ~3 m | surcos 3–6 cm | fina, sin piedra | muchas pasadas superpuestas, en diagonal | cielo reflejado en el agua | color tierra roja, charcos en el fondo de la rodada, brillo |
| 3 | Camino de tierra colorada con charcos | mojado | ancho completo, ~6 m | surcos 2–5 cm | fina | 3–4 trayectorias + muchas marcas finas de dibujo | cielo nublado | color, charcos en rodadas y pozos, varias trayectorias |
| 4 | Ripio mojado con huellas llenas de agua | mojado | ~2 m | surcos 5–8 cm, lomos de piedra entre huellas | piedra partida 1–4 cm, gris oscuro | 2–3 trayectorias | lluvia (ondas) | geometría, agua en el surco, piedra desplazada al lomo |
| 5 | Suelo granular mojado, surcos con agua | mojado | ~1 m | surcos 1–3 cm | grano 2–8 mm | varias pasadas finas | sol de frente (reflejo blanco) | agua en surcos, color, brillo |
| 6 | Nieve compactada en curva | seco/frío | ~5 m | huella 2–4 cm, cordones de nieve al costado | — | 2–3 líneas en la curva, abiertas y cerradas | contraluz con sombras largas | geometría (huella + cordón), nieve más gris pisada |
| 7 | Huellas de neumático en nieve | seco/frío | ~2 m | dibujo marcado, terrones desplazados | — | 2–3 pasadas superpuestas | nublado | calco con dibujo, cordones |
| 8 | Hielo negro sobre asfalto | helado | ~1 m | liso | — | escarcha blanca en bordes y vetas | nublado, muy reflejante | asfalto oscuro + escarcha + brillo alto |
| 9 | Placa de hielo con marca de rueda | helado | ~1 m | 2–5 mm | — | la rueda deja la escarcha marcada con el dibujo | contraluz | calco claro con dibujo sobre hielo oscuro |
| 10 | Circuito de tierra colorada (aéreo) | seco | 100+ m | — | — | la tierra se abre en las curvas, líneas interiores y exteriores | sol | color, varias trayectorias por curvatura |
| 11 | Barro gris-marrón con surcos | húmedo | ~1,5 m | surcos 10 cm, terrones | algo de grava fina | 2–3 pasadas | flash, saturado | geometría honda, terrones, calco con dibujo |
| 12 | Tierra colorada con charco en la huella | mojado | ~1 m | surco 3–6 cm, borde desmoronado | fina | huella marcada y dibujo en el suelo firme | sol | charco en el surco, borde irregular, dibujo |
| 13 | Nieve fina sobre barro con dibujo | frío/húmedo | ~1,5 m | dibujo en V 1–2 cm | — | huellas cruzadas | nublado | calco con el dibujo (el barro asoma donde pisó la rueda) |

## Qué ya está en el generador (verificado en capturas de AC test290/291) y qué falta

| Característica | Estado |
|---|---|
| Pisos de foto nítidos a escala real (asfalto, tierra colorada, nieve) | hecho (test290–291) |
| Asfalto mojado distinto del seco | hecho (test291) |
| Hielo negro (asfalto oscuro con escarcha, brillo) | implementado d3feffd; **sin verificar** (test293) |
| Varias trayectorias (principal + secundarias, abiertas/cerradas en curva) | hecho en el motor (src/rodadas.js); en curvas **sin captura útil todavía** |
| Dibujo del neumático en rodadas de nieve, barro, tierra húmeda y hielo | implementado d3feffd; sin verificar |
| Surco de barro más hondo (6,5 cm) y lomo más alto | implementado d3feffd (geometría = malla física); sin manejar |
| Nieve desplazada al costado (cordón) | lomo de nieve 2 cm; un cordón alto como la ref. 6 falta |
| Charcos en el fondo de las rodadas (tierra húmeda, barro, ripio mojado) | hecho (src/agua.js); sin charcos en nieve/hielo (test291) |
| Terrones / material desplazado en 3D (ref. 1, 11) | falta |
| Mapa normal y roughness de los pisos | falta (exportar ksPerPixelNM) |
| Brillo del agua y del barro mojado (ref. 2, 3, 5) | solo por clase (ksSpecular), sin mapa |
| Polvo / material despedido por un auto derrapando | no es posible como huella fija; es un efecto en tiempo real de AC/CSP |

## Comparativas

Lámina «referencia ↔ material ↔ AC» enviada a Lucas fuera del repositorio (las fotos de referencia no se publican).
No se declara similitud visual sin esa comparación ni validación física sin manejar.
