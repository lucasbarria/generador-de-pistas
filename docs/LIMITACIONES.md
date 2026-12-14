# Limitaciones conocidas (10/12/2026)

- **RBR:** el paquete (`addRBRPackage`) se genera, pero **no está validado**. En la última prueba (tramo 7006) la física se comportaba como asfalto, había poca variación y el talud se veía estirado. Por eso en la interfaz V2 aparece como «experimental», solo en Avanzado.
- **Tamaño del ZIP:** un tramo de 0,41 km pesa ~250 MB y casi todo es el `.kn5`. Ver el análisis en `UX_V2_VALIDATION_REPORT.md`.
- **Variantes de cuneta (`cunVar`) y semilla de bordes:** solo existen con el piso medido de Río Grande. Fuera de esa zona el selector aparece deshabilitado y explica por qué. La «Variante 1·2·3» igual cambia desgaste y entorno en cualquier lugar.
- **Panel «Entorno nuevo»:** es experimental y está oculto (en Diagnóstico de V2). Guarda sus valores en el proyecto, pero la generación no los usa.
- **GPX/KML:** solo sirven de guía y para las alturas (decisión del 10/12/2026). El camino se marca con clics.
- **Fotos (Mapillary, fotos revisadas, árboles de fotos, video GoPro):** ocultas por decisión del 10/12/2026. El código sigue ahí.
- **Validación humana:** el recorrido completo con teclado, el lector de pantalla y la prueba con 2–3 usuarios nuevos quedan **pendientes**. Lo automatizado está en `tools/pipeline/ux_tester.py` y `ux_v2_tester.py`.
- **Assetto Corsa:** la conducción y la vista de las pistas de prueba (`rio_grande_ux254`, `rio_grande_ux255`) las tiene que probar Lucas.
- **17 tests unitarios fallan desde antes de este trabajo** (misma lista exacta en `UX_PHASE1_FINAL_AUDIT.md`). Son de PBR/KN5/perfiles F1–F2 y no los introdujo el trabajo UX.

## Actualización 13/12/2026 (misión de consolidación)
- Física de barro, nieve, charcos e hielo: valores nuevos derivados de la calibración del 18/11, **sin manejar**. Ver `docs/auditorias/PRUEBAS_CONDUCCION_PENDIENTES.md`.
- La web publicada (GitHub Pages) **no** tiene estos cambios: el arreglo de la vista 3D en tramos largos (REN-01) solo está en la rama. Publicar requiere autorización.
- 10 km en el visor: medido hasta 5 km en la nube (SwiftShader). 10 km falta probarlo en la PC.
- Exportar 20 km sigue sin diagnóstico (REN-05); no se subió `MAX_KM`.
- El salto con rampa (GEO-07) existe en el código pero todavía no se puede crear desde la interfaz.
- Accesos y cunetas con semilla y borde según terreno (PROC-02/04) solo en proyectos nuevos (`patrones: 2`); los guardados conservan su aspecto.
- Índice de dificultad: pesos estimados, no calibrados con pilotos.
- 9 tests marcados `todo` esperan decisiones de diseño de Lucas (bombeo, cordón, contratalud, cresta, GrassFX): `docs/auditorias/CLASIFICACION_FALLAS_TESTS.md`.
