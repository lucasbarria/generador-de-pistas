# tools/m8 — medición de la interfaz y del editor (M8)

Herramientas de la auditoría M8 (`docs/UX_M8_REBUILD/`). No modifican la app: la abren en Chrome headless, la usan por los
mismos caminos que la interfaz y miden. Sin red: el harness contesta elevación sintética y bloquea mapas/fotos.

Requisitos: `index.html` compilado (`python3 build.py [--permitir-faltantes]`; no se commitea), Chrome en
`/usr/bin/google-chrome` (o `CHROME_PATH`), Node 22. **Siempre** con `flock /tmp/chrome.lock` (un solo Chrome en la máquina).

| archivo | qué hace |
|---|---|
| `bench_m8.js` | carga, generación (etapas del registro), visor (mallas, triángulos, draw calls, ms por cuadro sincronizado, FPS girando), memoria y operaciones del editor (lomo, ancho, superficie, cuneta, huellones, árboles/objetos, densidad, deshacer/rehacer, guardar) con contadores de lo que se reconstruye. `--ops a,b` elige operaciones; `--ops ninguna` solo genera y mide el visor; `--perfil-cpu` agrega el top de funciones por operación |
| `driver_m8.js` | se inyecta en la página: operaciones y contadores (`window.__M8`) |
| `auditar_ui.js` | controles visibles antes de generar (modo simple/avanzado/`?ui=v2`) y capturas del editor por herramienta |
| `nucleo_escala.js` | costo del núcleo por largo, en Node (sin navegador) |
| `tabla_m8.py` | tablas Markdown a partir de los JSON de `bench_m8.js` |
| `cdp.js`, `fixtures.js` | copias de `tools/estabilidad/` (rama estabilidad-largos): Chrome por CDP sin red y proyectos sintéticos (no son caminos reales ni Parque Nacional) |

Ejemplos:

```sh
python3 build.py --permitir-faltantes
flock /tmp/chrome.lock node tools/m8/bench_m8.js --tipo mixto --km 3 --out /tmp/m8/corto.json --perfil-cpu
flock /tmp/chrome.lock node tools/m8/bench_m8.js --tipo mixto --km 6 --out /tmp/m8/largo.json --tope-s 1200
node --expose-gc --max-old-space-size=3000 tools/m8/nucleo_escala.js --km 3,6,10,20,40 --out /tmp/m8/nucleo.json
python3 tools/m8/tabla_m8.py /tmp/m8/corto.json /tmp/m8/largo.json
flock /tmp/chrome.lock node tools/m8/auditar_ui.js --out evidencias/m8/antes
```

Para el «después» de M8 se corren los mismos comandos sobre el `index.html` nuevo (`--html`) y se comparan las tablas.
Las operaciones usan la API actual del editor (`edSelect`, `edStartDrag`/`edApplyDrag`/`edEndDrag`, `#vpMake`, `obRefresh`);
cuando M8 cambie esa API, `driver_m8.js` debe sumar las operaciones equivalentes manteniendo los mismos nombres.
