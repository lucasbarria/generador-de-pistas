<!-- Directiva estratégica permanente de Lucas Barria, transmitida por Claude el 2026-11-22 18:51. No editar: agregar enmiendas en un archivo aparte. -->

# OBJETIVO: GENERADOR DE PISTAS DE RALLY DE ALTO REALISMO

## 1. Resultado que buscamos

Una pista generada debe transmitir la sensación de estar conduciendo por un camino real.

No debe parecer:
- Una carretera de ripio colocada sobre un terreno artificial.
- Una superficie plana con vegetación decorativa.
- Un circuito con cunetas simétricas y bordes perfectos.
- Un escenario repetitivo generado mediante patrones evidentes.

Debe presentar:
- Geometría natural y coherente.
- Transiciones orgánicas entre superficies.
- Vegetación regional con distribución realista.
- Terreno irregular y microrelieve.
- Materiales con variaciones naturales.
- Iluminación y atmósfera convincentes.
- Elementos del entorno ubicados con criterio geográfico.

El nivel de detalle debe ser comparable al de las referencias visuales que ya analizamos, sin copiar sus modelos ni texturas protegidas.

## 2. Principio fundamental: fidelidad geográfica antes que decoración

No sacrificar:
- Eje GPS.
- Posición y longitud del camino.
- Alturas y pendientes.
- Peraltes.
- Anchuras.
- Curvatura.
- Posición de elementos reales.

Las mejoras visuales deben respetar la geometría de base.

Diferenciar claramente:
- Geometría real reconstruida.
- Microgeometría visual.
- Decoración ambiental.
- Configuración gráfica del juego.

No modificar la primera categoría para conseguir mejoras cosméticas.

## 3. Arquitectura visual reutilizable

Quiero que investigues y desarrolles un sistema de generación de entorno que pueda adaptarse a diferentes regiones.

No utilizar una única receta de vegetación para todas las pistas.

El generador debe permitir definir perfiles regionales, por ejemplo:
- Estepa patagónica.
- Bosque fueguino.
- Praderas y campos abiertos.
- Zonas montañosas.
- Caminos rurales con vegetación densa.

Para cada perfil debe poder variar:
- Especies o familias visuales.
- Alturas.
- Densidad.
- Distribución.
- Orientación.
- Color.
- Variación entre instancias.
- Distancia de aparición.
- Transiciones entre zonas.

Para Río Grande, priorizar el paisaje real de estepa: coirones, matas, pastos bajos, tierra expuesta, piedras, alambrados y lomadas cuando las evidencias lo justifiquen.

No agregar árboles, montañas, carteles u objetos porque simplemente hagan más atractivo el escenario.

## 4. Camino y terreno

Investigar y mejorar:
- Cunetas asimétricas.
- Bordes irregulares y erosionados.
- Transiciones entre ripio, tierra y pasto.
- Material acumulado en curvas.
- Surcos y huellas.
- Piedras y sectores de desgaste.
- Microrelieve y pequeñas ondulaciones.
- Variaciones de altura y densidad del terreno.

Evitar geometría excesivamente regular, repetitiva o simétrica.

Los efectos visuales deben corresponder a condiciones físicas plausibles y no perjudicar la conducción.

## 5. Vegetación y objetos

Investigar un sistema de vegetación que combine:
- Modelos 3D.
- Instancias eficientes.
- Variaciones de escala y orientación.
- Diferentes niveles de detalle.
- Distribución condicionada por terreno, camino y región.

Evaluar el uso de CSP para pasto 3D y otros recursos gráficos, pero mantener una alternativa razonable para configuraciones sin CSP.

Utilizar exclusivamente assets con licencias compatibles. Registrar procedencia y licencia.

## 6. Materiales e iluminación

Mejorar:
- Ripio.
- Tierra.
- Barro cuando corresponda.
- Pasto.
- Piedras.
- Superficies erosionadas.
- Transiciones entre materiales.
- Sombras.
- Iluminación.
- Paleta de colores.
- Variación de rugosidad y relieve aparente.

Evitar saturación excesiva, sombras artificialmente negras y texturas repetitivas.

No resolver todos los problemas mediante ajustes de color: los materiales tienen que tener una estructura visual convincente.

## 7. Sistema permanente de validación visual

Quiero establecer un benchmark visual reutilizable.

Debe incluir:
- Sectores representativos de la pista.
- Cámaras y posiciones comparables.
- Capturas antes y después.
- Evaluación independiente de cada categoría visual.
- Detección de artefactos.
- Control de rendimiento.
- Comparación de fidelidad geométrica.

Categorías de evaluación:
1. Geometría y relieve.
2. Camino.
3. Bordes y cunetas.
4. Vegetación.
5. Materiales y texturas.
6. Iluminación y atmósfera.
7. Objetos y entorno.
8. Rendimiento.

Cada mejora debe tener criterios de aceptación medibles o verificables.

