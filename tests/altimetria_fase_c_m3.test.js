// M3-ALT-C (15/12/2026): tests de COMPORTAMIENTO de la fase C (terreno separado del camino: corte, terraplén, ladera, llano).
// Ejecutan Core.buildRoute + Core.buildTerrain reales sobre el escenario SINTÉTICO de tests/helpers/m3_terreno.js (no es geografía
// real). Línea base b326a6a: hashes capturados con `git show b326a6a:src/core.js` ANTES de tocar core.js (mismo escenario y opciones).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Core = require('../src/core.js');
const T = require('./helpers/m3_terreno.js');
const CT = require('./helpers/controles_template.js');

const BASE = {
  // LAT-B (16/12/2026): mallas = el hash nuevo SOLO por la gravilla visual STONES_* (bloques de 25/50 m, variantes); sin STONES_* las mallas son
  // idénticas a las de la línea base anterior (verificado corriendo este archivo con core.js de aff4d7b y filtrando STONES_*).
  // LAT-C (16/12/2026): mallas y mallas2 = hash nuevo SOLO por el talud natural (perfil de la cara exterior del costado); con
  // taludNatural: false y taludFino: false dan exactamente los hashes anteriores (mallasSinTalud / mallas2SinTalud, se prueba abajo).
  // segs y terreno NO cambian (el pie del terreno, xe, y la calzada quedan iguales).
  // LAT-D T8 (16/12/2026): mallas y mallasSinTalud = hash nuevo SOLO por las hojas del cordón SIDEVIS_CORDON_* (bloques de 25 m con lodOut
  // 24–32 m; antes 100 m con lodOut 30). Sin SIDEVIS_CORDON_* dan exactamente lo de antes (sinHojas / sinTaludSinHojas, calculados con
  // core.js de cb70820 y se prueban abajo).
  mallas: '3a3961ed357f7ee5c74d126248937f3124b331e9f2f1c05862f1aa13d06b8c16', // buildRoute con bordes de Río Grande, taludes, barro y huellones
  mallasSinTalud: '562cda623f3e5ba5ef9be5dfb65e581fec5cfd93432dad50e0e4fd8c8497e048',
  sinHojas: '1ee38d45f64de97889b1487750d88a4a6e3285846fa474fc2e6145c06be41e47',
  sinTaludSinHojas: '7dd361a8e6692ef48835a02ae741571e2d662d6b13d3b03d9e2daa28d8b0c307',
  mallas2SinTalud: '9002505e741947cd689cdfcf856308022c66279d4d2445c2f2f96278e6d185a8',
  segs: '1ba4602264f5d993de5e64aa3e07cab2e7d251ae056a2ce73a4e8391f2e3b1b3',
  terreno: '77e6c49bc25d2c3f02d948e27fda0688d071cd10d0b260399984b15d59d8d7e9', // alturas de buildTerrain (edgeFix)
  terrenoMallas: 'a30e477b944a0aae878073d14c898642c96859a8524611a4c4fe8fce0eb1939b',
  mallas2: '781fed9aa0b5a045251c3fc00c6282ad1a479e0c9c151aaea1b5d5d4f8130410', // sin bordes ni taludes, cuneta 'both'
  terreno2: '0f8b2f1845d7b365166cb0e4f0141ee166468715f959dbf1f4c2ae545b4a0091', // sin edgeFix
};
const SIMPLE = { bordes: null, tal: null, ditch: 'both', roadH: null, surfaceAt: null, rutAt: null };
// capa fina (IGN 5 m, σ 1 m publicada como submétrica) y satélite (GLO-30, σ 2 m): lo que devuelve DEM.sampleInfo en la app
const IGN5 = { infoAt: () => ({ sigma: 1, resM: 5, estimado: false, mds: false }), hvCorte: 1.6, hvTerraplen: 2.5 };
const GLO30 = { infoAt: () => ({ sigma: 2, resM: 30, estimado: false, mds: true }), hvCorte: 1.6, hvTerraplen: 2.5 };
async function generar(extra = {}, terExtra = {}) { const res = Core.buildRoute(T.args(extra)), o = T.terrenoOpts(res, terExtra); return { res, o, ter: await Core.buildTerrain(o) }; }
const est = x => Math.round(x / 2);

