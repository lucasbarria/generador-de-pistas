// GEO-06 / GEO-07: las ediciones puntuales se aplican en la malla FÍSICA de la calzada (filas de 0,5 m más filas en los
// quiebres), no cada 2 m. Se mide el perfil real de la malla (vértices de la calzada en el eje) contra lo editado, con la
// edición corrida respecto de la grilla de 2 m. GEO-07: salto con rampa de despegue y recepción sin quiebres.
// La parte de app.js (editFns, saltoGeo, saltoAt) se ejecuta extraída del fuente real, con el estado S inyectado.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const V = require('../tools/geo_validador.js');
const E = require('./escenarios/construir.js');
const Core = V.cargarCore();

const app = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
const grab = start => { const i = app.indexOf(start); if (i < 0) throw new Error('no encuentro ' + start); let d = 0, j = app.indexOf('{', i);
  for (; j < app.length; j++) { if (app[j] === '{') d++; else if (app[j] === '}' && --d === 0) break; } return app.slice(i, j + 1); };
const kmax = app.match(/const SALTO_KMAX = [\d.]+;/)[0] + '\n' + app.match(/const SALTO_FORMAS = \[[^\]]*\];/)[0] + '\n' + app.match(/const ED_OFFSET = new Set\(\[[^\]]*\]\);/)[0];
// editFns real de la app con S inyectado (sin DOM). Solo se usan offsetAt / offsetBreaks / levelApply.
const appEditFns = edits => new Function('S', 'Core', `${kmax}\n${grab('function saltoGeo(e)')}\n${grab('function saltoAt(e, g, x)')}\n${grab('function raiseSection(')}\n${grab('function rasEase(')}\n${grab('function rasanteAt(')}\n${grab('function editFns(')}\nreturn editFns;`)({ edits, base: { h0: 0 } }, Core)({ width: 7 }, 400, false);

const saltoGeoApp = new Function(`${kmax}\n${grab('function saltoGeo(e)')}\nreturn saltoGeo;`)();
const efDe = e => { const f = saltoGeoApp(e).ef; return { _lip: f.lip, _len: f.len, _land: f.land, _rec: f.rec }; };
// recta de 400 m (terreno plano a 100 m), con las funciones de edición dadas
const ruta = (fns, extra = {}) => { const e = E.construir({ id: 'x', tipo: 'recta', params: { largo: 400 } }); return Core.buildRoute({ ...e.args, offsetAt: fns.offsetAt, offsetBreaks: fns.offsetBreaks, levelApply: fns.levelApply || null, ...extra }); };
// perfil físico: vértices de la calzada (mallas road, sin la piel visual del barro) sobre el eje, ordenados por distancia
const perfil = r => { const P = new Map(); for (const m of r.meshes) { if (!m.road || m.pielBarro) continue; for (const v of m.v) if (Math.abs(v[1]) < 0.02) P.set(v[0].toFixed(3), v[2] - 100); }
  return [...P].map(([x, z]) => [+x, z]).sort((a, b) => a[0] - b[0]); };
const largoBajo = (P, thr) => { let a = null; for (let k = 1; k < P.length; k++) { const [x0, z0] = P[k - 1], [x1, z1] = P[k];
  if (a == null && z0 >= thr && z1 < thr) a = x0 + (thr - z0) / (z1 - z0) * (x1 - x0);
  else if (a != null && z0 < thr && z1 >= thr) return x0 + (thr - z0) / (z1 - z0) * (x1 - x0) - a; } return NaN; };
const cerca = (v, ref, tol, msg) => assert.ok(Math.abs(v - ref) <= tol * Math.abs(ref), `${msg}: ${v.toFixed(3)} (esperado ${ref} ± ${(tol * 100).toFixed(0)} %)`);
const POS = [200, 200.5, 200.77, 201, 201.3]; // desfases respecto de la grilla de 2 m (estaciones en metros pares)

test('GEO-06: guardaganado de 2,6 m × 8 cm: largo y profundidad físicos iguales en cualquier posición (±10 %)', () => {
  for (const relieve of [true, false]) for (const d of POS) {
    const fns = E.editFns([{ kind: 'cattle', d, h: 0.08, len: 2.6 }]), r = ruta(fns, relieve ? {} : { reliefAt: null }), P = perfil(r);
    const tag = `d = ${d}${relieve ? '' : ' (sin relieve)'}`;
    cerca(-Math.min(...P.map(p => p[1])), 0.08, 0.1, `profundidad ${tag}`);
    cerca(largoBajo(P, -0.072), 2.72, 0.1, `fondo (≥ 90 % de la profundidad) ${tag}`); // 2,6 m + bordes de 0,6 m
    cerca(largoBajo(P, -0.04), 3.2, 0.1, `largo a media profundidad ${tag}`);
    cerca(largoBajo(P, -0.005), 3.725, 0.1, `huella total ${tag}`); // antes: 3,75–5,75 m según la posición
  }
});

