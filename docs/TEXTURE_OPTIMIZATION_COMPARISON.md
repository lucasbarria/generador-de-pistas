# Optimización de texturas — comparación medida (10/12/2026)

Variantes exportadas **en la PC de Lucas** con el mismo proyecto (Río Grande 0,41 km, otoño, sol a 30°). Cada una se generó y exportó una sola vez, con la misma geometría y los mismos materiales no afectados. Se instalaron como pistas aparte (`rio_grande_texa` … `rio_grande_texf`); no se tocó ninguna pista existente. Los ZIP incluyen el paquete RBR, el mismo en todas.

| Variante | Qué cambia | ZIP (MB) | vs. original | Ahorro propio |
|---|---|---:|---:|---:|
| A | Original | 301.9 | base |  |
| B1 | Texturas repetidas una sola vez (dedupe) | 229.9 | −72.0 MB (24 %) | −72.0 MB |
| B2 | B1 + camino 4096×2048 | 224.3 | −77.6 MB (26 %) | −5.6 MB |
| B3 | B1 + camino 2048² | 221.5 | −80.4 MB (27 %) | −8.4 MB |
| C | B2 + pancarta 512² | 220.1 | −81.8 MB (27 %) | −4.2 MB |
| D1 | Solo banquina 1024² | 299.8 | −2.1 MB (1 %) | −2.1 MB |
| D2 | Solo cuneta (fondo y pared) 1024² | 297.7 | −4.2 MB (1 %) | −4.2 MB |
| E | Todo (B2 + pancarta + banquina + cuneta) | 215.9 | −86.0 MB (28 %) |  |

| F | Carteles (`bsign`) 512×2048 | 285.1 | −16.8 MB (6 %) | −16.8 MB |

F: el atlas de carteles es la textura más pesada (22,4 MB). En la captura `carteles` del juego (`cmp_carteles.jpg`) no hay diferencia visible a la distancia de manejo. Falta ver de cerca la legibilidad de los textos y los km: IMPLEMENTADO, NO VALIDADO.

## Lectura
- **El 85 % del ahorro posible sale de no repetir texturas (B1, −72 MB, −24 %), y eso no cambia ni un píxel.** Se activó por defecto el 10/12, cuando Lucas pidió optimizar para tramos largos. El ahorro crece con el largo: 3,4 km = −500 MB.
- Las reducciones de resolución, una vez sacadas las copias, ahorran poco en un tramo corto: camino −5,6 / −8,4 MB, pancarta −1,4, banquina −2,1, cuneta −4,2. Ninguna crece con el largo: son una sola textura por pista.
- Lo que **sí** crece con el largo son las bandas de costado (una por cada 100 m y por lado) y la geometría. Eso lo resuelve el **perfil de tramo largo** (`docs/TRAMOS_LARGOS.md`), no estas cuatro.

## Opción C — hojas teñidas desde una sola textura: RECHAZADA
Los shaders estándar de AC que usa el exportador (`ksPerPixel`, `ksPerPixelAT`, `ksPerPixelNM`) no tienen un multiplicador de color RGB por material: solo `ksAmbient`/`ksDiffuse` escalares y `ksEmissive`, que suma luz y no tiñe. Tampoco leen color por vértice. Teñir exigiría CSP (configuración de extensión), y la regla es que la pista funcione sin CSP. Las tres texturas de hojas (`leaves`, `leavesb`, `leavesc`, 5,6 MB cada una en BGRA32) quedan separadas.

## Recomendación
1. **Dedupe:** ya activo. Aprobado por medición (mismos bytes, misma geometría, integridad OK con `check_texopt_zips.py`).
2. **Carteles 512×2048 (F):** el mayor ahorro después del dedupe (−16,8 MB por pista). Candidato a activar si Lucas lee bien los carteles de cerca.
3. **Camino 4096×2048, pancarta 512, banquina y cuneta 1024:** IMPLEMENTADO, NO VALIDADO en conducción. En las capturas del juego no hay diferencias visibles, pero el ahorro es chico. Quedan disponibles como `texOpt` experimental; no conviene activarlas hasta que Lucas las maneje (`rio_grande_texe`).
