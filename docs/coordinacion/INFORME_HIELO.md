# Informe: hielo universal, huellas de clavos y pisos (11/12/2026)

Rama `integration/phase-2-final`. Commits locales en la nube; en la PC entran por `git am` en cada prueba. Sin push.

## 1. Estado inicial y qué se reutilizó
- Sistema de calcos alfa de las huellas (`fade_rodada_*`, `rodadaCanvas`, `ribbonMeshes`), ruido `pnoise`, `meshHAt`, la idea de recorte de CLIP (límites irregulares) y el registro de pruebas por cola.
- Sin texturas nuevas por piso: un solo material `fade_hielo` sirve para todos.

## 2. Arquitectura elegida
- **Capa calco única `fade_hielo`** encima de la calzada, a +3 mm (las rodadas van a +8 mm).
- Atlas procedural de 8 variantes: transparente, blanquecino, negro, escarcha, compacto, fragmentado, semiderretido y nieve pisada.
- **Cobertura:** ruido determinista con semilla. Más cobertura agrega zonas sin quitar las que ya había. El borde es un contorno suave por marching squares, sin escalones.
- **Configuración:** `#hielo_cob` (0 a 1), `#hielo_var` y `#hielo_seed`, que se guardan en el pista.json. Además, `#hielo_clavos`.
- **Shader:** ksPerPixelAT con **mezcla alfa real (modo 1)** y la **malla marcada como transparente**, para que AC la dibuje después de los pisos.
- **Luz:** clase `huella` (sin especular alto).
- **Alternativas descartadas:**
  - Multilayer: no puede aclarar el piso.
  - Horneado por combinación: pierde el normal y multiplica materiales.
  - Vertex colors: no existen en KN5.
  - ksPerPixelMultiMap_AT: es recorte, no mezcla, y salía opaco.

## 3. Huellas de clavos
- Perfil `hielo_clavos` dentro del sistema universal de rodadas (no es un generador aparte), con material `fade_rodada_clavos`.
- Atlas de 4 maniobras × 2 edades:
  - recta: perforaciones;
  - curva leve: rayas oblicuas;
  - curva fuerte: rayas, desconchados y fracturas del lado exterior;
  - frenada: rayas largas y hielo raspado.
- La maniobra se elige con la curvatura K y la zona de frenada BZ de `ctxAt`.
- Densidad aproximada de 950 marcas/m² por pasada. Es una hipótesis de la investigación; no hay medidas visuales publicadas.
- Por ahora solo en el piso ICE. Sobre la capa de hielo en otros pisos queda pendiente.

## 4. Pruebas en AC (capturas fijas, cámaras sup3)
| Prueba | Resultado |
|---|---|
| test310 | Opaco blanco y bordes en escalera → RECHAZADO |
| test311 | La exportación abortó por triángulos degenerados → CORREGIDO (limpieza de mallas) |
| test312 | Bordes curvos OK. Alpha-to-coverage casi binario: opaco o invisible |
| test313 | Mezcla real: translúcido en asfalto y tierra. Clavos visibles pero muy blancos |
| test314–316 | Ajustes de color, alfa y clase de luz: no resolvían el ripio tapado |
| test317 | Diagnóstico: no hay mallas superpuestas. El ripio seguía tapado con cualquier variante |
| test318 | **Causa raíz:** la malla iba marcada opaca y AC la dibujaba antes que la calzada de ripio. Marcada transparente → el ripio se ve. Con el sesgo de variantes oscuras el hielo casi no se veía |
| test319 | Sin el sesgo de variantes en el ripio: el hielo casi no se veía porque seguía el oscurecimiento ×0,6 de test315 |
| test320 | Colores de test314 con transparencia real: se ve hielo escarchado sobre ripio, asfalto y tierra **dejando ver el piso** (piedras, grietas, color). Es el estado actual |

Lección: tres intentos ajustando valores sobre la misma falla no sirvieron. El diagnóstico (contar mallas y revisar el orden de dibujo) sí.

