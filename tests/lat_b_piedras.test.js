// LAT-B (16/12/2026) — piedras: T2 gravilla visual por anillos con variantes reutilizadas y T6 piedras del costado redondeadas.
// Pruebas de COMPORTAMIENTO con el código real de src/core.js sobre un recorrido SINTÉTICO de ~600 m (no es un camino real).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
global.window = global.window || {};
const Core = require(path.join(__dirname, '..', 'src', 'core.js'));
const PHYS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'parametros_fisicos.json'), 'utf8'));

const h = (x, y) => 3 * Math.sin(x / 170) + 2 * Math.cos(y / 130) + 0.002 * x;
const pts = []; for (let d = 0; d <= 600; d += 20) pts.push([d, 80 * Math.sin(d / 150)]);
const ruta = extra => Core.buildRoute({ pts, closed: false, width: 7, hSmooth: 40, height: h, ditch: 'auto', procAccess: false, bordes: { ...PHYS.costados.bordes_rio_grande, seed: 3 }, tal: { ...PHYS.costados.taludes, k: 1 }, surfaceAt: () => 'GRAVEL', ...extra });
const firma = m => crypto.createHash('sha256').update(JSON.stringify([m.name, m.mat, m.v, m.uv, m.f, m.ri || null, m.rs || null, m.lod || null, !!m.noShadow])).digest('hex');
const R = ruta();
const grav = R.meshes.filter(m => /^STONES_/.test(m.name) && !/^STONES_C/.test(m.name));
const fina = grav.filter(m => !/^STONES_G/.test(m.name)), grande = grav.filter(m => /^STONES_G/.test(m.name));
const dDe = ri => R.dist[Math.max(0, Math.min(R.dist.length - 1, Math.floor(ri)))];
const radio = m => { let a = [Infinity, Infinity, Infinity], b = [-Infinity, -Infinity, -Infinity]; for (const v of m.v) for (let k = 0; k < 3; k++) { a[k] = Math.min(a[k], v[k]); b[k] = Math.max(b[k], v[k]); }
  const c = a.map((x, k) => (x + b[k]) / 2); let r = 0; for (const v of m.v) r = Math.max(r, Math.hypot(v[0] - c[0], v[1] - c[1], v[2] - c[2])); return r; };
const normalZ = (V, t) => { const [a, b, c] = t.map(i => V[i]); const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - a[0], vy = c[1] - a[1]; return ux * vy - uy * vx; };

test('variantes: pocas formas, armadas una vez y reutilizadas; caras hacia arriba y sin índices sueltos', () => {
  const N = Core.PIEDRA.NVAR; assert.ok(N >= 4 && N <= 16);
  for (const [tipo, nv, nf] of [['fina', 7, 6], ['canto', 13, 17], ['roca', 15, 20]]) {
    const vistas = new Set();
    for (let k = 0; k < N; k++) {
      const V = Core.varPiedra(tipo, k); assert.equal(Core.varPiedra(tipo, k), V, 'misma variante = mismo objeto');
      assert.equal(V.p.length, nv, tipo); assert.equal(V.f.length, nf, tipo);
      for (const t of V.f) { for (const i of t) assert.ok(i >= 0 && i < nv); assert.ok(normalZ(V.p.map(q => [q[0], q[1]]), t) > 0, `${tipo}/${k}: cara al revés`); }
      // sin solapes ni agujeros: el área proyectada de las caras es la del contorno exterior
      const ext = V.p.slice(nv - { fina: 6, canto: 7, roca: 8 }[tipo]); let aC = 0, aF = 0;
      ext.forEach((q, i) => { const r = ext[(i + 1) % ext.length]; aC += (q[0] * r[1] - r[0] * q[1]) / 2; });
      for (const t of V.f) aF += normalZ(V.p.map(q => [q[0], q[1]]), t) / 2;
      assert.ok(Math.abs(aF - aC) < 1e-9, `${tipo}/${k}: área ${aF} vs contorno ${aC}`);
      vistas.add(JSON.stringify(V.p));
    }
    assert.equal(vistas.size, N, `${tipo}: las ${N} variantes son distintas`);
  }
  assert.throws(() => Core.varPiedra('octaedro', 0));
});

