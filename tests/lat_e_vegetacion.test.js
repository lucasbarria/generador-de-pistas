// LAT-E T5 (16/12/2026): vegetación del costado en racimos (matasCostado, src/app.js) + GrassFX del talud (cspExtConfig, src/entorno.js).
// Corre el código REAL (extraído del fuente) sobre el recorrido SINTÉTICO de tests/m5_ventana_i5 con bandas y talud fino de LAT-C
// (res.taludAt). Lo que se ve en Assetto Corsa (GrassFX, overdraw, popping) NO se prueba acá.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
global.window = global.window || {};
const Core = require(path.join(__dirname, '..', 'src', 'core.js'));
const PHYS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'parametros_fisicos.json'), 'utf8'));
const APP = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
const ENT = fs.readFileSync(path.join(__dirname, '..', 'src', 'entorno.js'), 'utf8');

function bloque(TXT, cabeza) { // desde `cabeza` hasta la llave que cierra la primera abierta
  const i0 = TXT.indexOf(cabeza); if (i0 < 0) throw new Error('no está ' + cabeza);
  let i = TXT.indexOf('{', i0), d = 0;
  for (let j = i; j < TXT.length; j++) { const c = TXT[j]; if (c === '{') d++; else if (c === '}' && --d === 0) return TXT.slice(i0, j + 1); }
  throw new Error('sin cierre ' + cabeza);
}
const linea = (TXT, cabeza) => { const i = TXT.indexOf(cabeza); if (i < 0) throw new Error('no está ' + cabeza); return TXT.slice(i, TXT.indexOf('\n', i)); };
const BASE = [bloque(APP, 'function hashU('), linea(APP, 'const vn2 = '), linea(APP, 'const MATAS_LOD = '), linea(APP, 'const MATA_CALCO = '), bloque(APP, 'function matasCostado('), bloque(APP, 'const SIDECAT = {') + ';'].join('\n');
const L = new Function('RELIEF', 'S', '$', 'Core', BASE + '\nreturn { hashU, vn2, MATAS_LOD, matasCostado, SIDECAT };')({}, {}, () => null, Core);

// recorrido SINTÉTICO (no es geografía real), con bandas visuales (sideVis) → talud fino y taludAt de LAT-C
const h = (x, y) => 3 * Math.sin(x / 170) + 2 * Math.cos(y / 130) + 0.002 * x;
const ruta = largo => { const pts = []; for (let d = 0; d <= largo; d += 20) pts.push([d, 300 * Math.sin(d / 400)]);
  return Core.buildRoute({ pts, closed: false, width: 7, hSmooth: 40, height: h, ditch: 'auto', procAccess: false, bordes: { ...PHYS.costados.bordes_rio_grande, seed: 3 }, tal: { ...PHYS.costados.taludes, k: 1 }, surfaceAt: () => 'GRAVEL', sideVis: true }); };
let _res = null; const RES = () => _res || (_res = ruta(2400));

// el armado de P del generador (src/app.js, bloque de matas), ejecutado tal cual con dobles de prueba de lo que es del navegador
const GEN = (() => { const i = APP.indexOf('    const tuftCap = Math.round(260000'), j = APP.indexOf('TEX.fade_mata = makeMataSueloTex();', i);
  assert.ok(i > 0 && j > i, 'bloque de matas en el generador'); return APP.slice(i, j + 'TEX.fade_mata = makeMataSueloTex();'.length); })();
const generador = new Function('matasCostado', 'SIDECAT', 'LARGO', 'SEG_AT', 'TUFT_N', 'TEX', 'makeMataSueloTex', 'memGenPaso', 'tick', 'hT', 'sideH', 'SAL', 'pisada', 'res',
  'return (async () => {\n' + GEN + '\nreturn { matas, used, cnt, MC };\n})();');
const sideHDe = res => (i, sd, e) => { const P = res.SP && res.SP[i] && res.SP[i][sd > 0 ? 0 : 1]; if (!P) return null; const q = P.pts;
  for (let k = 1; k < q.length; k++) if (e <= q[k][0]) { const u = (e - q[k - 1][0]) / Math.max(1e-6, q[k][0] - q[k - 1][0]); return q[k - 1][1] + (q[k][1] - q[k - 1][1]) * u; } return null; };
