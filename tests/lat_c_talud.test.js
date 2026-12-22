// LAT-C T4 (16/12/2026): talud natural. Baja frecuencia (física + visual) en el perfil SP y alta frecuencia solo visual (banda +
// malla SIDEVIS_TALUD_*), con taludAt(d, e, lado) para la vegetación. Corre el código real de src/core.js (y src/agua.js) sobre
// recorridos SINTÉTICOS. Lo que se ve en Assetto Corsa NO se prueba acá.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
global.window = global.window || {};
globalThis.RODADAS = require(path.join(__dirname, '..', 'src', 'rodadas.js'));
const Core = require(path.join(__dirname, '..', 'src', 'core.js'));
const { aguaMeshes } = require(path.join(__dirname, '..', 'src', 'agua.js'));
const H3 = require('./helpers/m3_efectos.js');
const PHYS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'parametros_fisicos.json'), 'utf8'));

// el eje de tests/m5_ventana_i5 (2,7 km, bordes de Río Grande con los 4 tipos, taludes)
const h = (x, y) => 3 * Math.sin(x / 170) + 2 * Math.cos(y / 130) + 0.002 * x;
const pts = []; for (let d = 0; d <= 2400; d += 20) pts.push([d, 300 * Math.sin(d / 400)]);
const ruta = extra => Core.buildRoute({ pts, closed: false, width: 7, hSmooth: 40, height: h, ditch: 'auto', procAccess: false, bordes: { ...PHYS.costados.bordes_rio_grande, seed: 3 }, tal: { ...PHYS.costados.taludes, k: 1 }, surfaceAt: () => 'GRAVEL', sideVis: true, ...extra });
const firma = m => crypto.createHash('sha256').update(JSON.stringify([m.name, m.mat, m.v, m.uv, m.f, m.n || null, m.ri || null, m.rs || null, m.lod || null])).digest('hex');
const esTalud = m => /^SIDEVIS_TALUD_/.test(m.name);
// mallas que cubren el costado (física de las franjas y talud, banda visual, fundidos encima): las ÚNICAS que pueden cambiar
const COSTADO = /^(\d+(GRASS|DWALL|BANQ|CORDON|BLOOSE|DBOT|DSLOPE|DITCH\w*|VERGE\w*|SOFT\w*|BL_OO_SE|DW_AL_L)|SIDEVIS_)/;
const fondo = P => { let lo = Infinity; for (let k = 1; k < P.length - 2; k++) lo = Math.min(lo, P[k][1]); return lo; };

let _cache = null;
const casos = () => _cache || (_cache = { nuevo: ruta(), viejo: ruta({ taludNatural: false, taludFino: false }), soloLF: ruta({ taludFino: false }) });

test('LAT-C: con taludNatural y taludFino en false el resultado no tiene talud nuevo; la física fuera del costado y la calzada no cambian', () => {
  const { nuevo, viejo } = casos();
  assert.equal(viejo.meshes.filter(esTalud).length, 0);
  const mV = new Map(viejo.meshes.map(m => [m.name, m]));
  let iguales = 0; const distintas = [];
  for (const m of nuevo.meshes) { if (esTalud(m)) continue; const v = mV.get(m.name);
    // el detalle del cordón (piedras y ramas al pie exterior, M5/B) se ubica sobre el perfil: puede moverse con el talud
    if (!v) { assert.ok(m.cordonDetail, `${m.name} es nueva y no es del talud ni del cordón`); continue; }
    if (firma(m) === firma(v)) iguales++; else distintas.push(m); }
  assert.ok(iguales > 150, 'calzada, gravilla y piedras idénticas');
  for (const m of distintas) assert.ok(COSTADO.test(m.name) || m.cordonDetail, `${m.name} cambió y no es del costado`);
  for (const m of nuevo.meshes) if (/^\d+(GRAVEL|LOOSE|ROAD|MUD|SOFT)$/.test(m.name) || (/^STONES/.test(m.name) && !m.cordonDetail)) assert.equal(firma(m), firma(mV.get(m.name)), m.name);
  for (const m of viejo.meshes) if (!nuevo.meshes.some(q => q.name === m.name)) assert.ok(m.cordonDetail, `${m.name} desapareció`);
});

