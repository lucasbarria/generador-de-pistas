<!-- Encargo de Lucas Barria, redactado por Claude el 2026-11-22 ~22:40. No editar: agregar enmiendas en otro archivo. -->

# Tarea C: proceso 100 % automático

## Objetivo

Que una pista pase de "proyecto" a "probada y auditada" con **un solo comando**, sin que Lucas maneje, toque la pantalla ni apruebe pasos técnicos. Lo único humano que queda es la decisión visual final, y la revisión de las hojas de contacto la puede hacer Claude.

**No pisar lo que está en curso.** Tarea A (RBR) y Tarea B (inmersión v4, en `src/`) siguen en manos del coordinador. El agente de texturas sigue en su zona. Esta tarea va en un **subagente nuevo**, que escribe solo en:

- `tools/pipeline/` (nueva)
- `docs/pipeline/` (nueva)
- `tests/pipeline/` (nueva)

No toca `src/` mientras la Tarea B esté abierta. Si necesita un cambio ahí, lo pide al coordinador.

## Auditoría previa (Claude, 22:35): problemas que la automatización tiene que resolver

1. **Capturas contaminadas por otras ventanas.** En `capturas_v3_replay2` las posiciones por fin son correctas (0,155 a 0,989), pero en las 7 se ve la ventana de la app de Claude encima de AC, a la derecha. En el sector 7 la tapa casi entera. **No sirven.** Hay que capturar **solo la ventana de AC** (PrintWindow, Windows.Graphics.Capture o DXGI sobre `acs.exe`), no la pantalla, y comprobar que no haya superposiciones.
2. **v2 y v3 no son comparables.** Las de la v2 (`capturas_v2_replay_175909_clean`) están en cámara interior; las de la v3, en cámara de persecución. El antes/después exige **la misma cámara, fija por configuración**, no por teclas.
3. **El capturador leyó telemetría vieja.** En `capturas_v3_replay`, `pos=0,9969` en las 7. Hay que leer solo el CSV de la sesión en curso, con `pos` que avance; si no, abortar.
4. **Hallazgos visuales todavía presentes en la v3** (cámara de persecución):
   - un bloque oscuro rectangular a la izquierda en S2;
   - un bloque blanco rectangular sobre el pasto a la izquierda en S6, que parece una losa flotante (H3);
   - taludes y cordones con textura borrosa y estirada en todos los sectores;
   - pasto plano verde lima.

   La línea del camino (H1) no se puede confirmar porque la cámara es distinta. Estos hallazgos van a la Tarea B; acá solo hacen falta las herramientas para detectarlos solos.

## Entregables

### C1 · Orquestador `tools/pipeline/run_pipeline.py` (un comando)

`python tools/pipeline/run_pipeline.py --proyecto <json> --version vN [--base vN-1] [--rbr]`

1. **Generar y exportar** con el exportador real de la app, preferentemente en un Chrome o Chromium sin ventana (headless) controlado por el propio script (Playwright o CDP). Así no depende de la extensión ni del diálogo de Guardar. Debe ser el código real de la app, sin ZIP armado a mano ni POST manuales.
2. **Verificar el ZIP:** CRC, estructura y hashes.
3. **Comparar la geometría** contra la versión base: mismo eje, longitud y alturas. Si cambió la geometría de manejo, **abortar**.
4. **Instalar** en una carpeta nueva `rio_grande_visual_vN`. Si existe, abortar; nunca sobrescribir.
5. **Prueba en AC sin conductor** (ver C2 y C3), en el perfil aislado, verificando el hash del `race.ini` personal antes y después.
6. **Capturas** de 7 sectores más 2 laterales, con cámara fija y HUD apagado **por configuración** (perfil aislado: `python.ini`, apps desactivadas, cámara por defecto), sin teclas siempre que se pueda.
7. **Métricas y diff** contra la versión base, con el comparador de T6, más detección automática de artefactos: bloques rectos negros o blancos, costuras longitudinales, repetición, superposiciones, HUD por OCR.
8. **Rendimiento:** FPS medio y mínimo, tiempo de carga y memoria.
9. **Informe** en `docs/pipeline/informe_vN.md` y **hoja de contacto** antes/después en PNG, para revisión de Claude.
10. **RBR (opcional, `--rbr`):** paquete, `chequeo_previo`, Blender 4.5 en modo `--background`, número de tramo libre y verificación. Reutilizar `tools/rbr/`.
11. Cierra AC y RBR, restaura el perfil aislado y deja todo registrado. Si algo falla, **aborta sin dejar nada a medias**.

