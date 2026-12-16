# M6 — Limitaciones (borrador, M6-A)

Se actualiza en cada fase. Cada límite lleva su motivo técnico y el siguiente paso.

## Del formato y de la información disponible

| Límite | Motivo | Siguiente paso |
|---|---|---|
| Sin `surfaces.ini` no se recupera el agarre, la amortiguación ni la vibración | No están en el KN5 | Pedir la carpeta de la pista. Si no hay, el usuario elige la superficie de un catálogo documentado y el valor queda como «elegido», no como «recuperado». |
| La KEY física sin `surfaces.ini` es una inferencia | AC asocia por nombre `<dígitos><KEY>`; la regla exacta de prefijo no es pública | Mostrar «inferido». Con `surfaces.ini`, se elige la KEY más larga que coincide. |
| Los parámetros de generación (semillas, perfiles, presets, fuente del DEM) no se recuperan en modo B | El KN5 solo tiene la geometría resultante | Reconstrucción por inferencia (M6-C) con confianza; el usuario corrige. |
| La altimetría en modo B tiene la precisión de la malla, no la de una fuente | No se puede saber de qué DEM salió | No se informa precisión. Se permite importar otra fuente (GPX, DEM) para mejorarla. |
| `ext_config.ini`, Lua y efectos CSP solo se recuperan si están en la carpeta | Viven fuera del KN5 | Se leen como texto y quedan desactivados hasta que el usuario decida. |
| Texturas externas: que AC busque texturas de pista fuera del KN5 **no está verificado** | Sin documentación oficial ni prueba en el juego | Al exportar, se embeben las texturas externas que se usen, si el usuario confirma que puede redistribuirlas. |
| PNG/JPG dentro de un KN5: el lector los reconoce, pero que AC los cargue **no está verificado** | Kunos usa DDS | Avisar y ofrecer conversión a DDS al exportar (M6-F). |
| Mallas con huesos (clase 3): se leen y se conservan intactas, pero no se editan | El generador no tiene esqueletos; 8 bytes de la cola no están documentados | Se copian byte a byte en la exportación por injerto. |
| `MisteryBytes` (8 B) de la clase 3 | Sin documentación (AcTools los copia sin interpretarlos) | Se conservan tal cual. |
| Un NaN con carga útil no estándar en una propiedad de material o en una matriz se reescribe como NaN canónico, **aunque no se haya editado** | El escritor vuelve a codificar propiedades y matrices desde números de JS. Los vértices e índices de mallas no tocadas sí se copian en bytes. | Ninguna fixture lo tiene y el preflight ya bloquea un NaN en propiedades. Si aparece en un KN5 real, guardar los bytes crudos de propiedades y matrices como se hace con los textos no UTF-8. |

## Del camino «regenerar con buildKN5» (medido en `tests/m6_kn5_buildkn5_ida_vuelta.test.js`)

`buildKN5` sobre mallas importadas conserva triángulos, UV y puntos AC. Pierde lo siguiente:

- **Jerarquía.** Queda plana.
- **Mallas con huesos.** Se omiten.
- **Normales y tangentes originales.** Se recalculan y se suavizan en las uniones del suelo.
- **Materiales.** Shaders, propiedades, alphaTest/blend y texturas originales: los reemplaza el catálogo del generador. Se conservaron 0 de 3, 0 de 4 y 0 de 8 texturas.
- **Nombres de mallas físicas de 400 caras o más.** Se parten en bloques de 100 m (`chunkMesh`).

**Colisión de nombres.** Un material importado con nombre del catálogo (`road`, `grass`, `tree`…) recibiría los shaders y texturas del generador.

**Decisión.** La exportación de M6 es **por injerto** (ver `ARQUITECTURA.md` §6): buildKN5 solo para lo regenerado, con los materiales renombrados si chocan.

## De este entorno

- No hay Assetto Corsa. Toda validación es **estática**: lectura completa, conteos contra la auditoría Python y `tools/kn5_preflight.py`. Nada se probó en el juego.
- `Kn5Reader` de AcTools no es público: la lectura se dedujo del escritor de AcTools y del de este repo, y se verificó con fixtures propias. No se probó con KN5 de Kunos ni de terceros. Hace falta un KN5 real que Lucas pueda aportar, que no sea Parque Nacional.
- El rendimiento se midió con un KN5 sintético de 19 MB (8 ms, +1,1 MB). Falta medirlo con una pista grande real.
