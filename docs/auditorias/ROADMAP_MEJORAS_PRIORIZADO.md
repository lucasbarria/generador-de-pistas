# ROADMAP DE MEJORAS PRIORIZADO — GENERADOR DE PISTAS

Fecha: 13/12/2026 · Fuente: [`AUDITORIA_MAESTRA_OPORTUNIDADES_GENERADOR.md`](AUDITORIA_MAESTRA_OPORTUNIDADES_GENERADOR.md) (108 hallazgos; los IDs remiten a ese documento).
Nada de esto está implementado. [AUTO] = se valida sin manejar · [HUMANO] = necesita conducción de Lucas.

## Criterio de orden

1. Primero lo que puede **perder trabajo o engañar** (respaldo, build, exportación silenciosa, XSS).
2. Después lo que **bloquea validar** otras cosas (calibración física, compuerta automática de KN5).
3. Después **defectos visibles** baratos y **rendimiento** que impide usar tramos largos.
4. Al final, **innovación** que agrega realismo sobre una base estable.

---

## 1. Las 10 correcciones más urgentes

| # | ID | Corrección | Por qué urgente | Complejidad | Aceptación |
|---|---|---|---|---|---|
| 1 | SEG-05 | Respaldo: autorizar push de la rama y versionar `rio_grande_produccion.pista.json` y assets aprobados (o LFS) | 94 commits y 28 MB solo en dos máquinas | B | [AUTO] `git status` sin assets aprobados sin seguimiento; ref remota = local |
| 2 | SEG-04 | `build.py` falla (no `null`) si falta un asset incrustado | `index.html` sale sin texturas aprobadas sin avisar | B | [AUTO] build con un asset borrado termina con error; build normal igual byte a byte |
| 3 | AC-01 | Limpiar alias de `TEXDEDUP` antes de `TEXREFS` | Materiales negros en la 2.ª exportación, silencioso | B | [AUTO] test: dos exportaciones seguidas con una textura cambiada → ninguna DDS 4×4 en uso |
| 4 | SEG-01 | Escapar `EDIT_TXT` y validar `edits` al cargar | Un `.pista.json` compartido ejecuta código | B | [AUTO] test con `kind`/campos maliciosos → texto escapado, sin `<script>` en el DOM |
| 5 | REN-01 | Compartir las 4 texturas de detalle del visor entre materiales | Causa probable de la vista 3D en blanco en 10 km | B | [AUTO] `renderer.info.memory.textures` casi constante con 2/5/10 km; la pista de 10 km de Lucas se ve |
| 6 | CLI-01 | «Nieve» en UI simple baja `snowAlt` a un valor por latitud (o 0 en el camino) | El usuario pide nieve y no hay nieve | B | [AUTO] pista TdF con «Nieve» → `SURF` con SNOW en el camino; sin charcos líquidos (CLI-02) |
| 7 | SUP-01 | DAMPING de MUD/SNOW/CLAY/POOL a `parametros_fisicos.json` en la escala calibrada el 18/11 | Barro frena ~1 g; bloquea validar toda la física de barro/nieve | B | [AUTO] valores en json y en surfaces.ini · [HUMANO] recta con telemetría: desaceleración sin acelerar dentro de rango |
| 8 | HUE-01 + HUE-09 | Acotar profundidad física efectiva del barro (perfil × tránsito + labio) y no multiplicar pasadas de curva | Con «Camiones» ~15,5 cm + 7 cm: auto de calle puede tocar | B | [AUTO] test: máx. surco físico + labio ≤ 0,15 m en todo tránsito · [HUMANO] auto de calle no toca piso |
| 9 | AC-02 | Compuerta automática del KN5/ZIP (usar `tools/kn5_auditoria.py` + NaN check SEG-11) en los tests | Hoy todo error de exportación se descubre en la PC | M | [AUTO] test que exporta una pista corta y falla ante NaN, textura faltante, nombres duplicados |
| 10 | UX-03 + UX-04 | La V2 no marca «listo» con resultado viejo; streaming marca «listo» al terminar | Rompe la promesa del semáforo | B | [AUTO] cambiar hielo/rodadas invalida el estado; exportación por streaming termina en «listo» |

