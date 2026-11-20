// Regresión OV-1: SYNTHETIC TEST DATA de red (fetch inyectado). No contacta Overpass real.
const test = require('node:test');
const assert = require('node:assert/strict');

const N = require('../src/recon/networks.js');
const CENTER = { lat: -54.6266558, lon: -67.2432701 };

function okJson(value) {
  return { ok: true, status: 200, text: async () => JSON.stringify(value) };
}

function baseOptions(fetchImpl) {
  return {
    fetch: fetchImpl,
    instances: ['https://a.test/api/interpreter'],
    cache: new Map(),
    retries: 1,
    jitter: false,
    sleep: async () => {},
  };
}

test('OV-1: el radio inicial de la UI (1000 m) no se rechaza localmente y se consulta por lotes', async () => {
  let calls = 0;
  const shared = { type: 'way', id: 4242, lat: CENTER.lat, lon: CENTER.lon, tags: { natural: 'wood' } };
  const result = await N.overpassNear(CENTER.lat, CENTER.lon, baseOptions(async () => {
    calls++;
    return okJson({ elements: [shared] }); // mismo elemento en todos los sectores: debe deduplicarse
  }));
  assert.equal(result.sectorCount, 28, '1000 m a -54.63° con span 0.005° da 7×4 sectores');
  assert.equal(result.batchCount, 2);
  assert.equal(result.concurrency, 2);
  assert.equal(calls, 28, 'todos los sectores llegan a la request inyectada');
  assert.equal(result.elements.length, 1, 'un elemento repetido no se duplica');
  assert.equal(result.status, 'ok');
  assert.equal(result.unavailable, false);
  assert.equal(result.degraded, false);
  assert.equal(result.empty, false);
});

test('OV-1: errores parciales de servicio no se informan como resultados vacíos', async () => {
  let calls = 0;
  const result = await N.overpassNear(CENTER.lat, CENTER.lon, baseOptions(async () => {
    calls++;
    if (calls <= 3) return { ok: false, status: 502, text: async () => 'bad gateway' };
    return okJson({ elements: [{ type: 'node', id: calls, lat: CENTER.lat, lon: CENTER.lon, tags: { landuse: 'grass' } }] });
  }));
  assert.equal(calls, 28);
  assert.equal(result.unavailableSectors, 3);
  assert.equal(result.unavailable, false, 'hubo sectores que sí respondieron');
  assert.equal(result.degraded, true);
  assert.equal(result.status, 'partial-service-error');
  assert.equal(result.empty, false);
  assert.ok(result.elements.length > 0);
  assert.ok(result.errors.some(e => /service-error.*502/.test(e)));
});

test('OV-1: sin allowBatching se conserva el límite local previo', () => {
  const bbox = N.bboxAround ? N.bboxAround(CENTER, 1000) : null;
  // bboxAround no es público: se construye el mismo bbox con la constante documentada.
  const box = bbox || [CENTER.lon - 0.01552, CENTER.lat - 0.00899, CENTER.lon + 0.01552, CENTER.lat + 0.00899];
  assert.throws(
    () => N.splitBboxIntoSectors(box, { maxSpanDeg: 0.005, maxSectors: 16, allowBatching: false }),
    /sectores supera el máximo de 16/,
  );
  const batched = N.splitBboxIntoSectors(box, { maxSpanDeg: 0.005, maxSectors: 16, allowBatching: true });
  assert.equal(batched.length, 28);
});
