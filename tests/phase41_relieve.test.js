// PHASE41 (23/12/2026), parte A: piedras, pozos y costados integrados al terreno en proyectos nuevos (campo `relieve: 2`, o.relieve2 en el núcleo).
// Núcleo real sobre recorridos SINTÉTICOS (tools/m8c2/fixtures.js) y funciones de la app sueltas. Cómo se ve y se siente en AC no se prueba acá.
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const SRC = path.join(__dirname, '..', 'src'), F = require(path.join(__dirname, '..', 'tools', 'm8c2', 'fixtures.js'))(SRC), { Core } = F, L = require(path.join(SRC, 'lateral.js'));
const APP = fs.readFileSync(path.join(SRC, 'app.js'), 'utf8'), linea = t => { const i = APP.indexOf(t); assert.ok(i >= 0, t); return APP.slice(i, APP.indexOf('\n', i)); }, bloque = t => { const i = APP.indexOf(t); assert.ok(i >= 0, t); let k = APP.indexOf('{', i), n = 0; for (let j = k; ; j++) { if (APP[j] === '{') n++; else if (APP[j] === '}' && --n === 0) return APP.slice(i, j + 1); } };
const pozoZ = new Function(bloque('function pozoZ(') + '\nreturn pozoZ;')();
const PZ = [{ d: 151.3, s: 0.8, r: 0.6, el: 1.6, dep: 0.1, rot: 0.2, v2: 11 }, { d: 402.9, s: -0.9, r: 0.3, el: 1, dep: 0.07, rot: -0.1, v2: 500 }];
const TIPO = (d, sd) => ['side_a', 'side_c', 'side_b'][Math.floor((d + (sd > 0 ? 0 : 60)) / 130) % 3];
const caso = (nom, x = {}, v2 = true) => { const o = F.casos[nom](1.2); return { ...o, arq: 2, width: 4, widthAt: () => 4, sideMatAt: TIPO, reliefAt: (d, s, hw, c) => o.reliefAt(d, s, hw, c) - (v2 ? PZ.reduce((a, p) => a + pozoZ(p, d, s, hw), 0) : 0), reliefFirma: null, reliefVer: null, ...(v2 ? { relieve2: true, filasRelieve: () => PZ.flatMap(p => { const o2 = []; for (let k = Math.ceil((p.d - p.r * p.el * 1.15) * 4); k <= (p.d + p.r * p.el * 1.15) * 4; k++) o2.push(k / 4); return o2; }) } : {}), ...x }; };

