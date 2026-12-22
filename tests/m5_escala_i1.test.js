// M5-I1 (15/12/2026): topes por km en lugar de topes globales (árboles completos AMAX, simples BMAX, biblioteca, cantidad total de
// árboles y zoom del modelo de elevación). Regla: con recorridos de ≤ 8 km la salida es IDÉNTICA a la de antes (aunque el tope ya
// actúe); más largo, el tope crece con el largo para que el detalle por km no baje. Ver docs/misiones/mision5_2026_12_15/IMPLEMENTADO_I1_I3.md.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const path = require('path');
global.window = global.window || {};
const Core = require(path.join(__dirname, '..', 'src', 'core.js'));

// mismo bosque sintético que tests/memoria_vegetacion_fase3.test.js (240 × 240 m, mitad bosque cerrado)
function bosque(largo) {
  const res = 2, bbox = { minx: 0, miny: -120, maxx: largo, maxy: 120 }, nx = largo / res + 1, ny = 240 / res + 1;
  const H = new Float32Array(nx * ny), need = new Uint8Array(nx * ny).fill(1);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) H[j * nx + i] = Math.sin(i * 0.05) * 3 + j * 0.1;
  const segs = []; for (let x = 0; x < largo; x += 10) segs.push([x, 0, x + 10, 0, 0, 0, 3, 0, 0, 0, 0]);
  return { ter: { nx, ny, H, need }, bbox, res, segs };
}
const arboles = extra => Core.buildTrees({ ...bosque(240), base: 3, maxTrees: 100000, logs: true, leafVar: true, lean: 0, windAz: 0, seed: 7, jitter: 1.35, edgeBoost: 3, edgeShrub: 0.55,
  spacingAt: x => (x < 120 ? 3.6 : 11) / Math.sqrt(1.8),
  kindAt: (x, y) => { const r = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1; return r < 0.2 ? 0 : r > 0.8 ? 2 : 1; }, ...extra }, () => {});
const firma = tr => { const h = crypto.createHash('sha256'); for (const m of tr.meshes) h.update(JSON.stringify([m.name, m.mat, m.v, m.uv, m.f, m.n || null, m.lod || null, m.blocks || null, !!m.pvHide])); return h.digest('hex'); };
// firma del bosque sin inclinación medida con src/core.js de dbcfc33 (la misma de memoria_vegetacion_fase3.test.js)
const FIRMA_ANTES = '5da88b55033e6bae74feda4a5eb24383ce64a69a93ce7fb8672d58312bd02d99';

test('topePorKm: hasta 8 km el tope de siempre; más largo, proporcional al largo', () => {
  for (const km of [undefined, 0, 0.5, 2, 5, 8]) assert.equal(Core.topePorKm(1800, km), 1800, `km=${km}`);
  assert.equal(Core.KM_REF, 8);
  assert.equal(Core.topePorKm(1800, 16), 3600);
  assert.equal(Core.topePorKm(1800, 50), 11250);
  assert.equal(Core.topePorKm(400, 50) / 50, 400 / 8, 'biblioteca: 50 por km, igual que a 8 km');
  assert.equal(Core.topePorKm(60000, 20) / 20, 60000 / 8, 'cantidad de árboles: la misma por km que a 8 km');
});

test('buildTrees: con km ≤ 8 las mallas son idénticas a las de antes (firma de dbcfc33)', async () => {
  for (const km of [undefined, 1, 8]) assert.equal(firma(await arboles({ km })), FIRMA_ANTES, `km=${km}`);
});

test('buildTrees: donde el tope ya actúa, ≤ 8 km no cambia y arriba de 8 km crece con el largo', async () => {
  // tope chico para que actúe en el bosque de prueba (hay ~cientos de árboles a ≤ 40 m del camino)
  const base = await arboles({ max3d: 40, maxSimple: 150 });
  for (const km of [2, 8]) { const t = await arboles({ max3d: 40, maxSimple: 150, km }); assert.equal(firma(t), firma(base), `km=${km}: misma salida que sin km`); }
  const largo = await arboles({ max3d: 40, maxSimple: 150, km: 16 });
  const nA = t => t.n3d + t.nShrub + t.nLogs; // nivel A (3D completo a ≤ 40 m): árboles, arbustos y troncos caídos
  assert.equal(nA(base), 40, 'a ≤ 8 km el tope del nivel A actúa (40)');
  assert.equal(nA(largo), 80, 'a 16 km el tope es el doble (80): mismos completos por km');
  assert.equal(largo.nSimple, 300, 'simples: 150 → 300');
  assert.equal(base.nSimple, 150);
  assert.ok(largo.planesNear < base.planesNear, `menos árboles de lámina a ≤ 40 m del camino (${largo.planesNear} < ${base.planesNear})`);
});

