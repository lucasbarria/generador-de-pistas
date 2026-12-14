# Tanda: barro, agua, clavos universales y huellas en nieve (12/12/2026)

## Diagnóstico inicial (test326)
- El barro se veía como ripio gris oliva. Causa medida en la textura final del barro (DDS): se armaba con una foto de tierra suelta con piedras (`det_dirt`) oscurecida; el color medio daba [56,51,40], con G/R 0,89 (oliva) e igual en todos los climas. Además usaba la UV de 8 m del ripio, así que las piedras salían al doble de tamaño.
- El agua del barro estaba pintada encima y era más oscura que el barro. En las referencias de Lucas el agua turbia se ve más clara que los lomos.

## Referencias de Lucas (12/12)
- Estructura del barro: surcos hondos con bordes desmoronados y agua en el fondo (foto f104cbb4). Del color, Lucas aclaró que no se toma: el barro es marrón.
- Clavos sobre hielo: rayas finas blancas paralelas (aae467c8).
- Nieve: surcos con dibujo fino y nieve desplazada con sombras azuladas (e024c49b).

## Cambios
| Tema | Qué se hizo | Archivos |
|---|---|---|
| Barro | `barroMix`: grano de la foto de tierra pasado a marrón, con manchones de barro saturado, compactado y removido que cambian según el clima; brillo húmedo localizado por píxel (`txMaps`); UV de 4 m | src/app.js |
| Agua del barro | tiras que terminan en punta y siguen la orilla; material propio `puddle_barro`, beige turbio más claro que el barro y con reflejo | src/agua.js, config/render/ac.json |
| Volumen del barro | surco visual de 13 cm con labio irregular de 6 cm, en una malla aparte sin colisión; surco físico moderado de 7,5 cm | src/rodadas.js, src/core.js |
| Clavos | sobre la capa de hielo en cualquier piso (`hieloAt(d,s)`); rayas finas paralelas que se recortan con la cobertura del hielo, a +10 mm | src/core.js, src/app.js |
| Nieve | atlas propio de huella: compactada lisa con dibujo fino, pared con sombra azulada y grumos; mezcla alfa real | src/rodadas.js, src/core.js, src/app.js |

Agentes: 5 implementadores en la nube (barro, agua, clavos, nieve y volumen). Cada cambio lo revisó e integró el coordinador.

## Pruebas en AC (test327–test330)
Capturas fijas en `/tmp/cap285`: barro_327, barro_nieve_328, clavos_329c y tanda_330.

| Ítem | Estado |
|---|---|
| Barro marrón (no ripio) | CORREGIDO Y APROBADO visualmente en capturas (test327) |
| Agua del barro | IMPLEMENTADO: se ve beige turbia, pero todavía como mancha. Falta que se lea como agua dentro del surco |
| Volumen del barro | IMPLEMENTADO — casi no se nota desde la cámara (test330) |
| Clavos sobre la capa de hielo | CORREGIDO: rayas finas y tenues en test330 |
| Huellas en nieve | IMPLEMENTADO — muy tenues en AC; falta contraste |
| FPS | PENDIENTE (no medido) |
| Física del surco del barro (7,5 cm) | NO VALIDADA: requiere manejo |
| Física del hielo (hielo_fisa / hielo_fisb) | NO VALIDADA: requiere manejo |

## Tests
`node --test tests/*.test.js`: 210 pass / 17 fail. Los 17 fallos son anteriores a esta tanda.

Tests nuevos: barro, barro_volumen, agua_barro, clavos_capa y nieve_huellas.

`clavos.test.js` se actualizó porque cambió el pedido: los clavos ya no van solo en el piso ICE.

## Fallas de proceso (para no repetirlas)
- Un script de la cola tenía el control de HEAD mal escrito: por reemplazar texto a ciegas.
- Otro script se mataba a sí mismo: el patrón de limpieza de procesos coincidía con su propio nombre.
- Un commit de clavos se llevó cambios a medio hacer del agente de volumen, porque trabajaba en paralelo sobre `app.js`. El commit siguiente lo completó y la exportación en la nube terminó bien.

## Pendientes
1. Agua del barro: que se vea más honda (borde oscuro mojado, más reflejo en el centro) y huellas de nieve con más contraste.
2. Medir FPS.
3. Pruebas de manejo de Lucas: hielo A/B y surco del barro.

## test331 (preparado, sin correr: PC apagada)
- Agua del barro: orilla oscura de barro empapado y centro más claro que refleja el cielo (la U de la malla cruza la tira); specular 0,6 / exp 90. Test `agua_barro_orilla`.
- Nieve: compactada [72,80,100], sombra [46,58,90], alfa 0,8; las huellas suaves tienen un piso de intensidad (0,35). En la vista previa de la nube (atlas sobre nieve base, ×2 como AC) se ven claramente más que en test330, sin ser dos líneas negras.
- Estado: IMPLEMENTADO — NO VALIDADO en AC. Nube: 212 pass / 17 fail (las 17 fallas viejas no cambiaron); generar + exportar barro04 OK.

## Más pasadas en curvas y salidas al pasto (12/12, pedido de Lucas)
- Sigue habiendo de 1 a 8 pasadas por todo el camino, aleatorias por semilla, y ahora se suman de 2 a 6 **pasadas de curva**. Solo aparecen en las curvas (entrada, vértice y salida), con líneas más dispersas que cortan o abren. Hunden la malla como una secundaria y valen para todos los pisos, incluidos los clavos sobre la capa de hielo.
- **Salidas:** en curvas cerradas (radio menor a ~50 m), con probabilidad de 30–85 % según el tráfico, una pasada se abre y la rueda de afuera sale de 0,3 a 1,7 m del borde y vuelve. Una de cada cinco corta por adentro. Fuera del camino se dibuja con calco de tierra arrastrada (barro sobre barro, nieve sobre nieve o hielo). Se apoya en el perfil lateral y no baja a la cuneta ni trepa el cordón (`fueraMax`).
- Las salidas son solo visuales: no cambian la malla física del camino ni la banquina.
- Tests nuevos: `rodadas_curvas` y `salidas_core`. Ajustados porque ahora estas pasadas salen del ancho o son locales a propósito: `rodadas` y `clavos`. Resultado: 216 pass / 17 fail; las 17 fallas son las viejas. 0 triángulos degenerados en 1,6 M triángulos de calcos.
- Estado: IMPLEMENTADO — NO VALIDADO en AC. La pista de prueba barro04 es recta, así que hace falta una pista con curvas cerradas para verlo.
