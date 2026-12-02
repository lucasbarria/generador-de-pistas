// Regresión GT-1: importación de dos y tres GeoTIFF sintéticos en memoria.
// SYNTHETIC TEST DATA: no son datos geográficos reales ni del piloto Aguas Blancas.
const test = require('node:test');
const assert = require('node:assert/strict');

if (typeof globalThis.Worker === 'undefined') globalThis.Worker = class { constructor() { throw new Error('worker no disponible'); } };
if (typeof globalThis.self === 'undefined') globalThis.self = globalThis;

const G = require('../src/vendor/geotiff.js');
require('../src/vendor/proj4.js');
const M = require('../src/recon/model.js');
const R = require('../src/recon/geotiff.js');

const KEYS = [1, 1, 0, [[2048, 4326], [2054, 9102], [4099, 9001]].length,
  ...[[2048, 4326], [2054, 9102], [4099, 9001]].flatMap(([id, value]) => [id, 0, 1, value])];
const ORIGIN_X = -67.245;
const ORIGIN_Y = -54.627;

async function openRaster(values, size, scale, filename, obtainedAt) {
  const metadata = {
    width: size, height: size,
    ModelPixelScale: [scale, scale, 0],
    ModelTiepoint: [0, 0, 0, ORIGIN_X, ORIGIN_Y, 0],
    GeoKeyDirectory: KEYS,
    GeographicTypeGeoKey: 4326,
  };
  const buffer = await G.writeArrayBuffer(values, metadata);
  return R.openGeoTIFF(buffer, { filename, obtainedAt });
}

function coords(size, scale, offsetLon, offsetLat) {
  const out = [];
  for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) {
    out.push([ORIGIN_Y - row * scale - offsetLat, ORIGIN_X + col * scale + offsetLon]);
  }
  return out;
}

test('GT-1: dos y tres GeoTIFF acumulan muestras con rasterId y procedencia', async () => {
  const a = await openRaster(Array.from({ length: 9 }, (_, i) => 100 + i), 3, 0.001, 'SINTETICO_A.tif', '2026-11-20T00:00:00Z');
  const b = await openRaster(Array.from({ length: 25 }, (_, i) => 200 + i), 5, 0.0005, 'SINTETICO_B.tif', '2026-11-20T01:00:00Z');
  const c = await openRaster(Array.from({ length: 4 }, (_, i) => 50 + i), 2, 0.002, 'SINTETICO_C.tif', '2026-11-20T02:00:00Z');

  const project = M.blankProject({ name: 'SYNTHETIC TEST DATA · rasters múltiples' });
  const sa = await R.sampleRaster(a, coords(3, 0.001, 0.00025, 0.00025), { interpolation: 'bilinear' });
  assert.equal(sa.samples.length, 9, 'el raster A debe muestrear 9 puntos propios');
  const first = R.attachRaster(project, a, sa.samples, { changeLabel: 'A sintético' });
  assert.equal(first.samples, 9);
  assert.equal(project.changes.length, 1);
  assert.equal(project.changes[0].kind, 'geotiff-import');
  assert.equal(project.elevation.provider, 'geotiff-local');

  const sb = await R.sampleRaster(b, coords(5, 0.0005, 0, 0), { interpolation: 'bilinear' });
  assert.equal(sb.samples.length, 25);
  const second = R.attachRaster(project, b, sb.samples, { changeLabel: 'B sintético' });
  assert.equal(project.elevation.rasters.length, 2);
  assert.equal(second.samples, 34, '9 propios de A + 25 de B, sin perder los primeros');
  assert.equal(project.elevation.provider, 'geotiff-local-multiple');
  assert.match(project.elevation.dataset, /SINTETICO_A\.tif · SINTETICO_B\.tif/);
  assert.ok(Math.abs(project.elevation.resolutionMeters - b.meta.resolution.meters) < 1e-9);
  assert.ok(project.elevation.samples.every(s => s.rasterId && s.source && s.source.kind === 'geotiff'));
  assert.equal(project.changes.length, 2);

  const sc = await R.sampleRaster(c, coords(2, 0.002, 0, 0).concat([
    [ORIGIN_Y - 0.0029, ORIGIN_X + 0.0029],
    [ORIGIN_Y - 0.001, ORIGIN_X + 0.001],
  ]), { interpolation: 'bilinear' });
  assert.equal(sc.samples.length, 6);
  const third = R.attachRaster(project, c, sc.samples, { changeLabel: 'C sintético' });
  assert.equal(project.elevation.rasters.length, 3);
  assert.equal(third.samples, 35, 'se conservan los 34 anteriores y C aporta 1 punto nuevo');
  assert.equal(third.superseded, 5, 'los 5 puntos compartidos con B quedan resueltos');
  assert.equal(project.elevation.rasterSelection.policy, 'finer-resolution-wins');
  assert.equal(project.elevation.rasterSelection.selected, 35);

  // En un punto compartido gana B (resolución 0.0005°) por delante de A (0.001°) y C (0.002°).
  const shared = project.elevation.samples.find(s => s.lat === ORIGIN_Y && s.lon === ORIGIN_X);
  assert.ok(shared, 'debe existir el punto compartido');
  assert.equal(shared.rasterId, b.meta.id);
  assert.equal(shared.elevation, 200);
  assert.equal(shared.source.verticalUnits, 'metre');

  // Reimportar el mismo raster no duplica muestras ni cambia el ganador.
  const again = R.attachRaster(project, a, sa.samples, { changeLabel: 'A reimportado' });
  assert.equal(again.samples, 35);
  assert.equal(project.elevation.rasters.length, 3);
  assert.equal(project.changes.length, 4);

  const loaded = M.normalizeProject(JSON.parse(JSON.stringify(project)));
  assert.equal(loaded.elevation.rasters.length, 3);
  assert.equal(loaded.elevation.samples.length, 35);
  assert.equal(loaded.elevation.rasterSelection.policy, 'finer-resolution-wins');
  assert.ok(loaded.elevation.samples.every(s => s.rasterId));
});

test('GT-1: no se mezclan rasters con unidades verticales incompatibles', async () => {
  const a = await openRaster([1, 2, 3, 4], 2, 0.001, 'SINTETICO_OK.tif');
  const bad = JSON.parse(JSON.stringify(a));
  bad.meta.id = 'SINTETICO_BAD';
  bad.meta.verticalUnits = { code: 32767, label: null, known: false };
  const project = M.blankProject({ name: 'SYNTHETIC TEST DATA · unidades incompatibles' });
  R.attachRaster(project, a, [
    { lat: ORIGIN_Y, lon: ORIGIN_X, elevation: 1, confidence: 0.9, source: { kind: 'geotiff', verticalUnits: 'metre', resolutionMeters: 111 } },
  ]);
  assert.throws(
    () => R.attachRaster(project, bad, [
      { lat: ORIGIN_Y, lon: ORIGIN_X, elevation: 3, confidence: 0.9, source: { kind: 'geotiff', verticalUnits: 'unknown', resolutionMeters: 55 } },
    ]),
    /unidades verticales|CRS|compatibles/i,
  );
  assert.equal(project.elevation.rasters.length, 1, 'el raster incompatible no se agregó');
});
