// P2 (paleta): extrae las funciones REALES de src/app.js y usa SOLO colores medidos ya documentados.
// No regenera ni exporta: verifica la cadena de color compartida visor/KN5 y que el bioma no cambia.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'src', 'app.js'), 'utf8');
const cfg = JSON.parse(fs.readFileSync(path.join(root, 'config', 'parametros_fisicos.json'), 'utf8'));
const preset = JSON.parse(fs.readFileSync(path.join(root, 'presets', 'pisos', 'ripio_rio_grande', 'preset.json'), 'utf8'));
// SEG-06: la medición vive en docs/evidence/ (no versionada). Si falta, sólo se saltea la
// comparación contra ella (P2.1b); el resto del archivo corre igual.
const { motivoSkip } = require('./helpers/evidencia');
const MED_REL = 'docs/evidence/stage5_bc_rio_grande/real_execution/run_20261122_T5_p2_p3/logs/mediana_photo_metrics.json';
const MED_SKIP = motivoSkip([MED_REL]);
const med = MED_SKIP ? null : JSON.parse(fs.readFileSync(path.join(root, MED_REL), 'utf8'));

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

class FakeCtx {
  constructor(canvas) { this.canvas = canvas; }
  getImageData() { return { data: new Uint8ClampedArray(this.canvas.data), width: this.canvas.width, height: this.canvas.height }; }
  putImageData(img) { this.canvas.data.set(img.data); }
  drawImage(src) { this.canvas.data.set(src.data); }
}
class FakeCanvas {
  constructor(w, h, data) {
    this.width = w; this.height = h;
    this.data = data ? new Uint8ClampedArray(data) : new Uint8ClampedArray(w * h * 4);
    this.ctx = new FakeCtx(this);
  }
  getContext() { return this.ctx; }
}
const fakeDocument = { createElement: tag => { assert.equal(tag, 'canvas'); return new FakeCanvas(16, 16); } };
const names = ['rgValidRGB', 'rgSteppePalette', 'rgSteppeTarget', 'rgSatOf', 'rgDesatRGB', 'rgDesaturateCanvas', 'rgApplySteppePalette'];
const F = new Function('PHYS', 'document', names.map(n => grabFn(app, n)).join('\n') + '\nreturn {' + names.join(',') + '};')(cfg, fakeDocument);

const sat = ([r, g, b]) => F.rgSatOf(r, g, b);
const luma = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

test('P2.1: la paleta de la config es la medición documentada, no un color nuevo', () => {
  assert.equal(cfg.paleta.bioma, 'estepa fueguina (sin árboles)');
  assert.equal(preset.bioma, 'estepa fueguina (sin árboles)');
  assert.equal(cfg.paleta.tolerancia_saturacion, 0.15);
  assert.match(cfg.paleta.fuente, /photo_metrics\.csv/);
});

test('P2.1b: rgb y saturación de la config coinciden con la medición de evidencia', { skip: MED_SKIP }, () => {
  assert.deepEqual(cfg.paleta.rgb_medido, med.rgb_redondeado);
  assert.equal(cfg.paleta.saturacion_medida, med.mediana.sat_mean);
  assert.deepEqual(med.rango_sat_p2, [0.1356, 0.1834]);
});

test('P2.2: REFS.cal.verge manda; sin fotos cae a la mediana medida; sin config no recolorea', () => {
  const desdeFoto = F.rgSteppeTarget([90, 110, 70], cfg);
  assert.deepEqual(desdeFoto.rgb, [90, 110, 70]);
  assert.equal(desdeFoto.sat, 0.1595);
  assert.deepEqual(F.rgSteppeTarget(null, cfg).rgb, cfg.paleta.rgb_medido);
  assert.deepEqual(F.rgSteppeTarget([900, -1, 4], cfg).rgb, cfg.paleta.rgb_medido, 'RGB inválido no se usa');
  assert.equal(F.rgSteppeTarget([90, 110, 70], {}), null);
  assert.equal(F.rgSteppeTarget([90, 110, 70], null), null);
});

