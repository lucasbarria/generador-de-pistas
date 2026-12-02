# Reglas para agentes (OpenCode y otros) — generador-de-pistas

Agregado el 2026-11-22. Motivo: un `python build.py` se ejecutó en el checkout equivocado y el bundle quedó sin B+C. Ver `docs/evidence/stage5_bc_rio_grande/CLAUDE_OPENCODE_RECONCILIATION.md` §D.1.

## Directorio de trabajo obligatorio

- Repositorio: `C:\Users\Lucas\generador-de-pistas`. Rama: `integration/phase-2-final`.
- Antes de editar, construir o probar, verificá que `git rev-parse --show-toplevel` devuelva `C:/Users/Lucas/generador-de-pistas` y que `git branch --show-current` devuelva `integration/phase-2-final`. Si alguno no coincide, detenete y avisá.
- **No uses `C:\Users\Lucas\generador-de-pistas-pbr`** (rama `pbr-materiales`) para tareas de este proyecto: ni como directorio de trabajo, ni como referencia, ni como origen de archivos.
- Usá rutas absolutas bajo este repo y pasá el `workdir` explícito a cada comando de shell.

## Build

- `build.py` escribe solo `index.html` y `version.json`, en la carpeta donde está el propio `build.py`. Ejecutá siempre `python C:\Users\Lucas\generador-de-pistas\build.py`.
- Después de cada build, comprobá que `version.json` cambió y que `index.html` contiene `ZipStreamWriter`, `exportResumeZip`, `window.BIBLIOTECA`, `bibInstancias`, `instanciasAMallas` y `__bibDebug`.

## Protegido (no modificar, mover ni borrar)

- `docs/evidence/stage5_bc_rio_grande/baseline_rio_grande_export.zip` y `%LOCALAPPDATA%\Temp\opencode\rio_grande_export.zip`
- `docs/evidence/stage5_bc_rio_grande/baseline_selfcheck/` y los informes de Stage 5 ya escritos (los nuevos van en archivos nuevos)
- `docs/evidence/parque_nacional/**` (en particular `PN_PERF_PROFILE.json`)
- `_tmp_e2e/*.pista.json`
- Trabajo sin commit en `src/**`, `tests/**`, `tools/**`

## Prohibido sin autorización explícita del usuario

`git clean/reset/restore/stash/checkout/rebase/merge`, commits, push, instalar dependencias, generar o exportar Parque Nacional, iniciar la exportación de Río Grande, y dejar servidores que escriban a disco escuchando en puertos locales.
