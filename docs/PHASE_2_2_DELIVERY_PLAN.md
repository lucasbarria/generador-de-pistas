# Plan de entrega Fase 2.2 — criterios ampliados

Fecha: 2026-11-21. Estado: **en ejecución**. Este documento **amplía** los planes
`PHASE_2_2_EVIDENCE_ARCHITECTURE_PROPOSAL.md` y `PHASE_2_2_P0_IMPLEMENTATION_PLAN.md`;
no los reemplaza ni reinicia las etapas ya cerradas.

## 1. Objetivos finales obligatorios

### Objetivo A — Generador listo para tramos reales nuevos
- Flujo **reutilizable, automatizado y escalable**: un mismo pipeline ingestiona un conjunto
  nuevo de evidencias y produce una reconstrucción inicial.
- Sin soluciones específicas por recorrido: ningún nombre, coordenada, especie ni archivo del
  piloto puede estar codificado en el flujo general.
- Prueba obligatoria de reutilización con un **segundo tramo/conjunto de evidencias
  independiente** usando el mismo flujo, sin cambios ad-hoc.

### Objetivo B — Primer tramo terminado y conducible
- Caso piloto: Parque Nacional.
- Entrega: pista **exportada, instalable y funcional en Assetto Corsa**, probada en el simulador.
- Validación exigida: geometría y continuidad; correspondencia con el GPS; curvas, pendientes y
  anchuras; terreno circundante; vegetación y entorno visual; texturas y materiales; superficie y
  comportamiento de conducción; ausencia de errores críticos de exportación/carga.

### Condición de finalización
Sólo se declarará terminado cuando A y B estén cumplidos. **Si no hay acceso al simulador o
faltan herramientas, no se declarará cumplido el objetivo B**: se informará exactamente qué
falta y se dejará preparado todo lo validable técnicamente.

## 2. Estado al incorporar el complemento

| Etapa | Estado | Resultado |
|---|---|---|
| Auditoría de solo lectura | **Completada** | Sin cambios; SHA-256 del ZIP verificado; 60/60 tests iniciales. |
| P0 — cimientos de trazabilidad | **Completada y verificada** | 69/69 tests; verificación independiente sin hallazgos bloqueantes. |
| P1 — fotos/observaciones y `claim` | **Completada y verificada** | 79/79 tests (7 originales + 3 ambiguos/negativos añadidos); bundle regenerado y verificado en navegador. |
| Inventario de exportación AC | **En ejecución** | Agent `explore` en curso: pipeline, binarios y segundo tramo disponible. |
| P2 — tracks/video | Pendiente | Sin decodificador de video en el entorno; se documentará la limitación. |
| P3 — GeoTIFF/DEM con gating | Pendiente | `suitableForRoadDetail` como restricción dura. |
| P4 — trazación end-to-end | Pendiente | Índice encadenado y auditoría de no-promoción. |
| A1 — pipeline general de ingesta | Pendiente | Herramienta única, parametrizada por evidencia; sin datos del piloto en el código. |
| A2 — exportación instalable | Pendiente | Formato y destino a definir según inventario AC. |
| B1 — piloto instalado y probado | Pendiente | Requiere acceso real a Assetto Corsa. |
| R1 — prueba de reutilización | Pendiente | Segundo conjunto de evidencias independiente. |

## 3. Reglas que permanecen intactas

- No modificar `main`, no hacer push, release, tags ni migraciones.
- No tocar el ZIP original ni borrar evidencia; no unir los dos GPX del piloto; no interpolar el
  hueco de 44,3 min; no tratar velocidades GPS anómalas como datos de diseño.
- No inventar especies, geometría transversal ni alturas a partir de fotos; un track define el eje,
  no la sección de calzada; un DEM insuficiente no produce detalle de calzada.
- Taxonomía exacta `measured|observed|calculated|estimated|procedural|unknown` con `generated`
  como alias legacy; procedencia, confianza y limitaciones sobreviven a guardar/cargar.
- Ninguna afirmación de validación en simulador sin prueba real ejecutada.

## 4. Compuertas de validación

- **V0 — técnica sin simulador (obligatoria y ejecutable aquí):** tests, SHA-256 e integridad,
  continuidad del eje, rangos y finitud de coordenadas/pendientes/anchuras declaradas, roundtrip
  de proyecto, ausencia de promociones prohibidas, estructura del paquete exportado.
- **V1 — carga en simulador:** requiere Assetto Corsa accesible; registrar errores de carga,
  texturas faltantes y superficie asignada.
- **V2 — conducción y fidelidad:** requiere prueba real; registrar geometría, correspondencia GPS,
  curvas/pendientes/anchuras, terreno, vegetación, materiales y comportamiento.

V1 y V2 quedan **explícitamente pendientes** hasta ejecutarse. Un informe V0 no debe redactarse
como validación de simulador.

## 5. Decisiones de integración

- P0 no se reinicia: sus cambios se conservan tal cual, incluida la corrección de la lectura
  única del GeoTIFF añadida tras la verificación.
- P1 se implementa sobre la taxonomía de P0 y no modifica el motor `core.js`/`editor3d.js`.
- El flujo general (A1) se construye como herramienta parametrizada fuera de `src/recon/`, para no
  tocar `build.py` ni el orden de bundle.
- Cualquier exportador a AC (A2) debe derivar del proyecto normalizado, no de un fixture del piloto.
- La prueba R1 usará el mismo pipeline A1 con datos independientes; si no existen en el entorno,
  se reportará la carencia y no se simulará evidencia real.

