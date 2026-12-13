// PROC-02 + PROC-04 (13/12): accesos procedurales, profundidad de cuneta automática y sectores con/sin cuneta usan la semilla del
// proyecto (o.semillaPatrones) y un hash de la pista; el tipo de borde (A/B/C/D) depende del terreno. Sin la marca → idéntico a antes.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = __dirname + '/../src/';
globalThis.RODADAS = require(path + 'rodadas.js');
const Core = require(path + 'core.js');

function pts(L, curva) { const P = []; for (let d = 0; d <= L; d += 50) P.push([d, curva ? 60 * Math.sin(d / 400) : 0]); return P; }
const plano = (x, y) => 100 + 0.02 * y + 0.3 * Math.sin(x / 90);
function ruta(extra, P, h) { return Core.buildRoute({ pts: P || pts(3000), closed: false, width: 7, hSmooth: 0, height: h || plano, ditch: 'auto', ...(extra || {}) }); }
const acc = r => r.accessPts.map(a => `${a.d.toFixed(2)}${a.sd}`).join('|');
const firma = r => JSON.stringify([acc(r), r.DL.map(v => +v.toFixed(5)), r.DR.map(v => +v.toFixed(5))]);

test('sin semillaPatrones (proyectos viejos): mismo resultado con undefined, null o vacío, y sin marca en res.patrones', () => {
  const a = ruta(), b = ruta({ semillaPatrones: null }), c = ruta({ semillaPatrones: '' });
  assert.equal(firma(a), firma(b)); assert.equal(firma(a), firma(c)); assert.equal(a.patrones, null);
  // el comportamiento viejo NO depende de semillaBordes (es lo que la auditoría marcó: siempre los mismos d)
  assert.equal(acc(ruta({ semillaBordes: 1 })), acc(ruta({ semillaBordes: 2 })));
});

test('con semillaPatrones: misma semilla = mismo resultado; otra semilla = otros accesos y otras cunetas', () => {
  const a = ruta({ semillaPatrones: 1 }), a2 = ruta({ semillaPatrones: 1 }), b = ruta({ semillaPatrones: 2 }), v = ruta();
  assert.equal(firma(a), firma(a2));
  assert.notEqual(acc(a), acc(b), 'los accesos no cambian con la semilla');
  assert.notDeepEqual(a.DL.map(x => +x.toFixed(4)), b.DL.map(x => +x.toFixed(4)), 'la cuneta automática no cambia con la semilla');
  assert.notEqual(firma(a), firma(v), 'la marca nueva tiene que cambiar el patrón respecto del viejo');
  assert.deepEqual(a.patrones && [a.patrones.semilla, a.patrones.version], [1, 2]);
});

test('con semillaPatrones: dos pistas distintas con la misma semilla no repiten los accesos en los mismos d', () => {
  const a = ruta({ semillaPatrones: 3 }), b = ruta({ semillaPatrones: 3 }, pts(3000, true));
  const da = a.accessPts.map(q => Math.round(q.d)), db = b.accessPts.map(q => Math.round(q.d));
  assert.ok(da.length + db.length > 0, 'sin accesos para comparar');
  const iguales = da.filter(d => db.some(e => Math.abs(e - d) < 5)).length;
  assert.ok(iguales < Math.max(1, Math.min(da.length, db.length)), `accesos en los mismos d: ${da} vs ${db}`);
  // y en el modo viejo sí caían en los mismos d (el defecto PROC-02)
  const va = ruta().accessPts.map(q => Math.round(q.d / 10)), vb = ruta({}, pts(3000, true)).accessPts.map(q => Math.round(q.d / 10));
  assert.ok(va.filter(d => vb.includes(d)).length >= 1, 'el modo viejo debería repetir algún acceso');
});

test('PROC-04: con semillaPatrones el tipo de borde sigue al terreno (desmonte → B, terraplén → D/C); sin marca no', () => {
  const ladera = (x, y) => 100 + 0.2 * y; // el camino va al este: a la izquierda (norte) el terreno sube = desmonte; a la derecha, terraplén
  const cnt = (r, s) => { const c = { A: 0, B: 0, C: 0, D: 0 }; for (const t of r.tipos[s]) c[t[0]]++; const n = r.tipos[s].length; for (const k in c) c[k] /= n; return c; };
  let bIzq = 0, bDer = 0, dIzq = 0, dDer = 0, vB = 0, vD = 0;
  for (const seed of [1, 2, 3, 4, 5]) { const r = ruta({ bordes: { seed }, semillaPatrones: 7 }, pts(3000), ladera), L = cnt(r, 0), R = cnt(r, 1);
    bIzq += L.B; bDer += R.B; dIzq += L.D; dDer += R.D;
    const v = ruta({ bordes: { seed } }, pts(3000), ladera), vL = cnt(v, 0), vR = cnt(v, 1); vB += vL.B - vR.B; vD += vR.D - vL.D; }
  assert.ok(bIzq > bDer * 1.5, `B en desmonte ${bIzq.toFixed(2)} vs terraplén ${bDer.toFixed(2)}`);
  assert.ok(dDer + 0 > dIzq * 1.5, `D en terraplén ${dDer.toFixed(2)} vs desmonte ${dIzq.toFixed(2)}`);
  // la correlación es del modo nuevo: la mejora tiene que ser clara respecto del sorteo viejo
  assert.ok((bIzq - bDer) > vB + 0.3, `sesgo B nuevo ${(bIzq - bDer).toFixed(2)} vs viejo ${vB.toFixed(2)}`);
});

test('PROC-04: variante forzada desde la pantalla no se toca', () => {
  const r = ruta({ bordes: { seed: 1, forzar: 'D' }, semillaPatrones: 7 }, pts(1500), (x, y) => 100 + 0.2 * y);
  assert.ok(r.tipos[0].every(t => t === 'D') && r.tipos[1].every(t => t === 'D'));
});
