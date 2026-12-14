# PRUEBAS DE CONDUCCIÓN PENDIENTES (física — solo Lucas puede validarlas)

Actualizado: 13/12/2026. Nada de esta lista está validado físicamente. Una captura o un test no reemplaza manejar.

## Estado de la PC que afecta la física
- CSP **SurfacesFX desactivado** (`ENABLED=0`, ver `docs/auditorias/realismo_2026_12/evidencias/INVESTIGACION_SUPERFICIES_AGUA_OBJETOS_2026-12-10.md`): hoy el `_EXT_SURFACE_TYPE=ICE/SNOW` del surfaces.ini **no** reduce el agarre de nuevo → no hay doble penalización (AC-03) en esta PC. Si algún día se activa, repetir la prueba de hielo.
- **RainFX no instalado**: la lluvia fija (wetFriction en surfaces.ini) es la única reducción → no hay doble penalización (CLI-05 / AC-04) hoy. Si se instala RainFX, exportar con clima «Seco» y dejar que RainFX moje, o repetir la prueba.
- No se tocó ninguna configuración global de CSP.

## Pruebas

| ID | Qué | Pista temporal | Cómo | Qué mirar | Criterio |
|---|---|---|---|---|---|
| F-01 SUP-01 | Frenado del barro (DAMPING 0,12 → 0,02) | `superficies_barro22` o `superficies_barro23` (instaladas en test372/374, física nueva; barro23 e hielo_fisa/b también en zip en `_tmp_e2e\para_drive\`) | Entrar al tramo de barro a ~60 km/h en 4.ª, soltar el acelerador | Cuánto baja la velocidad en 100 m | Frena claramente más que el ripio, pero no «como pared» (antes ≈ 1 g) |
| F-02 HUE-01 | Huellones del barro (surco 9 cm + labio 4 cm, máx. 15 cm) | `superficies_barro22` | Pasar por el barro con un auto de calle, dentro y fuera de las huellas | ¿Toca la panza? ¿Se encaja? ¿Se sienten? | No toca el piso; los huellones se notan al cruzarlos |
| F-03 SUP-09 | Agarre del hielo (FRICTION 0,25) | `hielo_fisa` / `hielo_fisb` (ya instaladas) | Frenar y doblar a 40–60 km/h | ¿Es manejable con cubiertas de calle? | Decidir 0,25 o subirlo (no se elige sin manejar) |
| F-04 SUP-01 | Nieve en el camino (DAMPING 0,04 → 0,004) | pendiente (pista con «Nieve» en la UI simple) | Recta de 300 m | Que no frene como arena | Velocidad final parecida al ripio, agarre bajo |
| F-05 | Charcos (PUDDLE 0,03 → 0,008; POOL 0,12 → 0,02) | `superficies_barro22` | Pasar por pozos con agua | Tirón del volante, frenado | Arrastre leve, no «freno de mano» |

Cuando manejes, alcanza con un comentario por prueba («frena mucho», «toca abajo», «bien»). Lo registro en `docs/coordinacion/REGISTRO_COLA.md` y ajusto.
