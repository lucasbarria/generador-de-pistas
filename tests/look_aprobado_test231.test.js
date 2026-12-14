// Look de cuneta/talud aprobado por Lucas en test231 (8/12/2026): lo fija para toda pista nueva.
// Si un cambio futuro lo toca a propósito, actualizar este test junto con el OK de Lucas.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const app = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
test('look aprobado test231: modo foto por defecto en pistas nuevas', () => {
  assert.match(app, /var EXPORT_MATERIAL_MODE = 'photo';/);
  assert.match(app, /includes\(mode\) \? mode : 'photo';/);
});
test('look aprobado test231: degradado y tonos de la cuneta y el talud', () => {
  assert.match(app, /rgFranjaWeights\(a2, ak, 2\.2\)/, 'fundido de franjas 2,2 m');
  assert.match(app, /const wet = \(barro \? 0\.66 : 0\.95\)/, 'fondo de cuneta no muy oscuro');
  assert.match(app, /const T = \[0\.42, 0\.5, 0\.4\]/, 'tono del talud (foto modelo)');
  assert.match(app, /\[0\.74, 0\.84, 0\.6\]/, 'tono del pasto de la banda');
  assert.match(app, /Ym\) - 1\) \* 0\.8;/, 'detalle de luminancia del talud (no borroso)');
  assert.match(app, /\? 'loose' : 'dirt'\)/, 'grano de la cuneta desde la foto del ripio');
});
