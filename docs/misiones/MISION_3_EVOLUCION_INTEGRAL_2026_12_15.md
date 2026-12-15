# MISIÓN MAESTRA DEFINITIVA — EVOLUCIÓN INTEGRAL DEL GENERADOR DE PISTAS DE RALLY

## ALTIMETRÍA + TERRENO + FÍSICA + SUPERFICIES + EFECTOS + EDITOR + UX

**Proyecto:** `lucasbarria/generador-de-pistas`  
**Repositorio local:** `C:/Users/Lucas/generador-de-pistas`  
**Rama obligatoria:** `integration/phase-2-final`  
**Aplicación:** `lucasbarria.github.io/generador-de-pistas/`  
**Fecha:** 15/12/2026  
**Prioridad:** Muy alta  
**Modalidad:** Investigación, desarrollo autónomo, agentes especializados, integración y validación integral.

---

# 1. OBJETIVO GENERAL

Quiero realizar una evolución importante del generador de pistas de rally para Assetto Corsa.

El objetivo es conseguir un generador capaz de producir pistas con:

- Altimetrías fieles al terreno real.
- Pendientes, lomadas y cambios de rasante naturales.
- Terrenos tridimensionales convincentes.
- Carreteras correctamente integradas con el terreno.
- Barro con comportamiento físico realista.
- Charcos que reaccionen al paso del vehículo.
- Salpicaduras laterales y sonidos.
- Huellones configurables y editables manualmente.
- Hielo con física ajustable.
- Materiales y superficies más realistas.
- Controles de configuración desde el generador.
- Exportaciones estables y compatibles con Assetto Corsa.

No quiero acumular funcionalidades aisladas.

Quiero un único generador mejorado, en el que todos los sistemas funcionen conjuntamente.

**La prioridad absoluta es mejorar la calidad real de los circuitos tanto visualmente como durante la conducción.**

No quiero soluciones que solamente cambien colores, agreguen controles decorativos o modifiquen parámetros sin demostrar sus efectos.

---

# 2. AUTONOMÍA TOTAL — NO DETENERSE HASTA COMPLETAR LA MISIÓN

Esta es una instrucción fundamental y tiene prioridad sobre cualquier instrucción anterior.

El agente principal debe trabajar autónomamente de principio a fin.

No necesito aprobar cada etapa.

No necesito validar manualmente cada modificación.

No necesito autorizar decisiones técnicas rutinarias.

No quiero que el agente detenga el trabajo después de una auditoría, un prototipo o una primera implementación.

El agente principal tiene autonomía para:

- Investigar.
- Diseñar soluciones.
- Modificar código.
- Crear módulos.
- Refactorizar cuando sea necesario.
- Corregir errores.
- Descargar datasets gratuitos.
- Implementar funcionalidades.
- Crear herramientas.
- Modificar la interfaz.
- Coordinar agentes.
- Resolver incompatibilidades.
- Ejecutar pruebas.
- Corregir regresiones.
- Optimizar rendimiento.
- Crear commits locales.
- Repetir ciclos de validación.

Si encuentra un problema, debe investigarlo y resolverlo.

Si una fuente de datos no está disponible, debe buscar otra.

Si una librería no funciona, debe investigar alternativas.

Si una implementación produce regresiones, debe corregirlas.

Si existen tareas bloqueadas por dependencias, debe continuar con otras tareas independientes.

**No finalizar la misión mientras existan tareas pendientes que puedan resolverse autónomamente y de forma segura.**

No confundir autonomía con ignorar las limitaciones técnicas o inventar resultados.

---

# 3. ORGANIZACIÓN MEDIANTE AGENTES ESPECIALIZADOS

Utilizar agentes cuando estén disponibles y realmente aporten valor.

El agente principal será el arquitecto, coordinador, integrador y responsable de la misión.

## AGENTE PRINCIPAL — ORQUESTADOR

Responsabilidades:

- Auditar la arquitectura.
- Dividir el trabajo.
- Asignar tareas.
- Coordinar dependencias.
- Revisar los resultados de cada agente.
- Evitar conflictos.
- Integrar las mejoras.
- Ejecutar validaciones finales.
- Mantener la documentación.
- Garantizar que todos los sistemas funcionen conjuntamente.

