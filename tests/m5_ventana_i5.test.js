// M5-I5 (15/12/2026): generación por sector + halo. Con o.ventana = { largo, k }, Core.buildRoute (gravilla visual STONES_*) y
// Core.buildTrees (grupos TREES_*) siguen EXACTAMENTE el mismo cálculo que generando todo (mismas cuentas, topes, nombres y orden),
// pero los grupos que no pueden tener piezas del sector k (ni de su halo) quedan vacíos (m.fuera = { v, f }: lo que habrían tenido).
// Se prueba con recorridos SINTÉTICOS y el código real de src/core.js:
//   - mismas mallas, en el mismo orden, con los mismos nombres y materiales que la generación completa;
//   - toda malla que queda llena es idéntica (vértices, UV, caras, normales…) a la de la generación completa;
//   - toda malla cuyo dueño (Core.planSectores.dePieza, el mismo criterio de buildKN5) es el sector k queda llena;
//   - el principal (k = -1) no lleva ningún árbol ni gravilla visual; los sectores guardan bastante menos vértices que el todo.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
global.window = global.window || {};
const Core = require(path.join(__dirname, '..', 'src', 'core.js'));
const PHYS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'parametros_fisicos.json'), 'utf8'));

const firma = m => crypto.createHash('sha256').update(JSON.stringify([m.name, m.mat, m.v, m.uv, m.f, m.n || null, m.ri || null, m.rs || null, m.lod || null, m.blocks || null, !!m.pvHide])).digest('hex');
const nv = ms => ms.reduce((a, m) => a + m.v.length, 0);
function comparar(todo, ven, plan, k, filtro) {
  assert.equal(ven.length, todo.length, 'misma cantidad de mallas');
  let llenas = 0, vacias = 0;
  todo.forEach((m, i) => {
    const w = ven[i]; assert.equal(w.name, m.name, `nombre ${i}`); assert.equal(w.mat, m.mat, `material ${m.name}`);
    if (!filtro(m)) { assert.ok(!w.fuera, `${m.name}: solo se vacían las mallas visuales de la ventana`); assert.equal(firma(w), firma(m), m.name); return; }
    if (w.fuera) { vacias++; assert.equal(w.v.length, 0); assert.equal(w.f.length, 0);
      assert.deepEqual(w.fuera, { v: m.v.length, f: m.f.length }, `${m.name}: cuenta lo que habría tenido`);
      if (m.v.length) assert.notEqual(plan.dePieza(m), k, `${m.name} es del sector ${k + 1} y quedó vacía`); } // vacía también generando todo: buildKN5 la trata igual
    else { llenas++; assert.equal(firma(w), firma(m), `${m.name} distinta`); }
  });
  return { llenas, vacias };
}

// recorrido SINTÉTICO de ~2,5 km (el mismo eje que tests/m5_sectores_i2.test.js)
const h = (x, y) => 3 * Math.sin(x / 170) + 2 * Math.cos(y / 130) + 0.002 * x;
const pts = []; for (let d = 0; d <= 2400; d += 20) pts.push([d, 300 * Math.sin(d / 400)]);
const ruta = extra => Core.buildRoute({ pts, closed: false, width: 7, hSmooth: 40, height: h, ditch: 'auto', procAccess: false, bordes: { ...PHYS.costados.bordes_rio_grande, seed: 3 }, tal: { ...PHYS.costados.taludes, k: 1 }, surfaceAt: () => 'GRAVEL', ...extra });
const esGravilla = m => /^STONES_/.test(m.name);

