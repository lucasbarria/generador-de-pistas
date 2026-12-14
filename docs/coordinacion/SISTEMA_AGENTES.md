# Sistema de desarrollo con agentes — coordinación (dic 2026)

Un solo responsable: **Claude principal** (sesión en la nube). Decide, delega, revisa, integra, prueba y aprueba. Los agentes secundarios nunca aprueban, ni hacen commits, pushes o merges.

## Capacidades reales (verificadas el 11/12/2026)

| Capacidad | Estado | Cómo |
|---|---|---|
| Agentes secundarios | Sí | Herramienta Agent en la nube. Aislamiento real con `isolation: worktree` (rama temporal); sin eso, en secuencia. |
| Código, build y tests | Sí (nube) | Clon `/home/claude/lucasbarria/generador-de-pistas`: `python3 build.py`, `node --test tests/*.test.js` (línea base: 172 pass / 17 fail previos). |
| App en navegador | Sí (nube) | Playwright + swiftshader sobre `http.server 8765`: carga, `generate()`, texturas. |
| PowerShell en la PC | Indirecto | No hay shell directo. Cola `_tmp_e2e\cola\*.ps1` (tarea programada, orden alfabético, log `cola_log.txt`). Los archivos entran y salen por `device_stage_files` / `device_commit_files`. |
| Llevar código a la PC | Sí | `git format-patch` → `git am` dentro del ps1 de prueba, verificando el HEAD esperado. El parche lleva solo `src/` (index.html y version.json los regenera build.py en la PC). |
| Exportar e instalar en AC | Sí | `tools/pipeline/chrome_export.js` + `install_zip` desde el ps1. |
| Abrir AC y capturar | Sí, automático | `capture_cuneta_test02_live` con `vistas_*.json` (cámaras fijas, ~10 min por prueba). |
| Inspección visual | Sí, limitada | Claude ve las capturas. No maneja el auto: la física no se valida sin Lucas. |
| Control de escritorio | Disponible (computer use) | Solo si hace falta; la cola es más confiable. |
| Apagado de Windows | Posible vía cola (`Stop-Computer` normal) | Solo al final, sin exportaciones ni pruebas en curso. |

## Ciclo por tarea

1. **Plan:** leer el código existente y las auditorías (`docs/auditorias/realismo_2026_12/`), y definir los criterios de aceptación.
2. **Delegar** (si suma): un agente por módulo y archivos exclusivos. Dos agentes nunca tocan el mismo archivo.
3. **Revisar e integrar:** Claude lee el diff y verifica los archivos protegidos.
4. **Probar en la nube:** `node --check`, build, tests, carga de la página, `generate()`, vista previa de texturas.
5. **Probar en AC:** `claude_testNNN.ps1` en la cola, y después revisar las capturas contra las fotos de referencia.
6. **Corregir:** a los 3 intentos fallidos con la misma falla, diagnóstico de causa raíz y cambio de estrategia.
7. **Clasificar el resultado:** APROBADO / CORREGIDO Y APROBADO / IMPLEMENTADO — NO VALIDADO / PENDIENTE / BLOQUEADO / RECHAZADO, separando código, apariencia, física y exportación.

## Archivos y acciones protegidos

- `PN_PERF_PROFILE.json`, Parque Nacional, `rio_grande_produccion`, `baseline_rio_grande_export.zip`, `_tmp_e2e/*.pista.json` existentes y backups.
- Ramas PBR, main, Pages y releases.
- `docs/audits/UX_INTEGRAL_2026/` no se sube.
- Sin push sin autorización explícita de Lucas.
- Sin `git reset --hard`, `clean`, `restore`, `stash`, `checkout`, `rebase` ni `merge` (AGENTS.md).
- No tocar la física de autos, `race.ini`, `controls.ini` ni `Tracks.ini` personales.

## Registro

| Fecha | Tarea | Agentes | Resultado |
|---|---|---|---|
| 11/12 | Piloto: auditoría de solo lectura del commit de tierra seca/mojada | 1 auditor | ver abajo |
| 11/12 | Tierra colorada seca y mezclada por defecto, mojada con humedad o lluvia (test304b) | — | IMPLEMENTADO — NO VALIDADO (prueba en AC en curso) |
