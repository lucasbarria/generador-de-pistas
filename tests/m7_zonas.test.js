'use strict';
// M7-A (16/12/2026): prototipo de M7-B (src/m7_zonas.js; conectado por M7-B, ver tests/m7b_extensiones.test.js). Extensión configurable de largada/llegada separando la geometría física
// adicional de la distancia cronometrada. Por defecto («actual») la salida no cambia.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const SRC = path.join(__dirname, '..', 'src') + path.sep;
const Z = require(SRC + 'm7_zonas.js');

// recorrido sintético que ARRANCA y TERMINA en curva (radio 90 m), con recta en el medio: el peor caso para la prolongación recta de hoy
function recorrido() {
  // por rumbo: 94 m de curva a la izquierda (R 90 m), 400 m de recta y 78 m de curva a la derecha (R 90 m), un punto cada 2 m (como un track GPS)
  const P = [[0, 0]], R = 90, ds = 2; let x = 0, y = 0, th = 0;
  const tramo = (largo, k) => { for (let s = 0; s < largo - 1e-9; s += ds) { th += k * ds / 2; x += Math.cos(th) * ds; y += Math.sin(th) * ds; th += k * ds / 2; P.push([x, y]); } };
  tramo(94.2, 1 / R); tramo(400, 0); tramo(78.5, -1 / R);
  return P;
}
const rumbo = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
const dAng = x => { while (x > Math.PI) x -= 2 * Math.PI; while (x < -Math.PI) x += 2 * Math.PI; return x; };
// mayor curvatura discreta (° por metro: cambio de rumbo / largo medio de los dos segmentos) alrededor del índice i (± k segmentos)
const segL = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
function quiebre(pts, i, k = 2) { let m = 0; for (let j = Math.max(1, i - k); j <= Math.min(pts.length - 2, i + k); j++) m = Math.max(m, Math.abs(dAng(rumbo(pts[j], pts[j + 1]) - rumbo(pts[j - 1], pts[j]))) / ((segL(pts[j - 1], pts[j]) + segL(pts[j], pts[j + 1])) / 2)); return m * 180 / Math.PI; }

test('presets y personalizada: metros totales, con tope', () => {
  assert.deepStrictEqual(Z.extension({}), { pre: 60, post: 45 }, 'sin opciones = lo de hoy');
  assert.deepStrictEqual(Z.extension({ preset: 'media' }), { pre: 160, post: 145 }, 'media = +100 m / +100 m');
  assert.deepStrictEqual(Z.extension({ preset: 'personalizada', pre: 333.33, post: -5 }), { pre: 333.3, post: 0 });
  assert.deepStrictEqual(Z.extension({ preset: 'personalizada', pre: 5000, post: 'x' }), { pre: 1000, post: 45 });
});

test('el recorrido deportivo queda intacto y la prolongación mide exactamente pre y post', () => {
  const P = recorrido();
  for (const preset of ['actual', 'corta', 'media', 'larga']) {
    const ext = Z.extension({ preset }), E = Z.extenderEje(P, ext);
    assert.deepStrictEqual(E.pts.slice(E.nAntes, E.nAntes + P.length), P, preset + ': puntos originales iguales');
    // la prolongación se arma por arco (cada 0,5 m) y se muestrea cada 5 m: la poligonal es apenas más corta que el arco (< 5 cm)
    assert.ok(Math.abs(Z.largo(E.pts.slice(0, E.nAntes + 1)) - ext.pre) < 0.05, preset + ': largo antes');
    assert.ok(Math.abs(Z.largo(E.pts.slice(E.nAntes + P.length - 1)) - ext.post) < 0.05, preset + ': largo después');
  }
});

test('sin quiebre de rumbo en la unión (la prolongación recta de hoy sí lo tiene cuando el tramo arranca en curva)', () => {
  const P = recorrido(), ext = Z.extension({ preset: 'media' });
  const N = Z.extenderEje(P, ext), A = Z.extenderEjeActual(P, ext);
  const qN = quiebre(N.pts, N.nAntes), qA = quiebre(A.pts, A.pts.indexOf(A.pts.find(p => p === P[0])));
  const interior = quiebre(P, 3); // curvatura propia de la curva original (R 90 m = 0,64 °/m)
  assert.ok(qN <= interior * 1.15, `nuevo: ${qN.toFixed(3)} °/m ≤ curva original ${interior.toFixed(3)} °/m (+15 %)`);
  assert.ok(qA > interior * 1.5, `hoy: ${qA.toFixed(3)} °/m en la unión (curva original ${interior.toFixed(3)} °/m)`);
  const fin = N.nAntes + P.length - 1;
  assert.ok(quiebre(N.pts, fin) <= quiebre(P, P.length - 3) * 1.15, 'llegada sin quiebre');
});