No aceptar automáticamente resultados de agentes sin revisar código, pruebas y evidencias.

## AGENTE 1 — GEODESIA Y ALTIMETRÍA

Responsabilidades:

- Investigar fuentes gratuitas de elevación.
- Analizar datos del IGN argentino.
- Investigar Copernicus GLO-30 y GLO-90.
- Investigar NASADEM, SRTM, FABDEM y OpenTopography.
- Investigar datos públicos de Tierra del Fuego.
- Comparar resoluciones y precisión.
- Evaluar disponibilidad de modelos de 5 m y 0,5 m.
- Mejorar el motor de elevación.
- Comparar perfiles longitudinales.
- Detectar problemas de datum, interpolación y coordenadas.

## AGENTE 2 — FÍSICA Y SUPERFICIES

Responsabilidades:

- Auditar las superficies existentes.
- Mejorar el comportamiento del barro.
- Ajustar agarre y resistencia al avance.
- Mejorar la física del hielo.
- Investigar la interacción entre neumáticos y agua.
- Mantener el comportamiento de las superficies que ya funcionan.

## AGENTE 3 — EFECTOS VISUALES, PARTÍCULAS Y AUDIO

Responsabilidades:

- Mejorar el aspecto tridimensional del barro.
- Mejorar charcos y acumulaciones de agua.
- Implementar salpicaduras laterales.
- Investigar partículas.
- Investigar sonidos.
- Mejorar materiales, normales, roughness y reflejos.
- Verificar compatibilidad con CSP y RainFX.

## AGENTE 4 — UX, EDITOR Y VALIDACIÓN

Responsabilidades:

- Auditar los controles actuales.
- Diseñar la configuración de superficies.
- Implementar edición manual de huellones.
- Incorporar controles de hielo y barro.
- Verificar conexión real entre interfaz y motor.
- Probar persistencia.
- Ejecutar pruebas de regresión.

## REGLAS DE COORDINACIÓN

1. Las investigaciones pueden realizarse en paralelo.
2. Antes de modificar archivos, identificar qué módulos necesita tocar cada agente.
3. No permitir que dos agentes modifiquen simultáneamente los mismos archivos.
4. Utilizar worktrees independientes si están disponibles y son seguros.
5. El agente principal revisará todos los cambios antes de integrarlos.
6. No duplicar funcionalidades existentes.
7. No crear sistemas alternativos innecesarios.
8. Redistribuir tareas cuando un agente termine.
9. Mantener a los agentes trabajando mientras existan tareas pendientes.
10. Si no hay agentes disponibles, ejecutar las mismas tareas secuencialmente.

No sacrificar estabilidad por paralelismo.

---

# 4. FASE A — AUDITORÍA INTEGRAL DEL PROYECTO

Antes de modificar código:

1. Confirmar repositorio y rama.
2. Registrar HEAD y estado de Git.
3. Inventariar archivos modificados.
4. Revisar commits recientes.
5. Ejecutar la suite de tests existente.
6. Revisar evidencias anteriores.
7. Identificar los sistemas existentes.
8. Determinar qué funcionalidades están completas y cuáles no.

Inspeccionar especialmente:

- Importación GPX, KML, GeoJSON y otros formatos.
- Importación GeoTIFF.
- Sistemas de coordenadas.
- Motor de elevación.
- Generación de terreno.
- Geometría de carretera.
- Cunetas y banquinas.
- Materiales PBR.
- Física de superficies.
- Barro, hielo y agua.
- Huellones.
- RainFX y CSP.
- Partículas y audio.
- Exportación para Assetto Corsa.
- Interfaz y controles.

Revisar los antecedentes de optimización, deduplicación, materiales y superficies.

No reimplementar funcionalidades que ya estén correctamente resueltas.

---

# 5. FASE B — MOTOR DE ALTIMETRÍA GEOGRÁFICA

## 5.1 Objetivo

Mejorar sustancialmente las altimetrías.

Necesitamos mejorar:

- Pendientes reales.
- Cambios de rasante.
- Lomadas.
- Bajadas y subidas.
- Ondulaciones.
- Desniveles laterales.
- Integración entre carretera y terreno.

