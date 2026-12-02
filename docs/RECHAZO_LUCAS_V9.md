# Rechazo de Lucas — v9 en AC (23/11/2026 20:09)

Capturas: `docs/evidence/v9_lucas_lateral.png`, `docs/evidence/v9_lucas_frente.png`.
> "Mejoró, falta todavía las líneas, donde se formen surcos que es donde más pasan los autos y no hay tantas piedras; fijate que todavía el piso tiene un patrón notable, en las fotos que hay en el drive se ve mejor; las cunetas no están del todo bien todavía, falta corregir; el horizonte tampoco, no me transmite al lugar. No aprobado."

## Lo que sí quedó (no tocar)
Grano del ripio, tono gris-beige, piedras 3D sueltas, sombra. Es la base.

## 1. Huellas y líneas (prioridad)
Referencia: fotos de Lucas (Drive/Parque Nacional y Río Grande): 6977, 6983, 7005, 7007, 7019–7021, 7038–7043, y las de bordes 7011, 7014, 7043.
- **Dos huellas** donde pasan las ruedas: más lisas, compactas, un poco más oscuras, **casi sin piedras sueltas** (ni textura de piedras grandes ni piedras 3D). Ancho ~0,4–0,6 m cada una, separadas ~1,5 m, que se desplazan y ondulan a lo largo del camino; en curvas se cierran hacia adentro.
- **Líneas longitudinales finas** (marcas de motoniveladora y del tránsito) a lo largo del camino, visibles a media distancia como en las fotos.
- **Cordón central y bordes** con ripio suelto y más piedras.
- Las huellas además con una leve depresión real en la malla (1–3 cm) que se sienta.

## 2. Patrón repetido notable
- Se ve la repetición del tile. Usar las 4 variantes + rotación/desplazamiento aleatorio por zona + máscara de mezcla con ruido de baja frecuencia (variación de tono cada 10–50 m) + detail fino. Verificar mirando el camino hacia adelante a 20–60 m: no debe distinguirse ninguna repetición.
- Es la misma tarea del piso aleatorio (`docs/PISO_ALEATORIO_RBR_AC.md`): adelantar la parte de variación de AC.

## 3. Cunetas y bordes (siguen mal)
En la vista lateral: franja gris lisa sin textura junto al camino, después una **pared vertical oscura** con textura estirada y un **corte duro** a la mitad (marrón | verde), luego pasto plano. En la vista de frente: el cordón derecho es un **muro oscuro con cara vertical y tope plano**, no un triángulo de ripio.
- El perfil de `docs/TAREA_CUNETAS_REALES.md` no se ve aplicado: rehacer la geometría (cordón triangular redondeado de 0,25–0,5 m, caras con pendiente, no verticales; cuneta con fondo; contratalud suave) y las texturas con UV en metros de mundo, sin estiramiento ni cortes.
- La franja lisa gris del borde (banquina) necesita la textura de ripio suelto/finos.
- Capturas de verificación obligatorias: vista lateral desde la ventanilla (como la de Lucas) y vista de frente a ras del cordón, comparadas con 6970/6972/7043.

## 4. Horizonte / entorno ("no me transmite al lugar")
- El terreno lejano es una textura marrón oscura manchada y ondulada que parece tierra removida. La estepa de Río Grande es **pasto amarillo-ocre seco con coirón**, horizonte largo y bajo, lomas suaves.
- Usar textura de pasto seco tileada + GrassFX en el campo cercano, tono ocre calibrado a las fotos, coirón disperso, y un perfil de horizonte con lomas suaves; cielo patagónico con nubes bajas y luz rasante.
- El alambrado está bien; agregar los elementos rurales ya pedidos (tranqueras, postes, carteles).

## Aceptación
Lucas manejando. Antes, Claude compara las capturas lado a lado con las fotos equivalentes (camino hacia adelante, lateral de borde, horizonte).