async function generar(res, { tuft = 1, perfil = 'maxima', seg = () => null } = {}) {
  const TEX = {};
  const out = await generador(L.matasCostado, L.SIDECAT, { tuft, perfil, km: res.total / 1000 }, seg, 8, TEX, () => ({ fake: 'fade_mata' }), () => 0, async () => 0, () => null, sideHDe(res), [], null, res);
  return Object.assign(out, { TEX });
}
// P directo (para registrar cada mata); mismo armado que el generador
const opciones = (res, f = 1, registro = null) => ({
  at: (i, sd, d, e) => res.taludAt(d, e, sd), tipo: (d, sd) => { const key = L.SIDECAT.typeAt(d, sd); return { key, tuft: L.SIDECAT.TYPES[key].tuft, slots: key === 'side_c' ? [2, 5, 7, 4] : [0, 1, 2, 3, 4, 5, 6, 7] }; },
  seg: () => null, salta: () => false, pisada: null, cuneta: (i, sd) => sd > 0 ? res.DL[i] : res.DR[i], f, cap: Infinity, tuftN: 8, registro });
const correr = (res, P, trozo = 256) => { const mc = L.matasCostado(res, P); for (let i = 0; i < res.n; i += trozo) mc.paso(i, i + trozo); return { mallas: mc.fin(), st: mc.st }; };
const firma = m => crypto.createHash('sha256').update(JSON.stringify([m.name, m.mat, m.v, m.uv, m.f, m.n || null, m.lod || null])).digest('hex');
const matasCuad = m => { const Q = []; for (let b = 0; b < m.v.length; b += 4) Q.push(m.v.slice(b, b + 4)); return Q; }; // tarjetas de 4 vértices

let _base = null; const BASEGEN = async () => _base || (_base = await generar(RES()));

