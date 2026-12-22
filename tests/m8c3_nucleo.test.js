// M8-C3 (20/12/2026): núcleo incremental de la arquitectura 2 (proyectos nuevos) sin cambiar la arquitectura 1.
// - RGMASK.at (máscara del camino) da los MISMOS valores bit a bit que en fec542c (ruido escrito adentro del lazo, sin arreglos por llamada).
// - Editor real (liveRoute → núcleo por rango) con las cachés de la app: = rehacer todo; el perfil lateral se recalcula solo en la zona
//   tocada (memoria por estación, verificada contra la cuenta fresca) y las filas de franjas/relieve de los bloques rehechos se reusan.
// - Topes de regresión (conteos deterministas y tiempo relativo a generar).
// - «Guardar copia en arquitectura 2» (copia, el original no cambia) y la vista previa liviana de ancho/superficie/cuneta (se deshace exacta).
// Recorridos sintéticos (tools/m8c2/fixtures.js): no son caminos reales ni Parque Nacional.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path'), fs = require('fs'), vm = require('vm'), crypto = require('crypto');
const SRC = path.join(__dirname, '..', 'src');
const F = require(path.join(__dirname, '..', 'tools', 'm8c2', 'fixtures.js'))(SRC);
const { contextoEditor } = require(path.join(__dirname, '..', 'tools', 'estabilidad', 'nucleo_editor.js'));

test('M8-C3 RGMASK.at: mismos valores bit a bit que antes (huella de fec542c)', () => {
  delete require.cache[require.resolve(path.join(SRC, 'rgmask.js'))]; const R = require(path.join(SRC, 'rgmask.js'));
  const h = crypto.createHash('sha256'), X = new Float64Array(1), B = new Uint8Array(X.buffer);
  R.setFloors('ripio', [{ d: 300, from: 'ripio', to: 'pedregoso', len: 80, irr: 0.5 }], []);
  const K = new Float32Array(1200), z = new Int8Array(1200); for (let i = 0; i < 1200; i++) { K[i] = Math.abs(Math.sin(i / 90)); z[i] = i % 200 < 100 ? 1 : -1; }
  R.setCurves({ B: K, BS: z, CUT: K, CS: z, shift: 0.35, ancho: 1.6 });
  for (let q = 0; q < 20000; q++) { const d = (q * 0.137) % 1100, s = ((q * 7919) % 2400) / 100 - 12, hw = 3 + (q % 9) * 0.3, m = R.at(d, s, hw, q % 3 === 0);
    for (const k of Object.keys(m).sort()) { const v = m[k]; if (typeof v === 'number') { X[0] = v; h.update(k); h.update(B); } } }
  R.setFloors('ripio', [], []); R.setCurves(null);
  assert.equal(h.digest('hex'), 'c40874e3613b8a9e26d309a47b5e8ab7bc0f1404cc3f9d3586c81a870b349d8d');
});

function editor(km) {
  const base = F.casos.app(km, { arq: 2, perfilVerificar: true }), HE = {}, E = () => HE.c ? HE.c.S.edits : [], s0 = base.surfaceAt;
  const extra = { surfaceAt: (d, h) => { for (let i = E().length - 1; i >= 0; i--) { const e = E()[i]; if (e.kind === 'piso' && d >= e.d0 && d <= e.d1) return e.sup; } return s0(d, h); },
    sectionAt: (d, sd) => { for (const e of E()) if (e.kind === 'section' && d >= e.d0 && d <= e.d1) return { t: 1, ditch: e.ditch }; return null; } };
  const c = contextoEditor(SRC, { ...base, width: 7, ...extra }), orig = c.editFns; HE.c = c; c.editFns = () => ({ ...orig(), ...extra });
  c.edExtent = e => e.d !== undefined ? (e.kind === 'shape' ? [e.d - e.r, e.d + e.r] : [e.d - e.len, e.d + e.len]) : [e.d0, e.d1];
  c.S.live.ed2 = JSON.stringify(c.S.edits); return { c, base, E };
}
test('M8-C3 editor (arquitectura 2, cachés de la app): = rehacer todo; perfil y franjas O(zona); tope de tiempo', async () => {
  const { c, base, E } = editor(2.4), r0 = c.S.result.res, mid = r0.total / 2, n2 = 2 * r0.n;
  const filasBloque = 2 * 400 / 0.5; // filas de 0,5 m de dos bloques de 400 m
  for (const [op, f] of [['lomo', () => E().push({ kind: 'bump', d: mid + 500, h: 0.4, len: 12 })], ['ancho', () => E().push({ kind: 'width', d0: mid + 100, d1: mid + 180, w: 8.2 })],
    ['cuneta', () => E().push({ kind: 'section', d0: mid - 700, d1: mid - 640, ditch: 0.45 })], ['superficie', () => E().push({ kind: 'piso', d0: mid - 300, d1: mid - 250, sup: 'MUD' })],
    ['curva', () => E().push({ kind: 'shape', d: mid + 300, dx: 2, dy: 1, r: 50 })], ['deshacer', () => E().pop()]]) {
    f(); const t = Date.now(); await c.liveRoute(); await c.liveCommit(); const ms = Date.now() - t, r = c.S.result.res, CA = c.S.live.cache;
    assert.equal(r.arq2.rango.modo, 'rango', op);
    const full = F.Core.buildRoute({ ...base, ...c.editFns(), arq: 2, perfilVerificar: false });
    assert.equal(F.huella(r, { sinStats: true }), F.huella(full, { sinStats: true }), `${op}: = rehacer todo`);
    assert.equal(CA.perfilSP.malas || 0, 0, `${op}: la memoria del perfil = la cuenta fresca`);
    assert.ok(CA.perfilSP.hechas <= 0.12 * n2, `${op}: perfil recalculado en ${CA.perfilSP.hechas} de ${n2} estaciones-lado`);
    if (op !== 'ancho' && op !== 'curva' && op !== 'deshacer') assert.ok(CA.bandas.hechas <= 0.15 * filasBloque, `${op}: ${CA.bandas.hechas} filas de franjas recalculadas`);
    assert.ok(ms < Math.max(2500, 0.6 * c.msGenerar), `${op}: ${ms} ms (generar ${c.msGenerar} ms)`);
  }
});