test('LAT-C: el perfil no cambia en calzada / franja / canal / banquina, ni el fondo de la cuneta (agua M4), ni el pie del terreno (xe)', () => {
  const { nuevo, viejo } = casos();
  let cambiados = 0, maxDh = 0;
  for (let i = 0; i < nuevo.n; i++) for (const si of [0, 1]) {
    const a = viejo.SP[i][si], b = nuevo.SP[i][si];
    assert.equal(b.pts.length, a.pts.length); assert.equal(b.xe, a.xe, `xe ${i}/${si}`); assert.equal(fondo(b.pts), fondo(a.pts), `fondo ${i}/${si}`);
    for (let k = 0; k < a.pts.length; k++) { const p = a.pts[k], q = b.pts[k];
      if (p[0] <= a.clear + 0.3) assert.deepEqual(q.slice(0, 2), p.slice(0, 2), `zona transitable ${i}/${si}/${k}`);
      else if (b.eTal != null && p[0] < b.eTal - 1e-9 && q[0] < b.eTal - 1e-9) assert.deepEqual(q.slice(0, 2), p.slice(0, 2), `antes del talud ${i}/${si}/${k}`);
      const dh = Math.abs(q[1] - p[1]); if (dh > 1e-9) cambiados++; maxDh = Math.max(maxDh, dh); } }
  assert.ok(cambiados > 1000, `el talud varía (${cambiados} puntos)`);
  assert.ok(maxDh > 0.08 && maxDh <= 0.31, `lomas / hondonadas de baja frecuencia ±0,05–0,30 m (máx ${maxDh.toFixed(3)})`);
});

test('LAT-C: sin escalones ni paredes nuevas: pendiente transversal ≤ 38° y la longitudinal (cada 2 m, a e fija) no crece', () => {
  const { nuevo, viejo } = casos();
  const LIM = Math.tan(38 * Math.PI / 180) + 1e-3;
  const malos = r => { let c = 0; for (let i = 0; i < r.n; i++) for (const si of [0, 1]) { const P = r.SP[i][si].pts; for (let k = 1; k < P.length; k++) if (Math.abs(P[k][1] - P[k - 1][1]) / Math.max(1e-6, P[k][0] - P[k - 1][0]) > LIM) c++; } return c; };
  assert.ok(malos(nuevo) <= malos(viejo), `tramos > 38°: ${malos(nuevo)} (antes ${malos(viejo)})`);
  const hAt = (P, e) => { if (e <= P[0][0]) return P[0][1]; for (let k = 1; k < P.length; k++) if (e <= P[k][0]) { const t = (e - P[k - 1][0]) / Math.max(1e-9, P[k][0] - P[k - 1][0]); return P[k - 1][1] + (P[k][1] - P[k - 1][1]) * t; } return P[P.length - 1][1]; };
  // salto entre estaciones vecinas (2 m) a e fija sobre la cara del talud: el máximo no crece (no aparece ningún escalón nuevo) y lo que
  // agregan las lomas (ondas de 12–27 m) es chico: percentil 99 ≤ 4 cm cada 2 m
  const VA = [], VB = [], ADD = [];
  for (let i = 0; i + 1 < nuevo.n; i++) for (const si of [0, 1]) { const b0 = nuevo.SP[i][si], b1 = nuevo.SP[i + 1][si], a0 = viejo.SP[i][si], a1 = viejo.SP[i + 1][si];
    if (b0.eTal == null) continue;
    for (let e = b0.eTal; e < Math.min(b0.xe, b1.xe) - 1; e += 0.25) {
      const dN = Math.abs(hAt(b1.pts, e) - hAt(b0.pts, e)), dV = Math.abs(hAt(a1.pts, e) - hAt(a0.pts, e)); VA.push(dV); VB.push(dN); ADD.push(dN - dV); } }
  const q = (A, p) => { const o = A.slice().sort((x, y) => x - y); return o[Math.floor(p * (o.length - 1))]; };
  assert.ok(VA.length > 20000);
  assert.ok(q(VB, 1) <= q(VA, 1) + 0.01, `máximo a lo largo ${q(VB, 1).toFixed(3)} m (antes ${q(VA, 1).toFixed(3)})`);
  assert.ok(q(ADD, 0.99) <= 0.04, `agregado p99 ${q(ADD, 0.99).toFixed(3)} m / 2 m`);
});

