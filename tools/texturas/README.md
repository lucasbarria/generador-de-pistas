# Herramientas del agente de texturas

Trabaja exclusivamente con `C:\Users\Lucas\generador-de-pistas` como workdir.
No abren Chrome ni Assetto Corsa, no generan builds, no tocan `src/`, `config/`,
`tests/`, `presets/`, `index.html`, `build.py` ni `docs/` fuera de `docs/texturas/`.

## Archivos

- `inventario.py`: consolida el ranking previo y verifica EXIF de los 44 HEIC.
- `pbr_pipeline.py`: tileado, delight, mapas derivados, métricas y hojas de contacto.
- `dds_writer.py`: DDS DXT1/DXT5/BGRA con mipmaps, mismo esquema que `src/app.js` (solo lectura).
- `grass_atlas.py`: tarjetas con alfa y atlas provisional de pasto/coirón.
- `generar_piloto.py`: orquesta el lote piloto (2 pisos, 1 cuneta, 1 pasto).
- `generar_informes.py`: escribe informe, catálogo y manifiesto en `docs/texturas/`.
- `verificar_piloto.py`: validador del piloto v1 (histórico).
- `quilt.py`: image quilting con cortes de mínimo error y variantes estocásticas.
- `rectificar.py`: homografía y control de horizonte para cunetas/taludes.
- `coiron_palette.py` / `blender_coiron.py`: paleta desde fotos propias y tarjetas procedurales en Blender 5.3 `--background`.
- `generar_v2.py`: lote v2 corregido (quilting, detalle, cuneta real, coirón procedural).
- `generar_informes_v2.py` / `verificar_v2.py`: informes y validación del v2.
- `tests/test_dds_writer.py` / `tests/test_quilt.py`: pruebas de DDS y de quilting.

## Ejecución

```powershell
python 'C:\Users\Lucas\generador-de-pistas\tools\texturas\tests\test_dds_writer.py'
python 'C:\Users\Lucas\generador-de-pistas\tools\texturas\inventario.py'
python 'C:\Users\Lucas\generador-de-pistas\tools\texturas\generar_piloto.py'
python 'C:\Users\Lucas\generador-de-pistas\tools\texturas\generar_informes.py'
python 'C:\Users\Lucas\generador-de-pistas\tools\texturas\verificar_piloto.py'
python 'C:\Users\Lucas\generador-de-pistas\tools\texturas\generar_v2.py'
python 'C:\Users\Lucas\generador-de-pistas\tools\texturas\generar_informes_v2.py'
python 'C:\Users\Lucas\generador-de-pistas\tools\texturas\verificar_v2.py'
```

El tileado usa un corte adaptativo dentro de la franja central (25–75 %) y un
plumado del 22 % en los bordes: así el cierre del mosaico 3×3 cae sobre filas o
columnas vecinas de la foto original y no sobre un horizonte o franja de sombra.

Dependencias locales instaladas con `pip --user`: Pillow, pillow-heif, numpy,
opencv-python-headless, scikit-image (y sus dependencias). Costo cero.

## Estado

Ningún material se declara aprobado sin la revisión visual de las hojas de contacto
en `docs/texturas/contact_sheets/`. La integración al generador queda al coordinador,
con aprobación de Lucas.
