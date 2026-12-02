// H2 paso 1 (aprobado): correcciones de H1 (costura) y H2 (parche) cableadas en src/app.js.
// Extrae las funciones REALES del archivo, no copias. Deben fallar antes del cableado y pasar después.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'src', 'app.js'), 'utf8');

function grabFn(src, name) {
  const i = src.indexOf('function ' + name + '(');
  assert.ok(i >= 0, `falta en src/app.js la función ${name}`);
  let d = 0, j = src.indexOf('{', i), q = null, esc = false;
  for (; j < src.length; j++) {
    const c = src[j];
    if (q) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (c === '{') d++; else if (c === '}' && --d === 0) return src.slice(i, j + 1);
  }
  throw new Error(`función sin cierre: ${name}`);
}
function helpers() {
  const names = ['rgSmooth01', 'rgLateralU', 'rgGrainWeight', 'rgFranjaWeights'];
  const defs = names.map(n => grabFn(app, n)).join('\n');
  return new Function(defs + '\nreturn {' + names.join(',') + '};')();
}

test('H1.1: el muestreo lateral de la rama LIBR no salta en s = 0', () => {
  const { rgLateralU } = helpers();
  const izq = rgLateralU(-0.01, 4, 0.4, 1), der = rgLateralU(0.01, 4, 0.4, 1);
  assert.ok(Math.abs(der - izq) < 0.02, `salto en el eje: ${Math.abs(der - izq).toFixed(4)}`);
  assert.ok(rgLateralU(-4, 4, 0.4, 1) >= 0 && rgLateralU(4, 4, 0.4, 1) <= 1);
});

test('H1.2: la identidad de grano este/oeste se reparte, no cambia de golpe', () => {
  const { rgGrainWeight } = helpers();
  const antes = rgGrainWeight(0, 1, -0.01, 1.5), despues = rgGrainWeight(0, 1, 0.01, 1.5);
  assert.ok(antes > 0.05 && antes < 0.95, `antes: ${antes}`);
  assert.ok(despues > 0.05 && despues < 0.95, `después: ${despues}`);
  assert.ok(Math.abs(despues - antes) < 0.05, `salto: ${Math.abs(despues - antes)}`);
  assert.equal(rgGrainWeight(0, 1, -10, 1.5), 0);
  assert.equal(rgGrainWeight(0, 1, 10, 1.5), 1);
});

test('H2.1: el límite entre franjas laterales se reparte, no cambia de golpe', () => {
  const { rgFranjaWeights } = helpers();
  const ak = [0, 1.2, 2.8, 4.0, 5.4, 6.4];
  const antes = rgFranjaWeights(ak[2] - 0.01, ak, 0.3);
  const despues = rgFranjaWeights(ak[2] + 0.01, ak, 0.3);
  for (const w of [antes, despues]) {
    assert.equal(w.length, 5);
    assert.ok(w[1] > 0.05 && w[1] < 0.95, `franja 1: ${w[1]}`);
    assert.ok(w[2] > 0.05 && w[2] < 0.95, `franja 2: ${w[2]}`);
  }
  assert.ok(Math.abs(antes[1] - despues[1]) < 0.15, 'no debe haber escalón entre franjas');
});

test('H2.2: pesos de franja deterministas y normalizados', () => {
  const { rgFranjaWeights } = helpers();
  const ak = [0, 1.2, 2.8, 4.0, 5.4, 6.4];
  for (const a2 of [0.1, 1.19, 1.21, 2.79, 2.81, 4.5, 6.3]) {
    const w = rgFranjaWeights(a2, ak, 0.3);
    assert.ok(Math.abs(w.reduce((a, b) => a + b, 0) - 1) < 1e-9, `suma en a2=${a2}`);
    assert.deepEqual(w, rgFranjaWeights(a2, ak, 0.3));
  }
});

test('H1.3: el espejo Math.sign fue sustituido en el punto real de app.js', () => {
  assert.doesNotMatch(app, /Math\.sign\(s \|\| 1\)/, 'queda el espejo duro en la rama LIBR');
  assert.match(app, /rgLateralU\(s, P\.hw, uo, fl\)/, 'la rama LIBR no usa el corrector lateral');
});

test('H1.4: RGLIB.color reparte la identidad W/E en una franja alrededor de s = 0', () => {
  const m = app.match(/  color\(L, d, s, hw, mk(?:, cx)?\) \{/); // v10 añade el contexto de zona/centros
  assert.ok(m, 'no se encontró RGLIB.color');
  const i = m.index;
  const j = app.indexOf('\n  },', i);
  const body = app.slice(i, j < 0 ? i + 4000 : j);
  assert.match(body, /rgGrainWeight\(/, 'RGLIB.color no usa el fundido de grano');
  assert.match(body, /eastAt\(d, -s\)/, 'no se muestrea el lado opuesto');
});

test('H2.3: paintSideBands.sample ya no selecciona la franja con un escalón', () => {
  assert.doesNotMatch(app, /while \(k < 4 && a2 >= ak\[k \+ 1\]\) k\+\+/, 'queda la selección escalonada');
  assert.match(app, /rgFranjaWeights\(a2, ak, 0\.3\)/, 'sample no usa los pesos con fundido');
});