## 2. Las 20 mejoras más valiosas

| # | IDs | Mejora | Visual | Func. | Físico | Rend. | Compl. |
|---|---|---|---|---|---|---|---|
| 1 | GEO-11 + PROC-08 | Chequeo de geometría en planta (caras invertidas, solape entre tramos, desvío del eje) + barrido de semillas/geometrías extremas | M | A | M | – | M |
| 2 | GEO-06 | Ediciones puntuales (guardaganado, bache, lomo, salto) en la grilla de 0,5 m | M | A | A | – | M |
| 3 | GEO-01 | Arreglar el pliegue del costado interno en horquillas R ≤ 8 m | A | M | M | – | M |
| 4 | GEO-02 | Recortar el costado cuando otro tramo está cerca (zigzags) | A | M | A | – | M |
| 5 | REN-02 + REN-03 | Recuperación degradada del contexto WebGL y liberar GPU (incl. antes de exportar) | – | A | – | A | M |
| 6 | REN-04 | LOD/culling por distancia en el visor (usar `m.lod`) | – | M | – | A | M |
| 7 | AC-09 + AC-11 + REN-05 | Biblioteca por celdas con LOD y medición real de carga/VRAM/FPS en 1–8 km | – | A | – | A | A |
| 8 | TER-01 | Horizonte coherente con el bioma del tramo (bosque/montaña, no siempre estepa) | A | – | – | – | M |
| 9 | CLI-03 + TER-02 + TER-05 | Humedad del suelo por topografía (TWI + umbría) que alimente charcos, cunetas, pozos y mallines | A | M | M | – | A |
| 10 | CLI-04 | Hielo donde se forma (sombra, bajos, puentes) en lugar de ruido | M | M | A | – | M |
| 11 | CLI-05 = AC-04, AC-03 | Modo de lluvia/hielo «fijo» vs «CSP dinámico» sin doble pérdida de agarre | – | M | A | – | B |
| 12 | SUP-07 | Transición de huellas entre pisos sin corte recto ni hueco de 2 m | A | – | – | – | B |
| 13 | HUE-02 + HUE-03 | Alinear lomos visibles del barro con la física; alejar surcos de 13 cm del borde | M | – | A | – | M |
| 14 | SUP-09 | Decidir FRICTION de ICE (0,25 vs 0,95) con la prueba preparada | – | – | A | – | B |
| 15 | PROC-02 + PROC-04 | Sembrar accesos y sectores de cuneta; tipo de borde según terreno y curva | M | M | – | – | B |
| 16 | SEG-06 + SEG-07 | Ordenar las 17 fallas (6 de entorno → skip/versionar; 11 → decidir regresión o actualizar) y reemplazar tests de regex por comportamiento, de a uno | – | A | – | – | M |
| 17 | UX-05 + UX-06 + UX-09 + SEG-02 | Autoguardado con varias ranuras y aviso de fallo; manejador global de errores; validador puro de proyecto | – | A | – | – | M |
| 18 | SEG-03 | Guardar versión de la app en el proyecto (reproducibilidad) | – | M | – | – | B |
| 19 | AC-05 + SEG-08 + SEG-09 | LEEME y licencias del ZIP que digan la verdad (texturas fotográficas, cuneta −15 %) | – | M | – | – | B |
| 20 | GEO-04 | Volver a poner bombeo corrigiendo antes las normales visuales (dos tonos de test43/45) | B | – | M | – | M |

## 3. Las 10 oportunidades de innovación más interesantes

