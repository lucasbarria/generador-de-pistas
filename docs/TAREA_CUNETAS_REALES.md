# Tarea F — Cunetas y perfil transversal real (pedido de Lucas, 23/11/2026 18:39)

> "¿Se puede poner otro agente para que revise las cunetas? Que las texturas de cunetas queden como las fotos. Que del centro del piso a la cuneta tenga un pequeño porcentaje de desnivel hasta la cuneta, donde se hace más o menos hondo, y de ahí sube nuevamente al pasto. Literalmente replicar las fotos, hacerlo real, con esa cuota de aleatoriedad."

Coordinador: OpenCode, que la asigna a un **subagente dedicado**. Auditor: Claude. Restricciones de siempre. Calidad juzgada en AC y RBR; el generador sigue liviano.

## Fuentes
- Fotos Río Grande IMG_6865–6909, sobre todo los bordes A/B/C/D ya estimados en `config/parametros_fisicos.json → costados.bordes_rio_grande` (6870–6899, con escala por la Saveiro y la funda).
- Fotos de Parque Nacional en `assets_fuente/fotos_parque_nacional/`: 6968, 6975–6977, 6982, 6983, 7005–7009, 7013–7018, 7032–7035.
- Rehacer la medición donde haga falta, con escala (funda del celular, ruedas) y declarando el error.

## F1 — Perfil transversal (geometría y física)
Desde el centro del camino hacia cada lado, independiente por lado y variando a lo largo del camino:
1. **Bombeo:** caída suave del centro al borde, 2–4 % (aleatorio por tramo, más plano en rectas largas, peralte natural en curvas).
2. **Borde/banquina:** franja de ripio suelto con caída un poco mayor y cordón de ripio de máquina donde las fotos lo muestran.
3. **Cuneta:** canal de profundidad variable (más o menos hondo según tramo: de casi nada a ~0,5–0,8 m donde corresponda), ancho variable, fondo redondeado o en V según tipo, con tramos sin cuneta (tipo D).
4. **Contratalud:** subida de nuevo al nivel del campo/pasto con pendiente variable; a veces el campo queda más alto que el camino, a veces al mismo nivel.
5. **Aleatoriedad con semilla:** los tipos A/B/C/D del JSON, cambiando cada 50–300 m con transiciones de ~20 m, independientes por lado, sin escalones ni cortes.
6. **Física:** que la caída se sienta (el auto se va hacia la cuneta si se sale), malla de colisión igual a la visual, superficie de la cuneta (grava suelta/tierra) distinta del camino.

## F2 — Texturas de cuneta como en las fotos
- Materiales tileables, desde fotos propias: fondo de cuneta (finos, tierra, a veces húmedo o con agua estancada), paredes (tierra con piedras, pasto que cuelga), cordón de ripio, pasto ralo del contratalud, coirón.
- Mismas compuertas que el piso: repetición, costuras, objetos extraños, escala real (~1 m), delight, brillo calibrado igual que el camino.
- Transición camino → banquina → cuneta → pasto **sin bordes notorios** (mezcla con ruido, igual que el pedido de piso aleatorio).
- Corregir de paso la franja con rayas de S2 (`rs_9`/`rs_10`).

## F3 — Editor
Agregar al editor de pisos (Tarea "piso aleatorio" §6): tipo de borde por lado y por tramo, profundidad y ancho de cuneta, bombeo, con semilla. En el visor, solo proxies livianos.

## Coordinación
- El subagente trabaja la geometría del perfil (`src/core.js` y lo que corresponda) y las texturas de cuneta (carpetas del agente de texturas). OpenCode integra y evita choques con el trabajo de materiales en curso (calibración 8b).
- **La geometría de conducción cambia a propósito:** la compuerta "geometría idéntica" se reemplaza para esta tarea por "geometría del eje y ancho del camino idénticos; perfil transversal y cunetas nuevos". Versión nueva de AC con nombre de 20 bytes y tramo RBR nuevo.

## Aceptación
- Capturas en AC desde el auto y laterales, comparadas lado a lado con las fotos de cuneta equivalentes (A, B, C y D).
- Corte transversal medido (perfil exportado) contra las medidas del JSON.
- Lucas lo maneja (AC y RBR) y decide.

## Agregado de Lucas (18:44) — el cordón triangular se mantiene
> "Con respecto a los bordes, en AC anteriormente era un triángulo y volvía a bajar al pasto; eso debería mantenerse, hacia el monte."

Fotos nuevas (18) en `assets_fuente/fotos_bordes_lucas_20261123/` (17 reales + 1 captura del juego, `juego_AC_IMG_6940.jpg`).

**Perfil principal en bosque/monte (el que más aparece en las fotos):**
camino (bombeo) → franja de ripio suelto y finos claros (0,8–2 m, piedras de 2–15 cm, alguna de 20–30 cm) → **cordón triangular** de ripio y tierra que deja la motoniveladora (alto ~0,25–0,5 m, base ~0,8–1,5 m, cresta irregular, con cortes, terrones y piedras) → **baja del otro lado** al pasto o al suelo del monte (nivel igual o un poco más bajo que el camino) → monte.
- El cordón no es un prisma perfecto: alto y ancho varían cada pocos metros, a veces se aplana o desaparece, a veces queda viejo y cubierto de pasto (6975, 6983, 7032).
- Escala: funda del celular en 6970 y 6972 (149,5 × 74,5 mm) para medir cordón y piedras.

**Qué está mal en el juego hoy (captura 6940):** la forma triangular está bien, pero la cara del cordón es una superficie lisa y oscura con textura estirada, la arista es demasiado filosa y recta, y del otro lado el pasto está estirado. **Mantener la forma, corregir el detalle.**

**Detalle a replicar:**
- Cara del cordón: textura de ripio y terrones (como 6970/6972), con piedras 3D sueltas al pie del lado del camino.
- Lado del monte: ramas secas, hojas, raíces y tierra gris (7039, 7036, 7042); tocones; plantas rastreras de hoja redonda cubriendo el polvo (6992, 6994, 7014, 7011); pasto alto y dientes de león amarillos (6968, 6970); arbustos calafate/murtilla.
- Borde ripio → pasto irregular, con la vegetación avanzando sobre el polvo (7011, 7014), nunca una línea recta.
- En estepa (Río Grande) vale lo mismo pero con pasto seco y coirón en vez de monte.

**Física:** el cordón tiene colisión real (se sube, hace saltar o encajar la rueda); la franja suelta tiene menos agarre que el centro.
