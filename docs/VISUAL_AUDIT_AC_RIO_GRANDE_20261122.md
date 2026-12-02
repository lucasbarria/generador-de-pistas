# Auditoría visual en Assetto Corsa — Río Grande (cunetas y realismo general)

- **Fecha:** 2026-11-22 · **Autor:** Claude (Claude Code) · **Modo:** solo lectura (sin cambios de código, sin exportaciones, sin tareas enviadas a OpenCode)
- **Pista:** `rio_grande_reuse_test` (bundle `9ea008a`), AC + CSP, `ks_audi_a1s1`, sesión del usuario 13:20–13:23
- **Material analizado:** 2 capturas que el usuario pegó en el chat (no guardadas como archivo):
  - **S1:** cámara de persecución girada hacia la izquierda; auto detenido junto al cordón izquierdo, mirando el campo.
  - **S2:** cámara de persecución detrás del auto, en la salida, mirando a lo largo del camino.
- **Límite de la muestra:** dos imágenes, ambas con el auto quieto, cámara exterior y cerca de la salida. Sin vista de cabina, sin otros km, sin cunetas profundas (tipo B) ni lomas. Todo lo que sigue vale para lo que se ve en esas dos imágenes; donde se generaliza, se indica.
- **Convención:** **[H]** = hecho comprobado (visible en la imagen o leído en el código), **[Hip]** = hipótesis a verificar.

---

## 1. Evaluación general del realismo

El tramo **se lee como un camino rural de ripio en la estepa** (horizonte bajo, alambrados, cielo y escala plausibles), pero **no como un tramo real filmado**: los costados son demasiado regulares y el pasto parece una alfombra uniforme y saturada. Además, las sombras negras y los artefactos de sombreado rompen la integración. El conjunto transmite «pista generada bien proporcionada», no «camino de Tierra del Fuego».

| Categoría | Nota (1–10) | Motivo principal |
|---|---|---|
| Cunetas | **4** | Lomo continuo de sección casi constante, simétrico a ambos lados, cara interior lisa y empinada; textura borrosa |
| Camino | **5** | Grano de ripio creíble y franja de ripio suelto en el borde; sin huellas ni compactación visibles, color uniforme, borroso de cerca |
| Terreno | **5** | Llano y continuo, sin triángulos visibles; franjas de color rectas en el campo; transición brusca pasto verde → estepa ocre |
| Vegetación | **3** | Solo pasto uniforme verde lima; sin matas (coirón), arbustos, suelo desnudo ni variación de altura |
| Materiales | **4** | Saturación alta, cordones borrosos, sin variación de humedad o desgaste |
| Iluminación | **4** | Sombras casi negras, bordes de sombra dentados y vetas oscuras; luz de mediodía dura |
| **Realismo global** | **4** | Proporciones correctas, superficie y bordes artificiales |

## 2. Evaluación específica de las cunetas

Lo que se ve (S1, S2) **[H]**:

1. Cada costado es **berma o franja → canal angosto → lomo de tierra (cordón) → campo**. En S2 el lomo izquierdo y el derecho tienen **la misma altura y el mismo perfil** y corren **paralelos y sin interrupciones** hasta donde llega la vista.
2. La **cresta del cordón es una línea continua casi recta** que acompaña al camino; no hay cortes, accesos a campos, alcantarillas ni montículos aislados.
3. En S1 la cara del cordón que da al campo se ve como un **talud alto y empinado**, casi una pared. Para un cordón de ripio de motoniveladora resulta exagerado.
4. La textura del talud es una **mancha verde, blanca y marrón difusa y estirada**, sin piedras ni terrones legibles a 1–3 m de la cámara.
5. En S2, el canal y la cara interior del cordón derecho (a la sombra) muestran **vetas oscuras irregulares** a lo largo.
6. En S2, en el lado izquierdo hay una franja de ripio suelto claro, luego un canal marrón y después el lomo. La **transición camino → franja es creíble**. La de franja → canal → lomo es **demasiado limpia**: no hay tierra removida, piedras sueltas sobre el lomo ni pasto que lo invada de forma irregular.

