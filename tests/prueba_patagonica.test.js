// Descarga pública de las tres pistas de prueba (28/12/2026): datos, unión de trozos, rechazo de archivos dañados y ZIP conjunto.
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), { createHash } = require('crypto');
const R = path.join(__dirname, '..'), P = require('../src/prueba_patagonica.js'), lee = f => fs.readFileSync(path.join(R, f), 'utf8');
const sha = b => createHash('sha256').update(b).digest('hex');
const falsa = L => ({ bytes: L.reduce((s, b) => s + b.length, 0), partes: L.map((b, i) => ['x/' + i, b.length, sha(b)]) });
const servir = L => async u => new Response(L[+u.split('/').pop()]);

test('tres pistas con los hashes de las versiones probadas en AC; los trozos suman el total', () => {
  assert.deepStrictEqual(P.PISTAS.map(p => [p.letra, p.bytes, p.sha256]), [
    ['A', 136352848, '2727aaf564d866578baf8ca95837aef8b0367a840b1926fe98c85b5c990b4436'],
    ['B', 169501994, '089dedee1c89def07a0655980915b63e10f38082155bebe5c8fb0bf311dde97c'],
    ['C', 134686896, '743f3568e713251f7e8d6412c180bc20e8396c9e2e00a9ab1f33bb19b851b60c']]);
  for (const p of P.PISTAS) { assert.strictEqual(p.partes.reduce((s, q) => s + q[1], 0), p.bytes); assert.strictEqual(p.largo, '1,39 km'); assert.ok(fs.existsSync(path.join(R, 'identidad-patagonica', p.letra + '.webp'))); }
  assert.match(P.COMMIT, /^[0-9a-f]{40}$/);
});
test('la página liviana usa el mismo módulo que la app, y la app lo lleva en el index', () => {
  const m = lee('src/prueba_patagonica.js'); assert.strictEqual(lee('identidad-patagonica/prueba_patagonica.js'), m);
  assert.ok(lee('index.html').includes(m)); assert.match(lee('src/template.html'), /id="patTarjetas"/);
});
test('une los trozos en orden', async () => { const L = [Buffer.from('uno'), Buffer.from('dos!'), Buffer.from('tres')]; let n = 0;
  const b = Buffer.from(await (await P.bajar(falsa(L), v => { n = v; }, null, servir(L))).arrayBuffer()); assert.ok(b.equals(Buffer.concat(L))); assert.strictEqual(n, 11); });
test('un trozo dañado, cortado o que no está NO se entrega', async () => { const L = [Buffer.from('uno'), Buffer.from('dos!')], f = falsa(L);
  await assert.rejects(P.bajar(f, () => {}, null, servir([L[0], Buffer.from('dosX')])), /no coincide/);
  await assert.rejects(P.bajar(f, () => {}, null, servir([L[0], Buffer.from('do')])), /incompleto/);
  await assert.rejects(P.bajar(f, () => {}, null, async () => new Response('', { status: 404 })), /404/); });
test('un corte pasajero se reintenta', async () => { const L = [Buffer.from('uno')]; let k = 0; const b = await P.bajar(falsa(L), () => {}, null, async u => { if (!k++) throw new Error('corte'); return servir(L)(u); }); assert.strictEqual(b.size, 3); assert.strictEqual(k, 2); });
test('el ZIP conjunto se abre y trae los originales sin cambios', async () => { const JSZip = require('../assets_ui/jszip-3.10.1.min.js'), { crc32 } = require('zlib'), D = [['a.zip', Buffer.from('contenido A')], ['ñ b.zip', Buffer.alloc(5000, 7)]];
  if (!crc32) return; const z = await JSZip.loadAsync(Buffer.from(await P.juntar(D.map(([nombre, d]) => ({ nombre, blob: new Blob([d]), crc32: crc32(d) }))).arrayBuffer()), { checkCRC32: true });
  assert.deepStrictEqual(Object.keys(z.files), D.map(d => d[0])); for (const [n, d] of D) assert.ok((await z.file(n).async('nodebuffer')).equals(d)); });
test('lo publicado no lleva rutas locales, claves ni correos', () => { for (const f of ['identidad-patagonica/index.html', 'src/prueba_patagonica.js']) assert.doesNotMatch(lee(f), /[A-Z]:\\Users|\/home\/|\/mnt\/|\/tmp\/|gh[pos]_\w{10}|[\w.]+@[\w-]+\.\w+/); });