1. **Modelo hidrológico estático (TWI + umbría + suelo)** — un solo campo de humedad que decide mallines, charcos, barro y hielo con coherencia geográfica (CLI-03, TER-02, TER-05, CLI-04). Es el salto de «decorado» a «paisaje que se explica».
2. **Medida de dificultad del tramo** (PROC-07): radio, visibilidad, crestas, ancho, superficie → índice y gráfico por km; útil para elegir y comparar tramos.
3. **Biblioteca versionada de escenarios de prueba** (PROC-09): pistas chicas fijas (horquilla R5, zigzag 14 m, cresta, cambio de piso) que corren en cada build con captura y métricas.
4. **Preflight completo de exportación** (AC-02 ampliado): tamaños, triángulos de colisión (AC-08), materiales, NaN, superficie por malla, presupuesto de VRAM → informe antes de copiar a AC.
5. **Agarre por celdas que siga lo compactado de todas las pasadas** (HUE-04) más marcas de frenada/derrape fuera del hielo (HUE-05), reutilizando el atlas de clavos.
6. **Acumulación de material desplazado** (HUE-06): cordones que crecen con las pasadas en curvas y frenadas.
7. **Línea de nieve con exposición, ruido y latitud** (TER-04 + SUP-08 histéresis) y límite del bosque aplicado a los árboles (TER-03).
8. **Estados de evolución temporal** (CLI-06): «después de la lluvia» que seque primero las solanas y crestas, no un ×0,7 global.
9. **Medición automática de FPS/VRAM en AC por la cola** (REN-08, AC-11) usando el muestreo de `acpmf_graphics` que ya existe en `fps_muestra.py`.
10. **Exportar la configuración CSP de niebla/visibilidad por pista** (CLI-08) cuando el usuario la eligió en la web, sin tocar la config global de Lucas.

## 4. Lo que NO conviene hacer

- Deformación del barro en tiempo real, parallax/height para huellones, color por vértice o *splatting* en el KN5: AC/CSP no lo soportan o no ganan nada (SUP/HUE).
- Instancing real en el KN5: el formato no lo trae (AC).
- Actualizar three.js r128 ahora, CSP de navegador estricta, cifrar el token de Mapillary en localStorage (SEG).
- Fusionar la V2 en la clásica sin decisión y prueba de Lucas (UX-02).
- Subir más la profundidad visible del barro: ya hay 10 cm de diferencia con la física (HUE-02).
- Calibrar FRICTION/DAMPING absolutos sin manejar; tocar la config global de CSP de Lucas desde el pipeline (AC).
- Generar trazados procedurales para el usuario, ampliar «Paisaje regional» sobre el DEM real (PROC-10/11, TER-08).
- Simulación hidrológica/erosiva completa o clima dinámico propio dentro del KN5 (CLI).
- Subir `MAX_KM` antes de entender por qué falló 20 km (REN-05).
- Borrar de golpe los tests de regex (SEG-07).

---

## 5. Roadmap por etapas

