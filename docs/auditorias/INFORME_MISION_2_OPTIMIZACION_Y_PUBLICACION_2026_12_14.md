# Misión 2 — optimización final, validación y publicación (14/12/2026)

## Resumen
- **paintSideBands:** 4,8–5,8× más rápida, **misma imagen byte a byte** (commit a771de2).
- **Deduplicador:** defecto **reproducido y corregido** (commit a54f14a).
- **Tests (final):** node 461 pass / 0 fail / 5 skip / 7 todo (base 424; nuevos: `side_bands_perf`, `texdedupe_sin_uso`, AC-06, AC-10, HUE-11, UX-08; el todo nuevo es `geo_serrucho_zonas`). pytest 96 pass / 2 skip (+1 de AC-08).
- **PC (17:58):** verificado con `zverif03` (mismo proyecto que barro24): export 4,7 min (antes 8,0; originalmente 13,4), KN5 igual, preflight/install OK, captura igual.
- **Publicado:** `main` 67fcd94, Pages `2026.12.14+13b7bf7`.
- **Memoria al exportar:** reducida (§10 del doc de optimización) tras el «Out of Memory» que vio Lucas; generar pistas de ~5 km todavía puede pasar el tope de una pestaña.
- **PC no apagada:** Lucas la está usando.

## 1. Estado reconciliado
- Rama `integration/phase-2-final`: bc7629b = origin al empezar. `main` a9fba94. Árbol limpio, sin otras sesiones ni worktrees activos.
- `zverif01` (misión anterior): export 8,0 min vs 13,4 min de la misma pista, ZIP 175 MB, preflight/install OK, captura igual. Es la evidencia en PC de REN-05 (−40 % en esa pista; el −49 % era una medición headless y no se afirma para la PC).

## 2. paintSideBands
Detalle completo en `OPTIMIZACION_EXPORTACION_2026_12_14.md` §7.
- Cuello: ~95 `hashU` (`Math.sin`) por píxel, 400 M por banda de 512×8192. Ahora 1,8 M.
- Sin cambiar fórmulas ni el orden de las operaciones de punto flotante; la versión anterior queda como `paintSideBandsRef` (`EXPORT_PERF.original = true`).
- Medido en headless (referencia y nueva en la misma página):

| Caso | Bandas a resolución completa | buildKN5 | Vista previa |
|---|---|---|---|
| A: ux01 0,47 km, foto, ripio, seco | 202,5 → 35,9 s | 232,7 → 54,2 s | 16,2 → 1,7 s |
| B: barro/nieve/hielo, lluvia, modo full, bordes A–D | 140,9 → 24,2 s | 146,7 → 30,5 s | 10,4 → 1,3 s |
| C: 0,30 km invierno, lluvia, foto | 139,6 → 29,2 s | 155,7 → 37,7 s | 11,3 → 1,3 s |

- Equivalencia: SHA-256 del RGBA de 56 bandas (vista previa y completa) y de sus máscaras: 0 diferencias. KN5 de la ruta original y la nueva: mismo SHA-256 en los 3 casos.
- Test `tests/side_bands_perf.test.js`: compara nueva vs referencia byte a byte; falla ante un cambio de 0,1 % en el grano.
- Límite: tiempos de headless sin GPU; falta medir en la PC.

## 3. Deduplicador
Detalle en `OPTIMIZACION_EXPORTACION_2026_12_14.md` §8.
- Reproducido con el código real: una textura sin uso (≥ 4 KB) idéntica a una usada y escrita antes quedaba como representante; luego pasaba a 4×4 y el material de la usada apuntaba a ese DDS 4×4 negro.
- Arreglo mínimo: `texDedupeIn` ignora las texturas fuera de `TEXREFS`. Si el ensayo en seco falla, comportamiento anterior.
- Casos probados (10): idénticas igual tamaño, distinto tamaño, chica sin uso + grande usada, colisión de hash con contenido distinto, varias referencias, sin referencias, orden invertido, sin uso únicas, `dedupe=false`. Antes fallaban 2; ahora pasan todos.
- 3000 casos al azar viejo vs nuevo: en los 2272 sin el defecto, salida byte a byte igual.
- No verificado: si el caso ocurre en pistas reales (ux01 u otras).

## 4. Pendientes «resolubles sin Lucas» (segunda tanda, PC apagada)
- Cerrados: **AC-06** (exportar sin contorno ya no cae), **AC-10** (código muerto `reflejoCsp`; ext_config igual byte a byte), **HUE-11** (tabla de huellas generada desde `RODADAS.PERFIL`).
- Corregido sin validar: **AC-08** (el preflight informa triángulos de colisión/km y caras chicas; falta manejar en AC).
- Avance: **UX-08** (test de efecto de 18 de 19 interruptores `geo_*`). Hallado: `geo_serrucho_zonas` nunca tuvo efecto (`RELIEF.at` compara un objeto con `> 0`); arreglarlo cambia el KN5 → **decisión de Lucas** (queda como todo).
- No cerrados (cambiarían el KN5 o el aspecto aprobado, o necesitan AC o la PC): 19; motivo de cada uno en `CIERRE_108_HALLAZGOS_2026_12_14.md`.

## 4b. Medición completa con paquete RBR (headless, §9 del doc de optimización)
| Pista | Ruta original | Ruta nueva | KN5 |
|---|---|---|---|
| ux01 0,47 km | 521,1 s | 96,4 s (−81,5 %) | mismo SHA-256 |
| rio_grande_ux103 0,47 km | 480,4 s | 69,9 s (−85,5 %) | mismo SHA-256 |
- El defecto del dedupe no ocurría en estas dos pistas (solo cambia el registro `S.texOptLog`).
- Hallazgo aparte (no lo causa la optimización): `rbr_*/texturas/rs_0..5.dds` y `track_01.obj` cambian entre dos exportaciones de la misma página aunque el KN5 sale igual. Pendiente.

## 5. Publicación (resuelto a las 18:21)
El bloqueo se levantó cuando Lucas encendió la PC. `zverif02` sirvió para tiempos pero su captura no vale (pista armada desde otra base); `zverif03` es la verificación válida.

### Pasos originales
Condición incumplida: verificación en la PC. Para publicar:
1. Encender la PC con la app de Claude abierta.
2. `zverif02`: sincronizar a origin, build completo, exportar `superficies_barro25`, preflight, install, captura y comparar tiempos por etapa con `zverif01`.
3. Si pasa: merge `--no-ff` en `main`, push, verificar `version.json` en Pages, apagar la PC por la cola.

## 6. Qué no se tocó
Física, visuales aprobados, decisiones pendientes de Lucas, Parque Nacional, `rio_grande_produccion*`, `common.py` de la PC, `pbr-materiales`.
