# Variador H4/H5 v2 (sin AC)

Extensión **nueva** del piloto v1. No modifica `variador.py`, `kn5.py`, el piloto v1, el export v10 ni las carpetas protegidas del proyecto.

## Archivos

| Archivo | Rol |
| --- | --- |
| `variador_v2.py` | Crea la carpeta v2 desde la spec del v1; genera `variable.kn5` con rodadas 4–7 cm, hombros, pozos 5,5–14,5 cm con borde y cordones 5–10 cm; verifica interfaz, determinismo y superficies. |
| `audit_v2.py` | Auditoría independiente del KN5 con `struct` (no importa `kn5.py`): lectura completa, NaN, índices, caras degeneradas y materiales. |

## Comandos

```powershell
# Creación única: la carpeta destino debe NO existir.
python tools/variador/variador_v2.py init-v2 `
  --spec-dir _tmp_e2e/rio_grande_varpilot `
  --track-dir _tmp_e2e/rio_grande_varpilot_v2 `
  --seed-a 1101 --seed-b 2202

# Regeneración suelta en ruta NUEVA (nunca sobrescribe).
python tools/variador/variador_v2.py generate `
  --spec-dir _tmp_e2e/rio_grande_varpilot_v2 --seed 3303 `
  --output <ruta-nueva>/variable.kn5

# Auditoría independiente de uno o varios KN5.
python tools/variador/audit_v2.py <kn5...> --output <json-nuevo>
```

`generate` valida el hash del `base.kn5` antes y después, escribe `<salida>.validacion.json` y ejecuta `validate_kn5` completo. `init-v2` además regenera la semilla A en `determinismo/` y falla si cualquier verificación no pasa.

## Rendimiento

El perfil del generador v1 mostró 84,4 s acumulados en `np.isin` (78,6 s en `_unique_hash`, 333 llamadas). v2 sustituye esa pertenencia por `np.searchsorted` sobre claves ordenadas, vectoriza los centros de malla y el mapa `XZ → dy`. Tiempos medidos: 7,081 s / 5,890 s / 5,517 s por `generate`; `init-v2` completo 20,806 s.

## Superficies v2

| KEY | FRICTION | DAMPING |
| --- | ---: | ---: |
| `RIPIO_FIRME` | 0.850 | 0.004 |
| `RIPIO_SUELTO` | 0.550 | 0.075 |
| `HUELLO` | 0.880 | 0.002 |
| `PIEDRA` | 0.500 | 0.030 |

Los valores completos (SIN_HEIGHT, SIN_LENGTH, DIRT_ADDITIVE, VIBRATION_GAIN) están en `docs/pipeline/PILOTO_VARIANTES_V2.md` y en `data/surfaces.ini`.

## Nota

No se abre Assetto Corsa y no se declara prueba de manejo; la telemetría sigue diferida hasta que AC esté libre.
