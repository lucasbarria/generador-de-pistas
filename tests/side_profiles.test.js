const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../src/core.js');

// ruta recta larga: 2 m por muestra (mismo paso que buildRoute), sin aleatoriedad
const PTS = [];
for (let d = 0; d <= 1200; d += 100) PTS.push([d, 0]);

const AC = { A: 0.5, B: 0, C: 0.5, D: 0 }; // sólo tipos con cordón: así todo ckh > 0 si no hay cortes

function opts(extra = {}) {
  return {
    pts: PTS,
    closed: false,
    width: 8,
    hSmooth: 0,
    height: (x, y) => 100 + 0.01 * x + 0.002 * y,
    ditch: 'both',
    profileOnly: true,   // sólo el perfil: mismo SP/CF que usan las mallas física y visual
    procAccess: false,   // sin accesos procedurales: los cortes bajo prueba son explícitos
    bordes: { seed: 7, tramo_min_m: 50, tramo_max_m: 300, transicion_m: 20, probabilidad: AC, A: { cortes_cordon: 0 } },
    ...extra,
  };
}

// tramos de longitud L (en metros) donde el factor de cordón CF está entre 0 y 1 (transición)
function transitionRuns(cf, step) {
  const runs = [];
  let start = null;
  for (let i = 0; i < cf.length; i++) {
    const partial = cf[i] > 0 && cf[i] < 1;
    if (partial && start === null) start = i;
    else if (!partial && start !== null) { runs.push((i - start) * step); start = null; }
  }
  if (start !== null) runs.push((cf.length - start) * step);
  return runs;
}

test('invariancia de calzada: pts[0] = [0, edge] y W/SL/C/surfH idénticos con cortes activados y desactivados', () => {
  const perfiles = [
    { A: 1, B: 0, C: 0, D: 0 },
    { A: 0, B: 1, C: 0, D: 0 },
    { A: 0, B: 0, C: 1, D: 0 },
    { A: 0, B: 0, C: 0, D: 1 },
    { A: 0.25, B: 0.25, C: 0.25, D: 0.25 },
  ];
  let secciones = 0;
  for (const seed of [1, 7, 42]) for (const probabilidad of perfiles) {
    const bordes = { seed, tramo_min_m: 50, tramo_max_m: 300, transicion_m: 20, probabilidad, A: { cortes_cordon: 0 } };
    const off = Core.buildRoute(opts({ bordes, cordonCuts: false }));
    const on = Core.buildRoute(opts({ bordes, accesses: [{ d: 500, sd: 1, w: 4 }] }));
    assert.equal(on.n, off.n);
    for (let i = 0; i < on.n; i++) {
      const hw = on.W[i] / 2;
      assert.deepEqual(on.C[i], off.C[i]);
      assert.equal(on.W[i], off.W[i]);
      assert.equal(on.SL[i], off.SL[i]);
      assert.equal(on.hs[i], off.hs[i]);
      for (const s of [-hw, -hw / 2, 0, hw / 2, hw]) assert.equal(on.surfH(i, s), off.surfH(i, s));
      for (const [k, sd] of [[0, 1], [1, -1]]) {
        const p = on.SP[i][k].pts[0], q = off.SP[i][k].pts[0];
        assert.equal(p[0], 0);
        assert.equal(p[1], on.surfH(i, sd * hw)); // exactamente [0, edge]
        assert.equal(p[1], q[1]);                 // idéntico con cortes off
      }
      secciones++;
    }
  }
  console.log(`# invariancia calzada: |ΔC|=|ΔW|=|ΔSL|=|ΔsurfH|=|Δpts[0]|=0 en ${secciones} secciones (15 combinaciones A/B/C/D × semilla 1/7/42)`);
});

test('asimetría: los estados de cordón izquierdo y derecho difieren con semillas independientes', () => {
  const r = Core.buildRoute(opts());
  let diff = 0;
  for (let i = 0; i < r.n; i++) if ((r.CKL[i] === 0) !== (r.CKR[i] === 0)) diff++;
  assert.ok(diff > 0, 'debe existir algún tramo con un lado sin cordón y el otro con cordón');
  assert.notDeepEqual(r.CKL, r.CKR);
  console.log(`# asimetría: ${diff}/${r.n} secciones con estado de cordón distinto entre lados (semillas sd*91+11 / sd*97+13)`);
});