Investigar cómo conseguir resultados comparables o superiores a Worldlaps utilizando fuentes gratuitas.

No comprar GPS profesional, equipos RTK, drones, LiDAR ni software comercial.

No confundir interpolar más puntos con mejorar la precisión de los datos originales.

## 5.2 Fuentes geográficas

Investigar exhaustivamente:

### IGN Argentina

- MDE-Ar v2.1.
- MDE de 30 m.
- Modelos de 5 m.
- Modelos de 0,5 m.
- MDT y MDE aerofotogramétricos.
- Servicios WMS/WCS.
- GeoTIFF.
- Cobertura.
- Licencias.
- Datum vertical.
- Precisión publicada.
- Método y fecha de adquisición.

Referencia:
https://www.ign.gob.ar/NuestrasActividades/Geodesia/ModeloDigitalElevaciones

### Copernicus

- GLO-30.
- GLO-90.
- Cobertura.
- Resolución.
- Precisión.
- Limitaciones por vegetación y edificios.
- Datum vertical.

Referencia:
https://dataspace.copernicus.eu/

### NASA / USGS

- SRTM.
- NASADEM.
- ASTER GDEM.
- Otras fuentes gratuitas.

Referencia:
https://earthexplorer.usgs.gov/

### Otras fuentes

- OpenTopography.
- FABDEM.
- ALOS World 3D.
- Datos públicos provinciales.
- IDE Tierra del Fuego.
- LiDAR público, si existe.

Distinguir siempre:

- Resolución espacial.
- Precisión vertical.
- Exactitud horizontal.
- Calidad.
- Tipo de superficie representada.

No asumir que mayor resolución nominal significa mayor precisión.

## 5.3 Zonas prioritarias

Investigar:

1. Río Grande.
2. Tolhuin.
3. Aguas Blancas.
4. Corredores de rally de Tierra del Fuego.

Utilizar GPX y datasets existentes.

No inventar coordenadas ni recorridos.

Determinar qué fuentes tienen cobertura real en cada zona.

## 5.4 Comparación experimental

Seleccionar un circuito existente, preferentemente Río Grande.

No utilizar Parque Nacional.

Comparar los mismos puntos GPX utilizando:

1. Fuente actual GLO-90.
2. Copernicus GLO-30.
3. IGN MDE-Ar 30 m.
4. IGN 5 m, si existe.
5. IGN 0,5 m, si existe.
6. FABDEM u otra alternativa validada.

Medir:

- Altura mínima y máxima.
- Desnivel positivo y negativo.
- Pendiente máxima y media.
- Variación de pendiente.
- Cambios de rasante.
- Suavidad.
- Diferencias entre fuentes.
- Muestras válidas.
- Resolución efectiva.

Generar perfiles longitudinales comparativos.

Identificar saltos artificiales, errores de datum, datos faltantes y posibles errores por vegetación.

No declarar una fuente superior únicamente porque produce un perfil más detallado.

## 5.5 Motor multicapa

Si la investigación demuestra una mejora, implementar selección inteligente.

Orden de preferencia:

1. MDT IGN de alta resolución.
2. MDE IGN de alta resolución.
3. IGN MDE-Ar 30 m.
4. Copernicus GLO-30.
5. FABDEM u otra fuente validada.
6. GLO-90 como alternativa final.

Implementar:

- Detección automática de cobertura.
- Selección de fuente según calidad.
- Selección manual.
- Lectura GeoTIFF.
- Manejo de NoData.
- Conversión correcta de coordenadas.
- Gestión de datums verticales.
- Interpolación.
- Detección de anomalías.
- Registro de procedencia.
- Resolución original.
- Estimación de incertidumbre.

No mezclar alturas de diferentes datums sin transformación adecuada.

No interpolar datos faltantes sin registrar incertidumbre.

No promediar indiscriminadamente modelos de diferente resolución.

## 5.6 Separación carretera y terreno

Diferenciar:

A. Elevación del terreno.

B. Elevación de carretera.

C. Geometría de rodamiento.

D. Geometría lateral de banquinas, cunetas y taludes.

Investigar cómo reconstruir:

