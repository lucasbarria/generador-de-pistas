# M6 — Arquitectura de importación, reconstrucción y edición de pistas KN5

Estado: propuesta de M6-A con base funcional implementada (`src/kn5_lector.js`, `src/kn5_escritor.js`). Las secciones marcadas **(pendiente)** son el diseño para M6-B…F.

## 1. Principios

1. **Un solo proyecto intermedio para los modos A y B.**
   - El modo A es el modo B con más fuentes: el `.pista.json` del generador, `surfaces.ini`, etc.
   - No hay dos editores. Solo cambia el nivel de confianza de cada componente.
2. **El KN5 original no se toca y no se reescribe salvo lo editado.**
   - Exportar es injertar: los nodos sin cambios se copian **byte a byte** (`KN5ESCRITOR`, probado en «editar 10002ROAD»).
   - Lo editado se regenera.
3. **Sin segundo motor de terreno.**
   - La geometría nueva sale del generador actual: `Core.buildRoute` y las funciones de costados, cunetas, rodadas, agua y barro.
   - La serialización de las mallas regeneradas sale de `buildKN5`.
   - Las ediciones sobre mallas importadas que no son del generador son **deformaciones de vértices**: desplazar, aplanar, inclinar. No crean terreno nuevo.
4. **Lo desconocido no se modifica.**
   - Un objeto con categoría `desconocido` solo cambia si el usuario lo pide de forma explícita.
5. **Todo dato inferido lleva confianza y motivo.**
   - Ver `MATRIZ_RECUPERABILIDAD.md`.
6. **Contenido no confiable.**
   - Límites del lector y rutas seguras (`rutaSegura`).
   - Los Lua y el `ext_config` se tratan como texto y quedan desactivados.
   - Los nombres de textura con rutas se reducen al nombre base.

## 2. Capas y módulos

```
                      ┌────────────── UI «Pistas existentes» (M6-B, modo simple/avanzado) ──────────────┐
archivos ──► analizarCarpeta() ──► KN5LECTOR.leer/leerAsync ──► inventario() ──► clasificador (M6-B/C)
   │              (modo A/B)            (worker)                    │                   │
   │                                                               ▼                   ▼
   └── .pista.json (modo A) ──► loadProject existente      PROYECTO M6 (intermedio)  ◄── reconstrucción (M6-C):
                                                           objetos · sectores ·          eje, secciones, cunetas
                                                           overrides · historial
                                                                   │
                                          edición (M6-D): operaciones por sector/objeto, deshacer/rehacer
                                                                   │
                     exportación (M6-F): injerto = originales intactos + regenerados (buildKN5) → KN5ESCRITOR
                                         + surfaces.ini / models.ini / ext_config + preflight (tools/kn5_preflight.py)
                                                                   │
                                          .rallyproject (M6-E): manifiesto + proyecto + recursos por hash
```

| Módulo | Estado | Responsabilidad |
|---|---|---|
| `src/kn5_lector.js` | **hecho (M6-A)** | Lectura segura, inventario, geometría diferida, puente al generador, carpeta y modo, texturas |
| `src/kn5_escritor.js` | **hecho (M6-A)** | Reescribe un modelo (idéntico si no cambió; codifica las mallas con `geometria`) |
| `tools/m6/generar_fixtures_kn5.js` | **hecho (M6-A)** | Fixtures con el buildKN5 real más las sintéticas |
| `src/m6_proyecto.js` | **hecho (sin UI)** | Esquema del proyecto intermedio, IDs, historial transaccional (deshacer/rehacer), sectores, sha256. Persistencia en IndexedDB/OPFS: integrador |
| `src/m6_importador.js` | **hecho (sin UI)** | Carpeta → modo A/B → lector → inventario → clasificación → proyecto → informe de recuperabilidad |
| `src/m6_eje.js` | **hecho** | Eje desde la calzada o el proyecto, proyección (s, lateral), ancho y pendiente transversal |
| `src/m6_clasificador.js` | **hecho (inicial)** | Categorías con confianza y motivos (nombre, material/shader, forma, orientación, posición respecto del eje, continuidad) |
| `src/m6_ui.js` | **hecho (integración)** | Sección «Pistas existentes»: asistente de 8 pasos, modo simple/avanzado y visor three.js (el mismo r128 + OrbitControls de la app, escena propia creada al importar y liberada al cerrar): carga diferida por tandas, selección por clic/lista/sector/tramo, ocultar/aislar, alambre, color por categoría/material/cambios, resaltar categoría, sección transversal, vista previa de ediciones |
| `src/m6_pistajson.js` | **hecho (integración)** | Modo A con `.pista.json` real: eje en metros con la proyección de app.js (`pick.path` → keyLL → `Core.makeProj` centrada en la caja del recorrido) |
| `src/m6_reconstruccion.js` | (pendiente, M6-C) | Eje, ancho, peralte, perfil de cunetas y sectores en modo B |
| `src/m6_edicion.js` | **mínimo hecho** | Material/textura, superficie física y surfaces.ini, categoría, elevar/bajar, cuneta, peralte. Pendiente: huellones, agua, vegetación |
| `src/m6_rallyproject.js` | **hecho** | Contenedor compartible, integridad y dependencias (`FORMATO_RALLYPROJECT.md`) |
| `src/m6_exportar.js` | **hecho (injerto de editados)** | Injerto, configs, validación y comparación antes/después. Pendiente: injerto de mallas regeneradas con buildKN5 |