No aprobar una mejora porque una única captura se vea bien.

## 8. Rendimiento

El objetivo es conseguir alto detalle sin convertir cada pista en un escenario imposible de ejecutar.

Investigar:
- Instanciación.
- LOD.
- Culling.
- Distancias de aparición.
- Texturas optimizadas.
- Reducción de draw calls.
- Generación por sectores.
- Memoria durante exportación.
- Rendimiento en Assetto Corsa.

Mantener calidad visual y rendimiento como objetivos simultáneos.

## 9. Organización del trabajo

Quiero que OpenCode sea responsable de:
- Auditar el estado actual.
- Identificar capacidades existentes.
- Detectar funcionalidades faltantes.
- Priorizar mejoras por impacto visual y reutilización.
- Delegar análisis independientes.
- Implementar cambios.
- Ejecutar pruebas.
- Documentar resultados.
- Mantener un roadmap actualizado.

No repetir auditorías ya realizadas ni reimplementar funcionalidades existentes.

Las tareas OC-V1 a OC-V6 de la auditoría visual anterior deben incorporarse a esta estrategia, conservando sus hallazgos y evitando duplicaciones.

## 10. Orden de prioridades

No interrumpir el diagnóstico actual de `Race terminated` ni la validación funcional de Río Grande Visual V2.

Una vez resuelto ese bloqueo:

1. Estabilizar una referencia visual funcional en Assetto Corsa.
2. Aplicar mejoras de configuración gráfica y materiales de bajo riesgo.
3. Mejorar camino, bordes y cunetas.
4. Desarrollar vegetación y entorno regional.
5. Mejorar terreno y microrelieve.
6. Optimizar rendimiento.
7. Validar la reutilización de las mejoras en otra pista.

No empezar modificaciones simultáneas que dificulten identificar qué cambio produjo cada resultado.

## 11. Resultado esperado de esta tarea

No quiero que OpenCode implemente todo inmediatamente ni que haga cambios masivos sin diagnóstico.

Primero quiero que:
- Lea esta directiva.
- Revise el estado actual del generador.
- Recupere las auditorías y evidencias existentes.
- Identifique qué capacidades ya están implementadas.
- Identifique las brechas reales.
- Presente un roadmap priorizado.
- Proponga hitos y criterios de aceptación.
- Estime tiempos después de evaluar la complejidad real.

Después debe ejecutar el roadmap progresivamente, sin abandonar la prioridad actual de conseguir una pista funcional.

## Restricciones permanentes

- Trabajar exclusivamente en el repositorio principal `C:\Users\Lucas\generador-de-pistas`.
- No acceder al checkout `generador-de-pistas-pbr`, ni siquiera para lectura.
- No regenerar Parque Nacional sin autorización.
- No sobrescribir evidencias, backups ni archivos originales.
- No cambiar de rama, hacer commits o push sin autorización.
- No modificar instalaciones existentes de Assetto Corsa.
- No introducir assets sin licencia verificada.
- No declarar funcionalidades terminadas sin pruebas.

Quiero que este objetivo se convierta en una línea estratégica permanente del proyecto, no en una tarea aislada para embellecer Río Grande.


## Agregado 23/11/2026 10:02 — Dónde se mide la calidad (Lucas)

> "No me interesa cómo se ve en el generador 3D, sino en AC. En el generador tiene que verse bien pero no ideal, para no gastar recursos."
> "Optimizar lo más posible la UI y todo el generador para que sea lo más liviano posible, y lo fuerte venga en el ZIP."

- La calidad visual se juzga **solo en Assetto Corsa** (capturas del pipeline). El visor 3D del generador es vista previa de trabajo: correcta, no realista.
- No se invierte en mejoras que solo afectan al visor. Lo pesado (texturas 2K + detail, GrassFX, coirón, objetos, microrelieve, LOD) se genera **en el export** y va dentro del ZIP.
- Ver `docs/TAREA_UI_LIVIANA.md` (Tarea D).

## Agregado 23/11/2026 20:33 — criterio de aprobación (Lucas)
> "Avisame cuando esté todo y revisamos; no lo des por aprobado hasta que no lo veas como en las fotos que te envié en el Drive; iterá las veces que sean necesarias."

- Nada se presenta a Lucas como listo si, en capturas de AC/RBR comparadas lado a lado con sus fotos (Drive: Río Grande y Parque Nacional; `assets_fuente/fotos_parque_nacional/`, `assets_fuente/fotos_bordes_lucas_20261123/`, `presets/pisos/ripio_rio_grande/fotos_referencia/`), no se ve equivalente: piso (huellas, líneas, variación, sin patrón), bordes/cordón/cunetas, campo/horizonte y objetos.
- Claude itera con OpenCode las veces que haga falta; las métricas automáticas no alcanzan para aprobar. Lucas da la aprobación final manejando.
