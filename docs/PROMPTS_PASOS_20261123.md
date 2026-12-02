<!-- Auditoría de Claude y próximos pasos, 2026-11-23 ~00:55. No editar: agregar enmiendas en otro archivo. -->

# Auditoría de estado y próximos pasos (23/11, 00:55)

## 1. Capturas v2 contra v3 (Paso 1): técnicamente válidas, pero no sirven como A/B

**Bien:**

- 7 de 7 sectores y 2 de 2 laterales por versión.
- Solo la ventana de AC, sin superposiciones y sin HUD.
- `pos` dentro de ±0,02 en todas las capturas.
- `race.ini` personal intacto.
- AC cerrado y lock retirado.

El método por tiempo de repetición funciona. **Aprobado como método.**

**El problema:** v2 y v3 salen de **vueltas distintas**: la de v2 a las 17:59 y la de v3 a las 22:18. El auto está en otro lugar y con otro rumbo:

- en S1, la v2 está cruzada contra el talud;
- en S7, la v2 está sobre el pasto.

El mapa de diferencias marca 40–55 % de píxeles cambiados por puro encuadre: **no mide cambios del build**. Además se usó F4 (`MODE=0`), la cámara interior con parante, cuando se había pedido capó o externa.

**Lo que sí se ve** (v3 contra v2):

- la costura central del camino (H1) parece atenuada en S2 y S3;
- los taludes y cordones siguen borrosos y estirados;
- el pasto sigue verde lima y plano (la v3 no tiene P2);
- los sectores S2 y S6 no se pueden juzgar con este encuadre.

**Arreglo (P1-bis):** reasignar con `replay_retarget.py` **la misma** repetición de v3 a `rio_grande_visual_v2`. Los nombres tienen el mismo largo, 20 bytes. Recapturar v2 con esa repetición, así v2 y v3 quedan con cuadros idénticos y la diferencia es solo del build. Usar cámara **externa de persecución o de capó**, la misma en las dos. Rehacer la hoja v2 contra v3.

## 2. Piloto 2 de texturas: RECHAZADO (empeoró respecto del piloto 1)

Revisé a ojo `contact_v2.png`, `contact_v2_detalle.png` y `contact_v2_coiron.png`:

- **Los tres materiales tienen un patrón de estampado:** el mismo parche chico repetido en grilla regular, con las piedras clonadas en filas diagonales. Se ve en el albedo, en las variantes y sobre todo en el mosaico 3×3, que muestra un tablero de ajedrez evidente. Las métricas decían "costura 1,0× vecino" y "nitidez 103 %": **pasaron las métricas y falló lo visual**.
- **Causa probable del *image quilting*:**
  - parches demasiado chicos;
  - siempre se elige el de menor error, sin aleatoriedad entre los mejores;
  - la textura de salida reusa una sola región de la foto.
- **El ripio del piloto 1 se veía mejor.**

**Arreglo (T-fix):**

1. Parches grandes, de 1/4 a 1/3 del lado.
2. Elección **al azar entre los k mejores**, con un margen del 10 % sobre el error mínimo.
3. Prohibir reusar el mismo origen en parches vecinos.
4. Tomar parches de toda la foto.
5. Como alternativa, el método del piloto 1 (desplazamiento de media imagen) con **corte de costura de mínimo error** en lugar de plumado, más las 4 variantes con máscara estocástica.
6. **Agregar un detector automático de repetición** al control de calidad: pico de autocorrelación 2D fuera del origen, o similitud de parches desplazados. Que falle si hay estampado; las métricas actuales no lo detectan.
7. Hojas de contacto nuevas para revisión de Claude.

**Coirón procedural:** buena base. Pero:

- quedó **demasiado pálido**, casi blanco;
- las hojas son rectas y sueltas;
- falta la base densa.

Corregir:

- color pajizo dorado y ocre con base verde grisácea, según la paleta de las fotos;
- matas más densas, con el 60–70 % de la masa abajo;
- puntas curvas y caídas;
- 2 o 3 tamaños;
- variar el tono por tarjeta.

## 3. Estado del resto

| Paso | Estado real |
|---|---|
| 2 · RBR | **No empezó.** No hay evidencia ni `RBR_FALTANTES.md`. |
| 3 · v4 de inmersión | **No empezó en `src/`** (`app.js` sin cambios desde las 21:57). P2 y P3 están listos y en verde. |
| 4 · Pipeline (C1–C5) | Implementado y con tests en offline, **sin corrida real**. |
| 5 · Texturas | Piloto 2 rechazado; ver el punto 2. |

## 4. Orden de trabajo ahora

1. **P1-bis:** A/B verdadero v2 contra v3 con la repetición reasignada y cámara externa o de capó. Es corto y valida H1 y H2 de verdad. Hacerlo con `run_pipeline.py --solo-prueba-capturas` para que cuente como **primera corrida real del pipeline** (C3 y C4).
2. **RBR (Tarea A):** ejecutar o dejar `docs/pipeline/RBR_FALTANTES.md` con lo que Lucas tiene que bajar.
3. **v4 de inmersión (Tarea B):** empezar ya en `src/`.
   - Mientras el agente de texturas no tenga un ripio aprobado, usar el **albedo del piloto 1** (`assets_fuente/texturas_fotos/_descartados/piloto_v1/`, el compactado oeste) como provisorio, más la textura de detalle.
   - El resto, según `docs/CAMBIO_PRIORIDAD_INMERSION.md`: bordes orgánicos, GrassFX, coirón (el atlas corregido cuando esté), entorno rural, microrrelieve y P2+P3.
   - Instalar en una carpeta nueva `rio_grande_visual_v4`, con la geometría idéntica a la v3.
4. **Texturas (en paralelo):** el T-fix del punto 2.
5. **Pipeline completo:** `run_pipeline.py --version v4 --base v3`, con la hoja v3 contra v4 para Claude.

Restricciones permanentes sin cambios. Avisar al terminar cada punto, con rutas.
