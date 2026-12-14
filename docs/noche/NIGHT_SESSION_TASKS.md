# Tareas sesión nocturna 07/12 (estado: [x] hecho y probado en AC · [~] hecho, falta probar · [ ] pendiente · [B] bloqueado)
1. [x] Auditoría superficies/geometría/cunetas — docs/plan_cunetas_objetos.md §1, §4 (no se repite)
2. [x] Transición camino→cuneta→talud (fundidos variables, U, normales en uniones) — test136–151
3. [~] Agua: charcos en cunetas (test156: llenaba la cuneta y salía negro → charcos de 4–28 m, 1,5–6,5 cm, textura más clara) (nivel plano que corta la U en los puntos bajos) — src/agua.js — test156
4. [~] Agua: charcos en huellas (±0,8 m, depresiones locales, cortados) — test156
5. [~] Agua: charcos en pozos (RELIEF.POZOS) — test156
6. [~] Material de agua turbia 'puddle' (clase wet) — test156
7. [~] UI «Agua y humedad»: clima (seco/húmedo/lluvia/después), cantidad, tamaño, semilla, dónde — test156
8. [~] Humedad visible en suelos: dxtWet (−22 % albedo y +12 % saturación en lluvia, extremos DXT1) — test157; barro: orilla de barro alrededor de cada charco de cuneta (test159)
9. [~] CSP RainFX: ext_config.ini ahora trae [RAIN_FX] (PUDDLES/SOAKING/ROUGH_MATERIALS) → humedad y charcos DINÁMICOS con el clima del juego (fuente: cup.acstuff.club/docs/csp/tracks/rainfx). Los charcos geométricos de agua.js siguen siendo estáticos — test158
10. [x] Variaciones longitudinales: YA EXISTEN (rgmask.js FL: ripio↔pedregoso con rampas e irregularidad; humedad por tramo HUM cada 20 m, que ahora también reparte el agua). Sin cambios.
11. [ ] Perfil con más puntos en curvas — POSPUESTO: el material y la física se asignan por índice de columna (S/B/W, MAP[ty][banda]); remuestrear sin rehacer esa asignación rompe cunetas y tests. Requiere refactor de ribbonMeshes.
12. [~] Escenario de 6 vistas — test155
13. [ ] Informe final