- Carreteras en cortes de montaña.
- Carreteras sobre terraplenes.
- Carreteras sobre terreno natural.
- Laderas.
- Pendientes transversales.

Muestrear el terreno a ambos lados del GPX.

No utilizar únicamente la altura central de la ruta para construir todo el terreno circundante.

No inventar desniveles sin información suficiente.

## 5.7 Reconstrucción del perfil longitudinal

Mejorar:

- Muestreo GPX.
- Interpolación.
- Detección de anomalías.
- Identificación de saltos.
- Suavizado controlado.
- Conservación de cambios de rasante.

No eliminar lomadas, ondulaciones ni pendientes reales mediante filtros agresivos.

El suavizado debe ser configurable y justificable según la calidad de los datos.

## 5.8 Interfaz de altimetría

Investigar cómo mostrar:

- Fuente seleccionada.
- Resolución detectada.
- Cobertura.
- Calidad.
- Incertidumbre.
- Perfil altimétrico.
- Selección automática o manual.

Nunca presentar datos estimados como mediciones precisas.

---

# 6. FASE C — FÍSICA Y REALISMO DE SUPERFICIES

## 6.1 BARRO — PRIORIDAD MÁXIMA

Observación de conducción:

Actualmente, al ingresar al barro, el auto prácticamente no pierde velocidad.

Además, tiene demasiado agarre y visualmente sigue pareciendo plano.

Quiero:

- Mayor resistencia al avance.
- Pérdida de velocidad perceptible.
- Menor agarre que el ripio.
- Sensación de superficie pesada y húmeda.
- Resistencia progresiva según profundidad.
- Variantes de barro superficial y profundo cuando sean técnicamente viables.

No quiero que el auto se detenga artificialmente.

Investigar los mecanismos reales de Assetto Corsa para simular resistencia a la rodadura y comportamiento de neumáticos.

No inventar parámetros de física que el simulador no interprete.

El auto debe sentir que atraviesa barro y no una superficie de ripio normal.

## 6.2 BARRO — REALISMO VISUAL

Mejorar:

- Relieve.
- Surcos irregulares.
- Hundimientos.
- Bordes naturales.
- Acumulaciones de agua.
- Diferencias de humedad.
- Variaciones de color.
- Normal maps.
- Roughness.
- Transiciones entre barro, ripio, huellones y charcos.

Evitar patrones repetitivos y superficies uniformes.

No resolver el problema solamente oscureciendo texturas.

## 6.3 CHARCOS — INTERACCIÓN REAL

Actualmente pasar por los charcos casi no se nota.

Quiero una interacción perceptible.

### Salpicaduras

- Agua expulsada hacia ambos costados.
- Partículas cerca de las ruedas.
- Dirección y dispersión naturales.
- Intensidad dependiente de velocidad y profundidad.
- Duración y desaparición naturales.

### Sonido

- Sonido característico de neumáticos atravesando agua.
- Activación al entrar en contacto.
- Variación según profundidad cuando sea posible.
- Evitar reproducción constante fuera del charco.
- Evitar sonidos artificiales o repetitivos.

### Física

- Evaluar reducción temporal de agarre.
- Diferenciar agua superficial de charcos profundos.
- Evitar comportamientos exagerados.

### Visual

- Mejorar profundidad.
- Reflejos.
- Bordes.
- Material.
- Integración con barro.
- Acumulación de agua en depresiones.

Investigar las posibilidades reales de CSP, RainFX, partículas y audio de Assetto Corsa.

Separar claramente efectos visuales y físicos.

## 6.4 HUELLLONES Y HUELLAS DEL VEHÍCULO

El resultado actual de huellones me parece bueno.

No quiero perderlo ni empeorarlo.

Quiero que el generador permita crearlos y modificarlos manualmente.

Incorporar:

- Generación automática activable.
- Creación manual.
- Modificación de huellones existentes.
- Ancho.
- Profundidad.
- Separación.
- Intensidad.
- Longitud.
- Ubicación.
- Eliminación individual.
- Restablecimiento de configuración automática.

Si es viable, permitir seleccionar sectores específicos de la carretera.

No exigir edición de JSON ni código.

La configuración automática actual debe conservarse como predeterminada.

