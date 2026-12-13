// 11.2: índice de dificultad del tramo por km (Core.dificultadTramo). Tests de comportamiento sobre
// resultados de Core.buildRoute (profileOnly) y sobre perfiles sintéticos.
const test = require('node:test');
const assert = require('node:assert');
const Core = require('../src/core.js');

const ruta = (pts, width, surf, height = () => 100) => Core.buildRoute({ pts, closed: false, width, hSmooth: 0, height, ditch: 'both', procAccess: false,
  reliefAt: () => 0, surfaceAt: () => surf, profileOnly: true });
const recta = () => { const P = []; for (let x = 0; x <= 2000; x += 20) P.push([x, 0]); return P; };
// horquillas seguidas: zigzag de semicírculos de radio 12 m unidos por rectas cortas
const horquillas = () => { const P = [[0, 0]]; let y = 0, dir = 1;
  for (let h = 0; h < 14; h++) { const x0 = dir > 0 ? 0 : 40, cx = dir > 0 ? 40 : 0;
    P.push([cx, y]); for (let a = 1; a < 12; a++) { const t = -Math.PI / 2 + Math.PI * a / 12; P.push([cx + dir * 12 * Math.cos(t), y + 12 + 12 * Math.sin(t)]); }
    y += 24; P.push([cx, y]); P.push([x0, y]); dir = -dir; }
  return P; };

test('recta ancha de asfalto seco: índice bajo en todos los km', () => {
  const D = Core.dificultadTramo(ruta(recta(), 9, 'ROAD'), { friccion: { ROAD: 1 } });
  assert.ok(D.km.length >= 2);
  for (const k of D.km) { assert.ok(k.indice >= 1 && k.indice <= 2, `km ${k.km}: ${k.indice}`); assert.ok(k.factores.curvas < 0.05); }
  assert.ok(D.global.indice <= 2); assert.equal(D.estimado, true);
});

test('horquillas seguidas, angostas y con hielo: índice alto', () => {
  const r = ruta(horquillas(), 3.5, 'ICE');
  const D = Core.dificultadTramo(r, { clima: { hielo: true } });
  assert.ok(D.global.maximo >= 8, JSON.stringify(D.km[0]));
  const k = D.km[0]; assert.ok(k.factores.curvas > 0.7 && k.factores.combinaciones > 0.5 && k.factores.ancho > 0.8 && k.factores.superficie > 0.7);
  assert.ok(k.radio_min_m <= 20, `radio ${k.radio_min_m}`);
  const seco = Core.dificultadTramo(ruta(horquillas(), 3.5, 'ROAD'), { friccion: { ROAD: 1 } });
  assert.ok(seco.global.maximo < D.global.maximo, 'el hielo tiene que subir el índice');
});

test('monotonía: más curvatura nunca da un índice menor (mismo resto)', () => {
  const n = 1501, dist = Array.from({ length: n }, (_, i) => i * 2), W = dist.map(() => 6), SURF = dist.map(() => 'GRAVEL');
  const hs = dist.map(d => 100 + 4 * Math.sin(d / 90));
  const forma = dist.map(d => Math.sin(d / 37) * Math.cos(d / 211));
  let prev = null;
  for (const amp of [0, 0.005, 0.01, 0.02, 0.04, 0.07, 0.1]) {
    const D = Core.dificultadTramo({ dist, K: forma.map(v => v * amp), W, hs, SURF, total: dist[n - 1] }, { eventos: [{ d: 500, tipo: 'jump', h: 1 }] });
    if (prev) D.km.forEach((k, j) => { assert.ok(k.indice >= prev.km[j].indice, `amp ${amp} km ${k.km}`);
      for (const f of ['curvas', 'combinaciones', 'visibilidad']) assert.ok(k.factores[f] >= prev.km[j].factores[f], `${f} amp ${amp}`); });
    prev = D;
  }
  assert.ok(prev.global.indice > 1);
});

test('crestas con curva detrás bajan la visibilidad; pendiente, ancho y saltos suman', () => {
  const n = 501, dist = Array.from({ length: n }, (_, i) => i * 2), K = dist.map(d => d > 520 && d < 580 ? 1 / 25 : 0), SURF = dist.map(() => 'GRAVEL');
  const llano = dist.map(() => 100), cresta = dist.map(d => 100 - 0.004 * (d - 500) ** 2 / 2 * (Math.abs(d - 500) < 60 ? 1 : 0) - (Math.abs(d - 500) >= 60 ? 0.004 * 60 * (Math.abs(d - 500) - 30) : 0));
  const base = { dist, K, W: dist.map(() => 7), SURF };
  const a = Core.dificultadTramo({ ...base, hs: llano }), b = Core.dificultadTramo({ ...base, hs: cresta });
  assert.ok(b.km[0].factores.visibilidad > a.km[0].factores.visibilidad + 0.2, JSON.stringify(b.km[0].factores));
  const ang = Core.dificultadTramo({ ...base, hs: llano, W: dist.map(() => 3.5) }), ev = Core.dificultadTramo({ ...base, hs: llano }, { eventos: [{ d: 300, tipo: 'jump', h: 1.5 }, { d: 700, tipo: 'rasante' }] });
  assert.ok(ang.km[0].indice > a.km[0].indice); assert.ok(ev.km[0].indice > a.km[0].indice && ev.km[0].factores.eventos > 0);
});

test('determinista y con la forma documentada', () => {
  const r = ruta(horquillas(), 5, 'GRAVEL');
  const A = Core.dificultadTramo(r, { friccion: { GRAVEL: 0.9 } }), B = Core.dificultadTramo(r, { friccion: { GRAVEL: 0.9 } });
  assert.deepStrictEqual(A, B);
  for (const k of A.km) { assert.ok(k.indice >= 1 && k.indice <= 10); assert.deepStrictEqual(Object.keys(k.factores).sort(), ['ancho', 'combinaciones', 'condiciones', 'curvas', 'eventos', 'pendiente', 'superficie', 'visibilidad']); }
  assert.ok(A.global.indice >= A.global.media && A.global.indice <= A.global.maximo);
  assert.deepStrictEqual(Core.dificultadTramo({ dist: [] }).km, []);
});

test('LEEME: la sección de dificultad sale del resultado real y aclara que es estimada; sin dato no aparece', () => {
  const src = require('node:fs').readFileSync(__dirname + '/../src/app.js', 'utf8');
  const i = src.indexOf('function leemeTexto('); let prof = 0, j = src.indexOf('{', i);
  for (; j < src.length; j++) { if (src[j] === '{') prof++; else if (src[j] === '}' && --prof === 0) break; }
  const leemeTexto = new Function(src.slice(i, j + 1) + '; return leemeTexto;')();
  const D = Core.dificultadTramo(ruta(horquillas(), 5, 'GRAVEL'), { friccion: { GRAVEL: 0.9 } });
  const I = { nombre: 'X', slug: 'x', km: 1.08, tipo: 'tramo punto a punto', ediciones: 0, archivos: [], superficies: [] };
  const con = leemeTexto({ ...I, dificultad: D }), sin = leemeTexto(I);
  assert.match(con, /DIFICULTAD ESTIMADA/); assert.match(con, /NO calibrada con pilotos/);
  assert.match(con, new RegExp(`Índice global: ${D.global.indice.toFixed(1)} de 10`));
  for (const k of D.km) assert.match(con, new RegExp(`km ${k.km}: ${k.indice.toFixed(1)}`));
  assert.ok(!/DIFICULTAD/.test(sin));
});
