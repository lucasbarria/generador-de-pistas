# Proyecto integral — realismo de superficies, física y huellas (desde 10/12/2026)

Directorio nuevo; no reemplaza informes anteriores. Base: HEAD `63facd3` en `integration/phase-2-final`. Sin push (no autorizado en este proyecto). Ejecuta: Claude (el documento nombra a OpenCode como coordinador; Claude cumple ese rol en esta sesión).

Antecedentes que se reutilizan (no se repiten):
- `docs/auditorias/superficies_2026_12/` (inventario, auditoría física, transiciones; commits 3bf2a04 y 63facd3).
- Informe de investigación del 10/12 (`INVESTIGACION_SUPERFICIES_AGUA_OBJETOS_2026-12-10.md`, entregado aparte; copia en `evidencias/`).
- `docs/TEXTURE_OPTIMIZATION_*.md` (TEXA–TEXF), `docs/TRAMOS_LARGOS.md`.
- `config/parametros_fisicos.json` (`_calibracion_ac_18_11_2026`: DIRT_ADDITIVE y DAMPING medidos en AC).

Faltante: la foto de referencia de tierra rojiza mencionada en el pedido no llegó a esta conversación (solo dos capturas de AC). Las huellas se calibran con las fotos de ripio del repo hasta recibirla.

## Matriz central (estado inicial → se actualiza al final)

| Problema | Evidencia existente | Estado inicial | Próxima acción |
|---|---|---|---|
| Pisos visualmente iguales | KN5 ux254 sin materiales asfalto/mojado/nieve/hielo/barro/tierra; `buildRoadStrips` no usa `matAt`; modo foto = 1 foto para todas las tiras | CONFIRMADO; arreglo parcial en 63facd3 (asfalto/mojado/nieve/hielo) | E2: material propio también para tierra y barro + texturas + transiciones |
| Física poco diferenciada | surfaces.ini instalado de ux254 completo; asignación malla→clave reproducida sin ambigüedad | Exportado CONFIRMADO; aplicado en AC sin medir | E1: telemetría por rueda + matriz de conducción |
| Inventario con valores erróneos (13 claves) | `PHYS.superficies` pisa `SURF` al compilar | CONFIRMADO | E1: inventario de valores efectivos |
| Huellas demasiado lisas | Hundimiento 1,2–3 cm; calco de 0,9 m flotando 12 mm con foto estirada | CONFIRMADO por código | E3: sistema procedural |
| Material desplazado | Piedras: menos en la huella (zona 'huella'); sin labios de tierra | Parcial | E3 |
| Agua sin física | Lámina sólida (POOL/PUDDLE/WATER) | CONFIRMADO | E4: proponer/implementar sin tocar la física actual sin pruebas |
| Líneas grises | Charco de huella gris opaco (PROBABLE) | Sin ubicación | E2/E4: revisar material `puddle` |
| Textura marrón desde el agua | Franja de barro de cuneta teñida (PROBABLE) | Sin ubicación | E2: revisar `OBJECTS_BARRO_CUNETA` |
| Escala de tranqueras y alcantarillas | Tranquera 4,0 m; cabecera 2,6 × 1,3 m para Ø 0,8 m | PROBABLE grandes | E5 |
