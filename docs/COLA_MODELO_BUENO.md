# Cola MODELO BUENO (GLM-5.3, desde el sáb 29/11 21:00)

REGLAS: solo `C:\Users\Lucas\generador-de-pistas` (rama integration/phase-2-final), sin commits/push/merge/rebase, NUNCA git checkout/restore/reset/stash ni revertir archivos (copia en _tmp_e2e antes de tocar), nada en generador-de-pistas-pbr, no pisar pistas/archivos (versiones nuevas), no tocar 7006/7007/Tracks.ini, race.ini/controls.ini personales intactos. Export completo pausado: solo tramos cortos de prueba con nombre nuevo. Nada con costo adicional.

Orden (cada punto se aprueba con capturas AC lado a lado con fotos antes del siguiente):
1. **Estiramiento del piso** (prioridad 1): aplicar el fix de UV diseñado en modo seguro (`docs/auditoria_20261125/fix_uv/`) → densidad igual en U y V (±10 %), ≥100 px/m en camino, banquina, cuneta, cordón; pasto con textura real.
2. **NaN side_c**: aplicar el fix probado (`fix_nan/`).
3. **Cuneta**: corregir las paredes verticales/losas encontradas en el análisis por eje real; montículo redondeado con piedras (ya en código); verificar en la malla exportada, no solo en el harness.
4. **Export de prueba** `rio_grande_cuneta_test02` (nuevo) → capturas AC de cerca con Gol Power (borde a 1,2 m de costado + desde adentro a lo largo, 3–4 variantes) vs 7013/7016/7040/7042/6896.
5. **Clima v4**: ksAmbient/ksDiffuse + hora 12:30 + colorCurves; sombra/sol ≥ 0,75; panel vs 6872/6891.
6. **Texturas nuevas** aprobadas en modo seguro (S3 gris-beige, pasto, cara del cordón) integradas como versión nueva.
7. **Piso por zonas** visto en AC.
8. **UI**: aplicar la propuesta priorizada (P0 primero).
9. **RBR 7008** de prueba (sin tocar 7006/7007/Tracks.ini existentes).
10. Baja prioridad: velocidad del Gol (`docs/TAREA_VELOCIDAD_GOL.md`); revertir 2 archivos de pbr solo si Lucas lo ordena.
