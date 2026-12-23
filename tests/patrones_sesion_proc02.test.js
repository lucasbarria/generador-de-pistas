// PROC-02/04 (13/12): abrir un proyecto viejo dejaba S.patronesV2 = false toda la sesión, incluso para un recorrido nuevo.
// Corre los manejadores reales de «Borrar todo» y «Deshacer punto» (src/app.js) y la carga del campo `patrones`.
const test = require('node:test');
const assert = require('node:assert/strict');
const src = require('fs').readFileSync(__dirname + '/../src/app.js', 'utf8');
function bloque(ini) { const i = src.indexOf(ini); assert.ok(i >= 0, 'falta ' + ini); let p = 0;
  for (let j = src.indexOf('{', i); j < src.length; j++) { if (src[j] === '{') p++; else if (src[j] === '}' && --p === 0) return src.slice(i, j + 1); } }
function app() {
  const H = {}, S = { wps: [[1, 2]], markers: [], side: [], patronesV2: false }, G = { path: [5, 6], steps: [2], virtual: [] };
  const $ = id => (H[id] = H[id] || {}), nada = () => {};
  const code = `let clearUndo = null;\n${bloque("function proyectoNuevoMarcas() {")}\n${bloque("$('#undo').onclick = () => {")};\n${bloque("$('#clear').onclick = () => {")};`;
  new Function('$', 'S', 'G', 'map', 'buildGraph', 'drawSide', 'drawTrace', 'refreshRoute', 'traceMode', 'log', 'addWp', code)(
    $, S, G, { removeLayer: nada }, nada, nada, nada, nada, () => 'pick', nada, ll => S.wps.push(ll));
  return { S, G, borrar: () => H['#clear'].onclick(), deshacer: () => H['#undo'].onclick() };
}

test('PROC-02/04: después de un proyecto viejo, «Borrar todo» (recorrido nuevo) vuelve a los patrones con semilla', () => {
  const A = app(); assert.equal(A.S.patronesV2, false, 'proyecto viejo abierto');
  A.borrar(); assert.equal(A.S.patronesV2, true);
});

test('PROC-02/04: «Deshacer punto» después de borrar devuelve el recorrido viejo con su marca (no cambia de aspecto)', () => {
  const A = app(); A.borrar(); A.deshacer();
  assert.deepEqual(A.G.path, [5, 6]); assert.equal(A.S.patronesV2, false);
});

test('PROC-02/04: cargar otro proyecto fija la marca según ese proyecto (nuevo → true, viejo → false)', () => {
  const linea = src.slice(src.indexOf('S.patronesV2 = st.patrones === 2'), src.indexOf('\n', src.indexOf('S.patronesV2 = st.patrones === 2')));
  const f = new Function('S', 'st', linea.split(';')[0] + ';');
  const S = { patronesV2: false }; f(S, { patrones: 2 }); assert.equal(S.patronesV2, true); f(S, {}); assert.equal(S.patronesV2, false);
});