test('LAT-E: el generador arma grupos de 50/100 m (matas chicas, grandes, calcos) con lodOut medido por el tamaño de la mata', async () => {
  const res = RES(), g = await BASEGEN(), km = res.total / 1000;
  assert.ok(g.cnt > 20000, `matas: ${g.cnt}`);
  assert.deepEqual(Object.keys(g.TEX), ['fade_mata'], 'la textura del calco se crea cuando hay calcos');
  const chicas = g.matas.filter(m => /^TREES_tufts_\d+$/.test(m.name)), grandes = g.matas.filter(m => /^TREES_tufts_A\d+$/.test(m.name)), suelo = g.matas.filter(m => /^TREES_tufts_suelo_[LR]\d+$/.test(m.name));
  assert.equal(chicas.length + grandes.length + suelo.length, g.matas.length, 'solo esos tres tipos de malla');
  assert.ok(chicas.length >= 2 * km * 10 * 0.8 && grandes.length > 5 && suelo.length > 10);
  for (const m of g.matas) {
    assert.equal(m.n.length, m.v.length); assert.equal(m.uv.length, m.v.length); assert.ok(m.f.every(f => f.every(i => i < m.v.length)));
    assert.ok(m.v.length < 65000, `${m.name}: ${m.v.length} vértices (una pieza)`);
    // grupo espacial: la malla cubre su tramo de 50 m (100 m las grandes) + el ancho de los dos costados
    let mn = [1e9, 1e9], mx = [-1e9, -1e9]; for (const v of m.v) for (let k = 0; k < 2; k++) { mn[k] = Math.min(mn[k], v[k]); mx[k] = Math.max(mx[k], v[k]); }
    assert.ok(Math.hypot(mx[0] - mn[0], mx[1] - mn[1]) < (/_A\d/.test(m.name) ? 150 : 95), `${m.name}: grupo de ${Math.round(Math.hypot(mx[0] - mn[0], mx[1] - mn[1]))} m`);
    if (m.mat === 'tuft') { // lodOut: la mata más alta del grupo mide ≤ MATAS_LOD.px (+ el sorteo de ±6 m) a esa distancia (1080 líneas, FOV 56°)
      const alto = Math.max(...matasCuad(m).map(q => Math.max(q[2][2], q[3][2]) - Math.min(q[0][2], q[1][2])));
      const px = L.MATAS_LOD.K * alto / m.lod[1];
      assert.ok(m.lod[0] === 0 && m.lod[1] >= L.MATAS_LOD.min && m.lod[1] <= L.MATAS_LOD.max + 6, `${m.name} lod ${m.lod}`);
      assert.ok(px <= L.MATAS_LOD.px * 1.25 || m.lod[1] >= L.MATAS_LOD.max, `${m.name}: ${px.toFixed(1)} px a ${m.lod[1]} m`);
    } else assert.equal(m.mat, 'fade_mata');
  }
  // los calcos se apagan antes que la malla fina del talud de LAT-C (que tiene el relieve sobre el que se apoyan): no flotan
  const talMin = Math.min(...res.meshes.filter(m => /^SIDEVIS_TALUD/.test(m.name)).map(m => m.lod[1]));
  assert.ok(Math.max(...suelo.map(m => m.lod[1])) < talMin, `calcos ≤ ${Math.max(...suelo.map(m => m.lod[1]))} m, talud fino ≥ ${talMin} m`);
  // LAT-D T8: cada grupo de calcos es de UN bloque de 40 m y un lado del talud fino, y se apaga antes que él SEA DONDE SEA la cámara
  // (AC mide al centro de la malla): lodOut(calco) + |centro calco − centro talud| ≤ lodOut(talud) para cada malla fina de ese bloque
  const centro = m => { const a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9]; for (const v of m.v) for (let k = 0; k < 3; k++) { a[k] = Math.min(a[k], v[k]); b[k] = Math.max(b[k], v[k]); } return a.map((x, k) => (x + b[k]) / 2); };
  let pares = 0;
  for (const c of suelo) { const [, ld, bq] = /_suelo_([LR])(\d+)$/.exec(c.name), finos = res.meshes.filter(m => new RegExp(`^SIDEVIS_TALUD_${ld}_${bq}(_|$)`).test(m.name) && m.v.length), Cc = centro(c);
    for (const f of finos) { const Cf = centro(f); pares++; assert.ok(c.lod[1] + Math.hypot(Cc[0] - Cf[0], Cc[1] - Cf[1], Cc[2] - Cf[2]) <= f.lod[1] + 1e-9, `${c.name} (${c.lod[1]} m) sobre ${f.name} (${f.lod[1]} m)`); } }
  assert.ok(pares > suelo.length * 0.8, `calcos con su talud fino: ${pares}`);
  // las chicas (la mayoría) también se apagan donde el talud fino todavía se ve (≤ 85 m)
  assert.ok(chicas.every(m => m.lod[1] <= 85), 'matas chicas con lodOut ≤ 85 m');
});

test('LAT-E: racimos de 2–5, tamaño según la altura sobre el canal, claros por un campo de ruido y nada en canal/cordón', () => {
  const res = RES(), R = [], r = correr(res, opciones(res, 1, R));
  // altura = la del talud visual de C (sin ruido propio)
  for (const m of R.filter((_, k) => k % 97 === 0)) assert.ok(Math.abs(m.h - res.taludAt(m.d, m.e, m.sd).h) < 1e-9, 'pie de la mata sobre taludAt.h');
  assert.equal(R.filter(m => m.zona === 'banda' && (m.sd > 0 ? res.DL : res.DR)[m.i] > 0.12).length, 0, 'ninguna mata en canal, cordón o franja con cuneta');
  // racimos
  // (LAT-ITER3: las matas bajas sueltas del pie del talud, pie: true, no son racimos)
  const rac = new Map(); for (const m of R) if (!m.pie) rac.set(m.racimo, (rac.get(m.racimo) || 0) + 1);
  const tam = [...rac.values()]; assert.ok(Math.max(...tam) <= 5); assert.ok(tam.filter(n => n >= 2).length > 0.8 * tam.length, 'casi todos los racimos tienen 2 o más');
  assert.equal(rac.size, r.st.racimos);
  // tamaño: más altas arriba (sobreCanal > 1 m) que junto al canal (< 0,4 m)
  const med = A => A.reduce((s, m) => s + m.sz, 0) / A.length, alto = R.filter(m => m.sobreCanal > 1), bajo = R.filter(m => m.sobreCanal != null && m.sobreCanal < 0.4);
  assert.ok(alto.length > 500 && bajo.length > 100 && med(alto) > 1.25 * med(bajo), `alto ${med(alto).toFixed(3)} m / bajo ${med(bajo).toFixed(3)} m`);
  // claros y manchones: celdas de 4 m × 2 m de la cara del talud (e 2–8 m): muchas vacías y otras muy cargadas (no uniforme)
  const C = new Map(); for (const m of R) if (m.e >= 2 && m.e < 8) { const k = m.sd + ':' + Math.floor(m.d / 4) + ':' + Math.floor(m.e / 2); C.set(k, (C.get(k) || 0) + 1); }
  let tot = 0, vac = 0; for (let d = 0; d < res.total - 4; d += 4) for (const sd of [1, -1]) for (let e = 2; e < 8; e += 2) { tot++; if (!C.get(sd + ':' + Math.floor(d / 4) + ':' + Math.floor(e / 2))) vac++; }
  const llenas = [...C.values()].sort((a, b) => a - b), p50 = llenas[llenas.length >> 1], p90 = llenas[Math.floor(llenas.length * 0.9)];
  assert.ok(vac / tot > 0.25 && vac / tot < 0.8, `celdas vacías ${(100 * vac / tot).toFixed(0)} %`);
  assert.ok(p90 >= 2 * p50, `densidad variable: mediana ${p50}, p90 ${p90}`);
  assert.ok(r.st.claros > 20 && r.st.calcos > r.st.claros, `claros ${r.st.claros}, calcos ${r.st.calcos}`);
});