test('GEO-06: bache de 6 m × 0,30 m: la profundidad no depende de dónde cae respecto de la grilla', () => {
  const prof = [];
  for (const d of POS) { const P = perfil(ruta(E.editFns([{ kind: 'pothole', d, h: 0.3, len: 6 }])));
    prof.push(-Math.min(...P.map(p => p[1])));
    cerca(prof[prof.length - 1], 0.3, 0.03, `profundidad d = ${d}`); // antes: 0,225–0,300 m
    cerca(largoBajo(P, -0.15), 3, 0.1, `largo a media profundidad d = ${d}`); }
  assert.ok(Math.max(...prof) - Math.min(...prof) < 0.01, `variación de profundidad ${prof.map(v => v.toFixed(3)).join(' / ')}`);
});

test('GEO-06: lomo de 8 m × 0,40 m: altura exacta fuera de la grilla, borde de la calzada sin rajas con el costado', () => {
  const fns = E.editFns([{ kind: 'bump', d: 201, h: 0.4, len: 8 }]), r = ruta(fns), P = perfil(r);
  cerca(Math.max(...P.map(p => p[1])), 0.4, 0.02, 'altura del lomo');
  // el borde de la calzada sigue la interpolación de 2 m de las estaciones (es lo que comparte con la banquina)
  let mx = 0; for (const m of r.meshes) { if (!m.road || m.pielBarro) continue;
    for (const v of m.v) { const x = v[0], s = Math.abs(v[1]); if (x < 195 || x > 207 || Math.abs(s - 3.5) > 0.02) continue;
      const i = Math.floor(x / 2), t = x / 2 - i; mx = Math.max(mx, Math.abs(v[2] - (r.surfH(i, v[1]) * (1 - t) + r.surfH(i + 1, v[1]) * t))); } }
  assert.ok(mx < 1e-4, `el borde se apartó ${mx} m de la interpolación de las estaciones`);
});

test('GEO-06: meshHFis (calcos, charcos) coincide con la malla física sobre la edición', () => {
  for (const ed of [{ kind: 'cattle', d: 200.77, h: 0.08, len: 2.6 }, { kind: 'pothole', d: 201.3, h: 0.3, len: 6 }]) {
    const r = ruta(E.editFns([ed])); let mx = 0, c = 0;
    for (const m of r.meshes) { if (!m.road || m.pielBarro) continue;
      for (const v of m.v) { if (v[0] < ed.d - 5 || v[0] > ed.d + 5 || Math.abs(v[1]) > 2.5) continue; c++;
        mx = Math.max(mx, Math.abs(r.meshHFis(v[0], v[0] / 2, v[1]) - v[2])); } }
    assert.ok(c > 100 && mx < 0.003, `${ed.kind}: ${c} vértices, diferencia máx ${mx.toFixed(4)} m`);
  }
});

test('GEO-06: app.js real: con un aplanado encima, el bache aplanado no reaparece entre las estaciones', () => {
  const fns = appEditFns([{ kind: 'flat', d0: 150, d1: 250, ref: 'start' }, { kind: 'pothole', d: 201, h: 0.3, len: 6 }]);
  const P = perfil(ruta(fns)).filter(p => p[0] > 190 && p[0] < 212), z = P.map(p => p[1]);
  assert.ok(Math.max(...z) - Math.min(...z) < 0.005, `perfil aplanado con desnivel ${(Math.max(...z) - Math.min(...z)).toFixed(4)} m`);
  // sin el aplanado, el mismo bache sí está
  const Q = perfil(ruta(appEditFns([{ kind: 'pothole', d: 201, h: 0.3, len: 6 }])));
  cerca(-Math.min(...Q.map(p => p[1])), 0.3, 0.03, 'bache sin aplanar');
});

// pendientes de cuerdas de largo L sobre el perfil (interpolación lineal de la malla)
const zEn = (P, x) => { let k = 1; while (k < P.length - 1 && P[k][0] < x) k++; const [x0, z0] = P[k - 1], [x1, z1] = P[k]; return z0 + (z1 - z0) * (x - x0) / ((x1 - x0) || 1); };
const quiebreMax = (P, a, b, L) => { let q = 0, at = a; for (let x = a; x + 2 * L <= b + 1e-9; x += 0.25) {
  const s1 = (zEn(P, x + L) - zEn(P, x)) / L, s2 = (zEn(P, x + 2 * L) - zEn(P, x + L)) / L; if (Math.abs(s2 - s1) > q) { q = Math.abs(s2 - s1); at = x + L; } } return [q, at]; };

