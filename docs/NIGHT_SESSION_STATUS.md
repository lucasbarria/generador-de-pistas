# Sesión nocturna 08/12/2026 — estado

| Tarea | Estado | Evidencia |
|---|---|---|
| Bordes cuneta→talud (banda pintada, talud entonado, U) | PENDIENTE (iterando con Lucas) | capturas test209–224 en tools/pipeline/runs |
| Charcos manuales con física (PUDDLE/POOL) | APROBADA | surfaces.ini de export |
| Sombras de objetos no negras | APROBADA | test202 |
| Export sin cuelgues (chrome_export) | APROBADA | test210b/212b: reintento ok |
| Disco lleno por exports | APROBADA | 125 carpetas test<220 borradas (OK de Lucas), 28 GB libres |
| Commit local c62c730 | APROBADA | 18 fallas = mismas que 65063f3 |
| Push a GitHub | APROBADA | autorizado por Lucas 03:31; abee5b2, ef3fa56 y siguientes |
| Franja oscura al pie del talud | APROBADA (pendiente OK de Lucas) | test224: de −20 % a −7 % (borde_120) |
| Test determinismo (Math.random en semilla de bordes) | APROBADA | texture_determinism pasa |

Próxima: franja oscura al pie del talud (test224b), luego tareas del prompt nocturno (usabilidad, charcos, huellas, terreno).

## Fallas de tests restantes (17) — clasificación
- Por decisión de diseño ya tomada con Lucas (el test fija la spec vieja): F1-bombeo (bombeo en 0 desde test45), F1-continuidad, F2-cordón/detalle, v10-caras, v10-cuneta B (contratalud: ahora perfil en U suave), v10-UV (banda sb_ con UV normalizado a propósito).
- Faltan evidencias/archivos locales no versionados: P3 (docs/evidence/...), BUILD-1 (assets_fuente no está en git), p2_palette, pbr_materials, ao_rough_h.
- A revisar: OC-V1.2 (byte de sombras KN5), OC-V2.1 (road.ksAmbient 0,5 fuera de rango tabulado), GrassFX, V10.5, tarea_g_render.
