// Kit de exportación (src/exportkit.js): ZIP streaming, ZIP64, Blob por trozos, cancelación y
// huella de mallas para el checkpoint KN5. El ZIP se valida con un lector independiente (Python zipfile).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { ZipStreamWriter, crc32, meshSignature, sameSignature } = require('../src/exportkit.js');

const sha = (u8) => crypto.createHash('sha256').update(u8).digest('hex');
function pyCheck(buf) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'exportkit-'));
  const f = path.join(dir, 't.zip');
  fs.writeFileSync(f, buf);
  const code = 'import zipfile,hashlib,json,sys\nz=zipfile.ZipFile(sys.argv[1])\nprint(json.dumps({"bad":z.testzip(),"files":{i.filename:[i.file_size,i.compress_type,hashlib.sha256(z.read(i)).hexdigest()] for i in z.infolist()}}))';
  const r = spawnSync('python', ['-c', code, f], { encoding: 'utf8' });
  fs.rmSync(dir, { recursive: true, force: true });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}
function pseudo(n, seed) { const u = new Uint8Array(n); let x = seed >>> 0; for (let i = 0; i < n; i++) { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; u[i] = x >>> 24; } return u; }
async function bytesOf(res) { return Buffer.from(await res.blob.arrayBuffer()); }