// ---------- Regla dura ----------
test('opción apagada: mallas del camino, segs y terreno idénticos a b326a6a (hash)', async () => {
  const A = await generar();
  assert.equal(T.hashMallas(A.res.meshes), BASE.mallas); assert.equal(T.hashF(A.res.segs.flat()), BASE.segs);
  assert.equal(T.hashF(A.ter.H), BASE.terreno); assert.equal(T.hashMallas(A.ter.meshes), BASE.terrenoMallas);
  assert.equal(A.res.terreno, undefined, 'sin la opción no se clasifica nada');
  const B = await generar(SIMPLE, { edgeFix: false });
  assert.equal(T.hashMallas(B.res.meshes), BASE.mallas2); assert.equal(T.hashF(B.ter.H), BASE.terreno2);
  // LAT-C: sin el talud natural, las mallas son las de antes (el cambio de hash es solo el talud)
  const SIN = { taludNatural: false, taludFino: false };
  assert.equal(T.hashMallas(Core.buildRoute(T.args(SIN)).meshes), BASE.mallasSinTalud);
  // LAT-D: el cambio de mallas es solo el de las hojas del cordón
  const sinHojas = ms => ms.filter(m => !/^SIDEVIS_CORDON_/.test(m.name));
  assert.equal(T.hashMallas(sinHojas(A.res.meshes)), BASE.sinHojas); assert.equal(T.hashMallas(sinHojas(Core.buildRoute(T.args(SIN)).meshes)), BASE.sinTaludSinHojas);
  assert.equal(T.hashMallas(Core.buildRoute(T.args({ ...SIMPLE, ...SIN })).meshes), BASE.mallas2SinTalud);
});

test('sin dato suficiente no se inventa: sin σ, σ grande, píxel grueso o altura estimada → terreno idéntico al de siempre', async () => {
  const casos = {
    'sin incertidumbre': { infoAt: null },
    'píxel de 90 m': { infoAt: () => ({ sigma: 1, resM: 90 }) },
    'altura estimada (hueco)': { infoAt: () => ({ sigma: 1, resM: 5, estimado: true }) },
    'bosque con modelo de superficie (copas)': { infoAt: () => ({ sigma: 1, resM: 5, mds: true }), bosque: true },
  };
  for (const [nombre, cfg] of Object.entries(casos)) {
    const A = await generar({ terrenoClases: { infoAt: cfg.infoAt }, ...(cfg.bosque ? { forestAt: () => 0.9 } : {}) });
    assert.ok(A.res.terreno.clase.every(c => c === 'sin_dato'), nombre + ': todo «sin dato»');
    assert.ok(A.res.terreno.wL.every(w => w === 0) && A.res.terreno.wR.every(w => w === 0), nombre);
    if (!cfg.bosque) assert.equal(T.hashF(A.ter.H), BASE.terreno, nombre + ': terreno idéntico');
  }
  // σ 5 m: el corte y el terraplén de 6 m quedan por debajo del umbral (llano: sin cambio ahí)
  const S5 = await generar({ terrenoClases: { infoAt: () => ({ sigma: 5, resM: 5 }) } }), base = await generar();
  for (const x of [225, 375]) { assert.equal(S5.res.terreno.clase[est(x)], 'llano'); for (const y of [-28, -22, 22, 28]) assert.equal(T.hTer(S5.ter, S5.o, x, y), T.hTer(base.ter, base.o, x, y)); }
  // el tramo de +1 m (600–800) con σ 1 m (τ 1,5 m): llano, no se toca
  const F = await generar({ terrenoClases: IGN5 });
  for (const x of [660, 700, 760]) { assert.equal(F.res.terreno.clase[est(x)], 'llano'); for (const y of [-40, -28, -18, 18, 28, 40]) assert.equal(T.hTer(F.ter, F.o, x, y), T.hTer(base.ter, base.o, x, y), `x ${x} y ${y}`); }
  // en bosque con un MDT (terreno sin copas) sí se clasifica
  const M = await generar({ terrenoClases: { infoAt: () => ({ sigma: 1, resM: 5, mds: false }) }, forestAt: () => 0.9 });
  assert.equal(M.res.terreno.clase[est(225)], 'corte');
});

test('con la opción: la superficie de rodamiento (y cunetas, banquinas, huellones, barro) no cambia', async () => {
  const on = Core.buildRoute(T.args({ terrenoClases: IGN5 })), off = Core.buildRoute(T.args());
  assert.equal(T.hashMallas(on.meshes), BASE.mallas, 'todas las mallas de buildRoute iguales');
  assert.deepEqual(on.hs, off.hs); assert.deepEqual(on.segs.map(s => s.slice(0, 24)), off.segs.map(s => s.slice(0, 24)));
  assert.equal(on.segs[0].length, 30);
});

// ---------- Comportamiento ----------
test('corte: el terreno sube a los dos lados con el contratalud (≤ 1/1,6) hasta el terreno medido', async () => {
  const A = await generar({ terrenoClases: IGN5 }), B = await generar();
  for (const x of [200, 225, 250]) {
    const i = est(x); assert.equal(A.res.terreno.clase[i], 'corte'); assert.ok(A.res.terreno.DL[i] > 5 && A.res.terreno.DR[i] > 5);
    for (const sd of [1, -1]) {
      const xe = 3.5 + A.res.SP[i][sd > 0 ? 0 : 1].xe; let prev = -Infinity, pmax = 0;
      for (let y = Math.ceil(xe / 2) * 2; y <= 30; y += 2) { const h = T.hTer(A.ter, A.o, x, sd * y); assert.ok(h >= prev - 1e-6, 'sube o se mantiene'); if (prev > -Infinity) pmax = Math.max(pmax, (h - prev) / 2); prev = h; }
      assert.ok(pmax <= 1 / 1.6 + 1e-6, 'pendiente del contratalud ' + pmax);
      const nat = T.terreno(x, sd * 28), on = T.hTer(A.ter, A.o, x, sd * 28), off = T.hTer(B.ter, B.o, x, sd * 28);
      assert.ok(Math.abs(on - nat) < 0.05, `a 28 m llega al terreno medido (${on} vs ${nat})`); assert.ok(on > off + 1, 'antes quedaba más bajo');
    }
  }
});

