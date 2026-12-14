# UX · Informe final de Fase 2 (Etapa B, 10/12/2026)

Detalle técnico por ítem, causa raíz y migración: `UX_PHASE_2_REPORT.md`.

## Alcance verificado contra el backlog
Según el plan de `PRIORITIZED_BACKLOG.md`, la Fase 2 = ítems 3 (UX-003), 6 (UX-007), 9 (UX-013/030), 11 (UX-006) y 22 (`kind:'bank'`). No hay otras tareas de Fase 2 en el backlog. Todas están hechas.

| Ítem | Estado | Validación |
|---|---|---|
| UX-003 precedencia + origen | APROBADO (funcional, automático) | `manual_sobrevive_al_bioma`, `bioma_marca_origen`, `origenes_en_proyecto`, `volver_al_automatico`, aviso de zona en Río Grande |
| UX-007 reset | APROBADO | Prueba C (`apagados_tras_reset` = config), no toca nombre/token/recorrido, «Deshacer el reset» |
| UX-006 cunetas | APROBADO (opción A) | `cunVar` deshabilitado fuera de Río Grande (con motivo), habilitado en Río Grande |
| UX-013/030 accesibilidad | APROBADO (automático) / revisión humana PENDIENTE | cargas de archivo con teclado, 0 botones de ícono sin nombre, `aria-live`, axe-core WCAG 2 A sobre el panel: 0 violaciones |
| `kind:'bank'` | APROBADO | colisión real confirmada en el código; `gbank` + migración probada |

## B.2 Operaciones diferenciadas (ninguna borra en silencio)
| Operación | Qué hace | Qué no toca | Deshacer |
|---|---|---|---|
| Valores por defecto (`resetDefaults`) | Todos los controles al default del config y libera lo manual | Nombre, token, reconstrucción, variante, recorrido | «Deshacer el reset» (30 s) |
| Elegir paisaje (`applyBiome`) | Aplica el paisaje a lo no manual y avisa qué conservó | Valores manuales | Elegir otro paisaje o volver a «Automático» |
| Preset de zona | Ya no pisa la densidad: aviso con dos opciones | Todo lo manual | — |
| Volver al automático (`volverAlAutomatico(id)`) | Un control (o todos, sin id) pierde la marca manual y recalcula según paisaje o default | Los demás valores manuales | — |
| Descartar recuperación | Borra el autoguardado activo y guarda una copia | Archivos `.pista.json`, exportaciones | «Recuperar lo descartado» |
| Borrar todo (recorrido) | Vacía el recorrido | Configuración | «Deshacer punto» |

## B.3 Accesibilidad: lo que se verificó y lo que no
- Verificado automáticamente: labels o nombres accesibles, botones semánticos, cargas de archivo con teclado, foco visible de 2 px (CSS `:focus-visible`), `aria-live` en el log, `role=status` en el recorrido, axe-core WCAG 2 A sobre el panel (0 violaciones).
- No verificado: contraste AA en todos los estados, tamaño táctil de 44 px (va con el diseño móvil de V2), lector de pantalla real y recorrido completo con Tab por una persona. Va a la Etapa E.

## Tests
`node --test`: 135/17, las mismas 17 fallas de la línea base. `ux_tester.py`: 30/30.

**Estado: Fase 2 COMPLETA.** Validación visual en Assetto Corsa: PENDIENTE (Lucas).