test('crc32 coincide con zlib', () => {
  const zlib = require('node:zlib');
  const u = pseudo(100000, 7);
  if (zlib.crc32) assert.equal(crc32(u), zlib.crc32(u));
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('ZIP normal: texto DEFLATE, binario STORE, Blob grande por trozos y vacío; Python lo lee sin errores', async () => {
  const w = new ZipStreamWriter(); await w.init(null);
  const txt = 'línea de prueba ñ\n'.repeat(5000);
  const bin = pseudo(300000, 1);
  const big = pseudo(9 * 1024 * 1024 + 123, 2); // cruza el trozo de 8 MB del CRC y los de 4 MB de escritura
  await w.writeEntry('content/tracks/x/data/surfaces.ini', txt, { compression: 'DEFLATE' });
  await w.writeEntry('content/tracks/x/map.png', bin, { compression: 'STORE' });
  await w.writeEntry('content/tracks/x/x.kn5', new Blob([big]), { compression: 'STORE' });
  await w.writeEntry('vacio.txt', '', { compression: 'DEFLATE' });
  const res = await w.close();
  assert.equal(res.zip64, false);
  const buf = await bytesOf(res);
  assert.equal(buf.length, res.size);
  const py = pyCheck(buf);
  assert.equal(py.bad, null);
  assert.deepEqual(py.files['content/tracks/x/data/surfaces.ini'][0], Buffer.byteLength(txt));
  assert.equal(py.files['content/tracks/x/data/surfaces.ini'][1], 8);
  assert.equal(py.files['content/tracks/x/data/surfaces.ini'][2], sha(Buffer.from(txt)));
  assert.deepEqual(py.files['content/tracks/x/map.png'], [bin.length, 0, sha(bin)]);
  assert.deepEqual(py.files['content/tracks/x/x.kn5'], [big.length, 0, sha(big)]);
  assert.deepEqual(py.files['vacio.txt'][0], 0);
  // formato clásico (sin ZIP64): versión 20 y sin campos extra en las cabeceras locales
  assert.equal(buf.readUInt32LE(0), 0x04034b50); assert.equal(buf.readUInt16LE(4), 20); assert.equal(buf.readUInt16LE(28), 0);
  assert.equal(buf.readUInt32LE(buf.length - 22), 0x06054b50);
});

test('ZIP64 forzado (umbral bajo): registros ZIP64 válidos y Python lo lee', async () => {
  const w = new ZipStreamWriter({ zip64Threshold: 1000 }); await w.init(null);
  const a = pseudo(5000, 3), b = pseudo(800, 4), c = pseudo(20000, 5);
  await w.writeEntry('a.bin', a, { compression: 'STORE' });   // tamaño > umbral
  await w.writeEntry('b.bin', b, { compression: 'STORE' });   // tamaño < umbral pero offset > umbral
  await w.writeEntry('c.kn5', new Blob([c]), { compression: 'STORE' });
  await w.writeEntry('d.txt', 'x'.repeat(4000), { compression: 'DEFLATE' }); // comprimido < umbral, sin comprimir > umbral
  const res = await w.close();
  assert.equal(res.zip64, true);
  const buf = await bytesOf(res);
  const py = pyCheck(buf);
  assert.equal(py.bad, null);
  assert.deepEqual(py.files['a.bin'], [a.length, 0, sha(a)]);
  assert.deepEqual(py.files['b.bin'], [b.length, 0, sha(b)]);
  assert.deepEqual(py.files['c.kn5'], [c.length, 0, sha(c)]);
  assert.equal(py.files['d.txt'][2], sha(Buffer.from('x'.repeat(4000))));
  // registro y localizador ZIP64 antes del EOCD
  assert.equal(buf.readUInt32LE(buf.length - 22 - 20), 0x07064b50);
  const recOff = Number(buf.readBigUInt64LE(buf.length - 22 - 20 + 8));
  assert.equal(buf.readUInt32LE(recOff), 0x06064b50);
});

test('modo streaming: escribe en el writable del handle y no acumula partes en memoria', async () => {
  const chunks = []; let closed = false;
  const handle = { async createWritable() { return { async write(c) { chunks.push(Buffer.from(c)); }, async close() { closed = true; }, async abort() { } }; } };
  const w = new ZipStreamWriter(); await w.init(handle);
  await w.writeEntry('x.kn5', new Blob([pseudo(50000, 9)]), { compression: 'STORE' });
  const res = await w.close();
  assert.equal(res.streamed, true); assert.equal(closed, true); assert.equal(w.parts.length, 0);
  const buf = Buffer.concat(chunks);
  assert.equal(buf.length, res.size);
  assert.equal(pyCheck(buf).bad, null);
});

test('cancelación: checkAbort corta writeEntry con el motivo', async () => {
  let stop = null;
  const w = new ZipStreamWriter({ checkAbort: () => stop }); await w.init(null);
  await w.writeEntry('ok.txt', 'hola');
  stop = 'Exportación cancelada por el usuario';
  await assert.rejects(() => w.writeEntry('x.kn5', new Blob([pseudo(10000, 1)]), { compression: 'STORE' }), /cancelada por el usuario/);
  await w.abort();
  assert.equal(w.closed, true);
});

test('Blob con DEFLATE en streaming: mismo ZIP que el texto equivalente y Python lo lee', async () => {
  const txt = Array.from({ length: 200000 }, (_, i) => `v ${(i * 0.37).toFixed(3)} ${(i % 97).toFixed(3)} ${(-i * 0.11).toFixed(3)}`).join('\n');
  const mtime = new Date(2026, 10, 22, 12, 0, 0);
  const zips = [];
  for (const data of [txt, new Blob(txt.match(/[\s\S]{1,70000}/g))]) {
    const w = new ZipStreamWriter(); await w.init(null);
    await w.writeEntry('fuente/track.obj', data, { compression: 'DEFLATE', mtime });
    zips.push(await bytesOf(await w.close()));
  }
  assert.ok(zips[0].equals(zips[1]), 'el Blob en streaming debe producir los mismos bytes que el string');
  const py = pyCheck(zips[1]);
  assert.equal(py.bad, null);
  assert.deepEqual(py.files['fuente/track.obj'], [Buffer.byteLength(txt), 8, sha(Buffer.from(txt))]);
});

test('toOBJParts da exactamente el mismo texto que toOBJ, en trozos acotados', () => {
  const Core = require('../src/core.js');
  const meshes = [
    { name: '1ROAD', mat: 'gravel', v: Array.from({ length: 300 }, (_, i) => [i, i * 0.5, i * 0.1]), uv: Array.from({ length: 300 }, (_, i) => [i / 300, 0.5]), f: Array.from({ length: 298 }, (_, i) => [i, i + 1, i + 2]) },
    { name: 'TREES_1', mat: 'tree', v: [[0, 0, 0], [1, 0, 0], [0, 1, 1]], uv: [[0, 0], [1, 0], [0, 1]], f: [[0, 1, 2]] },
  ];
  const parts = Core.toOBJParts(meshes, 'track.mtl', 100);
  assert.ok(parts.length > 10);
  assert.ok(parts.every(p => p.split('\n').length <= 101));
  assert.equal(parts.join(''), Core.toOBJ(meshes, 'track.mtl'));
});

test('regresiones de Stage 5 (H1, H4) en src/app.js', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
  // H4: canvasToDDS fija el lienzo (lectura de 1 px) antes de leerlo; sin eso el KN5 cambia entre exportaciones
  assert.match(app, /function canvasPixels\(cv\) \{[^}]*getImageData\(0, 0, 1, 1\);[^}]*getImageData\(0, 0, cv\.width, cv\.height\)/);
  assert.match(app, /let img = cv\.__raw \|\| canvasPixels\(cv\);/);
  // H1: después de exportar, el botón de exportar no se oculta
  const run = app.slice(app.indexOf('async function runExportZip'), app.indexOf("$('#zipBtn').onclick"));
  assert.ok(run.length > 100);
  assert.doesNotMatch(run, /\$\('#zipBtn'\)\.style\.display = 'none'/);
  assert.match(run, /if \(S\.result\) \$\('#zipBtn'\)\.style\.display = 'block'/);
});