test('LAT-E: normales de cúpula (no planas hacia arriba) y tarjetas con el pie hundido', async () => {
  const g = await BASEGEN(); let n = 0, inclinadas = 0, afuera = 0, base = 0;
  for (const m of g.matas) { if (m.mat !== 'tuft') continue;
    for (let b = 0; b < m.v.length; b += 4) { const Q = m.v.slice(b, b + 4), N = m.n.slice(b, b + 4);
      for (const q of N) { n++; assert.ok(Math.abs(Math.hypot(...q) - 1) < 1e-6 && q[2] > 0.15, 'normal unitaria hacia arriba (cúpula: a lo sumo ~80° de la vertical en el borde)'); if (Math.hypot(q[0], q[1]) > 0.1) inclinadas++; }
      // la normal de arriba apunta más hacia el cielo que la del pie (cúpula)
      if (N[3][2] >= N[0][2] - 1e-9 && N[2][2] >= N[1][2] - 1e-9) afuera++;
      if (Q[0][2] < Q[3][2] && Q[1][2] < Q[2][2]) base++; } }
  assert.ok(inclinadas > 0.9 * n, `${inclinadas} de ${n} normales inclinadas`);
  assert.ok(afuera > 0.9 * n / 4, `cúpula en ${afuera} de ${n / 4} tarjetas`); assert.equal(base, n / 4, 'pie abajo');
});

