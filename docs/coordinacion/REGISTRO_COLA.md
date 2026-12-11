# Registro de trabajos de la cola local (PC de Lucas)

Mecanismo: el script `_tmp_e2e\cola\<nombre>.ps1` se sube con `device_commit_files`. Una tarea programada corre los scripts de a uno, en orden alfabético, y anota inicio, fin y código de salida en `_tmp_e2e\cola\cola_log.txt`. Después mueve cada script a `cola\hecho\`. Los resultados se leen trayendo los logs con `device_stage_files`.

Reglas:
- Un solo coordinador (Claude principal).
- Un trabajo pesado (export, instalación o AC) a la vez.
- Cada script verifica el HEAD esperado antes de aplicar parches y tiene un log propio.
- Un trabajo no cuenta como COMPLETADO hasta leer el log.
- Nada destructivo se reintenta solo.

Estados: PREPARADO, ENVIADO, EN EJECUCIÓN, COMPLETADO, FALLIDO, CANCELADO, BLOQUEADO.

| Id | Descripción | Script | Enviado | Depende de | Estado | Resultado | Logs |
|---|---|---|---|---|---|---|---|
| test303 | Pisos vs fotos (barro, nieve, relieve) | claude_test303.ps1 | 11/12 12:58 | HEAD 2da9f2e | COMPLETADO | exit 0, HEAD 3f13c63, capturas revisadas | claude_test303_log.txt |
| test304 | Tierra seca/mezclada | claude_test304.ps1 | 11/12 13:28 | HEAD 3f13c63 | FALLIDO | git am: el parche incluía index.html/version.json; abortado sin cambios | claude_test304_am_log.txt |
| test304b | Igual que test304, con el parche solo de `src/` | claude_test304b.ps1 | 11/12 13:49 | HEAD 3f13c63 | ENVIADO | — | claude_test304b_log.txt |
| zpiloto01 | Piloto inocuo: rama, HEAD, status, disco, procesos de AC, cola | claude_zpiloto01.ps1 | 11/12 13:58 | después de test304b | ENVIADO | — | claude_zpiloto01_log.txt |
