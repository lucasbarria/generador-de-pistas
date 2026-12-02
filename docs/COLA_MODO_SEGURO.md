# Cola MODO SEGURO (Beam Free, hasta que vuelva GLM el sáb 29/11 21:00)

REGLAS: solo LEER y CREAR archivos nuevos en `docs/auditoria_20261125/` y `assets_fuente/texturas_fotos/20261125_opencode/`. Prohibido editar/borrar existentes, git (cualquier comando), build, export, instalar, tocar content de AC, tocar generador-de-pistas-pbr. Anotar cada cierre en `docs/auditoria_20261125/INFORME.md` con hora real. Al terminar un punto, pasar al siguiente sin esperar.

1. S3 ripio gris-beige (fiel a fotos RG): corregir uniones/franja borrosa/piedras repetidas de los candidatos 6875 y 6880 → `20261125_opencode/s3_gris_beige/` (albedo, normal, 2x2, 4x4, compuertas, revisión visual).
2. Cara del cordón desmoronada (7040/7013/6972): nueva estrategia sin compuerta G2 rota: recorte más chico + min-cut ancho; si nada pasa G2, documentar por qué.
3. Pasto de la estepa: textura de pasto ocre-oliva para 0,5→≥100 px/m (fuente 6872/6891/6893), seamless, G0/G1/G2, 4x4 sin patrón visible.
4. Estiramiento del piso: diseño detallado del fix de UV (por material: camino, banquina, cuneta, cordón, pasto) con archivo:línea, metros por repetición propuestos, y prueba en Node con copia (`docs/auditoria_20261125/fix_uv/`, nunca en src/).
5. Cuneta en curvas: medir cortes de `rio_grande_cuneta_test1` siguiendo el eje real del camino (polilínea del centro, no PCA): pendientes, escalones >0,10 m a >60°, losas; ubicar en el código de dónde sale cada pared vertical.
6. NaN side_c: probar el fix propuesto en una copia de core.js en `docs/auditoria_20261125/fix_nan/` con Node (sin tocar src/).
7. Propuesta de UI: completar `propuesta_ui.html` con la sección clima y la de texturas por zona.