test('LAT-E: determinista y consistente con la ventana M5 (sector + halo = la generación completa, piezas iguales)', async () => {
  const res = RES(), a = correr(res, opciones(res)), b = correr(res, opciones(res), 37);
  assert.deepEqual(a.mallas.map(firma), b.mallas.map(firma), 'mismo resultado con otro troceo (no depende del orden de los pasos)');
  // una parte del recorrido: los grupos que caen enteros en esa parte son idénticos (nada depende de lo anterior)
  const i0 = res.dist.findIndex(d => d >= 1000), i1 = res.dist.findIndex(d => d >= 1600), mc = L.matasCostado(res, opciones(res)); mc.paso(i0, i1);
  const parte = new Map(mc.fin().map(m => [m.name, m])); let iguales = 0;
  for (const m of a.mallas) { const g = +m.name.replace(/^\D+/, ''), w = /_A\d/.test(m.name) ? 100 : /_suelo_/.test(m.name) ? 40 /* LAT-D T8: calcos por bloque del talud fino */ : 50; if (g * w < 1003 || (g + 1) * w > 1597) continue; assert.equal(firma(parte.get(m.name)), firma(m), m.name); iguales++; }
  assert.ok(iguales >= 15, `${iguales} grupos comparados`);
  // M5-I7 real (v7Recortar/kn5Piezas de src/app.js): cada sector guarda las mismas piezas que la generación completa
  const fuente = n => { const m = new RegExp('^function\\*? ' + n + '\\(', 'm').exec(APP); assert.ok(m, n); return bloque(APP.slice(m.index), m[0]); };
  const ini = APP.indexOf('const V7_HALO_M'), fin = APP.indexOf('// FASE3 §10 (15/12/2026, memoria de exportar)');
  const K = new Function('Core', ['let SPLIT_N = 0;', ...['splitMesh', 'chunkMesh', 'partVisMesh', 'kn5ChunkCount', 'kn5Piezas', 'kn5SumaUniones', 'kn5NormalesUnion', 'kn5NodeNames'].map(fuente),
    APP.slice(ini, fin), 'return { kn5ChunkCount, kn5Piezas, v7Recortar, v7Guarda };'].join('\n'))(Core);
  const json = JSON.stringify(a.mallas), plan = Core.planSectores(res.C, res.dist, { largo: 600 });
  const partir = src => { const nC = K.kn5ChunkCount(src), pos = { gi: 0, k: 0 }, todas = [], dueno = []; for (const m of K.kn5Piezas(src, null, nC, [], null, pos)) { todas.push(m); dueno.push(m.fuera && m.fuera.v ? -2 : plan.dePieza(m)); } return { todas, dueno }; };
  const full = partir(JSON.parse(json)); assert.ok(plan.n >= 4);
  for (let k = 0; k < plan.n; k++) { const src = JSON.parse(json), G = K.v7Guarda(Core.ventanaSector(res.C, res.dist, { largo: 600, k })); for (const m of src) K.v7Recortar(m, G);
    const ven = partir(src); assert.deepEqual(ven.todas.map(m => m.name), full.todas.map(m => m.name), `sector ${k + 1}: mismos nombres`); let nk = 0;
    full.todas.forEach((m, gi) => { if (full.dueno[gi] !== k) return; nk++; assert.equal(ven.dueno[gi], k, m.name); assert.equal(firma(ven.todas[gi]), firma(m), m.name); });
    assert.ok(nk > 5, `sector ${k + 1}: ${nk} piezas`);
    assert.ok(src.reduce((s, m) => s + m.v.length, 0) < 0.7 * a.mallas.reduce((s, m) => s + m.v.length, 0), 'el sector guarda menos'); }
});

test('LAT-E: perfil de peso — «optimizada» deja ~40 % de las matas; «equilibrada» y «máxima» idénticas (la densidad cercana no baja)', async () => {
  const P = new Function(APP.slice(APP.indexOf('const MAX_KM = 60, WARN_KM = 10;'), APP.indexOf('function kmCheck(km)')) + '\nreturn { largoSet };')();
  const res = RES(), fEq = P.largoSet(3, 'equilibrada').tuft, fMax = P.largoSet(3, 'maxima').tuft, fOpt = P.largoSet(3, 'optimizada').tuft;
  assert.equal(fEq, 1); assert.equal(fMax, 1); assert.equal(fOpt, 0.4);
  const max = await BASEGEN(), eq = await generar(res, { tuft: fEq, perfil: 'equilibrada' }), opt = await generar(res, { tuft: fOpt, perfil: 'optimizada' });
  assert.deepEqual(eq.matas.map(firma), max.matas.map(firma), 'equilibrada = máxima');
  const q = opt.cnt / max.cnt; assert.ok(q > 0.32 && q < 0.48, `optimizada: ${(100 * q).toFixed(1)} % de las matas`);
  // cerca del camino (talud a < 8 m) la proporción es la misma: el perfil no vacía el costado cercano antes que el lejano
  const R1 = [], R4 = []; correr(res, opciones(res, 1, R1)); correr(res, opciones(res, 0.4, R4));
  const cerca = R => R.filter(m => m.e < 8).length; assert.ok(cerca(R4) / cerca(R1) > 0.32, 'cercanas en optimizada');
  // tramo a mano (SEG_AT) sin pasto: no hay matas ahí
  const sin = await generar(res, { seg: (d) => d > 500 && d < 900 ? { pasto: 'no' } : null }), R = [];
  assert.ok(sin.cnt < max.cnt); const zona = sin.matas.filter(m => m.mat === 'tuft').flatMap(m => m.v).filter(v => { const k = res.C.reduce((b, c, i) => (c[0] - v[0]) ** 2 + (c[1] - v[1]) ** 2 < (res.C[b][0] - v[0]) ** 2 + (res.C[b][1] - v[1]) ** 2 ? i : b, 0); return res.dist[k] > 520 && res.dist[k] < 880; });
  assert.equal(zona.length, 0, 'sin matas en el tramo «sin pasto»'); void R;
});