Lo que dice el código **[H]** (`src/core.js`, `sideProf`, líneas 303–343):
- Perfil de 10 puntos por sección; los tipos A/B/C/D se mezclan por pesos.
- En el tipo A (berma → canal → cordón), la altura del cordón es `cordon_alto_m` [0,25–0,55] × (0,6 + 0,8·ruido), con ruido de 4,3 m y 1,7 m, y **cortes** (`cortes_cordon` 0,15, escala 9 m) que bajan el alto al 20 %.
- Los dos lados usan **los mismos rangos** con distinta semilla.
- La banda visual (`sideBand`, líneas 567–596) desplaza «terrones» de 4 a 10 cm solo en la cara del cordón.
- La textura `sb_*` es de **256 × 2048 px para 6,4 m × 102,4 m**, unos **2,5 cm/px a lo ancho y 5 cm/px a lo largo**.

Conclusión: el generador **ya varía** el cordón, pero las variaciones son **de baja amplitud y alta frecuencia** (decímetros cada pocos metros). Vistas desde el auto se promedian y el lomo **se percibe como extruido**. Los cortes al 15 % no aparecen en las imágenes **[Hip:** la muestra es corta o los cortes quedan cubiertos por la banda visual**]**. La simetría es estadística: mismos rangos a ambos lados.

## 3. Defectos por captura

### S1 (vista hacia el campo, auto junto al cordón)

| # | Qué se observa [H] | Por qué perjudica | Causa probable | Corrección en el generador | Tipo |
|---|---|---|---|---|---|
| S1-1 | **Línea negra fina y larga** sobre el pasto, paralela a la dirección del camino, que sale de la zona de la sombra del auto y cruza toda la imagen | Lee como una grieta o un cable en el suelo: delata la malla | [Hip A] **costura o grieta** entre dos mallas contiguas (banda lateral o talud ↔ terreno) a una distancia fija del camino. [Hip B] sombra de un borde delgado elevado (p. ej. el «voladizo de pasto» `voladizo_pasto_m` del perfil B, o el borde de la banda) | Verificar primero con cámara libre y otra hora del sol: si la línea no se mueve con el sol es costura (A) y se corrige soldando vértices o con un faldón bajo la unión. Si se mueve, es sombra (B): quitar `castShadows` a esa malla o eliminar el voladizo | Geométrico (A) o iluminación (B) |
| S1-2 | **Sombra del auto casi negra** y con **bordes dentados** sobre el pasto | El suelo real a la sombra conserva color; el negro puro y el dentado son de motor gráfico | [H] los materiales salen con `ksAmbient 0.26`, `ksDiffuse 0.40` (`buildKN5`). [Hip] ambiente bajo → sombra casi negra; el dentado viene de la resolución del mapa de sombras y del pasto con alfa de CSP | Calibrar `ksAmbient`/`ksDiffuse` contra pistas Kunos de estepa o tierra (leer sus KN5) y exponerlos como parámetros por material; dejar el dentado a la configuración de sombras de CSP | Iluminación / materiales |
| S1-3 | **Franja más clara y recta** que atraviesa el campo paralela al alambrado | Un límite de color recto y paralelo al camino no existe en la estepa | [Hip] límite entre la textura del talud (`GRASS`, ribbon exterior) o la banda pintada y la textura del terreno (`tc_*`), con colores distintos y borde recto | Mezclar el borde con una máscara de ruido de 3–10 m de ancho (como ya se hace en otros límites) y tomar el color del mismo origen (terreno) en ambos lados | Materiales / terreno |
| S1-4 | Cordón visto de costado: **talud alto, liso y muy empinado**, con textura difusa | Parece un muro de pasto, no un lomo de ripio removido | [H] cresta a 45 % de una base de 0,8–1,5 m + altura de 0,25–0,55 m + profundidad del canal → cara interior muy inclinada. [Hip] la vista desde el campo amplifica la altura relativa | Limitar la pendiente de las caras (h:v ≥ 2 en el lado del campo), redondear la cresta y bajar el alto medio; sumar piedras o terrones como malla (no solo textura) | Geométrico |
| S1-5 | **Pasto verde lima uniforme**, con trama fina repetida y sin claros | No coincide con la estepa fueguina (ocre, oliva, matas, suelo desnudo) | [Hip] textura de pasto saturada + GrassFX de CSP sobre toda la superficie + `tint` del satélite que tira a verde | Paleta tomada de las fotos del lugar (ya existe `REFS.cal.verge`), menor saturación, máscara de suelo desnudo y claros | Materiales / vegetación |

### S2 (detrás del auto, mirando el camino)