**Integración (16/12/2026).** `build.py` incrusta `kn5_lector`, `kn5_escritor`, `m6_*` y `m6_ui` en un `<script>` propio (marcador `/*M6*/`, después de UI_V2). CORE/APP no cambian: la generación desde GPX/KML/mapa es la misma. La sección queda en el panel (clase `v2keep`, visible también con `?ui=v2`); el asistente es una capa fuera de `<aside>`, así `projectState()` no guarda sus controles.

Todos son módulos puros con el mismo patrón que `exportkit.js`: `module.exports` en Node y global en el navegador. Así se pueden probar con `node --test` y correr en un Web Worker. `build.py` los incrusta. El cambio de `build.py` y de `template.html` lo hace **solo** el agente integrador.

## 3. Proyecto intermedio (esquema v1, borrador)

```jsonc
{
  "formato": "generador-m6-proyecto", "version": 1, "app": "generador-de-pistas",
  "origen": {
    "modo": "A" | "B", "motivoModo": "…",
    "kn5": [{ "ruta": "pista.kn5", "sha256": "…", "bytes": 123, "principal": true }],   // los bytes NO van en el JSON
    "carpeta": { /* salida de analizarCarpeta(): surfaces, models, ext_config, lua (desactivados), rechazados */ },
    "proyectoGenerador": { /* .pista.json validado (modo A) o null */ }
  },
  "objetos": [{
    "id": "/pista/VEGETACION/TREE_GRP_3/TREE_3",   // ID estable del lector (ruta de nombres + #n entre hermanos repetidos)
    "kn5": 0,                                       // índice en origen.kn5
    "categoria": "arbol", "confianza": 0.85, "clasificadoPor": "auto" | "manual", "motivos": ["shader ksPerPixelAT", "alto 8 m, ancho 3 m"],
    "estado": "original" | "modificado" | "regenerado" | "oculto" | "eliminado" | "nuevo",
    "sector": "s12" | null,
    "superficie": { "key": "ROAD", "certeza": "recuperado" | "inferido" },
    "overrides": { "material": null, "transform": null, "visible": null, "nombre": null, "superficieKey": null }
  }],
  "materiales": [{ "nombre": "asfalto", "origen": "kn5" | "generador", "overrides": { /* props / mapas cambiados */ } }],
  "texturas": [{ "nombre": "asfalto.dds", "estado": "embebida" | "externa" | "faltante" | "reemplazada", "sha256": "…" }],
  "superficies": [ /* leerSurfaces(): KEY, FRICTION…; editable, separado de la apariencia */ ],
  "eje": { "puntos": [[x, y, z]], "fuente": "proyecto" | "inferido", "confianza": 0.7 },
  "sectores": [{ "id": "s12", "d0": 1200, "d1": 1300, "lado": "ambos", "parametros": { /* ancho, peralte, cuneta… */ } }],
  "historial": [{ "t": "2026-12-16T…", "op": "subirCalzada", "args": { /* … */ }, "objetos": ["…"], "deshacer": { /* … */ } }]
}
```

- **IDs estables.**
  - Se forman con la ruta de nombres desde la raíz más un `#n` cuando hay hermanos con el mismo nombre (`/Scene Root/Object001#1`).
  - No dependen del orden global ni de la posición en bytes, así que sobreviven a la reexportación de objetos no tocados.
  - Si un KN5 nuevo cambia nombres, se re-asocia por geometría (caja y hash de vértices). Queda como **(pendiente)** de M6-E/F.
- **Referencia al origen.** Cada objeto apunta a su nodo original (`kn5` + `id`). Así se sabe qué cambió (`estado`) y qué se copia intacto.
- **Sin duplicar recursos pesados.**
  - El KN5 original se guarda **una vez**, identificado por su `sha256`.
  - Mientras se edita vive en IndexedDB/OPFS del navegador.
  - En el `.rallyproject`, como un archivo aparte que se incluye solo si el usuario lo autoriza (redistribución).
  - Las texturas se referencian por nombre y hash.

