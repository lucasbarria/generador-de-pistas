<!-- Encargo de Lucas Barria, redactado y transmitido por Claude el 2026-11-22. No editar: agregar enmiendas en un archivo aparte. -->

# Encargo: biblioteca de texturas propias desde las fotos de Lucas

Sos un **segundo agente de OpenCode**, el agente de texturas. Trabajás en paralelo al coordinador principal (la sesión "Río Grande en Assetto Corsa"), que sigue a cargo del generador, los builds y las pruebas en Assetto Corsa. Vos producís **material fuente**: texturas y tarjetas de vegetación hechas con las fotos propias de Lucas. Integrarlas al generador queda para el coordinador, con aprobación de Lucas.

Leé antes de empezar: `docs/DIRECTIVA_REALISMO_VISUAL.md` (criterio permanente de calidad), `docs/ROADMAP_REALISMO.md` (hitos H2 a H5), `docs/LICENCIAS_ASSETS.md` y `docs/H4_ASSETS_PROPUESTA.md`. No repitas lo que ya está hecho.

## 1. Objetivo

Crear una biblioteca de texturas **propia, con licencia limpia** (fotos de Lucas Barria) para que las pistas se vean como Tierra del Fuego real y no como un terreno genérico. Prioridad:

1. **Pisos del camino:** ripio compactado, ripio suelto, huellas y huellones, serrucho, pozos, banco de ripio en curva, tierra.
2. **Cunetas y bordes:** taludes de tierra, cortes erosionados, fondo de cuneta, transición ripio, tierra y pasto.
3. **Pastos de estepa:** pasto bajo, coirón en mata, suelo desnudo con pasto ralo, tierra con piedras.
4. **Matas y arbustos bajos** de estepa.
5. **Árboles patagónicos del bosque fueguino** (lenga, ñire, guindo, según lo que muestren las fotos), para el perfil regional "bosque fueguino". **Río Grande es estepa sin árboles: no son para Río Grande.**
6. Piedras, alambrados y postes, si hay fotos útiles.

## 2. Fuentes permitidas

**Sí, son fotos propias de Lucas:**

- Repo: `presets/pisos/ripio_rio_grande/fotos_referencia/` (44 JPG, `IMG_6865`–`IMG_6909`, ripio de Río Grande). Ya existen texturas derivadas en `presets/pisos/ripio_rio_grande/texturas/`: no las sobrescribas; mejoralas en archivos nuevos.
- Google Drive de Lucas, carpeta **"Generador de pistas"**:
  - Originales HEIC del ripio de Río Grande, en la raíz de la carpeta (`IMG_68xx`/`IMG_69xx`, mayor resolución que los JPG del repo).
  - Subcarpeta **"Parque nacional"**: alrededor de 70 fotos HEIC (`IMG_6966`–`IMG_7033`) y un video `IMG_6966.MOV`, del bosque fueguino. **Usar estas fotos para texturas NO autoriza regenerar ni exportar la pista Parque Nacional, que sigue bloqueada.**
- Otras fotos propias de Lucas que encuentres en la PC (Aguas Blancas, costados de Ushuaia, Tolhuin), si la procedencia es clara.

Si las fotos del Drive no están en la PC, buscalas primero en `C:\Users\Lucas\Downloads`, `C:\Users\Lucas\Pictures` y en una unidad de Google Drive para escritorio, si existe. No las bajes de internet por otra vía. Si no las encontrás, trabajá con las 44 del repo y dejá anotado que falta que Lucas descargue esas carpetas, y a qué ruta.

**No usar como fuente:**

- La subcarpeta **"Texturas"** del Drive: son 14 capturas de otro juego o mod (Rally de Portugal / Fafe). Son solo referencia visual de calidad; tienen copyright de terceros.
- La carpeta `unpacked-btbfin_kanniranni.kn5` compartida por Nicolás: son texturas extraídas de un mod de terceros, con licencia no verificada.
- Bibliotecas externas o generadores de imágenes por IA en línea. Si aparece algo que valga la pena, proponelo; no lo incorpores.

## 3. Qué producir

Para cada material de piso, cuneta o suelo, un **set PBR repetible (tileable)**:

