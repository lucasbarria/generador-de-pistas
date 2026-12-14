# Optimización de texturas — validación visual (10/12/2026)

**Nivel de evidencia:** capturas automáticas **en Assetto Corsa** (`capture_cuneta_test02_live`, sol a 30°, misma cámara). La conducción no está validada.

| Variante | Run | Captura | Resultado |
|---|---|---|---|
| A original | run_20261210_153416_548673 | camino_adelante, cuneta_borde_120 | referencia |
| B2 camino 4096×2048 | run_20261210_155326_838800 | camino_adelante | sin diferencia visible a la altura de la cámara: grano del ripio, huellas y piedras iguales |
| B3 camino 2048² | run_20261210_160152_464795 | camino_adelante | sin diferencia visible; quizá un grano apenas más parejo de cerca (no concluyente) |
| C + pancarta 512 | run_20261210_161053_296438 | camino_adelante | sin diferencia visible en el camino; la pancarta no entra en este encuadre: **PENDIENTE** |
| D1 banquina 1024 | run_20261210_161950_489065 | cuneta_borde_120 | sin diferencia visible |
| D2 cuneta 1024 | run_20261210_162901_423474 | cuneta_borde_120 | sin diferencia visible |
| E todo | run_20261210_163757_705396 | ambas | sin diferencia visible |

Comparativas recortadas: `docs/evidence/texturas/capturas/cmp_camino.jpg` y `cmp_cuneta.jpg`.

**Estado:** B2/B3/C/D1/D2/E = IMPLEMENTADO — NO VALIDADO (falta manejar). Lo que hay que mirar manejando:
- reflejos y mipmaps en movimiento;
- costuras;
- la pancarta en la largada;
- los carteles (F).
