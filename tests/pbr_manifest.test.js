const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { punteroLFS } = require('./helpers/evidencia');

const root = path.join(__dirname, '..');
const manifestPath = path.join(root, 'docs', 'manifiesto_canales_ao_rough_h.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const app = fs.readFileSync(path.join(root, 'src', 'app.js'), 'utf8');

const diagnosticFiles = [
  'rg_west_dry_ao_rough_h.dds',
  'rg_east_dry_ao_rough_h.dds',
  'rg_gravel_loose_ao_rough_h.dds',
  'rg_track_compacted_ao_rough_h.dds',
];

test('manifiesto de *_ao_rough_h: evidencia medida, semántica desconocida, sin PBR', () => {
  assert.equal(manifest.schema, 'ao-rough-h-channel-manifest');
  assert.equal(manifest.semantics.status, 'unknown');
  assert.equal(manifest.semantics.measuredNotAssumed, true);
  assert.equal(manifest.export.pbrClaimed, false);
  assert.equal(manifest.export.aoRoughnessMetalnessSlots, false);
  assert.equal(manifest.export.roleInGenerator, 'none');
  assert.equal(manifest.consumption.mode, 'diagnostic-only');
  assert.equal(manifest.files.length, 4);

  const texturas = path.join(root, 'presets', 'pisos', 'ripio_rio_grande', 'texturas');
  for (const f of manifest.files) {
    const file = path.join(texturas, f.file);
    assert.ok(fs.existsSync(file), 'falta el PNG real ' + f.file);
    // SEG-06: presets/**/*.png va por Git LFS (.gitattributes). Sin `git lfs pull` el checkout
    // trae el puntero (~130 bytes): entonces se verifica el tamaño y el sha256 que declara el
    // puntero (son los del binario real), en vez de saltear. Con el binario bajado, se mide el archivo.
    const lfs = punteroLFS(file);
    if (lfs) {
      assert.equal(lfs.size, f.bytes, f.file + ': tamaño del puntero LFS');
      assert.equal(lfs.oid, f.sha256, f.file + ': sha256 del puntero LFS');
    } else {
      assert.equal(fs.statSync(file).size, f.bytes);
      assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex'), f.sha256);
    }
    assert.equal(f.colorType, 'RGB');
    assert.equal(f.width, 1024);
    assert.equal(f.height, 1024);
    assert.equal(f.channels.length, 3);
    assert.deepEqual(f.channels.map(c => c.name), ['R', 'G', 'B']);
    assert.match(f.sha256, /^[0-9a-f]{64}$/);
  }
});

test('los cuatro mapas se mantienen fuera de los roles ORM', () => {
  const libStart = app.indexOf('LIBNAMES: [');
  const prefStart = app.indexOf('PREF:', libStart);
  assert.ok(libStart >= 0 && prefStart > libStart, 'no se encontró la sección LIBNAMES');

  const libNames = app.slice(libStart, prefStart);

  for (const file of diagnosticFiles) {
    const escaped = file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    assert.doesNotMatch(
      libNames,
      new RegExp(escaped + '.{0,100}[\'"]orm_', 'i'),
      file + ' no debe clasificarse automáticamente como ORM'
    );
  }
});

test('PACK.get bloquea los mapas diagnósticos incluso con rol manual', () => {
  const start = app.indexOf('get(role) {');
  const end = app.indexOf('stats(cv) {', start);
  assert.ok(start >= 0 && end > start, 'no se encontró PACK.get(role)');

  const getter = app.slice(start, end);

  for (const file of diagnosticFiles) {
    assert.ok(getter.includes(file), 'PACK.get no protege ' + file);
  }

  assert.match(getter, /isDiagnostic\(i\.name\)/);
  assert.match(getter, /isDiagnostic\(i\.sourceName\)/);
  assert.match(getter, /if\s*\(isDiagnostic\(i\.name\)\s*\|\|\s*isDiagnostic\(i\.sourceName\)\)\s*return false/);
});

test('el generador conserva la medición diagnóstica y el soporte PBR legítimo', () => {
  assert.match(app, /AO_ROUGH_MANIFEST = \/\*AO_MANIFEST\*\/null/);
  assert.match(app, /reportAoRoughH\(got\)/);
  assert.match(app, /\baoMap\s*:/);
  assert.match(app, /\broughnessMap\s*:/);

  const build = fs.readFileSync(path.join(root, 'build.py'), 'utf8');
  assert.match(build, /AO_MANIFEST/);
});