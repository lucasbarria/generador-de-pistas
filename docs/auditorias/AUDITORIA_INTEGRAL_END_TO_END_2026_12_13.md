# AUDITORÍA INTEGRAL END-TO-END — 13/14 DE DICIEMBRE DE 2026

Este documento reúne la auditoría integral pedida el 14/12 a las 00:49. **No repite trabajo ya hecho con evidencia**: cada sección remite al documento donde está el detalle.

Estado del repo: rama `integration/phase-2-final`, HEAD `5c2c885` y siguientes. Tests: **node 410 pass / 0 fail / 5 skip / 6 todo; pytest 95 pass / 2 skip**.

Convención: **[H]** hecho comprobado (test, medición o captura leída) · **[Hip]** hipótesis · **[E]** estimación · **[AC]** requiere Assetto Corsa · **[M]** requiere manejar.

## 1. Estado general
- **[H] Geometría:** 17 escenarios fijos y barrido de 50 semillas con 0 caras invertidas, 0 rajas entre mallas y 0 solapes de costados (67/67 corridas limpias). Las calzadas que se pisan en trazados inválidos ahora generan un aviso.
- **[H] Proyectos:** se guardan con versión y esquema, se validan antes de tocar la interfaz y se recuperan idénticos (E2E del auditor).
- **[H] Exportación:**
  - Preflight automático en tests y sobre KN5 reales de 0,53, 1, 3 y 5 km, todos OK.
  - Duplicados del ZIP y SIDEVIS corregidos.
  - LEEME y licencias armados con lo que realmente se exporta.
- **[H] Seguridad:** XSS al cargar proyectos (SEG-01) e importar bibliotecas (SEG3-01) corregidos; GPX/KML válidos con caracteres especiales; descargas con tiempo límite.
- **[M] Física:** cambios sin validar manejando (barro, huellones, charcos, hielo, nieve).
- **[AC] Visual:** varias mejoras sin captura todavía (nieve UI simple, horizonte de bosque, límite del bosque, saltos nuevos).

## 2. Hallazgos (108)
Detalle en `ESTADO_108_HALLAZGOS.md`, con la tabla individual y la actualización del 14/12.

| Estado | Cantidad |
|---|---|
| Resuelto y validado | 14 |
| Corregido, sin validación completa | 27 |
| Pendiente | 54 |
| Bloqueado por validación externa | 7 |
| Obsoleto | 6 |
| Reproducido sin corregir | 0 |

## 3. Flujo de usuario de punta a punta
**[H]** Probado por el auditor en Chrome headless (`ERRORES_REPRODUCIDOS.md`, sección E2E): importar GPX, KML, GeoJSON y CSV, generar, editar, deshacer/rehacer, guardar, recuperar y exportar ZIP con preflight.

Los 5 errores reproducidos en ese recorrido están corregidos con test, salvo ERR-E2E-05, que es comportamiento buscado.

## 4. Generación 3D
**[H]** Detalle en `RESULTADOS_VALIDADOR_GEOMETRICO.md`:
- GEO-01 (horquillas) y GEO-02 (zigzags) corregidos, con captura en AC.
- GEO-03: desvío del eje R5 de 2,71 a 1,47 m.
- GEO-06: ediciones puntuales en filas de 0,5 m; las pistas guardadas conservan su muestreo.
- GEO-07: formas de salto nuevas, la loma sigue por defecto.
- CDET (detalle del cordón) restaurado.

Pendientes:
- **Zanja del terreno detrás del talud:** hasta 1,5 m con ladera del 25 % y 4,2 m en zigzags. Arreglarlo cambia todas las pistas, así que es decisión de Lucas (D-4).
- **Bombeo apagado:** decisión de diseño.

## 5. Superficies (visual)
- **[H]** Barro marrón grisáceo como IMG_7140 y agua café con leche en canales largos, aprobados por Lucas (test359–368).
  - El pedido genérico de «barro marrón rojizo» **contradice** esa aprobación: no se cambió y queda como decisión de Lucas.
  - El agua no es una lámina plana: sigue el fondo del surco, con ancho irregular y puntas aguzadas.
- **[H]** Transición de calcos entre pisos sin hueco (SUP-07).
  - **[AC]** Reparo visual: vetas blancas del hielo sobre ~3 m de barro.
