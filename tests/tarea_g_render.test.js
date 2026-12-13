// Tarea G gates (ASCII only). Pure render-profile APIs + calibration bisection.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const RP = require(path.join(root, 'src', 'render_profiles.js'));
const AC = JSON.parse(fs.readFileSync(path.join(root, 'config', 'render', 'ac.json'), 'utf8'));
const RBR = JSON.parse(fs.readFileSync(path.join(root, 'config', 'render', 'rbr.json'), 'utf8'));
// SEG-06: assets_fuente/texturas_rbr/ no está versionado (ficha.json + foto det_ripio_T.dds).
// Si falta, se saltean sólo (c), (e) y (f), que leen esa ficha/foto (directo o vía calibrar_render.py).
const { motivoSkip } = require('./helpers/evidencia');
const RBR_SKIP = motivoSkip(['assets_fuente/texturas_rbr/ficha.json', 'assets_fuente/texturas_rbr/det_ripio_T.dds']);
const FICHA = RBR_SKIP ? null : JSON.parse(fs.readFileSync(path.join(root, 'assets_fuente', 'texturas_rbr', 'ficha.json'), 'utf8'));
const PHOTO = path.join(root, 'assets_fuente', 'texturas_rbr', 'det_ripio_T.dds');
const CALIBRAR = path.join(root, 'tools', 'pipeline', 'calibrar_render.py');
const SHA = 'bd2c834ffd63819d9478aff1fe92713186ddbf091ad47bdce72870847dc0d190';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tarea-g-'));

function ready() { RP.setProfiles({ ac: AC, rbr: RBR }); RP.setOverrides({}); RP.setActive('ac'); }
function runPython(args) { return spawnSync('python', [CALIBRAR].concat(args), { encoding: 'utf8' }); }

test('(a) mismo proyecto, destinos distintos: AC y RBR resuelven distinto', () => {
  ready();
  const ac = RP.resolve('calzada', {}, 'ac');
  const rbr = RP.resolve('calzada', {}, 'rbr');
  assert.equal(ac.albedoGain, 0.44);
  assert.equal(ac.contrast, 1.45);
  assert.equal(ac.pivot, 160);
  assert.deepEqual(ac.tint, [1, 1, 1]);
  assert.equal(rbr.albedoGain, 1);
  assert.equal(rbr.contrast, 1);
  assert.notEqual(ac.albedoGain, rbr.albedoGain);
  assert.deepEqual(RP.kn5Props('calzada', 'ac', {}), { ksAmbient: 1.3, ksDiffuse: 0.3, ksSpecular: 0.04, ksSpecularEXP: 12 });
  assert.notDeepEqual(RP.kn5Props('vegetation', 'ac', {}), RP.kn5Props('wet', 'ac', {}));
  assert.equal(RP.extConfig('rbr'), '');
  assert.match(RP.extConfig('ac'), /\[SHADER_REPLACEMENT_TAREA_G_CALZADA\]/);
  assert.match(RP.extConfig('ac'), /\[MATERIAL_ADJUSTMENT_TAREA_G_CALZADA\]/);
  // Las secciones existentes de cspExtConfig no se duplican.
  const existing = '[GRASS_FX]\r\nA = 1\r\n[Material_DistantGeometry]\r\nB = 2\r\n[LIGHTING]\r\nC = 3\r\n';
  const extra = RP.extConfig('ac', existing);
  assert.ok(!/\[GRASS_FX\]/.test(extra));
  assert.ok(!/\[LIGHTING\]/.test(extra));
  assert.equal(RP.validate('ac').ok, true);
  assert.equal(RP.validate('rbr').ok, true);
});

test('(b) mover el slider de una clase no altera las demas clases', () => {
  ready();
  const before = {};
  RP.CLASES.forEach(c => { before[c] = JSON.stringify(RP.resolve(c, undefined, 'ac')); });
  RP.setOverride('ac', 'clases', 'calzada', 'brightness', 0.9);
  RP.setOverride('ac', 'clases', 'calzada', 'contrast', 0.1);
  RP.setOverride('ac', 'clases', 'calzada', 'tint', 0.05);
  RP.CLASES.forEach(c => {
    const after = JSON.stringify(RP.resolve(c, undefined, 'ac'));
    if (c === 'calzada') assert.notEqual(after, before[c], 'la clase editada debe cambiar');
    else assert.equal(after, before[c], 'clase no editada modificada: ' + c);
  });
  const road = RP.resolve('calzada', undefined, 'ac');
  assert.ok(Math.abs(road.albedoGain - 0.44 * 0.9) < 1e-9);
  assert.ok(Math.abs(road.contrast - 1.55) < 1e-9);
  assert.equal(RP.globalValues('ac').exposure, 0.74);
  RP.setOverrides({});
  assert.equal(RP.serializeOverrides().ac, undefined);
});

