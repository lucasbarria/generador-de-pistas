# Auditoría del piso y las huellas (08/12/2026)

## Cómo está armado
- Calzada: mallas `rs_*` con la foto del ripio (8 m) + máscara R/G/B/A (huellas, estrías) en multicapa.
- Huellas: calco alfa `fade_huella` (core.js, bloque "test55") sobre cada surco, a ±0,78 m del eje (trocha 1,56 m) + máscara de huella en `rs_`.
- Física: franjas por ancho (`bandClass`): huella firme, ripio normal, lomo/bordes sueltos; piedras 3D con densidad por zona (huella casi sin piedras).
- Bordes: banda pintada `sb_*` (cuneta→talud), aprobada en test231.

## Diagnóstico de huellas (test231)
- Posición y trocha correctas; el calco medía ~0,8 m.
- Casi invisibles de cerca: la textura era la misma foto del ripio con la mitad de contraste → mismo tono y mismas piedras que la calzada.

## Cambio test232 (APROBADA, visual)
- Calco ~0,9 m, piedras casi borradas (contraste 25 %), núcleo de alfa más fuerte.
- Resultado: dos fajas compactadas visibles desde la cámara del auto (ver camino_adelante 231 vs 232).
- Pendiente: algo claras/uniformes; probar leve variación longitudinal de tono.

## Referencias
- NPS/EPA, *Gravel Roads Maintenance and Design Manual* (2003): el tránsito suelta el material y lo lleva a la banquina y entre las huellas.
- Wikipedia *Gravel road*: las ruedas empujan el material hacia afuera y entre los carriles.