| # | Qué se observa [H] | Por qué perjudica | Causa probable | Corrección en el generador | Tipo |
|---|---|---|---|---|---|
| S2-1 | **Dos cordones simétricos y continuos** a ambos lados, misma altura, hasta el horizonte | Firma inequívoca de pista generada | [H] mismos rangos en los dos lados; ruido de alta frecuencia y baja amplitud. [Hip] cortes poco visibles | Variación de **baja frecuencia** (50–300 m) independiente por lado: tramos sin cordón, con cordón alto o solo con franja; cortes reales (accesos, tranqueras ya ubicadas, alcantarillas) que bajan el cordón a cero en 3–8 m | Geométrico |
| S2-2 | **Vetas oscuras** a lo largo del canal y la cara del cordón derecho, en sombra | Parece suciedad o un error de render, no tierra | [Hip] auto-sombreado de los «terrones» (desplazamiento de 4–10 cm en malla fina) con un mapa de sombras de baja resolución, sumado al ambiente bajo de S1-2 | Bajar el ruido fino de la malla visual y llevar ese detalle a normal map; subir el ambiente; comparar con CSP sin sombras de alta calidad | Iluminación / geométrico |
| S2-3 | Textura del cordón **borrosa y estirada** a 1–3 m | La cámara ve detalle de cm; la textura tiene unos 5 cm/px a lo largo | [H] `sb_*` de 256 × 2048 px para 6,4 × 102,4 m. [Hip] el detalle multicapa (`ml_det_side`, mult 8) no alcanza a compensar | Más resolución a lo largo (tramos de 50 m o 4096 px) o más peso del detalle multicapa; medir densidad de texel objetivo ≤ 1,5 cm/px a 2 m | Materiales |
| S2-4 | Camino **uniforme**: sin huellas de rueda, sin centro más suelto, sin baches ni serrucho; el piso se ve borroso cerca del auto | Un ripio real muestra dos huellas compactadas más oscuras y lomo central suelto | [H] el generador ya tiene franjas físicas (lomo central suelto, huellas firmes) y máscara R/G/B en `rs_*`. [Hip] el contraste visual de esas franjas es demasiado bajo | Subir el contraste de la máscara de huellas (color y brillo), variar el ancho de las huellas a lo largo, sumar piedras sueltas en el lomo central | Materiales |
| S2-5 | **Cambio brusco de color** del campo (verde lima cerca, ocre lejos) y **puntos claros dispersos** en el horizonte | Mosaico visible; los puntos se leen como ruido | [Hip] textura cercana (pasto o GrassFX) frente a la lejana (`far`, satélite) con calibración de color distinta; los puntos podrían ser piedras u objetos sin LOD | Igualar la paleta cercana y la lejana (mismo origen de color); LOD o desvanecimiento por distancia de objetos chicos | Materiales / terreno |
| S2-6 | Luz de mediodía dura, cielo saturado; sin bruma de distancia apreciable | Poca profundidad atmosférica para un horizonte de 30 km | [Hip] `ext_config.ini` sin niebla ni bruma ajustada; depende del preset de clima de CSP | Proponer bruma y niebla por defecto en `ext_config` según la distancia del horizonte generado | Iluminación |

Lo que está bien **[H]**: salida y orientación del auto; escala del camino (ancho de un auto y medio); franja de ripio suelto en el borde izquierdo; alambrados con postes y separación creíbles; horizonte con lomadas suaves; sin triángulos ni escalones visibles en el terreno de estas dos vistas.

## 4. Ranking de los cinco problemas más importantes

1. **Cordones extruidos y simétricos (S2-1, S1-4).** Es lo que más delata la generación y requiere geometría.
2. **Sombras negras, dentadas y con vetas (S1-2, S2-2).** Afecta toda la pista; se corrige con parámetros de material y ajustes de malla.
3. **Pasto uniforme y saturado, sin vegetación de estepa (S1-5, S2-5).** La sensación de lugar depende de esto.
4. **Línea negra en el campo (S1-1).** Defecto puntual pero muy visible; puede ser una costura geométrica.
5. **Textura borrosa de cordones y camino de cerca (S2-3, S2-4).** Falta densidad de texel y contraste de huellas.

## 5. Causas técnicas probables (resumen)

| Causa | Estado | Afecta |
|---|---|---|
| Variación del cordón solo de alta frecuencia y baja amplitud; mismos rangos a ambos lados | [H] en el código | S2-1, S1-4 |
| `ksAmbient 0.26` / `ksDiffuse 0.40` fijos para casi todo | [H] en el código; [Hip] que sea la causa de la sombra negra | S1-2, S2-2 |
| «Terrones» desplazados en la malla visual (4–10 cm) | [H] en el código; [Hip] auto-sombreado con vetas | S2-2 |
| Textura de banda lateral de 2,5 × 5 cm/px | [H] en el código; [Hip] insuficiente de cerca | S2-3 |
| Límites rectos entre texturas de talud y terreno | [Hip] | S1-3, S2-5 |
| Costura entre mallas o sombra de un borde delgado | [Hip] (dos alternativas) | S1-1 |
| Paleta y saturación del pasto y GrassFX | [Hip] | S1-5, S2-5 |

