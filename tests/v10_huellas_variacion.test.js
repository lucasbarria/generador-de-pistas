// v10: dos huellas compactas (máscara + relieve + color) y variación determinista por zonas.
// Extrae el V10 real de src/app.js y comprueba sus contratos; no regenera ni exporta nada.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'src', 'app.js'), 'utf8');

function grabFn(src, name) {
  const i = src.indexOf('function ' + name + '(');
  assert.ok(i >= 0, 'falta ' + name);
  let d = 0, j = src.indexOf('{', i), q = null, esc = false;
  for (; j < src.length; j++) {
    const c = src[j];
    if (q) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (c === '{') d++; else if (c === '}' && --d === 0) return src.slice(i, j + 1);
  }
  throw new Error('función sin cierre: ' + name);
}
function grabV10(src) {
  const a = src.indexOf('const V10 = (() => {');
  assert.ok(a >= 0, 'falta V10');
  const b = src.indexOf('\n})();', a);
  assert.ok(b > a, 'V10 sin cierre');
  return src.slice(a, b + 6);
}
const v10src = grabV10(app);
const hashU = grabFn(app, 'hashU');
const vn2 = app.split(/\r?\n/).find(l => /^const vn2 = /.test(l));
assert.ok(vn2, 'falta vn2');

const RGMASK = {
  P: { semilla: 7 }, CV: { shift: 0.35 },
  cvAt(d) { return d >= 110 && d <= 130 ? { cut: 1, cs: -1 } : null; },
  at() { return { tc: 0.75, trk: 0 }; },
};
function makeV10(seed) {
  return new Function('RGMASK', 'RELIEF', `${hashU}\n${vn2}\n${v10src}\nreturn V10;`)(RGMASK, { SD: seed });
}
const V10 = makeV10(1);

test('V10.1: zonas de 30–300 m, transiciones de 5–20 m, cuatro variantes y semilla del proyecto', () => {
  const L = V10.zones(1200);
  assert.ok(L.length >= 4, 'deben aparecer varias zonas');
  for (const z of L) {
    assert.ok(z.d1 - z.d0 >= 30 - 1e-6 && z.d1 - z.d0 <= 300 + 1e-6, 'largo de zona');
    assert.ok(z.trans >= 5 - 1e-6 && z.trans <= 20 + 1e-6, 'transición de zona');
    assert.ok(Number.isInteger(z.v) && z.v >= 0 && z.v <= 3, 'variante 0..3');
  }
  assert.ok(new Set(L.map(z => z.v)).size >= 2, 'la semilla debe alternar variantes');
  assert.deepEqual(V10.zones(1200), L, 'misma semilla: mismas zonas');
  const otra = makeV10(2).zones(1200);
  assert.notDeepEqual(otra, L, 'otra semilla de desgaste cambia las zonas');
});

test('V10.2: transición ruidosa y modulación lenta de 10–50 m, todo acotado', () => {
  const z = V10.zones(1200)[0], antes = V10.at(z.d1 - z.trans, 0, 1200), medio = V10.at(z.d1, 0, 1200), despues = V10.at(z.d1 + z.trans, 0, 1200);
  assert.ok(antes.variant === z.v && despues.variant === V10.zones(1200)[1].v, 'la transición cruza de zona');
  assert.ok(medio.w > 0.1 && medio.w < 0.9, 'el cruce es gradual, no un escalón');
  assert.ok(Math.abs(despues.ox - antes.ox) < 0.25, 'el offset no salta en el borde');
  assert.notEqual(V10.at(0, 0, 1200).low, V10.at(12, 0, 1200).low, 'la modulación cambia en ~12 m');
  for (const d of [0, 37, 121, 540, 1199]) {
    const q = V10.at(d, 1.3, 1200);
    assert.ok(q.tone >= 0.82 && q.tone <= 1.18, 'tono acotado');
    assert.ok(q.low > 0.8 && q.low < 1.2, 'modulación acotada');
    assert.deepEqual(q, V10.at(d, 1.3, 1200), 'determinista');
  }
});

