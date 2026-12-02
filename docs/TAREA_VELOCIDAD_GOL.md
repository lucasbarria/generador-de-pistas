# Tarea L — Velocidad final en ripio con Gol Power (Claude, 24/11 21:35)

Pedido de Lucas: probando el Gol Power en Río Grande "no levanta tanta velocidad"; el Gol real en esa ruta hace 170–180 km/h. Auto de referencia: `gol_power_n7` (también existe `gol_power_a1erally`).

## Lo que ya sé (Claude, de content/cars/gol_power_n7/data — ojo: el auto carga data.acd, más nuevo que la carpeta data/; si difiere, vale el .acd)
- Motor: ~165 Nm @ 5.300 rpm, ~98 kW a 6.300 (≈123 cv); corte 7.810, cambio automático 6.250.
- Cambios: 5ª 0,730 × final 4,111; rueda 0,289 m → a 6.250 rpm en 5ª = ~227 km/h. **La caja no limita.**
- Aerodinámica: Cd 0,32 × 2 m² (CdA 0,64), rodadura 7 N + 0,01·v² por rueda.
- Cuenta en asfalto plano: tope ≈ 200–205 km/h. **El auto en sí puede pasar 180.** El límite lo pone la pista.

## Sospechosos en la pista (en orden)
1. Relieve de la malla a alta velocidad (huellas 4–7 cm, pozos 6–14 cm, serrucho, ondulación): las ruedas rebotan, pierden contacto y patinan; con ROLLING_RESISTANCE_SLIP=4335 cada ángulo de deriva frena mucho.
2. CSP `_EXT_SURFACE_TYPE=GRAVEL` con modificador LOOSE/FIRM: agrega resistencia de superficie suelta.
3. SIN_HEIGHT/SIN_LENGTH en GRAVEL/LOOSE (vibración que también hace rebotar).
4. DAMPING (hoy 0,002–0,004 en calzada: debería ser casi nada, verificar).
5. Pendiente del tramo y largo real de las rectas (¿hay 1,5 km de recta para llegar a 170?).

## Prueba (sin exportar pistas nuevas; solo copias de surfaces.ini en una pista de prueba ya instalada, sin tocar race.ini/controls.ini personales; correr solo cuando Lucas no esté usando la PC y AC_EN_USO.lock libre)
Gol Power, IA o vuelta grabada, misma recta larga, telemetría velocidad vs distancia y vs tiempo:
- A. Base: pista Río Grande actual tal cual.
- B. Igual con SIN_HEIGHT=0 en calzada.
- C. Igual sin `_EXT_SURFACE_TYPE` (física vanilla).
- D. Malla del camino con relieve × 0,3 (si se puede sin export: si no, dejarlo anotado para cuando Lucas autorice).
- E. Referencia asfalto: una pista de AC con recta larga (p. ej. drag o rectas largas de una pista oficial) para ver la curva del auto sin ripio.
Medir: velocidad máxima alcanzada, tiempo 0→100 y 100→160, velocidad a los 1.000 m de recta.

## Objetivo
En la recta larga de Río Grande, con Gol Power: **170–180 km/h** alcanzables sin que el auto se vuelva inmanejable; aceleración 0→100 parecida a la referencia de asfalto + 10–20 % (ripio). Mantener la sensación de ripio (que se mueva), pero sin "freno invisible".
Entregar `docs/evidence/velocidad_gol/` con CSV, gráfico velocidad-distancia A–E superpuestos y la conclusión de qué causa la pérdida.
