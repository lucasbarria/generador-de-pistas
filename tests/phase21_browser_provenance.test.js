// Regresión GT-2: en el bundle del navegador no existe require/CommonJS.
// Se ejecuta geotiff.js en un contexto vm sin require ni module, con un global
// Reconstruction.addChange, y se comprueba que la importación queda registrada.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'recon', 'geotiff.js'), 'utf8');

function browserContext(withGlobalRecorder) {
  const sandbox = { console, JSON, Date, Object, Array, Map, Math, Number, String, Boolean, Error, Promise };
  sandbox.globalThis = sandbox;
  sandbox.calls = [];
  if (withGlobalRecorder) {
    sandbox.Reconstruction = {
      addChange(project, change) {
        sandbox.calls.push(change);
        project.changes.push(Object.assign({ at: '2026-11-20T00:00:00Z', reversible: true }, change));
      },
    };
  }
  vm.runInNewContext(source, sandbox, { filename: 'geotiff.js' });
  return sandbox;
}

function fixture() {
  const project = { elevation: { samples: [], rasters: [] }, changes: [], updatedAt: null };
  const meta = {
    id: 'SINTETICO_BROWSER', filename: 'SINTETICO_browser.tif', obtainedAt: '2026-11-20T00:00:00Z',
    crs: { code: 'EPSG:4326', label: 'WGS 84', kind: 'geographic', known: true },
    verticalUnits: { code: 9001, label: 'metre', known: true },
    horizontalUnits: { code: 9102, label: 'degree', known: true },
    resolution: { x: 0.001, y: 0.001, meters: 111.32 },
    quality: { confidence: 0.9, warnings: [] },
    layer: 'geographic-base',
  };
  const samples = [{
    lat: -54.627, lon: -67.245, elevation: 100, provenance: 'measured', confidence: 0.9,
    source: { kind: 'geotiff', verticalUnits: 'metre', resolutionMeters: 111.32, filename: meta.filename },
  }];
  return { project, meta, samples };
}

test('GT-2: sin require, el registro usa el global del navegador y no calla errores', () => {
  const sandbox = browserContext(true);
  assert.equal(typeof sandbox.require, 'undefined');
  assert.equal(typeof sandbox.module, 'undefined');
  const { project, meta, samples } = fixture();
  const result = sandbox.Recon.attachRaster(project, { meta }, samples, { changeLabel: 'carga en navegador' });
  assert.equal(result.recordedBy, 'global');
  assert.equal(sandbox.calls.length, 1);
  assert.equal(project.changes.length, 1);
  assert.equal(project.changes[0].kind, 'geotiff-import');
  assert.equal(project.changes[0].detail, 'carga en navegador');
  assert.equal(project.changes[0].rasterId, meta.id);
  assert.equal(project.elevation.samples[0].rasterId, meta.id);
});

test('GT-2: sin global ni require falla explícitamente (sin fallback silencioso)', () => {
  const sandbox = browserContext(false);
  const { project, meta, samples } = fixture();
  assert.throws(
    () => sandbox.Recon.attachRaster(project, { meta }, samples, { changeLabel: 'sin registro' }),
    /No hay un registro de cambios disponible/,
  );
  assert.equal(project.changes.length, 0);
});
