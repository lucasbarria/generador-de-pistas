# Paso A — v8: paridad con RBR para aislar iluminación / normales

Hipótesis (Claude, 2026-11-23): el patrón de v7 (calzada oscura con manchas
claras que miran al sol, campo blanquecino, cámara en cabina) apunta a
**iluminación / normal maps inválidos**, no al albedo. v7 fue auditado con
albedo tileado y multicapa correctos en el KN5, pero se ve peor que v6.

## Plan acordado

1. **Paso A (este documento):** copia `rio_grande_visual_v8` con el mismo albedo
   tileado, `ksPerPixel` + `txDiffuse`, **sin normal map**, `ksAmbient 0.26` y
   `ksDiffuse 0.40`. Una corrida corta con cámara **F5 fija**. Si se ve como RBR
   7006, la causa queda confirmada.
2. Paso B: reintroducir la máscara multicapa (normal plano, `detailNMMult=0`),
   una captura.
3. Paso C: reintroducir el normal, una captura.

## Cambio implementado

`src/app.js` acepta `exportMaterial` en el proyecto:

- `flat` → `DETAIL.of()` devuelve null y `hasNormal()` devuelve false: todos los
  materiales de suelo salen como `ksPerPixel` con un solo slot `txDiffuse`;
  no se emiten texturas `ml_*`, `mk_*` ni `*_nm.dds`.
- `ml_nm0` → multicapa con normal plano y `detailNMMult=0` (paso B, ya cableado).
- `full` → comportamiento v6/v7 intacto (por defecto; ningún proyecto existente
  cambia).

El albedo tileado (`rs_*.dds`, 64×512, ganancia `[0.72, 0.7, 0.64]`) y
`ROAD_MACRO_GAIN=0.88` **no se tocan**: solo se cambia el shader y el normal.
Los valores `ksAmbient`/`ksDiffuse` ya eran 0.26/0.4 en
`config/parametros_fisicos.json`.

Proyecto: `_tmp_e2e/rio_grande_visual_v8.pista.json` (20 bytes, derivado de v7).
Bundle: `index.html` regenerado con `python build.py` → `2026.11.23+191f099`.
Regresiones: 119/119 `node --test tests/*.test.js`, 51/51 `unittest tests/pipeline`.

## Cámara

El pipeline fijaba por defecto `--camera-base-key F4` (cabina/onboard), de ahí
que las capturas v7 quedaran en cabina. Para v8 se usa `--camera-base-key F5`
(capó) y se envía con `--allow-camera-keys`, que conserva
`ACTION_CHANGE_CAMERA.KEY` en el perfil aislado. No se toca el perfil personal.

## Resultado (23/11/2026)

### Export y KN5

ZIP `_tmp_e2e/v8_export/rio_grande_visual_v8.zip`, 176.543.518 bytes,
`verification=true`, SHA256 `2B916E9A8F367C4D4414BFBDB8BCAE5B3978FC78B4A4A295106E154FF9C88704`.
KN5 válido: 143 texturas, 143 materiales, 1365 mallas. Shaders: 140 `ksPerPixel`,
3 `ksPerPixelAT`. **0 texturas `ml_*`, `mk_*` o `*_nm.dds`**. `rs_0`, `tc_0_0`,
`sb_L_0` tienen un único slot `txDiffuse`. La geometría y el albedo tileado son
los mismos que v7.

### Corrida P1-bis corta

- Run 1 (`run_20261123_171114_253004_...`): cortado por un **falso positivo** del
  monitor: con F5 (capó) el ROI central caía sobre el auto azul, no sobre el
  camino. El auditor C3 passó las dos capturas; el fallo posterior fue causado
  por el corte.
- Run 2 (`run_20261123_171743_596178_...`): cámara F5, 7 sectores, **C3 PASS en
  los 7, fallos=0**. `fps_medido_ac`: media 354,95 / mín 287,0. AC cerrado, lock
  libre, `race.ini` personal con SHA
  `B3F583A61DD2F71CD49965EF2D22CEF3864EC64770C6803C6E9815CB39618867`.

C4 quedó en FAIL por la configuración deliberadamente corta, no por defectos:
`capturas_validas` 7/9 (se pidió `--no-laterales`), `fps_sin_regresion` sin
`--perf-base` y `artefactos_no_regresan` sin `--before-captures`.

Mediana de calzada tomada en los **costados** de la imagen (el centro es el
capó), luminancia entre paréntesis:

| captura | RGB | Y |
|---|---|---|
| v7 sector 1 (multicapa+normal) | `[40, 58, 78]` | 54,4 |
| v8 sector 1 | `[216, 206, 176]` | 205,6 |
| v8 sector 2 | `[141, 140, 94]` | 135,1 |
| v8 sector 3 | `[216, 208, 179]` | 207,1 |
| v8 sector 4 | `[216, 206, 176]` | 205,6 |
| v8 sector 5 | `[220, 211, 180]` | 210,2 |
| v8 sector 6 | `[218, 210, 180]` | 209,0 |
| v8 sector 7 | `[227, 219, 191]` | 218,2 |
| RBR 7006 aprobada (referencia) | `[142, 137, 126]` | ~138 |

### Conclusión

**Causa confirmada en lo esencial:** con el mismo albedo y la misma geometría,
sacar el shader multicapa y el normal elimina por completo el camino negro
(v7 `[40,58,78]` → v8 `[216,206,176]` en el mismo punto). No era el albedo ni
`ksAmbient`/`ksDiffuse`: era el pipeline multicapa/normal.

**Falta calibración, no paridad cromática:** 6 de 7 sectores v8 quedan ~70–80
por encima de la referencia RBR; solo el sector 2 (`[141,140,94]`) está cerca en
luminancia. Es decir, el detalle multicapa estaba oscureciendo de más y al
quitarlo el piso quedó claro. La comparación visual definitiva la hace Lucas con
`hoja_contacto.png` y las capturas del run 2.

### Siguiente paso (según el plan de Claude)

Paso B (`exportMaterial: "ml_nm0"`): reintroducir máscara multicapa con normal
plano y `detailNMMult=0`, una captura; después el paso C con el normal. Recién
después se toca la calibración de ganancia.

El pedido ampliado de Lucas (catálogo de suelos, RBR 7008, editor de pisos,
compuerta anti-bordes) queda **después** de cerrar esta paridad, según el orden
que él indicó.