test('V10.3: las estrías finas siguen los picos reales de trk (±tc), no una posición inventada', () => {
  const g = (x, c) => { const q = (x - c) / 0.16; return Math.exp(-q * q); };
  const wg = (d, s) => Math.max(g(s, 0.75), g(s, -0.75));
  const cs = V10.centers(wg, 100, 0.75);
  assert.ok(Math.abs(cs[0] - 0.75) < 0.08 && Math.abs(cs[1] + 0.75) < 0.08, `centros: ${cs}`);
  assert.ok(V10.lines(cs[0] + 0.055, cs) > 0.9, 'una línea fina cae 5,5 cm a la derecha del centro');
  assert.ok(V10.lines(cs[0], cs) < 0.9, 'el centro no es todo línea');
  assert.ok(V10.lines(4, cs) < 0.01, 'fuera de la huella no hay estrías');
  assert.match(v10src, /-0\.055, 0\.055/, 'cuatro líneas paralelas por eje');
  assert.match(v10src, /0\.011|0\.014/, 'anchos de 1–3 cm en el código real');
  const fp = V10.lines(cs[0] + 0.055, cs, 0.065), point = V10.lines(cs[0] + 0.055, cs);
  assert.ok(fp > 0.1 && fp < point, 'el píxel de 6,5 cm integra la línea de 1,1 cm sin perderla');
});

test('V10.4: piedras 3D dentro de la huella (incluida la curva) se recortan sin romper mallas', () => {
  const mkStone = (s, ri) => ({ v: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], uv: [[0, 0], [0, 0], [0, 0]],
    f: [0, 1, 2], ri: [ri, ri, ri], rs: [s, s, s], ds: [[ri, s], [ri, s], [ri, s]] });
  const mesh = { stones: true, v: [], uv: [], f: [], ri: [], rs: [], ds: [] };
  for (const q of [mkStone(0.75, 10), mkStone(0.4, 120), mkStone(2.2, 500)]) {
    const b = mesh.v.length;
    mesh.v.push(...q.v); mesh.uv.push(...q.uv); mesh.ri.push(...q.ri); mesh.rs.push(...q.rs); mesh.ds.push(...q.ds);
    mesh.f.push(q.f.map(i => b + i));
  }
  const res = { meshes: [mesh], dist: Array.from({ length: 1000 }, (_, k) => k) };
  assert.equal(V10.pruneStones(res), 2, 'se recortan la huella recta y la corrida en curva');
  assert.equal(mesh.f.length, 1, 'queda la piedra de afuera');
  assert.deepEqual(mesh.rs, [2.2, 2.2, 2.2]);
  assert.equal(mesh.v.length, mesh.uv.length);
  assert.equal(mesh.v.length, mesh.ri.length);
  assert.equal(mesh.v.length, mesh.ds.length);
  assert.equal(mesh.f[0].every(i => i >= 0 && i < mesh.v.length), true);
});