## 6. Arquitectura web-first (decisión del usuario, 2026-11-22)

**No hay migración a escritorio.** Tauri/Electron quedan como alternativas futuras, pero no se
inicia ninguna migración. La meta es una aplicación **web** rápida, estable, visualmente correcta,
con editor 3D fluido y compartible por enlace, donde cada usuario importa su evidencia, genera,
edita y exporta.

### 6.1 Criterios de la evaluación (etapa W — en paralelo, sin detener A/B)

1. Auditoría de rendimiento y estabilidad del motor 3D actual (`editor3d.js`, `core.js`).
2. Causas concretas de los problemas históricos: demoras, recorrido negro, errores de materiales,
   bloqueos y bugs del editor.
3. Revisión de materiales, texturas, iluminación, shaders, geometría, GPU y memoria.
4. Operaciones pesadas candidatas a Web Workers o ejecución por bloques.
5. Pruebas reproducibles con tramos pequeños, medianos y grandes.
6. Medición de tiempos de carga, generación, edición y consumo de memoria.
7. Compatibilidad entre navegadores y equipos.
8. **No sacrificar calidad visual ni precisión** para mejorar rendimiento artificialmente.

### 6.2 Regla de decisión

Sólo se recomendará una versión de escritorio si se identifican **limitaciones concretas del
navegador** que impidan alcanzar rendimiento, acceso a archivos o procesamiento. Mientras tanto,
la exportación y la carga siguen siendo 100% web (ZIP generado en el navegador, sin backend).

### 6.3 Compatibilidad con los objetivos A/B

Esta evaluación no reemplaza ni retrasa A1 (pipeline general) ni B1 (piloto en AC): se ejecuta en
paralelo con agentes separados. El pipeline A1 sigue siendo web y usa los mismos módulos
`src/recon/*` que la app, sin código específico del piloto.

## 7. Benchmark de realismo visual (objetivo estratégico permanente, 2026-11-22)

El usuario proporcionará una pista de Assetto Corsa como **benchmark técnico de realismo**. Se
usa para identificar qué características técnicas producen ese nivel de calidad y reproducirlas
**con recursos propios** (sin copiar archivos, modelos, texturas ni elementos de terceros).

Documento de seguimiento: `docs/REALISM_BENCHMARK_REPORT.md`.

### 7.1 Dimensiones comparativas (10)

1. Geometría de carretera: curvas, peraltes, pendientes, irregularidades, ancho, transiciones.
2. Terreno: elevaciones, taludes, cunetas, desniveles, transición carretera–entorno.
3. Superficies: texturas, PBR, normales, roughness, displacement, variaciones.
4. Vegetación: especies, modelos, distribución, densidad, escala, variedad, adaptación.
5. Objetos ambientales: rocas, árboles caídos, postes, alambrados, carteles.
6. Iluminación: ambiental, sombras, contraste, exposición, atmósfera, clima.
7. Detalles visuales: desgaste, huellas, suciedad, piedras, vegetación baja.
8. Nivel de detalle: LOD, distancia, geometría, rendimiento.
9. Exportación: KN5, materiales, superficies, configuración AC/CSP.
10. Trazabilidad: medido / observado / calculado / estimado / desconocido.

Para cada dimensión: (1) implementado, (2) implementado sin validar, (3) parcial,
(4) falta, (5) depende de externos, (6) mejorable con procedimientos propios.
**No asumir que funciona porque exista código.**

### 7.2 Criterios verificables (no una captura aislada)

Zonas múltiples; vista desde vehículo, exterior/panorámica, primer plano de materiales,
vegetación cercana, transiciones de terreno; distintas iluminaciones; rendimiento al conducir.
Siempre que sea posible, posiciones/ángulos/condiciones comparables con la referencia.

### 7.3 Condiciones de aceptación (obligatorias)

PN con datos reales y trazabilidad → exportado e instalado en AC → probado conduciendo →
comparación visual multizona con el benchmark → diferencias principales corregidas →
mismo flujo verificado en un segundo tramo independiente. Si falta acceso/recurso, se documenta
como pendiente; **nunca se declara validación no ejecutada**.

### 7.4 Reglas

- Fidelidad geográfica y calidad visual son complementarias: no sacrificar el GPS por apariencia.
- Toda mejora entra al motor/procedimientos generales; prohibidas soluciones sólo para PN.
- Sin migración tecnológica: la app web sigue siendo el objetivo (rápida, estable, compartible).
- El benchmark es referencia técnica, no fuente de assets copiados.

### 7.5 Estado y documentación de seguimiento (2026-11-22)

- `docs/REALISM_CAPABILITY_INVENTORY.md`: inventario de 10 dimensiones × 6 categorías, con
  evidencia por característica. **Conclusión:** ninguna característica de apariencia visual está
  «implementada y validada»; la cat. 1 aparece sólo en trazabilidad y diagnóstico medido.
- `docs/REALISM_BENCHMARK_REPORT.md`: informe principal. La referencia son **15 JPG** (confirmado
  por el usuario; no hay archivo de pista). El acceso a Drive no se reintentará; el procedimiento
  local está preparado en su sección 10.
- Las cinco mejoras preliminares (captura repetible, contrato PBR verificado, continuidad
  carretera–terreno, LOD de vegetación auditable, parámetros trazables) se registran en la sección 4
  del informe. Su prioridad se reordenará tras la comparativa visual.
- Bloqueos activos: V1/V2 de Parque Nacional y comparativa con la referencia (imágenes aún no
  disponibles en local). Ninguno se declara completado.
