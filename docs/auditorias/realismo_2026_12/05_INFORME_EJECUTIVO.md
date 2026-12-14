# Informe ejecutivo — proyecto integral de realismo (10/12/2026)

Rama `integration/phase-2-final`. **Commits locales, sin push** (no autorizado en este proyecto): `e71416d`, `37176ea`, `f27e30a`, `445fab8`, `774e051` sobre `63facd3`. No se tocaron ramas PBR, `main`, Parque Nacional, `rio_grande_produccion`, exportaciones ni evidencias protegidas, autos ni la configuración global de CSP.

## Agentes
- **Coordinación e implementación:** Claude (rol que el pedido asigna a OpenCode).
- **Revisión independiente:** un agente revisor separado, de solo lectura, revisó el diff con scripts propios. Encontró 7 problemas de gravedad alta o media; los verifiqué uno por uno y corregí la mayoría (`04_REVISION_INDEPENDIENTE.md`).
- No se usaron agentes de investigación en paralelo: la investigación previa (informe del 10/12) ya cubría la física, el KN5 y los materiales.

## Qué se investigó (con evidencia)
- **Física efectiva:** `parametros_fisicos.json` pisa 14 claves de `SURF` (11 cambian agarre o damping). El inventario ahora muestra los valores reales (`01_FISICA_EFECTIVA.md`). El `surfaces.ini` instalado de ux254 coincide con el código en todas las claves; las únicas diferencias son las de tierra y barro, ya corregidas.
- **KN5 instalado de ux254**, leído en la PC en solo lectura: 2050 mallas, 1117 físicas, 0 sin clave, 0 ambiguas. **La asignación física era correcta. Lo que fallaba era lo visual:** todas las mallas del camino usaban la tira con la foto de ripio.
- **CSP:** `surfaces_fx` está desactivado en la configuración base, así que `_EXT_SURFACE_TYPE` no cambia la física.
- **Captura en AC (test284):** permitió encontrar 3 defectos visuales nuevos, corregidos en `774e051`:
  - tierra y barro se veían blancos, por el detalle de ripio repetido 10 veces;
  - asfalto mojado e hielo se veían como ripio, por el reemplazo de shader de CSP que heredaban de la clase del agua;
  - las rodadas parecían franjas amarillas pintadas.

## Qué se implementó y corrigió
| Funcionalidad | Estado |
|---|---|
| Material propio para asfalto, mojado, nieve, hielo, tierra y barro, con texturas generadas por código | IMPLEMENTADO Y VALIDADO EN CÓDIGO Y EXPORTACIÓN; CORREGIDO tras ver la captura de AC; **PENDIENTE DE VALIDACIÓN VISUAL EN AC** (test286) |
| Rodadas de muchas pasadas (`src/rodadas.js`) con perfil por superficie, transiciones, determinismo y límites del camino, integradas al motor de generación para cualquier tramo | IMPLEMENTADO Y VALIDADO EN CÓDIGO (13 tests); **PENDIENTE DE VALIDACIÓN VISUAL EN AC** |
| Material desplazado (gravilla visual) según las rodadas | IMPLEMENTADO, PENDIENTE DE VALIDACIÓN VISUAL |
| Relieve continuo en las filas de 0,5 m (antes la malla era un «peine») | CORREGIDO; cambia la malla física de todas las pistas; **PENDIENTE DE VALIDACIÓN EN AC (manejar)** |
| Charcos de huella apoyados en la malla real y siguiendo las rodadas (causa probable de las líneas grises) | CORREGIDO; PENDIENTE DE VALIDACIÓN VISUAL EN AC |
| Tranquera de 3,5 m y alcantarilla proporcional al caño, editables | IMPLEMENTADO, PENDIENTE DE VALIDACIÓN VISUAL |
| Telemetría por rueda (app Lua `rg_superficies`) y analizador | IMPLEMENTADO, NO PROBADO EN AC |
| Inventario físico efectivo y lector de KN5 grandes | IMPLEMENTADO Y VALIDADO EN CÓDIGO |
| Controles de rodadas en Avanzado (UX clásica 30/30, UX V2 39/39) | IMPLEMENTADO Y VALIDADO EN CÓDIGO |
| Calcos de rodadas en DXT5 (de 5,6 a 1,4 MB por material) | IMPLEMENTADO |
| Error de consola cp1252 en las capturas | CORREGIDO |
| TEXE como estándar y atlas de carteles F2 | NO IMPLEMENTADO (pendiente) |
| Zonas de huellones sin calco de rodadas, circuitos cerrados, vista previa distinta del export en pisos con textura generada | PENDIENTE (documentado) |

## Pruebas
- **Node:**
  - 163 pasan y 17 fallan; son las mismas 17 de la línea base, sin fallas nuevas.
  - Tests nuevos: `rodadas.test.js` (9), `rodadas_core.test.js` (4) y `superficies_auditoria.test.js` (9).
- **Pytest del pipeline:** 63 pasan, 1 se omite y 1 falla; la falla también está en la línea base.
- **Exportación en la nube** (pista de superficies de 0,43 km):
  - KN5 íntegro, sin referencias faltantes; cada piso con su material.
  - La exportación de 0,85 km en la nube se quedó sin memoria (8 GB). En la PC sí exportó.
- **Rendimiento** (nube, 0,85 km):
  - triángulos +4 %;
  - generación de 160 a 173 s, también con el relieve continuo.

## Lo que Lucas tiene que validar en AC (`03_PRUEBAS_EN_AC.md`)
1. **Pisos:** si se distinguen asfalto, ripio, tierra, barro, nieve y hielo en `superficies_rodadas3` (test286) y `curvas_rodadas2`.
2. **Rodadas:** si se ve una principal y secundarias, cómo se abren y se cierran en las curvas, y que no parezcan pintadas ni líneas negras.
3. **Relieve:** si la sensación al manejar cambió con el relieve continuo; se puede comparar con `rio_grande_ux254`, que todavía tiene la malla anterior.
4. **Matriz ROAD/ICE/MUD:** con las ayudas apagadas, el auto de siempre y un auto de Kunos, usando la app `rg_superficies`.
5. **Objetos:** tranqueras y alcantarillas.

## Rutas
- **Informes:** `docs/auditorias/realismo_2026_12/` (00–05 y `evidencias/`).
- **Backups de los archivos reemplazados en la PC:** `_tmp_e2e\backups_realismo_20261210\`.
- **Pruebas en espera de la fase anterior:** `_tmp_e2e\cola_en_espera\`.
- **Capturas en AC:** `tools\pipeline\runs\run_20261210_201435_709947…` (test282), `run_20261210_205434_530849…` (test284), y las de los tests 285/286 cuando terminen.

## Estado de Git
`integration/phase-2-final` va 5 commits adelante de `origin` (`63facd3`). Sin push.
