// Memoria de la exportación (14/12/2026, docs/auditorias/OPTIMIZACION_EXPORTACION_2026_12_14.md §Memoria).
// BinW (escritor del KN5, src/app.js) pasa lo escrito a Blobs cada 32 MB: el archivo que sale tiene que ser idéntico al de
// juntar todo y en ningún momento debe quedar más de ~32 MB en trozos sueltos de JS. El SHA-256 del checkpoint se calcula por
// trozos (EXPORTKIT.sha256Blob) y tiene que coincidir con el de node:crypto sobre el mismo KN5.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const src = fs.readFileSync(path.join(__dirname, '..', 'src/app.js'), 'utf8');
function pickClass(name) {
  const i = src.search(new RegExp('^class ' + name + ' \\{', 'm')); assert.ok(i >= 0, 'falta ' + name);
  let d = 0; for (let k = src.indexOf('{', i); k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) return src.slice(i, k + 1); }
  throw new Error('clase sin cerrar');
}
const BinW = new Function(pickClass('BinW') + '\nreturn BinW;')();
const { sha256Blob } = require('../src/exportkit.js');

test('BinW: con el paso a Blob cada 32 MB sale el mismo archivo y lo suelto en JS no pasa de 32 MB', async () => {
  const w = new BinW(), ref = crypto.createHash('sha256'); let maxPend = 0, total = 0;
  const chunk = new Uint8Array(3 * 1048576 + 11); for (let i = 0; i < chunk.length; i++) chunk[i] = (i * 31 + 7) & 255;
  for (let k = 0; k < 30; k++) { // ~90 MB: cruza el umbral varias veces
    w.i32(k); w.f32(k / 3); w.u16(k); w.u8(k); w.str('nodo_' + k);
    const b = new ArrayBuffer(4 + 4 + 2 + 1); const v = new DataView(b); v.setInt32(0, k, true); v.setFloat32(4, k / 3, true); v.setUint16(8, k, true); v.setUint8(10, k);
    const s = new TextEncoder().encode('nodo_' + k), sl = new Uint8Array(4); new DataView(sl.buffer).setInt32(0, s.length, true);
    for (const x of [new Uint8Array(b), sl, s]) { ref.update(x); total += x.length; }
    w.bytes(chunk); ref.update(chunk); total += chunk.length;
    maxPend = Math.max(maxPend, w.parts.reduce((a, p) => a + p.length, 0));
  }
  assert.ok(w.blobs.length >= 2, 'pasó a Blob al menos dos veces');
  assert.ok(maxPend <= 32 * 1048576 + chunk.length, 'trozos sueltos en JS: ' + maxPend);
  const blob = w.blob(); assert.equal(blob.size, total);
  assert.equal(await sha256Blob(blob), ref.digest('hex'));
  w.reset(); assert.equal(w.parts.length + w.blobs.length, 0);
});

test('toOBJBlob: el mismo texto que toOBJ aunque se pase a Blob cada pocos caracteres', async () => {
  const Core = require('../src/core.js');
  const n = 5000, meshes = [
    { name: '1ROAD', mat: 'gravel', v: Array.from({ length: n }, (_, i) => [i * 0.37, Math.sin(i) * 3, -i * 0.11]), uv: Array.from({ length: n }, (_, i) => [i / n, (i % 7) / 7]), f: Array.from({ length: n - 2 }, (_, i) => [i, i + 1, i + 2]) },
    { name: 'TREES_1', mat: 'tree', v: [[0, 0, 0], [1, 0, 0], [0, 1, 1]], uv: [[0, 0], [1, 0], [0, 1]], f: [[0, 1, 2]] },
  ];
  const txt = Core.toOBJ(meshes, 'track.mtl');
  for (const spill of [1000, 1 << 30]) {
    const b = Core.toOBJBlob(meshes, 'track.mtl', spill);
    assert.equal(await b.text(), txt, 'spill=' + spill);
    assert.equal(b.size, Buffer.byteLength(txt));
  }
});

test('dedupe de texturas: alias solo con contenido idéntico y sin guardar los bytes de cada textura', () => {
  const pick = name => { const i = src.indexOf('function ' + name + '('); assert.ok(i >= 0, name); let d = 0; for (let k = src.indexOf('{', i); k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) return src.slice(i, k + 1); } };
  const PH = new Uint8Array([1, 2, 3]), S = {};
  const T = new Function('S', 'canvasToDDS', 'EXPORTKIT', 'const TEXDEDUP = { seen: new Map(), alias: new Map(), used: null };\n' + ['texAlias', 'texDedupe', 'texDedupeIn'].map(pick).join('\n') + '\nreturn { texDedupe, texAlias, TEXDEDUP };')(S, () => PH, require('../src/exportkit.js'));
  const a = new Uint8Array(1 << 20).map((_, i) => (i * 13) & 255), b = a.slice(), c = a.slice(); c[c.length - 1] ^= 1;
  assert.equal(T.texDedupe('a.dds', a), a); assert.equal(T.texDedupe('b.dds', b), PH); assert.equal(T.texDedupe('c.dds', c), c);
  assert.equal(T.texAlias('b.dds'), 'a.dds'); assert.equal(T.texAlias('c.dds'), 'c.dds');
  for (const v of T.TEXDEDUP.seen.values()) assert.ok(!Object.values(v).some(x => ArrayBuffer.isView(x)), 'TEXDEDUP.seen no retiene bytes');
});
