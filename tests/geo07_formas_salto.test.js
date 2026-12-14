// GEO-07 (Fase 3): formas de salto opcionales. La loma suavizada (sin `forma`) sigue siendo la forma por defecto de los
// saltos nuevos; 'rampa', 'meseta' y 'progresiva' se eligen en el editor 3D. Se mide el perfil REAL de la malla física.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const V = require('../tools/geo_validador.js');
const E = require('./escenarios/construir.js');
const Core = V.cargarCore();

const leer = f => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
const app = leer('app.js'), ed = leer('editor3d.js');
const grab = (code, start) => { const i = code.indexOf(start); if (i < 0) throw new Error('no encuentro ' + start); let d = 0, j = code.indexOf('{', i);
  for (; j < code.length; j++) { if (code[j] === '{') d++; else if (code[j] === '}' && --d === 0) break; } return code.slice(i, j + 1); };
const consts = [/const SALTO_KMAX = [\d.]+;/, /const SALTO_FORMAS = \[[^\]]*\];/, /const ED_OFFSET = new Set\(\[[^\]]*\]\);/].map(r => app.match(r)[0]).join('\n');
const salto = [consts, grab(app, 'function saltoGeo(e)'), grab(app, 'function saltoAt(e, g, x)')].join('\n');
const appEditFns = edits => new Function('S', 'Core', `${salto}\n${grab(app, 'function raiseSection(')}\n${grab(app, 'function rasEase(')}\n${grab(app, 'function rasanteAt(')}\n${grab(app, 'function editFns(')}\nreturn editFns;`)({ edits, base: { h0: 0 } }, Core)({ width: 7 }, 400, false);
const ruta = f => { const e = E.construir({ id: 'x', tipo: 'recta', params: { largo: 400 } }); return Core.buildRoute({ ...e.args, offsetAt: f.offsetAt, offsetBreaks: f.offsetBreaks, offsetFinoAt: f.offsetFinoAt }); };
const perfil = r => { const P = new Map(); for (const m of r.meshes) { if (!m.road || m.pielBarro) continue; for (const v of m.v) if (Math.abs(v[1]) < 0.02) P.set(v[0].toFixed(3), v[2] - 100); }
  return [...P].map(([x, z]) => [+x, z]).sort((a, b) => a[0] - b[0]); };
const zEn = (P, x) => { let k = 1; while (k < P.length - 1 && P[k][0] < x) k++; const [x0, z0] = P[k - 1], [x1, z1] = P[k]; return z0 + (z1 - z0) * (x - x0) / ((x1 - x0) || 1); };
const quiebreMax = (P, a, b, L) => { let q = 0; for (let x = a; x + 2 * L <= b + 1e-9; x += 0.25) { const s1 = (zEn(P, x + L) - zEn(P, x)) / L, s2 = (zEn(P, x + 2 * L) - zEn(P, x + L)) / L; q = Math.max(q, Math.abs(s2 - s1)); } return q; };
const DEF = { kind: 'jump', h: 1.2, len: 24, land: 8 }; // valores de edMake (editor3d.js)

test('GEO-07: la copia de los escenarios coincide con app.js en las cuatro formas (perfil y filas en los quiebres)', () => {
  for (const forma of [undefined, 'rampa', 'meseta', 'progresiva', 'desconocida']) for (const extra of [{}, { lip: 25, rec: 20, top: 9, land: 12 }]) {
    const e = { ...DEF, d: 200.3, ...(forma ? { forma } : {}), ...extra }, A = appEditFns([{ ...e }]), B = E.editFns([{ ...e }]);
    for (let x = 160; x <= 240; x += 0.05) assert.ok(Math.abs(A.offsetAt(x) - B.offsetAt(x)) < 1e-9, `${forma} ${JSON.stringify(extra)} en ${x}`);
    assert.deepEqual(A.offsetBreaks.map(v => +v.toFixed(6)), B.offsetBreaks.map(v => +v.toFixed(6)));
  }
  // forma desconocida = loma (no agrega filas)
  assert.deepEqual(appEditFns([{ ...DEF, d: 200, forma: 'xx' }]).offsetBreaks, []);
});

test('GEO-07 meseta: rampa hasta el labio, plano de `top` m a la altura del labio y recepción sin quiebres de más de 8 %', () => {
  for (const [ex, d] of [[{}, 200], [{ top: 10, lip: 20 }, 201.3]]) {
    const e = { ...DEF, d, forma: 'meseta', ...ex }, P = perfil(ruta(appEditFns([e]))), tag = JSON.stringify(ex);
    const top = ex.top ?? DEF.len / 4; assert.equal(e._top, top);
    for (let x = d; x <= d + top; x += 0.25) assert.ok(Math.abs(zEn(P, x) - DEF.h) < 0.001, `${tag}: meseta a ${zEn(P, x)} en ${x}`);
    const sLip = (zEn(P, d) - zEn(P, d - 0.5)) / 0.5; assert.ok(Math.abs(sLip * 100 - e._lip) < 0.08 * e._lip + 0.5, `${tag}: labio ${sLip}`);
    for (const L of [2, 0.5]) { const q = quiebreMax(P, d + top + 0.01, d + top + e._land + 4, L); assert.ok(q < 0.08, `${tag}: recepción con quiebre ${(q * 100).toFixed(1)} % (cuerdas de ${L} m)`); }
    for (const x of [d - e._len, d, d + top, d + top + e._land]) assert.ok(P.some(p => Math.abs(p[0] - x) < 0.002), `${tag}: falta la fila del quiebre ${x}`);
    assert.ok(Math.abs(zEn(P, d + top + e._land + 0.5)) < 0.005, `${tag}: no vuelve al camino`);
  }
});

