// 12/12 (test331): el agua del barro tiene orilla oscura y centro claro; la U cruza la tira (0 = orilla, 1 = otra orilla).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = __dirname + '/../src/';
globalThis.RODADAS = require(path + 'rodadas.js');
const Core = require(path + 'core.js');
const { aguaMeshes, puddleBarroCanvas } = require(path + 'agua.js');
function conDoc(fn) { const prev = [globalThis.document, globalThis.TEX]; let last = null, first = null;
  globalThis.document = { getElementById: id => (id === 'agua_clima' ? { value: 'humedo' } : null), createElement: () => ({ getContext: () => ({ createImageData: (w, h) => (last = { data: new Uint8ClampedArray(w * h * 4) }, first = first || last, last), putImageData() {} }) }) };
  globalThis.TEX = { puddle: {} }; try { return [fn(), first, last]; } finally { [globalThis.document, globalThis.TEX] = prev; } }

test('textura del agua del barro: orilla oscura, centro claro, marrón', () => {
  const [, im, mp] = conDoc(() => puddleBarroCanvas()), d = im.data, W = 256; let orilla = 0, centro = 0, n = 0;
  for (let y = 0; y < W; y += 4) { const L = x => { const o = (y * W + x) * 4; return (d[o] + d[o + 1] + d[o + 2]) / 3; }; orilla += (L(1) + L(W - 2)) / 2; centro += L(W / 2); n++;
    const o = (y * W + W / 2) * 4; assert.ok(d[o] > d[o + 1] && d[o + 1] > d[o + 2], 'el centro sigue siendo marrón (R > G > B)'); }
  orilla /= n; centro /= n;
  const B = x => mp.data[(128 * W + x) * 4 + 2]; assert.ok(B(W / 2) > B(1) + 120, `reflejo centro ${B(W / 2)} vs orilla ${B(1)}`); // test332: txMaps
  assert.ok(orilla < 45, `orilla ${orilla.toFixed(1)}`); assert.ok(centro > orilla + 20 /* 13/12 test362: agua más oscura (AC ×2) */, `centro ${centro.toFixed(1)} vs orilla ${orilla.toFixed(1)}`);
});

test('malla del agua del barro: U = 0 / 1 en las orillas, V en metros a lo largo', () => {
  const PTS = []; for (let d = 0; d <= 600; d += 50) PTS.push([d, 30 * Math.sin(d / 150)]);
  const reliefAt = (d, s) => { let z = 0.01 * Math.sin(d * 0.9) * Math.cos(s * 2); if (RODADAS.current) z += RODADAS.current.dz(d, s, true); return z; };
  const r = Core.buildRoute({ pts: PTS, closed: false, width: 7, hSmooth: 0, height: x => 100 + 0.01 * x, ditch: 'both', procAccess: false, reliefAt,
    surfaceAt: d => (d >= 200 && d < 320 ? 'MUD' : 'GRAVEL'), rodadas: { on: true, seed: 10, trafico: 1, sep: 1.5, secundarias: null, dispersion: 1, ancho: 0.2, filas: 4, humClima: 0 } });
  const [out] = conDoc(() => aguaMeshes({}, r)), M = out.filter(x => x.name === 'OBJECTS_AGUA_BARRO'); assert.ok(M.length);
  for (const m of M) { assert.equal(m.uv.length, m.v.length);
    for (const uv of m.uv) { assert.ok(uv[0] === 0 || uv[0] === 1, `u ${uv[0]}`); assert.ok(uv[1] > 200 / 3 - 1 && uv[1] < 322 / 3 + 1, `v ${uv[1]}`); } }
});
