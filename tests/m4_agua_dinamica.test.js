// M4 (15/12/2026): pista de pruebas de agua dinámica (misión §18) y charcos puestos a mano con descriptor para el script de CSP.
// Corre el código real: Core.buildRoute + aguaMeshes (src/agua.js) sobre el recorrido del .pista.json, aguaFill/aguaGround (los que usa
// src/objetos.js para el objeto «charco») y EFX_AGUA.charcosAMano (src/efectos_agua.js). Lo que se ve en Assetto Corsa NO se prueba acá.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const H = require('./helpers/m3_efectos.js');
const EFX = require(H.SRC + 'efectos_agua.js');
const { aguaMeshes } = require(H.SRC + 'agua.js');
const FIX = path.join(__dirname, 'fixtures', 'm4_agua_pruebas.pista.json');

// aguaFill y aguaGround no se exportan (en la app son globales): se cargan de src/agua.js en un contexto aparte
const AG = (() => { const c = {}; vm.createContext(c); vm.runInContext(fs.readFileSync(H.SRC + 'agua.js', 'utf8') + '\nthis.aguaFill = aguaFill; this.aguaGround = aguaGround;', c); return c; })();

// recorrido y pisos del .pista.json (como tests/huellones_editor_m3.test.js con superficies_barro24: mismo recorrido recto de 425 m)
function pista() {
  const st = JSON.parse(fs.readFileSync(FIX, 'utf8'));
  globalThis.RODADAS = require(H.SRC + 'rodadas.js'); const Core = require(H.SRC + 'core.js');
  const ll = st.pick.path.map(p => p.slice(2).split(',').map(Number)), lat0 = ll[0][0], lon0 = ll[0][1], kx = 111320 * Math.cos(lat0 * Math.PI / 180);
  const xy = ([la, lo]) => [(lo - lon0) * kx, (la - lat0) * 111320];
  const E = st.edits.filter(e => e.kind === 'surface'), surfaceAt = d => { for (let i = E.length - 1; i >= 0; i--) if (d >= E[i].d0 && d <= E[i].d1) return E[i].key; return 'GRAVEL'; };
  const reliefAt = (d, s) => { let z = 0.02 * Math.sin(d * 0.9) * Math.cos(s * 2) + 0.03 * Math.sin(d * 0.31); if (globalThis.RODADAS.current) z += globalThis.RODADAS.current.dz(d, s, true); return z; };
  const r = Core.buildRoute({ pts: ll.map(xy), closed: false, width: 7, hSmooth: 0, height: x => 100 + 0.002 * x, ditch: 'both', procAccess: false, surfaceAt, reliefAt,
    rodadas: { on: true, seed: 10, trafico: 1, sep: 1.5, secundarias: null, dispersion: 1, ancho: 0.2, filas: 4, humClima: 1 }, barroProf: 1, barroRampa: 8 });
  return { st, r, xy };
}
const dist = (r, x, y) => { let b = 0, bd = Infinity; for (let i = 0; i < r.n; i++) { const q = (r.C[i][0] - x) ** 2 + (r.C[i][1] - y) ** 2; if (q < bd) { bd = q; b = i; } } return r.dist[b]; };

test('M4 §18: la pista de pruebas tiene charcos superficiales, intermedios y hondos, barro, cunetas con agua, huellas, consecutivos y una zona de comparación', () => {
  const { st, r } = pista();
  assert.equal(st.app, 'generador-de-pistas'); assert.equal(st.inputs.agua_clima, 'lluvia');
  for (const [id, [k]] of Object.entries(EFX.CTL)) assert.ok(id in st.inputs, `el proyecto guarda ${id} (${k})`);
  const ch = H.agua(aguaMeshes, r, st.inputs.agua_clima, { agua_dens: st.inputs.agua_dens }).charcos, d = ch.map(c => dist(r, c[1], c[2]));
  const de = t => ch.filter(c => c[0] === t);
  assert.ok(de(1).length > 20 && de(1).every((c, i) => { const q = dist(r, c[1], c[2]); return q >= 140 && q <= 240; }), 'agua en los surcos del barro (150–230 m)');
  assert.ok(de(3).length > 20 && Math.min(...de(3).map(c => c[5])) > 0.05, 'cunetas con agua (más de 5 cm)');
  assert.ok(de(2).length > 50 && Math.max(...de(2).map(c => c[5])) < 0.015, 'huellas con agua (superficial, ~1 cm)');
  const hs = ch.map(c => c[5]);
  assert.ok(hs.some(h => h < 0.015) && hs.some(h => h >= 0.02 && h < 0.07) && hs.some(h => h >= 0.08), 'superficial, intermedio y hondo');
  const comp = d.filter(x => x < 40).length, resto = d.filter(x => x >= 60 && x < 100).length;
  assert.ok(comp * 4 < resto, `zona de comparación casi seca (0–40 m: ${comp}; 60–100 m: ${resto})`);
});

test('M4 §18: los charcos puestos a mano (objeto «charco») tienen descriptor con su hondura: 2, 6 y 12 cm; 4 consecutivos', () => {
  const { st, r, xy } = pista(), gAt = AG.aguaGround(r, () => NaN), meshes = [];
  const man = st.placed.filter(o => o.k === 'nat' && o.t === 'charco');
  assert.equal(man.length, 7);
  man.forEach((o, i) => { const [x, y] = xy(o.ll), m = { name: `${9750 + i + 1}${o.prof > 8 ? 'POOL' : 'PUDDLE'}`, mat: 'puddle', v: [], uv: [], f: [] }; // como src/objetos.js
    assert.ok(AG.aguaFill(m, x, y, (1.2 + 1.8 * 0.5) * (o.s || 1), o.prof / 100, gAt) > 0, `charco ${i} con agua`); meshes.push(m); });
  meshes.push({ name: '9602PUDDLE', v: [[0, 0, 100], [1, 0, 100], [0, 1, 100]] }, { name: '9701WATER', v: [[0, 0, 100], [1, 0, 100], [0, 1, 100]] });
  const ch = EFX.charcosAMano(meshes, gAt);
  assert.ok(ch.length > 20 && ch.every(c => c[0] === 4 && c[4] === 0.32 && c[5] > 0.002 && c[5] <= 0.4));
  const porCharco = man.map(o => { const [x, y] = xy(o.ll); return ch.filter(c => Math.hypot(c[1] - x, c[2] - y) < 3); });
  const hMax = porCharco.map(L => Math.max(...L.map(c => c[5])));
  for (const [i, p] of [[0, 0.02], [1, 0.06], [2, 0.12]]) assert.ok(Math.abs(hMax[i] - p) < 0.012, `charco ${i}: ${hMax[i].toFixed(3)} m ≈ ${p}`);
  assert.ok(porCharco.slice(3).every(L => L.length > 0), 'los 4 consecutivos');
  // en coordenadas de AC (Z = −y) caen sobre su malla: nivel = vértices − 4 mm
  const m0 = meshes[0], niv = m0.v[0][2] - 0.004; assert.ok(porCharco[0].every(c => Math.abs(c[3] - niv) < 1e-9));
  assert.deepEqual(EFX.charcosAMano(meshes, null), [], 'sin suelo no inventa hondura');
  assert.deepEqual(EFX.charcosAMano(meshes.slice(-2), gAt), [], 'el agua de huellas (9602) y los lagos no se duplican');
  // y el script de la pista los incluye: el hash cambia con ellos
  assert.notEqual(EFX.hash(ch), EFX.hash(ch.slice(1)));
});