test('buildRoute con ventana: la gravilla visual fuera del sector + halo queda vacía; todo lo demás es idéntico', () => {
  const todo = ruta(), plan = Core.planSectores(todo.C, todo.dist, { largo: 600 });
  assert.ok(plan.n >= 4 && todo.meshes.filter(esGravilla).length > 10, 'hay sectores y gravilla visual');
  let vaciasTotal = 0;
  for (const k of [...Array.from({ length: plan.n }, (_, i) => i), -1]) {
    const ven = ruta({ ventana: { largo: 600, k } });
    assert.deepEqual(ven.dist, todo.dist); // el esqueleto (eje, alturas) es el mismo
    const r = comparar(todo.meshes, ven.meshes, plan, k, esGravilla); vaciasTotal += r.vacias;
    if (k === -1) assert.equal(r.llenas, 0, 'el principal no lleva gravilla');
    else { assert.ok(r.llenas > 0, `sector ${k + 1}: tiene su gravilla`); assert.ok(nv(ven.meshes) < nv(todo.meshes), 'guarda menos vértices'); }
  }
  assert.ok(vaciasTotal > 0);
});

// bosque SINTÉTICO a los dos lados de un camino recto de 900 m (terreno plano con ondas; sin geografía real)
function bosque(largo) {
  const res = 3, bbox = { minx: 0, miny: -150, maxx: largo, maxy: 150 }, nx = Math.round(largo / res) + 1, ny = 101;
  const H = new Float32Array(nx * ny), need = new Uint8Array(nx * ny).fill(1);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) H[j * nx + i] = Math.sin(i * 0.05) * 3 + j * 0.05;
  const segs = []; for (let x = 0; x < largo; x += 10) segs.push([x, 0, x + 10, 0, 0, 0, 3, 0, 0, 0, 0]);
  const C = [], dist = []; for (let x = 0; x <= largo; x += 2) { C.push([x, 0]); dist.push(x); }
  return { ter: { nx, ny, H, need }, bbox, res, segs, C, dist };
}
const B = bosque(900);
const arboles = extra => Core.buildTrees({ ...B, base: 3, maxTrees: 100000, logs: true, leafVar: true, lean: 0.6, windAz: 0, seed: 7, jitter: 1.35, edgeBoost: 3, edgeShrub: 0.55,
  spacingAt: x => (x < 450 ? 6 : 11) / Math.sqrt(1.8), max3d: 60, maxSimple: 400,
  kindAt: (x, y) => { const r = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1; return r < 0.2 ? 0 : r > 0.8 ? 2 : 1; }, ...extra }, () => {});
const esArbol = m => /^TREES_/.test(m.name);

test('buildTrees con ventana: mismos grupos, nombres, topes e inclinación; los de fuera del sector + halo quedan vacíos', async () => {
  const todo = await arboles(), plan = Core.planSectores(B.C, B.dist, { largo: 300 });
  assert.equal(plan.n, 3);
  for (const k of [0, 1, 2, -1]) {
    const ven = await arboles({ ventana: { largo: 300, k } });
    assert.equal(ven.count, todo.count); assert.equal(ven.n3d, todo.n3d); assert.equal(ven.nSimple, todo.nSimple); assert.equal(ven.nCard, todo.nCard); // mismos topes
    const r = comparar(todo.meshes, ven.meshes, plan, k, esArbol);
    if (k === -1) assert.equal(r.llenas, 0, 'el principal no lleva árboles');
    else { assert.ok(r.llenas > 0 && r.vacias > 0, `sector ${k + 1}: ${r.llenas} llenas, ${r.vacias} vacías`); assert.ok(nv(ven.meshes) < nv(todo.meshes), 'guarda menos vértices'); }
  }
});

test('ventanaSector: un punto de otro sector lejos de la frontera está fuera; uno del sector o cerca de su borde, dentro', () => {
  const V = Core.ventanaSector(B.C, B.dist, { largo: 300, k: 1 }); // sector 2: x de 300 a 600
  assert.equal(V.fuera(450, 40, 90), false);
  assert.equal(V.fuera(250, 40, 90), false, 'a 50 m del borde (halo de 2·90 m)');
  assert.equal(V.fuera(100, 40, 90), false, 'a 200 m del borde todavía puede tocar el halo');
  assert.equal(V.fuera(40, 40, 90), true);
  assert.equal(V.fuera(850, -60, 90), true);
  assert.equal(V.fueraD(450, 80), false); assert.equal(V.fueraD(20, 80), true);
  assert.equal(Core.ventanaSector(B.C, B.dist, { largo: 300, k: -1 }).fuera(450, 0, 90), true, 'el principal no tiene estaciones');
});

