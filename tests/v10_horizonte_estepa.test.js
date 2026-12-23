// v10 priority 4: dry ochre steppe horizon, smooth far relief and dry grass settings.
// Inspects the real source of src/entorno.js and executes the extracted pure helpers.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'src', 'entorno.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(root, 'src', 'app.js'), 'utf8');

function balanced(text, start) {
  const stack = [];
  let quote = null, esc = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (esc) { esc = false; continue; }
      if (c === '\\') { esc = true; continue; }
      if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === '{' || c === '[' || c === '(') stack.push(c);
    else if (c === '}' || c === ']' || c === ')') {
      stack.pop();
      if (!stack.length) return text.slice(start, i + 1);
    }
  }
  throw new Error('unbalanced source block');
}
function grabFn(name) {
  const i = src.indexOf('function ' + name + '(');
  assert.ok(i >= 0, 'missing function ' + name);
  const open = src.indexOf('{', i);
  return src.slice(i, open) + balanced(src, open);
}
function grabConst(name) {
  // fix test31 (Claude 30/11): HZ pasó de literal `= { ... }` a `= Object.assign({ }, { ... })`
  // y balanced() devolvía sólo el primer `{ }` vacío -> C era undefined y la suite se cortaba.
  // Ahora se evalúa la expresión completa del lado derecho (vale para ambas formas).
  const marker = 'const ' + name + ' = ';
  const i = src.indexOf(marker);
  assert.ok(i >= 0, 'missing constant ' + name);
  let j = i + marker.length, depth = 0, quote = null, esc = false;
  for (; j < src.length; j++) {
    const c = src[j];
    if (quote) { if (esc) { esc = false; continue; } if (c === '\\') { esc = true; continue; } if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === '{' || c === '[' || c === '(') depth++;
    else if (c === '}' || c === ']' || c === ')') depth--;
    else if (c === ';' && depth <= 0) break;
  }
  return eval(src.slice(i + marker.length, j));
}

// Deterministic stand-ins for the helpers defined in src/app.js (same value-noise recipe).
function hashU(a, b, c) {
  let h = (Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663) ^ Math.imul(c | 0, 83492791)) >>> 0;
  return h / 4294967296;
}
function vn2(x, y, sd) {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hashU(i, j, sd), b = hashU(i + 1, j, sd), c = hashU(i, j + 1, sd), e = hashU(i + 1, j + 1, sd);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + e) * sx * sy;
}
const helpers = new Function('hashU', 'vn2', [
  grabFn('hzSmooth'), grabFn('hzEdge'), grabFn('hzLomas'),
  'return { hzSmooth, hzEdge, hzLomas };'
].join('\n'))(hashU, vn2);

test('farland palette is dry ochre before AC grading', () => {
  const C = grabConst('HZ').COL;
  for (const key of ['pasto', 'coiron', 'paja']) {
    const [r, g, b] = C[key];
    assert.ok(r >= 150 && r <= 180, key + ' red out of pre-grade range: ' + r);
    assert.ok(g >= 140 && g <= 170, key + ' green out of pre-grade range: ' + g);
    assert.ok(b >= 95 && b <= 130, key + ' blue out of pre-grade range: ' + b);
    assert.ok(r >= g && g > b, key + ' is not dry ochre');
  }
  assert.equal('verde' in C, false, 'no saturated green key in the farland palette');
  assert.ok(C.borde[0] < C.pasto[0], 'border color must blend toward detailed grass');
  assert.ok(C.barranca[0] > C.barranca[2] && C.barranca[1] > C.barranca[2], 'barranca is ochre, not brick red');
});

