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
test('sin S.texOpt: solo dedupe (sin pérdida); ninguna textura se achica', () => { assert.match(pick('texOptApply'), /if \(!cfg\) return texDedupe\(name, bytes\);/); assert.match(pick('texDedupe'), /cfg\.dedupe === false/); });
test('proyectos viejos: sin campo texOpt → null (texturas originales)', () => { assert.match(src, /S\.texOpt = st\.texOpt \|\| null;/); });

// Auditoría 14/12 (calidad de tests): el test de arriba solo mira el fuente con regex. Este EJECUTA texDedupe/texAlias
// reales: dos texturas iguales → la segunda pasa a alias de la primera; dos distintas con el MISMO hash FNV (colisión
// armada a mano: 8 bytes distintos y el resto en 0) no se tienen que confundir; con texOpt.dedupe = false no se toca nada.
test('texDedupe (ejecutado): iguales → alias; colisión de hash con otro contenido → no; dedupe=false → nada', () => {
  const S = {}, PLACEHOLDER = new Uint8Array([1, 2, 3]);
  const mk = () => new Function('S', 'canvasToDDS', 'EXPORTKIT', 'const TEXDEDUP = { seen: new Map(), alias: new Map() };\n' + pick('texAlias') + '\n' + pick('texDedupe') + '\n' + (/function texDedupeIn\(/.test(src) ? pick('texDedupeIn') : '') + '\nreturn { texDedupe, texAlias, TEXDEDUP };' /* 14/12: REN-05 separó el cuerpo en texDedupeIn (instrumentación por etapa) */)(S, () => PLACEHOLDER, require('../src/exportkit.js')); // 14/12 (memoria): la clave es SHA-256
  const T = mk(), buf = pre => { const b = new Uint8Array(8192); b.set(pre); return b; };
  const a = buf([9, 9, 9]), a2 = buf([9, 9, 9]);
  assert.equal(T.texDedupe('a.dds', a), a, 'la primera se guarda tal cual');
  assert.equal(T.texDedupe('b.dds', a2), PLACEHOLDER, 'la repetida se reemplaza por el marcador 4×4');
  assert.equal(T.texAlias('b.dds'), 'a.dds'); assert.equal(T.texAlias('a.dds'), 'a.dds');
  assert.ok(S.texOptLog.some(x => x.name === 'b.dds' && x.op === 'dedupe'));
  // colisión FNV-1a de 32 bits: mismos largo y hash, distinto contenido
  const c1 = buf([251, 164, 110, 147, 27, 139, 124, 180]), c2 = buf([203, 211, 129, 127, 87, 196, 65, 250]);
  const fnv = b => { let h = 0x811c9dc5; for (const x of b) { h ^= x; h = Math.imul(h, 16777619); } return h >>> 0; };
  assert.equal(fnv(c1), fnv(c2), 'la colisión armada sigue siendo colisión');
  const T2 = mk(); assert.equal(T2.texDedupe('c1.dds', c1), c1); assert.equal(T2.texDedupe('c2.dds', c2), c2, 'misma firma, otro contenido: no es alias');
  assert.equal(T2.texAlias('c2.dds'), 'c2.dds');
  // chicas (< 4 KB) y con dedupe apagado: sin cambios
  const T3 = mk(), chica = new Uint8Array(100); assert.equal(T3.texDedupe('x', chica), chica); assert.equal(T3.texDedupe('y', chica.slice()).length, 100);
  S.texOpt = { dedupe: false }; const T4 = mk(); T4.texDedupe('a', a); assert.equal(T4.texDedupe('b', a2), a2); assert.equal(T4.texAlias('b'), 'b');
});