test('GEO-07 progresiva: la recepción llega al camino con curvatura cero (la rampa cúbica termina con un escalón de curvatura)', () => {
  const curvPie = forma => { const e = { ...DEF, d: 200, forma }, f = appEditFns([e]), x = 200 + e._land, k = (a) => (f.offsetAt(a + 0.05) - 2 * f.offsetAt(a) + f.offsetAt(a - 0.05)) / 0.0025;
    return { e, kAntes: k(x - 0.06), f }; };
  const R = curvPie('rampa'), Q = curvPie('progresiva');
  assert.ok(R.kAntes > 0.02, `la cúbica llega al pie con curvatura ${R.kAntes.toFixed(3)} 1/m`);
  assert.ok(Math.abs(Q.kAntes) < 0.002, `la quíntica llega al pie con curvatura ${Q.kAntes.toFixed(4)} 1/m`);
  // baja siempre (monótona) y la curvatura de toda la recepción no pasa del tope SALTO_KMAX (0,035 1/m)
  let prev = Infinity, kmax = 0; for (let x = 200; x <= 200 + Q.e._land; x += 0.05) { const z = Q.f.offsetAt(x); assert.ok(z <= prev + 1e-9, `sube en ${x}`); prev = z;
    if (x > 200.1 && x < 200 + Q.e._land - 0.1) kmax = Math.max(kmax, Math.abs((Q.f.offsetAt(x + 0.05) - 2 * z + Q.f.offsetAt(x - 0.05)) / 0.0025)); }
  assert.ok(kmax <= 0.0355, `curvatura máx de la recepción ${kmax.toFixed(4)}`);
  // malla física: sin quiebres > 8 % en la recepción y con el labio pedido
  const e = { ...DEF, d: 199.4, forma: 'progresiva', lip: 18, rec: 10 }, P = perfil(ruta(appEditFns([e])));
  for (const L of [2, 0.5]) assert.ok(quiebreMax(P, 199.41, 199.4 + e._land + 4, L) < 0.08);
  assert.ok(Math.abs(e._lip - 18) < 0.05 || e._len < 24);
});

test('GEO-07 editor: el salto nuevo sigue siendo la loma (sin forma) y el selector agrega labio, recepción y meseta', () => {
  const stubs = { S: { sel: { d0: 120, d1: 120 } }, ED: {}, edR: () => ({ total: 400 }), edSecSel: () => ({}), edAt: () => ({}), RAS_DEF: {}, RAS_NAME: {}, edProfileFromRoad: () => null, D2R: Math.PI / 180 };
  const edMake = new Function(...Object.keys(stubs), grab(ed, 'function edMake(kind)') + '\nreturn edMake;')(...Object.values(stubs));
  const j = edMake('jump');
  assert.deepEqual(j, { kind: 'jump', d: 120, h: 1.2, len: 24, land: 8 }, 'forma por defecto sin cambios (decisión de Lucas)');
  stubs.ED.saltoForma = 'meseta'; assert.equal(edMake('jump').forma, 'meseta', 'si se eligió una forma antes de crear, el salto la usa');
  const UI = ed.match(/const SALTO_FORMA_UI = \[.*\];/)[0];
  const P = new Function('saltoGeo', 'RAS_DEF', `${UI}\n${grab(ed, 'const ED_PARAMS = {')};\nreturn { ED_PARAMS, SALTO_FORMA_UI };`)(new Function(`${salto}\nreturn saltoGeo;`)(), {});
  assert.equal(P.SALTO_FORMA_UI[0][0], '', 'la primera opción (la seleccionada si no hay forma) es la loma');
  const claves = e => P.ED_PARAMS.jump(e).map(p => p[0]);
  assert.deepEqual(claves({ ...DEF, d: 1 }), ['h', 'len', 'land', 'd']);
  assert.deepEqual(claves({ ...DEF, d: 1, forma: 'rampa' }), ['h', 'len', 'land', 'lip', 'rec', 'd']);
  const m = { ...DEF, d: 1, forma: 'meseta' }; assert.deepEqual(claves(m), ['h', 'len', 'land', 'lip', 'rec', 'top', 'd']);
  assert.ok(m._lip > 0 && m._top === 6, 'muestra los valores efectivos (labio, meseta) sin esperar a generar');
  // extensión (para elegir el salto con un clic) con la meseta y la recepción alargada
  const ext = new Function(`${grab(ed, 'function edExtent(e)')}\nreturn edExtent;`)();
  assert.deepEqual(ext(m), [1 - m._len, 1 + 6 + m._land]);
  assert.deepEqual(ext({ ...DEF, d: 100 }), [76, 108]);
});
