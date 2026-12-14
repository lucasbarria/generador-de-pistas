# ERRORES REPRODUCIDOS

## E2E — Auditoría independiente de la Fase 3 (13/12/2026)

Entorno: worktree `/tmp/wt_a`, HEAD `d81b1e8`. Chrome headless (`/usr/bin/google-chrome --use-gl=angle --use-angle=swiftshader`) con Playwright, servido con `python3 -m http.server`. Scripts y salidas fuera del repo, en `/tmp/aud3/` (`fase_a.py` … `fase_e.py`, `fase_*.json`, `export.zip`). No se corrigió nada.

Para exportar hizo falta un build completo: `python3 build.py --permitir-faltantes` en el worktree arma la app, pero la exportación falla al final («Falta el tile de bordes tf_cordon_ripio en el bundle»), porque faltan los `tf_*.dds` obligatorios. Se armó una copia en `/tmp/aud3/w` con esos recursos leídos del repo principal (solo faltaron 3 opcionales `*_v9/_v5/_v3.dds`) y la exportación se hizo con esa copia.

### Recorrido de la prueba y resultados comprobados

| Paso | Resultado comprobado | Estado |
|---|---|---|
| Abrir la app, `localStorage` limpio | carga sin `pageerror`; solo un 404 de recurso y un `ERR_CONNECTION_RESET` (OSM no respondió) | OK |
| Importar GPX, KML, GeoJSON y CSV sintéticos (41 puntos, 0,42 km, alturas base 100/200/300/400 m + 0,5 m por punto, lomo de 1,5 m) | los 4 formatos dan 41 puntos, primer punto `[-53.795, -67.82, base]` y último `[-53.7914, -67.8205754, base+20]`: coordenadas y alturas exactas | OK |
| `#gpsFile` con el GPX | se desvía a «GPX de referencia» (decisión del 10/12): no carga recorrido, `S.gpsTrack` vacío | conforme a diseño |
| Generar (recorrido marcado con los mismos puntos, ancho 6,5, cunetas en ambos lados) | 527,6 m (0,42 km + 60 m de largada + 45 m de llegada, línea 5470); «GPX cubre 81 %»; dentro del tramo del GPX `hs` sube 101,5 → 118,4 m (pendiente ≈ 4,8 %, la del GPX; el lomo de 1,5 m en 50 m queda suavizado por `hSmooth` 40, conocido GEO-12); 296 mallas | OK |
| Agregar edición (lomada 0,3 m en d = 150), deshacer, rehacer, confirmar | cuentas 0 → 1 → 0 → 1; la lista muestra «Lomada 0.3 m · 0.15 km»; tras regenerar, `hs` en d = 150 sube ≈ 0,3 m sobre los vecinos | OK |
| Autoguardado | ranura `generador-pistas-auto:0` + `:meta`, sin error | OK |
| Cerrar el navegador, volver a abrir, «Recuperar» | barra visible con fecha y nombre; `projectState()` recuperado idéntico al guardado salvo `inputs.envCordBase` `"1.10"` → `"1.1"` (ERR-E2E-04) | OK |
| Cargar el proyecto guardado (`loadProject`) en un perfil nuevo y regenerar | largo, `hs` (diferencia máx. 0,000 m), `W` y cantidad de mallas idénticos a la primera generación; edición, GPX de referencia (41 puntos con alturas), ancho, cunetas, entorno, `patrones: 2` y procedencia (`recon.route` «imported», 41 puntos) conservados | OK |
| Ida y vuelta con más datos (clima «lluvia», nieve + nieve en el camino, superficie, variante 3, bosque «estepa», sin cunetas; ediciones superficie MUD, salto «rampa», guardaganado, ancho) | `projectState → recargar → loadProject → projectState`: sin diferencias | OK |
| Proyecto viejo (sin `schema`, `meta` ni `patrones`) | abre con aviso «versión anterior… sin cambios en la pista»; `S.patronesV2 = false` y al guardar no aparece `patrones` | OK |
| Exportar ZIP corto (`EXPORT.hasFSAccess = () => false`) | 432 s, ZIP en memoria de 170,8 MB (KN5 155 MB), `S.lastZip` registrado; alineación minimapa 0,00 px, IA a ≤ 1,00 m del eje | OK |
| `tools/kn5_preflight.py export.zip` | «PREFLIGHT: OK»: 429 mallas, 49 materiales, 70 texturas (46 en uso), ninguna textura en uso de 4×4; avisos conocidos (texturas 512×8192, nodos SIDEVIS duplicados, faltan AC_START_0/AC_PIT_0 en el KN5 principal porque van en los de layout) | OK |
| LEEME.txt y LICENCIAS_DATOS.txt | LICENCIAS_DATOS coherente con lo usado (3 fuentes marcadas sin licencia verificada); LEEME con 2 inexactitudes (ERR-E2E-02) | ver abajo |