## 4. Modo A y modo B sobre la misma estructura

| | Modo A (con proyecto) | Modo B (solo KN5) |
|---|---|---|
| Detección | `analizarCarpeta()`: hay un `.pista.json` con `app = generador-de-pistas` | Cualquier otro caso. Nunca se exige el proyecto. |
| Eje y parámetros | Se cargan con el `loadProject` existente: paramétrico completo | `m6_reconstruccion` infiere el eje desde la calzada (mallas físicas ROAD o clasificadas como calzada), con confianza |
| Correspondencia objeto ↔ generador | Por nombre: el generador produce los mismos nombres (`1ROAD`, `SIDEVIS_*`, `TREES_*`…) | Por clasificación |
| Edición de un sector | Se regeneran con el generador las mallas del sector y se reemplazan esos objetos | Igual, si el sector tiene eje inferido y el usuario acepta regenerar; si no, deformación de vértices de las mallas importadas |

## 5. Clasificación (M6-B inicial, M6-C completa)

Es un pipeline de reglas con puntaje. La salida de cada objeto es `{ categoria, confianza, motivos[] }`. No hay un único criterio decisivo: nunca alcanza solo con el nombre.

- **Nombre:**
  - física `<dígitos><KEY>`;
  - prefijos del generador (`SIDEVIS_`, `TREES_`, `ROCKS_`, `STONES_`, `OBJECTS_`, `LINES_`, `far_`, `BLEND_`);
  - tokens comunes (ROAD, GRASS, KERB, WALL, FENCE, TREE, ARMCO, SIGN).
- **Material:** shader (`ksPerPixelAT`/`ksTree`/`ksGrass` → vegetación), nombres de textura y blend.
- **Geometría:**
  - dimensiones de la caja (plana y larga → calzada, banquina o cuneta);
  - orientación media de las normales (horizontal o vertical);
  - densidad de triángulos;
  - continuidad con mallas vecinas (bordes compartidos).
- **Posición:** distancia al eje (cuando existe), lado, altura relativa a la calzada, lejanía (terreno lejano).
- Categorías de la misión §6, más `especialAC` (AC_*) y `colision` (física invisible).
- Por debajo de un umbral queda **`desconocido`**. El usuario la corrige a mano (`clasificadoPor: manual`), y la corrección manual no se pisa en las reclasificaciones.

## 6. Exportación por injerto (M6-F)

Verificado en M6-A con `tests/m6_kn5_buildkn5_ida_vuelta.test.js`: pasar **toda** la pista por `buildKN5` conserva triángulos, UV y puntos AC, pero **pierde**:

- la jerarquía;
- las mallas con huesos;
- shaders, propiedades y texturas originales (0 de N texturas conservadas);
- y renombra las mallas físicas grandes.

Por eso la exportación **no** regenera todo. Hace esto:

1. Toma el modelo leído del KN5 original.
2. Los objetos `original` se escriben tal cual, con los bytes originales.
3. Los objetos `modificado` (deformación de vértices o cambio de material o banderas) se escriben con `geometria` u overrides. La esfera se recalcula.
4. Los objetos `regenerado`/`nuevo`:
   - se arman con el generador y se serializan con `buildKN5` **solo para esas mallas**;
   - ese KN5 parcial se lee con `KN5LECTOR`;
   - sus nodos, materiales y texturas se **injertan** en el modelo;
   - así se reutiliza el escritor real sin refactorizarlo.
   - **Colisión de nombres:** un material importado que se llame igual que uno del catálogo del generador (`road`, `grass`, `tree`…) tomaría los shaders y texturas del generador. Los materiales que vienen de buildKN5 se renombran (por ejemplo `gen_<mat>`) si chocan con uno del KN5.
5. Los objetos `eliminado`/`oculto` salen del árbol o quedan con `activo = 0`, según lo que elija el usuario.
6. `KN5ESCRITOR.escribir()` arma el archivo **con otro nombre**. El original nunca se pisa.
7. Se generan `surfaces.ini` (con `surfacesIni` existente), `models.ini` y `ext_config` cuando corresponde.
8. Se valida con la lógica de `tools/kn5_preflight.py`, portada a JS o llamada en los tests. Hay un informe antes/después: mallas no tocadas idénticas, materiales sin cambios, referencias de textura, superficies.

**Física separada de lo visual.**

- Cambiar el piso visual cambia material y texturas de la malla visible.
- Cambiar el agarre cambia la KEY de la malla física (se renombra `<n><KEY>`) y/o su entrada en `surfaces.ini`.
- Las dos son operaciones distintas en el historial.
- Una KEY compartida por varias zonas se **duplica** (KEY nueva) antes de cambiar su FRICTION. Si no, el cambio se propagaría a toda la pista. Se avisa antes de aplicarlo.

