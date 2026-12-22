'use strict';
// M3-ALT (15/12/2026): arma en Node el DEM REAL de src/app.js (bloque «const DEM = {» … «};») con teselas sintéticas en lugar de
// las descargas de HOT/Terrarium, y el lector readGeoTIFF real (con sus dependencias: tmInverse/tmForward/crsFromEPSG/lzw/inflate).
// Sirve para el código actual y para el de f58a8e5 (línea base de la regla «proyecto viejo = misma geometría»).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const ROOT = path.join(__dirname, '..', '..');
const D2R = Math.PI / 180;

function bloque(L, inicio, fin) {
  const s = L.findIndex(l => l.startsWith(inicio)); if (s < 0) throw new Error('no se encontró ' + inicio);
  const e = L.findIndex((l, i) => i > s && fin(l)); if (e < 0) throw new Error('sin fin para ' + inicio);
  return L.slice(s, e + 1).join('\n');
}
function altSrc() { const p = path.join(ROOT, 'src', 'altimetria.js'); return fs.existsSync(p) ? require(p) : undefined; }

// teselas: cop(z,x,y) → Float32Array(65536) con NaN en los huecos, o null (celda sin Copernicus); ter(z,x,y) → Float32Array
function cargarDEM({ appSrc = null, cop, ter, controles = {}, ALT = altSrc() } = {}) {
  const L = (appSrc || fs.readFileSync(path.join(ROOT, 'src', 'app.js'), 'utf8')).split('\n');
  const dem = bloque(L, 'const DEM = {', l => l === '};');
  const logs = [];
  const doc = { createElement: () => ({ getContext: () => ({}) }) };
  const $ = s => { const id = s.replace(/^#/, ''); return id in controles ? { value: controles[id], checked: controles[id] } : id === 'prog' ? {} : null; };
  const LOCAL = { fetchBlob: async url => url };
  const copTile = async (z, x, y) => { const a = cop(z, x, y); return a ? new Float32Array(a) : null; };
  const decodeRGBTile = async (url) => { const m = /terrarium\/(\d+)\/(\d+)\/(\d+)\.png/.exec(url); return new Float32Array(ter(+m[1], +m[2], +m[3])); };
  const f = new Function('D2R', '$', 'document', 'log', 'LOCAL', 'copTile', 'decodeRGBTile', 'ALT', dem + '\nreturn DEM;');
  const DEM = f(D2R, $, doc, (m, c) => logs.push([m, c]), LOCAL, copTile, decodeRGBTile, ALT);
  DEM._logs = logs;
  return DEM;
}

// relieve sintético de la estepa (m): pendiente general + lomas; con una loma de 60 m de largo cerca de (−53.80, −67.83)
function relieve(lat, lon) {
  const y = (lat + 53.8) * 111320, x = (lon + 67.83) * 111320 * Math.cos(53.8 * D2R);
  return 40 + 0.004 * x + 0.002 * y + 6 * Math.sin(x / 400) * Math.cos(y / 520) + 1.5 * Math.exp(-((x - 120) ** 2 + y ** 2) / (2 * 12 ** 2));
}
function teselaDe(z, x, y, fn) {
  const n = 2 ** z * 256, a = new Float32Array(65536);
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
    const X = x * 256 + i + 0.5, Y = y * 256 + j + 0.5, lon = X / n * 360 - 180, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * Y / n))) / D2R;
    a[j * 256 + i] = fn(lat, lon, i, j);
  }
  return a;
}
const copSint = (z, x, y) => teselaDe(z, x, y, (la, lo) => Math.round(relieve(la, lo) * 10) / 10); // terrainrgb: 0,1 m
const terSint = (desfase = 1.15) => (z, x, y) => teselaDe(z, x, y, (la, lo, i, j) => Math.round((relieve(la, lo) + desfase + 0.3 * Math.sin(i * 1.7 + j * 0.9)) * 256) / 256);

// malla de alturas del DEM en el recorrido sintético (para comparar contra la línea base)
function muestrasDEM(DEM, { s = -53.806, n = -53.794, w = -67.845, e = -67.815, paso = 61 } = {}) {
  const out = [];
  for (let i = 0; i <= paso; i++) for (let j = 0; j <= paso; j++) out.push(DEM.sample(s + (n - s) * i / paso, w + (e - w) * j / paso));
  return out;
}
async function demSintetico(opts = {}) {
  const DEM = cargarDEM({ cop: copSint, ter: terSint(), ...opts });
  DEM.lat0 = -53.8; DEM.smoothM = 30;
  await DEM.load(-53.806, -67.845, -53.794, -67.815, 14);
  return DEM;
}
const sha = t => crypto.createHash('sha256').update(typeof t === 'string' ? t : JSON.stringify(t)).digest('hex');
const hashNums = a => sha(Buffer.from(new Float64Array(a).buffer));

