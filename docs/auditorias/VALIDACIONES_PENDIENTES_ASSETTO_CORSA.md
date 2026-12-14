# Validaciones pendientes en Assetto Corsa

Fecha: 13/12/2026. Base: `d81b1e8`. Agente de consola (Fase 3).

## Exportación

El preflight sobre los KN5 reales de test373 (`curvas_rodadas19`) y test374 (`superficies_barro23`) dio **OK**, con los cuatro avisos que se ven abajo (`docs/coordinacion/REGISTRO_COLA.md`, filas test373/test374). Las dos pistas cargaron y se capturaron en AC, así que ninguno de los avisos bloqueó la carga.

| Aviso | Clase | Qué se hizo |
|---|---|---|
| Nodos `SIDEVIS_L_3/4/7` y `SIDEVIS_R_3` repetidos ×2 | **Error corregido** (advertencia en AC) | Se renombran al escribir el KN5 + tests |
| Faltan `AC_START_0`, `AC_PIT_0`, `AC_HOTLAP_START_0` en el `.kn5` principal | **Falso aviso** (diseño multi-layout) | El preflight ahora junta los nodos por layout + tests |
| 18 texturas de 512×8192 | **Advertencia** (memoria de video), no bloqueante | Documentado |
| `far_terreno` con radio de ~21 km | **Por diseño** | Pasa de aviso a info en la auditoría + test |

### 1. Nodos SIDEVIS repetidos (corregido)

- **Causa:** `core.js` (`sideBand`, ~línea 1320) llama a cada banda `SIDEVIS_<lado>_<pieza>` con `pieza = floor(d / 100 m)`. El mapa de piezas se crea de nuevo en **cada tramo de costado**. Un tramo nuevo empieza cuando cambia el piso, la humedad (DITCHMUD/DITCHROCK) o cuneta↔banquina. Si dos tramos del mismo lado comparten una pieza de 100 m, el nombre sale dos veces. Las dos mallas usan el mismo material `sb_<lado>_<pieza>`, lo cual es correcto.
- **¿Es un error?** Sí. AC carga igual, como se vio en test373/374. Pero un nombre de nodo repetido es ambiguo para todo lo que busca un nodo por nombre: secciones de `ext_config` de CSP, editores de KN5 y la propia auditoría. En el código no hay ninguna referencia por nombre exacto a `SIDEVIS_*` (todas usan el prefijo `^SIDEVIS_`), así que renombrar no rompe nada.
- **Arreglo** (`src/app.js`, alcance de escritura del KN5): `kn5NodeNames(meshes, reservados)`.
  - La primera aparición conserva el nombre. Las siguientes salen como `__2`, `__3`… y no pisan un nombre que ya exista.
  - **No** se tocan las mallas físicas (`<número><CLAVE>`, cuyo nombre es la clave de superficie y ya sale único de los contadores) ni los puntos `AC_*`.
  - `buildKN5` escribe esos nombres. El material, la geometría y el orden no cambian.
- **Tests:**
  - `kn5_export_preflight.test.js`, «Fase 3: nombres de nodo del KN5 únicos con mallas reales»: usa `Core.buildRoute` con un cambio de piso a mitad de pieza y reproduce `SIDEVIS_L_6` y `SIDEVIS_R_6` ×2. Después de `kn5NodeNames` no quedan repetidos y las físicas siguen intactas.
  - El test headless AC-01/AC-02 exporta un KN5 real con dos `SIDEVIS_L_3` y el preflight ya no avisa «nodo duplicado».
- **En AC:** falta exportar una pista y comprobar que el preflight no muestra «nodo duplicado». No hay riesgo de carga.

### 2. AC_START_0 / AC_PIT_0 / AC_HOTLAP_START_0 en el `.kn5` principal (falso aviso)

