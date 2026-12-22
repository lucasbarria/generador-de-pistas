// M8-C2 (20/12/2026): arquitectura 2 del núcleo (proyectos nuevos) y rehacer por rango. Corre src/core.js real sobre recorridos
// SINTÉTICOS (tools/m8c2/fixtures.js; no son caminos reales ni Parque Nacional). Lo que se ve en Assetto Corsa no se prueba acá.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const F = require(path.join(__dirname, '..', 'tools', 'm8c2', 'fixtures.js'))(path.join(__dirname, '..', 'src'));
const { Core } = F;

// huellas de la salida de e360d0f (HEAD antes de M8-C2) con los mismos recorridos: arquitectura 1 = byte a byte lo de siempre
const HEAD = { mascara: '4344bafe5ce8fa8591c4705638cecb5d5f7259f2e1154bd2d1bcca0fc2109265', costados: '0b3361d80fb8f42cbb435edb829dfac71c918a4f64bf82dc0042acf4885095b6',
  pisos: 'b2c31e1c40a8a270dcc6ca70300ee42c98d320cc580dadae130b3acc245621ab', hielo: 'd3b924d7b42f4e0b46beda92ecbc8879b9880b7101794557baa6e31876a40075' };
const ED = [{ kind: 'shape', d: 500, dx: 3, dy: 2, r: 60 }, { kind: 'width', d0: 800, d1: 900, w: 8.4 }, { kind: 'bump', d: 300, h: 0.4, len: 12 }];

test('M8-C2: arquitectura 1 (proyectos existentes, sin o.arq): la salida es la de antes byte a byte en 4 recorridos', () => {
  for (const [nom, ed] of [['mascara', 0], ['costados', 1], ['pisos', 0], ['hielo', 0]]) {
    const r = Core.buildRoute({ ...F.casos[nom](1.2), ...F.edits(ed ? ED : []) });
    assert.equal(F.huella(r), HEAD[nom], nom);
    assert.equal(r.arq, undefined); assert.ok(r.meshes.every(m => m.blk === undefined), 'arquitectura 1 sin bloques');
  }
});

const area = m => { let a = 0; for (const f of m.f) { const A = m.v[f[0]], B = m.v[f[1]], C = m.v[f[2]], ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
  a += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2; } return a; };
const fis = m => (/^\d+([A-Z]+)$/.exec(m.name) || [])[1];