test('huella de mallas: igual para copias, cambia si el editor agrega mallas o mueve vértices', () => {
  const mk = () => [{ name: '1ROAD', mat: 'gravel', v: [[0, 0, 0], [1, 0, 0], [1, 1, 0.5]], f: [[0, 1, 2]] }, { name: 'TREES_1', mat: 'tree', v: [[5, 5, 5], [6, 5, 5], [6, 6, 5]], f: [[0, 1, 2]] }];
  const a = meshSignature(mk()), b = meshSignature(mk());
  assert.ok(sameSignature(a, b));
  const plus = mk(); plus.push({ name: 'OBJECTS_1', mat: 'rock', v: [[0, 0, 0]], f: [] });
  assert.ok(!sameSignature(a, meshSignature(plus)));
  const moved = mk(); moved[0].v[2][2] = 0.75;
  assert.ok(!sameSignature(a, meshSignature(moved)));
  const ren = mk(); ren[1].mat = 'lenga';
  assert.ok(!sameSignature(a, meshSignature(ren)));
  assert.ok(!sameSignature(null, a));
});

test('huella de mallas: detecta lo que señaló la revisión de OpenCode (vértice interior, caras, UV, lod, physOnly, salidas, texturas)', () => {
  const mk = () => [{ name: '1ROAD', mat: 'gravel', v: Array.from({ length: 50 }, (_, i) => [i, i * 2, 0.5]), uv: Array.from({ length: 50 }, (_, i) => [i / 50, 0]), f: Array.from({ length: 48 }, (_, i) => [i, i + 1, i + 2]) }];
  const spawn = [['AC_START_0', [1, 2, 3], [0, 1]]];
  const base = meshSignature(mk(), { spawnList: spawn, key: 'gravel:1024x1024:0:abc' });
  const variants = {
    interior: (m) => { m[0].v[17][2] = 0.5003; },
    face: (m) => { m[0].f[10] = [10, 12, 11]; },
    uv: (m) => { m[0].uv[5] = [0.11, 0.2]; },
    lod: (m) => { m[0].lod = [0, 300]; },
    physOnly: (m) => { m[0].physOnly = true; },
  };
  for (const [k, fn] of Object.entries(variants)) { const m = mk(); fn(m); assert.ok(!sameSignature(base, meshSignature(m, { spawnList: spawn, key: 'gravel:1024x1024:0:abc' })), k); }
  assert.ok(!sameSignature(base, meshSignature(mk(), { spawnList: [['AC_START_0', [1, 2, 3.5], [0, 1]]], key: 'gravel:1024x1024:0:abc' })), 'spawn');
  assert.ok(!sameSignature(base, meshSignature(mk(), { spawnList: spawn, key: 'gravel:1024x1024:0:abd' })), 'texturas');
  assert.ok(sameSignature(base, meshSignature(mk(), { spawnList: spawn, key: 'gravel:1024x1024:0:abc' })), 'copia idéntica');
});

