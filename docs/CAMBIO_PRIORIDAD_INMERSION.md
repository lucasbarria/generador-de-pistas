<!-- Decisión de Lucas Barria del 2026-11-22 22:25, redactada por Claude. No editar: agregar enmiendas en otro archivo. -->

# Cambio de prioridad: inmersión primero, y prueba en RBR

## Decisión de Lucas

Lucas no quiere ver más el piso pixelado, la cuneta pixelada ni el pasto como está ahora (verde lima, plano). Quiere **entorno e inmersión**, la sensación de estar ahí, aunque no sea exactamente igual al lugar e incluso con elementos inventados, siempre que sean **verosímiles para la estepa fueguina**.

Esto ajusta `docs/DIRECTIVA_REALISMO_VISUAL.md`:

- **Decoración ambiental: se flexibiliza.** Se pueden agregar coirones, matas, pastos, piedras, tierra expuesta, microrrelieve, alambrados, postes, tranqueras, guardaganados y carteles rurales aunque no estén documentados en las fotos. Nada ajeno a la región: árboles en la estepa, montañas o sponsors.
- **Geometría de manejo: no cambia.** El eje GPS, la longitud, las alturas, las pendientes, los peraltes y los anchos del camino siguen intocables.
- **Un cambio por build: se suspende para el próximo build visual.** Puede juntar varias mejoras a la vez para que el salto se note, siempre con la geometría de manejo idéntica, comprobada como con la v3.

La física se considera buena por ahora. La prioridad es lo visual.

## Tarea A — Prueba en RBR (primero: Lucas está en la PC)

Preparar Río Grande v3 en Richard Burns Rally (RallySimFans) para que Lucas compare la física.

1. Usar el exportador que ya existe: `addRBRPackage` en `src/app.js` y `tools/rbr/` (`CREAR_TRAMO_RBR.bat`, `rbr_construir.py`, `chequeo_previo.py`, `LEEME_RBR.txt`).
2. Verificar si están en la PC:
   - Blender 4.5 (el complemento no funciona con 5.x; Lucas tiene instalado Blender 5.3);
   - `rbr-track-exporter-v0.3.3.zip`;
   - la carpeta `Maps` de RBR.

   Si falta algo, decirle a Lucas exactamente qué bajar y dónde ponerlo (ver `LEEME_RBR.txt`).
3. Generar el paquete RBR de la v3 con el exportador real de la app (la misma vía que ya funcionó, sin armar nada a mano), correr el chequeo previo y construir el tramo con un **número libre**, sin pisar tramos existentes y sin tocar `Tracks.ini`.
4. Darle a Lucas pasos cortos: dónde encontrar el tramo en RallySimFans ("Test stages") y qué observar (agarre, velocidad de punta, colisiones, notas del copiloto).
5. Guardar la evidencia en una carpeta nueva de `docs/evidence/`.

## Tarea B — Build de inmersión `rio_grande_visual_v4`

Plan corto primero, después implementación en `src/` con tests. Objetivos:

1. **Piso y cuneta sin pixelado de cerca:**
   - densidad de texel de 1 cm/px o menos a 2 m;
   - texturas de detalle de alta frecuencia que se mezclen de cerca;
   - usar las texturas PBR del piloto del agente de texturas si sirven (`assets_fuente/texturas_fotos/`, `docs/texturas/`). Claude revisa las hojas de contacto.
2. **Bordes orgánicos:**
   - transición ripio, tierra, pasto con máscara de ruido de 3 a 10 m;
   - cunetas irregulares y asimétricas, cordones con cortes;
   - nada de bloques rectos ni losas flotantes (H3).
3. **Pasto con volumen:**
   - GrassFX de CSP configurado en el `ext_config.ini` de la pista;
   - tarjetas de coirón y matas como alternativa para quien no tenga CSP;
   - claros de tierra y variación de color seco.
4. **Entorno:** piedras, matas, alambrados con postes irregulares, tranqueras, guardaganados y algún cartel rural, distribuidos de forma natural. Pueden ser inventados pero verosímiles.
5. **Luz y color de estepa:** paleta apagada y pajiza (P2) y sombras no negras (P3), lo que ya está en curso en T5.
6. **Microrrelieve visual** del terreno fuera del camino: lomadas suaves y desniveles, sin tocar la geometría de manejo.

Cuando esté en verde:

- generar, exportar e instalar la v4 en una **carpeta nueva** `rio_grande_visual_v4`, sin tocar v2, v3 ni `rio_grande_reuse_test`;
- comprobar que la geometría de manejo es idéntica a la v3;
- capturar los 7 sectores desde la grabación limpia de Lucas en la v3 (`AC_221126-221826_v3_limpia_Lucas.acreplay`), que tiene la misma geometría.

**Aviso sobre capturas:** las de `capturas/capturas_v3_replay/` no sirven. Salieron todas con `pos=0,9969`, con el auto parado en la largada, con HUD y cámara interior: el capturador leyó un CSV viejo. Antes de capturar, verificar que la telemetría que se lee sea la de la grabación en curso y que `pos` avance.

## Mientras Lucas use la PC

No robar el foco ni enviar teclas mientras Lucas maneje o use AC o RBR.

## Restricciones permanentes (sin cambios)

- Solo `C:\Users\Lucas\generador-de-pistas`; prohibido `generador-de-pistas-pbr`.
- Parque Nacional (la pista) no se toca.
- No borrar ni sobrescribir evidencias, ZIP ni backups.
- Sin commit, push ni cambio de rama.
- No modificar instalaciones existentes de AC ni de RBR: solo carpetas nuevas.
- Sin assets de terceros sin licencia verificada.
- Nada terminado sin pruebas y revisión visual de Claude o de Lucas.
