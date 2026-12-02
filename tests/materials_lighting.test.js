// OC-V1 (sombras de la banda lateral) y OC-V2 (materiales calibrados del KN5).
// Inspecciona el código REAL de src/app.js y ejecuta los helpers extraídos de él con la config real.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'src', 'app.js'), 'utf8');
const cfg = JSON.parse(fs.readFileSync(path.join(root, 'config', 'parametros_fisicos.json'), 'utf8'));
const keyNames = ['ksAmbient', 'ksDiffuse', 'ksSpecular', 'ksSpecularEXP'];

// Comentarios → espacios (conserva longitudes y saltos), sin tocar literales de cadena ni RegExp.
function stripComments(src) {
  let out = '', i = 0, state = 'code', quote = null;
  while (i < src.length) {
    const c = src[i], d = src[i + 1];
    if (state === 'line') { if (c === '\n') { state = 'code'; out += c; } else out += ' '; i++; continue; }
    if (state === 'block') {
      if (c === '*' && d === '/') { out += '  '; i += 2; state = 'code'; }
      else { out += c === '\n' ? '\n' : ' '; i++; }
      continue;
    }
    if (state === 'string') {
      out += c; i++;
      if (c === '\\' && i < src.length) { out += src[i]; i++; }
      else if (c === quote) state = 'code';
      continue;
    }
    if (c === '/' && d === '/') { out += '  '; i += 2; state = 'line'; continue; }
    if (c === '/' && d === '*') { out += '  '; i += 2; state = 'block'; continue; }
    if (c === '"' || c === "'" || c === '`') { quote = c; state = 'string'; out += c; i++; continue; }
    out += c; i++;
  }
  return out;
}
const code = stripComments(app);

// Extrae el cuerpo de una función declarada en app.js (sirve también para `async function`).
function grabFn(src, name) {
  const i = src.indexOf('function ' + name + '(');
  assert.ok(i >= 0, 'falta la función ' + name);
  let d = 0, j = src.indexOf('{', i), q = null, esc = false;
  for (; j < src.length; j++) {
    const c = src[j];
    if (q) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (c === '{') d++; else if (c === '}' && --d === 0) return src.slice(i, j + 1);
  }
  throw new Error('función sin cierre: ' + name);
}
function grabConst(src, name) {
  const i = src.indexOf('const ' + name + ' =');
  assert.ok(i >= 0, 'falta la constante ' + name);
  const j = src.indexOf(';', i);
  assert.ok(j > i, 'constante sin cierre: ' + name);
  return src.slice(i, j + 1);
}
const pvAdd = grabFn(code, 'pvAdd');
const kn5 = grabFn(code, 'buildKN5');
const stt = grabFn(code, 'sideToTerrain');
const sideHelper = grabFn(code, 'isSideVisMesh');
const matHelper = grabFn(code, 'kn5MatProps');
const legacyConst = grabConst(code, 'KN5_MAT_LEGACY');

