# Prueba de Lucas — RBR tramo 7006 (23/11/2026 15:07)

Captura: `docs/evidence/captura_lucas_rbr_7006.png`. Textual:
> "El piso es muy superior a lo que se ve en AC, estoy conforme con ese piso en RBR, hay que trabajar todo lo demás. En RBR no tiene tantos baches, además es todo igual y parece asfalto, se comporta casi como asfalto, además no deja huellas ni levanta polvo."

## Conclusión para AC (importante)
El piso de RBR (textura fotográfica tileada a escala real) es **la referencia visual aprobada por Lucas** para el detalle de cerca. Confirma el diagnóstico de `RECHAZO_LUCAS_PISO_V5.md`: en AC hay que usar el mismo enfoque de textura tileada (+ máscara multicapa para la variación). **Primer paso del plan multicapa: igualar en AC el piso de RBR**, y recién después sumar variación, pozos y piedras.

## Pendientes RBR (nuevo tramo 7007; dejar 7006 como evidencia)
1. **Física: se comporta como asfalto.** Revisar en `.mat`/`track-7006_M.ini` qué tipo de superficie física se asigna al camino (tiene que ser ripio/grava suelta, con el agarre bajo y el deslizamiento de RBR para gravel), y lo mismo en cunetas/bordes (grava suelta más profunda) y pasto. Documentar el mapeo material → superficie de RBR que usa `rbr_construir.py` y corregirlo.
2. **Polvo:** con la superficie correcta, RBR debería levantar polvo. Revisar también el set de partículas (`Particles="Maps\ps_british"`): probar uno seco/de grava acorde a estepa y comparar.
3. **Huellas:** verificar si RBR/RSF soporta marcas de neumático en grava para mapas custom y qué requiere (material/flag). Si no lo soporta, documentarlo; no inventar.
4. **Más baches y variación:** mismo criterio que AC: pozos aleatorios con depresión real en la malla de colisión, distintos tamaños y densidades, huellas más marcadas; variación de color en el camino (ya no "todo igual").
5. **Talud/costados:** el talud verde de la izquierda se ve con polígonos y textura estirada; aplicar textura tileada de pasto/tierra. Revisar manchas oscuras al costado.
6. Generar por la vía real de la app (`addRBRPackage`), `chequeo_previo.py`, `CREAR_TRAMO_RBR.bat 7007`. No tocar `Tracks.ini` ni otros tramos.