test('sin cordón: ≥20 % de secciones con ckh === 0 por lado, con transiciones de 5–15 m', () => {
  const r = Core.buildRoute(opts());
  const step = r.dist[1] - r.dist[0];
  for (const [nombre, ckh, cf] of [['izquierdo', r.CKL, r.CF[0]], ['derecho', r.CKR, r.CF[1]]]) {
    const zeros = ckh.filter(v => v === 0).length, frac = zeros / r.n;
    assert.ok(frac >= 0.2, `${nombre}: ${(frac * 100).toFixed(1)} % sin cordón (< 20 %)`);
    assert.ok(frac <= 0.4, `${nombre}: ${(frac * 100).toFixed(1)} % sin cordón (> 40 %)`);
    const runs = transitionRuns(cf, step);
    assert.ok(runs.length > 0, `${nombre}: sin transiciones mensurables`);
    for (const m of runs) assert.ok(m >= 5 && m <= 15, `${nombre}: transición de ${m} m fuera de 5–15 m`);
    console.log(`# sin cordón ${nombre}: ${(frac * 100).toFixed(1)} % de secciones con ckh === 0 · transiciones ${runs.slice(0, 4).join(', ')} m (paso ${step} m)`);
  }
});

test('cortes en accesos: ckh cae a 0 dentro de 3–8 m y vuelve a su valor fuera del corte', () => {
  const dAcc = 500, w = 4;
  const r = Core.buildRoute(opts({ bordes: { seed: 3, sin_cordon_pct: 0, probabilidad: AC, A: { cortes_cordon: 0 } }, accesses: [{ d: dAcc, sd: 1, w }] }));
  const step = r.dist[1] - r.dist[0];
  assert.deepEqual(r.cuts, [{ d: dAcc, sd: 1, w, tipo: 'acceso' }]);

  for (let i = 0; i < r.n; i++) if (Math.abs(r.dist[i] - dAcc) <= w / 2) assert.equal(r.CKL[i], 0, `ckh debe ser 0 dentro del acceso (d=${r.dist[i]})`);
  const runs = transitionRuns(r.CF[0], step);
  assert.ok(runs.length > 0);
  for (const m of runs) assert.ok(m >= 3 && m <= 8, `transición de acceso de ${m} m fuera de 3–8 m`);
  for (let i = 0; i < r.n; i++) if (Math.abs(r.dist[i] - dAcc) >= w / 2 + 8) assert.ok(r.CKL[i] > 0, `ckh debe volver fuera del corte (d=${r.dist[i]})`);
  assert.ok(r.CF[1].every(v => v === 1), 'un acceso a la izquierda no debe cortar el cordón derecho');
  console.log(`# corte acceso d=${dAcc} m ancho=${w} m: ckh=0 en el acceso · transición ${runs.join(', ')} m · lado opuesto intacto`);
});

test('determinismo: dos llamadas con la misma entrada producen exactamente la misma salida', () => {
  const o = opts({ accesses: [{ d: 400, sd: -1, w: 5 }, { d: 900, sd: 1, w: 4 }] });
  const a = Core.buildRoute(o), b = Core.buildRoute(o);
  assert.deepEqual(a.CKL, b.CKL);
  assert.deepEqual(a.CKR, b.CKR);
  assert.deepEqual(a.CF, b.CF);
  assert.deepEqual(a.cuts, b.cuts);
  assert.deepEqual(a.SP, b.SP);
  console.log(`# determinismo: SP, CKL, CKR, CF y cuts idénticos en ${a.n} secciones (sin Math.random ni Date.now)`);
});

test('v4a: la banda visual SIDEVIS cubre también los tramos sin cuneta (causa de los parches negros de S2)', () => {
  // S2 miraba d≈812 m, dentro de un tramo C/D sin cuneta: antes no se creaba SIDEVIS_R
  // y se veían las mallas físicas invisibles (casi negras). La geometría de conducción no cambia.
  const comunes = { profileOnly: false, bordes: { seed: 4, tramo_min_m: 50, tramo_max_m: 300, transicion_m: 20, probabilidad: { A: 0, B: 0, C: 1, D: 0 }, A: { cortes_cordon: 0 } } };
  const sinVis = Core.buildRoute(opts({ ...comunes, sideVis: false }));
  const conVis = Core.buildRoute(opts({ ...comunes, sideVis: true }));
  assert.equal((sinVis.sideBands && sinVis.sideBands.R || []).length, 0, 'sin sideVis no se genera ninguna banda visual');
  assert.ok(conVis.sideBands.R.length > 0, 'con sideVis debe haber banda visual derecha incluso sin cuneta');
  const ds = conVis.sideBands.R.map(r => r.d);
  assert.ok(ds[0] <= 20 && ds[ds.length - 1] >= 1180, `cobertura incompleta: ${ds[0]}..${ds[ds.length - 1]}`);
  assert.ok(conVis.meshes.some(m => /^SIDEVIS_R_/.test(m.name) && m.sideVis), 'falta la malla SIDEVIS_R en tramos C');
  assert.deepEqual(conVis.C, sinVis.C);
  assert.deepEqual(conVis.W, sinVis.W);
  assert.deepEqual(conVis.SL, sinVis.SL);
  console.log(`# v4a SIDEVIS_R: ${conVis.sideBands.R.length} filas y ${conVis.meshes.filter(m => /^SIDEVIS_R_/.test(m.name)).length} piezas en tramo C, calzado idéntico`);
});
