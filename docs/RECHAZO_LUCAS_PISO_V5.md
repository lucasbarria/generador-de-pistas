# Rechazo de Lucas — piso de v5 en AC (23/11/2026 14:56)

Lucas manejó `rio_grande_visual_v5` y mandó captura (chase cam). Textual:
> "No está aprobado, falta detalle, son todos píxeles estirados, no tiene nada de piso, muy blanco, nunca hay cambios de color, todo el piso es igual, parecen que los baches están puestos todos iguales, no tiene nada de aleatoriedad, los pozos no están sombreados."

Lo que se ve además en su captura: una **losa negra flotando** a la izquierda del camino al inicio (sobre el talud/cuneta), el talud izquierdo con pasto verde estirado, y piedritas sueltas todas iguales y repartidas uniformes.

## Diagnóstico (Claude)
El problema no es la foto: es **cómo se arma el material del camino**. Hoy el piso sale de texturas `rs_*` pintadas proceduralmente por tramos de 80 m (perfilado de la Tarea D). Una textura por tramo de 80 m no puede tener detalle de ripio: todo queda estirado y uniforme. Las fotos aprobadas casi no se ven.

## Cambio requerido (reemplaza el horneado `rs_*` del camino)
1. **Material de capas tileadas en el KN5**, con el shader multicapa de AC/CSP (`ksMultilayer_fancy` o equivalente, como usan las pistas de Kunos):
   - 3–4 capas fotográficas tileadas a escala real (~1 m por tile): ripio compactado v4b, ripio pedregoso v4, finos/cuneta v4, y huella compactada más oscura.
   - Una **máscara** (RGBA) de baja resolución por tramo que decide dónde va cada capa. La máscara sí puede ir por tramo (es barata); el detalle lo da el tileado.
   - Detail normal fino encima.
2. **Variación a gran escala:** huellas de las ruedas más oscuras y compactas, centro y bordes con ripio suelto más claro, zonas más húmedas/oscuras, parches de ripio nuevo vs viejo, cambios de tono cada 50–300 m. Siempre con semilla, distinta en cada tramo.
3. **Baches y pozos aleatorios:** tamaños, formas, profundidades y densidad variables (zonas con muchos, zonas sin), agrupados en las huellas y las curvas. Cada pozo con **sombreado**: depresión real en la malla + borde más oscuro/húmedo + AO, y la máscara oscureciendo el fondo.
4. **Piedras sueltas variadas:** distintos tamaños, rotaciones y colores; más en bordes y en el centro entre huellas, menos en las huellas; nada de grilla uniforme.
5. **Color/brillo calibrados a las fotos:** el camino no puede verse blanco. Mediana objetivo ≈ RGB 138/138/132 (P2) bajo la luz de AC; ajustar ksAmbient/ksDiffuse del material nuevo y verificar en captura.
6. **Defecto nuevo:** losa negra flotando al costado izquierdo al inicio (captura de Lucas). Encontrar la malla y corregir. Puede ser la misma causa que la franja negra de S2.
7. **Talud de pasto:** mismo criterio (tileado + variación), no una textura estirada.

## Relación con la Tarea D
Esto **reemplaza** el pintado `buildRoadStrips` de 80 m: el generador ya no tiene que pintar texturas grandes del camino, solo máscaras chicas. Es a la vez más realista y mucho más liviano (era el 55 % del tiempo de generación). Coordinar con el punto 3 del Nivel 1.

## Aceptación
- Capturas del pipeline (las 9 + primer plano + vista desde la cabina) comparadas lado a lado con fotos de Lucas del mismo tipo de camino.
- Se ven piedras nítidas cerca, huellas, cambios de color a lo largo del camino, pozos con sombra, nada estirado.
- **La aprobación final la da Lucas manejando en AC.** Las métricas no alcanzan para declararlo aprobado.
- Instalar en carpeta nueva de 20 bytes (`rio_grande_visual_v6`).
