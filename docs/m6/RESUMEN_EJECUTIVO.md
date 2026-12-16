# M6 — Resumen ejecutivo (borrador, 16/12/2026)

**Qué se puede hacer ahora.** En el generador hay una sección nueva, **Pistas existentes**, con dos entradas:

- **Importar con proyecto original**: la carpeta de la pista y, si lo hay, el `.pista.json`.
- **Importar solamente KN5**.

Desde ahí se puede:

1. Analizar la pista. La interfaz dice qué modo detectó y qué encontró, con progreso y botón de cancelar. La cancelación funciona también durante la clasificación y deja la pantalla limpia.
2. Revisar los componentes por categoría, con un informe de recuperabilidad que indica la confianza de cada cosa.
3. Corregir identificaciones: cambiar la categoría o marcar «Sin identificar». No cambia los bytes de la pista, queda guardado en el `.rallyproject` y la clasificación automática no lo pisa.
4. Editar:
   - elevar o bajar una zona;
   - profundizar una cuneta;
   - cambiar el peralte;
   - cambiar material o textura;
   - cambiar la superficie física o sus valores.
5. Comparar antes y después.
6. Validar.
7. Exportar un ZIP de pista **nueva** (nombre obligatorio y distinto del original). El KN5 original no se toca.

Todo tiene vista previa, deshacer y rehacer. El proyecto se guarda y se reabre como `.rallyproject`.

**Qué está probado.** Solo validación **estática**:

- lectura del KN5 exportado;
- referencias de textura, materiales y superficies;
- objetos no tocados idénticos byte a byte;
- `tools/kn5_preflight.py`.

Hay tests de comportamiento en Node y tres en Chrome headless que manejan la interfaz real (fixtures f09, f10 y una pista sintética de 10 km para cancelar). Suite: 475 pass / 0 fail; pytest 95 pass. **Prueba en Assetto Corsa: PENDIENTE** (no se hizo; no hay AC en este entorno).

**Clasificación en pistas de Kunos y mods.** Hay reglas nuevas por nombre, material y shader: `KSBB_`, neumáticos, vehículos, público, banderas y tribunas. Solo se aplican a lo que quedaba sin identificar o con confianza baja, así que nunca cambian lo seguro ni lo corregido a mano. Se probaron con fixtures sintéticas. **No se volvieron a medir con `drift`**: los archivos ya no están.

**La generación normal no cambia.** Los módulos de M6 van en un `<script>` aparte. `core.js` y `app.js` no se tocaron, y los tests existentes siguen pasando.

**Límites principales** (detalle en `LIMITACIONES.md`):

- Las ediciones de forma son deformaciones de las mallas existentes. No se regeneran sectores con el generador.
- El visor pinta colores por categoría o material, no las texturas DDS reales.
- Sin `surfaces.ini` el agarre no se recupera.
- El modo A con «Ruta automática» no puede recuperar el eje exacto.
- La importación corre en el hilo principal, por tandas y cancelable. No usa un Worker.
- Falta probar con un KN5 real grande que no sea Parque Nacional.

**Lo que sigue:**

- probar la pista exportada en AC (Lucas);
- regenerar sectores e injertar mallas nuevas;
- huellones, agua y vegetación reutilizando M3/M4;
- sectores de M5;
- medir las reglas de Kunos y la cancelación con un KN5 real grande.