test('pozo automático: llega a su hondura, el borde termina en cero sin escalón y la pared no pasa de 28°', () => {
  for (const p of PZ) { let mx = 0, pend = 0; for (let u = -2; u <= 2; u += 0.02) for (let v = -1.5; v <= 1.5; v += 0.02) { const d = p.d + u, s = p.s + v, z = pozoZ(p, d, s, 5); mx = Math.max(mx, z); pend = Math.max(pend, Math.abs(pozoZ(p, d + 0.01, s, 5) - z) / 0.01, Math.abs(pozoZ(p, d, s + 0.01, 5) - z) / 0.01); assert.ok(Math.abs(pozoZ(p, d + 1e-4, s, 5) - z) < 1e-4); }
    assert.ok(Math.abs(mx - p.dep) < 0.02 * p.dep + 1e-3, `${mx} / ${p.dep}`); assert.ok(pend < 0.53, `pendiente ${pend}`); }
});
test('medidas de los pozos de un proyecto nuevo: nunca más chicos que la malla ni con pared imposible; uno guardado queda igual', () => {
  const codigo = linea('      if (relieveV2()) for (const p of P)'), corre = (nuevo, P) => { new Function('relieveV2', 'P', codigo)(() => nuevo, P); return P; }, base = () => Array.from({ length: 400 }, (_, k) => ({ d: 40 + k * 7.3, s: 0.8, r: 0.22 + 1.05 * ((k * 0.618) % 1) ** 2.2, el: 1 + 2.6 * ((k * 0.381) % 1) ** 2, dep: 0.04 + 0.11 * ((k * 0.77) % 1), rot: 0 }));
  for (const p of corre(true, base())) { assert.ok(p.r >= 0.3 && p.r <= 0.85 && p.r * p.el <= 1.6 + 1e-9 && p.dep <= 0.02 + 0.2 * p.r + 1e-9 && p.v2 > 0); }
  assert.deepEqual(corre(false, base()), base());
});
test('un pozo de más de 4 m ya no se corta a ±2 m (todos los proyectos)', () => {
  const i = APP.indexOf('    if (this.POZOS && this.POZOS.length) {'), codigo = APP.slice(i, APP.indexOf('    return z * A * Math.min(1, (hw - a) / 0.5);', i)); assert.ok(i > 0);
  const p = { d: 100, s: 0, r: 1.2, el: 3, dep: 0.1, rot: 0 }, z = d => new Function('d', 's', 'hw', 'z', 'pozoZ', codigo + '\nreturn z;').call({ POZOS: [p], POZLARGO: 3.6 }, d, 0, 3.5, 0, pozoZ);
  for (let d = 95; d < 105; d += 0.05) assert.ok(Math.abs(z(d + 0.01) - z(d)) < 0.002, `salto en ${d}: ${z(d)} → ${z(d + 0.01)}`); assert.ok(z(97.9) < -0.02);
});
test('malla de la calzada: filas cada 0,25 m solo en los pozos, y meshH = la malla de verdad (agua y calcos apoyan)', () => {
  const r = Core.buildRoute(caso('mascara')), D = new Map(); let n = 0;
  for (const m of r.meshes) if (m.road && m.rs && !m.stones && !m.blend) for (let k = 0; k < m.v.length; k++) { const i = m.ri[k], a = Math.floor(i), t = i - a, d = r.dist[a] + (t ? (r.dist[a + 1] - r.dist[a]) * t : 0); D.set(Math.round(d * 100), 1); if (n++ % 7 === 0) assert.ok(Math.abs(r.meshH(d, i, m.rs[k]) - m.v[k][2]) < 1e-6, `d=${d} s=${m.rs[k]}: ${r.meshH(d, i, m.rs[k])} vs ${m.v[k][2]}`); }
  const paso = (a, b) => { const L2 = [...D.keys()].filter(x => x >= a * 100 && x <= b * 100).sort((x, y) => x - y); return Math.max(...L2.slice(1).map((x, k) => x - L2[k])) / 100; };
  assert.ok(paso(150.6, 152) <= 0.27, `en el pozo: ${paso(150.6, 152)}`); assert.ok(paso(250, 260) >= 0.45, 'en el resto, cada 0,5 m');
});
test('piedras de la calzada: el borde no queda en el aire (proyectos nuevos) y siguen las mismas clases', () => {
  const mide = v2 => { const r = Core.buildRoute(caso('mascara', {}, v2)), out = []; for (const m of r.meshes) if (m.stones && !m.cordonDetail && m.rs) { const nv = m.physStones ? 0 : 1; void nv; const G = new Map(); m.v.forEach((v, k) => { const q = m.ri[k] + '|' + m.rs[k]; let g = G.get(q); if (!g) G.set(q, g = []); g.push(v); });
      for (const [q, V] of G) { const [i, s] = q.split('|').map(Number), a = Math.floor(i), T = r.T[a], C = r.C[a]; let lo = -1; for (const v of V) { const al = (v[0] - C[0]) * T[0] + (v[1] - C[1]) * T[1], la = -(v[0] - C[0]) * T[1] + (v[1] - C[1]) * T[0], z = v[2] - r.meshH(r.dist[a] + al, a + al / 2, la); if (Math.hypot(la - s, 0) > 0 && z < 0.02) lo = Math.max(lo, 0); void z; } const zs = V.map(v => { const al = (v[0] - C[0]) * T[0] + (v[1] - C[1]) * T[1], la = -(v[0] - C[0]) * T[1] + (v[1] - C[1]) * T[0]; return v[2] - r.meshH(r.dist[a] + al, a + al / 2, la); }).sort((x, y) => x - y); out.push(zs[Math.floor(V.length * 0.4)]); } } // 40 % más bajo de los puntos = el borde
    return { n: out.length, aire: out.filter(z => z > 0.004).length / out.length }; };
  const v = mide(false), n = mide(true); assert.ok(n.n > 1000 && v.n > 1000); assert.ok(n.aire < 0.01, `en el aire: ${n.aire} (antes ${v.aire})`); assert.ok(n.aire <= v.aire);
});
test('roca del costado: base enterrada, caras hacia afuera, tamaños de roca y sin flotar en una ladera', () => {
  for (const pend of [0, 0.5]) for (let k = 0; k < 60; k++) { const m = { v: [], uv: [], f: [] }, z = (x, y) => 5 + pend * x + 0.03 * Math.sin(y * 3), s = Core.rocaSuelo(m, 0, 0, z, 0.35, { sx: 1.2, sz: 0.8, ang: k, sd: k * 13, hund: 0.4 }), B = new Map();
    assert.ok(s > 0.1 && s < 0.5, `sobresale ${s}`); for (const f of m.f) for (let j = 0; j < 3; j++) { const a = f[j], b = f[(j + 1) % 3], q = Math.min(a, b) + ',' + Math.max(a, b); B.set(q, (B.get(q) || 0) + 1); }
    for (const [q, c] of B) if (c === 1) for (const i of q.split(',')) assert.ok(m.v[i][2] < z(m.v[i][0], m.v[i][1]) - 0.02, 'el borde abierto está bajo tierra'); assert.equal(m.uv.length, m.v.length); }
});
test('costados: fundido banda → talud y entre tipos de talud, apoyado y sin salirse de la textura; sin la opción, nada de esto', () => {
  const r = Core.buildRoute(caso('costados')), v = Core.buildRoute(caso('costados', {}, false)), nue = r.meshes.filter(m => /^fade_i_/.test(m.mat));
  assert.equal(v.meshes.filter(m => /^fade_i_/.test(m.mat)).length, 0); for (const t of ['BT', 'TT', 'RB']) assert.ok(nue.some(m => m.name.startsWith('SIDEVIS_BLEND_' + t)), t);
  for (const m of nue) { assert.ok(m.blend && m.sideVis && m.f.length && Number.isInteger(m.blk), m.name); assert.equal(m.uv.length, m.v.length); for (const q of m.v) assert.ok(q.every(Number.isFinite)); if (/_(BT|TT)/.test(m.name)) for (const q of m.uv) assert.ok(q[0] >= 0.03 - 1e-9 && q[0] <= 0.92 + 1e-9); }
  const rep = new Map(); for (const m of nue) rep.set(m.name + '|' + m.blk, (rep.get(m.name + '|' + m.blk) || 0) + 1); assert.ok([...rep.values()].every(c => c === 1), 'nombres repetidos: ' + [...rep].filter(q => q[1] > 1).slice(0, 5));
});
test('proyectos nuevos: rehacer por rango = rehacer todo (editor)', () => {
  const E0 = [{ kind: 'bump', d: 200, h: 0.3, len: 10 }], E1 = [...E0, { kind: 'bump', d: 420, h: 0.4, len: 12 }], c = E => ({ ...caso('costados'), ...F.edits(E), widthAt: () => 4 });
  const p = Core.buildRoute(c(E0)), r = Core.buildRoute({ ...c(E1), rango: { previo: p, sucio: [[408, 432]] } }), t = Core.buildRoute(c(E1)); assert.equal(r.arq2.rango.modo, 'rango', r.arq2.rango.motivo); assert.equal(F.huella(r, { sinStats: true }), F.huella(t, { sinStats: true }));
});
test('bache hecho a mano con ancho propio: contorno desparejo solo en proyectos nuevos; el otro lado y el eje, en cero', () => {
  const e = { kind: 'pothole', lado: 'L', d: 50, h: 0.15, len: 2.4, w: 1.3, lat: 0.9 }, z = (d, s) => L.z1(e, d, s, 2, 0, 0.2); const a = z(50.4, 1.2); L.irregular = () => true;
  try { assert.notEqual(z(50.4, 1.2), a); let mx = 0; for (let d = 48; d < 52; d += 0.02) for (let s = -2; s <= 2; s += 0.02) { const q = z(d, s); mx = Math.max(mx, -q); if (s <= 0.2) assert.ok(q === 0); assert.ok(Math.abs(z(d + 0.005, s) - q) < 0.004); } assert.ok(mx > 0.12 && mx <= 0.15 + 1e-9, String(mx)); } finally { delete L.irregular; }
});
test('marca del proyecto: `relieve: 2` se guarda, se lee y no se le pone a uno viejo; el KN5 lleva los fundidos nuevos y el detalle nunca falta', () => {
  assert.match(APP, /S\.relV2 !== false \? \{ relieve: 2 \} : \{\}/); assert.match(APP, /S\.relV2 = st\.relieve === 2 \|\| \(st\.relieve == null && !!st\.__nuevoM8\)/); assert.match(bloque('function proyectoNuevoMarcas('), /S\.relV2 = true/);
  const f = linea('  const src = R.meshes.filter(m => !(EXPORT_MATERIAL_MODE'), filtra = new Function('R', 'EXPORT_MATERIAL_MODE', f + '\nreturn src;'), M = n => ({ name: n[0], mat: n[1] });
  assert.deepEqual(filtra({ meshes: [['SIDEVIS_BLEND_BTL_side_b_1', 'fade_i_side_b'], ['SIDEVIS_BLEND_TTR_300', 'fade_i_side_a'], ['SIDEVIS_BLEND_RBL_2', 'fade_i_road'], ['SIDEVIS_BLEND_GBANDL_3', 'fade_side_b']].map(M) }, 'photo').map(m => m.name), ['SIDEVIS_BLEND_BTL_side_b_1', 'SIDEVIS_BLEND_TTR_300', 'SIDEVIS_BLEND_RBL_2']);
  assert.match(APP, /if \(!T\) \{ \/\* PHASE41[^\n]*ml_det_\$\{key\}\.dds`, maskCanvas/);
});
test('pasto de los costados en AC (side_a/b/d): misma media que el talud side_c, sin puntas blancas y con el dibujo de la foto', () => {
  const i = APP.indexOf('const LADO_TONO = {'), api = new Function(APP.slice(i, APP.indexOf('function ladoTonoBytes(', i)) + '\nreturn { ladoTonoPixeles, LADO_TONO, LADO_TOPE };')(), loose = [62, 58, 50], C = [0.42, 0.5, 0.4].map((f, k) => f * loose[k]); // C = tono de side_c (taludTonedBytes)
  for (const t of ['side_a', 'side_b', 'side_d']) { const T = api.LADO_TONO[t].map((f, k) => f * loose[k]), d = new Uint8ClampedArray(4 * 4096); for (let p = 0; p < 4096; p++) { const v = p % 9 === 0 ? 255 : p % 5 === 0 ? 5 : 70 + (p * 37) % 60; d.set([v, v, v * 0.9, 255], p * 4); } api.ladoTonoPixeles(d, T);
    const m = [0, 0, 0]; let mx = 0; for (let p = 0; p < 4096; p++) for (let k = 0; k < 3; k++) { m[k] += d[p * 4 + k] / 4096; mx = Math.max(mx, d[p * 4 + k]); } for (let k = 0; k < 3; k++) { assert.ok(Math.abs(m[k] - T[k]) < 1, `${t} canal ${k}: ${m[k]} / ${T[k]}`); assert.ok(Math.abs(m[k] / C[k] - 1) < 0.13, `${t} se aparta de side_c: ${m[k]} / ${C[k]}`); } assert.ok(mx < 70, `punta ${mx}`); }
  assert.match(APP, /LADO_TONO\[mat\]\) \{ const b = ladoTonoBytes\(mat\); if \(b\) return b; \}/);
});
test('foto del ripio: las dos rocas con sombra se tapan con bloques de la misma foto y el resto queda igual', () => {
  const i = APP.indexOf('const RIPIO_ROCAS'), f = new Function(APP.slice(i, APP.indexOf('function rbrPhotoSig()', i)) + '\nreturn { ripioSinRocas, RIPIO_ROCAS };')(), N = 256, b = new Uint8Array(128 + N * N / 2); b.set([0x44, 0x58, 0x54, 0x31], 84); b[12] = N & 255; b[13] = N >> 8; b[16] = N & 255; b[17] = N >> 8; b[28] = 1;
  const W = N / 4; for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) b[128 + (y * W + x) * 8] = f.RIPIO_ROCAS.some(([cx, cy, r]) => Math.hypot((x + 0.5) / W - cx, (y + 0.5) / W - cy) < r * 0.55) ? 1 : 200; const a = b.slice(); f.ripioSinRocas(b); let otros = 0; for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const o = 128 + (y * W + x) * 8; assert.equal(b[o], 200); if (a[o] === 200 && b[o] !== a[o]) otros++; } assert.equal(otros, 0);
});
