# Informe final — sesión nocturna 06→07/12/2026

## 1. Resumen ejecutivo
Se trabajó sobre la geometría y los materiales existentes, sin crear un segundo sistema de terreno. Se sumaron:
- **Agua:** charcos que siguen la geometría (cunetas en U, huellas y pozos).
- **Clima:** suelo mojado según el clima y humedad dinámica de CSP (RainFX).
- **Objetos:** catálogo de elementos naturales con reparto por semilla.
- **Interfaz:** controles nuevos de cuneta, talud y agua.

Cada test se generó, exportó, instaló y capturó en Assetto Corsa sin intervención, mediante una cola automática (tarea de Windows).

## 2. Alcance
- **Tests:** test136 a test160, en la pista de prueba `rio_grande_uxNNN`.
- **Rama:** `integration/phase-2-final`, sin commits ni push.
- **Áreas protegidas:** la rama PBR y Parque Nacional no se tocaron.

## 3. Estado por ítem
| Ítem | Estado |
|---|---|
| Cuneta en U (A y B), fondo parabólico, pared ≤ 45°, medidas por tramo | IMPLEMENTADO Y PROBADO (test137/138, tests de perfil sin fallas nuevas) |
| Talud con volumen (altura 1,3/1,7 m, el campo sigue al talud, cresta redondeada, alto por tramo) | IMPLEMENTADO Y PROBADO (test143/146) |
| Degradé de color ripio→cuneta y fundidos de ancho variable (sin franjas rectas) | IMPLEMENTADO Y PROBADO (test137/150) |
| Normales promediadas en las uniones de las mallas de suelo | IMPLEMENTADO Y PROBADO (test151; mejora visual sutil) |
| Colores de suelo menos saturados (cuneta v5, talud v5, banquina v3, ripio v5) | IMPLEMENTADO Y PROBADO (test150) |
| Microrrelieve en 3 escalas fuera de la cuneta | IMPLEMENTADO Y PROBADO (test147) |
| Pasto inclinado según la pendiente y pie hundido | IMPLEMENTADO (test153: el export pasó; sin comparación visual específica) |
| Erosión por tramo (campo `#secE`) | IMPLEMENTADO (no se probó un tramo editado en AC) |
| Catálogo natural: tronco y roca chocan; ramas, arbusto, calafate, piedras, montículo, raíces y charco son decorativos; corteza propia | IMPLEMENTADO Y PROBADO EN EXPORT (KN5 test148: mallas y colisiones presentes). En las capturas no se distinguen (PARCIAL visual) |
| Reparto automático de objetos con semilla | IMPLEMENTADO (no se probó en la interfaz) |
| Charcos en cunetas (nivel plano que corta la U en los puntos bajos) | IMPLEMENTADO Y PROBADO (test156: visibles). Ajustados en test157/158 (más cortos y claros); después del ajuste no aparecieron en las vistas |
| Barro alrededor de los charcos de cuneta | IMPLEMENTADO (test159: el export pasó; sin vista) |
| Charcos en huellas (±0,8 m, solo en depresiones) | IMPLEMENTADO PARCIALMENTE (en las vistas casi no aparecen) |
| Charcos en pozos | IMPLEMENTADO (el export pasó) |
| Suelo mojado según el clima (`dxtWet`, −22 % de albedo con lluvia) | IMPLEMENTADO Y PROBADO (test157: suelo más oscuro) |
| RainFX de CSP en `ext_config.ini` (humedad y charcos dinámicos con el clima del juego) | IMPLEMENTADO; el export pasó. **No se verificó con lluvia en el juego** |
| Interfaz: «Cuneta y talud» en modo simple, «Agua y humedad», 🪵 Naturaleza, 🎲 Ambientación | IMPLEMENTADO (no se probó en el navegador) |
| Escenario de validación con 6 vistas (`capture_cuneta_test02_live.py`) | IMPLEMENTADO Y PROBADO (test155) |
| Variaciones longitudinales del piso | INVESTIGADO: ya existían (`rgmask` FL + humedad por tramo cada 20 m) |
| Perfil adaptativo (más puntos en curvas) | PENDIENTE: el material y la física se asignan por índice de columna; requiere refactor de `ribbonMeshes` |
| LOD; PBR completo (roughness y normal propios); menú de AC encima de las capturas | PENDIENTE |
| Bloqueos | Ninguno |

## 4. Archivos
- **Modificados:** `src/core.js`, `src/app.js`, `src/objetos.js`, `src/entorno.js`, `src/template.html`, `build.py`, `config/parametros_fisicos.json`, `config/render/ac.json`, `tools/pipeline/capture_cuneta_test02_live.py`.
- **Nuevos:**
  - `src/agua.js`
  - `docs/plan_cunetas_objetos.md`
  - `docs/noche/*`
  - texturas en `assets_fuente/texturas_rbr/`: ripio v5, cuneta v5, banquina v3, talud v5
- **Backups** en `_tmp_e2e/backups/`: `core_pre_etapa1.js`, `core_pre_faseB.js`, `core_pre_spec3.js`, `entorno_pre_rain.js`, `capture_..._pre_6vistas.py`.

## 5. Pruebas
- **Tests del proyecto (`node --test`):** después de cada cambio, las mismas fallas que la línea base anterior, sin fallas nuevas.
- **Assetto Corsa:** test136–160 exportaron, instalaron y capturaron sin errores.

## 6. Limitaciones y próximos pasos
1. **Talud lejano:** en la vista general el talud todavía se ve bajo comparado con la foto de referencia. Hace falta que la ladera lejana, la grilla de 4 m, siga el talud.
2. **Perfil adaptativo:** queda pendiente el refactor de la asignación por columna.
3. **Lluvia en el juego:** falta verificar RainFX con lluvia real en AC/CSP.
4. **Capturas:** falta sacar el menú de AC y agregar una cámara apuntada a los objetos y charcos.
5. **PBR:** faltan normal maps y roughness propios para el agua y los suelos.
