// 09/12 (Lucas): barba de viejo y árboles inclinados por el viento en los árboles de la biblioteca.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
global.fetch = async (u) => { const f = path.join(root, 'assets/biblioteca', path.basename(String(u))); if (!fs.existsSync(f)) return { ok: false };
  const b = fs.readFileSync(f); return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length), json: async () => JSON.parse(b), text: async () => b.toString() }; };
const B = require(path.join(root, 'src/biblioteca.js'));
const inst = [{ x: 0, y: 0, z: 0, tipo: 'L_REN', variante: 2000, escala: 1, giro: 0, dr: 5 }];
const top = m => m.v.reduce((a, v) => v[2] > a[2] ? v : a, [0, 0, -1e9]);
test('sin opciones: sin barba de viejo y árbol derecho (look aprobado intacto)', async () => {
  const r = await B.instanciasAMallas({ bibInstancias: inst }, {});
  assert.ok(!r.meshes.some(m => m.mat === 'usnea'));
});
test('barba de viejo colgando y copa corrida al este con viento del oeste', async () => {
  const a = await B.instanciasAMallas({ bibInstancias: inst }, {}), b = await B.instanciasAMallas({ bibInstancias: inst }, { lean: 1, windAz: 0, usnea: 1 });
  const U = b.meshes.find(m => m.mat === 'usnea'); assert.ok(U && U.f.length >= 8, 'hay mechones');
  assert.ok(U.v.every(v => v[2] > 0.9), 'cuelgan de ramas altas, no del piso');
  const ta = top(a.meshes.find(m => m.mat === 'bark')), tb = top(b.meshes.find(m => m.mat === 'bark'));
  assert.ok(tb[0] - ta[0] > 0.2, 'la copa se corre hacia +x (este)');
  const va = a.meshes.find(m => m.mat === 'bark').v, vb = b.meshes.find(m => m.mat === 'bark').v;
  va.forEach((v, i) => { if (v[2] < 0.3) assert.ok(Math.hypot(v[0] - vb[i][0], v[1] - vb[i][1]) < 0.02, 'la base no se mueve'); });
});