## 6.5 HIELO

El hielo funciona bien.

Mi observación es que debería tener un poquito más de agarre, sin perder su comportamiento característico.

Implementar un incremento pequeño y medible.

Incorporar:

- Control de agarre.
- Valor recomendado.
- Valor numérico.
- Restablecimiento.

No transformar el hielo en una superficie similar al ripio.

Validar mediante comparación de parámetros y pruebas.

---

# 7. FASE D — CONFIGURACIÓN DE SUPERFICIES EN EL GENERADOR

Revisar la interfaz actual y agregar una sección de configuración funcional.

## BARRO

- Agarre.
- Resistencia al avance.
- Profundidad.
- Humedad.
- Intensidad del relieve.

## CHARCOS

- Distribución.
- Profundidad.
- Intensidad de salpicaduras.
- Sonido.
- Influencia sobre el agarre.

## HUELLONES

- Generación automática.
- Edición manual.
- Ancho.
- Profundidad.
- Separación.
- Intensidad.

## HIELO

- Agarre.
- Restablecer valor recomendado.

## ALTIMETRÍA

- Selección automática de fuente.
- Selección manual.
- Resolución detectada.
- Calidad.
- Incertidumbre.
- Perfil previo a la generación.

### Requisitos generales

- Controles visuales.
- Valores numéricos.
- Descripciones comprensibles.
- Valores predeterminados.
- Restablecimiento.
- Persistencia.
- Compatibilidad con exportación.

No agregar controles decorativos.

Cada control debe estar conectado realmente al motor correspondiente.

No implementar un rediseño general de UX innecesario.

---

# 8. INTEGRACIÓN ENTRE LOS MOTORES

La altimetría, el terreno y las superficies no deben funcionar como sistemas aislados.

Investigar cómo integrar:

- Geometría del terreno.
- Carretera.
- Cunetas.
- Banquinas.
- Huellones.
- Barro.
- Charcos.
- Hielo.

La elevación debe proporcionar la base geométrica.

Las superficies deben respetar esa geometría.

Los charcos deben ubicarse en depresiones o zonas configuradas para acumular agua.

Los huellones deben seguir la superficie de rodamiento.

El barro debe conservar sus características en pendientes, depresiones y transiciones.

No crear un segundo sistema de terreno si el existente puede ampliarse correctamente.

Evitar interferencias con materiales, vegetación, iluminación y otras funcionalidades que no forman parte de esta misión.

---

# 9. VALIDACIÓN INTEGRAL

No considerar terminada una funcionalidad únicamente porque existe código para ella.

Diferenciar:

1. Verificado por inspección de código.
2. Verificado mediante tests.
3. Verificado mediante generación.
4. Verificado mediante exportación.
5. Verificado visualmente en Assetto Corsa.
6. Verificado mediante conducción real.

## ALTIMERÍA

- Comparación de fuentes.
- Perfiles longitudinales.
- Pendientes.
- Cambios de rasante.
- Terreno lateral.
- Ausencia de saltos artificiales.
- Continuidad geométrica.

## FÍSICA

- Entrada en barro.
- Pérdida de velocidad.
- Agarre comparativo.
- Transición ripio/barro.
- Hielo.
- Charcos.

## VISUAL Y AUDIO

- Relieve del barro.
- Profundidad de charcos.
- Salpicaduras.
- Sonidos.
- Transiciones.
- Materiales.

## INTERFAZ

- Crear huellones.
- Editarlos.
- Modificar agarre.
- Modificar barro.
- Restablecer configuraciones.
- Guardar.
- Volver a cargar.
- Exportar.

Si no es posible conducir automáticamente en Assetto Corsa, completar todas las verificaciones técnicas posibles y dejar evidencia de las limitaciones de validación física.

No afirmar que se realizaron pruebas de conducción que no se ejecutaron.

No detener el resto de la misión por esta limitación.

---

# 10. OPTIMIZACIÓN Y RECURSOS

Priorizar soluciones gratuitas.

No comprar GPS profesional, RTK, drones, LiDAR ni software comercial.

No incorporar dependencias pesadas sin justificar su necesidad.

Optimizar:

