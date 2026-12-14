# E2–E5 — Materiales por superficie, rodadas, agua y objetos (10/12/2026)

Referencias visuales: las fotos de Lucas del 10/12 (camino de tierra rojiza con dos bandas compactadas; curvas de rally con muchas rodadas superpuestas, más claras y pulidas sobre el material suelto, y rodadas oscuras de material removido). Las fotos son referencias de la conversación: **no se agregaron al repositorio** (no sabemos su licencia).

## 1. Materiales visuales por superficie (E2)

**Causa confirmada** (KN5 instalado de ux254 + código): `buildRoadStrips` reemplazaba el material de TODAS las mallas del camino por la tira `rs_N` pintada con la foto de ripio, sin usar el material de cada piso (`matAt` se calculaba y no se usaba). En modo foto, todas las tiras llevan la misma foto (`rbrPhotoBytes`) con máscara plana.

**Arreglo (genérico, cualquier tramo):**
- `STRIP_OWN_MAT = asphalt, wet, snow, ice, clay, mud`: esas mallas ya no van a la tira de ripio; conservan su material. Ripio, pedregoso y suelto siguen en la tira continua (es su foto real).
- `SURFGEN` + `surfGenCanvas(m)`: en la exportación (modo foto) cada uno de esos pisos lleva una textura propia de 1024² generada por código (sin recursos de licencia dudosa): asfalto (agregado fino, granos, desgaste en manchones), asfalto mojado (oscuro), nieve (clara con vetas pisadas), hielo (azulado con grietas finas y zonas pulidas), tierra y barro (desde la foto propia de tierra suelta de Lucas, `rg_tire_loose_soil`, si está cargada; el barro más oscuro y saturado). El brillo de mojado/hielo lo siguen dando las propiedades de material por clase (`kn5MatProps`, sin cambios).
- Comprobado en exportación (nube): las mallas ROAD/WET/SNOW/ICE pasan de `rs_*` a `asphalt`/`wet`/`snow`/`ice` y el KN5 sigue íntegro (`superficies_2026_12/evidencias/nube_*`). Tierra y barro: mismo mecanismo (test `superficies_auditoria`).
- Vista previa: muestra los materiales propios (asfalto ya no se ve de ripio), pero con las texturas de la app, no las generadas para la exportación: **la previa no es igual al export** en esos pisos (documentado).

Estado: **IMPLEMENTADO Y VALIDADO EN CÓDIGO / EXPORTACIÓN**; **PENDIENTE DE VALIDACIÓN VISUAL EN AC** (test282/283).

Pendiente de procedencia: las fotos de la app `foto_mud/snow/wet` (assets_ui, sin origen documentado) siguen en la vista previa; el export de esos pisos ya no las usa.

## 2. Rodadas de muchas pasadas (E3) — `src/rodadas.js`

Motor general (no depende de pista, GPX, largo ni lugar; sin coordenadas ni nombres):
- **Pasadas:** 1 principal + 0–7 secundarias (según tránsito o el control «Pasadas secundarias»). Cada una con línea propia: posición lateral base, ondulación lenta (40–200 m) y respuesta en curvas con la curvatura suavizada ±15 m (las que «cortan» van hacia adentro, las abiertas hacia afuera). Antigüedad (intensidad) y continuidad: se borran por tramos y vuelven.
- **Límites:** ninguna rueda sale del ancho transitable (margen 0,15 m); en caminos angostos las pasadas se concentran (test).
- **Trocha:** parámetro (1,5 m por defecto = la separación que ya usaba la máscara; editable 1,1–2,0 m). No se inventan medidas de un auto.
- **Perfiles por superficie** (automáticos según la clave del piso y la humedad del sector + la lluvia del clima):

<!-- tabla_huellas:inicio (generada con `node tools/tabla_huellas.js` desde RODADAS.PERFIL; HUE-11, 14/12: la tabla anterior tenía el barro en 0,045/0,016 y la nieve con labio 0,012) -->
| Perfil | Hundimiento visual (m) | Hundimiento físico (m) | Labio visual (m) | Labio físico (m) | Principal extra vis./fís. (× hund.) | Secundarias (× hund.) | Calco | ¿Cambia la malla física? |
|---|---|---|---|---|---|---|---|---|
| `asfalto` | 0 | 0 | 0 | 0 | 0 / 0 | 1 | fade_rodada_asf | No |
| `asfalto_mojado` | 0 | 0 | 0 | 0 | 0 / 0 | 1 | fade_rodada_asfm | No |
| `ripio` | 0,01 | 0,01 | 0,005 | 0,005 | 0 / 0 | 1 | fade_rodada | Sí |
| `ripio_humedo` | 0,016 | 0,016 | 0,007 | 0,007 | 0 / 0 | 1 | fade_rodada_h | Sí |
| `pedregoso` | 0,006 | 0,006 | 0,004 | 0,004 | 0 / 0 | 1 | fade_rodada | Sí |
| `tierra` | 0,016 | 0,016 | 0,007 | 0,007 | 0 / 0 | 1 | fade_rodada_tierra | Sí |
| `tierra_humeda` | 0,026 | 0,026 | 0,01 | 0,01 | 0 / 0 | 1 | fade_rodada_tierra_h | Sí |
| `barro` | 0,17 | 0,09 | 0,1 | 0,04 | 0,9 / 0,8 | 1,8 | fade_rodada_barro | Sí |
| `nieve` | 0,03 | 0,03 | 0,02 | 0,02 | 0 / 0 | 1 | fade_rodada_nieve | Sí |
| `hielo` | 0 | 0 | 0 | 0 | 0 / 0 | 1 | fade_rodada_hielo | No |
| `hielo_clavos` | 0 | 0 | 0 | 0 | 0 / 0 | 1 | fade_rodada_clavos | No |
<!-- tabla_huellas:fin -->

