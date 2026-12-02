# Tarea H — El camino cambia entre sesiones (pedido de Lucas, 23/11/2026 20:44–20:47)

> "No busco que en la misma sesión se cambie el camino; busco que si cierro la sesión y vuelvo a abrir, con otro auto o lo que sea, el camino no sea exactamente igual, que tenga algo diferente y que se note."
> Ejemplos: otras piedras en otros lugares, huellones que antes no estaban, más ripio suelto en unas curvas y en otras no; y con lluvia (Aguas Blancas) cambiar agarre, barro y surcos.

**Prioridad:** después de que Lucas apruebe el piso (v10+), las cunetas y la Tarea G. No mezclar con lo actual.

## H1 — Variantes por semilla (seco)
- El trazado, el ancho y las estructuras quedan fijos. Por semilla cambian: posición y cantidad de piedras sueltas (3D y textura), huellones (posición, profundidad, ancho), zonas de ripio suelto por curva, pozos, manchas de color y cordones.
- El cambio **tiene que notarse** manejando: al menos 2–3 curvas por km con ripio suelto distinto, huellones nuevos o movidos y pozos en otros lugares, con efecto en la física.
- Export: N variantes (por defecto 6) en **una sola carpeta AC** como layouts (`models_<layout>.ini` + `ui/<layout>`). La geometría común se comparte y solo se duplica lo que cambia, para no multiplicar el peso.
- Elección automática al abrir: (a) script de pista CSP (Lua) que elige la variante al azar al cargar, si es viable mostrar/ocultar grupos de mallas visuales **y de colisión** (verificar y documentar con prueba real); si no, (b) lanzador chico que rota el layout en `race.ini` del perfil antes de abrir AC; o (c) elegir el layout a mano en Content Manager. Documentar cuál funciona.
- RBR: N tramos con IDs consecutivos (p. ej. 7020–7025) y un lanzador o rotación documentada; sin tocar `Tracks.ini` de forma manual ni pisar otros tramos.

## H2 — Variante de lluvia / barro
- Versión "mojada" por destino: huellones más hondos, barro en huellas, charcos en pozos, piso más oscuro y brillante, superficie de barro con menos agarre y ripio firme con más; texturas de barro y piso húmedo desde fotos propias (Aguas Blancas mojado, ya hay).
- AC + CSP: aprovechar la lluvia y el agarre en mojado de CSP (y `ext_config` de superficie mojada); la variante de barro se usa cuando llueve (layout "mojado" elegido por el lanzador o el script según el clima, si es detectable; si no, elección manual).
- RBR: verificar si las condiciones nativas de superficie (seco/húmedo/mojado, desgaste) aplican a tramos propios; si no, tramo "mojado" aparte.

## Límites (decirlo claro, no prometer)
- No hay deformación en tiempo real: los surcos no se forman mientras se maneja ni las piedras se mueven al pisarlas, en ninguno de los dos juegos.

## Aceptación
- Dos sesiones seguidas muestran otra variante de forma automática y se nota la diferencia (capturas en las mismas posiciones + vuelta de Lucas).
- Variante de lluvia: agarre distinto medible (telemetría) y aspecto como las fotos de piso mojado.

## H3 — "Infinito": que nunca toque un piso igual (Lucas, 20:48)
Dos caminos, en este orden:
1. **Pool grande sin repetición:** el generador produce en segundo plano (p. ej. de noche) un lote de 30–100 variantes y el lanzador las rota sin repetir hasta agotarlas; cuando se acaban, genera otro lote con semillas nuevas. En la práctica nunca se repite. Costo: espacio en disco (compartir la geometría común; medir el peso por variante).
2. **Regeneración al abrir:** un lanzador ("Rio Grande — nueva sesión") que, antes de abrir AC/RBR, regenera solo la parte variable con una semilla nueva (camino con huellones/pozos, piedras, ripio suelto) y la instala en la misma carpeta. Depende de la Tarea D: hoy generar tarda ~9 min; la meta es < 1–2 min para esta parte. RBR además necesita el build de Blender, más lento: medirlo.
- Variación puramente visual en AC con script CSP (piedras de adorno al azar en cada carga) se puede sumar encima, pero la colisión del camino no cambia en tiempo de juego: los huellones y pozos que se sienten salen de 1 o 2.
- Medir y reportar: tiempo por variante, peso en disco, y si el lanzador puede elegir el layout sin intervención.

## H4 — Vía principal para AC: base fija + capa variable (Claude, 20:50)
- Partir el track en **dos KN5** cargados por `models.ini` (o por layout): `base.kn5` (terreno, campo, alambrados, estructuras, objetos, texturas) generado una vez, y `variable.kn5` chico (malla de calzada con huellones/pozos/roderas + su colisión, piedras sueltas, manchas de ripio suelto).
- Herramienta liviana `tools/variador/` (sin UI, sin DEM, sin OSM, sin pintado pesado) que regenera solo `variable.kn5` con semilla nueva a partir de datos guardados en el export (eje, perfil, máscaras, materiales) y la instala antes de abrir AC. Medir el tiempo (objetivo: segundos).
- Verificar que la calzada pueda vivir en un KN5 aparte sin costuras con la base (bordes, cordón, UV, normales) y que `surfaces.ini`/AI/pits no cambien.
- La parte solo visual (piedras de adorno) puede además cambiarse con script CSP al cargar.
- RBR: no se puede separar así; usar pool pre-generado (H3.1).

## H5 — Decisión de Lucas (20:52)
> "Pongamos un comando que si queremos generar variables y se cliquea lo haga; en caso de que no lo quieran, no se hace. En AC quiero que cambie el manejo, es la idea, no solo texturas: tiene que cambiar la sensación."
- **Opcional:** botón "Generar variantes" en el generador (y checkbox en el lanzador "Variar en cada sesión"). Si no se usa, se exporta una sola pista como siempre.
- **Lo que varía tiene que cambiar la física, no solo lo visual:** huellones y pozos en la **malla de colisión** (profundidad que se siente), cordones y ripio suelto con **superficies de distinto agarre** (`surfaces.ini`: p. ej. `RIPIO_FIRME`, `RIPIO_SUELTO`, `HUELLA`, con grip/damping/sin rozamiento distintos), zonas de ripio suelto cambiando de curva a curva, piedras sueltas grandes con colisión. Verificar con telemetría (velocidad en curva, deslizamiento) que dos variantes se manejan distinto.