test('con Core.buildRoute: distancia cronometrada igual en todos los presets y sin escalones de altura ni de rumbo', () => {
  globalThis.RODADAS = require(SRC + 'rodadas.js'); const Core = require(SRC + 'core.js');
  const P = recorrido(), Lorig = Z.largo(P), height = x => 100 + 0.02 * x + 0.8 * Math.sin(x / 55);
  const medidas = {};
  for (const preset of ['actual', 'media', 'larga']) {
    const ext = Z.extension({ preset }), E = Z.extenderEje(P, ext);
    const r = Core.buildRoute({ pts: E.pts, closed: false, width: 7, hSmooth: 0, height, ditch: 'both', procAccess: false });
    const L = r.total - ext.pre - ext.post; medidas[preset] = L;
    // rumbo: el mayor cambio cada 2 m en la zona extendida no supera el de la curva original
    let dEx = 0, dIn = 0, hEx = 0, hIn = 0;
    for (let i = 2; i < r.n; i++) { const da = Math.abs(dAng(Math.atan2(r.T[i][1], r.T[i][0]) - Math.atan2(r.T[i - 1][1], r.T[i - 1][0]))), dh = Math.abs(r.hs[i] - r.hs[i - 1]);
      const enExt = r.dist[i] < ext.pre - 4 || r.dist[i] > r.total - ext.post + 4; if (enExt) { dEx = Math.max(dEx, da); hEx = Math.max(hEx, dh); } else { dIn = Math.max(dIn, da); hIn = Math.max(hIn, dh); } }
    assert.ok(dEx <= dIn * 1.05 + 1e-4, `${preset}: rumbo en la extensión ${(dEx * 180 / Math.PI).toFixed(2)}° ≤ interior ${(dIn * 180 / Math.PI).toFixed(2)}°`);
    if (ext.pre > 0) assert.ok(hEx <= Math.max(hIn * 1.5, 0.08), `${preset}: escalón de altura ${hEx.toFixed(3)} m cada 2 m (interior ${hIn.toFixed(3)})`);
    assert.ok(Math.abs(L - Lorig) / Lorig < 0.01, `${preset}: L ${L.toFixed(2)} vs original ${Lorig.toFixed(2)}`);
  }
  assert.ok(Math.abs(medidas.media - medidas.actual) < 0.3 && Math.abs(medidas.larga - medidas.actual) < 0.3, 'L no cambia con la extensión: ' + JSON.stringify(medidas));
});

test('distribución FIA: «larga» entra completa; «actual» no es reglamentaria y lo dice', () => {
  const L = 4200;
  const Dl = Z.distribucion(L, Z.extension({ preset: 'larga' }), { modo: 'fia' }), s = id => Dl.puntos.find(p => p.id === id).s;
  assert.strictEqual(Dl.reglamentario, true, JSON.stringify(Dl.avisos));
  assert.strictEqual(s('ch'), -50); assert.strictEqual(s('aviso_ch'), -75); assert.strictEqual(s('largada'), 0); assert.strictEqual(s('fin_zona_largada'), 25);
  assert.strictEqual(s('aviso_llegada'), L - 100); assert.strictEqual(s('llegada'), L); assert.strictEqual(s('stop'), L + 200); assert.strictEqual(s('fin_zona_llegada'), L + 225);
  const Da = Z.distribucion(L, Z.extension({}), { modo: 'fia' });
  assert.strictEqual(Da.reglamentario, false);
  assert.ok(Da.avisos.some(a => a.cod === 'stop_corto') && Da.avisos.some(a => a.cod === 'ch_fuera'), JSON.stringify(Da.avisos.map(a => a.cod)));
  const Dm = Z.distribucion(L, Z.extension({ preset: 'media' }), { modo: 'fia' }); // +100/+100: entra la largada, el STOP no llega a 200 m
  assert.ok(!Dm.avisos.some(a => a.cod === 'ch_fuera') && Dm.avisos.some(a => a.cod === 'stop_corto'));
  const Dr = Z.distribucion(L, Z.extension({}), { modo: 'regional', dStop: 20, dCH: 30 });
  assert.ok(!Dr.avisos.some(a => a.reglamentario === false) && Dr.reglamentario === false, 'regional: sin errores, pero nunca se presenta como reglamentario');
  for (const D of [Dl, Da, Dm, Dr]) for (const p of D.puntos) assert.ok(p.s >= -D.pre && p.s <= L + D.post, `${p.id} dentro de la geometría`);
});

test('zona(): la distancia cronometrada es L con cualquier extensión; ediciones migradas al cambiar pre', () => {
  for (const preset of ['actual', 'corta', 'media', 'larga']) { const ext = Z.extension({ preset }), z = Z.zona(3000, ext);
    assert.strictEqual(z.finish - z.start, 3000); assert.strictEqual(z.distanciaCronometrada, 3000); assert.strictEqual(z.start, ext.pre);
    assert.ok(z.pres < z.start && z.stop > z.finish); }
  const ed = [{ kind: 'bump', d: 500 }, { kind: 'raise', d0: 100, d1: 180, h: 1 }, { kind: 'otro' }];
  const m = Z.migrarEdiciones(ed, 60, 160);
  assert.deepStrictEqual(m, [{ kind: 'bump', d: 600 }, { kind: 'raise', d0: 200, d1: 280, h: 1 }, { kind: 'otro' }]);
  assert.strictEqual(ed[0].d, 500, 'no modifica el original');
  assert.strictEqual(Z.aDeportiva(600, { pre: 160 }), Z.aDeportiva(500, { pre: 60 }), 'misma coordenada deportiva');
});