// ---------- GeoTIFF sintético (TIFF clásico, float32 sin compresión, una tira) ----------
// rasterType: 1 = PixelIsArea (amarre en la esquina del píxel), 2 = PixelIsPoint (amarre en el centro). grid: Float32Array W×H
function geotiff({ W, H, grid, x0, y0, sx, sy, rasterType = 1, epsg = 4326, nodata = null }) {
  const entries = [];
  const add = (tag, type, vals) => entries.push({ tag, type, vals });
  add(256, 3, [W]); add(257, 3, [H]); add(258, 3, [32]); add(259, 3, [1]); add(262, 3, [1]); add(273, 4, [0]); add(277, 3, [1]); add(278, 3, [H]); add(279, 4, [W * H * 4]); add(339, 3, [3]);
  add(33550, 12, [sx, sy, 0]); add(33922, 12, [0, 0, 0, x0, y0, 0]);
  const geo = epsg === 4326 ? [1, 1, 0, 3, 1024, 0, 1, 2, 1025, 0, 1, rasterType, 2048, 0, 1, 4326] : [1, 1, 0, 3, 1024, 0, 1, 1, 1025, 0, 1, rasterType, 3072, 0, 1, epsg];
  add(34735, 3, geo);
  if (nodata != null) add(42113, 2, Array.from(Buffer.from(String(nodata) + '\0')));
  entries.sort((a, b) => a.tag - b.tag);
  const TS = { 2: 1, 3: 2, 4: 4, 12: 8 };
  let off = 8 + 2 + entries.length * 12 + 4; const extra = [];
  for (const e of entries) { const sz = TS[e.type] * e.vals.length; if (sz > 4) { e.off = off; off += sz + (sz & 1); extra.push(e); } }
  const dataOff = off, total = dataOff + W * H * 4, b = Buffer.alloc(total);
  b.write('II', 0); b.writeUInt16LE(42, 2); b.writeUInt32LE(8, 4); b.writeUInt16LE(entries.length, 8);
  const put = (e, o) => { e.vals.forEach((v, k) => { const p = o + k * TS[e.type]; if (e.type === 3) b.writeUInt16LE(v, p); else if (e.type === 4) b.writeUInt32LE(e.tag === 273 ? dataOff : v, p); else if (e.type === 12) b.writeDoubleLE(v, p); else b.writeUInt8(v, p); }); };
  entries.forEach((e, i) => { const o = 10 + i * 12; b.writeUInt16LE(e.tag, o); b.writeUInt16LE(e.type, o + 2); b.writeUInt32LE(e.vals.length, o + 4); if (e.off) b.writeUInt32LE(e.off, o + 8); else put(e, o + 8); });
  for (const e of extra) put(e, e.off);
  for (let i = 0; i < W * H; i++) b.writeFloatLE(grid[i], dataOff + i * 4);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
}
// readGeoTIFF real de app.js con sus dependencias
function lectorGeoTIFF({ appSrc = null, ALT = altSrc() } = {}) {
  const L = (appSrc || fs.readFileSync(path.join(ROOT, 'src', 'app.js'), 'utf8')).split('\n');
  const ini = L.findIndex(l => l.startsWith('function tmInverse(')), rd = L.findIndex(l => l.startsWith('async function readGeoTIFF('));
  const fin = L.findIndex((l, i) => i > rd && l === '}');
  const lzw = bloque(L, 'function lzwDecode(', l => l === '}');
  const src = [L.slice(ini, fin + 1).join('\n'), lzw, 'return readGeoTIFF;'].join('\n');
  const inflateZ = async raw => new Uint8Array(zlib.inflateSync(Buffer.from(raw)));
  return new Function('D2R', 'inflateZ', 'ALT', src)(D2R, inflateZ, ALT);
}
module.exports = { cargarDEM, relieve, teselaDe, copSint, terSint, muestrasDEM, demSintetico, sha, hashNums, geotiff, lectorGeoTIFF, ROOT, D2R };