## 6. Mejoras recomendadas para el generador (reutilizables)

Ninguna de estas mejoras toca el eje GPS, las alturas medidas, las pendientes, los peraltes ni los anchos del camino: todas actúan desde el borde del ripio hacia afuera, o sobre materiales e iluminación. La física de los costados (`physOnly`) y la banda visual deben seguir usando el mismo perfil.

1. **Cordón con estructura de dos escalas.** Las «secciones» de 50–300 m eligen un régimen por lado (sin cordón / cordón bajo / cordón alto / solo franja) con transiciones de 5–15 m. Encima va el ruido fino actual.
2. **Cortes del cordón ligados a elementos reales:** tranqueras (ya colocadas por `objetos.js`), accesos de OSM, alcantarillas en cruces de agua. El cordón baja a cero en 3–8 m.
3. **Asimetría por lado:** semillas y rangos independientes, más una regla de terreno (el lado alto de una ladera lleva cuneta más honda y menos cordón).
4. **Forma del cordón:** pendiente máxima de las caras (h:v ≥ 2 hacia el campo, ≥ 1,5 hacia el canal), cresta redondeada, alto medio un 20–30 % menor; los terrones pasan a normal map.
5. **Piedras y terrones como instancias** sobre la cresta y el canal (ya existe `placeStones` para el camino): pocas, agrupadas, con LOD.
6. **Materiales con parámetros por tipo:** `ksAmbient`/`ksDiffuse` calibrados contra pistas Kunos de tierra y expuestos en `config/`; saturación del pasto tomada de las fotos (`REFS.cal`).
7. **Límites de textura con máscara de ruido** entre banda lateral, talud y terreno, nunca a una distancia fija.
8. **Densidad de texel objetivo** para todo lo que se ve a menos de 5 m de la cámara (≤ 1,5 cm/px), con medición automática en el informe `MATERIALES.txt`.
9. **Vegetación de estepa:** matas (coirón) como instancias agrupadas con claros, suelo desnudo por máscara, variación de alto; densidad y paleta desde las fotos del lugar.
10. **Huellas del camino:** subir el contraste de la máscara existente (huellas más oscuras y compactas, lomo central suelto) y variar su ancho a lo largo.

Coherencia entre el visor y AC: los cambios de geometría van en `core.js` (los usan los dos). Los de material deben reflejarse en `PV` (visor) y en `buildKN5` con los mismos parámetros.

## 7. Parámetros frente a arquitectura

| Mejora | Con parámetros existentes | Requiere cambio de código o arquitectura |
|---|---|---|
| Alto, base y cortes del cordón (`cordon_alto_m`, `cordon_base_m`, `cortes_cordon`) | **Sí** (presets de borde `BR`) | — |
| Variación de baja frecuencia por secciones y asimetría por lado | No | **Sí**, `sideProf` (nueva capa de ruido por lado) |
| Cortes ligados a tranqueras, accesos y alcantarillas | No | **Sí**, conectar `objetos.js` y OSM con `sideProf` |
| Pendiente máxima y cresta redondeada | Parcial (anchos y altos) | **Sí**, restricción en el perfil |
| Terrones a normal map y piedras instanciadas | No | **Sí**, `sideBand` + pintado de `sb_*` |
| `ksAmbient`/`ksDiffuse` | No (fijos en `buildKN5`) | **Sí, chico**: llevarlos a `config/parametros_fisicos.json` o a un archivo de materiales |
| Saturación y paleta del pasto | Parcial (`tint`, `REFS.cal`) | Pequeño ajuste de la cadena de color |
| Bordes de textura con ruido | No | **Sí**, máscaras de terreno / banda |
| Resolución de `sb_*` | **Sí** (`SBP.NU/NV`, `SB_P`) con costo de memoria | Medición de texel en el informe |
| Matas de estepa | No | **Sí**, nuevo tipo de instancia (como `TREES`/`ROCKS`) |
| Bruma y niebla en `ext_config.ini` | Parcial | Plantilla de `cspExtConfig` por bioma |

