# Piso aleatorio — pedido de Lucas (23/11/2026 17:07), aplica a RBR y AC

> "¿Qué le falta al piso de RBR para que sea perfecto? Falta aleatoriedad, era el mismo patrón, misma cantidad de piedras, falta que el relieve se traslade a la textura, menos gris, o que una parte sea gris, después marrón, después marrón claro, marrón más negro sin piedras. Aleatoriedad quiero."

Base: el piso de RBR 7006/7007 (foto tileada) está aprobado como punto de partida. Lo que falta:

## 1. Paleta de suelos (agente de texturas, desde fotos propias)
Generar 5–6 materiales tileables de ~1 m, con la misma escala y el mismo pipeline de compuertas (repetición, costuras, objetos extraños):
| ID | Aspecto | Fuente sugerida |
|---|---|---|
| S1 gris compactado | ripio gris con piedras (el actual) | compactado oeste v4b |
| S2 gris pedregoso | más piedras grandes | pedregoso este v4 |
| S3 marrón | tierra marrón con grava fina | fotos Río Grande marrones (6865–6909) / Parque Nacional (7005–7008, 6971, 6972) |
| S4 marrón claro | finos secos, polvo, pocas piedras | cuneta finos v4 / 7019–7021 |
| S5 marrón oscuro | tierra húmeda/compacta **sin piedras** | huellas oscuras de 6965, 7019, 7038–7042 |
| S6 huella | compacta, lisa y más oscura, con marcas de rodado | 6965, 7019 |
Cada uno con 3–4 variantes (desplazamiento cíclico) para romper repetición.

## 2. Distribución aleatoria (con semilla, distinta en cada tramo)
- **A lo largo del camino:** zonas de 30–300 m que pasan de un suelo a otro (gris → marrón → marrón claro → marrón oscuro…) con transiciones de 5–20 m, sin patrón fijo.
- **En el ancho del camino:** dos huellas (S6/S5) de ancho y posición variable, centro y bordes con material suelto (S1/S2/S4), cordón de ripio suelto en los bordes.
- **Manchas locales** de 1–10 m: parches más oscuros/húmedos, parches de ripio nuevo más claro.
- **Rotación/desplazamiento aleatorio del tile** por zona y variantes, para que nunca se vea el mismo patrón.
- **Densidad de piedras variable:** zonas con muchas, zonas casi sin piedras (S5), más en bordes y entre huellas; las piedras 3D (scatter) con la misma lógica, tamaños y colores variados.

## 3. El relieve se traslada a la textura
Hornear desde la geometría real (pozos, roderas, lomo central, cordones) un mapa de oclusión/curvatura que modula el color:
- Fondo de pozos y roderas: más oscuro y más húmedo (S5), sin piedras sueltas.
- Bordes de pozo y crestas: más claros, con piedras sueltas acumuladas.
- En AC: ese mapa va en el canal de la máscara multicapa + AO. En RBR: como color de vértice o mezcla de texturas, según lo que soporte el exportador 0.3.3 (verificar y documentar; si no soporta mezcla, cortar el camino en segmentos con distintos materiales y transición por geometría).

## 4. Menos gris
Calibrar contra fotos de Lucas: la mediana global del camino debe tirar a gris-marrón, no gris neutro. Medir el color por zona en las capturas y compararlo con las fotos de cada material.

## Orden
1. Agente de texturas: paleta S1–S6 con hojas de contacto (las reviso yo).
2. RBR primero (el piso de RBR ya funciona): tramo nuevo **7008** con distribución aleatoria + relieve horneado + piedras variables. Lucas lo prueba.
3. AC: lo mismo sobre el material multicapa, cuando la paridad con RBR (v8) esté confirmada.
4. Aceptación: lo decide Lucas manejando. Capturas comparativas 7007 vs 7008 desde la misma posición.

## Agregado de Lucas (17:15)
> "Una vez terminado hacé una auditoría de las texturas, y si ves viable agregar más mirando las fotos que envié, agregá; cuantas más tengamos mejor. Además deberíamos poder modificar todos los pisos en el generador; tener en cuenta que no quiero que sea notorio el cambio."

### 5. Más suelos (catálogo ampliado)
- Revisar **todas** las fotos de Lucas (Río Grande IMG_6865–6909 en `presets/pisos/ripio_rio_grande/fotos_referencia/` y HEIC originales; Parque Nacional en `assets_fuente/fotos_parque_nacional/`) y extraer todos los suelos viables, no solo S1–S6. Ejemplos: ripio de bosque con hojas/ramitas (7008–7012), tierra con raíces, cordón de ripio de máquina, banquina con pasto ralo, barro seco con grietas, ripio con polvo blanco (7020/7021), piso de curva con banco de ripio.
- Cada suelo: ficha con foto de origen, zona (estepa / bosque / ecotono), tile en metros, variantes y compuertas (repetición, costuras, objetos extraños).
- Claude audita el catálogo completo con hojas de contacto antes de integrarlo.

### 6. Editor de pisos en el generador
- **Biblioteca de suelos**: elegir qué suelos usa cada tramo o zona, con porcentajes de mezcla y "más/menos piedras", "más/menos huellas", "más húmedo/seco", tono (más gris ↔ más marrón).
- **Pintar por tramo**: seleccionar un rango del camino (desde–hasta en metros) y asignarle un suelo o una mezcla; también cunetas, banquinas y talud.
- **Semilla** para regenerar la aleatoriedad sin cambiar lo que se pintó a mano.
- Todo se guarda en el proyecto y se exporta igual a AC y RBR.
- Respeta la directiva de liviandad: el visor muestra colores/proxies chicos; las texturas completas solo en el export.

### 7. Que el cambio no se note
- Todas las texturas normalizadas a la misma escala, el mismo brillo medio y la misma iluminación (delight), para que al mezclarse no aparezcan bordes.
- Transiciones largas y con ruido (no líneas rectas ni fundidos lineales), de 5–20 m a lo largo y difusas en el ancho.
- Ningún cambio de tono brusco: diferencia de luminancia entre suelos vecinos acotada y verificada en las capturas.
- Compuerta: detector de bordes de transición en las capturas (cambio de color en línea recta = FAIL).
