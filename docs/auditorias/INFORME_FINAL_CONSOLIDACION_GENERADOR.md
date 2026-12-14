# INFORME FINAL — CONSOLIDACIÓN DEL GENERADOR

Misión iniciada el 13/12/2026 16:47 y cerrada el 13/12/2026 21:15 (Buenos Aires). Rama `integration/phase-2-final`. Sin push, merge ni publicación durante la misión. El push del 13/12 16:44 fue anterior y autorizado.

## 1. Estado inicial
- HEAD `34c05a8` en la nube, sincronizado con origin. La PC estaba en `178027a` (mismo código, otros hashes) con 82 commits locales equivalentes.
- Tests: node 216 pass / 17 fail; pytest 63 pass / 1 fail.
- 108 hallazgos de la auditoría del mismo día, todos vigentes (no hubo cambios de código entre la auditoría y la misión).

## 2. Estado final
- HEAD local con 29 commits nuevos desde `34c05a8`. Archivos: 103 cambiados, +7 085 / −408 (sin contar `index.html`/`version.json`).
- Tests: **node 353 pass / 0 fail / 5 skip / 9 todo**; **pytest 87 pass / 2 skip**. Las 5 omisiones son por evidencia que falta en la nube; los 9 `todo` son decisiones de diseño pendientes de Lucas.
- La PC tiene la misión sincronizada hasta UX (commit «Mision E5-UX»). Le faltan GEO-06/07 y la dificultad.

## 3–5. Hallazgos resueltos, ya resueltos y correcciones nuevas
La tabla completa de los 108 hallazgos con su estado final está en `ESTADO_ACTUAL_ROADMAP.md`. Resumen:

| Estado final | Cantidad |
|---|---|
| IMPLEMENTADO Y VALIDADO AUTOMÁTICAMENTE | 36 |
| VALIDADO VISUALMENTE (AC) | 4 (AC-02, GEO-01, GEO-02, SUP-07) |
| IMPLEMENTADO SIN VALIDAR | 10 (incluye SUP-01, que espera conducción) |
| YA RESUELTO (antes de la misión) | 5 |
| BLOQUEADO | 4 (SUP-09, CLI-05, AC-03, AC-04: dependen de conducción o de CSP) + 1 que no conviene hacer |
| REQUIERE AUTORIZACIÓN | 1 (SEG-05) |
| PENDIENTE | 47 (sobre todo P2/P3 de terreno, superficies y AC) |
| VALIDADO FÍSICAMENTE | **0** |

Correcciones que no estaban en la auditoría:
- `const BUILD` estaba fijo del 25/11 desde `65063f3`, así que `index.html` nunca llevaba el id real. Corregido.
- El preflight se caía en la consola cp1252 de Windows. Se encontró en test372 y se corrigió con un test.
- Zigzag de 20 m con ladera del 25 % también se solapaba. Lo detectó el validador nuevo y quedó corregido en E4.
- La clave `bank` estaba duplicada en `EDIT_TXT` y tapaba el texto del peralte. Corregido.

## 6–9. Tests
- Tests nuevos: 17 archivos de node y 2 de pytest (ver lista en §15).
- Las 18 fallas viejas están clasificadas en `CLASIFICACION_FALLAS_TESTS.md`:
  - 7 por recursos ausentes: se saltean solo si falta el archivo.
  - 6 obsoletas con evidencia: se actualizaron citando la prueba que justifica el cambio.
  - 9 marcadas `todo`, para que decida Lucas: bombeo, continuidad K2, cordón, detalle CDET, cresta, contratalud 9,86, colisión de la cresta, SHAPE_SIZE de GrassFX y el id del build en BUILD-1.
- Ningún test se cambió para que pasara sin evidencia.

## 10. Rendimiento (mediciones reales)
- Visor (Chrome headless con SwiftShader):
  - Texturas referenciadas: a 2,05 km bajan de 2 589 a 152 MB; a 4,93 km son 225 MB.
  - Texturas de 512×4096: 232 → 4.
  - 10 km **no medido**: la nube se queda sin memoria. Ver `MEDICIONES_VISOR_REN.md`.
- Exportación en la PC:
  - Pista de 0,53 km: 13,4 min (test374) y ZIP de ~320 MB (test371).
  - KN5 de 236–244 MB (test372/373).
- FPS en AC: no medido en esta misión. REN-05/06/08 quedan pendientes.

## 11. Geometría
Validador nuevo (`tools/geo_validador.js`) con 17 escenarios fijos y un barrido de 50 semillas:

| | Antes de E4 | Después de E4 |
|---|---|---|
| Caras invertidas (50 semillas) | 89, en 10 semillas | 0 |
| Semillas con solape | 38 | 2 (calzadas que se pisan entre sí) |
| Desvío del eje R5 / R8 / R12 | 2,71 / 1,96 / 1,42 m | 1,47 / 1,21 / 1,10 m |

Tres rutas normales dan el mismo hash de malla antes y después de E4.

