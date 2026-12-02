// Tarea D · Nivel 1 punto 1 — extrae las imágenes base64 de src/app.js a assets_ui/
// y reemplaza las constantes por URLs relativas (carga lazy vía <img>.src).
//
// Uso: node tools/ui_assets/extraer_assets_ui.js
//
// Garantias:
//  - Los binarios escritos son EXACTAMENTE los bytes del base64 original (sha256 en manifiesto).
//  - No pisa archivos existentes: si un destino existe con otro contenido, aborta.
//  - Cada reemplazo en src/app.js debe ocurrir exactamente 1 vez; si no, aborta sin escribir.
//  - AB_REF (15 KB de metadatos JSON, uso sincrónico) NO se extrae: no contiene imágenes.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const SRC = path.join(ROOT, 'src', 'app.js');
const OUT = path.join(ROOT, 'assets_ui');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

let txt = fs.readFileSync(SRC, 'utf8');
const sizeBefore = Buffer.byteLength(txt, 'utf8');
fs.mkdirSync(OUT, { recursive: true });

const manifest = {
  origen: 'src/app.js (constantes base64 embebidas)',
  fecha: new Date().toISOString(),
  nota: 'Bytes idénticos al base64 original. Se cargan con <img>.src relativo; requieren servir la carpeta por http (el pipeline y las mediciones ya lo hacen). Bajo file:// el canvas queda tainted y photoReady cae al fallback procedural con aviso.',
  archivos: [],
};

function writeAsset(name, buf, mime, origen) {
  const dest = path.join(OUT, name);
  if (fs.existsSync(dest)) {
    if (sha(fs.readFileSync(dest)) !== sha(buf)) throw new Error('Destino existente con otro contenido: ' + dest);
  } else {
    fs.writeFileSync(dest, buf);
  }
  manifest.archivos.push({ archivo: 'assets_ui/' + name, mime, bytes: buf.length, sha256: sha(buf), origen });
  return 'assets_ui/' + name;
}

// 1) PHOTO_TEX: objeto JSON en una línea con data URIs webp
const mPhoto = txt.match(/const PHOTO_TEX = (\{[^\n]*\});/);
if (!mPhoto) throw new Error('No se encontró const PHOTO_TEX');
const photoObj = JSON.parse(mPhoto[1]);
const urlMap = {};
for (const [k, uri] of Object.entries(photoObj)) {
  const m = uri.match(/^data:(image\/[a-z+]+);base64,(.+)$/);
  if (!m) throw new Error('PHOTO_TEX[' + k + '] no es data URI base64');
  const ext = m[1] === 'image/webp' ? 'webp' : m[1].split('/')[1];
  urlMap[k] = writeAsset('foto_' + k + '.' + ext, Buffer.from(m[2], 'base64'), m[1], 'PHOTO_TEX.' + k);
}
const newPhotoLine = 'const PHOTO_TEX = ' + JSON.stringify(urlMap) + '; // URLs externas (assets_ui/): se decodifican en photoReady, no en el parseo del bundle';

// 2) APITUR_EMBLEM: png data URI asignado a new Image() al cargar
const mApitur = txt.match(/APITUR_EMBLEM\.src = 'data:image\/png;base64,([^']+)';/);
if (!mApitur) throw new Error('No se encontró APITUR_EMBLEM.src');
const apiturUrl = writeAsset('apitur_emblema.png', Buffer.from(mApitur[1], 'base64'), 'image/png', 'APITUR_EMBLEM');

// 3) RIPIO_AB: base64 jpeg crudo (sin prefijo data:), usado en 2 sitios con prefijo agregado
const mRipio = txt.match(/const RIPIO_AB = '([^']+)';/);
if (!mRipio) throw new Error('No se encontró const RIPIO_AB');
const ripioUrl = writeAsset('ripio_aguas_blancas.jpg', Buffer.from(mRipio[1], 'base64'), 'image/jpeg', 'RIPIO_AB');

// Reemplazos (cada uno exactamente 1 vez)
function replaceOnce(old, nw, label) {
  const n = txt.split(old).length - 1;
  if (n !== 1) throw new Error(label + ': esperado 1 match, hay ' + n);
  txt = txt.replace(old, nw);
}
replaceOnce(mPhoto[0], newPhotoLine, 'PHOTO_TEX');
replaceOnce("APITUR_EMBLEM.src = 'data:image/png;base64," + mApitur[1] + "';",
  "APITUR_EMBLEM.src = '" + apiturUrl + "';", 'APITUR_EMBLEM');
replaceOnce("const RIPIO_AB = '" + mRipio[1] + "';",
  "const RIPIO_AB = '" + ripioUrl + "'; // URL externa; los consumidores ya no agregan prefijo data:", 'RIPIO_AB');
replaceOnce("imgToCanvas('data:image/jpeg;base64,' + RIPIO_AB)", 'imgToCanvas(RIPIO_AB)', 'RIPIO_AB uso 1642');
replaceOnce("img.src = 'data:image/jpeg;base64,' + RIPIO_AB;", 'img.src = RIPIO_AB;', 'RIPIO_AB uso 1691');

fs.writeFileSync(SRC, txt, 'utf8');
manifest.src_app_js = { bytes_antes: sizeBefore, bytes_despues: Buffer.byteLength(txt, 'utf8') };
fs.writeFileSync(path.join(OUT, 'manifiesto.json'), JSON.stringify(manifest, null, 1) + '\n', 'utf8');
console.log('OK ·', manifest.archivos.length, 'imágenes extraídas a assets_ui/');
console.log('app.js:', sizeBefore, '->', manifest.src_app_js.bytes_despues, 'bytes');
for (const a of manifest.archivos) console.log(' ', a.archivo, a.bytes, 'B', a.sha256.slice(0, 12));