test('T2: gravilla visual en bloques de 25 m (chicas, sin sombra) y 50 m (≥ 4 cm, con sombra); lodOut = distancia real', () => {
  assert.ok(fina.length >= 20 && grande.length >= 10, `${fina.length} bloques chicos, ${grande.length} grandes`);
  for (const m of fina) {
    const c = +/^STONES_(\d+)$/.exec(m.name)[1]; assert.equal(m.noShadow, true, m.name);
    assert.ok(m.lod[0] === 0 && m.lod[1] >= 24 && m.lod[1] <= 32, `${m.name} lod ${m.lod}`);
    for (const ri of m.ri) { const d = dDe(ri); assert.ok(d >= c * 25 - 2.5 && d < (c + 1) * 25 + 2.5, `${m.name}: piedra en d=${d}`); }
    assert.ok(radio(m) < 22, `${m.name}: radio ${radio(m).toFixed(1)} m (con 100 m era ~30–50 m)`);
  }
  for (const m of grande) {
    const c = +/^STONES_G(\d+)$/.exec(m.name)[1]; assert.ok(!m.noShadow, m.name);
    assert.ok(m.lod[1] >= 45 && m.lod[1] <= 55, `${m.name} lod ${m.lod}`);
    for (const ri of m.ri) { const d = dDe(ri); assert.ok(d >= c * 50 - 2.5 && d < (c + 1) * 50 + 2.5); }
    assert.equal(m.v.length % 13, 0, 'los cantos ≥ 4 cm conservan el detalle (13 vértices)'); assert.equal(m.f.length / (m.v.length / 13), 17);
  }
  // los lodOut se alternan por bloque (no cortan todos en la misma línea)
  assert.ok(new Set(fina.map(m => m.lod[1])).size >= 4);
  // en los bloques chicos conviven piedritas finas (7 vért.) y cantos de 3–4 cm (13 vért.): 7a + 13b = v, 6a + 17b = f
  let finas = 0, cantos = 0;
  for (const m of fina) { const b = (6 * m.v.length - 7 * m.f.length) / (6 * 13 - 7 * 17); const a = (m.v.length - 13 * b) / 7;
    assert.ok(Number.isInteger(Math.round(a * 1e6) / 1e6) && a >= 0 && b >= 0, m.name); finas += a; cantos += b; }
  assert.ok(finas > cantos && cantos > 0, `finas ${finas}, cantos 3–4 cm ${cantos}`);
});

test('T2: sombra fuera para la gravilla chica, nombres y contenido deterministas', () => {
  const R2 = ruta();
  const a = R.meshes.filter(m => /^STONES_/.test(m.name)), b = R2.meshes.filter(m => /^STONES_/.test(m.name));
  assert.deepEqual(b.map(m => m.name), a.map(m => m.name)); assert.deepEqual(b.map(firma), a.map(firma));
  const tri = ms => ms.reduce((s, m) => s + m.f.length, 0), sombra = ms => ms.filter(m => !m.noShadow).reduce((s, m) => s + m.f.length, 0);
  assert.ok(sombra(grav) < 0.4 * tri(grav), `con sombra ${sombra(grav)} de ${tri(grav)}`);
  // ninguna cara de la gravilla mira hacia abajo (antes ~26 % estaban al revés: agujeros en AC)
  let abajo = 0; for (const m of grav) for (const t of m.f) if (normalZ(m.v, t) < 0) abajo++;
  assert.equal(abajo, 0);
});