- **Cómo los escribe la app (`src/app.js`):**
  - **Con layouts** (tramo abierto con «ida y vuelta», la opción por defecto: `useLayouts`, ~línea 6917): el `.kn5` grande se escribe con `noEmpties` y **sin** puntos. Cada layout lleva un `.kn5` chico (`spawnKN5`): `<pista>_ida.kn5` con `R.spawnList` y `<pista>_vuelta.kn5` con `routeEmpties` del recorrido invertido. Esos `.kn5` traen `AC_START_k`, `AC_PIT_k`, `AC_HOTLAP_START_0` y `AC_AB_START/FINISH_L/R`. `models_<layout>.ini` carga los dos archivos (`MODEL_0` es el grande y `MODEL_1` el del layout).
  - **Sin layouts** (circuito cerrado, modo área o la casilla apagada): los puntos van en el `.kn5` principal (`routeEmpties` o `areaEmpties`).
- **Qué necesita AC:** que los nodos estén en algún `.kn5` del layout que carga, porque AC arma el layout con todos los modelos de `models_<layout>.ini`. No tienen que estar en el principal. Las capturas de test373/374 se cargaron así.
- **Arreglo del falso aviso** (`tools/kn5_preflight.py`, `revisar_layouts`):
  - Lee cada `models_<layout>.ini` del ZIP y junta los nodos `AC_*` de los `.kn5` que nombra. `kn5_auditoria.py` ahora devuelve `info['nodos_ac']`.
  - Si **todos** los layouts que usan el `.kn5` grande traen salida, pits, hotlap y cronometraje, el aviso de ese `.kn5` se reemplaza por `info['nodos_de_AC'] = 'en los .kn5 de los layouts: ida, vuelta'`.
  - Si un layout no trae algún nodo, el aviso queda en el layout **y** en el `.kn5` grande.
  - Un `FILE=` de `models_*.ini` que no está en el ZIP **bloquea**: AC no tiene ese modelo.
  - Un `.kn5` suelto, sin ZIP, sigue avisando como antes.
- **Tests:** `tests/test_kn5_preflight.py`, con 4 casos nuevos (kn5 suelto, layouts completos, layout sin `AC_PIT_0`, layout con el `.kn5` faltante).
- **Bloqueante o advertencia:** hoy, advertencia de un layout. **Sin verificar en AC:** qué pasa si de verdad falta `AC_PIT_0` en un layout (lo esperable es que AC no tenga dónde poner el auto). Por eso el preflight lo sigue avisando, pero solo para el layout que falla.
- **En AC:** falta pasar el preflight nuevo por el ZIP de test373 o test374. Tiene que mostrar `layout ida: …kn5, …_ida.kn5` y `layout vuelta: …` sin «falta nodo de AC».

### 3. 18 texturas de 512×8192 (advertencia)