const grab = (src, start) => { const i = src.indexOf(start); assert.ok(i >= 0, start); let d = 0, j = src.indexOf('{', i); for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break; } return src.slice(i, j + 1); };
test('M8-C3 «Guardar copia en arquitectura 2»: copia con arquitectura 2 y su origen; el estado original no cambia', () => {
  const app = fs.readFileSync(path.join(SRC, 'app.js'), 'utf8'), c = {}; vm.createContext(c); vm.runInContext(grab(app, 'function m8c3CopiaArq2('), c);
  const st = { schema: 3, edits: [{ kind: 'bump', d: 10, h: 0.3, len: 8 }], name: 'x' }, txt = JSON.stringify(st);
  const { st: cp, archivo } = c.m8c3CopiaArq2(st, 'mi_pista', Date.UTC(2026, 11, 20));
  assert.equal(JSON.stringify(st), txt, 'el original no se toca'); assert.equal(cp.arquitectura, 2); assert.equal(archivo, 'mi_pista_arq2.pista.json');
  assert.equal(JSON.stringify(cp.edits), JSON.stringify(st.edits)); assert.equal(cp.migracion.desde, 1); assert.equal(cp.migracion.original, 'mi_pista.pista.json'); assert.equal(cp.migracion.copia, true);
  assert.equal(c.m8c3CopiaArq2(cp, 'mi_pista_arq2').archivo, 'mi_pista_arq2.pista.json', 'una copia de la copia no suma sufijos');
});

test('M8-C3 vista previa liviana de ancho, superficie y cuneta: se dibuja aparte y se saca dejando la escena igual', () => {
  const ed = fs.readFileSync(path.join(SRC, 'editor3d.js'), 'utf8'), i = ed.indexOf('const EDPZ = '), j = ed.indexOf('function edSchedule() {');
  const disp = { g: 0, m: 0 };
  class Obj { constructor() { this.children = []; this.parent = null; this.userData = {}; } add(o) { o.parent = this; this.children.push(o); } remove(o) { this.children = this.children.filter(x => x !== o); o.parent = null; } traverse(f) { f(this); for (const x of this.children) x.traverse(f); } }
  const THREE = { DoubleSide: 2, Group: class extends Obj {}, Scene: class extends Obj {}, Mesh: class extends Obj { constructor(g, m) { super(); this.geometry = g; this.material = m; } },
    BufferAttribute: class { constructor(a, k) { this.array = a; this.itemSize = k; } }, BufferGeometry: class { constructor() { this.attributes = {}; } setAttribute(k, v) { this.attributes[k] = v; } setIndex(x) { this.index = x; } dispose() { disp.g++; } },
    MeshBasicMaterial: class { constructor(o) { Object.assign(this, o); } dispose() { disp.m++; } } };
  const n = 200, C = [], T = [], hs = [], W = [], dist = [], SP = [];
  for (let k = 0; k < n; k++) { C.push([k * 2, 0]); T.push([1, 0]); hs.push(1); W.push(7); dist.push(k * 2); SP.push([0, 1].map(() => ({ pts: [[0, 0.9], [0.5, 0.8], [1, 0.6], [1.4, 0.5], [1.8, 0.7]] }))); }
  const scene = new THREE.Scene(), pre = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({})); scene.add(pre);
  const S = { result: { res: { n, C, T, hs, W, dist, SP } }, live: { ed2: '[]' }, edits: [] };
  const c = { THREE, S, PV: { scene, invalidate: () => {} }, edLento: () => true, performance, JSON, Math, Set, Float32Array, isFinite, console };
  vm.createContext(c); vm.runInContext(ed.slice(i, j) + ';globalThis.edPreviaZona = edPreviaZona; globalThis.edPreviaZonaFin = edPreviaZonaFin; globalThis.EDPZ = EDPZ;', c);
  S.edits.push({ kind: 'width', d0: 100, d1: 160, w: 8.4 }, { kind: 'piso', d0: 200, d1: 260, side: 'both', road: 'MUD', cuneta: 'piedras' });
  assert.equal(c.edPreviaZona(), true); assert.equal(scene.children.length, 2); const g = c.EDPZ.grupo; assert.equal(g.children.length, 4, 'ancho + superficie + 2 cunetas');
  const pos = g.children[0].geometry.attributes.position.array; let mx = 0; for (let k = 2; k < pos.length; k += 3) mx = Math.max(mx, Math.abs(pos[k])); assert.ok(Math.abs(mx - 4.2) < 1e-6, 'ancho nuevo 8,4 m');
  assert.equal(c.edPreviaZonaFin(), true); assert.ok(scene.children.length === 1 && scene.children[0] === pre, 'la escena queda como estaba'); assert.equal(disp.g, 4); assert.equal(disp.m, 4);
  S.live.ed2 = JSON.stringify(S.edits); assert.equal(c.edPreviaZona(), false, 'sin cambios desde la última cuenta: nada');
});
