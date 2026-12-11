// test310: capa fade_hielo con borde suave (marching squares) y mismo shader/modo que las rodadas (sin reflejo).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = __dirname + '/../src/';
globalThis.RODADAS = require(path + 'rodadas.js');
const Core = require(path + 'core.js');

const PTS = []; for (let d = 0; d <= 400; d += 50) PTS.push([d, 30 * Math.sin(d / 150)]);
const ruta = h => Core.buildRoute({ pts: PTS, closed: false, width: 7, hSmooth: 0, height: () => 100, ditch: 'both', procAccess: false, surfaceAt: () => 'GRAVEL', hielo: h });
const hielo = r => r.meshes.filter(m => m.mat === 'fade_hielo');

test('borde suave: hay triángulos no rectángulos (cruces interpolados sobre las aristas)', () => {
  const H = hielo(ruta({ cobertura: 0.4, variante: 'compacto', semilla: 4 })); assert.ok(H.length);
  let poly = 0, tris = 0; for (const m of H) { tris += m.f.length; for (const f of m.f) { const v = f.map(i => m.v[i]);
    const e = [0, 1, 2].map(k => Math.hypot(v[(k + 1) % 3][0] - v[k][0], v[(k + 1) % 3][1] - v[k][1]));
    if (e.some(x => x > 0.02 && Math.abs(x - 0.5) > 0.03 && Math.abs(x - Math.SQRT2 * 0.5) > 0.05)) poly++; } }
  assert.ok(poly > tris * 0.03, `${poly} de ${tris} triángulos de borde`);
});

test('cobertura creciente = superconjunto (todo vértice con 0,3 está cubierto con 0,6)', () => {
  const a = hielo(ruta({ cobertura: 0.3, variante: 'negro', semilla: 8 })), b = hielo(ruta({ cobertura: 0.6, variante: 'negro', semilla: 8 }));
  const area = ms => ms.reduce((s, m) => s + m.f.reduce((t, [i, j, k]) => { const p = m.v[i], q = m.v[j], r = m.v[k]; return t + Math.abs((q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1])) / 2; }, 0), 0);
  assert.ok(area(b) > area(a));
});

test('app.js: fade_hielo sin reflejo, ksPerPixelAT con mezcla como las rodadas', () => {
  const src = fs.readFileSync(path + 'app.js', 'utf8');
  const ra = /const reflAll = m => ([^\n]*)/.exec(src); assert.ok(ra); assert.ok(!/fade_hielo/.test(ra[1]), ra[1]);
  assert.ok(/startsWith\('fade_'\)\) \{[^\n]*MAT_SHADER\[m\] = \{ shader: 'ksPerPixelAT', alpha: true, blend: true \}/.test(src));
  assert.ok(!/const hasNormal = m => m === 'fade_hielo'/.test(src));
});