// ---------------- OC-V1 ----------------
test('OC-V1.1: el visor excluye SIDEVIS_*/sb_* de castShadow, sin excluir ninguna otra malla', () => {
  const assigns = pvAdd.split(/\r?\n/).filter(l => /castShadow\s*=/.test(l));
  assert.equal(assigns.length, 1, 'debe haber una sola asignación de castShadow en pvAdd');
  const expr = /mesh\.castShadow = ([^;]+);/.exec(assigns[0]);
  assert.ok(expr, 'no se encontró la asignación de castShadow');
  assert.equal(expr[1], "!/^(TERRAIN|terrain|WATER|SKY)/i.test(m.name || '') && m.mat !== 'line' && !isSideVisMesh(m)");
  // la única adición es el helper: ni un nombre ni un material extra en la condición
  assert.equal((expr[1].match(/isSideVisMesh\(m\)/g) || []).length, 1);
  assert.ok(sideHelper.includes("m.sideVis || /^SIDEVIS_/i.test(m.name || '') || /^sb_/.test(m.mat || '')"),
    'el helper sólo puede mirar el flag sideVis, el nombre SIDEVIS_* y el material sb_*');
  assert.equal((sideHelper.match(/\.test\(/g) || []).length, 2, 'el helper debe tener exactamente 2 RegExp');
  assert.doesNotMatch(sideHelper, /TERRAIN|WATER|SKY|grass|road|terrain/);
});

test('OC-V1.2: el KN5 aplica la MISMA exclusión en el byte de sombras y no cambia ningún otro byte', () => {
  const lines = kn5.split(/\r?\n/);
  const i = lines.findIndex(l => l.includes('w.u8(m.physOnly ? 0 : 1); w.u8(0);'));
  assert.ok(i >= 0, 'no se encontró el bloque de sombras/visible/transparente del KN5');
  assert.ok(lines[i].includes("w.u8(m.mat === 'line' || m.physOnly || isSideVisMesh(m) ? 0 : 1);"),
    'el byte de sombras debe usar la misma exclusión que el visor');
  assert.equal((lines[i].match(/w\.u8\(/g) || []).length, 3, 'no se agregaron bytes');
  assert.match(lines[i], /w\.u8\(m\.physOnly \? 0 : 1\); w\.u8\(0\);/, 'visible y transparente quedan iguales');
  assert.ok(kn5.includes('w.str(m); w.str(sh.shader); w.u8(0); w.u8(sh.alpha ? 1 : 0); w.i32(0);'),
    'la cabecera del material no cambió');
});

test('OC-V1.3: el helper identifica sólo la banda visual y no toca calzada/terreno/agua/línea', () => {
  const isSideVis = new Function(sideHelper + '\nreturn isSideVisMesh;')();
  assert.equal(isSideVis({ name: 'SIDEVIS_L_0', mat: 'sb_L_0' }), true);
  assert.equal(isSideVis({ name: 'SIDEVIS_R_12', mat: 'sb_R_12', sideVis: true }), true);
  assert.equal(isSideVis({ name: '7ROAD', mat: 'sb_L_0' }), true, 'el material sb_* basta');
  assert.equal(isSideVis({ name: '7ROAD', mat: 'rs_0', sideVis: true }), true, 'el flag sideVis basta');
  for (const m of [{ name: '1ROAD', mat: 'rs_0' }, { name: 'TERRAIN_0', mat: 'grass' },
    { name: 'WATER_0', mat: 'water' }, { name: 'SKY', mat: 'sky' }, { name: '1LINE', mat: 'line' },
    { name: '1DITCH', mat: 'ditchside' }, { name: '1VERGE', mat: 'verge' }, { name: '1SIDE', mat: 'side_a' },
    { name: 'TREES_0', mat: 'tree' }, null, undefined]) assert.equal(isSideVis(m), false, JSON.stringify(m));
});

test('OC-V1.4: sideToTerrain sigue sin reproyectar sb_* (PENDING: geometría intacta)', () => {
  const line = stt.split(/\r?\n/).find(l => l.includes('m.terrain || !m.route'));
  assert.ok(line, 'no se encontró el filtro original de sideToTerrain');
  assert.ok(line.includes("!(m.mat === 'grass' || /^side_[a-d]$/.test(m.mat))"));
  assert.ok(line.includes("!/^\\d+[A-Z_]+$/.test(m.name)"));
  assert.doesNotMatch(stt, /sideVis|\bsb_/, 'no se amplió la reproyección: se documenta como PENDING');
});

// ---------------- OC-V2 ----------------
test('OC-V2.1 + P3: materiales_kn5 usa los rangos tabulados, defaults dentro de ellos y no toca wet/ice', () => {
  const MK = cfg.materiales_kn5;
  assert.ok(MK && typeof MK === 'object', 'falta materiales_kn5 en config/parametros_fisicos.json');
  assert.deepEqual(Object.keys(MK.clases).sort(), ['road', 'side_soil', 'vegetation', 'wet']);
  assert.deepEqual(Object.keys(MK.excepciones).sort(), ['ice', 'wet']);
  const RANGES = {
    road: { ksAmbient: [0.23, 0.40], ksDiffuse: [0.20, 0.40], ksSpecular: [0.00, 0.80], ksSpecularEXP: [5, 15] },
    side_soil: { ksAmbient: [0.23, 0.40], ksDiffuse: [0.20, 0.40], ksSpecular: [0.00, 0.80], ksSpecularEXP: [5, 15] },
  };
  for (const [cl, ranges] of Object.entries(RANGES)) {
    assert.deepEqual(MK._rangos[cl], ranges, 'rangos declarados de ' + cl);
    for (const [k, [lo, hi]] of Object.entries(ranges)) {
      const v = MK.clases[cl][k];
      assert.ok(typeof v === 'number' && v >= lo && v <= hi, `${cl}.${k}=${v} fuera de [${lo}, ${hi}]`);
    }
  }
  const VEG = { ksAmbient: 0.32, ksDiffuse: 0.42, ksSpecular: 0.04, ksSpecularEXP: 12 };
  const WET = { ksAmbient: 0.26, ksDiffuse: 0.4, ksSpecular: 0.25, ksSpecularEXP: 40 };
  assert.deepEqual(MK.clases.vegetation, VEG, 'la vegetación mantiene sus valores');
  assert.deepEqual(MK._rangos.vegetation, Object.fromEntries(keyNames.map(k => [k, [VEG[k], VEG[k]]])));
  assert.deepEqual(MK.clases.wet, WET, 'la clase wet conserva el comportamiento anterior');
  assert.deepEqual(MK.excepciones.wet, WET, 'excepción wet sin cambios');
  assert.deepEqual(MK.excepciones.ice, WET, 'excepción ice sin cambios');
});

test('P3: los rangos y defaults de suelo son exactamente la tabulación KN5 de Kunos (sin divergir visor/exportador)', () => {
  const tab = JSON.parse(fs.readFileSync(path.join(root, 'docs', 'evidence', 'stage5_bc_rio_grande',
    'real_execution', 'run_20261122_T5_p2_p3', 'logs', 'tabular_kn5_resumen.json'), 'utf8'));
  assert.equal(tab.total_tierra, 5, 'la tabulación debe cubrir los 5 materiales de tierra');
  const MK = cfg.materiales_kn5;
  assert.match(MK._fuente, /tabular_kn5_resumen\.json/);
  for (const cls of ['road', 'side_soil']) {
    for (const k of keyNames) {
      const st = tab.global_tierra[k];
      assert.deepEqual(MK._rangos[cls][k], [st.min, st.max], `${cls}.${k}: rango distinto del tabulado`);
      assert.equal(MK.clases[cls][k], st.p50, `${cls}.${k}: default distinto de la mediana tabulada`);
      assert.ok(MK.clases[cls][k] >= st.min && MK.clases[cls][k] <= st.max, `${cls}.${k}: default fuera de rango`);
    }
  }
  // Una sola fuente: el lookup del exportador y el visor leen el mismo bloque de la config.
  const props = new Function('PHYS', legacyConst + '\n' + matHelper + '\nreturn kn5MatProps;')({ materiales_kn5: MK });
  for (const m of ['rs_0', 'gravel', 'sb_R_1', 'verge', 'ditchbot']) {
    const cls = /^sb_|^ditch|^verge$|^side_[a-d]$/.test(m) ? 'side_soil' : 'road';
    assert.deepEqual(props(m), MK.clases[cls], 'divergencia visor/exportador en ' + m);
  }
  // Las excepciones y la vegetación no se tocan: P3 solo calibra suelo con mediciones.
  assert.deepEqual(MK.clases.wet, { ksAmbient: 0.26, ksDiffuse: 0.4, ksSpecular: 0.25, ksSpecularEXP: 40 });
  assert.deepEqual(MK.excepciones.ice, MK.excepciones.wet);
  assert.deepEqual(MK.clases.vegetation, { ksAmbient: 0.32, ksDiffuse: 0.42, ksSpecular: 0.04, ksSpecularEXP: 12 });
});

test('OC-V2.2: el lookup en app.js clasifica cada material y cae a los valores históricos sin config', () => {
  const MK = cfg.materiales_kn5;
  const props = new Function('PHYS', legacyConst + '\n' + matHelper + '\nreturn kn5MatProps;')({ materiales_kn5: MK });
  const expected = (m, v) => assert.deepEqual(props(m), v, 'clase de ' + m);
  for (const m of ['rs_0', 'rs_3', 'gravel', 'loose', 'asphalt', 'line', '1ROAD']) expected(m, MK.clases.road);
  for (const m of ['sb_L_0', 'sb_R_12', 'ditch', 'ditchbot', 'ditchwall', 'verge', 'side_a', 'side_d']) expected(m, MK.clases.side_soil);
  for (const m of ['tree', 'tuft', 'lenga', 'leaves']) expected(m, MK.clases.vegetation);
  expected('wet', MK.excepciones.wet);
  expected('ice', MK.excepciones.ice);

  const legacy = new Function('PHYS', legacyConst + '\n' + matHelper + '\nreturn kn5MatProps;')(undefined);
  const LEGACY = { ksAmbient: 0.26, ksDiffuse: 0.4, ksSpecular: 0.04, ksSpecularEXP: 12 };
  assert.deepEqual(legacy('rs_0'), LEGACY, 'perfil antiguo: valores históricos');
  assert.deepEqual(legacy('sb_L_0'), LEGACY);
  assert.deepEqual(legacy('tree'), { ksAmbient: 0.32, ksDiffuse: 0.42, ksSpecular: 0.04, ksSpecularEXP: 12 });
  assert.deepEqual(legacy('wet'), { ksAmbient: 0.26, ksDiffuse: 0.4, ksSpecular: 0.25, ksSpecularEXP: 40 });
  assert.deepEqual(legacy('ice'), { ksAmbient: 0.26, ksDiffuse: 0.4, ksSpecular: 0.25, ksSpecularEXP: 40 });
  const empty = new Function('PHYS', legacyConst + '\n' + matHelper + '\nreturn kn5MatProps;')({});
  assert.deepEqual(empty('gravel'), LEGACY, 'config sin materiales_kn5: fallback');
});

test('OC-V2.3: buildKN5 usa el lookup, mantiene los shaders y no conserva los literales viejos', () => {
  assert.match(kn5, /const PM = kn5MatProps\(m\);/);
  assert.ok(kn5.includes("const props = [['ksAmbient', PM.ksAmbient], ['ksDiffuse', PM.ksDiffuse], ['ksSpecular', PM.ksSpecular], ['ksSpecularEXP', PM.ksSpecularEXP], ['ksEmissive', 0], ['ksAlphaRef', sh.alpha ? 0.5 : 0]];"));
  // regresión precisa: sólo dentro de buildKN5 y como valores de esas props
  for (const k of keyNames) assert.doesNotMatch(kn5, new RegExp("\\['" + k + "',\\s*(m ===|\\d)"), 'literal histórico en ' + k);
  assert.doesNotMatch(kn5, /\['ksAmbient',\s*0\.26\s*\]/);
  assert.doesNotMatch(kn5, /\['ksDiffuse',\s*0\.(?:4|40)\s*\]/);
  assert.doesNotMatch(kn5, /m === 'wet' \|\| m === 'ice'/);
  // shaders y estructura KN5 intactos
  for (const s of ['ksMultilayer_fresnel_nm', 'ksPerPixelNM', 'ksPerPixel', 'ksPerPixelAT', 'magicMult', 'fresnelC', 'tarmacSpecularMultiplier', 'detailNMMult']) {
    assert.ok(app.includes(s), 'se perdió ' + s);
  }
  assert.ok(kn5.includes("const D = ML[m], sh = D ? { shader: 'ksMultilayer_fresnel_nm', alpha: false } : MAT_SHADER[m] || (hasNormal(m) ? { shader: 'ksPerPixelNM', alpha: false } : { shader: 'ksPerPixel', alpha: false });"));
  assert.ok(kn5.includes("w.i32(props.length);") && kn5.includes("for (const [n, v] of props) { w.str(n); w.f32(v);"));
});