- **CSP:** detalle en `FASE3_AUDITORIA_VISUAL_SEGURIDAD.md`.
  - Dependen de CSP, que hoy está apagado o ausente en la PC: lluvia dinámica (RainFX), GrassFX, reflejos extra y horizonte de 15 km.
  - Funciona sin CSP el clima grabado en las texturas (seco, húmedo, lluvia).

## 6. Física
Detalle en `AUDITORIA_FISICA_SUPERFICIES_2026_12_14.md`. Todas las superficies (29 base + 20 de bordes) tienen FRICTION, DAMPING y SIN.

**[H] Incoherencias encontradas, sin tocar valores** (requieren manejar):
- Las piedras del cordón frenan con DITCH 0,12, por encima de la escala del 18/11.
- La cuneta húmeda agarra más que la seca.
- En un tramo CLAY, el 43 % es LOOSE.
- El agarre cambia de golpe entre pisos: GRAVEL→ICE −72 %.
- Lo visible del barro queda hasta +12,9 cm sobre lo físico.

**[H] Error de interfaz:** el selector `#surfKey` muestra agarres viejos.

## 7. Vegetación y entorno
Detalle en `FASE3_AUDITORIA_VISUAL_SEGURIDAD.md`.
- **[H] Corregidos (solo proyectos nuevos):** VEG-01 (límite del bosque) y VEG-05 (árboles faltantes junto al camino).
- **Pendientes:**
  - mallines con arbustos;
  - calafate y mata negra en el catálogo, pero nunca se plantan;
  - ñire al azar en lugar de según el ambiente;
  - castor sin diques;
  - biblioteca sin LOD.

## 8. Interfaz
Detalle en `FASE3_UX_CONTROLES.md`.
- **[H]** 281 controles inventariados; 20 no hacen nada y todos están ocultos (decisión D-5).
- **[H]** Corregidos: rangos, guardado de sectores, sincronización al cargar, 28 ayudas y responsive a 380, 390 y 1280 px.
- **Pendiente:** el botón Generar queda lejos en el modo avanzado.

## 9. Seguridad y robustez
**[H]** Detalle en `FASE3_AUDITORIA_VISUAL_SEGURIDAD.md`:
- Corregidos: SEG3-01 a 06 y 09.
- Pendientes de prioridad baja: caché que guarda cualquier respuesta, archivos grandes sin tope y un paso de deshacer vacío al importar alambrados.

## 10. Exportación a Assetto Corsa
**[H]** Detalle en `VALIDACIONES_PENDIENTES_ASSETTO_CORSA.md`:
- Advertencias que no bloquean: texturas de 512×8192 y `far_terreno` de 21 km (por diseño).
- Los nodos AC_START/PIT/HOTLAP van en los KN5 de cada layout: el aviso era falso.

## 11. Rendimiento
**[H]** Medido en la PC (`FASE3_RENDIMIENTO_ESCALABILIDAD.md`):

| Tramo | Exportación | ZIP | KN5 | FPS de captura (mediana / p10) |
|---|---|---|---|---|
| 1 km | 22,8 min | 306 MB | 222 MB | 316 / 196 |
| 3 km | 60,4 min | 655 MB | 475 MB | 310 / 173 |
| 5 km | 93,6 min | 1 004 MB | 732 MB | 292 / 164 |

- **[H] Visor:** 2 km pasan de 2 589 a 152 MB de texturas.
- **[E]** 10 km: unas 3 h de exportación y unos 2 GB de ZIP.
- Cuello de botella principal: la exportación, a ~19 min/km. No está instrumentada por etapa.

## 12. Hallazgo de proceso
**[H]** Mientras se trabajaba aparecieron commits y archivos de la cola que no lanzó este coordinador:
- commits «Pruebas de conducción: pistas en zip» y «Registro: Fase 3»;
- en la PC, el commit «Mision F3 (…)» y `nieve_f04.pista.json`.

Son coherentes con el trabajo, pero indican **otra sesión de Claude trabajando en paralelo sobre el mismo repo y la misma cola**. Hay riesgo de pisarse. Se recomienda que Lucas deje una sola sesión activa.
