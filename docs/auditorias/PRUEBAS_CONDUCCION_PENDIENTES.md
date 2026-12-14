# PRUEBAS DE CONDUCCIÓN PENDIENTES — CHECKLIST (F-01 a F-05)

Actualizado: 14/12/2026. Ninguna de estas pruebas está hecha. Una captura o un test no reemplaza manejar, y los resultados solo los puede dar Lucas.

## Antes de empezar
- **Pistas:** las cinco ya están **instaladas** en `D:\steam\steamapps\common\assettocorsa\content\tracks\`:
  - `superficies_barro22` (test372);
  - `superficies_barro23` (test374, el mismo barro con la Fase E5);
  - `hielo_fisa` y `hielo_fisb` (test321);
  - `nieve_f04` (fase3e).
- **ZIP para otra PC:**
  - en `Escritorio\pistas_para_probar_14-12\`: `superficies_barro22.zip`, `hielo_fisa.zip` y `hielo_fisb.zip`;
  - en `_tmp_e2e\para_drive\`: más copias, entre ellas `superficies_barro23`;
  - en `_tmp_e2e\tarea_j\export_cuneta_fase3e\`: `nieve_f04.zip`.
  - Se descomprimen en la carpeta de Assetto Corsa y quedan en `content\tracks\<pista>`.
- **Auto:** uno de calle que conozcas (por ejemplo el Abarth 500 de la calibración del 18/11). Mismas ayudas en todas las pruebas.
- **CSP:**
  - SurfacesFX está apagado (`ENABLED=0`, ver `docs/auditorias/realismo_2026_12/evidencias/INVESTIGACION_SUPERFICIES_AGUA_OBJETOS_2026-12-10.md`). Por eso el `_EXT_SURFACE_TYPE=ICE/SNOW` no baja el agarre otra vez y no hay doble penalización (AC-03).
  - RainFX no está instalado: la lluvia fija es la única reducción (CLI-05 / AC-04).
  - Así vale la prueba; no cambies esa configuración. Si algún día se activan, hay que repetir hielo y lluvia.
- **Qué anotar en cada prueba:**
  - el resultado que pide la tabla, en una línea (por ejemplo «frena mucho», «toca abajo», «bien»);
  - opcional: una captura (F12 de Steam) o un video corto;
  - opcional: telemetría, si usás la app `rg_cal`.

## Checklist

| ☐ | ID | Pista | Dónde | Cómo | Qué observar | Qué anotar | Esperado |
|---|---|---|---|---|---|---|---|
| ☐ | **F-01** frenado en barro (DAMPING 0,12 → 0,02) | `superficies_barro22` | Tramo de barro (después del ripio) | Entrar a ~60 km/h en 4.ª y soltar el acelerador sin frenar | Cuánto baja la velocidad en ~100 m | Velocidad al entrar y a los 100 m (o «frena poco / bien / mucho») | Frena claramente más que el ripio, pero no «como una pared» (antes ≈ 1 g) |
| ☐ | **F-02** huellones (surco 9 cm + labio 4 cm, máx. 15 cm) | `superficies_barro22` | El mismo barro | Pasar despacio dentro de las huellas y después cruzándolas | ¿Toca la panza? ¿Se encaja? ¿Se sienten al cruzar? | Sí/no para cada pregunta | No toca, no se encaja y se sienten |
| ☐ | **F-03** agarre del hielo (FRICTION 0,25) | `hielo_fisa` y `hielo_fisb` | Tramo de hielo | Frenar y doblar a 40–60 km/h | ¿Se puede manejar con cubiertas de calle? | «Imposible / difícil pero manejable / demasiado fácil» | Decidir si 0,25 queda o se sube; no se elige sin manejar |
| ☐ | **F-04** nieve en el camino (DAMPING 0,04 → 0,004) | `nieve_f04` | Recta con nieve | 300 m sin frenar desde parado, a fondo en 2.ª–3.ª | ¿Frena como arena? ¿Agarra poco? | Velocidad final aproximada | Velocidad parecida al ripio y agarre bajo |
| ☐ | **F-05** charcos (PUDDLE 0,03 → 0,008; POOL 0,12 → 0,02) | `superficies_barro22` | Pozos con agua del barro | Pasar a ~40 km/h por los charcos | Tirón del volante y frenado | «Nada / leve / fuerte» | Arrastre leve, no «freno de mano» |

## Lo que también conviene sentir (de la auditoría física, sin valores cambiados)
- **Piedras del cordón:** con una rueda sobre ellas, ¿frenan demasiado? Hoy usan DITCH 0,12, por encima de la escala del 18/11.
- **Cuneta húmeda contra seca:** ¿la húmeda agarra más? Hoy pasa eso.
- **Cambio de ripio a hielo:** ¿el corte de agarre se siente brusco? Es −72 % de golpe.
- **Barro:** ¿la rueda parece hundirse en los lomos que se ven? Lo visible queda hasta 13 cm sobre lo físico.

## Después
Mandá los resultados como quieras (chat, audio, foto de una hoja). Se registran en `docs/coordinacion/REGISTRO_COLA.md` y recién entonces se ajustan los valores.
