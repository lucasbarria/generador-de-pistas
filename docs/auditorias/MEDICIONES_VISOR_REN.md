# MEDICIONES DEL VISOR 3D — REN-01..04

Fecha: 13/12/2026. Medido en la nube con Chrome headless (SwiftShader, sin GPU real) sobre proyectos sintéticos de ~2 y ~5 km, con el `index.html` de la base (`4c02548`) y con el de REN-01..04 (`cc9267e`). Scripts: `medir.py` / `medir2.py` (Playwright, fuera del repo). Son mediciones reales del visor; **no** son mediciones de VRAM en la PC de Lucas.

| Caso | MB de texturas referenciadas | Texturas 512×4096 | Texturas GPU (spawn) | Programas | Draw calls (spawn) | Mallas | Ocultas por distancia |
|---|---|---|---|---|---|---|---|
| Base, 2,05 km | **2 589** | 232 | 128 | 24 | 118 | 553 | 0 |
| REN, 2,05 km | **152** | 4 | 49 | 8 | 110 | 549 | 21 |
| REN, 4,93 km | **225** | 4 | 59 | 8 | 126 | 1 098 | 50 |

Recorrido completo (cámara pasa por todo el tramo): REN 2,05 km → 147 texturas GPU, heap JS 856 MB; REN 4,93 km → 308 texturas GPU, heap JS 2 542 MB.

## Lectura
- Las texturas de detalle de 512×4096 pasan de una copia por material (232 a 2 km, crece con los km) a **4 compartidas** fijas. La memoria de texturas referenciadas baja de ~2,6 GB a 152 MB a 2 km y crece poco con la distancia (225 MB a 5 km). Esto ataca la causa probable de la vista en blanco en 10 km (REN-01).
- Las texturas GPU que quedan crecen con los km (máscaras por tira): 147 → 308 al recorrer 2 → 5 km. Son chicas (64×512, 128×512) pero el conteo no es constante: queda como mejora futura (máscaras por celda).
- **10 km no se pudo medir en la nube**: el entorno sin GPU se queda sin memoria (el proceso fue matado). Hay que probarlo con la pista real de 10 km en la PC (ver «Pendiente»).
- El heap de JavaScript a 5 km (2,5 GB en SwiftShader) es alto; no es VRAM, pero indica que la generación de tramos largos sigue siendo pesada (REN-05/REN-07).

## Pendiente
- [HUMANO/PC] Abrir el `index.html` local (no la web publicada: el arreglo no está desplegado) con la pista de 10 km de Lucas y confirmar que el 3D se ve. La web publicada sigue con la versión vieja hasta que Lucas autorice publicar.
- REN-05/REN-06/REN-08: medición 1/3/5/8 km de generación, export y FPS en AC (no hecha).
