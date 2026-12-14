# INSTALACIÓN Y VALIDACIÓN REPRODUCIBLE (otra PC)

Actualizado: 14/12/2026. Distingue lo comprobado (**[H]**) de lo que no se probó en una PC limpia (**[sin probar]**).

## 1. Qué se necesita
| Componente | Obligatorio | Versión | Para qué |
|---|---|---|---|
| Navegador Chrome o Edge | sí | actual | usar la app (`index.html` o la web publicada) |
| Python | para compilar y para la cola | 3.12 en la PC de Lucas [H] | `build.py`, `tools/*.py`, pytest |
| Node.js | para tests y exportación por consola | la que tenga la PC (no está fijada en `package.json`) | `node --test`, `tools/pipeline/chrome_export.js` |
| Git | sí | — | clonar y versionar |
| Assetto Corsa + CSP | para probar pistas | CSP ≥ 0.1.79 (según `ext_config.ini`) | instalación y capturas |
| Playwright (Python) | solo para pruebas headless de la nube | — | tests de navegador opcionales: se saltean si no está |

No hay dependencias de npm: `package.json` solo trae los scripts `test` y `test:py`. Las librerías del navegador (Leaflet 1.9.4, three r128, JSZip 3.10.1, geotiff, proj4) están dentro del repo (`assets_ui/`, `src/vendor/`). Ver `docs/LICENCIAS_ASSETS.md`.

## 2. Recursos que no están en git
`build.py` comprueba todo contra `config/build_manifest.json` antes de compilar [H].
- **Obligatorios no versionados** (sin ellos `build.py` falla nombrando el archivo, salvo con `--permitir-faltantes`):
  - `assets_fuente/texturas_rbr/det_ripio_T_tierra_8m_test33.dds`;
  - los 5 `assets_fuente/texturas_fotos/20261123_tarea_f_cunetas/tf_*_1k.dds`.
- **Opcionales:** cuneta, talud y banquina (`assets_fuente/texturas_rbr/*_v9/_v5/_v3.dds`), pasto de talud, detalle de cuneta y atlas de hojas. Sin ellos la app compila, pero esos materiales quedan simplificados.
- **Respaldo:** todos están en `D:\respaldos_generador\respaldo_20261213_2114\archivos\`, con manifiesto SHA-256 verificado [H].

## 3. Pasos
1. `git clone https://github.com/lucasbarria/generador-de-pistas` y después `git checkout integration/phase-2-final`. `main` tiene lo publicado.
2. Copiar los recursos no versionados desde el respaldo, con la misma ruta relativa.
3. `python build.py`. Tiene que terminar con «index.html listo · <versión>» y sin líneas `FALTA obligatorio`.
4. `node --test tests/*.test.js` y `python -m pytest -q tests`. Los tests que necesitan evidencia local o un navegador se saltean con el motivo.
5. Abrir `index.html` en Chrome y generar un tramo corto.
6. Exportar el ZIP y pasarle `python tools/kn5_preflight.py <zip>`: tiene que decir `PREFLIGHT: OK`.
7. Instalar el ZIP en Assetto Corsa: descomprimir en la carpeta del juego, que deja `content/tracks/<pista>`.

## 4. Problemas conocidos en Windows
- **Consola cp1252:** el preflight ya fuerza UTF-8 [H, test].
- **PowerShell 5:** trata el stderr de los programas como error. En scripts automáticos, ejecutar `git`, `python build.py` y `node` con `cmd /c "... 2>&1"` [H, test369–371].
- **Rutas largas (> 260 caracteres):** copiar con Python usando el prefijo `\\?\` o con robocopy. `Copy-Item` falla en silencio [H, resp01].
- **Espacio en disco:** cada exportación de prueba deja ~300 MB/km en `_tmp_e2e\tarea_j\export_*`. Los scripts de la cola nuevos los borran al terminar [H].

## 5. No verificado
- **[sin probar]** Un clon limpio en otra PC de punta a punta. Este procedimiento se armó leyendo el código y con lo que pasó en la PC de Lucas y en la nube.
- **[sin probar]** La versión mínima de Node que hace falta.
