// 12/12 NIEVE: huellas de neumáticos en nieve (atlas RODADAS.nieveAtlas, calco fade_rodada_nieve).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = __dirname + '/../src/';
const R = require(path + 'rodadas.js');
globalThis.RODADAS = R;
const Core = require(path + 'core.js');

const A = R.nieveAtlas(512, 2048, 64);
const px = (col, x, y) => { const o = (y * A.W + col * A.CW + x) * 4; return [A.data[o], A.data[o + 1], A.data[o + 2], A.data[o + 3] / 255]; };
// luminancia vista sobre la nieve de base (~132) con mezcla real
const lumOver = (col, x, y) => { const [r, g, b, a] = px(col, x, y); return 132 * (1 - a) + (0.3 * r + 0.59 * g + 0.11 * b) * a; };
const sd = arr => { const m = arr.reduce((s, v) => s + v, 0) / arr.length; return Math.sqrt(arr.reduce((s, v) => s + (v - m) ** 2, 0) / arr.length); };

test('el perfil nieve sigue usando su material fade_rodada_nieve (SNOW y POWDER)', () => {
  assert.equal(R.PERFIL.nieve.mat, 'fade_rodada_nieve');
  assert.equal(R.perfilDeClave('SNOW', 0), 'nieve'); assert.equal(R.perfilDeClave('POWDER', 0.9), 'nieve');
  const PTS = []; for (let d = 0; d <= 300; d += 20) PTS.push([d, 0]);
  const r = Core.buildRoute({ pts: PTS, closed: false, width: 7, hSmooth: 0, height: () => 100, ditch: 'both', procAccess: false, reliefAt: () => 0, surfaceAt: () => 'SNOW',
    rodadas: { on: true, seed: 10, trafico: 1, sep: 1.5, secundarias: null, dispersion: 1, ancho: 0.2, filas: 4, humClima: 0 } });
  const D = r.meshes.filter(m => /^DECAL_.*RODADA/.test(m.name));
  assert.ok(D.length > 0); assert.deepEqual([...new Set(D.map(m => m.mat))], ['fade_rodada_nieve']);
});

test('atlas: medidas y alfa acotado (mezcla real, sin macizos)', () => {
  assert.equal(A.data.length, 512 * 2048 * 4);
  let amax = 0; for (let i = 3; i < A.data.length; i += 4) amax = Math.max(amax, A.data[i]);
  assert.ok(amax > 0.4 * 255 && amax <= 0.86 * 255, `alfa máx ${amax}`);
  // el centro entre huellas no existe en el atlas; los bordes de la columna (afuera de los grumos) quedan casi sin alfa
  let edge = 0, n = 0; for (let y = 0; y < A.H; y += 4) { edge += px(7, 0, y)[3] + px(7, 63, y)[3]; n += 2; }
  assert.ok(edge / n < 0.2, `alfa medio en los bordes ${(edge / n).toFixed(3)}`);
});

test('la huella no es uniforme: la luminancia del surco varía a lo largo', () => {
  for (const col of [7, 3]) { const L = [];
    for (let y = 0; y < A.H; y += 4) { let s = 0; for (let x = 26; x < 38; x++) s += lumOver(col, x, y); L.push(s / 12); }
    // escala de tramo (promedios de ~0,3 m) para que no cuente solo el grano fino
    const B = []; for (let i = 0; i + 25 <= L.length; i += 25) B.push(L.slice(i, i + 25).reduce((a, b) => a + b, 0) / 25);
    // relativo al oscurecimiento medio (las secundarias son más tenues a propósito) y absoluto en la principal
    const dk = 132 - L.reduce((a, b) => a + b, 0) / L.length;
    assert.ok(dk > 0.5, `col ${col}: la huella oscurece ${dk.toFixed(2)}`);
    assert.ok(sd(L) / dk > 0.12, `col ${col}: desvío por fila ${sd(L).toFixed(2)} / ${dk.toFixed(2)}`);
    assert.ok(sd(B) / dk > 0.09, `col ${col}: desvío por tramo ${sd(B).toFixed(2)} / ${dk.toFixed(2)}`);
    if (col === 7) assert.ok(sd(L) > 1.2, `col 7: desvío absoluto ${sd(L).toFixed(2)}`); }
});

