// Deduplicador de texturas vs. texturas sin uso (auditoría 14/12). Ejecuta el código REAL de app.js: texDedupe/texDedupeIn/
// texAlias/texOptApply y el texUsed de buildKN5 (extraído del fuente), simulando el bucle de texturas y el writeMats final.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const src = fs.readFileSync(__dirname + '/../src/app.js', 'utf8');
const pick = name => { const i = src.indexOf('function ' + name + '('); assert.ok(i >= 0, name); let d = 0, j = src.indexOf('{', i); for (let k = j; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}') { d--; if (!d) return src.slice(i, k + 1); } } };
const bodyOf = re => { const m = src.match(re); assert.ok(m, String(re)); return m[0]; };
const TEXUSED = bodyOf(/const texUsed = \(name, bytes\) => \{[^\n]*?\};/);
const TEXREFS_SET = (src.match(/\n\s*(TEXDEDUP\.used = TEXREFS;)/) || [])[1] || ''; // línea que agrega el arreglo (vacía antes)
const PH = new Uint8Array(64).fill(7); // marcador 4×4 (canvasToDDS simulado)
// Simula buildKN5: texturas en orden `order` ([nombre, bytes]); `refs` = nombres que writeMats referencia (TEXREFS).
function exportar(order, refs, texOpt) {
  const S = { texOpt: texOpt || null };
  const H = new Function('S', 'canvasToDDS', 'TEXREFS', 'EXPORTKIT', 'const TEXDEDUP = { seen: new Map(), alias: new Map() };\n' +
    [pick('texAlias'), pick('texDedupe'), pick('texDedupeIn'), pick('texOptApply')].join('\n') +
    '\nTEXDEDUP.seen.clear(); TEXDEDUP.alias.clear();\n' + TEXREFS_SET + '\n' + TEXUSED +
    '\nreturn { texAlias, texOptApply, texUsed };')(S, () => PH, refs ? new Set(refs) : null, require('../src/exportkit.js'));
  const kn5 = new Map(); for (const [n, b] of order) kn5.set(n, H.texUsed(n, H.texOptApply(n, b)));
  const mats = (refs || []).map(n => H.texAlias(n)); // lo que writeMats escribe en cada slot
  return { kn5, mats, log: S.texOptLog || [] };
}
const tex = (len, seed) => { const b = new Uint8Array(len); for (let i = 0; i < len; i++) b[i] = (i * 31 + seed * 7) & 255; return b; };
// cada referencia de material tiene que resolver a una textura escrita con el contenido completo
const sano = (r, esperado) => r.mats.forEach((n, i) => { assert.ok(r.kn5.has(n), 'ref a textura no escrita: ' + n); assert.deepEqual(r.kn5.get(n), esperado[i], 'contenido de la ref ' + i + ' (' + n + ')'); });

test('DEFECTO: sin uso idéntica a una usada y ANTES → la usada no puede quedar apuntando a un 4×4', () => {
  const a = tex(8192, 1);
  const r = exportar([['sinuso.dds', a], ['usada.dds', a.slice()]], ['usada.dds']);
  sano(r, [a]);
});
test('orden invertido (usada antes, sin uso después): sana', () => { const a = tex(8192, 1);
  const r = exportar([['usada.dds', a], ['sinuso.dds', a.slice()]], ['usada.dds']); sano(r, [a]); assert.deepEqual(r.kn5.get('sinuso.dds'), PH); });
test('dos idénticas usadas, igual tamaño: la segunda es alias de la primera y ambas refs ven el contenido', () => { const a = tex(8192, 2);
  const r = exportar([['a.dds', a], ['b.dds', a.slice()]], ['a.dds', 'b.dds']); assert.deepEqual(r.mats, ['a.dds', 'a.dds']); sano(r, [a, a]); assert.deepEqual(r.kn5.get('b.dds'), PH); });
test('idénticas de distinto tamaño (prefijo común): no se deduplican', () => { const a = tex(16384, 3), b = a.slice(0, 8192);
  const r = exportar([['g.dds', a], ['c.dds', b]], ['g.dds', 'c.dds']); assert.deepEqual(r.mats, ['g.dds', 'c.dds']); sano(r, [a, b]); });
test('chica sin uso + grande usada: la grande sale entera', () => { const a = tex(16384, 4), c = tex(8192, 4);
  const r = exportar([['chica.dds', c], ['grande.dds', a]], ['grande.dds']); sano(r, [a]); assert.deepEqual(r.kn5.get('chica.dds'), PH); });
test('colisión de hash FNV con contenido distinto: no hay alias', () => { const buf = p => { const b = new Uint8Array(8192); b.set(p); return b; };
  const c1 = buf([251, 164, 110, 147, 27, 139, 124, 180]), c2 = buf([203, 211, 129, 127, 87, 196, 65, 250]);
  for (const refs of [['c1.dds', 'c2.dds'], ['c2.dds']]) { const r = exportar([['c1.dds', c1], ['c2.dds', c2]], refs); assert.deepEqual(r.mats, refs); sano(r, refs.map(n => n === 'c1.dds' ? c1 : c2)); } });
test('varias referencias a la misma textura y a sus duplicadas (con una sin uso primero)', () => { const a = tex(8192, 5);
  const r = exportar([['x0.dds', a], ['x1.dds', a.slice()], ['x2.dds', a.slice()]], ['x1.dds', 'x2.dds', 'x1.dds']);
  sano(r, [a, a, a]); assert.equal(new Set(r.mats).size, 1, 'una sola copia real'); });
test('sin referencias (ensayo en seco falló → TEXREFS null): dedupe como antes, sin 4×4 por uso', () => { const a = tex(8192, 6);
  const r = exportar([['a.dds', a], ['b.dds', a.slice()]], null); assert.deepEqual(r.kn5.get('a.dds'), a); assert.deepEqual(r.kn5.get('b.dds'), PH); });
test('texturas sin uso y únicas: 4×4 (comportamiento previo intacto)', () => { const a = tex(8192, 7), b = tex(8192, 8);
  const r = exportar([['u.dds', a], ['n.dds', b]], ['u.dds']); sano(r, [a]); assert.deepEqual(r.kn5.get('n.dds'), PH); });
test('dedupe=false: nada se aliasa; la sin uso igual va 4×4', () => { const a = tex(8192, 9);
  const r = exportar([['sinuso.dds', a], ['usada.dds', a.slice()]], ['usada.dds'], { dedupe: false }); sano(r, [a]); });