- Tiempo de generación.
- Consumo de RAM.
- Tamaño de exportaciones.
- Texturas.
- Geometría.
- Caché de datasets.
- Procesamiento de elevación.

Mantener las optimizaciones anteriores que hayan demostrado mejoras.

No sacrificar calidad visual ni física por reducir tiempos sin comparación objetiva.

---

# 11. SEGURIDAD Y PROTECCIÓN DEL PROYECTO

Trabajar exclusivamente en:

`integration/phase-2-final`

Protecciones obligatorias:

- No modificar ramas PBR (`-pbr`, `pbr-materiales`).
- No sobrescribir backups.
- No eliminar evidencias históricas.
- No reemplazar datasets originales.
- No modificar archivos ajenos a la misión.
- No generar ni exportar Parque Nacional.
- No ejecutar pruebas destructivas.
- No modificar configuraciones globales innecesariamente.
- No apagar la PC.
- No suspenderla.
- No reiniciarla.
- No cerrar procesos necesarios.

No realizar:

- Push.
- Merge.
- Releases.
- Publicaciones.

Se permiten commits locales descriptivos cuando los cambios estén validados.

Si una operación es riesgosa o irreversible, buscar una alternativa segura.

No esperar autorización para continuar con otras tareas.

La protección del proyecto tiene prioridad sobre cualquier objetivo de finalización.

---

# 12. CICLO DE TRABAJO AUTÓNOMO CONTINUO

Repetir el siguiente ciclo hasta completar todos los objetivos:

1. Revisar tareas pendientes.
2. Identificar dependencias.
3. Asignar trabajo a agentes.
4. Investigar.
5. Implementar.
6. Ejecutar pruebas.
7. Analizar resultados.
8. Corregir errores.
9. Integrar.
10. Verificar regresiones.
11. Actualizar documentación.
12. Continuar con la siguiente tarea.

No detenerse después de una primera implementación.

No detenerse cuando pasen únicamente los tests básicos.

No detenerse cuando se hayan creado los controles de interfaz si todavía no están conectados al motor.

No detenerse cuando se haya implementado la física si todavía falta validar la exportación.

No detenerse cuando se haya completado una parte de la misión.

Si una tarea está bloqueada, continuar con las demás.

Mantener actualizado un archivo `MISSION_STATUS.md` con:

- Tareas completadas.
- Tareas en progreso.
- Tareas pendientes.
- Dependencias.
- Resultados.
- Agentes responsables.
- Bloqueos técnicos.
- Próximos pasos.

Este archivo sirve para mantener la continuidad del trabajo, no para declarar terminada la misión.

---

# 13. CRITERIOS DE ACEPTACIÓN

| Área | Resultado requerido |
|---|---|
| Altimetría | Mejor perfil longitudinal con evidencia |
| Fuentes | Comparación de datos gratuitos |
| Pendientes | Cambios de rasante conservados |
| Terreno | Mejor integración carretera-terreno |
| Barro físico | Mayor resistencia y menor agarre |
| Barro visual | Más profundidad y relieve |
| Charcos | Interacción perceptible |
| Partículas | Salpicaduras laterales funcionales |
| Audio | Sonido al atravesar agua |
| Huellones | Editor manual funcional |
| Hielo | Incremento leve de agarre |
| Interfaz | Controles conectados al motor |
| Persistencia | Configuraciones conservadas |
| Exportación | Parámetros respetados |
| Estabilidad | Sin regresiones |

No aceptar una mejora basada solamente en cambios de valores sin demostrar sus efectos.

---

# 14. ENTREGABLES OBLIGATORIOS

Crear una carpeta de evidencias específica para esta misión.

## ALTIMETRÍA

- `ALTIMETRIA_AUDITORIA_INICIAL.md`
- `ALTIMETRIA_FUENTES_GEOGRAFICAS.md`
- `ALTIMETRIA_COBERTURA_TIERRA_DEL_FUEGO.md`
- `ALTIMETRIA_COMPARACION_FUENTES.md`
- `ALTIMETRIA_METRICAS.json`
- Perfiles comparativos.
- Evidencia visual 3D.

## SUPERFICIES