test('LAT-E: cspExtConfig — fade_mata tapa el GrassFX (tierra expuesta) y el talud tiene su configuración con claves documentadas de CSP', () => {
  const cspExtConfig = new Function(bloque(ENT, 'function cspExtConfig(') + '\nreturn cspExtConfig;')();
  const ini = cspExtConfig({ meshes: ['grass', 'side_b', 'tc_1', 'tuft', 'fade_mata', 'sb_1', 'rs_1'].map(mat => ({ mat })) }), lin = ini.split(/\r\n/);
  assert.match(ini, /^OCCLUDING_MATERIALS_ALPHA = sb_\?, .*\bfade_mata\r?$/m);
  assert.match(ini, /^GRASS_MATERIALS = tc_\?, grass, side_b\r?$/m, 'GRASS_MATERIALS sin cambios');
  const sec = n => { const i = lin.indexOf('[' + n + ']'); assert.ok(i >= 0, n); const o = []; for (let j = i + 1; j < lin.length && !lin[j].startsWith('['); j++) if (/=/.test(lin[j]) && !lin[j].startsWith(';')) o.push(lin[j].split(' = ')); return Object.fromEntries(o); };
  const A = sec('GRASS_FX_CONFIGURATION_A'), J = sec('GRASS_FX_ADJUSTMENT_0'), B = sec('GRASS_FX');
  // solo claves que documenta CSP (Tracks – Grass FX): forma y máscara en la configuración; MATERIALS/MAP en el ajuste
  for (const k of Object.keys(A)) assert.match(k, /^(MASK_(MAIN_THRESHOLD|RED_THRESHOLD|MIN_LUMINANCE|MAX_LUMINANCE|BLUR)|SHAPE_(SIZE|TIDY|CUT|WIDTH))$/, k);
  assert.deepEqual(Object.keys(J).sort(), ['MAP', 'MATERIALS']);
  assert.equal(J.MATERIALS, 'grass, side_b'); assert.equal(J.MAP, 'A, 1');
  for (const k of ['MASK_MAIN_THRESHOLD', 'MASK_RED_THRESHOLD', 'MASK_MIN_LUMINANCE', 'MASK_MAX_LUMINANCE', 'MASK_BLUR']) assert.equal(A[k], B[k], 'misma máscara que la base: ' + k);
  assert.ok(+A.SHAPE_SIZE > +B.SHAPE_SIZE && +A.SHAPE_TIDY < +B.SHAPE_TIDY && +A.SHAPE_CUT < +B.SHAPE_CUT, 'talud: más alto, desprolijo, sin cortar');
  // sin talud (solo terreno) no se escribe la configuración; sin calcos, fade_mata no aparece
  const solo = cspExtConfig({ meshes: [{ mat: 'tc_1' }, { mat: 'rs_1' }] });
  assert.doesNotMatch(solo, /GRASS_FX_CONFIGURATION_A|GRASS_FX_ADJUSTMENT|fade_mata/);
});

test('LAT-E: sin bandas visuales (sideVis apagado) las matas siguen en la cara del talud', () => {
  const pts = []; for (let d = 0; d <= 1200; d += 20) pts.push([d, 300 * Math.sin(d / 400)]);
  const sin = Core.buildRoute({ pts, closed: false, width: 7, hSmooth: 40, height: h, ditch: 'auto', procAccess: false, bordes: { ...PHYS.costados.bordes_rio_grande, seed: 3 }, tal: { ...PHYS.costados.taludes, k: 1 }, surfaceAt: () => 'GRAVEL' });
  const con = ruta(1200), R0 = [], R1 = [], a = correr(sin, opciones(sin, 1, R0)), b = correr(con, opciones(con, 1, R1));
  assert.ok(a.st.n > 0.7 * b.st.n, `sin bandas ${a.st.n} matas, con bandas ${b.st.n}`);
  assert.ok(R0.filter(m => m.zona === 'cara' || m.zona === 'talud').length > 0.3 * R0.length, 'la mayoría en el talud');
});