| Etapa | Contenido | Depende de | Riesgo | Beneficio | Cierre verificable |
|---|---|---|---|---|---|
| **E0 — Base segura** (1–2 sesiones) | SEG-05 (requiere autorización de push de Lucas), SEG-04, AC-01, SEG-01, SEG-03 | — | Bajo | No se pierde trabajo; exportación y build confiables | Build falla sin assets; test AC-01 y SEG-01 en verde; ref remota al día |
| **E1 — Compuertas automáticas** (2–3) | AC-02 + SEG-11, SEG-06/07 (orden de fallas), PROC-09 escenarios, GEO-11 + PROC-08 | E0 | Bajo | Cada cambio posterior se valida sin la PC | `node --test` sin fallas «aceptadas por nombre»; preflight KN5 en los tests; barrido de 50 semillas sin caras invertidas detectadas por el chequeo nuevo |
| **E2 — Rendimiento del visor y tramos largos** (2–4) | REN-01, REN-02/03, REN-04, REN-06; medición REN-05/AC-11 en 1–8 km | E1 | Medio | La web anda con tramos reales de Lucas | Pista de 10 km visible; texturas GPU acotadas; informe de memoria por etapa de exportación |
| **E3 — Calibración física con Lucas** (1 sesión de manejo + ajustes) | SUP-01, HUE-01/09, SUP-09, CLI-05=AC-04, AC-03 | E0 (valores en json) | Medio (requiere conducción) | Física de barro/nieve/hielo creíble y sin dobles pérdidas | [HUMANO] protocolo de recta/curva por superficie con telemetría; resultados en REGISTRO_COLA |
| **E4 — Defectos de geometría** (3–4) | GEO-06, GEO-01, GEO-02, GEO-03, GEO-07, GEO-04 (con normales) | E1 (chequeo de planta) | Medio | Pistas sin pliegues ni pasto sobre la calzada | Escenarios E1 en verde; capturas AC de horquilla R5 y zigzag 14 m sin defectos |
| **E5 — Coherencia de clima y superficies** (3–5) | CLI-01/02, TER-01, SUP-07, HUE-02/03, PROC-02/04, CLI-07/10 | E1, E3 | Bajo-medio | Escenas coherentes a primera vista | Capturas AC: nieve en TdF, horizonte de bosque, cambio de piso sin hueco |
| **E6 — Innovación** | Hidrología TWI (innov. 1), dificultad (2), agarre por celdas + frenadas (5), evolución temporal (8), FPS automático (9) | E2–E5 | Medio-alto | Salto de calidad y diferenciación | Criterios por ítem al abrirlo (cada uno con escenario de E1 y, si es físico, prueba [HUMANO]) |
| **Transversal UX** | UX-03/04 (E0–E1), UX-05/06/09 + SEG-02 (E1), UX-07 deshacer único (E5), AC-05/SEG-08/09 textos (E0) | — | Bajo | Confianza del usuario | Tests de estado V2; autoguardado con 3 ranuras; sin `catch {}` vacíos nuevos |

## 6. Criterios de aceptación generales

- Cada tarea cierra con: test automático nuevo o actualizado, `node --test` sin fallas nuevas, y entrada en `docs/coordinacion/REGISTRO_COLA.md`.
- Lo visual en AC se acepta con captura leída (`vistas_*.json`) comparada contra la anterior; nunca se declara física validada por una captura.
- Lo físico se acepta solo con conducción de Lucas y telemetría o comentario explícito.
- No tocar Parque Nacional ni `rio_grande_produccion` (salvo versionarlo en E0), ni `pbr-materiales`; sin push sin autorización.

---

## 7. Recomendación: las próximas cinco tareas

1. **E0 completo: SEG-05 + SEG-04 + AC-01 + SEG-01.** Son cuatro cambios chicos que eliminan los riesgos de perder trabajo, de exportar materiales negros sin aviso y de ejecutar código desde un proyecto compartido. Para SEG-05 hace falta que Lucas autorice el push. Todo se valida sin la PC.
2. **REN-01 (texturas compartidas del visor).** Es la causa más probable del problema que Lucas ya reportó (vista 3D en blanco en 10 km), el arreglo es local al visor y no cambia el KN5. Se mide con `renderer.info.memory` antes y después.
3. **SUP-01 + HUE-01/09 (física de barro coherente antes de manejar).** Pasar el DAMPING a la escala calibrada y acotar la profundidad efectiva del surco. Así, cuando Lucas maneje los huellones de hoy, la prueba mide lo que queremos y no un barro que frena 1 g o un surco de 22 cm.
4. **AC-02 + SEG-11 (compuerta automática del KN5/ZIP).** Convierte en test todo lo que hoy se descubre instalando en la PC. Abarata cada iteración posterior (geometría, superficies, rendimiento).
5. **GEO-11 + PROC-08 + PROC-09 (chequeo de planta y escenarios fijos).** Detecta automáticamente los defectos de horquillas y zigzags (GEO-01/02/03) y deja la base para arreglarlos en E4 sin regresiones.

CLI-01 (nieve en la UI simple) es tan barata que puede ir dentro de la tarea 1 si hay margen.