### C2 · Vueltas sin conductor que no dependan de Lucas

Hoy la repetición de la v3 sirve para la v4 solo si se puede reproducir en otra pista. Investigar e implementar, en este orden:

- **(a) Reasignar la grabación:** copiar un `.acreplay` y reescribir el nombre de la pista en el encabezado para que apunte a `vN`, que tiene la misma geometría. Nunca tocar el original.
- **(b) IA que maneje de verdad:**
  - generar `ai/pit_lane.ai` y `data/ai_hints.ini` desde el exportador, o como paso posterior en `tools/pipeline`, si falta;
  - resolver por qué la sesión con IA queda en la pantalla de briefing (configuración de `race.ini` aislado, `AUTOSPAWN`, modo espectador o cámara sobre el auto IA).

  Eso además cierra la prueba V2-06.

Elegir la vía más robusta y dejar la otra como respaldo.

### C3 · Captura robusta

- Captura de ventana de `acs.exe`, no de pantalla.
- Antes de cada captura, verificar con métricas y OCR que: AC esté en primer plano, no haya otra ventana encima, no haya HUD y `pos` sea la esperada (±0,01).
- Pedir que no haya otras ventanas encima. Esa sesión la abre Lucas desde la app de Claude: el pipeline **no** debe cerrar ni minimizar apps de Lucas. Si detecta una superposición, espera y reintenta, y si sigue, aborta con el motivo.
- Usar un archivo de bloqueo `tools/pipeline/AC_EN_USO.lock` para que dos procesos (el coordinador, este subagente o Lucas) no usen AC a la vez.

### C4 · Compuertas automáticas de aprobación

Cada corrida termina en PASS o FAIL por criterio, sin humanos:

- tests en verde;
- geometría idéntica;
- `race.ini` personal intacto;
- nada sobrescrito;
- 7 de 7 capturas válidas (posición, sin HUD ni superposiciones);
- ninguna regresión de FPS mayor al 10 %;
- artefactos detectados ≤ versión base.

La aprobación **visual** final la hace Claude sobre la hoja de contacto. Lucas solo decide si le gusta.

### C5 · Texturas y RBR en el mismo flujo

- El agente de texturas expone su proceso como comando: fotos, sets PBR, control de calidad, hojas de contacto y catálogo.
- El orquestador lo puede llamar antes de generar.
- RBR, igual que en el punto 10 de C1.

## Orden y reglas

1. Primero C3 y C2: sin captura confiable no hay automatización.
2. Después C1 y C4.
3. Por último C5.
4. Probar el pipeline con la **v3**, que ya está instalada, en modo "solo prueba y capturas", sin generar nada. Cuando la Tarea B produzca la v4, correrlo completo con `--base v3`.
5. Avisar al terminar cada entregable, con evidencia. Nada se declara terminado sin una corrida real que pase.

## Restricciones permanentes (sin cambios)

- Solo `C:\Users\Lucas\generador-de-pistas`; prohibido `generador-de-pistas-pbr`.
- Parque Nacional (la pista) no se toca.
- No borrar ni sobrescribir evidencias, ZIP, backups ni originales (las grabaciones originales incluidas).
- Sin commit, push ni cambio de rama.
- Instalaciones de AC y RBR: solo carpetas nuevas, nunca modificar las existentes.
- `race.ini` y `controls.ini` personales: nunca.
- Sin assets de terceros sin licencia verificada.
