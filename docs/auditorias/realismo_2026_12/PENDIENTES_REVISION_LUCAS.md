# PENDIENTES DE REVISIÓN DE LUCAS — sesión nocturna 10→11/12/2026

Rama `integration/phase-2-final`. **No se hizo push ni despliegue.** Todo quedó en commits locales (lista al final).
Antes de cada cambio en la PC se guardó copia del original en `_tmp_e2e\backups_realismo_20261210\` (prefijo `antesNNN_`).

## 1. Necesitan una decisión tuya (no se ejecutaron)

| # | Qué | Por qué hace falta tu decisión | Opciones | Recomendación |
|---|---|---|---|---|
| A1 | **Push** de los commits locales | regla del proyecto: nunca sin tu autorización | hacer push / revisar antes | revisar las capturas y manejar `superficies_rodadas11`; después push |
| A2 | **Textura de nieve sacada de tu foto IMG_1445** | el anexo de referencias dice «no copiar fotografías como texturas finales», pero vos dijiste que lo que se ve real es lo de foto y rechazaste las nieves CC0 (7 y 8) | (a) seguir con tu foto (es tuya, sin problema de licencia); (b) una nieve CC0 nueva que apruebes; (c) nieve armada por código | (a): es tuya, la más parecida a tus fotos de rally. Solo dejá de usarla si querés cumplir el anexo al pie de la letra |
| A3 | **Surco de barro más hondo (4,5 → 6,5 cm) y lomo 1,6 → 2,6 cm** | la malla del camino es también la malla física: cambia cómo se maneja en barro | dejarlo / volver a 4,5 cm | dejarlo y validarlo manejando; si la suspensión golpea, volver atrás (`src/rodadas.js`, perfil `barro`) |
| A4 | **Cordón de nieve al costado (ref. 6)**: hoy 2 cm | más alto cambia la física en los bordes | 2 cm / 5–8 cm | probar 2 cm manejando antes de subirlo |

## 2. Lo que tenés que validar en Assetto Corsa (no se puede automatizar)

- Manejar `superficies_rodadas11` (la última versión) por los 9 tramos: asfalto, mojado, ripio, pedregoso, suelto, tierra, barro, nieve, hielo.
  - **Física:** agarre distinto en asfalto / hielo / barro, y si los surcos del barro y la nieve se sienten en la suspensión.
  - **Vista:** si las rodadas se ven bien en movimiento, si el dibujo del neumático en barro y nieve se ve natural, y si el hielo negro se ve como hielo.
- `curvas_rodadas3` (instalada en test295): rodadas en curvas, con trayectorias que cortan por adentro y que abren. **Las capturas automáticas no sirvieron**: en una pista con curvas las vistas caen fuera del camino (se calculan suponiendo dónde aparece el auto y hacia dónde mira). Hay que mirarla manejando.

## 3. Estado de los pisos (capturas reales de AC, auto quieto)

| Piso | Estado |
|---|---|
| Asfalto (foto CC0 1) | APROBADO en captura (test291–293): nítido, grietas, líneas |
| Asfalto mojado | APROBADO en captura (test291): bastante más oscuro que el seco |
| Ripio / pedregoso / suelto | sin cambios: la foto que ya aprobaste |
| Tierra colorada (fotos CC0 3–5) | IMPLEMENTADO, color correcto. Rodadas con el color de la tierra: falta ver la versión más clara (test292+) |
| Barro | IMPLEMENTADO: tu foto de suelo de la app, con el dibujo del neumático en las rodadas (test293) |
| Nieve | IMPLEMENTADO y visto en captura (test294): con el mapa normal ya se ve el relieve de la nieve |
| Hielo | rehecho como **hielo negro** (asfalto oscuro con escarcha, ref. 8–9). En test294 la escarcha son vetas finas a lo largo; con el reflejo, el hielo se ve gris medio. Lo tenés que juzgar vos |
| Mapas normales de los pisos de foto (ksPerPixelNM) | visto en captura (test294): el KN5 lleva asphalt/wet/clay/snow/ice con txNormal; se ven grietas, granos y el relieve de la nieve |

## 4. Hecho en segundo plano esta noche (independiente de tus decisiones)

- Análisis técnico de las 13 referencias: `06_REFERENCIAS_VISUALES.md` (las fotos no van al repositorio).
- 7 pruebas universales nuevas de rodadas (`tests/rodadas_universal.test.js`). Encontraron un defecto real: el labio de una rodada pegada al borde levantaba hasta 1 cm la columna del camino que comparte la banquina (raja o escalón). Corregido en `src/rodadas.js`.
- Vistas de captura corregidas: el auto aparece unos 38 m más adelante de lo que suponían las vistas (`vistas_sup3.json`, `vistas_rod3.json`).
- Pozos: el calco de pozo de ripio ya no se pega sobre asfalto, nieve ni hielo. No hay charcos de agua líquida sobre nieve ni hielo.

## 5. Pruebas

- Node: **170 aprobadas / 17 fallidas**. Las 17 son las mismas que fallaban antes de esta sesión (lista en `/tmp/inv/fails_now.txt`); ninguna nueva.
- Capturas de AC: test286–test295 en `tools\pipeline\runs\run_2026121*_cuneta_test02_live\capturas`.

## 6. Archivos tocados en la noche

`src/app.js`, `src/core.js` (sin cambios esta noche), `src/agua.js`, `src/rodadas.js`, `src/entorno.js`, `build.py`,
`config/render/ac.json`, `assets_fuente/pisos/*` (nuevo, con `LICENCIAS.md`), `tests/rodadas_universal.test.js` (nuevo),
`docs/auditorias/realismo_2026_12/03_PRUEBAS_EN_AC.md`, `06_REFERENCIAS_VISUALES.md`, este archivo y `COLA_TRABAJO.md`.
