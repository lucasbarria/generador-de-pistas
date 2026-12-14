# Física de superficies (08/12/2026)

Tabla `SURF` (src/app.js) → `surfaces.ini` del export. Orden de agarre (FRICTION relativo):

| Superficie | mu | damp | Comentario |
|---|---|---|---|
| Huellas firmes (GRAVEL) | 0,85 | 0,002 | compactado: lo más estable |
| Ripio normal (GRAVELN) | 0,79 | 0,035 | centro / entre huella y borde |
| Borde suelto (BLOOSE) | 0,74 | 0,01 | material barrido por el tránsito |
| Cuneta talud interior | 0,66 | 0,06 | |
| Cordón / banco de curva | 0,60–0,62 | 0,04–0,14 | material acumulado |
| Fondo de cuneta | 0,58 | 0,30 | tierra blanda |
| Charco / pozo de agua | 0,66 / 0,60 | 0,03 / 0,12 | |

El orden coincide con las referencias (huella compactada > centro > bordes sueltos > acumulaciones > barro).
Las franjas físicas siguen la misma máscara que las huellas visuales (`bandClass`), así que lo que se ve compactado es lo que agarra más.

## Validación
- PENDIENTE: prueba de manejo con auto de referencia (aceleración, frenado y curva en huella vs ripio suelto). No se puede medir sin telemetría dentro de AC; no se declara validada.
- AC no admite variación continua de agarre dentro de una malla: por eso se usan franjas discretas de 1/20 del ancho.