// ---- Memoria (14/12/2026, docs/auditorias/OPTIMIZACION_EXPORTACION_2026_12_14.md §Memoria) ----
test('SHA-256 por trozos: igual a node:crypto con cualquier corte, y sha256Blob igual al del archivo entero', async () => {
  const { createSha256, sha256Blob } = require('../src/exportkit.js');
  for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 128, 100003]) {
    const u = pseudo(n, n + 3), h = createSha256(); let i = 0, k = 1;
    while (i < n) { const e = Math.min(n, i + k); h.update(u.subarray(i, e)); i = e; k = (k * 7 + 3) % 97 + 1; }
    assert.equal(h.hex(), sha(u), 'n=' + n);
  }
  const big = pseudo(3 * 1024 * 1024 + 17, 9);
  assert.equal(await sha256Blob(new Blob([big]), 1024 * 1024 + 5), sha(big)); // cortes que no caen en bloques de 64 B
});

async function zipConSpill(spillBytes) {
  const w = new ZipStreamWriter({ spillBytes }); await w.init(null);
  const mtime = new Date(2026, 11, 14, 12, 0, 0);
  const kn5 = pseudo(5 * 1024 * 1024 + 77, 4); for (let i = 0; i < kn5.length; i += 3) kn5[i] = 0; // comprimible
  await w.writeEntry('t/x.kn5', new Blob([kn5]), { compression: 'DEFLATE', mtime }); // Blob DEFLATE (salida comprimida guardada aparte)
  await w.writeEntry('t/obj.obj', new Blob(['v 1 2 3\n'.repeat(40000), 'f 1/1/1 2/2/2 3/3/3\n'.repeat(30000)]), { compression: 'DEFLATE', mtime });
  await w.writeEntry('t/big.bin', new Blob([pseudo(2 * 1024 * 1024 + 5, 6)]), { compression: 'STORE', mtime });
  await w.writeEntry('t/a.txt', 'hola ñ\n'.repeat(9000), { compression: 'DEFLATE', mtime });
  const res = await w.close();
  return { w, res, buf: await bytesOf(res) };
}

test('ZIP en memoria pasado a Blobs cada pocos bytes: mismo ZIP byte a byte y no retiene los trozos al terminar', async () => {
  const sin = await zipConSpill(1 << 40), con = await zipConSpill(256 * 1024);
  assert.ok(con.w.spilled.length === 0 && con.w.parts.length === 0 && con.w.partsBytes === 0, 'tras cerrar no quedan trozos vivos en el writer');
  assert.ok(sin.w.parts.length === 0 && sin.w.spilled.length === 0);
  assert.equal(con.buf.length, sin.buf.length);
  assert.ok(con.buf.equals(sin.buf), 'mismo ZIP con y sin pasar a Blob');
  assert.strictEqual(await con.w.close(), con.res, 'cerrar dos veces devuelve el mismo resultado (no un ZIP vacío)');
  const py = pyCheck(con.buf); assert.equal(py.bad, null); assert.equal(Object.keys(py.files).length, 4);
});

test('el writer cuenta lo pendiente y lo pasa a Blob al llegar al umbral', async () => {
  const w = new ZipStreamWriter({ spillBytes: 1000 }); await w.init(null);
  await w.writeEntry('a.bin', pseudo(5000, 1), { compression: 'STORE' });
  assert.ok(w.spilled.length >= 1 && w.partsBytes < 1000);
  await w.abort(); assert.equal(w.spilled.length, 0); assert.equal(w.parts.length, 0);
});