test('borde irregular: el límite del surco compactado cambia de posición a lo largo (y no es una escalera regular)', () => {
  const col = 7, E = [];
  for (let y = 0; y < A.H; y += 2) { let x = 31; while (x > 0 && px(col, x, y)[3] > 0.25 && Math.abs(lumOver(col, x, y) - lumOver(col, 31, y)) < 12) x--; E.push(x); }
  const s = sd(E), d1 = E.slice(1).map((v, i) => Math.abs(v - E[i]));
  assert.ok(s > 1.2, `desvío del borde ${s.toFixed(2)} px`);
  assert.ok(new Set(E).size >= 6, `posiciones distintas del borde: ${new Set(E).size}`);
  assert.ok(d1.reduce((a, b) => a + b, 0) / d1.length < 3, 'sin saltos bruscos fila a fila');
});

test('columna 0 (frenada) = columna 7 + hielo expuesto: oscurece apenas en pocos lugares', () => {
  let dif = 0, n = 0, darker = 0;
  for (let y = 0; y < A.H; y += 2) for (let x = 0; x < 64; x++) { const a = lumOver(0, x, y), b = lumOver(7, x, y); n++; if (Math.abs(a - b) > 0.5) dif++; if (a < b - 8) darker++; }
  assert.ok(dif > 0, 'tiene hielo'); assert.ok(darker / n < 0.08, `fracción con hielo ${(darker / n).toFixed(3)}`);
});

test('determinista y periódico a lo largo (sin costura en v)', () => {
  const B = R.nieveAtlas(512, 2048, 64); assert.ok(Buffer.from(A.data.buffer).equals(Buffer.from(B.data.buffer)));
  for (const col of [3, 7]) { let d = 0; for (let x = 0; x < 64; x++) d += Math.abs(lumOver(col, x, 0) - lumOver(col, x, A.H - 1)); assert.ok(d / 64 < 6, `costura col ${col}: ${(d / 64).toFixed(2)}`); }
});

test('frenada: la principal en zona BZ usa la columna 0, sin superponer tramos', () => {
  const PTS = []; for (let d = 0; d <= 300; d += 20) PTS.push([d, 0]);
  for (let a = 1; a <= 12; a++) { const t = -Math.PI / 2 + Math.PI * a / 12; PTS.push([300 + 30 * Math.cos(t), 30 + 30 * Math.sin(t)]); }
  for (let d = 280; d >= 0; d -= 20) PTS.push([d, 60]);
  const mk = () => Core.buildRoute({ pts: PTS, closed: false, width: 7, hSmooth: 0, height: () => 100, ditch: 'both', procAccess: false, reliefAt: () => 0, surfaceAt: () => 'SNOW',
    rodadas: { on: true, seed: 10, trafico: 1, sep: 1.5, secundarias: null, dispersion: 1, ancho: 0.2, filas: 4, humClima: 0 } }).meshes.filter(m => m.mat === 'fade_rodada_nieve');
  const D = mk(), H = D.filter(m => m.nieveHielo);
  assert.ok(H.length > 0, 'hay tramos con hielo en la frenada');
  for (const m of H) for (const [u] of m.uv) assert.ok(u >= -1e-9 && u <= 1 / 8 + 1e-9, `u ${u}`);
  for (const m of D) for (const v of m.v) assert.ok(v.every(Number.isFinite));
  const D2 = mk(); assert.equal(JSON.stringify(D.map(m => [m.name, m.v, m.uv, m.f])), JSON.stringify(D2.map(m => [m.name, m.v, m.uv, m.f])));
});