- Albedo sin iluminación horneada: quitar sombras y brillo direccional (delighting).
- Normal, rugosidad, AO y altura, derivados de la foto.
- Escala real documentada en metros por repetición, estimada con referencias de la foto (piedras, huellas, ancho del camino).
- Resolución 2K, y 1K para lejos. Formato fuente PNG; además DDS compatible con lo que ya usa el exportador (mismo formato y canales; leé `src/app.js` solo para eso, sin modificarlo).

Para vegetación:

- **Tarjetas con transparencia (alpha)** de coirón, pastos, matas y, si se puede, árboles, recortadas de las fotos, en un **atlas** con varias variantes.
- Que sirvan para GrassFX de CSP y para la vegetación estática sin CSP.
- Los árboles desde fotos solo dan **billboards o tarjetas** para media y larga distancia. Decilo en el informe; no los presentes como modelos 3D.

Para cada asset: ficha con la foto de origen (nombre y, si existe, fecha y GPS del EXIF), procesos aplicados, escala, uso previsto, licencia **"propia — Lucas Barria"** y hash.

## 4. Cómo trabajar

- Herramientas gratuitas y locales: Python (Pillow, pillow-heif, numpy, OpenCV, scikit-image) u otras libres. Costo cero.
- Hacé primero un **lote piloto chico**: 2 pisos, 1 cuneta y 1 pasto. Comprobá la calidad antes de escalar.
- Control de calidad de cada textura:
  - Prueba de repetición en mosaico 3×3, sin costuras ni patrones evidentes.
  - Sombras y brillos residuales bajos.
  - Color comparado con la mediana de `photo_metrics.csv` del proyecto.
- Generá **hojas de contacto** PNG por lote: textura, mosaico 3×3 y foto de origen lado a lado. Claude las va a revisar visualmente; vos no podés ver imágenes, así que **no declares nada como aprobado sin esa revisión**.
- Un informe por lote en `docs/texturas/`, en archivos nuevos.

## 5. Zona de escritura (para no chocar con el coordinador)

Escribí **solo** en:

- `assets_fuente/texturas_fotos/` (carpeta nueva): fotos convertidas, intermedios, sets PBR, atlas y DDS.
- `tools/texturas/` (carpeta nueva): tus scripts y tests.
- `docs/texturas/` (carpeta nueva): informes, catálogo y hojas de contacto.

**No toques** `src/`, `config/`, `tests/` existentes, `index.html`, `build.py`, `presets/` existentes, `docs/` fuera de `docs/texturas/`, ni nada en `docs/evidence/`. No generes, exportes ni instales pistas. No abras ni controles Assetto Corsa ni Chrome: el coordinador los está usando.

Si un archivo pesa más de 50 MB, avisá antes de crearlo. El repo usa Git LFS para fotos; no cambies `.gitattributes`.

## 6. Restricciones permanentes

- Solo `C:\Users\Lucas\generador-de-pistas`. **Prohibido** acceder a `generador-de-pistas-pbr`, ni siquiera para leer.
- Parque Nacional (la pista) no se regenera ni se exporta.
- No borrar ni sobrescribir originales, evidencias ni backups. Lo descartado va a `_descartados/`.
- Sin commit, push, merge, rebase ni cambio de rama.
- Sin assets de terceros sin licencia verificada.
- Nada se declara terminado sin pruebas y revisión visual.

## 7. Entregables y aviso

1. Inventario de fotos disponibles, clasificadas por lo que muestran (piso, cuneta, pasto, mata, árbol, piedra, alambrado) y su aptitud para textura: nitidez, ángulo, sombras, resolución.
2. Lote piloto con hojas de contacto e informe.
3. Plan de producción del resto, con estimación de tiempo.
4. Catálogo `docs/texturas/CATALOGO_TEXTURAS_PROPIAS.md` con fichas y licencias.

Cuando termines el piloto, **detenete y avisá** con un resumen corto: qué salió bien, qué no y qué fotos faltarían (por ejemplo, fotos cenitales del piso a 1,5 m, con cielo nublado y sin sombras). Lucas aprueba antes de producir el resto.
