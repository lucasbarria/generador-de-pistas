# Tarea G — Perfiles de render por destino (AC / RBR), automáticos y editables

Pedido de Lucas (23/11/2026 20:23):
> "En estos casos donde la luminaria es un problema, supongamos que el día de mañana yo quiero cambiar la luminaria del piso o lo que sea: tiene que ser escalable, variable según si lo voy a exportar a Assetto o RBR, debería tomarlo automático. ¿Lo ves viable? Si lo tenés, implementalo; si necesitás agregar algo, revisá cómo y agregalo."

Es viable. Hoy el brillo correcto se encontró a mano (albedo ×0,60 → ×0,30 → ~0,42, ksDiffuse, exposición), y quedó metido en el código. La idea es separar **qué es el material** de **cómo lo ilumina cada juego**.

## G1 — Materiales neutros (una sola fuente de verdad)
- Cada suelo/objeto del catálogo guarda su textura **sin luz** (delight, ya lo hacemos) y un **albedo de referencia** medido de las fotos (p. ej. ripio gris ≈ RGB 138/137/126 bajo luz difusa, pasto seco ocre, etc.) en `assets_fuente/.../ficha.json`.
- Cada material tiene una **clase** (`calzada`, `banquina`, `cordon`, `cuneta`, `talud`, `pasto`, `campo_lejano`, `objeto_madera`, `objeto_metal`, …). Ningún valor de brillo queda escrito en `src/`.

## G2 — Perfil de render por destino
Archivos `config/render/ac.json` y `config/render/rbr.json` (versionados), con:
- Global: ganancia de albedo, gamma/curva, saturación, exposición/postproceso (AC: valores para `ext_config.ini` / filtro PP de la pista; RBR: lo que permita el exportador).
- Por clase: ganancia de albedo, contraste local, tinte, `ksAmbient`/`ksDiffuse`/`ksSpecular`/`ksSpecularEXP` (AC), parámetros equivalentes de material RBR, escala de tile, intensidad de detail.
- El exportador elige el perfil **automáticamente** según el destino (ZIP AC o paquete RBR); el mismo proyecto da los dos sin tocar nada.
- Valores iniciales: los que ya funcionaron (AC: calzada ~0,42–0,45 con ksDiffuse 0,4; RBR 7006 tal cual como referencia aprobada).

## G3 — Ajuste por el usuario (escalable)
En el generador, panel "Luz y color" liviano (sin vista realista, solo sliders):
- Global por destino: brillo, contraste, saturación, calidez.
- Por clase: brillo/contraste/tinte (p. ej. "piso −10 %", "pasto más ocre").
- Por tramo (opcional, desde el editor de pisos): overrides locales.
- Se guarda en el proyecto como **diferencia** sobre el perfil (`renderOverrides`), así un perfil nuevo no pisa lo que Lucas ajustó.
- Botón "Restaurar perfil".

## G4 — Ajuste sin reexportar (AC)
Los valores de material y PP del perfil se escriben también en `extension/ext_config.ini` de la pista (`[SHADER_REPLACEMENT_…]`, `[MATERIAL_ADJUSTMENT_…]`), así un cambio de luz se prueba editando/reinstalando solo ese archivo, sin regenerar el KN5. El generador tiene "Actualizar solo luz" para AC.

## G5 — Calibración automática
`tools/pipeline/calibrar_render.py --destino ac|rbr`:
1. Lanza el destino (AC con el pipeline existente; RBR cuando haya automatización de captura, si no queda como manual documentado).
2. Mide la mediana de color por clase en ROIs conocidos (calzada al sol, calzada a la sombra, pasto, banquina) y la compara con el albedo de referencia de cada ficha.
3. Ajusta la ganancia de la clase (búsqueda por bisección, porque el tonemapping no es lineal) y repite hasta ±8 de luminancia, sin tocar ksDiffuse por debajo de 0,3 (para no matar el relieve).
4. Escribe el resultado en `config/render/<destino>.json` con fecha y evidencia; nunca pisa los overrides del usuario.
Esto reemplaza las iteraciones manuales de hoy.

## Compuertas
- Mismo proyecto → ZIP AC y paquete RBR con perfiles distintos aplicados (verificable en KN5/.mat).
- Cambiar un slider de clase cambia solo esa clase.
- `calibrar_render.py` reproduce los valores actuales de v9 partiendo de cero.
- Tests en verde; generador sin perder rendimiento (Tarea D).

## Orden
Implementar en paralelo con v10 (un subagente), sin bloquearla: v10 pasa a usar el perfil `ac.json` en cuanto exista.