### Errores reproducidos

**ERR-E2E-01 · UX-03 · Gravedad MEDIA — la V2 no se entera de que cambió el GPX de referencia (ni el DEM propio ni las notas)**
- Reproducción mínima (`/tmp/aud3/fase_e.py`): abrir `index.html?ui=v2`, `loadProject(proyecto)`, `h0 = UIV2.huella()`; cargar otro archivo en `#gpsRef` (KML con alturas +100 m: `S.gpsRefTrack[0]` pasa a `[-53.795, -67.82, 200]`); `h1 = UIV2.huella()` → **`h0 === h1`**. Lo mismo con `S.userNotes`.
- Causa: `src/ui_v2.js` `huellas()` (l. ~266-273) arma la huella con los controles, `S.rodadas`, `S.texOpt`, entorno, `huellaGeo()` (recorrido, puntos, área, laterales, salida) y `S.edits`/`S.placed`. No entran `S.gpsRefTrack`, `DEM.custom` (`#demFile` está en `FUERA`) ni `S.userNotes`. El GPX de referencia cambia las alturas de la pista (el log dice «ahí la altura sale del GPX»).
- Efecto: después de generar, cambiar el GPX de referencia o el DEM deja la pista y el ZIP en «listo» con alturas viejas. Contradice el estado «huella completa» de UX-03.

**ERR-E2E-02 · AC-05 · Gravedad BAJA — el LEEME con layouts ida/vuelta no lista `data/surfaces.ini` y ubica mal la línea de IA**
- Reproducción: exportar con layouts (por defecto en este proyecto). En el ZIP los archivos están en `content/tracks/<slug>/ida/data/surfaces.ini` y `vuelta/…`; el LEEME no tiene la línea «data/surfaces.ini → agarre…», pero más abajo dice «Agarre: lo define data/surfaces.ini». Además lista «ai/fast_lane.ai» bajo la carpeta de la pista (en el ZIP solo existe `ida/ai/` y `vuelta/ai/`).
- Causa: `src/app.js` `leemeTexto`: `has(tr + 'data/surfaces.ini')` es una búsqueda exacta en la raíz de la pista, mientras `ai` y `cameras` sí buscan con regex en subcarpetas.

**ERR-E2E-03 · Gravedad BAJA (anterior a la consolidación) — entradas duplicadas en el ZIP**
- Reproducción: `export.zip` de la prueba tiene 82 entradas y solo 62 nombres distintos: `biblioteca/roca_piedra_grande_7006_{albedo,normal}.png` y `roca_gris_7013_{albedo,normal}.png` ×5, `lenga_*`, `L_REN_impostor_LOD2_atlas.png` ×2. 9,0 MB repetidos.
- Causa: `src/biblioteca.js` `exportarMallasZIP` (l. ~560-571): `pedir(tipo, extras)` junta los archivos por tipo; las texturas comunes a varios tipos de roca/lenga se agregan una vez por tipo. Al descomprimir con el Explorador de Windows aparece el aviso de reemplazar. `tools/kn5_preflight.py` no lo detecta (dice «CRC ok»).

**ERR-E2E-04 · Gravedad MUY BAJA — un control cambia su valor al cargar el proyecto**
- `inputs.envCordBase` se guarda como `"1.10"` y al recuperar o cargar queda `"1.1"`. No cambia la pista, pero el proyecto recién abierto ya no es idéntico al archivo (el autoguardado lo ve como cambio).