## 8. Tareas propuestas para OpenCode (preparadas, NO enviadas)

Se envían cuando el exportador esté estabilizado y cerrada la validación de Río Grande. Todas empiezan en **solo lectura** (agente `plan`, sesión nueva en el repo principal). Cada una entrega un informe con archivo:línea y una propuesta; Claude revisa antes de implementar.

| ID | Tarea | Entregable verificable |
|---|---|---|
| OC-V1 | **Línea negra S1-1:** ubicar qué mallas comparten borde a la distancia del cordón hasta el campo (`sideBand`, ribbon `GRASS`, terreno) y si hay vértices sin soldar o T-junctions; revisar `castShadows` de `SIDEVIS_*`, voladizo `lip` y alambres | Lista de mallas y bordes candidatos, con la hipótesis A/B y la prueba para distinguirlas |
| OC-V2 | **Iluminación de materiales:** leer (sin modificar) 2–3 KN5 de pistas Kunos de tierra instaladas y tabular `ksAmbient`, `ksDiffuse`, `ksSpecular` y shaders frente a `buildKN5` | Tabla comparativa y rango propuesto por tipo de material |
| OC-V3 | **Cordón de dos escalas:** diseñar la capa de secciones por lado en `sideProf` sin cambiar el borde del ripio ni la física del camino | Diseño + lista de funciones afectadas + plan de tests (perfil idéntico en `x ≤ borde`) |
| OC-V4 | **Cortes reales del cordón:** cómo conectar tranqueras (`objetos.js`), accesos OSM y cruces de agua con `sideProf` | Diseño de datos y puntos de enganche |
| OC-V5 | **Densidad de texel y límites de textura:** medir cm/px de `sb_*`, `rs_*` y talud, y localizar los bordes rectos entre banda, talud y terreno | Tabla de texel y propuesta de máscara de ruido |
| OC-V6 | **Vegetación de estepa:** cómo agregar matas instanciadas reutilizando la infraestructura de `TREES`/`ROCKS`/`VEGCLASS` | Diseño + estimación de vértices y draw calls |

Reglas para todas: no tocar `-pbr`, no exportar, no regenerar Parque Nacional, no modificar archivos. Claude integra y ejecuta las regresiones: `node --test`, determinismo del KN5 (tres exportaciones iguales), comparación nodo a nodo del KN5 contra el último candidato (solo deben cambiar las mallas de costados, terreno o materiales previstos) y AC V1/V2.

## 9. Criterios visuales para verificar las mejoras

Juego de capturas fijo (mismas posiciones y hora, CSP igual): **km 0,1 / 0,8 / 1,6 / 2,5**, cada uno con **cabina, persecución y cámara libre lateral a 1,5 m de altura**, más una vista aérea a 30 m.

| Criterio | Medición | Objetivo |
|---|---|---|
| Asimetría de cordones | Alto de cresta izquierda/derecha a lo largo (del perfil exportado) | Correlación L/R < 0,3; al menos un 20 % del tramo sin cordón en algún lado |
| Variación a escala visible | Desvío del alto de cresta en ventanas de 100 m | Desvío entre ventanas ≥ 40 % del alto medio |
| Pendiente de caras | Del perfil exportado | h:v ≥ 2 hacia el campo en ≥ 95 % de las secciones |
| Cortes | Conteo por km | ≥ 1 en cada tranquera, acceso y alcantarilla detectados |
| Sombras | Luminancia media de pasto en sombra / al sol en la captura | ≥ 0,25 (hoy casi negro) |
| Costuras | Línea negra de S1-1 | Ausente en las 13 capturas |
| Bordes de textura | Límites de color rectos paralelos al camino de más de 20 m | Ninguno |
| Densidad de texel | cm/px a 2 m de la cámara en banda lateral y camino | ≤ 1,5 cm/px |
| Pasto | Saturación media frente a las fotos del lugar | Dentro de ±15 % de la mediana de las fotos |
| No regresión | `node --test`, KN5 determinista, comparación de nodos fuera de costados idéntica, AC V1/V2 | Todo PASS; eje, anchos, pendientes y peraltes sin cambios |

## Estado

- Auditoría: **completa para las 2 capturas disponibles**. Conviene ampliarla con capturas de cabina, cámara libre y otros km, sobre todo en cunetas profundas (tipo B) y lomas.
- Implementación: **planificada**, no iniciada. Se hará después de cerrar la validación del exportador (V2 pendiente de criterio) y según la prioridad que defina el usuario.