test('far relief is smooth and off near the detailed terrain', () => {
  const bb = { minx: -500, maxx: 500, miny: -300, maxy: 300 };
  assert.equal(helpers.hzEdge(0, 0, bb), 0);
  assert.ok(helpers.hzEdge(900, 0, bb) > 300);
  assert.equal(helpers.hzLomas(0, 0, bb), 0);
  assert.equal(helpers.hzLomas(480, 250, bb), 0);
  assert.equal(helpers.hzLomas(bb.maxx, 0, bb), 0);
  let maxAbs = 0, maxStep = 0, prev = helpers.hzLomas(bb.maxx + 1, 0, bb);
  for (let x = bb.maxx + 11; x < bb.maxx + 4000; x += 10) {
    const v = helpers.hzLomas(x, 0, bb);
    maxAbs = Math.max(maxAbs, Math.abs(v));
    maxStep = Math.max(maxStep, Math.abs(v - prev));
    prev = v;
  }
  assert.ok(maxAbs > 0.2 && maxAbs <= 3, 'lomas must exist but stay in the 1-3 m range: ' + maxAbs);
  assert.ok(maxStep < 0.12, 'adjacent far vertices must not jump: ' + maxStep);
  assert.doesNotMatch(src, /x \/ 170, y \/ 170/, 'old 170 m micro noise must be gone');
  assert.match(src, /DEMF\.smoothM = 120/, 'only the far DEM gets extra smoothing');
  assert.match(src, /return h \+ hzLomas\(x, y, bb\) - dc \* dc \* Kc;/);
  assert.match(src, /if \(t != null\) \{ h = hBajo\(x, y\) - HZ\.SINK;/); // UX M3: hBajo = el terreno, o el de antes del pincel si era más bajo (comportamiento: ux_m3_pincel, «horizonte»)
});

test('farland texture blends its edge and drops the green/brown blotches', () => {
  const paint = grabFn('paintFarland');
  assert.match(paint, /function paintFarland\(ext, cx, cy, hAt, osm, bb\)/);
  assert.match(paint, /hzEdge\(wx, wy, bb\)/);
  assert.match(paint, /C\.borde/);
  assert.match(paint, /vn2\(wx \/ 420, wy \/ 420, 909\)/);
  assert.doesNotMatch(paint, /C\.verde|C\.seco/);
  assert.doesNotMatch(paint, /fondo rojizo/);
  assert.match(src, /paintFarland\(ext, cx, cy, hAt, osm, bb\)/);
});

test('farland export keeps the painted ochre canvas instead of the green photo tile', () => {
  const marker = appSrc.indexOf('const TF_MAT = {');
  assert.ok(marker >= 0, 'missing TF_MAT');
  const block = appSrc.slice(marker, appSrc.indexOf('};', marker) + 2);
  assert.doesNotMatch(block, /\bfarland\s*:\s*'tf_pasto_ralo'/, 'farland must not be overwritten by tf_pasto_ralo');
  assert.match(appSrc, /farland NO lleva tile/, 'reason is documented next to the mapping');
  assert.match(appSrc, /const tf0 = EXPORT_MATERIAL_MODE === 'photo' \? tfMatExportBytes\(m\) : null, tf = [^;\n]*: tf0;/, 'export still uses tf for near terrain'); // PHASE41: las piedras además llevan su tono
});

test('CSP GrassFX config spawns sparse dry grass without new materials', () => {
  const cspExtConfig = new Function('return ' + grabFn('cspExtConfig'))();
  const R = { meshes: [
    { mat: 'grass' }, { mat: 'side_b' }, { mat: 'tc_1' }, { mat: 'tuft' },
    { mat: 'sb_1' }, { mat: 'rs_1' }, { mat: 'gravel' }, { mat: 'verge' }
  ] };
  const ini = cspExtConfig(R);
  assert.match(ini, /GRASS_MATERIALS = tc_\?, grass, side_b/);
  // SEG-06 (b): test75 (src/entorno.js, cspExtConfig): «ripio/cuneta ya no tapan el pasto 3D vecino
  // (quedaba una franja plana junto a la cuneta)». gravel salió de OCCLUDING_MATERIALS a propósito.
  assert.match(ini, /^OCCLUDING_MATERIALS = rs_\?\r?$/m);
  assert.doesNotMatch(ini, /^OCCLUDING_MATERIALS = .*gravel/m, 'test75: el ripio no tapa el pasto 3D');
  assert.match(ini, /OCCLUDING_MATERIALS_ALPHA = sb_\?, verge/);
  // v17 (Lucas 30/11 'el pasto es chato'): las matas de coirón 3D (tuft) ya NO se ocultan con GrassFX
  assert.doesNotMatch(ini, /ORIGINAL_GRASS_MATERIALS = tuft/);
  // SEG-06 (b): test64 (src/entorno.js: «suelo oliva (test59) → que crezca en todo el pasto»): la máscara
  // roja se abrió del todo (0,45 → 1) a propósito.
  assert.match(ini, /^MASK_RED_THRESHOLD = 1\r?$/m);
  assert.match(ini, /Meshes = far_terreno\?/);
  assert.doesNotMatch(ini, /verde|green/i);
});

// SEG-06 (c), PARA DECISIÓN DE LUCAS: docs/ESTADO_GENERAL.md:7 registra «GrassFX más alto (SHAPE_SIZE 1,6)
// (test19)» y el código (entorno.js, mismo comentario v17 «pasto de estepa más alto») escribe 1.3. No hay
// registro del cambio 1,6 → 1,3. Se deja como todo con la expectativa documentada, sin aflojarla.
test('CSP GrassFX: SHAPE_SIZE documentado 1,6 (test19)', {
  todo: 'decisión no documentada: entorno.js escribe SHAPE_SIZE = 1.3; ESTADO_GENERAL.md:7 dice 1,6 (test19)',
}, () => {
  const cspExtConfig = new Function('return ' + grabFn('cspExtConfig'))();
  const ini = cspExtConfig({ meshes: [{ mat: 'grass' }, { mat: 'rs_1' }] });
  assert.match(ini, /SHAPE_SIZE = 1\.6/);
});

test('preview grass tufts are ochre with a low-frequency edge fade', () => {
  const a = src.indexOf('const PVGRASS');
  const b = src.indexOf('// ---------- Huellones', a);
  assert.ok(a >= 0 && b > a);
  const block = src.slice(a, b);
  assert.doesNotMatch(block, /const green|0\.33, 0\.40, 0\.19/);
  assert.match(block, /const seco = \[0\.58, 0\.54, 0\.38\], paja = \[0\.72, 0\.66, 0\.48\]/);
  assert.match(block, /vn2\(x \/ 55, y \/ 55, 909\)/);
  assert.match(block, /coiron = u > 0\.82 && dry > 0\.5/);
});

// AC-10 (14/12): reflejoCsp (SHADER_REPLACEMENT de hielo/barro) se borró: test307 mostró que no tenía efecto en AC y el
// reflejo va en el kn5. El ext_config no debe volver a escribir reemplazos de shader, ni con hielo/barro ni con lluvia.
test('AC-10: ext_config sin SHADER_REPLACEMENT con hielo, barro y lluvia', () => {
  for (const hum of [0, 0.9]) {
    const cspExtConfig = new Function('tierraHum', 'return ' + grabFn('cspExtConfig'))(() => hum);
    const ini = cspExtConfig({ meshes: ['ice', 'mud', 'clay', 'rs_1', 'grass'].map(mat => ({ mat })) });
    assert.doesNotMatch(ini, /SHADER_REPLACEMENT/);
    assert.match(ini, /^\[RAIN_FX\]\r?$/m);
  }
});