**ERR-E2E-05 · Gravedad BAJA (diseño) — un build con `--permitir-faltantes` falla recién al final de exportar**
- Con el `index.html` de `build.py --permitir-faltantes`, generar funciona y la exportación termina con «Error al empaquetar: Falta el tile de bordes tf_cordon_ripio en el bundle (build.py)» después de armar todo. `runExportZip` resuelve sin excepción y `#dl` queda en `#`. Es lo esperable con esa opción (SEG-04), pero el aviso podría darse al abrir la app.

### Observaciones (no son errores)

- Tamaño: 0,53 km → KN5 155 MB, ZIP 171 MB, 7 min de exportación en SwiftShader (contexto de AC-11/REN-05).
- La pendiente máx. 19 % del índice de dificultad cae en los 60 m de largada, fuera del GPX (DEM + desfase de 106 m contra alturas sintéticas que no coinciden con el terreno real). Con datos reales no debería pasar; no es reproducible como defecto.
- «Chequeo automático… sprites con alfa mal 4» se registra como error en `DIAG` en una generación normal (ruido en «Copiar diagnóstico»; ver UX-09 en `ESTADO_108_HALLAZGOS.md`).
- No se probó: pérdida real del contexto WebGL (REN-02), exportación por streaming con File System Access (UX-04), autoguardado con cuota llena (UX-06), nada en Assetto Corsa.

## Estado de las correcciones (coordinador, 13/12 23:00)
Cada corrección tiene un test que falla en `ca7d042` y pasa después, salvo donde se aclara.

| Error | Corrección | Test | Estado |
|---|---|---|---|
| ERR-E2E-01 (UX-03) | La huella incluye un id liviano del GPX de referencia, del DEM propio y de las notas | `ui_v2_estado.test.js` | CORREGIDO, sin validación en la V2 real con un GPX |
| ERR-E2E-02 (AC-05) | LEEME con rutas reales de layouts (`ida/data/surfaces.ini`, IA por layout) | `export_textos.test.js` | CORREGIDO |
| ERR-E2E-03 | Cada nombre se escribe una vez en el ZIP; el preflight avisa si el duplicado es igual y bloquea si difiere | `zip_duplicados.test.js`, `test_kn5_preflight.py` | CORREGIDO (la causa de fondo está en `biblioteca.js`) |
| ERR-E2E-04 | Se conserva el texto guardado del número (`1.10`) | `proyecto_formato_inputs.test.js` | CORREGIDO |
| ERR-E2E-05 | Sin cambio: con `--permitir-faltantes` la exportación falla al final por falta de los `tf_*`. Es el comportamiento buscado, porque el modo es solo para la nube | — | NO SE CORRIGE (por diseño) |
| CLI-04 en los extremos | Ventana simétrica para la hondonada: el hielo en los primeros 16 m de un arranque en subida pasa de 0,65 a 0,36 | `hielo_sitio_cli04.test.js` | CORREGIDO |
| SEG-08 (hielo → foto de nieve) | Fuentes por piso real | `export_textos.test.js` | CORREGIDO |
| GEO-07 (campos `_lip`… en `S.edits`) | Caché `saltoEf`; se limpian al guardar y al cargar | `geo07_formas_salto.test.js` | CORREGIDO |
| PROC-02/04 (`patronesV2` pegado en false) | «Borrar todo» y «Nuevo proyecto» lo vuelven a true | `patrones_sesion_proc02.test.js` | CORREGIDO |
| UX-09 (sprites como error) | Aviso, no error; el log `warn` tiene color | `avisos_trazado_cheq.test.js` | CORREGIDO |
| Calzadas que se pisan (geometría, Fase 3) | Aviso no bloqueante en `VALID.run`, `VALIDACION.txt` y el chequeo de cada generación | `avisos_trazado_cheq.test.js` | CORREGIDO |
| GEO-02: `hCapLat` despegaba la primera columna del costado (rajas de hasta 2,39 m en 17 semillas) | Encontrado y corregido por el agente de geometría | `geo_e4_costados` / barrido | CORREGIDO (67/67 corridas limpias) |
| CDET: detalle del cordón casi perdido con el perfil denso K2 (regresión) | Pies y cresta por geometría: el detalle pasa de 5 secciones a ~161 | `tarea_f_perfil.test.js` (deja de ser `todo`) | CORREGIDO |
| SIDEVIS duplicados en el KN5 | Sufijos `__2`, `__3`… | `kn5_export_preflight` | CORREGIDO |
