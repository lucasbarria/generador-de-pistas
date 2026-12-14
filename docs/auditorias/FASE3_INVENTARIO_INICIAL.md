# FASE 3 — INVENTARIO INICIAL Y RESPALDO (FASE 0)

Fecha: 13/12/2026 21:14–21:30 (Buenos Aires). Hechos medidos con el script de la cola `fase3a` (log `_tmp_e2e\claude_fase3a_log.txt`) y en la nube.

## Repositorio en la nube (donde se integra)
- Rama `integration/phase-2-final`, HEAD `d81b1e8`.
- 30 commits locales sobre `34c05a8` (el informe anterior decía 29 porque no contaba el commit del propio informe). Ninguno está subido: origin sigue en `34c05a8`.
- Cambios sin commit: solo `index.html` y `version.json` (salida de `build.py`).
- Tests: node 353 pass / 0 fail / 5 skip / 9 todo; pytest 87 pass / 2 skip.
- Worktrees temporales de la Fase 3 en `/tmp/wt_a..d` (uno por agente), aislados de la rama.

## PC de Lucas (`C:\Users\Lucas\generador-de-pistas`)
- Rama `integration/phase-2-final`, remoto `origin` → GitHub.
- 85 commits locales que no están en origin: son los mismos cambios aplicados con `git am`/`git apply`, con otros hashes. Los tres últimos son las sincronizaciones «Mision E0-E3», «Mision E4-REN» y «Mision E5-UX». Le falta E6 (GEO-06/07 y dificultad), que se aplica en `fase3b`.
- `git fsck --connectivity-only`: OK.
- `git status`:
  - 3 modificados: `index.html`, `version.json` y **`tools/pipeline/common.py`**. Este último cambio no es de esta misión y no se tocó.
  - 182 versionados borrados.
  - 139 entradas sin versionar.
- **Los versionados borrados son 182, no 147** como decía el informe anterior: el número de 147 salía de un recorte del log. Están todos en `tools/pipeline/runs/` (7 carpetas `run_20261202_1444…1601…_cuneta_test02_live`, capturas del 2/12). No se restauraron ni se borraron (lista en `_tmp_e2e\claude_fase3a_borrados.txt`).
- Espacio: C: 16,4 GB libres; D: 76,7 GB antes del respaldo y 61,9 GB después.

## Respaldo SEG-05 (hecho)
Carpeta: `D:\respaldos_generador\respaldo_20261213_2114\`.

| Parte | Contenido | Verificación |
|---|---|---|
| `repo_todas_las_ramas.bundle` (854 MB) | Historia completa de git: 16 refs (ramas locales, ramas remotas y tags) | `git bundle verify`: OK, «complete history» |
| `archivos\` (15,0 GB) | 11 054 archivos sin versionar: fotos de texturas (7,86 GB), evidencias en `docs/evidence` (2,74 GB), `tools/rbr` (1,03 GB), `_descartados`, `docs/texturas`, fotos de Parque Nacional y 473 `.pista.json` | SHA-256 de origen = destino en los 11 054 (0 diferencias); relectura de 20 al azar: OK |
| `manifiesto_sha256.csv` | Ruta, bytes, sha256 y estado de cada archivo; copia en `_tmp_e2e\claude_fase3a_manifiesto.csv` | — |

- **Excluido a propósito, por ser regenerable:** las exportaciones de `_tmp_e2e` (zips y carpetas de export), `tools/pipeline/runs`, `__pycache__`, `index.html` y `version.json`. Archivos de más de 500 MB: 0 omitidos. Tope de tamaño: 25 GB, no se alcanzó.
- **Lo versionado** está en el bundle, así que el respaldo junto reconstruye todo: `git clone respaldo\repo_todas_las_ramas.bundle` y después copiar `archivos\` encima.
- **No se borró ni movió ningún original.**
- **Diferencia con el intento anterior** (`resp01`, que falló): ahora la copia va a D:, usa Python con rutas `\\?\` (el intento anterior marcó 8 943 hashes distintos, probablemente por rutas largas) y tiene tope de tamaño.

## Recursos de producción
- `rio_grande_produccion.pista.json` **no está en el repo de la nube ni entre los archivos sin versionar del repo de la PC**. `fase3b` lo busca en `C:\Users\Lucas` y `D:\` (resultado en §Pendiente).
- Assets aprobados sin versionar (DDS de `assets_fuente/texturas_rbr`, `tf_*`): respaldados en `archivos\`.

## Archivos protegidos (no se tocan)
- Parque Nacional y su evidencia, incluido `PN_PERF_PROFILE.json`.
- `baseline_rio_grande_export.zip`.
- `rio_grande_produccion*`.
- `_tmp_e2e/*.pista.json` (solo se agregan nuevos).
- Rama `pbr-materiales`: vive en otro checkout, `generador-de-pistas-pbr`, y no está en el bundle.
- Los 182 borrados de `runs/`.
- `tools/pipeline/common.py` (modificado en la PC, cambio ajeno a esta misión).

## Pendiente
- [ ] Ubicación de `rio_grande_produccion.pista.json` (resultado de `fase3b`).
- [ ] Push de los 30 commits: requiere autorización de Lucas.