test('terraplén: el terreno baja a los dos lados con el talud (≤ 1/2,5) hasta el terreno medido', async () => {
  const A = await generar({ terrenoClases: IGN5 }), B = await generar();
  for (const x of [350, 375, 400]) {
    const i = est(x); assert.equal(A.res.terreno.clase[i], 'terraplen');
    for (const sd of [1, -1]) {
      const xe = 3.5 + A.res.SP[i][sd > 0 ? 0 : 1].xe; let prev = Infinity, pmax = 0;
      for (let y = Math.ceil(xe / 2) * 2; y <= 30; y += 2) { const h = T.hTer(A.ter, A.o, x, sd * y); assert.ok(h <= prev + 1e-6, 'baja o se mantiene'); if (prev < Infinity) pmax = Math.max(pmax, (prev - h) / 2); prev = h; }
      assert.ok(pmax <= 1 / 2.5 + 1e-6, 'pendiente del talud ' + pmax);
      const nat = T.terreno(x, sd * 28), on = T.hTer(A.ter, A.o, x, sd * 28), off = T.hTer(B.ter, B.o, x, sd * 28);
      assert.ok(Math.abs(on - nat) < 0.05, `a 28 m llega al terreno medido (${on} vs ${nat})`); assert.ok(on < off - 1);
    }
  }
});

test('ladera: un lado sube y el otro baja (asimetría), y lejos del camino el terreno es el medido', async () => {
  const A = await generar({ terrenoClases: IGN5 });
  for (const x of [500, 525, 550]) {
    const i = est(x), TR = A.res.terreno; assert.equal(TR.clase[i], 'ladera'); assert.equal(TR.sideL[i], 1); assert.equal(TR.sideR[i], -1);
    const hs = A.res.hs[i], L = T.hTer(A.ter, A.o, x, 28), R = T.hTer(A.ter, A.o, x, -28);
    assert.ok(L > hs + TR.tau[i] && R < hs - TR.tau[i], `izquierda ${L} arriba, derecha ${R} abajo (rasante ${hs})`);
    assert.ok(Math.abs(L - T.terreno(x, 28)) < 0.05 && Math.abs(R - T.terreno(x, -28)) < 0.05);
  }
});

test('umbral según la capa: con el satélite (σ 2 m) el corte de 6 m pasa; con GPS en la rasante (σ combinada) sube τ', () => {
  const C = [], Tn = []; for (let d = 0; d <= 400; d += 2) { C.push([d, 0]); Tn.push([1, 0]); }
  const hs = C.map(() => 0), height = (x, y) => (Math.abs(y) > 20 ? 4 : 0);
  const a = Core.clasificarTerreno({ C, T: Tn, hs, height, cfg: GLO30 });
  assert.equal(a.tau[100], 3); assert.equal(a.clase[100], 'corte');
  const g = Core.clasificarTerreno({ C, T: Tn, hs, height, cfg: GLO30, roadIsGPS: () => true });
  assert.ok(Math.abs(g.tau[100] - 1.5 * Math.hypot(2, 3)) < 1e-9); assert.equal(g.clase[100], 'llano', '4 m < 5,4 m: con GPS no alcanza');
  assert.ok(a.tramos.length >= 1 && a.resumen.corte > 0); assert.deepEqual(a.CT.slice(0, 3), [0, 0, 0]);
  const p = Core.clasificarTerreno({ C, T: Tn, hs, height, cfg: GLO30, bridge: i => i > 50 && i < 80 });
  assert.equal(p.clase[60], 'sin_dato'); assert.equal(p.motivo[60], 'puente');
});

// ---------- App: opción, persistencia y proyectos viejos ----------
test('opción «Adaptar el terreno al camino»: apagada en la plantilla, guardada en el proyecto y apagada al abrir un proyecto viejo', () => {
  const C = CT.leerControles(), c = C.find(x => x.id === 'altTerreno');
  assert.ok(c, 'existe #altTerreno'); assert.equal(c.type, 'checkbox'); assert.ok(!('checked' in c.attrs), 'apagada por defecto');
  assert.ok(CT.guardado(c), 'va en projectState().inputs'); assert.ok(CT.ayuda(c, CT.leerHELP()), 'tiene ayuda'); assert.notEqual(CT.visibilidad(c), 'oculto');
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8'), i = src.indexOf('const dv = { rod_on: true'), j = src.indexOf('}, IN = st.inputs', i);
  const dv = new Function('return ' + src.slice(i + 'const dv = '.length, j + 1))();
  assert.equal(dv.altTerreno, false, 'proyecto guardado sin el control → apagada');
});
