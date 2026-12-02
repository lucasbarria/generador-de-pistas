<!-- Prompts de Lucas Barria para OpenCode, redactados por Claude el 2026-11-22 23:20, después de auditar las capturas. No editar: agregar enmiendas en otro archivo. -->

# Próximos pasos (en orden)

## Auditoría de Claude, 23:18

- **La captura de ventana funciona.** `logs/capture_prueba_ventana.png` muestra solo AC, sin superposiciones y sin HUD de apps. Bien.
- **El problema es el disparo por posición, no la captura.**
  - Intento 3: 0 de 7. Todos los sectores con el motivo "pos pasado del rango": el último `pos` leído ya estaba 0,01 a 0,3 más allá del objetivo (S1 se leyó por primera vez en 0,431).
  - Intento 4: solo S7.

  La telemetría `rg_cal` llega a saltos (no hace flush por línea) y la repetición avanza más rápido que el sondeo. Con una tolerancia de ±0,01 (unos 27 m) y lecturas cada varios segundos, el disparo nunca cae en la ventana.
- Detalles menores:
  - la captura incluye la **barra de título** rosa de Windows: recortar al área cliente;
  - `camera_manager MODE=1` es la cámara interior con parante. Para auditar texturas conviene **cámara de capó o externa**, la misma en v2 y v3;
  - el pasto se sigue viendo verde lima: es la v3, sin P2.

## Paso 1 · Arreglar el disparo de capturas (urgente; bloquea todo lo visual)

Cambiar de "esperar a que `pos` pase por el sector" a **ir al tiempo exacto de la repetición**:

1. Con la telemetría original de cada vuelta (v3: `telemetria/v3_limpia_Lucas_rg_cal.csv`; v2: la CSV `rg_cal` de la sesión 175705), calcular para cada sector el **tiempo de repetición** en que `pos` = objetivo, interpolando.
2. Llevar la repetición a ese tiempo:
   - **(a)** pausar la repetición, adelantar o retroceder con los controles nativos de AC o CSP, y capturar con el cuadro quieto (mejor, porque es determinista);
   - **(b)** o reproducir a 0,25× o 0,1× y disparar por reloj, no por la CSV.
3. Registrar en cada captura el `pos` real del cuadro (por OCR del tiempo de repetición o por la telemetría) y aceptarlo si está dentro de ±0,02.
4. Recortar la barra de título (área cliente de la ventana).
5. Cámara de **capó o externa**, igual en v2 y v3, fijada en el perfil aislado.
6. Producir 7 sectores y 2 laterales para v2 y para v3, y la **hoja de contacto v2 contra v3**. Avisar la ruta para que Claude la revise.
7. Integrar este método en `tools/pipeline/capture_ac.py` (C3), para que el proceso automático lo use siempre.

Si el control de repetición necesita teclas: solo con `acs.exe` en primer plano y verificado, como hasta ahora.

## Paso 2 · Tarea A: RBR (pendiente; Lucas lo pidió)

Sin cambios respecto de `docs/CAMBIO_PRIORIDAD_INMERSION.md`:

- paquete RBR de la v3 con el exportador real;
- `chequeo_previo`;
- Blender 4.5 y el complemento 0.3.3;
- número de tramo libre.

Si falta Blender 4.5, el complemento o la carpeta Maps, dejar en `docs/pipeline/RBR_FALTANTES.md` exactamente qué bajar y dónde ponerlo, y seguir con lo demás. Lucas lo hará cuando vuelva.

## Paso 3 · Tarea B: v4 de inmersión (el paso que más cambia lo que se ve)

- **Base:** la **Opción B de T5** (P2 + P3, recomendada), que ya está en el árbol con 118 de 118 tests. No hace falta una v5 aparte: P2 y P3 van dentro de la v4.
- **Sumar** lo de `docs/CAMBIO_PRIORIDAD_INMERSION.md`:
  1. piso y cuneta con densidad de texel de 1 cm/px o menos más una textura de detalle, usando el ripio aprobado con ajustes del piloto (`docs/texturas/REVISION_CLAUDE_PILOTO.md`);
  2. bordes orgánicos con máscara de ruido, sin los bloques negro y blanco de S2 y S6 (H2 y H3);
  3. GrassFX de CSP en `ext_config.ini`, más tarjetas de coirón y matas para quien no tenga CSP;
  4. piedras, matas, alambrados, postes, tranqueras y guardaganados, verosímiles;
  5. microrrelieve visual fuera del camino.
- **Geometría de manejo idéntica a la v3**, comprobada con `compare_geometry`.
- Generar, exportar e instalar en la **carpeta nueva** `rio_grande_visual_v4`.
- Capturar con el método del Paso 1 usando la repetición de v3 reasignada a v4 (`replay_retarget.py`).
- Hoja de contacto **v3 contra v4**.

## Paso 4 · Tarea C: primera corrida real del proceso automático

Cuando funcionen el Paso 1 y la v4:

- correr `run_pipeline.py --version v4 --base v3` de punta a punta;
- probar C2(b), la IA con `pit_lane.ai`, `ai_hints.ini` y el `race.ini` de carrera, en una corrida aparte: si la IA maneja, queda cerrada V2-06;
- resultado PASS o FAIL según las compuertas de C4, con el informe en `docs/pipeline/informe_v4.md`.

## Paso 5 · Texturas: seguir en paralelo

El agente de texturas sigue con la revisión de Claude:

- ripio sin cruz y con repetición estocástica;
- cuneta rectificada o descartada;
- coirón procedural en Blender;
- textura de detalle.

Cada lote nuevo va con su hoja de contacto para Claude.

## Reglas

- Sin mezclar: el Paso 1 no toca `src/`. Si la Tarea B está abierta, el Paso 1 va en `tools/pipeline/`.
- No robar el foco mientras Lucas use la PC; usar `AC_EN_USO.lock`.
- Avisar al terminar cada paso, con rutas de evidencia.
- Restricciones permanentes sin cambios: solo este repo; nada de `-pbr`; Parque Nacional no se toca; no borrar ni sobrescribir; sin commit, push ni cambio de rama; AC y RBR solo en carpetas nuevas; `race.ini` y `controls.ini` personales intocables; sin assets sin licencia.