- `SUPERFICIES_AUDITORIA.md`
- `BARRO_FISICA_COMPARATIVA.md`
- `CHARCOS_PARTICULAS_AUDIO.md`
- `HUELLONES_EDITOR.md`
- `HIELO_FISICA.md`

## INTEGRACIÓN

- `UX_CONFIGURACION_SUPERFICIES.md`
- `INTEGRACION_MOTORES.md`
- `TEST_REPORT.md`
- `REGRESIONES.md`
- `MISSION_STATUS.md`
- `INFORME_FINAL.md`

El informe final debe incluir:

1. Estado inicial.
2. Problemas encontrados.
3. Investigación realizada.
4. Cambios implementados.
5. Archivos modificados.
6. Agentes utilizados y contribuciones.
7. Tests ejecutados.
8. Resultados comparativos.
9. Evidencias.
10. Commits locales.
11. Limitaciones técnicas.
12. Funcionalidades pendientes.
13. Pruebas que no pudieron ejecutarse automáticamente.

No inventar métricas, resultados ni pruebas.

---

# 15. CRITERIO FINAL DE TERMINACIÓN

La misión solamente se considera terminada cuando se hayan completado todos los objetivos técnicamente realizables y seguros.

Deben estar:

- Investigadas las fuentes geográficas.
- Comparados los datasets.
- Mejorado el motor de altimetría cuando exista evidencia suficiente.
- Integradas las mejoras del terreno.
- Mejorada la física del barro.
- Mejorado el aspecto visual del barro.
- Implementada la interacción de los charcos.
- Implementadas las salpicaduras cuando sean técnicamente viables.
- Implementado el sonido cuando sea técnicamente viable.
- Implementado el editor de huellones.
- Optimizado y configurado el agarre del hielo.
- Conectados todos los controles.
- Verificada la persistencia.
- Verificada la exportación.
- Ejecutados los tests.
- Corregidas las regresiones.
- Completada la documentación.

Cuando una prueba requiera necesariamente conducción humana, completar todas las verificaciones técnicas posibles y registrar exactamente qué quedó pendiente de esa prueba.

No inventar resultados para cumplir artificialmente los criterios.

No abandonar funcionalidades a medio implementar si existe una alternativa segura.

Si una funcionalidad resulta técnicamente imposible, documentar la investigación, las alternativas probadas y la razón concreta de la limitación.

**No utilizar una limitación de una funcionalidad como excusa para abandonar el resto de la misión.**

---

# 16. INSTRUCCIÓN FINAL — COMENZAR Y CONTINUAR HASTA TERMINAR

Quiero que esta misión sea una evolución importante del generador.

No busco acumular funcionalidades sin conexión.

Quiero que el sistema genere pistas de rally cada vez más realistas.

La altimetría debe representar mejor el terreno real.

El barro debe sentirse como barro.

Los charcos deben sentirse como agua.

Los huellones deben poder personalizarse.

El hielo debe conservar su comportamiento y permitir ajustes.

El usuario debe poder configurar las superficies desde el generador sin modificar código.

Trabajar con criterio de ingeniería:

- Investigar antes de implementar.
- Medir antes de modificar.
- Comparar antes de elegir.
- Probar antes de integrar.
- Validar antes de declarar terminado.

El agente principal es responsable de que todas las áreas funcionen conjuntamente.

**INICIAR AHORA:**

1. Auditar el repositorio.
2. Confirmar la rama y proteger el estado inicial.
3. Identificar los agentes disponibles.
4. Distribuir las investigaciones.
5. Crear el plan de integración.
6. Comenzar las tareas autónomas.
7. Mantener el trabajo activo.
8. Resolver los problemas encontrados.
9. Continuar hasta completar la misión.
10. Entregar el informe final únicamente cuando se hayan completado todos los objetivos.

No solicitar validaciones intermedias ni autorizaciones rutinarias.

No hacer push, merge ni publicar versiones.

No apagar, reiniciar, suspender ni cerrar la PC.

**LA MISIÓN NO TERMINA POR HABER AGOTADO UNA PRIMERA TANDA DE TRABAJO. TERMINA CUANDO EL GENERADOR ESTÁ MEJORADO, INTEGRADO, PROBADO Y DOCUMENTADO.**