Tránsito (`app.js`, relieve de las pasadas): el hundimiento se multiplica por 0,6 + 0,4 × min(1,5; tránsito); en la malla VISIBLE sin tope (×1,2 con «Camiones»), en la FÍSICA acotado a ×1 (HUE-01). La pasada principal suma además la rodera de RGMASK (≤ 3 cm). Solo el barro tiene visual y físico distintos (piel `BARRO_SURCO` sobre la malla física del MUD).

Valores PROVISIONALES (a ojo de las fotos, sin medición). La principal sigue hundida por la máscara de siempre (RGMASK, 1,2–3 cm) más su «principal extra»; las secundarias y los labios de todas suman su perfil en `RELIEF.at`. **No se toca ningún FRICTION/DAMPING**: el relieve cambia la malla (la suspensión lo copia), no el agarre.
- **Transiciones:** el perfil se mezcla en los mismos 16 m que la geometría (`surfMix`); el calco cambia al del piso nuevo en el límite (una cinta por material).
- **Calco visual** (`fade_rodada*`, atlas 512×2048 de 8 niveles de transparencia por antigüedad): bandas angostas por rueda (≈0,3–0,5 m), bordes irregulares, manchones (no cortes regulares), estrías en el sentido de marcha; apoyado sobre la **malla real** (`meshHAt`, interpolada entre columnas) + 8 mm. Antes el calco y los charcos usaban la altura sin el relieve y podían quedar flotando o enterrados hasta 3–4 cm.
- **Material desplazado:** la gravilla visual sale de las bandas compactadas y se junta a sus costados en manchones (`placeStones`, factor por compactación/labio). Las piedras físicas no cambian.
- **Determinismo:** semilla = la del desgaste («Variante») + «Semilla de las rodadas»; misma semilla → mismas rodadas (test).
- **Tramos largos:** con el perfil largo el calco va cada 1 m en vez de 0,5 m. Construir 50 km: < 3 s; consulta < 0,05 ms (test).
- **Configuración:** automática en modo Simple. En Avanzado («Entorno y bioma» → «Rodadas»): activar, pasadas secundarias, dispersión, trocha, semilla. Los valores se guardan con el proyecto (como todos los controles); `config/parametros_fisicos.json` → `geometria.rodadas` tiene los valores por defecto. Proyectos viejos: se abren igual y reciben las rodadas por defecto.

Medición (nube, pista con curvas de 0,85 km, swiftshader): triángulos 1 419 883 → 1 479 124 (+4 %), generación 160 → 171 s (+7 %). El heap medido (726 → 1058 MB) mezcla dos instancias de página: no es concluyente.

Estado: **IMPLEMENTADO Y VALIDADO EN CÓDIGO** (9 tests universales: determinismo, límites, variación, curvas, angosto, continuidad, perfiles, transiciones, 50 km); **IMPLEMENTADO, PENDIENTE DE VALIDACIÓN VISUAL** (previa en la nube: bandas suaves que siguen las curvas, sin cortes); **PENDIENTE DE VALIDACIÓN EN AC**.

## 3. Agua y charcos (E4)
- Charcos de huella: ahora siguen las **ruedas de cada pasada visible** (no ±0,8 m fijos) y son un nivel de agua 4–12 mm sobre el fondo real del surco; la malla tapa los bordes (orilla natural). Pozos: se llenan hasta ~60 % en vez de una tapa plana al nivel del camino.
- **Líneas grises: causa PROBABLE corregida.** El charco de huella se apoyaba en `surfH + 1 cm` sin el relieve: con la huella hundida 1–3 cm quedaba flotando como una franja gris plana (material `puddle`, gris opaco sin RainFX). Falta verlo en AC.
- No se cambió la física del agua (PUDDLE/POOL/WATER iguales). Arquitectura propuesta para después: lámina visual sin colisión + fondo físico con su clave (ver informe del 10/12).

## 4. Objetos (E5)
- **Tranquera:** 4,0 → **3,5 m** por defecto (tranqueras de campo y «tipo Vialidad» del mercado argentino: 2,5–3,5 m); largo editable 1,2–5 m.
- **Alcantarilla:** cabecera proporcional al caño (largo ≈ 2·Ø + 0,4 m, alto ≈ Ø + 0,4 m; referencia: plano de Santa Fe con alas de 1,20 × 1,20 m para caños de 1,00 m). Ø 0,8 m: 2,6 × 1,3 → **2,0 × 1,2 m**. Diámetro editable 0,4–1,5 m.
- Carteles y postes: sin cambios (sin referencia medida).
- Proyectos viejos con tranqueras: pasan de 4 a 3,5 m (corrección buscada).
Estado: **IMPLEMENTADO**, **PENDIENTE DE VALIDACIÓN VISUAL EN AC**.

## 5. TEXA/TEXE/TEXF
Sin cambios de código en esta etapa: ver el informe del 10/12 (TEXE candidato a estándar; atlas de carteles a medida F2 como siguiente variante). **NO IMPLEMENTADO** todavía.