## 5. Otros pisos en esta iteración
- **Tierra colorada:** seca y mezclada con la tierra marrón por defecto; mojada con humedad o lluvia (test305 a test308).
- **Huellas en tierra mojada y barro:** con el color propio de cada piso (antes eran de ripio, verde oliva).
- **Reflejo del cielo** en el kn5 (ksPerPixelMultiMap) para hielo, barro y tierra con lluvia: se vio en el hielo (test309). El SHADER_REPLACEMENT de CSP no tuvo efecto (test307).

## 6. Tests
- `node --test tests/*.test.js`: **188 pass / 17 fail**. Los 17 fallos ya estaban antes de esta tarea (no tienen relación).
- Tests nuevos:
  - `hielo_capa.test.js` (6);
  - `hielo_borde.test.js` (3);
  - `clavos.test.js` (7).

## 7. Tamaño y rendimiento
- Atlas de hielo de 4096×512 en DXT5: unos 2,8 MB. Atlas de clavos de 512×2048.
- Triángulos del hielo (pista de tests, 800 m): con cobertura 0,6 son 33 mil.
- FPS en AC: **no medido**.

## 8. Clasificación
| Ítem | Estado |
|---|---|
| Capa de hielo universal, translúcida, con bordes curvos | IMPLEMENTADO; apariencia comprobada en capturas de AC (asfalto, tierra; ripio desde test320). Sin prueba en movimiento |
| Variantes de hielo | IMPLEMENTADO; falta calibrar cada una por separado |
| Huellas de clavos en ICE | IMPLEMENTADO; visibles en AC (test313 en adelante) |
| Clavos sobre la capa de hielo en otros pisos | PENDIENTE |
| Reflejo propio de la capa de hielo | PENDIENTE (ksPerPixelMultiMap_AT no mezcla) |
| Parpadeo en movimiento y orden con otros calcos | PENDIENTE (solo hay capturas fijas) |
| FPS | PENDIENTE |
| **Física del hielo** | NO VALIDADA |

## 9. Física (separada de lo visual)
- No se tocaron FRICTION, DAMPING, DIRT_ADDITIVE ni los neumáticos. La capa de hielo es solo visual: el agarre sigue siendo el del piso de abajo.
- CSP 0.2.11 admite `_EXT_SURFACE_TYPE=ICE` / `SNOW` en surfaces.ini. Con eso, CSP baja el agarre según el neumático y ofrece neumáticos con clavos si el auto los define (`TYPE_HINT=ICE`).
- Propuesta pendiente de prueba humana: marcar el piso ICE con `_EXT_SURFACE_TYPE=ICE` y dejar FRICTION cerca de 1.
- Prueba sugerida para Lucas:
  - recta, frenada fuerte y curva de 90° sobre el tramo de hielo;
  - comparar con y sin neumáticos de clavos;
  - anotar si el auto frena y dobla de forma creíble.

## 10. Prueba de manejo (pendiente, la hace Lucas)
Pistas instaladas el 11/12 a las 22:44 (test321, test321b y test321d). Tramo de curvas, todo de hielo, sin capa de hielo, con huellas de clavos.

| Pista | Agarre de base | Tipo de superficie CSP |
|---|---|---|
| `hielo_fisa` | 0,25 | ICE (REGULAR) |
| `hielo_fisb` | 0,95 | ICE (REGULAR) |

El agarre de base de `hielo_fisb` se cambió a mano en el surfaces.ini instalado. El generador sigue exportando 0,25.

En cada pista, con neumáticos normales y, si el auto los tiene, con neumáticos de clavos:
1. Acelerar a fondo desde parado: ¿patina mucho o poco?
2. Frenar fuerte desde unos 80 km/h: ¿cuánto tarda en frenar?
3. Entrar rápido a una curva cerrada: ¿se va de frente o de cola? ¿Se puede corregir?

Resultado esperado: el hielo tiene que sentirse creíble y los clavos tienen que dar claramente más agarre. Con la respuesta de Lucas se fija el FRICTION definitivo de ICE en el generador.

Hasta esa prueba, la física queda NO VALIDADA.
