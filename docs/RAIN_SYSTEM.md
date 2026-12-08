# Lluvia y humedad (08/12/2026)

## Qué exporta la pista
- `extension/ext_config.ini` → `[RAIN_FX]` (src/entorno.js):
  - `PUDDLES_MATERIALS`: calzada `rs_?`, banda `sb_?`, banquina/cuneta/charcos.
  - `SOAKING_MATERIALS` (se oscurecen con la lluvia): calzada, banda, cuneta, pasto, talud y, desde 08/12, terreno `tc_?`, huellas (`fade_huella`) y piedras.
  - `ROUGH_MATERIALS`: pasto y taludes (sin brillo plástico).
- La humedad es dinámica: la maneja CSP con el clima del juego. No hay una pista "mojada" aparte.
- Física: `surfaces.ini` tiene superficies fijas (huella 0,85 · ripio 0,79 · suelto 0,74 · barro/charco 0,58–0,66). El cambio de agarre con lluvia lo aplica CSP sobre la pista, no se exporta por superficie.

## Pruebas en AC (perfil aislado, no el race.ini personal)
| Test | Clima | Resultado |
|---|---|---|
| 235 | `__CM_WEATHER_TYPE=7` | cielo gris; el piso NO se moja |
| 236 | tipo 7 + `__CM_RAIN_AMOUNT 0,9 / WETNESS 1 / WATER 0,9` | igual: sin humedad ni charcos |

## Estado: BLOQUEADA la validación visual de lluvia
Las claves llegan al race.ini, pero el piso no cambia. Causas posibles (a verificar en la PC):
1. RainFX apagado en la config de CSP (`extension/config/rain_fx.ini`), o WeatherFX no activo.
2. `__CM_WEATHER_CONTROLLER=base`: puede hacer falta un controlador con lluvia (como el que usa Content Manager).
3. La humedad tarda en acumularse y la captura es inmediata.
No se declara la lluvia como validada hasta ver el piso mojado en una captura.