test('P2.3: bajar saturación conserva tono y luminancia y no inventa color', () => {
  const origen = [120, 200, 60], salida = F.rgDesatRGB(origen, cfg.paleta.saturacion_medida);
  assert.ok(sat(salida) <= cfg.paleta.saturacion_medida + 0.005, `sat=${sat(salida)}`);
  assert.ok(Math.abs(luma(salida) - luma(origen)) <= 1, `luma ${luma(origen)} → ${luma(salida)}`);
  assert.ok(salida[1] > salida[0] && salida[0] > salida[2], 'se conserva el orden de canales (tono verde)');
  assert.ok(salida.every(v => v >= 0 && v <= 255));
  const neutro = cfg.paleta.rgb_medido;
  assert.deepEqual(F.rgDesatRGB(neutro, cfg.paleta.saturacion_medida), neutro, 'un píxel ya apagado no se toca');
  assert.deepEqual(F.rgDesatRGB(origen, null), origen, 'sin medición no se recolorea');
});

test('P2.4: la cadena de texturas se desatura sin mutar la foto original', () => {
  const px = new Uint8ClampedArray([120, 200, 60, 255, 130, 130, 124, 255]);
  const src = new FakeCanvas(2, 1, px);
  const out = F.rgApplySteppePalette(src, [90, 110, 70], cfg);
  assert.notEqual(out, src, 'se devuelve un canvas nuevo');
  assert.deepEqual(Array.from(src.data), Array.from(px), 'la entrada queda intacta');
  const c = F.rgDesatRGB([120, 200, 60], cfg.paleta.saturacion_medida);
  assert.deepEqual(Array.from(out.data.slice(0, 4)), [...c, 255]);
  assert.deepEqual(Array.from(out.data.slice(4, 8)), [130, 130, 124, 255], 'los píxeles apagados no cambian');
  assert.equal(F.rgApplySteppePalette(src, [90, 110, 70], {}), src, 'sin config: sin cambios');
});

test('P2.5: el cableado reached las dos ramas de applyAutoBiome y el preview, solo en estepa', () => {
  const i = app.indexOf('async function applyAutoBiome(SV)');
  assert.ok(i >= 0, 'falta applyAutoBiome');
  const end = /\r?\n}/.exec(app.slice(i));
  const body = app.slice(i, i + end.index);
  assert.equal((body.match(/rgApplySteppePalette\(/g) || []).length, 2, 'una rama biblioteca libre y una automática');
  assert.match(body, /const EP = rgSteppePalette\(PHYS\), steppe = SV\.cover < 0\.15/);
  assert.match(body, /\(REFS\.cal && REFS\.cal\.verge\) \|\| SV\.ground \|\| \(EP && EP\.rgb_medido\)/);
  assert.match(body, /if \(steppe\) g = rgApplySteppePalette\(g, GROUND, EP\)/);
  const preview = app.slice(app.indexOf("$('#grassType').onchange"), app.indexOf('// ---------- Texturas propias'));
  assert.match(preview, /if \(steppe\) g = rgApplySteppePalette\(g, GROUND, EP\)/);
  assert.match(preview, /REFS\.cal && REFS\.cal\.verge/);
});

test('P2.6: el KN5 exporta los mismos canvas TEX del visor, sin una ruta de color paralela', () => {
  const i = app.indexOf('async function buildKN5(');
  assert.ok(i >= 0, 'falta buildKN5');
  const kn5 = app.slice(i, app.indexOf('// ---------- Texturas DDS con mipmaps', i));
  assert.match(kn5, /canvasToDDS\(TEX\[m\]/, 'el exportador embebe TEX[m] (el canvas ya calibrado)');
  assert.doesNotMatch(kn5, /rgDesatRGB|rgSteppeTarget|rgApplySteppePalette|PHOTO_TEX\[/, 'sin recolorado distinto en el exportador');
  assert.ok(kn5.includes("TEX[m].__dxt ? canvasToDDS(TEX[m], GD, true, soil) : canvasToDDS(TEX[m], soil ? SOIL_GRADE : G, undefined, soil)"), 'calibración común de todos los suelos en modo foto');
});
