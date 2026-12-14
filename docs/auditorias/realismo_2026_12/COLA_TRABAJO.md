# COLA DE TRABAJO — realismo de superficies (para retomar sin repetir)

Actualizada: 11/12/2026, noche. Ver también `PENDIENTES_REVISION_LUCAS.md`.

## 1. Bloqueadas por autorización de Lucas
- Push de los commits locales.
- Nieve: seguir usando la foto IMG_1445 de Lucas o reemplazarla (anexo de referencias).
- Barro 6,5 cm / cordón de nieve más alto: dependen de que Lucas maneje y apruebe (cambian la malla física).

## 2. Independientes y ejecutables
- [hecho] Pruebas universales de rodadas y arreglo del borde (1b66bc0).
- [hecho] Análisis de referencias (06_REFERENCIAS_VISUALES.md).
- [hecho] Mapas normales de pisos de foto (5ae6326); falta verlos en AC.
- [ ] Terrones y material desplazado en 3D para barro (ref. 1, 11): piezas chicas sobre los labios, como `placeStones`.
- [ ] Calcos de rodada en las zonas de huellón (`rutAt`) y en circuitos cerrados (revisión independiente del 10/12).
- [ ] Vista previa ≠ export: la vista previa no usa las fotos de piso ni los mapas normales.
- [ ] Tramo largo de 20 km: la exportación falla sin mensaje después de 3 h (TRAMOS_LARGOS.md). Probar 8 km con registro de memoria.
- [ ] Procedencia de `foto_mud/snow/wet` en `assets_ui` (sin licencia documentada).
- [ ] App de telemetría CSP `tools/ac_apps/rg_superficies`: instalarla es un cambio en la PC de Lucas, preguntarle antes.

- [ ] BLOQUEADO (herramienta de captura): en pistas con curvas las vistas «window» caen fuera del camino (test285, test295). Arreglo propuesto: leer la posición y el rumbo reales de salida (nodo AC_PIT_0 del KN5) y armar las vistas desde ahí, no desde la estación supuesta.

## 3. Dependientes de las decisiones sobre los pisos
- Brillo final de nieve y hielo (después de ver test294).
- Ajuste fino del color de las rodadas por material (después de que Lucas las vea en movimiento).

## Cómo probar en la PC
Cola: `_tmp_e2e\cola\claude_testNNN.ps1` (se ejecuta en orden). Pista: `_tmp_e2e\tarea_j\superficies_rodadasN.pista.json`.
Vistas: `tools\pipeline\vistas_sup3.json` (pisos) y `vistas_rod3.json` (curvas). El auto aparece unos 38 m adelante del inicio.
