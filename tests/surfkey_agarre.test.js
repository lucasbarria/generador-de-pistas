// 14/12 (auditoría física, punto 4): el selector #surfKey se armaba antes de cargar parametros_fisicos.json y mostraba
// agarres viejos. surfKeyOpciones() se vuelve a llamar después de aplicar el json; este test ejecuta la función real.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../src/app.js', 'utf8');
const fn = src.match(/function surfKeyOpciones\(\) \{[^\n]*?\} \/\//)[0].replace(/ \/\/$/, '');
const esc = src.match(/function escHtml\(s\) \{[^\n]*\}/)[0];
test('surfKeyOpciones usa el agarre vigente de SURF (no el de MATDEF al arrancar)', () => {
  const SURF = { GRAVEL: { name: 'Ripio', mu: 0.85 }, STONY: { name: 'Pedregoso <b>', mu: 0.8 } }, ROAD_KEYS = ['GRAVEL', 'STONY'];
  const f = new Function('SURF', 'ROAD_KEYS', esc + '\n' + fn + '\nreturn surfKeyOpciones;')(SURF, ROAD_KEYS);
  assert.match(f(), /Ripio \(agarre 85%\)/);
  SURF.GRAVEL.mu = 0.9; SURF.STONY.mu = 0.85; // lo que hace el bloque que aplica parametros_fisicos.json
  const h = f(); assert.match(h, /Ripio \(agarre 90%\)/); assert.match(h, /agarre 85%/); assert.ok(!/<b>/.test(h), 'nombre escapado');
  assert.match(src, /sk\.innerHTML = surfKeyOpciones\(\)/, 'se rearma después del json');
});