## 12. Exportación
- El preflight del KN5/ZIP dio OK sobre exportaciones reales (test373, test374). Los avisos no bloquean: texturas de 512×8192, nodos `SIDEVIS` duplicados y faltan los nodos `AC_START`/`AC_PIT`/`AC_HOTLAP`.
- El LEEME y LICENCIAS_DATOS ahora se arman con lo que realmente se exportó. Las fuentes sin licencia verificada quedan marcadas como «licencia no verificada — no redistribuir sin revisar».

## 13. Visual (capturas leídas)
- test372: huellones del barro con la física nueva. Se ven igual que en test366 (aprobado).
- test373: horquillas de `curvas_rodadas19` sin pliegues y sin costados sobre la calzada.
- test374: las huellas del hielo se funden sobre el barro sin hueco. Reparo: quedan vetas blancas sobre unos 3 m de barro.
- Sin captura todavía: CLI-01 (nieve en la UI simple), TER-01 con bosque o montaña real y el salto con rampa.

## 14. Validaciones físicas pendientes
Protocolo en `PRUEBAS_CONDUCCION_PENDIENTES.md`:

| Prueba | Qué | Pista |
|---|---|---|
| F-01 | Frenado en barro | `superficies_barro22` |
| F-02 | Huellones con auto de calle | `superficies_barro22` |
| F-03 | Agarre del hielo, 0,25 o más | `hielo_fisa` / `hielo_fisb` |
| F-04 | Nieve | pista por crear |
| F-05 | Charcos | `superficies_barro22` |

## 15. Archivos modificados (código y tests)
- **Código:** `build.py`, `config/build_manifest.json` (nuevo), `config/parametros_fisicos.json`, `package.json` (nuevo), `src/agua.js`, `src/app.js`, `src/core.js`, `src/editor3d.js`, `src/entorno.js`, `src/rodadas.js`, `src/template.html`, `src/ui_v2.js`.
- **Herramientas:** `tools/geo_validador.js` (nuevo), `tools/kn5_auditoria.py`, `tools/kn5_preflight.py` (nuevo).
- **Tests y fixtures:** 49 archivos en `tests/`.
- **Docs:** `docs/auditorias/` (ESTADO_ACTUAL_ROADMAP, CLASIFICACION_FALLAS_TESTS, RESULTADOS_VALIDADOR_GEOMETRICO, MEDICIONES_VISOR_REN, PRUEBAS_CONDUCCION_PENDIENTES y este informe), `docs/LICENCIAS_ASSETS.md`, `docs/LIMITACIONES.md`, `docs/coordinacion/REGISTRO_COLA.md`.

## 16. Commits locales
29 commits sobre `34c05a8`; se listan con `git log 34c05a8..HEAD`. Cada hallazgo se trabajó en un worktree aislado y se integró con cherry-pick. En la PC hay tres commits de sincronización («Mision E0-E3», «Mision E4-REN», «Mision E5-UX»).

## 17. Recursos respaldados
**Respaldo local incompleto.** `resp01` copió unos 11 GB de archivos sin versionar y empezó un `git bundle`, pero llenó el disco C:. Lucas borró la carpeta y no quedó respaldo local. El manifiesto de hashes tampoco quedó, y la copia había registrado miles de hashes distintos, probablemente por rutas largas.

Después se liberaron 17 GB borrando las exportaciones de prueba de Claude, con autorización. El respaldo hay que rehacerlo con un tope de tamaño o en el disco D:.

## 18. Tareas que necesitan autorización
- **Push** de los 29 commits locales.
- **Publicar** en GitHub Pages. Sin esto, la web sigue con la vista 3D en blanco en tramos largos.
- **SEG-05:** versionar `rio_grande_produccion.pista.json` y los assets aprobados, con o sin LFS.
- **Las 9 decisiones de tests `todo`.**
- **La forma por defecto del salto en la interfaz** (GEO-07): es una decisión de diseño.

## 19. Riesgos restantes
- Física sin manejar: DAMPING nuevos y huellones de 9 + 4 cm.
- GEO-06 cambia la geometría de las pistas guardadas que tienen guardaganado, bache, lomo o salto (es el arreglo, pero cambia lo que ya existe).
- Hielo por propensión: cambia dónde aparece el hielo en proyectos que ya lo tienen. Se puede volver al comportamiento viejo con `hielo.sitio: false`.
- Colores del horizonte por bioma y pesos del índice de dificultad: estimados, sin validar.
- Respaldo local inexistente (§17).
- En la PC hay 147 archivos versionados borrados en `tools/pipeline/runs/` desde antes de la misión. No se tocaron.

## 20. Próximas tareas recomendadas
1. Que Lucas maneje F-01 a F-05 y se ajuste la física con su devolución.
2. Autorizar push y publicación, y probar en la PC la pista de 10 km (REN-01).
3. Rehacer el respaldo SEG-05 con tope de tamaño y decidir el versionado de producción y assets.
4. Decidir los 9 `todo` (sobre todo el bombeo, GEO-04, y el contratalud).
5. Medir tramos largos REN-05/06/08 en la PC (1, 3, 5 y 8 km: tiempos, tamaño, FPS con `fps_muestra.py`) antes de tocar `MAX_KM`.
