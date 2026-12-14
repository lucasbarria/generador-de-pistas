# ROADMAP POST-AUDITORÍA (14/12/2026)

Orden por dependencias reales. Reemplaza las etapas de `ROADMAP_MEJORAS_PRIORIZADO.md` que ya se cerraron (E0, E1 y E2 parcial, E4 y parte de E5).

## Etapa A — Lo que solo Lucas puede destrabar
1. **Manejar F-01 a F-05.** Pistas instaladas; ZIP en el Escritorio, `pistas_para_probar_14-12`. Después se ajustan DAMPING y FRICTION con su devolución.
2. **Tomar las decisiones** de `FASE3_DECISIONES_LUCAS.md`:
   - D-2: GEO-06 en pistas guardadas.
   - D-3: forma de salto por defecto.
   - D-4: zanja del terreno.
   - D-5: controles sin efecto.
   - D-6: agua del barro con clima seco.
   - D-7: dónde está `rio_grande_produccion`.
   - Los 4 TODO de diseño: bombeo, cordón, contratalud y SHAPE_SIZE.
3. **Dejar una sola sesión de Claude activa** sobre el repo y la cola (ver auditoría §12).

## Etapa B — Correcciones seguras pendientes (automáticas)
| # | Tarea | Validación |
|---|---|---|
| B1 | Selector `#surfKey` con los agarres del json (error de interfaz demostrado) | test de que la etiqueta coincide con `SURF[k].mu` |
| B2 | Mallines sin arbustos dentro; ñire según el ambiente (VEG-02/03) | test de distribución + captura |
| B3 | Instrumentar `chrome_export` por etapa (REN-05) | log por etapa en la cola |
| B4 | Pendientes bajos de seguridad: caché y tope de archivos grandes | tests |
| B5 | Captura en AC de V-01..V-03 (nieve UI simple, horizonte de bosque, saltos) | capturas leídas |

## Etapa C — Física, después de manejar
- Revisar los valores con la telemetría de Lucas:
  - DITCH 0,12 en las piedras del cordón;
  - cuneta húmeda contra seca;
  - CLAY/LOOSE;
  - DAMPING 0 del ripio contra 0,002–0,004.
- Transición de agarre entre pisos: evaluar celdas de mezcla (HUE-04) si Lucas siente el corte.
- Alinear lo visible con lo físico en el barro (HUE-02), reduciendo lo visible solo si lo aprueba.

## Etapa D — Rendimiento de tramos largos
- Optimizar la etapa dominante de la exportación una vez medida.
- Medir la VRAM en AC con 3 y 5 km.
- Probar el visor con 10 km en la PC (V-05).
- Ningún cambio de `MAX_KM` hasta exportar 10 km en menos de 2 h.

## Etapa E — Realismo de Tierra del Fuego
- Castor (diques, árboles ahogados), calafate y mata negra plantados, LOD de la biblioteca.
- Turbera como bioma.
- Hidrología estática (TWI) que conecte mallines, barro, charcos e hielo.

## Criterio de aceptación general
- Test que falla antes y pasa después.
- Suite completa sin fallas nuevas.
- Captura leída para lo visual.
- Manejo de Lucas para lo físico.
- Registro en `docs/coordinacion/REGISTRO_COLA.md`.
