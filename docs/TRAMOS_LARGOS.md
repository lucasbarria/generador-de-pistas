# Tramos largos (20–50 km) — 10/12/2026

Pedido de Lucas: tramos de 20/30/50 km. Que se pueda editar sin problemas, aunque exportar tarde más. Lucas aceptó menos detalle en los costados y menos piedritas y matas 3D en tramos largos.

## Antes (medido)
- Tramo de 3,4 km (ux254, PC de Lucas): ZIP de **1,34 GB**, KN5 de 1,14 GB.
  - Texturas: 847 MB, de los que **492 MB eran la foto del ripio repetida 44 veces**.
  - Bandas de costado: 196 MB.
  - Geometría: 294 MB.
  - Paquete RBR: 195 MB.
- Generar esos 3,4 km en la máquina de prueba de 8 GB: **el navegador se caía por memoria**. Las bandas de costado ocupaban 16 MB cada 100 m y por lado.

## Qué se cambió
| Cambio | Efecto en el ZIP | Visual |
|---|---|---|
| Texturas idénticas una sola vez (dedupe, activo por defecto) | −145 MB/km | ninguno (mismos bytes) |
| Solo se exportan las texturas que usa algún material | −4 MB/km (máscaras `mk_rs_*` sin uso) | ninguno |
| Bandas de costado en baja resolución mientras se edita; a resolución completa, de a una, al exportar | — (export byte a byte igual) | solo la vista previa |
| El KN5 se vuelca a Blob cada 256 MB | — | ninguno |
| **Perfil liviano > 10 km:** bandas 256×4096, gravilla visual 40 %, matas 40 % | bandas −75 %, geometría −27 % (medido forzando el perfil en 0,41 km) | menos detalle, aceptado |
| Las matas ya no se cortan después de ~7 km (había un tope fijo) | — | corrige un error |
| Máximo por tramo: 20 → 60 km | — | — |
| Exportar dos veces ya no cambia las normales | — | corrige un error |

## Después (medido en la máquina de prueba, sin GPU, 8 GB)
3,4 km (`prueba_todos_los_pisos`): **genera sin caerse** en 348 s.

| Medida | Valor |
|---|---|
| Memoria JS tras generar | 1,17 GB |
| Proceso del navegador (incluye la GPU emulada) | 4,5 GB |
| Texturas en memoria | 386 MB (las bandas pasaron de ~1,1 GB a 36 MB) |
| Mallas | 1398 mallas, 4,0 M vértices |
| Edición en vivo: lomada | 3,5 s (incluye repintar el costado y el terreno del lugar) |
| Edición en vivo: ancho | 0,08 s |
| Edición en vivo: perfil | 0,14 s |
| Edición en vivo: render | 17 ms |

## Prueba real de 20 km en la PC
`test275` (`rio_grande_largo20`). Resultado: ver abajo cuando termine.

## Pendiente
- Que Lucas maneje `rio_grande_largo20` y apruebe el detalle reducido.
- Con la medición de 20 km, revisar si 50 km entra en unos 2–2,5 GB. Si no, lo siguiente es bajar más la geometría lejana: árboles de biblioteca a más de X m, terreno más grueso lejos del camino.
- El perfil del camino (0,14 s en 3,4 km) crece con el largo: unos 2 s a 50 km por edición. Si molesta, se puede recalcular solo el tramo editado.

## Prueba real de 20 km en la PC (test275, 10/12/2026) — FALLÓ
- Proyecto `rio_grande_largo20` (20,01 km), perfil de tramo largo activo, exportación con `chrome_export.js` (tope 4 h).
- Arrancó 16:48 (hora local), **falló a las 20:01 (3 h 13 min) sin mensaje**: `chrome_export.js` no escribió nada en el log y salió con error («export fallo»). No hay ZIP ni KN5 para medir. Los reintentos se cancelaron a propósito para no trabar la cola 8 h más.
- Hipótesis (sin confirmar): el navegador sin interfaz se quedó sin memoria o el proceso se cortó durante el armado del KN5 (la generación de 3,4 km en la nube usaba 1,2 GB de heap; 20 km sería ~6×).
- Próximo paso: exportar 8 km con registro de memoria (heap del navegador cada minuto) para ver dónde crece, antes de volver a 20 km. Estado: **BLOQUEADO hasta medir** (no se proyecta 50 km sin un dato real).