test('V10.5: cableado real y salvaguardas v9 (albedo foto, shader y constantes)', () => {
  assert.match(app, /RGMASK\.P\.separacion_huellas = 1\.5/, 'separación ~1,5 m');
  assert.match(app, /RGMASK\.P\.ancho_huella = 0\.52/, 'ancho 0,4–0,6 m');
  assert.match(app, /V10\.lines\(s, csRow, 2 \* HW \/ MASK_W\)/, 'estrías integradas en el canal A del __raw');
  assert.match(app, /m1 \* \(1 - 0\.(65|75) \* soft\)/, 'grava atenuada dentro de la huella'); // test33: 0,65 (v9) o 0,75 (surcos sin piedras, pedido Lucas 1/12)
  assert.match(app, /const rutD = Math\.min\(0\.03,/, 'depresión real de 1–3 cm');
  assert.match(app, /0\.90 - 0\.012 \* ln/, 'huella 8–12 % más oscura con líneas');
  assert.match(app, /V10\.pruneStones\(res\)/, 'refuerzo de piedras desde app.js');
  assert.match(app, /V10\.coord\(s \+ sx, d \+ sy, z10\)/, 'variante rotada en el muestreo de detalle');
  // SEG-06 (b): test42 (app.js, buildKN5: «proyección plana de mundo, igual para todas las superficies de
  // tierra (antes rotaba/desplazaba por zona → costura con la cuneta)»). La fase por zona (V10.photoUV)
  // se quitó a propósito del export; V10.photoUV sigue existiendo y se prueba aislada en V10.6.
  // Nota para Lucas: anchorAt (buildKN5) y V10.photoUV quedaron sin uso en app.js (código muerto).
  assert.match(app, /const uv = \[v\[0\] \/ PHOTO_TILE_M, v\[1\] \/ PHOTO_TILE_M\]; \/\/ test42/, 'test42: UV foto = proyección plana de mundo');
  assert.doesNotMatch(app, /V10\.photoUV\(/, 'test42: el export ya no rota/desplaza la foto por zona');
  assert.match(app, /ds: m\.ds \? \[\] : undefined/, 'ds sobrevive al split/chunk para la fase foto');
  assert.ok(app.includes("EXPORT_MATERIAL_MODE === 'photo' && m.startsWith('rs_') ? rbrPhotoBytes()"), 'albedo foto v9 intacto');
  assert.ok(app.includes("shader: 'ksMultilayer_fresnel_nm'"), 'shader preservation');
  assert.doesNotMatch(app, /EXPORT_MATERIAL_MODE === 'photo' \|\| !this\.enabled\(\)/, 'photo ya no desactiva la multicapa');
  assert.match(app, /const photo = EXPORT_MATERIAL_MODE === 'photo';[\s\S]{0,500}if \(String\(key\)\.startsWith\('rs_'\)\) return \{ key: 'v6_firme', chan: true/, 'photo exporta máscara con huellas en rs_*');
  assert.doesNotMatch(app, /if \(photo\) return null;/, 'v12 (30/11): photo ya no deja los suelos en ksPerPixel pelado (campo NEGRO en AC: bare + SHADER_REPLACEMENT + GRASS_FX)');
  assert.match(app, /if \(String\(key\)\.startsWith\('tc_'\)\) return \{ key: 'v6_firme', mult: ROAD_TILE_MULT/, 'v12: tc_* con máscara+detalle aunque falte mk_/__ml (GRASS_FX los necesita)');
  assert.match(app, /MG = RGMASK\.grid\(d0, STRIP_LEN, HW, dd => at\(/, 'la grilla de huellas no depende de RGL');
  assert.match(app, /if \(HAS_TRACK && MG && Math\.abs\(s\) < P\.hw\)/, 'canal A se pinta sin preset rg_*');
  assert.match(app, /const ROAD_TILE_MULT = 10, ROAD_TILE_FLOOR = 12/, 'celda ~1 m sin cambios');
  assert.match(app, /detailNMMult: 0\.6, magicMult: 1\.6/, 'multiplicadores sin cambios');
  assert.doesNotMatch(v10src, /Math\s*\.\s*random|Date\.now/, 'V10 es determinista');
});

test('V10.6: foto mode rompe la repetición con fase de zona, sin tocar los bytes de la foto', () => {
  assert.deepEqual(V10.at(0, 0, 0), { variant: 0, rot: 0, tone: 1, low: 1, w: 0, ox: 0.37, oy: 0.61 }, 'sin recorrido no hay NaN en la rotación');
  const x = 137.5, y = -84.25, s = 1.3;
  const uvAt = d => {
    const z = V10.at(d, s, 1200), ax = x + d * 0.25, ay = y + d * 0.9;
    return V10.photoUV(ax, ay, d, s, z, [ax, ay], 2);
  };
  const d0 = 311.4, a = uvAt(d0), ax0 = x + d0 * 0.25, ay0 = y + d0 * 0.9;
  assert.deepEqual(a, uvAt(d0), 'misma posición: mismos UV');
  assert.ok(Math.hypot(a[0] - ax0 / 2, a[1] - ay0 / 2) < 0.9, 'la fase queda acotada a < 1,8 m');

  const z0 = V10.zones(1200)[0], eps = 0.05;
  const b = uvAt(z0.d1 - eps), c = uvAt(z0.d1 + eps);
  assert.ok(Math.hypot(c[0] - b[0], c[1] - b[1]) < 0.2, 'la transición de zona no salta en los UV');

  const rot = d => { const z = V10.at(d, 0, 1200); return ((z.rot % 4) + 4) % 4; };
  assert.ok(Math.abs(rot(10) - V10.at(10, 0, 1200).variant) < 1e-6, 'rot stable = variante de zona');
  assert.ok(Math.abs(rot(600) - V10.at(600, 0, 1200).variant) < 1e-6 || V10.at(600, 0, 1200).w > 0.5, 'la rotación sigue a la variante salvo en el fundido');
  assert.doesNotMatch(v10src, /rbrPhotoBytes|PHOTO_TILE_M\s*=/, 'V10 no reescribe el albedo ni el tile de la foto');
});
