// M8-C2 (20/12/2026): el camino de edición REAL del editor (src/editor3d.js: liveRoute → núcleo por rango → liveRouteApply) con la
// arquitectura 2: cada edición rehace solo sus bloques, el resultado es igual a rehacer todo, las mallas de los otros bloques son las
// mismas (no se sacan ni se vuelven a subir al visor) y los resultados viejos no quedan retenidos. Recorrido sintético (no es Parque Nacional).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const SRC = path.join(__dirname, '..', 'src');
const F = require(path.join(__dirname, '..', 'tools', 'm8c2', 'fixtures.js'))(SRC);
require('v8').setFlagsFromString('--expose-gc'); const GC = global.gc || require('vm').runInNewContext('gc');
const { contextoEditor } = require(path.join(__dirname, '..', 'tools', 'estabilidad', 'nucleo_editor.js'));

function editor(km) {
  const base = F.casos.mascara(km, { arq: 2 }), c = contextoEditor(SRC, { ...base, width: 7 });
  c.edExtent = e => e.d !== undefined ? (e.kind === 'shape' ? [e.d - e.r, e.d + e.r] : [e.d - e.len, e.d + e.len]) : [e.d0, e.d1];
  c.S.live.ed2 = JSON.stringify(c.S.edits); return { c, base };
}
test('M8-C2 editor: lomo, curva, ancho y deshacer rehacen 1–3 bloques de 400 m; = rehacer todo; el resto son las mismas mallas', async () => {
  const { c, base } = editor(2.4), mid = c.S.result.res.total / 2, E = c.S.edits;
  for (const [op, f] of [['lomo', () => E.push({ kind: 'bump', d: mid + 500, h: 0.4, len: 12 })], ['curva', () => E.push({ kind: 'shape', d: mid - 300, dx: 2.5, dy: 1.5, r: 60 })],
    ['ancho', () => E.push({ kind: 'width', d0: mid + 100, d1: mid + 180, w: 8.2 })], ['deshacer', () => E.pop()]]) {
    const antes = new Set(c.S.result.res.meshes); f(); c.cont.add = c.cont.rem = 0;
    await c.liveRoute(); await c.liveCommit();
    const r = c.S.result.res, R = r.arq2.rango; assert.equal(R.modo, 'rango', op); assert.ok(R.bloques >= 1 && R.bloques <= 3, `${op}: ${R.bloques} bloques`);
    const full = Core().buildRoute({ ...base, ...c.editFns(), arq: 2 });
    assert.equal(F.huella(r, { sinStats: true }), F.huella(full, { sinStats: true }), `${op}: = rehacer todo`);
    const S = new Set(R.sucios); for (const m of r.meshes) if (!S.has(m.blk)) assert.ok(antes.has(m), `${op}: ${m.name} fuera de los bloques tocados es la misma malla`);
    assert.ok(c.cont.add < r.meshes.length / 2 && c.cont.rem < r.meshes.length / 2, `${op}: mallas +${c.cont.add} −${c.cont.rem} de ${r.meshes.length}`);
  }
});
function Core() { return F.Core; }
test('M8-C2 editor: 12 ediciones seguidas sin retener los resultados viejos', async () => {
  const { c } = editor(1.6), mid = c.S.result.res.total / 2, E = c.S.edits, refs = [];
  for (let k = 0; k < 12; k++) { refs.push(new WeakRef(c.S.result.res)); if (k % 3 === 2) E.pop(); else E.push({ kind: 'width', d0: mid - 200 + 30 * k, d1: mid - 150 + 30 * k, w: 7.5 + 0.1 * k });
    await c.liveRoute(); await c.liveCommit(); }
  await new Promise(r => setTimeout(r, 10)); GC(); await new Promise(r => setTimeout(r, 10)); GC();
  const vivos = refs.slice(0, -1).filter(w => w.deref()).length; assert.ok(vivos <= 1, `resultados viejos vivos: ${vivos}`);
});
test('M8-C2 editor: con el pasto de los costados pasado al terreno (sideToTerrain) la cantidad de mallas no crece edición tras edición', async () => {
  const { c } = editor(1.2), mid = c.S.result.res.total / 2;
  // como app.js: cada malla de pasto con nombre de superficie se parte en una con textura del terreno y otra que queda de pasto
  c.S.terrMap = {}; c.sideToTerrain = list => { const out = []; for (const m of list) { if (m.terrain || !m.route || m.mat !== 'grass' || !/^\d+[A-Z_]+$/.test(m.name)) { out.push(m); continue; }
    const key = m.name.replace(/^\d+/, ''), h = m.f.length >> 1; out.push(Object.assign({}, m, { f: m.f.slice(0, h) })); out.push({ ...m, name: `${m.name.replace(/\D+$/, '')}00${key}`, mat: 'tc_0_0', f: m.f.slice(h), sideTerr: true }); } return out; };
  c.S.result.meshes = c.sideToTerrain(c.S.result.meshes); const n0 = c.S.result.meshes.length;
  for (let k = 0; k < 5; k++) { c.S.edits.push({ kind: 'width', d0: mid - 100 + 20 * k, d1: mid - 60 + 20 * k, w: 7.6 + 0.1 * k }); await c.liveRoute(); await c.liveCommit();
    assert.equal(c.S.result.meshes.length, n0, `edición ${k + 1}`); }
});
