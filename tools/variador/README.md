# Variador H4/H5 (piloto, sin AC)

Separa un KN5 exportado en dos capas:

- `base.kn5`: geometría estática compartida (terreno, vegetación, costados, agua, objetos, líneas).
- `variable.kn5`: **solo** calzada con huellones/pozos en la malla de colisión, piedras sueltas y zonas de ripio con `KEY` propia en `surfaces.ini`.

La capa variable se regenera por semilla **sin recrear el base**. No se modifica `src/`, `build.py`, `index.html`, `config/render` ni archivos `rs_*`. No abre ni lanza Assetto Corsa.

## Archivos

| Archivo | Rol |
| --- | --- |
| `kn5.py` | Lector/escritor KN5 v5, remapeo de materiales por nombre de textura y validaciones (NaN, índices, caras degeneradas). |
| `variador.py` | CLI: `init` (único) y `generate` (por semilla). PRNG determinista, generación de relieve, zonas de agarre y piedras, comparación de interfaz. |

## Comandos

```powershell
# 1) Único: parte un ZIP ya exportado; crea la carpeta NUEVA (debe no existir)
python tools/variador/variador.py init `
  --source-zip _tmp_e2e/v9f_export/rio_grande_visual_v9.zip `
  --track-dir _tmp_e2e/rio_grande_varpilot `
  --seed-a 1101 --seed-b 2202

# 2) Regenerar SOLO una capa variable (no toca base.kn5 ni surfaces.ini)
python tools/variador/variador.py generate `
  --spec-dir _tmp_e2e/rio_grande_varpilot `
  --seed 3303 `
  --output _tmp_e2e/rio_grande_varpilot/var_c/variable.kn5
```

`generate` verifica el SHA-256 de `base.kn5` antes y después; si cambió, aborta. Si la ruta de salida ya existe, aborta (nunca sobrescribe). Escribe además `<salida>.validacion.json`.

## Claves de superficie añadidas

`RIPIO_FIRME` (0.810), `RIPIO_SUELTO` (0.660), `HUELLO` (0.870), `PIEDRA` (0.550), con `DAMPING`/`DIRT_ADDITIVE`/`VIBRATION_GAIN` diferenciados. Se numeran a continuación del último `[SURFACE_n]` existente; no se inventan flags en RSF.

## Notas de formato

- En KN5 v5, el entero de cada entrada de `maps` es un **slot local** (`txDiffuse=0`, `txMask=1`, …), no un índice global: las texturas se resuelven **por nombre de archivo**. El remapeo respeta esto.
- Marco de coordenadas: `X` este, `Y` altura, `Z = -norte`; raíz con transformada identidad; `POSITION=0,0,0` y `ROTATION=0,0,0` en ambos `models_*.ini`.
- El desplazamiento se calcula por clave XZ (rejilla de 1 mm), de modo que los vértices duplicados entre mallas de calzada reciben exactamente el mismo `dy`. En los XZ compartidos con el base, `dy=0` y se conservan normales y UV originales.