// partVisMesh (src/app.js, extraída por nombre) con m.visVentana: las matas de pasto (TREES_tufts, una malla para todo el recorrido)
// se reparten en el KN5 por celdas de 400 m numeradas por orden de aparición (_T<n>). Generando por sector solo se guardan las de
// las celdas de la ventana; con las posiciones de lo no guardado (radio) y el orden de TODAS las celdas, las piezas de las celdas
// guardadas salen idénticas (nombre, vértices, caras, UV, normales) a las de la malla completa.
const APP = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
function fuente(nombre) {
  const m = new RegExp('^function ' + nombre + '\\(', 'm').exec(APP); if (!m) throw new Error('no está ' + nombre);
  let i = APP.indexOf('{', m.index), d = 0;
  for (let j = i; j < APP.length; j++) { const c = APP[j]; if (c === '{') d++; else if (c === '}' && --d === 0) return APP.slice(m.index, j + 1); }
  throw new Error('sin cierre ' + nombre);
}
const partVisMesh = new Function(fuente('partVisMesh') + '\nreturn partVisMesh;')();
function matas(fueraCelda) { // matas SINTÉTICAS: 3 láminas por mata a lo largo de una curva de 2,4 km (la celda se mira por su primer vértice)
  const UP = [0, 0, 1], m = { name: 'TREES_tufts', mat: 'tuft', v: [], uv: [], f: [], n: [] }, W = fueraCelda ? { celdas: new Map(), orden: [], pos: [] } : null;
  for (let d = 0; d < 2400; d += 1.7) for (let qq = 0; qq < 3; qq++) {
    const x0 = d, y0 = 300 * Math.sin(d / 400) + 6 * Math.sin(d), a = d * 0.37 + qq, ca = Math.cos(a) * 0.2, sa = Math.sin(a) * 0.2, h = 0.01 * d, sz = 0.3 + 0.1 * Math.sin(d * 3);
    const q = [[x0 - ca, y0 - sa, h], [x0 + ca, y0 + sa, h], [x0 + ca, y0 + sa, h + sz], [x0 - ca, y0 - sa, h + sz]];
    if (W) { const ck = Math.floor(q[0][0] / 400) + ',' + Math.floor(q[0][1] / 400); if (!W.celdas.has(ck)) { W.celdas.set(ck, fueraCelda(ck)); W.orden.push(ck); }
      if (W.celdas.get(ck)) { for (const p of q) W.pos.push(...p); continue; } }
    const b = m.v.length; m.v.push(...q); m.n.push(UP, UP, UP, UP); m.uv.push([0, 0], [1, 0], [1, 1], [0, 1]); m.f.push([b, b + 1, b + 2], [b, b + 2, b + 3]);
  }
  if (W) m.visVentana = { pos: Float64Array.from(W.pos), orden: W.orden };
  return m;
}
const firmaP = p => JSON.stringify([p.name, p.v, p.f, p.uv, p.n, !!p.visVentana]);

test('partVisMesh con ventana: las celdas guardadas dan las MISMAS piezas (nombres _T<n> incluidos) que la malla completa', () => {
  const todo = partVisMesh(matas()), porNombre = new Map(todo.map(p => [p.name, firmaP(p)]));
  assert.ok(todo.length >= 6, `la malla completa se reparte en celdas (${todo.length})`);
  for (const guardar of [ck => ck.startsWith('0,'), ck => ck.startsWith('3,') || ck.startsWith('4,'), ck => ck.startsWith('5,')]) {
    const ven = partVisMesh(matas(ck => !guardar(ck)));
    assert.ok(ven.length > 0 && ven.length < todo.length);
    for (const p of ven) assert.equal(firmaP(p), porNombre.get(p.name), `pieza ${p.name}`);
  }
  // sin ventana: igual que siempre (los nombres de la malla completa en orden de aparición)
  assert.deepEqual(todo.map(p => p.name).slice(0, 3), ['TREES_tufts', 'TREES_tufts_T1', 'TREES_tufts_T2']);
});