test('M8-C2: arquitectura 2 = misma superficie física y visual (área por clave), nombres por bloque, determinista', () => {
  for (const nom of ['costados', 'pisos']) {
    const o = F.casos[nom](1.2), r1 = Core.buildRoute(o), r2 = Core.buildRoute({ ...F.casos[nom](1.2), arq: 2 }), r2b = Core.buildRoute({ ...F.casos[nom](1.2), arq: 2 });
    assert.equal(r2.arq, 2); assert.equal(r2.arq2.sinBloque, 0, 'toda malla tiene bloque');
    assert.equal(F.huella(r2), F.huella(r2b), 'misma configuración = mismo resultado');
    const nombres = new Map(); for (const m of r2.meshes) nombres.set(m.name, (nombres.get(m.name) || 0) + 1);
    for (const [k, c] of nombres) if (c > 1) assert.match(k, /^SIDEVIS_[LR]_\d+$/, `nombre repetido ${k} (solo las piezas de banda partidas entre dos tramos, como en la arquitectura 1)`);
    for (const m of r2.meshes) { assert.ok(Number.isInteger(m.blk)); if (fis(m)) assert.equal(Math.floor((+m.name.replace(/\D+$/, '') - 1000000) / 10000), m.blk, m.name); }
    const ag = r => { const A = {}; for (const m of r.meshes) { const k = fis(m) || m.name.replace(/\d+/g, '#').replace(/#(_#)*/g, '#') + '|' + m.mat; A[k] = (A[k] || 0) + area(m); } return A; };
    const a1 = ag(r1), a2 = ag(r2);
    for (const k of new Set([...Object.keys(a1), ...Object.keys(a2)])) { const x = a1[k] || 0, y = a2[k] || 0;
      // pisos: el borde irregular entre pisos sale de otra línea al azar (semilla por distancia, no por número de tramo): ±1,2 %.
      // Visual (SIDEVIS): el relieve fino del talud ya no se pierde en la fila de unión de dos tramos de costado (antes valía 0 ahí): ±0,1 %
      const tol = nom === 'pisos' ? 0.012 : /^\D/.test(k) ? 1e-3 : 1e-6;
      assert.ok(Math.abs(x - y) <= tol * Math.max(x, y) + 1e-6, `${nom} ${k}: ${x} vs ${y}`); }
    for (const m of r2.meshes) if (m.sideVis && /^sb_/.test(m.mat)) { assert.ok(r2.SB.Wp[m.mat] >= 6.4); for (const uv of m.uv) assert.ok(uv[0] >= 0 && uv[0] <= 0.999); }
  }
});

test('M8-C2: costura entre bloques: las cintas de la calzada y de los costados comparten exactamente la fila del borde', () => {
  const r = Core.buildRoute({ ...F.casos.costados(1.2), arq: 2 }); let filas = 0;
  const porClave = new Map(); for (const m of r.meshes) if (fis(m) && m.ds && m.ds.length) { const k = fis(m) + '|' + m.mat; if (!porClave.has(k)) porClave.set(k, []); porClave.get(k).push(m); }
  for (const [k, L] of porClave) for (const A of L) for (const B of L) { if (B.blk !== A.blk + 1) continue;
    const dMaxA = Math.max(...A.ds.map(q => q[0])), dMinB = Math.min(...B.ds.map(q => q[0])); if (Math.abs(dMaxA - dMinB) > 1e-9) continue;
    const fila = (m, d) => m.ds.map((q, j) => q[0] === d ? m.v[j].concat(m.uv[j]).map(x => x.toFixed(9)).join(',') : null).filter(Boolean).sort();
    const fa = fila(A, dMaxA), fb = fila(B, dMinB); const sb = new Set(fb);
    // las columnas del borde de B que también usa A: mismas posiciones, alturas y UV (sin raja ni salto de textura)
    const comunes = fa.filter(x => sb.has(x)); assert.ok(comunes.length >= Math.min(fa.length, fb.length) * 0.5, `${k}: borde ${dMaxA} ${comunes.length}/${fa.length}/${fb.length}`); filas++; }
  assert.ok(filas > 4, 'hay bordes de bloque con cintas a los dos lados: ' + filas);
});

const ext = e => e.kind === 'width' ? [e.d0, e.d1] : e.kind === 'bump' ? [e.d - e.len, e.d + e.len] : e.kind === 'shape' ? [e.d - e.r, e.d + e.r] : [0, 0];
test('M8-C2: rehacer por rango (bloques tocados + halo) = rehacer todo en arquitectura 2, y el resto queda con las MISMAS mallas', () => {
  for (const nom of ['pisos', 'costados']) {
    const caso = (E, X = {}) => ({ ...F.casos[nom](1.2), ...F.edits(E), ...X, arq: 2 });
    let E = [{ kind: 'bump', d: 200, h: 0.3, len: 10 }], X = {}, prev = Core.buildRoute(caso(E));
    const s0 = F.casos[nom](1.2).surfaceAt;
    const ops = [['lomo', () => [[...E, { kind: 'bump', d: 650, h: 0.4, len: 12 }], X]], ['ancho', () => [[...E, { kind: 'width', d0: 420, d1: 520, w: 8.6 }], X]],
      ['curva', () => [[...E, { kind: 'shape', d: 1000, dx: 3, dy: 2, r: 60 }], X]], ['superficie', () => [E, { surfaceAt: (d, h) => d > 900 && d < 960 ? 'MUD' : s0(d, h) }]], ['deshacer', () => [E.slice(0, -1), X]]];
    for (const [op, f] of ops) {
      const [E1, X1] = f(), viejas = new Set(E.map(x => JSON.stringify(x))), nuevas = new Set(E1.map(x => JSON.stringify(x)));
      const suc = [...E.filter(x => !nuevas.has(JSON.stringify(x))), ...E1.filter(x => !viejas.has(JSON.stringify(x)))].map(ext);
      const r = Core.buildRoute({ ...caso(E1, X1), rango: { previo: prev, sucio: suc } }), full = Core.buildRoute(caso(E1, X1));
      assert.equal(r.arq2.rango.modo, 'rango', `${nom} ${op}: ${r.arq2.rango.motivo}`);
      assert.ok(r.arq2.rango.bloques < r.arq2.rango.total, `${nom} ${op}: no rehace todo (${r.arq2.rango.bloques}/${r.arq2.rango.total})`);
      assert.equal(F.huella(r, { sinStats: true }), F.huella(full, { sinStats: true }), `${nom} ${op}: rango = completo`);
      for (let d = 5; d < r.total - 5; d += 9.7) for (const e of [0.5, 3, 6]) assert.deepEqual(r.taludAt(d, e, 1), full.taludAt(d, e, 1));
      const S = new Set(r.arq2.rango.sucios), pv = new Set(prev.meshes);
      for (const m of r.meshes) assert.equal(pv.has(m), !S.has(m.blk), `${nom} ${op}: ${m.name} (bloque ${m.blk}) ${S.has(m.blk) ? 'debía rehacerse' : 'debía quedar el mismo objeto'}`);
      prev = r; E = E1; X = X1;
    }
  }
});

test('M8-C2: rodadas con salidasLocales: agregar una curva cambia solo las salidas de esa zona', () => {
  const R = require(path.join(__dirname, '..', 'src', 'rodadas.js')), n = 3000, dist = Float64Array.from({ length: n }, (_, i) => 2 * i), W = new Float64Array(n).fill(7);
  const K0 = Float64Array.from({ length: n }, (_, i) => 0.03 * Math.sin(i / 23) * (Math.sin(i / 97) > 0 ? 1 : 0.2)), K1 = Float64Array.from(K0); for (let i = 400; i < 430; i++) K1[i] += 0.05 * Math.sin((i - 400) / 30 * Math.PI);
  const sal = K => R.build({ dist, K, W, closed: false, seed: 4, trafico: 1.5, salidasLocales: true }).passes.filter(p => p.salida).map(p => { let j = 0; for (let i = 0; i < n; i++) if (p.I[i] > p.I[j]) j = i; return [j, p.lado, +p.edad.toFixed(6)]; });
  const a = sal(K0), b = sal(K1), lejos = q => Math.abs(q[0] - 415) > 120;
  assert.deepEqual(a.filter(lejos), b.filter(lejos)); assert.ok(a.filter(lejos).length > 5);
  const v = K => R.build({ dist, K, W, closed: false, seed: 4, trafico: 1.5 }).passes.filter(p => p.salida).length; // sin la opción: como siempre
  assert.ok(v(K0) > 0);
});
