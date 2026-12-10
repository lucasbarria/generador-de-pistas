const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../src/core.js');
const fs = require('node:fs');

// UX-002 · prueba B: dos semillas de bordes distintas cambian las variantes de cuneta de verdad
const PTS = []; for (let d = 0; d <= 1500; d += 100) PTS.push([d, 0]);
const opts = semillaBordes => {
  const o = { pts: PTS, closed: false, width: 8, hSmooth: 0, height: (x, y) => 100 + 0.01 * x, ditch: 'both', profileOnly: true, procAccess: false,
    bordes: { seed: 7, semilla_bordes: 1, tramo_min_m: 50, tramo_max_m: 300, transicion_m: 20, probabilidad: { A: 0.35, B: 0.2, C: 0.2, D: 0.25 } } };
  if (semillaBordes != null) o.semillaBordes = semillaBordes; return o; };
const tipos = o => { Core.buildRoute(o); return o.__bordesTipos.map(a => Array.from(a).join('')); };
test('UX-002: semillaBordes llega al generador y cambia bordesIzq/bordesDer', () => {
  const s1 = tipos(opts(1)), s2 = tipos(opts(2)), s1b = tipos(opts(1));
  assert.deepEqual(s1, s1b, 'misma semilla = mismo resultado');
  assert.ok(s1[0] !== s2[0] || s1[1] !== s2[1], 'otra semilla tiene que cambiar las cunetas');
});
test('UX-002: sin semillaBordes el resultado es el de antes (semilla 1 del config)', () => {
  assert.deepEqual(tipos(opts(null)), tipos(opts(1)));
});
// UX-004 · el código que arma el proyecto no guarda contraseñas ni el token de Mapillary
test('UX-004: projectState y loadProject excluyen el token', () => {
  const app = fs.readFileSync(__dirname + '/../src/app.js', 'utf8');
  assert.match(app, /el\.type === 'password' \|\| el\.id === 'mlyToken'\) return; inputs\[el\.id\]/);
  assert.match(app, /SECRET_INPUT\(id, el\)\) continue/);
});
test('UX-004: ningún .pista.json versionado trae token', () => {
  const { execSync } = require('node:child_process');
  const files = execSync('git ls-files "*.pista.json"', { cwd: __dirname + '/..' }).toString().split('\n').filter(Boolean);
  for (const f of files) { const j = JSON.parse(fs.readFileSync(__dirname + '/../' + f, 'utf8')); const v = j.inputs && j.inputs.mlyToken; assert.ok(!v, f + ' trae mlyToken'); }
});