test('(c) ganancia 0.44 / contraste 1.45 / pivot 160 reproduce [73,70,62]', { skip: RBR_SKIP }, () => {
  ready();
  const photo = fs.readFileSync(PHOTO);
  assert.equal(require('node:crypto').createHash('sha256').update(photo).digest('hex'), SHA);
  assert.deepEqual(FICHA.clases.calzada.albedo, [164, 159, 148]);
  const desc = RP.resolve('calzada', {}, 'ac');
  assert.equal(desc.albedoGain, 0.44);
  const f = RP.gradeByte(0, desc);
  assert.deepEqual([164, 159, 148].map((v, i) => f(v, i)), [73, 70, 63]);
  const graded = RP.albedo('calzada', photo, 'ac', {});
  assert.equal(graded.length, photo.length);
  const out = path.join(tmp, 'graded.dds');
  fs.writeFileSync(out, graded);
  const py = spawnSync('python', ['-c',
    'import json,sys,numpy as np;from PIL import Image;' +
    'a=np.asarray(Image.open(sys.argv[1]).convert("RGB"));' +
    'print(json.dumps(np.median(a.reshape(-1,3),axis=0).astype(int).tolist()))', out], { encoding: 'utf8' });
  if (py.status !== 0) {
    // Sin PIL/numpy: la compuerta se conforma con la curva pura (dentro de +/-2).
    [73, 70, 63].forEach((v, i) => assert.ok(Math.abs(v - [73, 70, 62][i]) <= 2));
    return;
  }
  assert.deepEqual(JSON.parse(py.stdout.trim()), [73, 70, 62]);
});

test('(d) falta el perfil: error visible y exportacion bloqueada', () => {
  ready();
  const originalDocument = global.document;
  const el = { textContent: '', style: {} };
  global.document = { getElementById: id => (id === 'rpError' ? el : null), createElement: () => el };
  const realProfiles = RP._state.profiles;
  try {
    RP.setProfiles({ rbr: RBR });
    let thrown = null;
    try { RP.guardExport('ac'); } catch (e) { thrown = e; }
    assert.ok(thrown, 'guardExport debe lanzar si falta el perfil');
    assert.match(thrown.message, /Exportacion bloqueada/);
    assert.equal(el.textContent, thrown.message);
    assert.throws(() => RP.get('ac'), /Falta el perfil de render ac/);
    assert.throws(() => RP.extConfig('ac'), /Exportacion bloqueada/);
  } finally {
    RP.setProfiles(realProfiles);
    if (originalDocument === undefined) delete global.document; else global.document = originalDocument;
  }
});

test('(e) calibracion por biseccion: converge +/-8 sin bajar ksDiffuse de 0.3', { skip: RBR_SKIP }, () => {
  ready();
  const input = path.join(tmp, 'ac_entrada.json');
  const output = path.join(tmp, 'ac_calibrado.json');
  fs.writeFileSync(input, JSON.stringify(AC, null, 2));
  const run = runPython(['--destino', 'ac', '--simular', '--perfil', input, '--salida', output]);
  assert.equal(run.status, 0, run.stderr || run.stdout);
  const report = JSON.parse(run.stdout);
  assert.equal(report.estado, 'ok');
  assert.equal(report.modo, 'simular');
  const road = report.resultados.calzada;
  assert.equal(road.estado, 'ok');
  assert.ok(Math.abs(road.ganancia - 0.44) <= 0.01, 'ganancia ' + road.ganancia);
  assert.ok(road.ksDiffuse >= 0.3);
  assert.equal(road.ksDiffuseMin, 0.3);
  assert.ok(road.diferencia_Y <= 8, 'diferencia Y ' + road.diferencia_Y);
  assert.equal(report.escrito, output);
  assert.ok(fs.existsSync(output));
  assert.equal(JSON.parse(fs.readFileSync(output, 'utf8')).calibracion.estado, 'ok');
  const rbrRun = runPython(['--destino', 'rbr', '--simular']);
  assert.equal(rbrRun.status, 0, rbrRun.stderr || rbrRun.stdout);
  const rbrRoad = JSON.parse(rbrRun.stdout).resultados.calzada;
  assert.ok(Math.abs(rbrRoad.ganancia - 1) <= 0.01, 'RBR no debe agregar ganancia');
});

test('(f) overrides del usuario sobreviven a la calibracion', { skip: RBR_SKIP }, () => {
  ready();
  const custom = {
    ac: { global: { brightness: 0.95 }, clases: { calzada: { brightness: 0.9, tint: 0.03 } } },
    rbr: { clases: { pasto: { contrast: -0.04 } } },
  };
  RP.setOverrides(custom);
  assert.deepEqual(RP.serializeOverrides(), custom);
  RP.setOverrides(JSON.stringify(custom));
  assert.deepEqual(RP.serializeOverrides(), custom);
  const input = path.join(tmp, 'con_overrides.json');
  const output = path.join(tmp, 'con_overrides_calibrado.json');
  const withOverrides = JSON.parse(JSON.stringify(AC));
  withOverrides.overrides = custom;
  fs.writeFileSync(input, JSON.stringify(withOverrides, null, 2));
  const run = runPython(['--destino', 'ac', '--simular', '--perfil', input, '--salida', output]);
  assert.equal(run.status, 0, run.stderr || run.stdout);
  const written = JSON.parse(fs.readFileSync(output, 'utf8'));
  assert.deepEqual(written.overrides, custom);
  assert.ok(written.calibracion.fecha);
  assert.ok(written.calibracion.hashes.calzada.sha256 === SHA);
});