test('LAT-C: malla fina del talud: bloques de 40 m, lodOut 70–85 m, relieve ≥ 0 sobre la física (≤ 17 cm), normales hacia arriba, UV en metros', () => {
  const { nuevo } = casos(), T = nuevo.meshes.filter(esTalud);
  assert.ok(T.length > 50);
  let tri = 0;
  for (const m of T) { assert.ok(m.sideVis && !m.physOnly, `${m.name}: solo visual`); assert.match(m.name, /^SIDEVIS_TALUD_[LR]_\d+(_\w+)?$/);
    assert.equal(m.lod[0], 0); assert.ok(m.lod[1] >= 70 && m.lod[1] <= 85, `${m.name} lodOut ${m.lod[1]}`);
    const N = Core.computeNormals(m); for (const nn of N) { assert.ok(Math.hypot(...nn) > 0.5, `${m.name}: normal nula`); assert.ok(nn[2] > 0.2, `${m.name}: normal hacia arriba`); }
    for (const v of m.v) assert.ok(v.every(Number.isFinite)); for (const uv of m.uv) assert.ok(uv.every(Number.isFinite));
    tri += m.f.length; }
  const km = nuevo.total / 1000; assert.ok(tri / km > 20000 && tri / km < 150000, `${Math.round(tri / km)} tri/km`);
  // taludAt en la zona de la malla fina: relieve en [0,6 cm .. 17 cm] y cero en las costuras
  let n = 0;
  for (let d = 100; d < 2600; d += 37) for (const lado of [1, -1]) { const q0 = nuevo.taludAt(d, 0.1, lado); if (!q0) continue;
    for (let e = 0; e < 14; e += 0.21) { const q = nuevo.taludAt(d, e, lado); if (!q) continue; assert.ok(Math.abs(q.h - q.hFis - q.relieve) < 1e-9); assert.ok(q.relieve >= 0 && q.relieve <= 0.17, `relieve ${q.relieve}`);
      if (q.zona === 'banda') assert.equal(q.relieve, 0, 'sin relieve en calzada / franja / canal / cordón');
      if (q.zona === 'talud') { n++; assert.ok(q.e0 <= e && e <= q.e1); } }
    const qa = nuevo.taludAt(d, 0, lado); if (qa && qa.e0 != null) { const qs = nuevo.taludAt(d, qa.e0 + 1e-6, lado); if (qs && qs.zona === 'talud') assert.ok(qs.relieve < 1e-3, 'costura con la banda'); }
    const qb = nuevo.taludAt(d, 0, lado); if (qb && qb.e0 != null) { const qi = nuevo.taludAt(d, qb.e0 - 1e-6, lado); if (qi) assert.ok(qi.relieve < 1e-3, 'costura del lado de la banda'); } }
  assert.ok(n > 500, 'hay talud fino');
});

test('LAT-C: determinismo y generación por sectores M5 (ventana) idéntica a un proceso, también en los bordes de los bloques', () => {
  const { nuevo } = casos(), otra = ruta();
  assert.deepEqual(otra.meshes.map(firma), nuevo.meshes.map(firma), 'mismo resultado en dos corridas');
  const plan = Core.planSectores(nuevo.C, nuevo.dist, { largo: 600 });
  for (const k of [0, 2]) { const ven = ruta({ ventana: { largo: 600, k } });
    const a = nuevo.meshes.filter(esTalud), b = ven.meshes.filter(esTalud);
    assert.deepEqual(b.map(firma), a.map(firma), `sector ${k + 1}: talud fino idéntico`);
    for (let i = 0; i < nuevo.n; i += 7) assert.deepEqual(ven.SP[i], nuevo.SP[i]); }
  assert.ok(plan.n >= 4);
  // bloques vecinos del mismo lado comparten EXACTAMENTE la fila del borde (sin rajas)
  const porLado = { L: new Map(), R: new Map() };
  for (const m of nuevo.meshes.filter(esTalud)) { const [, lado, b] = /^SIDEVIS_TALUD_([LR])_(\d+)$/.exec(m.name) || []; if (lado) porLado[lado].set(+b, m); }
  let costuras = 0;
  for (const lado of ['L', 'R']) for (const [b, m] of porLado[lado]) { const s = porLado[lado].get(b + 1); if (!s) continue;
    const key = v => v.map(x => x.toFixed(5)).join(','), A = new Set(m.v.map(key)); const comunes = s.v.filter(v => A.has(key(v))).length;
    if (comunes > 0) costuras++; assert.ok(comunes === 0 || comunes >= 2, `${m.name}|${s.name}: fila compartida`); }
  assert.ok(costuras > 10, `bloques cosidos por la misma fila (${costuras})`);
});

test('LAT-C: el agua de las cunetas (M4, src/agua.js) se regenera coherente: mismos charcos, mismo nivel y mismo fondo', () => {
  const { viejo, soloLF } = casos();
  for (let i = 0; i < viejo.n; i++) for (const si of [0, 1]) assert.equal(fondo(soloLF.SP[i][si].pts), fondo(viejo.SP[i][si].pts));
  const wa = H3.agua(aguaMeshes, viejo), wb = H3.agua(aguaMeshes, soloLF);
  const cun = w => w.charcos.filter(c => c[0] === 3);
  assert.ok(cun(wa).length > 50, 'hay agua en las cunetas');
  assert.equal(cun(wb).length, cun(wa).length, 'misma cantidad de círculos de cuneta');
  for (let k = 0; k < cun(wa).length; k++) { assert.equal(cun(wb)[k][3], cun(wa)[k][3], 'mismo nivel del agua'); assert.ok(Math.hypot(cun(wb)[k][1] - cun(wa)[k][1], cun(wb)[k][2] - cun(wa)[k][2]) < 0.05); }
  const lam = w => w.find(m => m.name === 'OBJECTS_AGUA_CUNETA');
  assert.ok(lam(wa)); assert.equal(lam(wb).v.length, lam(wa).v.length);
  for (let k = 0; k < lam(wa).v.length; k++) assert.ok(Math.hypot(...lam(wa).v[k].map((x, j) => x - lam(wb).v[k][j])) < 0.05, 'la lámina de la cuneta queda en el mismo lugar (±5 cm)');
});