test('T2: la física no cambia — las piedras que toca la goma son las mismas con o sin gravilla visual', () => {
  const sin = ruta({ stonesVis: 0.3 });
  const fis = r => r.meshes.filter(m => m.physStones || /^\d/.test(m.name));
  assert.deepEqual(fis(sin).map(m => m.name), fis(R).map(m => m.name));
  assert.deepEqual(fis(sin).map(firma), fis(R).map(firma));
  const tri = r => r.meshes.filter(m => /^STONES_/.test(m.name) && !/^STONES_C/.test(m.name)).reduce((s, m) => s + m.f.length, 0);
  assert.ok(tri(sin) < 0.5 * tri(R), 'stonesVis sigue bajando solo la gravilla visual');
});

test('T6: piedras del costado redondeadas, semienterradas, en grupos y con la textura de piedra (no octaedros claros)', () => {
  const A = Core.rocasCostado(R, {}), m = A.mesh;
  assert.equal(m.name, 'ROCKS_side'); assert.equal(m.mat, 'stone');
  assert.ok(A.grupos >= 20 && A.n >= 2 * A.grupos * 0.8 && A.n <= 6 * A.grupos, `${A.n} piedras en ${A.grupos} grupos`);
  assert.equal(m.v.length, 15 * A.n); assert.equal(m.f.length, 20 * A.n); // ninguna de 6 vértices (octaedro)
  // semienterrada: la cintura (8 puntos) queda en o bajo el suelo de su lugar, la cima arriba
  const ground = (x, y) => { // perfil SP de la estación más cercana
    let best = 0, bd = Infinity; for (let i = 0; i < R.n; i++) { const d = Math.hypot(R.C[i][0] - x, R.C[i][1] - y); if (d < bd) { bd = d; best = i; } }
    const T = R.T[best], nx = -T[1], ny = T[0], s = (x - R.C[best][0]) * nx + (y - R.C[best][1]) * ny, sd = s >= 0 ? 1 : -1, e = Math.abs(s) - R.W[best] / 2, q = R.SP[best][sd > 0 ? 0 : 1].pts;
    if (e <= q[0][0]) return q[0][1]; for (let k = 1; k < q.length; k++) if (e <= q[k][0]) { const u = (e - q[k - 1][0]) / (q[k][0] - q[k - 1][0]); return q[k - 1][1] + (q[k][1] - q[k - 1][1]) * u; } return q[q.length - 1][1]; };
  let bajo = 0, tot = 0, cimaArriba = 0, rMax = 0;
  for (let p = 0; p < A.n; p++) { const b = p * 15;
    for (let k = 7; k < 15; k++) { const v = m.v[b + k]; tot++; if (v[2] <= ground(v[0], v[1]) + 0.01) bajo++; }
    const c = m.v[b]; if (c[2] > ground(c[0], c[1]) + 0.005) cimaArriba++;
    for (let k = 7; k < 15; k++) rMax = Math.max(rMax, Math.hypot(m.v[b + k][0] - m.v[b][0], m.v[b + k][1] - m.v[b][1])); }
  assert.ok(bajo / tot > 0.9, `cintura enterrada: ${(100 * bajo / tot).toFixed(0)} %`);
  assert.ok(cimaArriba / A.n > 0.95); assert.ok(rMax < 0.4, `radio máx ${rMax.toFixed(2)} m`);
  // en grupos: casi todas tienen otra piedra a menos de 1,2 m
  const cen = []; for (let p = 0; p < A.n; p++) cen.push(m.v[p * 15]);
  const acomp = cen.filter((c, i) => cen.some((o, j) => j !== i && Math.hypot(o[0] - c[0], o[1] - c[1]) < 1.2)).length;
  assert.ok(acomp / A.n > 0.8, `${acomp} de ${A.n} con vecina`);
  // deterministas, y el tipo de costado manda: sin rocas → nada; más rocas → más grupos
  assert.equal(firma(Core.rocasCostado(R, {}).mesh), firma(m));
  assert.equal(Core.rocasCostado(R, { rocasAt: () => 0 }).n, 0);
  assert.ok(Core.rocasCostado(R, { rocasAt: () => 0.1 }).grupos < Core.rocasCostado(R, { rocasAt: () => 1.4 }).grupos);
});
