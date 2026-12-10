// Optimización experimental de texturas (10/12/2026): helpers DDS puros extraídos de app.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const src = fs.readFileSync(__dirname + '/../src/app.js', 'utf8');
const pick = name => { const i = src.indexOf('function ' + name + '('); assert.ok(i >= 0, name); let d = 0, j = src.indexOf('{', i); for (let k = j; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}') { d--; if (!d) return src.slice(i, k + 1); } } };
const H = new Function([pick('ddsInfo'), pick('ddsLevelSize'), pick('ddsDropTop'), pick('dxt1DecodeTop'), 'return { ddsInfo, ddsLevelSize, ddsDropTop, dxt1DecodeTop };'].join('\n'))();
function fakeDXT1(w, h) { // DDS DXT1 con cadena de mips completa (bloques con color distinto por nivel)
  const lv = []; let a = w, b = h; for (;;) { lv.push(H.ddsLevelSize('DXT1', a, b)); if (a === 1 && b === 1) break; a = Math.max(1, a >> 1); b = Math.max(1, b >> 1); }
  const out = new Uint8Array(128 + lv.reduce((x, y) => x + y, 0)), dv = new DataView(out.buffer); out.set([0x44, 0x44, 0x53, 0x20]);
  dv.setUint32(12, h, true); dv.setUint32(16, w, true); dv.setUint32(28, lv.length, true); out.set([0x44, 0x58, 0x54, 0x31], 84);
  let o = 128; lv.forEach((n, k) => { out.fill(k + 1, o, o + n); o += n; }); return { out, lv }; }
test('ddsInfo lee dimensiones, formato y mipmaps', () => { const { out, lv } = fakeDXT1(64, 32); assert.deepEqual(H.ddsInfo(out), { w: 64, h: 32, mips: lv.length, fmt: 'DXT1' }); });
test('ddsDropTop: mitad de tamaño, un mip menos y el nivel 1 original intacto (sin recodificar)', () => {
  const { out, lv } = fakeDXT1(64, 64), r = H.ddsDropTop(out), I = H.ddsInfo(r);
  assert.deepEqual([I.w, I.h, I.mips, I.fmt], [32, 32, lv.length - 1, 'DXT1']); assert.equal(r.length, out.length - lv[0]); assert.equal(r[128], 2); });
test('ddsDropTop no toca texturas sin mipmaps ni bytes que no son DDS', () => { const x = new Uint8Array(200); assert.equal(H.ddsDropTop(x), x); });
test('dxt1DecodeTop: bloque de un color decodifica a ese color', () => {
  const b = new Uint8Array(128 + 8); b[128] = 0x00; b[129] = 0xf8; b[130] = 0x00; b[131] = 0xf8; // c0=c1=rojo puro → modo 3 colores; índice 0
  const img = H.dxt1DecodeTop(b, 4, 4); assert.equal(img[0], 255); assert.equal(img[1], 0); assert.equal(img[2], 0); assert.equal(img[3], 255); });
test('sin S.texOpt el export no cambia: texOptApply sale antes de tocar bytes', () => { assert.match(pick('texOptApply'), /if \(!cfg \|\| !bytes\) return bytes;/); assert.match(pick('texDedupe'), /if \(!cfg \|\| !cfg\.dedupe/); });
test('proyectos viejos: sin campo texOpt → null (texturas originales)', () => { assert.match(src, /S\.texOpt = st\.texOpt \|\| null;/); });