test('GEO-07: salto con rampa: sube hasta el labio con la pendiente pedida y la recepción no tiene quiebres > 8 %', () => {
  for (const [ed, d] of [[{ h: 1.2, len: 24, land: 8 }, 200], [{ h: 1.2, len: 24, land: 8 }, 201.3], [{ h: 2, len: 20, land: 12, lip: 25 }, 200.6], [{ h: 0.8, len: 15, land: 6, lip: 10, rec: 30 }, 199.4]]) {
    const e = { kind: 'jump', d, forma: 'rampa', ...ed }, fns = appEditFns([e]), g = efDe(e); // valores efectivos (GEO-07: ya no se escriben en la edición)
    assert.ok(!Object.keys(e).some(k => k[0] === '_'), 'la edición no se modifica al generar');
    const P = perfil(ruta(fns)), tag = JSON.stringify(ed) + ' en ' + d;
    cerca(zEn(P, d), ed.h, 0.01, `altura del labio ${tag}`);
    // despegue: la pendiente de los últimos 0,5 m antes del labio es la del labio (antes: +1,2 % en la cresta)
    const sLip = (zEn(P, d) - zEn(P, d - 0.5)) / 0.5;
    assert.ok(sLip > 0.06 && Math.abs(sLip * 100 - g._lip) < 0.08 * g._lip + 0.5, `${tag}: labio ${(sLip * 100).toFixed(1)} % (pedido efectivo ${g._lip} %)`);
    if (ed.lip) assert.ok(Math.abs(g._lip - ed.lip) < 0.05 || g._len < ed.len, `${tag}: el labio pedido (${ed.lip} %) se respeta acortando la rampa`);
    // la rampa sube siempre y cada vez más empinada (cóncava), y arranca tangente al camino
    for (let x = d - g._len + 0.5; x < d - 0.5; x += 0.5) assert.ok(zEn(P, x + 0.5) - zEn(P, x) >= (zEn(P, x) - zEn(P, x - 0.5)) - 1e-4, `${tag}: rampa no cóncava en ${x}`);
    assert.ok(Math.abs(zEn(P, d - g._len + 1) - zEn(P, d - g._len)) < 0.01, `${tag}: la rampa no arranca tangente`);
    // recepción: baja sin quiebres > 8 % (cuerdas de 2 m y de 0,5 m) hasta volver al camino en _land
    for (const L of [2, 0.5]) { const [q, at] = quiebreMax(P, d + 0.01, d + g._land + 4, L); assert.ok(q < 0.08, `${tag}: quiebre de ${(q * 100).toFixed(1)} % (cuerdas de ${L} m) en ${at.toFixed(2)}`); }
    assert.ok(Math.abs(zEn(P, d + g._land + 0.5)) < 0.005 && Math.abs(zEn(P, d - g._len - 0.5)) < 0.005, `${tag}: el salto no vuelve al camino`);
    // la malla tiene filas en el labio y en los extremos (forma exacta)
    for (const x of [d - g._len, d, d + g._land]) assert.ok(P.some(p => Math.abs(p[0] - x) < 0.002), `${tag}: falta la fila del quiebre ${x}`);
  }
});

test('GEO-07: los saltos de proyectos viejos (sin forma) conservan la forma anterior y la copia de los escenarios coincide con app.js', () => {
  const viejo = { kind: 'jump', d: 200, h: 1.2, len: 24, land: 8 }, A = appEditFns([viejo]), B = E.editFns([viejo]);
  for (let x = 170; x <= 215; x += 0.25) {
    const t = (x - 176) / 24, u = (x - 200) / 8, ss = v => v * v * (3 - 2 * v), ref = x <= 200 && x > 176 ? 1.2 * ss(t) : x > 200 && x < 208 ? 1.2 * ss(1 - u) : 0;
    assert.ok(Math.abs(A.offsetAt(x) - ref) < 1e-9, `forma vieja cambió en ${x}`); }
  assert.deepEqual(A.offsetBreaks, [], 'el salto viejo no agrega filas');
  const nuevos = [{ kind: 'jump', d: 200, h: 1.2, len: 24, land: 8, forma: 'rampa' }, { kind: 'jump', d: 90, h: 2, len: 20, land: 12, lip: 25, forma: 'rampa' }, { kind: 'cattle', d: 300.3, h: 0.08, len: 2.6 }];
  const An = appEditFns(nuevos.map(e => ({ ...e }))), Bn = E.editFns(nuevos.map(e => ({ ...e })));
  for (let x = 50; x <= 320; x += 0.1) assert.ok(Math.abs(An.offsetAt(x) - Bn.offsetAt(x)) < 1e-9, `copia de escenarios desalineada en ${x}`);
  assert.deepEqual(An.offsetBreaks.map(v => +v.toFixed(6)), Bn.offsetBreaks.map(v => +v.toFixed(6)));
  for (let x = 170; x <= 215; x += 0.5) assert.ok(Math.abs(A.offsetAt(x) - B.offsetAt(x)) < 1e-9);
});