// eje SINTÉTICO de 50 km (zigzag diagonal en Tierra del Fuego, solo para contar teselas; no se descarga nada)
function ejeSintetico(km) {
  const ll = []; let lat = -53.80, lon = -67.95; const paso = 100 / 111320;
  for (let d = 0; d <= km * 1000; d += 100) { const k = Math.floor(d / 4000); lat += (k % 2 ? 0.3 : 0.9) * paso; lon += (k % 2 ? 0.9 : 0.3) * paso / Math.cos(lat * Math.PI / 180); ll.push([lat, lon]); }
  return ll;
}
function cuentaCaja(ll, z, margen) {
  const lats = ll.map(p => p[0]), lons = ll.map(p => p[1]), pad = (margen + 60) / 111320, padLon = pad / Math.cos(lats[0] * Math.PI / 180);
  const s = Math.min(...lats) - pad, n = Math.max(...lats) + pad, w = Math.min(...lons) - padLon, e = Math.max(...lons) + padLon, N = 256 * 2 ** z;
  const px = (la, lo) => [(lo + 180) / 360 * N, (1 - Math.log(Math.tan(la * Math.PI / 180) + 1 / Math.cos(la * Math.PI / 180)) / Math.PI) / 2 * N];
  const [x0, y0] = px(n, w).map(v => Math.floor(v / 256)), [x1, y1] = px(s, e).map(v => Math.floor(v / 256));
  return (x1 - x0 + 3) * (y1 - y0 + 3);
}

test('zoomDEM: con ≤ 500 teselas en el rectángulo, igual que antes (sin corredor)', () => {
  const ll = ejeSintetico(8);
  for (const z0 of [12, 13, 14, 15]) {
    let zViejo = z0; while (zViejo > 10 && cuentaCaja(ll, zViejo, 150) > 500) zViejo--;
    const r = Core.zoomDEM(z0, 8, z => cuentaCaja(ll, z, 150), z => Core.teselasCorredor(ll, z, 210));
    assert.equal(r.z, zViejo); assert.equal(r.corredor, null, `z0=${z0}: 8 km no usa corredor`);
  }
});

test('zoomDEM: un recorrido de 50 km ya no baja el zoom; pide solo las teselas del corredor', () => {
  const ll = ejeSintetico(50);
  let zViejo = 15; while (zViejo > 10 && cuentaCaja(ll, zViejo, 150) > 500) zViejo--;
  assert.ok(zViejo < 15, `antes bajaba el zoom (z${zViejo}) con ${cuentaCaja(ll, 15, 150)} teselas en el rectángulo`);
  const r = Core.zoomDEM(15, 50, z => cuentaCaja(ll, z, 150), z => Core.teselasCorredor(ll, z, 210));
  assert.equal(r.z, 15, 'mantiene z15');
  assert.ok(r.corredor.size <= Core.topePorKm(500, 50) && r.corredor.size < cuentaCaja(ll, 15, 150) / 3, `corredor ${r.corredor.size} teselas`);
  // toda estación del eje (y su margen) cae en una tesela pedida
  const N = 256 * 2 ** 15, D = Math.PI / 180;
  for (const [la, lo] of ll) for (const [dla, dlo] of [[0, 0], [210 / 111320, 0], [-210 / 111320, 0], [0, 210 / 111320 / Math.cos(la * D)], [0, -210 / 111320 / Math.cos(la * D)]]) {
    const a = la + dla, b = lo + dlo, X = Math.floor((b + 180) / 360 * N / 256), Y = Math.floor((1 - Math.log(Math.tan(a * D) + 1 / Math.cos(a * D)) / Math.PI) / 2 * N / 256);
    assert.ok(r.corredor.has(X + ',' + Y), `falta la tesela ${X},${Y}`);
  }
});
