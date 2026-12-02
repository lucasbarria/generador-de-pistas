# Tarea E — Estructuras viales editables (puentes, alcantarillas, guardaganados, tranqueras)

Pedido de Lucas (23/11/2026 12:45):
> "Dentro del generador quiero que se puedan agregar objetos, ejemplo, un puente. El generador actual no distingue entre puente por arroyo, alcantarilla por hilo de río, guardaganado, tranquera; eso debería poder ponerlo yo. Las tranqueras van con alambre hasta los costados, el guardaganado igual; todos pueden tener entradas y salidas con desnivel, también pueden estar en curva o desalineados con el camino. Me gustaría que el generador genere el tramo con los desniveles y yo pueda darle más detalle. También los puentes; ya pasé varias fotos con puentes y medidas."

Coordinador: OpenCode. Auditor: Claude. Restricciones de siempre. Rige la directiva: **calidad en AC, generador liviano** (en el visor, proxies simples; modelos completos solo en el ZIP).

## Estado actual (lo que ya existe)
- Puentes automáticos donde OSM marca puente o el camino cruza un río: siempre de hormigón con guardarraíl, rampas globales (sin desnivel/suave/empinada/muy empinada).
- Alcantarillas automáticas en arroyos chicos: el camino pasa a nivel, sin estructura visible.
- No existen guardaganados ni tranqueras como objetos; los alambrados no se conectan a nada.
- Nada de esto se puede colocar, mover ni ajustar a mano.

## Objetivo
Cada estructura es un **objeto del proyecto** que el usuario puede agregar, mover y ajustar, y que el generador usa para **modificar la geometría del camino** (desniveles, angostamientos, superficie) y para colocar el modelo en el ZIP.

## E1 — Tipos y parámetros

| Tipo | Variantes | Parámetros principales |
|---|---|---|
| **Puente** | hormigón con guardarraíl, madera, metálico tipo Bailey, alcantarilla-puente de cajón | largo, ancho de calzada (puede ser más angosto que el camino), altura del tablero sobre el cauce, baranda (tipo/alto/ninguna), pilas (cantidad), estribos, juntas de dilatación (golpe en la física) |
| **Alcantarilla** | caño simple, caño doble, cajón de hormigón | diámetro/alto, largo, cabezales visibles sí/no, **lomo** sobre el caño (alto, largo), hundimiento a la salida |
| **Guardaganado** | rejilla de caños o rieles | ancho, largo, separación y alto de los caños (vibración real en la malla de física), fosa debajo, postes laterales, **alambrado conectado a los dos lados**, cartel opcional |
| **Tranquera** | abierta / con paso lateral / con guardaganado al lado | ancho, postes esquineros y puntales, hoja (posición abierta), **alambrado conectado a los dos lados**, cartel de estancia opcional |

Comunes a todos:
- **Posición** sobre el camino (progresiva en m) y lado.
- **Entrada y salida independientes:** desnivel (+/− m), largo de la rampa, forma (lineal, suave, escalón).
- **Ángulo respecto al camino** (desalineado, p. ej. el puente cruza recto y el camino entra en diagonal).
- **En curva:** la estructura sigue la curva o es recta y el camino se acomoda (con transición).
- **Angostamiento:** el camino se angosta antes y se ensancha después (largo de transición).
- **Superficie** sobre la estructura (hormigón, madera, metal, ripio) con su grip y su sonido.

## E2 — Cómo se colocan
1. **Sugerencias automáticas:** al generar, el generador propone estructuras desde OSM (`bridge=*`, `waterway` que cruza el camino → alcantarilla o puente según ancho, `barrier=cattle_grid` → guardaganado, `barrier=gate` → tranquera), con valores por defecto realistas. El usuario las acepta, cambia de tipo o borra.
2. **Manual:** botón "Agregar estructura" → elegir tipo → tocar el camino en el mapa o en el visor.
3. **Ajuste fino:** panel con los parámetros de E1 y, en el visor, manijas simples para mover, rotar y cambiar alto y largo de las rampas. En el visor se ve un proxy liviano (cajas/líneas), no el modelo final.
4. Todo se guarda en el proyecto (`estructuras: [...]`), es determinista y se puede deshacer.

## E3 — Qué hace el generador
- Modifica el perfil del camino en la zona: rampas de entrada y salida, lomo de la alcantarilla, tablero del puente, fosa del guardaganado.
- Ajusta el terreno alrededor: terraplén, cauce, cunetas que mueren en el cabezal.
- Conecta los alambrados existentes a los postes de la tranquera y del guardaganado (sin huecos ni superposición).
- Libre de vegetación, piedras y objetos dentro de la estructura.
- Malla de física: los caños del guardaganado y las juntas del puente se sienten en la suspensión; las barandas y los postes tienen colisión.
- Notas de ruta: "guardaganado", "puente angosto", "lomo (alcantarilla)", "tranquera", con aviso de salto si el desnivel lo amerita.
- Exportación: modelos completos con LOD dentro del KN5 (ZIP AC) y equivalente en RBR.

## E4 — Modelos
- El agente de texturas ya está preparando tranquera, postes de alambrado, mojón, cartel vial y galpón en Blender (licencia propia). Se suman: guardaganado, cabezales de alcantarilla y los puentes (hormigón, madera, Bailey).
- Medidas y formas **tomadas de las fotos de Lucas** (puentes con medidas). Inventariar esas fotos en `docs/estructuras/INVENTARIO_FOTOS_ESTRUCTURAS.md` con las medidas extraídas y la foto de origen.

## Orden de trabajo
1. **Ahora (sin tocar `src/`):** especificación técnica + modelo de datos en `docs/estructuras/ESPEC_E.md`, inventario de fotos y medidas, y los modelos de E4 con el agente de texturas.
2. **Implementación:** después de v10 y de la Tarea D Nivel 2 (la UI nueva), para meter el panel de estructuras directamente en la UI simplificada y no rehacerlo.
3. **Validación en AC:** un tramo de prueba con un ejemplo de cada tipo (incluido uno en curva y uno desalineado) y capturas del pipeline, más una vuelta para sentir la física.

## Compuertas
- Fuera de las zonas de estructura, la geometría tiene que ser idéntica a la de antes.
- Pendientes de rampa dentro de límites configurables; sin escalones no pedidos.
- Alambrado continuo hasta los postes (verificado en capturas).
- Capturas en AC de cada tipo: frente, lateral y desde el auto.
- Pipeline 7/7 PASS, tests en verde, generador sin perder rendimiento (Tarea D).

## Agregado de Lucas (23/11/2026, sección final)
> "Agregar, mover, borrar y cambiar de tipo estructuras desde el editor, regenerando solo la zona afectada. Cambiar tipo conserva la posición (por ejemplo, puente → alcantarilla). Si se borra un puente con agua debajo, que quede un terraplén con alcantarilla o un vado automático, con aviso. Si se borra en seco, que vuelva al terreno con transición. Deshacer. Y que las estructuras OSM descartadas no vuelvan al regenerar. Tests de cada operación."

Este agregado se incorpora en `docs/estructuras/ESPEC_E.md` (§2.1, §2.6, §3.7–3.8 y §5). Respeta el orden de siempre: **después de v10 y de la UI Nivel 2**; no modifica `src/` ni el pipeline ahora.