## 7. Sectores (integración con M5)

- **M5 no está en `main`** (rama de integración aparte). M6 define una interfaz mínima para no bloquearse: `{ id, d0, d1, lado, parametros }`, con distancias sobre el eje.
- Cada objeto se asigna al sector donde cae el centro de su caja proyectado sobre el eje.
- Las mallas largas del generador ya vienen partidas en bloques de 100 m (`chunkMesh`), así que la mayoría cae en un solo sector.
- Cuando M5 se integre, su sectorizador reemplaza el de M6 detrás de la misma interfaz.
- Una operación que necesita tocar sectores vecinos (por ejemplo una transición de peralte) lista esos sectores **antes** de ejecutarse (misión §8).

## 8. Rendimiento

- El lector es síncrono y puro: corre en un Web Worker. `leerAsync` sirve para el hilo principal con cancelación.
- No se copian texturas ni geometría. El visor pide `mallaGeometria()` por malla visible y por sector, y libera al salir.
- Las texturas se decodifican solo para las mallas visibles. Los DDS comprimidos se suben como DXT a WebGL cuando hay soporte (`WEBGL_compressed_texture_s3tc`). Si no, se decodifican a RGBA en el worker.
- El guardado incremental del proyecto lleva solo el historial y los overrides. El KN5 base queda inmutable y se identifica por hash.
- Medido: inventario de un KN5 de 19 MB en 8 ms con +1,1 MB de heap (Node). Falta medir con pistas reales grandes. Parque Nacional **no** se usa.

## 9. Reparto de fases en agentes (archivos exclusivos)

Regla: ningún archivo tiene dos dueños. Lo compartido (`build.py`, `src/template.html`, `src/app.js`, `src/ui_v2.js`) lo toca **solo el agente integrador**, que hace un commit por fase.

| Fase | Agente | Archivos exclusivos | Depende de | En paralelo con |
|---|---|---|---|---|
| M6-B1 importador | B-imp | `src/m6_proyecto.js`, `src/m6_importador.js` (asistente: carpeta → lector en worker → inventario → informe de recuperabilidad), `tests/m6_proyecto*.test.js`, `docs/m6/FORMATO_PROYECTO.md` | A | B2, E |
| M6-B2 visor | B-vis | `src/m6_visor.js` (three.js: mallas por sector, selección, wireframe, vista por material/categoría), `tests/m6_visor*.test.js` | A | B1 |
| M6-B3 clasificación inicial | B-cls | `src/m6_clasificador.js`, `tests/m6_clasificador.test.js`, fixtures nuevas en `tests/fixtures/m6/clasif/` | A | B1, B2 |
| M6-C reconstrucción | C | `src/m6_reconstruccion.js` (eje, ancho, peralte, secciones, cunetas, sectores), `tests/m6_reconstruccion.test.js` | B3 | F1 |
| M6-D edición | D | `src/m6_edicion.js` (operaciones + deshacer/rehacer sobre el proyecto; reutiliza Core, rodadas.js, agua.js; **no** los modifica), `tests/m6_edicion*.test.js` | C (sectores), B1 | E |
| M6-E formato compartible | E | `src/m6_rallyproject.js` (ZIP con `EXPORTKIT.ZipStreamWriter`: manifiesto, sha256, versiones, dependencias, recursos no redistribuibles marcados), `docs/m6/FORMATO_RALLYPROJECT.md`, `tests/m6_rallyproject.test.js` | B1 (esquema) | C, D |
| M6-F1 exportación por injerto | F | `src/m6_exportar.js` (injerto, renombre de materiales en colisión, surfaces/models.ini, validación JS equivalente al preflight, informe antes/después), `tests/m6_exportar*.test.js` | A | C, D |
| Integración | I (único) | `build.py`, `src/template.html`, `src/app.js` (sección «Pistas existentes», exponer buildKN5 para un subconjunto de mallas), `src/ui_v2.js`, `docs/m6/INFORME_FINAL.md`, `docs/m6/RESUMEN_EJECUTIVO.md` | cada fase | — |

**Flujo mínimo completo cuanto antes** (misión §15):

1. B1 + B3: importar e inventariar.
2. D-lite: cambiar material o superficie de un objeto y subir o bajar una zona por deformación.
3. F1: exportar por injerto y validar.

Esto ya se puede hacer con lo de M6-A. Las herramientas avanzadas de D (cunetas paramétricas, huellones, agua) vienen después, sobre el mismo proyecto.
