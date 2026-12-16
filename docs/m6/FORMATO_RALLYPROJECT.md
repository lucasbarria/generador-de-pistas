# M6 — Formato `.rallyproject` (versión 1.0)

Implementación: `src/m6_rallyproject.js` (`M6RALLY.guardar` / `M6RALLY.abrir`). Tests: `tests/m6_rallyproject.test.js` y la prueba fundamental de `tests/m6_edicion_exportacion.test.js`.

Sirve para guardar una pista importada y editada, cerrar el generador, abrirla en otra instalación, seguir editando y volver a exportarla a Assetto Corsa.

## 1. Contenedor

- Es un **ZIP** sin cifrado, con método **STORE** (sin compresión).
  - Los KN5 y DDS casi no comprimen, y así el formato se lee sin bibliotecas en el navegador y en Node.
  - Al abrir, una entrada DEFLATE (por ejemplo, de un ZIP rearmado a mano) solo se acepta si quien abre aporta un descompresor (`opts.inflarRaw`). Si no, el error lo dice claramente.
- **Determinista.**
  - Todas las entradas llevan la fecha fija 1980-01-01 y van ordenadas por ruta.
  - El mismo proyecto da los mismos bytes (probado).
- Límite: 4 GB en total (no hay ZIP64) y 2 GB por entrada.

## 2. Entradas

| Ruta | Qué es | Siempre |
|---|---|---|
| `manifest.json` | Manifiesto (ver §3) | sí |
| `proyecto.json` | Proyecto intermedio de M6 (`M6PROYECTO`, esquema v1): objetos con ID estable y origen, overrides, materiales derivados, superficies, eje, sectores, clasificación, informe de recuperabilidad e **historial completo** (deshacer y rehacer siguen funcionando después de abrir) | sí |
| `recursos/<sha256>.<ext>` | Recursos que creó o aportó el usuario (por ejemplo, texturas agregadas). Van **una sola vez** por hash. | si hay |
| `originales/kn5/<sha256>.kn5` | KN5 original | **solo con autorización** |
| `originales/carpeta/<ruta>` | Archivos de la carpeta de la pista (`surfaces.ini`, `models.ini`, `ext_config.ini`, Lua, IA, texturas externas) | **solo con autorización** |

### La geometría editada no se guarda como vértices

- Se guarda como **parámetros** de cada operación (por ejemplo, `elevar d0=60 d1=90 transicion=10 dy=0.5`) en `overrides.geometria` de cada objeto.
- Al exportar, se recalcula sobre el KN5 original.
- Por eso el proyecto pesa poco aunque la pista sea grande: 1,3 MB para 900 objetos en `evidencias/m6/rendimiento.json`.

## 3. `manifest.json`

```jsonc
{
  "formato": "rallyproject", "version": "1.0", "versionMayor": 1, "versionMenor": 0,
  "generador": { "app": "generador-de-pistas", "version": null },
  "compatibilidad": { "proyectoM6": 1, "leeDesde": "1.0" },
  "entradas": [ { "ruta": "proyecto.json", "tipo": "proyecto", "bytes": 43791, "sha256": "…" },
                { "ruta": "recursos/<sha>.dds", "tipo": "recurso", "nombre": "barro_m6.dds", … } ],
  "dependencias": [ { "tipo": "kn5", "ruta": "f10_proyecto.kn5", "sha256": "…", "bytes": 381844, "incluido": false },
                    { "tipo": "archivo-pista", "ruta": "data/surfaces.ini", "sha256": "…", "incluido": false }, … ],
  "excluidos": [ { "ruta": "f10_proyecto.kn5", "motivo": "KN5 original: no se incluye sin autorización…" } ]
}
```

## 4. Redistribución

Todo lo que viene de la pista original se trata como **no redistribuible**: el KN5, sus texturas externas, `surfaces.ini`, `models.ini`, `ext_config.ini`, los Lua y los archivos de IA. Esto vale aunque la pista sea del propio usuario.

- **Sin autorización** (es lo predeterminado):
  - Esos archivos no entran en el ZIP. El manifiesto los lista en `dependencias` con su sha256 y en `excluidos` con el motivo.
  - El texto de `surfaces.ini` tampoco viaja dentro de `proyecto.json`:
    - se guarda `superficies.textoRef = { ruta, sha256 }`;
    - de la lista de superficies se guardan solo las KEY;
    - las superficies que el usuario creó o editó (`nuevo` / `editado`) sí viajan, porque son suyas.
- **Con autorización:** `guardar(proy, { autorizarRedistribucion: true })` incluye todo. Con una lista de rutas (`['pista.kn5']`) incluye solo esas.
- Los Lua incluidos llevan `"lua": "desactivado"` en el manifiesto. **Nada de lo que trae el archivo se ejecuta nunca.**

## 5. Abrir

Se llama `abrir(bytes, { disponibles })`. `disponibles` son los archivos que aporta quien abre, por ejemplo el KN5 que ya tiene.

1. **ZIP.** Se controla la estructura del directorio central y de las cabeceras locales.
2. **Límites.**
   - Cantidad de entradas, tamaño por entrada y tamaño total.
   - Rutas: cualquier ruta absoluta, con `..`, unidad de Windows, barra invertida que sale de la carpeta o caracteres de control **rechaza el archivo completo** (código `RUTA`).
3. **Integridad.**
   - Se verifica el CRC de cada entrada.
   - Se verifica el **sha256** de cada entrada declarada en el manifiesto. Un archivo alterado da el código `INTEGRIDAD` y el error «fue modificada o está dañada».
   - Una entrada que no está en el manifiesto se ignora con aviso.
4. **Versión.**
   - `versionMayor` más nueva → error con «Actualizá el generador».
   - `versionMenor` más nueva → se abre con aviso.
   - Un proyecto M6 de versión futura → error.
5. **Dependencias.**
   - El KN5 y los archivos de la pista se buscan entre los incluidos y, si no están, entre los `disponibles`. Se reconocen **por sha256, no por nombre**: si el archivo tiene otro nombre en la otra PC, igual se encuentra.
   - Un KN5 que no coincide con el del proyecto no se acepta.
   - Lo que falte vuelve en `faltan` con su motivo, por ejemplo «Aportá el KN5 original de la pista».
   - `puedeExportar` es `false` mientras falte el KN5 o un recurso.
6. **`surfaces.ini` restaurado.** Si `surfaces.ini` se excluyó y llegó entre los disponibles con el hash correcto, se restaura su texto y se combinan las superficies del usuario.
7. **Correspondencia de objetos.** Cada objeto del proyecto se verifica contra la malla del KN5 (mismo índice y mismo ID).

Devuelve `{ proyecto, modelo, kn5, carpeta, faltan, avisos, manifiesto, puedeExportar }`.

## 6. Garantía probada

**Importar → editar → exportar → guardar → abrir en otra instalación → reexportar** da archivos **idénticos byte a byte**: KN5, `surfaces.ini` y `models.ini`.

- Se probó en los modos A y B, con y sin autorización.
- Después de abrir se puede seguir editando, deshacer y rehacer.

## 7. Compatibilidad futura

- Un cambio que agregue datos opcionales sube la `versionMenor`.
- Un cambio que rompa la lectura sube la `versionMayor`.
- El esquema del proyecto (`proyecto.json`, `version`) se versiona aparte. `M6PROYECTO.validar` rechaza las versiones futuras.
