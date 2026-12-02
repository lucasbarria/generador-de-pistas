# Revisión Claude — Tarea D (perfilado + Nivel 1 p1) y assets etapa B (23/11/2026 13:25)

## Tarea D

**Perfilado: excelente, aprobado.** Conclusión clave: el 73 % de los 562 s es pintado procedural de texturas que van al KN5 (`buildRoadStrips` 308 s + `paintSideBands` 102 s). Coincide con la directiva (lo pesado al export). Adelantar **Nivel 1 punto 3 (diferir pintado al export con caché por tramo)** como próximo paso: es la ganancia más grande (meta vista previa < 60 s).

**Nivel 1 punto 1 (externalizar imágenes): aprobado con una corrección obligatoria.**
- Bien: `app.js` −80 %, bundle −61 %, compuerta ZIP PASS con tolerancia documentada y estricta.
- **Problema:** el informe dice que bajo `file://` las imágenes externas pueden dejar el canvas *tainted* y el export cae al **fallback procedural**. Lucas abre el generador como archivo local. Eso significa que, usado normalmente, el ZIP **saldría distinto sin avisar**. No es aceptable.
- **Corrección:** que funcione igual abriendo `index.html` por `file://`. Opción recomendada: cada imagen en su propio archivo `.js` (p. ej. `assets_ui/photo_tex.js` con `window.__ASSET_PHOTO_TEX='data:image/webp;base64,…'`) cargado bajo demanda con `<script>` dinámico (funciona en `file://`, no ensucia el canvas, mantiene el bundle chico). Si la imagen no carga, **error visible y export bloqueado**, nunca fallback silencioso.
- Agregar a la compuerta un export **por `file://`** además del HTTP.
- La medición de latencia con el agente de texturas en paralelo no es comparable: repetir las mediciones de D sin otros procesos pesados.

## Assets etapa B (modelos y pasto)

Revisé las hojas de contacto de los 12 modelos (vista frente, 3/4 y cenital, LOD0/1/2).

| Modelo | Veredicto | Correcciones |
|---|---|---|
| Tranquera | **Aprobada (1ª pasada)** | Ok forma y alambrado a los lados. Verificar escala en AC. |
| Guardaganado | **Aprobado (1ª pasada)** | Contrastar separación/diámetro de caños con IMG_7047 (celular de escala) y postes/baranda con 7045. |
| Mojón, cartel, poste | Ok para probar en AC | — |
| **Puente Bailey** | **Rechazado** | No se parece al real (IMG_6985/6986/6989/6990): los paneles laterales son **reticulados rojos altos** (~1,5 m, marcos rectangulares con diagonal en X), no barandas negras finas; tablero de tablones con dos huellas longitudinales; **defensas rojo/blanco a 45°** en ambas entradas; estribos con rampa de tierra. Rehacer desde esas fotos. |
| **Puente de hormigón** | **Rechazado** | La textura de hormigón parece camuflaje militar (manchas blancas/negras de alto contraste). Usar un hormigón gris uniforme derivado de fotos propias (cabezal de IMG_6973, marco de IMG_7046). Agregar la **baranda metálica naranja** de IMG_7048. |
| **Alcantarilla caño simple/doble/cajón** | **Rechazadas** | El caño entero queda **a la vista sobre una losa**. En la realidad (IMG_6973) el caño va **enterrado bajo el camino**; solo se ven los **cabezales** de hormigón y las bocas a los costados. Modelar solo cabezal + boca (+ tramo corto de caño visible dentro), y que el generador entierre el resto. Misma corrección de textura de hormigón. |
| **Galpón de chapa** | **Rechazado** | El techo está roto: los dos faldones no se unen y queda una canaleta negra abierta en la cumbrera. Hacer techo a dos aguas continuo con cumbrera, chapa ondulada (acanalada) y paredes de chapa; color gris-galvanizado o rojo óxido. |
| Pasto estepa seca (suelo) | Pendiente de AC | La hoja en plano se ve correcta en color; juicio final en el juego. |

Regla general para todos los modelos: **las medidas salen de las fotos de Parque Nacional** (`assets_fuente/fotos_parque_nacional/`, índice incluido); dejar de usar "supuestos de diseño" donde haya foto.

## Correcciones aplicadas (objetos_final)

Lote nuevo `20261123_objetos_final`, sin tocar este documento original ni las salidas v1/v2. Informe completo: `docs/texturas/20261123_objetos_final/INFORME_OBJETOS_FINALES.md`. Hojas: `docs/texturas/contact_sheets/objetos_final/` (12 PNG + `_INDICE.md`).

**Limitación visual:** este modelo NO puede ver imágenes. Se convirtieron las 11 fotos a PNG con `load_heic` y se intentó leer el montaje y IMG_7047 con la herramienta de imágenes, que respondió `this model does not support image input`. No se fingió inspección visual. IMG_7047 (funda declarada ≈149,5 × 74,5 mm) **no fue medida**: sin visión y sin focal en EXIF, la separación/diámetro de caños sigue siendo **SUPUESTO**; no hay cotas MEDIDAS ni CALCULADAS.

| Ítem | Estado | Detalle |
|---|---|---|
| Puente Bailey (6985/6986/6989/6990, +6987/6988 citadas) | Corrección aplicada, pendiente de ojo humano | Reticulados rojos altos con marco y X, tablero de tablones con dos huellas, defensas rojo/blanco a 45° en ambas entradas, estribos con rampa de tierra. |
| Puente de hormigón (6973/7046/7048) | Corrección aplicada, RGB naranja exacto SUPUESTO | Hormigón gris uniforme muestreado (164,0/162,5/157,0), sin camuflaje; baranda naranja. |
| Alcantarillas simple/doble/cajón (6973) | Corrección aplicada, pendiente de AC | Solo cabezal + boca + tramo corto (0,45 m supuesto); eje del caño en X, enterrado bajo la calzada del contexto. |
| Galpón de chapa | Corrección aplicada | Cumbrera continua, chapa acanalada, paredes de chapa; sin canaleta negra. Sin ID de foto de galpón en el índice. |
| Guardaganado (7045/7047) | Parcial — no cerrado | Texturizado, pero el contraste separación/diámetro con IMG_7047 queda PENDIENTE por la limitación visual. |
| Tranquera, mojón, cartel, postes, puente de madera | Texturizados, pendiente de AC | Escala 1:1 y pivote en suelo verificados en QA; juicio final en AC. |
| 7 ítems pendientes de verificación del informe v2 | No cerrados por medición | Ninguna cota lineal nueva; se mantienen como SUPUESTO declarado. |

QA: 36 FBX reimportados en Blender 5.3 con 0 caras degeneradas, UV presente, normales finitos, pivote en suelo y sin texturas faltantes; 12 hojas y 24 renders validados (dimensiones > 0, no vacíos). **No se ejecutó AC ni se hizo la escena de prueba**; se espera el aviso de Lucas.