- **Qué son:** las bandas de costado `sb_L_k` y `sb_R_k` (`SBP = { NU: 512, NV: 8192 }`, `src/app.js:4144`). Hay una por lado cada 100 m (`SB_P = 100`, `core.js:1301`). 18 texturas son 9 piezas por lado, más o menos 0,9 km de costado.
- **Límite de DX11:** según la tabla de Microsoft, la dimensión máxima de textura 2D es **16384** en los niveles de función 11_0 y superiores, y **8192** en 10_0 y 10_1. Con 9_3 baja a 4096 ([Direct3D feature levels](https://learn.microsoft.com/en-us/windows/win32/direct3d11/overviews-direct3d-11-devices-downlevel-intro), [Resource Limits](https://learn.microsoft.com/en-gb/windows/win32/direct3d11/overviews-direct3d-11-resources-limits)). 8192 entra **justo** en las placas de nivel 10 y sobra en las de nivel 11. Por tamaño **no** es bloqueante. Para que fallara haría falta una placa de nivel 9, que no corre DX11 completo.
- **El riesgo real es la memoria de video, no el tamaño:**
  - Cada banda pesa **2,80 MB** en DXT1 con mipmaps (`docs/TEXTURE_OPTIMIZATION_BASELINE.md`, tabla `sb_L_0.dds`).
  - Cuenta (no medida en AC): 2 lados × 10 piezas por km × 2,80 MB ≈ **56 MB por km**. Con 10 km (`WARN_KM`), unos **560 MB** solo de bandas.
  - Por encima de 10 km entra el perfil «tramo largo» (`LARGO.SB` = 256×4096, ≈ 0,7 MB por pieza). Con 20 km son unos 280 MB y con 50 km unos 700 MB.
  - En una placa de 2 GB, sumado al resto de las texturas y a CSP, eso puede causar tirones o que AC cierre al cargar.
- **Alternativas** (no aplicadas: cambian el aspecto aprobado del costado):
  - (a) Bajar a 512×4096 entre 5 y 10 km.
  - (b) Agrupar dos piezas por textura.
  - (c) Un selector de calidad de costados en la exportación.
- **En AC:** medir la memoria de video (contador de CSP o del sistema) con un tramo de 10 km en la PC de Lucas y, si se puede, en una placa de 2 GB.

### 4. `far_terreno` con radio de ~21 km (por diseño)

- **Qué es:** el horizonte (`src/entorno.js` `buildHorizon`).
  - Extensión: `ext = HZ.R (15 000 m) + medio bbox del tramo + PAD (1300 m)`. Para un tramo de 1–2 km da los ~21 km del aviso.
  - Es una sola malla que se dibuja siempre. CSP la trata como geometría lejana (`[Material_DistantGeometry] Meshes = far_terreno?`, `entorno.js:310`).
- **Por qué no es un error:** el aviso «mallas visibles muy extendidas (no se descartan fuera de cámara)» está pensado para mallas que *deberían* poder descartarse. El horizonte tiene que verse siempre.
  - La precisión de float32 a 21 km es de unos 2 mm, sin efecto visual.
  - En test374 se registró «Horizonte de estepa igual que antes».
- **Cambio:** `tools/kn5_auditoria.py` lleva las mallas `far_*` a `info['horizonte']` y deja de avisarlas. Cualquier **otra** malla visible de más de 1,5 km sigue avisando. Test en `tests/test_kn5_preflight.py`.
- **En AC:** nada nuevo. Si en algún momento se ve el borde del horizonte, revisar la distancia de recorte de la cámara (far plane) de AC/CSP. No hay ningún registro de que pase.

### Pendientes de esta sección

1. Exportar una pista con el código nuevo, pasar el preflight y confirmar: sin «nodo duplicado», con `layout ida/vuelta` y sin «falta nodo de AC».
2. Medir la memoria de video con 10 km y con 20 km (bandas `sb_*`).
3. Cargar en AC y confirmar que el renombrado `__2` no cambia nada visible (mismo material, misma geometría).

## Visual y física (coordinador, 13/12 23:00)
| ID | Qué | Dónde | Tipo | Estado |
|---|---|---|---|---|
| V-01 | CLI-01: «Nieve» en la UI simple produce nieve en el camino | pista nueva con «Nieve» | captura | PENDIENTE |
| V-02 | TER-01: horizonte con bosque o montaña real (no estepa) | proyecto en zona de bosque | captura | PENDIENTE |
| V-03 | GEO-06/07: guardaganado, bache y saltos (rampa, meseta, progresiva) | pista temporal con ediciones | captura y manejo | PENDIENTE |
| V-04 | SUP-07: vetas blancas del hielo sobre ~3 m de barro | `superficies_barro23` | captura | VALIDADO VISUALMENTE con reparo (test374) |
| V-05 | 10 km en la vista 3D (REN-01) | `index.html` local en la PC con la pista de 10 km | humano | PENDIENTE |
| V-06 | VRAM y FPS manejando en tramos largos | AC | humano / cola | PARCIAL: FPS de captura en 1 km (fase3b) |
| F-01…F-05 | Física de barro, huellones, hielo, nieve y charcos | ver `PRUEBAS_CONDUCCION_PENDIENTES.md` | conducción | PENDIENTE DE CONDUCCIÓN |
