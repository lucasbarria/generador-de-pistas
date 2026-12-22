// M3-ALT (15/12/2026): tests de COMPORTAMIENTO de la altimetría. Ejecutan el DEM real de src/app.js con teselas sintéticas
// (tests/helpers/m3_altimetria.js), el lector readGeoTIFF real con GeoTIFF sintéticos de origen conocido, src/altimetria.js y
// Core.buildRoute. Los datos son SINTÉTICOS (no geografía real), salvo los valores del geoide (grillas NGA, ver altimetria.js).
// Línea base f58a8e5 (capturada ANTES de tocar el código, con /tmp/altbase/cap.js = mismas cuentas de este archivo):
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./helpers/m3_altimetria.js');
const MS = require('./helpers/m3_superficies.js');
const T = require('./helpers/controles_template.js');
const Core = require('../src/core.js');
const ALT = require('../src/altimetria.js');

const BASE = {
  demCompleto: '53a354950fd137686e247179cc35cdf29d3b5ce1269a2b6bab36b364c3f175e5', // teselas de Copernicus completas
  demHuecos: '2fd6b28fb153013e17c1062721a82f05f98fd789666de9e7ee8005d398bb1cdf', // Copernicus con huecos completados con Terrarium
  mallas: '6bb48a601b9a4e93993f2fd76159d824db720206bce38775e77a367786978459', // Core.buildRoute (hSmooth 40) sobre el DEM completo
};
const copHuecos = (z, x, y) => { const a = H.copSint(z, x, y); for (let j = 0; j < 256; j++) for (let i = 0; i < 100; i++) a[j * 256 + i] = NaN; return a; };
async function dem({ cop = H.copSint, ter = H.terSint(), controles = {}, smoothM = 30 } = {}) {
  const D = H.cargarDEM({ cop, ter, controles }); D.lat0 = -53.8; D.smoothM = smoothM; await D.load(-53.806, -67.845, -53.794, -67.815, 14); return D;
}
function camino(D, extra = {}) {
  const P = Core.makeProj(-53.8, -67.83); let h0 = Infinity;
  for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) h0 = Math.min(h0, D.sample(-53.806 + 0.012 * i / 20, -67.845 + 0.03 * j / 20)); h0 = Math.floor(h0);
  const pts = []; for (let k = 0; k <= 30; k++) { const lon = -67.842 + 0.024 * k / 30, lat = -53.8 + 0.003 * Math.sin(k / 5); pts.push(P.fwd(lat, lon)); }
  return Core.buildRoute({ pts, closed: false, width: 7, hSmooth: 40, height: (x, y) => { const [la, lo] = P.inv(x, y); return D.sample(la, lo) - h0; }, ditch: 'both', ...extra });
}

// ---------- Regla dura: proyecto sin GeoTIFF con la configuración de un proyecto existente = misma geometría que f58a8e5 ----------
test('proyecto existente (sin «Unir fuentes», suavizado fijo): alturas del DEM y mallas idénticas a f58a8e5', async () => {
  const D = await dem();
  assert.equal(H.hashNums(H.muestrasDEM(D)), BASE.demCompleto);
  assert.equal(MS.hashMallas(camino(D).meshes), BASE.mallas);
  assert.equal(MS.hashMallas(camino(D, { perfilModo: 'clasico' }).meshes), BASE.mallas, '«Fijo» = la cuenta de siempre');
  const D2 = await dem({ cop: copHuecos }); assert.equal(H.hashNums(H.muestrasDEM(D2)), BASE.demHuecos);
  const D3 = await dem({ cop: copHuecos, controles: { altCostura: false } }); assert.equal(H.hashNums(H.muestrasDEM(D3)), BASE.demHuecos);
});
test('sin huecos, «Unir fuentes sin escalones» encendido no cambia nada (Copernicus completo)', async () => {
  const D = await dem({ controles: { altCostura: true } });
  assert.equal(H.hashNums(H.muestrasDEM(D)), BASE.demCompleto);
  assert.equal(D.used.ter, 0);
});
test('proyecto guardado sin los controles nuevos → «Unir fuentes» apagado y suavizado «Fijo» (valores que carga loadProject)', () => {
  const src = fs.readFileSync(path.join(H.ROOT, 'src', 'app.js'), 'utf8'), i = src.indexOf('const dv = { rod_on: true'), j = src.indexOf('}, IN = st.inputs', i);
  const dv = new Function('return ' + src.slice(i + 'const dv = '.length, j + 1))();
  assert.equal(dv.altCostura, false); assert.equal(dv.altPerfil, 'clasico');
  // proyectos NUEVOS: la plantilla trae «Unir fuentes» encendido y el suavizado «Fijo» (el valor de siempre)
  const C = T.leerControles(), c = id => C.find(x => x.id === id);
  assert.ok('checked' in c('altCostura').attrs, 'altCostura encendido por defecto en proyectos nuevos');
  assert.equal(c('hsmooth').attrs.value, '40'); assert.ok(c('altPerfil').opciones.find(o => o.selected).value === 'clasico');
});
test('persistencia: los controles de altimetría se guardan en el proyecto (inputs) y tienen ayuda', () => {
  const C = T.leerControles(), HELP = T.leerHELP();
  for (const id of ['demSrc', 'altCostura', 'altPerfil', 'altTipo', 'altDatum', 'altAlinear']) {
    const c = C.find(x => x.id === id); assert.ok(c, id); assert.ok(T.guardado(c), id + ' va en projectState().inputs');
    assert.ok(T.ayuda(c, HELP), id + ' con ayuda'); assert.notEqual(T.visibilidad(c), 'oculto', id + ' visible (el selector de fuente ya no está oculto)');
  }
});

// ---------- Fase A1: tipo de píxel del GeoTIFF ----------
test('GeoTIFF PixelIsArea y PixelIsPoint: el valor del píxel cae en su centro (antes PixelIsPoint quedaba corrido medio píxel)', async () => {
  const rd = H.lectorGeoTIFF(), W = 20, Hh = 10, g = new Float32Array(W * Hh); for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) g[j * W + i] = i * 10 + j;
  const sx = 0.001, sy = 0.001;
  for (const rt of [1, 2]) {
    const R = await rd(H.geotiff({ W, H: Hh, grid: g, x0: -68, y0: -53, sx, sy, rasterType: rt }), 't.tif');
    assert.equal(R.rasterType, rt);
    const lon00 = rt === 1 ? -68 + sx / 2 : -68, lat00 = rt === 1 ? -53 - sy / 2 : -53; // centro del píxel (0,0)
    assert.ok(Math.abs(R.sample(lat00 - 3 * sy, lon00 + 5 * sx) - 53) < 1e-6, 'píxel (5,3) = 53 en su centro, tipo ' + rt);
    assert.ok(Math.abs(R.sample(lat00 - 3.5 * sy, lon00 + 5.5 * sx) - (53 + 5 + 0.5)) < 1e-6, 'bilineal entre centros');
  }
  // la versión de f58a8e5 (restaba medio píxel siempre) se equivocaba con PixelIsPoint: 5 m de error en este raster
  const viejo = H.lectorGeoTIFF({ appSrc: fs.readFileSync(path.join(__dirname, 'fixtures', 'm3_altimetria_readgeotiff_f58a8e5.js'), 'utf8') });
  const Rv = await viejo(H.geotiff({ W, H: Hh, grid: g, x0: -68, y0: -53, sx, sy, rasterType: 2 }), 't.tif');
  assert.ok(Math.abs(Rv.sample(-53 - 3 * sy, -68 + 5 * sx) - 53) > 4, 'el lector viejo daba otro valor (medio píxel corrido)');
});
test('GeoTIFF con NoData: el hueco no tiene altura propia y el DEM usa la capa de abajo (no 0 m)', async () => {
  const rd = H.lectorGeoTIFF(), W = 40, Hh = 40, g = new Float32Array(W * Hh).fill(50); for (let j = 10; j < 20; j++) for (let i = 10; i < 20; i++) g[j * W + i] = -9999;
  const R = await rd(H.geotiff({ W, H: Hh, grid: g, x0: -67.84, y0: -53.795, sx: 0.0005, sy: 0.0003, rasterType: 1, nodata: -9999 }), 'mde.tif');
  const la = -53.795 - 15 * 0.0003, lo = -67.84 + 15 * 0.0005;
  assert.ok(!Number.isFinite(R.sample(la, lo)), 'NoData → sin valor');
  const D = await dem(); ALT.prepararCapa(R, { tipo: 'mdear', alinear: false }); D.custom.push(R);
  const v = D.sample(la, lo), b = D.baseSample(la, lo); assert.ok(Math.abs(v - b) < 1e-9, `en el hueco manda la base (${v} vs ${b})`);
  assert.equal(D.sampleInfo(la, lo).src, 'Copernicus GLO-30');
});

// ---------- Fase A2/A3: huecos y costura Copernicus/Terrarium ----------
test('huecos sin dato en ninguna fuente: con «Unir fuentes» se interpolan y quedan ESTIMADOS con más incertidumbre; sin la opción, 0 m marcado', async () => {
  const terH = (z, x, y) => { const a = H.terSint()(z, x, y); for (let j = 100; j < 140; j++) for (let i = 0; i < 40; i++) a[j * 256 + i] = NaN; return a; };
  const P = ALT.procesarTesela(copHuecos(14, 0, 0), terH(14, 0, 0), { costura: false });
  assert.equal(P.info.cero, 1600); assert.equal(P.mapa[120 * 256 + 20], ALT.SRC.CERO); assert.equal(P.a[120 * 256 + 20], 0);
  const D = await dem({ cop: copHuecos, ter: terH, controles: { altCostura: true }, smoothM: 0 });
  assert.equal(D.huecos.cero, 0); assert.ok(D.huecos.interp > 0, 'huecos contados');
  // un punto en el medio de un hueco: altura razonable (no 0 m) y marcada como estimada
  const [tx, ty] = [...D.tiles.keys()][0].split(',').map(Number), n = 2 ** 14 * 256, X = tx * 256 + 20.5, Y = ty * 256 + 120.5;
  const lon = X / n * 360 - 180, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * Y / n))) * 180 / Math.PI;
  const I = D.sampleInfo(lat, lon), h = D.sample(lat, lon);
  assert.equal(I.estimado, true); assert.equal(I.src, 'Sin dato (interpolado)'); assert.ok(I.sigma > ALT.FUENTES.cop.sigma, 'σ mayor que la del dato medido');
  assert.ok(Math.abs(h - H.relieve(lat, lon)) < 3, `interpolado cerca del relieve (${h.toFixed(2)} vs ${H.relieve(lat, lon).toFixed(2)})`);
});
test('costura Copernicus → Terrarium: con «Unir fuentes» el escalón es < 0,3 m (sin la opción, ~1,15 m del desfase de datum)', async () => {
  const ter = H.terSint(1.15);
  // escalón = diferencia de nivel (contra el relieve verdadero) entre el lado Copernicus (columnas 84–89) y el lado Terrarium (101–106)
  // del borde del hueco (columna 100), fila por fila; se toma la mediana de cada lado para no medir el ruido propio de Terrarium
  const med = a => a.slice().sort((p, q) => p - q)[a.length >> 1];
  const escalon = D => {
    let max = 0; for (const [k] of D.tiles) { const [tx, ty] = k.split(',').map(Number), n = 2 ** 14 * 256;
      for (let j = 20; j < 240; j += 20) { const Y = ty * 256 + j + 0.5, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * Y / n))) * 180 / Math.PI, err = i => { const lon = (tx * 256 + i + 0.5) / n * 360 - 180; return D.sample(lat, lon) - H.relieve(lat, lon); };
        const cop = [84, 85, 86, 87, 88, 89].map(err), ter = [101, 102, 103, 104, 105, 106].map(err); max = Math.max(max, Math.abs(med(ter) - med(cop))); } }
    return max; };
  const Dno = await dem({ cop: copHuecos, ter, smoothM: 0 }), Dsi = await dem({ cop: copHuecos, ter, controles: { altCostura: true }, smoothM: 0 });
  const eNo = escalon(Dno), eSi = escalon(Dsi);
  assert.ok(eNo > 0.9, `sin alinear: escalón ${eNo.toFixed(2)} m`);
  assert.ok(eSi < 0.3, `alineado con transición: escalón ${eSi.toFixed(3)} m`);
  assert.ok(Math.abs(Dsi.terDesfase + 1.15) < 0.1, `desfase medido ${Dsi.terDesfase}`);
  assert.equal(Dsi.sampleInfo(-53.8, -67.83).datum.startsWith('EGM2008') || Dsi.sampleInfo(-53.8, -67.83).src === 'Copernicus GLO-30', true);
});

// ---------- Fase B: capas propias con datum, desfase y transición ----------
test('capa propia (MDE-Ar, SRVN16, +1,42 m de sesgo) sobre la mitad de la zona: se alinea y el borde no tiene escalón', async () => {
  const rd = H.lectorGeoTIFF(), sx = 0.0003, sy = 0.0002, W = 60, Hh = 70, x0 = -67.845, y0 = -53.793, g = new Float32Array(W * Hh);
  for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) g[j * W + i] = H.relieve(y0 - (j + 0.5) * sy, x0 + (i + 0.5) * sx) + 1.42;
  const mk = async () => rd(H.geotiff({ W, H: Hh, grid: g, x0, y0, sx, sy, rasterType: 1 }), 'mdear.tif');
  const lat = -53.8, borde = x0 + W * sx; // la capa termina en lon = borde
  const salto = D => { let m = 0, prev = null; for (let lo = borde - 0.003; lo < borde + 0.001; lo += 0.00002) { const e = D.sample(lat, lo) - H.relieve(lat, lo); if (prev != null) m = Math.max(m, Math.abs(e - prev)); prev = e; } return m; };
  const caja = { s: -53.806, w: -67.845, n: -53.794, e: -67.815 };
  const D1 = await dem(); const R1 = await mk(); ALT.prepararCapa(R1, { tipo: 'mdear', alinear: true }); D1.custom.push(R1); D1.alinearCapas(caja);
  assert.ok(Math.abs(R1.capa.desfase + 1.42) < 0.15, `desfase medido ${R1.capa.desfase}`); assert.equal(R1.capa.datum, 'SRVN16'); assert.equal(R1.capa.datumOk, false, 'SRVN16 sin modelo embebido: se dice');
  assert.ok(salto(D1) < 0.3, `con alineación y transición: salto ${salto(D1).toFixed(3)} m`);
  const adentro = [lat, x0 + 10 * sx]; assert.ok(Math.abs(D1.sample(...adentro) - (R1.sample(...adentro) + R1.capa.desfase)) < 1e-9, 'lejos del borde manda la capa (sin promedio)');
  const I = D1.sampleInfo(...adentro); assert.equal(I.src, 'mdear.tif'); assert.equal(I.resM, R1.capa.resM); assert.ok(I.resM >= R1.resM, "el eje más grueso"); assert.ok(I.sigma >= 2);
  // sin alinear: el escalón de 1,42 m del sesgo queda (y el panel lo dice); la transición solo lo reparte
  const D2 = await dem(); const R2 = await mk(); ALT.prepararCapa(R2, { tipo: 'mdear', alinear: false, transicionM: 0.01 }); D2.custom.push(R2);
  assert.ok(salto(D2) > 1, `sin alinear ni transición: ${salto(D2).toFixed(2)} m`);
});
test('datum: EGM96 y elipsoide → EGM2008 con la grilla embebida; fuera de Tierra del Fuego no se inventa', () => {
  // PF28N (Río Grande, red altimétrica provincial): N EGM2008 = 12,49 m (grilla NGA de 2,5′, validacion_puntos_fijos_srvn16.json)
  const el = ALT.aEGM2008('elipsoide', -53.82644, -67.80808); assert.ok(el.ok && Math.abs(el.dz + 12.49) < 0.1, String(el.dz));
  const e96 = ALT.aEGM2008('EGM96', -53.82644, -67.80808); assert.ok(e96.ok && Math.abs(e96.dz) < 0.15, String(e96.dz));
  const tol = ALT.aEGM2008('EGM96', -54.51, -67.19); assert.ok(tol.dz > 0.4 && tol.dz < 0.7, 'Tolhuin ≈ +0,55 m: ' + tol.dz);
  for (const d of ['EGM96', 'elipsoide']) { const f = ALT.aEGM2008(d, -34.6, -58.4); assert.equal(f.ok, false); assert.equal(f.dz, 0); }
  assert.equal(ALT.aEGM2008('SRVN16', -53.8, -67.8).ok, false); assert.equal(ALT.aEGM2008('EGM2008', 0, 0).dz, 0);
  // una capa en EGM96 sin alinear: su valor se lleva a EGM2008
  const R = { resM: 30, latC: -54.51, lonC: -67.19, W: 2, H: 2, grid: new Float32Array(4).fill(10), sample: () => 10, toPix: () => [0.5, 0.5] };
  ALT.prepararCapa(R, { tipo: 'otro', datum: 'EGM96', alinear: false }); assert.ok(Math.abs(ALT.valorCapa(R, -54.51, -67.19) - (10 + tol.dz)) < 1e-9);
});

// ---------- Fase D: suavizado del perfil ----------
test('suavizado «Según la fuente» conserva una loma de 60 m; el fijo (40 m) la achata; por defecto no cambia', () => {
  const PTS = []; for (let d = 0; d <= 1200; d += 20) PTS.push([d, 0]);
  const loma = x => (Math.abs(x - 600) < 30 ? 1.5 * 0.5 * (1 + Math.cos(2 * Math.PI * (x - 600) / 60)) : 0); // loma de 60 m y 1,5 m de alto
  const base = { pts: PTS, closed: false, width: 7, hSmooth: 40, height: x => 10 + loma(x), ditch: 'none', profileOnly: true };
  const alto = r => Math.max(...r.hs) - 10;
  const fijo = Core.buildRoute(base), ras = Core.buildRoute({ ...base, perfilModo: 'rasantes', perfilResAt: () => 30 });
  assert.ok(alto(fijo) < 0.8, `fijo: ${alto(fijo).toFixed(2)} m de 1,5`);
  assert.ok(alto(ras) > 1.3, `según la fuente: ${alto(ras).toFixed(2)} m de 1,5`);
  assert.equal(ras.perfilInfo.modo, 'rasantes'); assert.equal(fijo.perfilInfo, null);
  // con un archivo fino (5 m) la semiventana baja a 5 m: la loma queda casi entera
  const fino = Core.buildRoute({ ...base, perfilModo: 'rasantes', perfilResAt: () => 5 }); assert.ok(alto(fino) > 1.45, String(alto(fino)));
  // métrica de aceptación de la propuesta: mismas crestas ≥ 1 m que el dato
  assert.equal(ALT.crestas(ras.hs, 1), ALT.crestas(ras.raw, 1)); assert.equal(ALT.crestas(fijo.hs, 1), 0);
  // donde hay GPS se usa hSmooth como semiventana
  const gps = Core.buildRoute({ ...base, perfilModo: 'rasantes', perfilResAt: () => 30, roadH: () => null }); assert.deepEqual(gps.hs, ras.hs);
});
test('respuesta del suavizado por largo de loma (la tabla de IMPLEMENTADO.md)', () => {
  const fijo = a => { let h = a; for (let p = 0; p < 3; p++) h = Core.smooth1D(h, 10, false, false); return h; }, ras = a => ALT.suavRasantes(a, 2, false, 30);
  for (const [L, f, r] of [[50, 0.45, 0.8], [60, 0.55, 0.88], [100, 0.75, 0.97]]) {
    assert.ok(ALT.respuestaLoma(fijo, L, 2) < f, `fijo ${L} m`); assert.ok(ALT.respuestaLoma(ras, L, 2) > r, `rasantes ${L} m`); }
  // escalones de 0,5 m cada 30 m (terrazas del remuestreo): no aumenta la pendiente máxima
  const b = []; for (let i = 0; i < 600; i++) b.push(Math.floor(i * 2 / 30) * 0.5);
  assert.ok(ALT.perfilStats(ras(b), 2).pendMax <= ALT.perfilStats(b, 2).pendMax + 1e-9);
});
test('métricas y saltos del perfil: desnivel con histéresis, crestas y anomalías registradas (no borradas)', () => {
  const h = []; for (let i = 0; i < 500; i++) h.push(5 * Math.sin(i * 2 / 150) + (i === 250 ? 9 : 0));
  const st = ALT.perfilStats(h, 2); assert.ok(st.max > 8 && st.crestas >= 2 && st.subida > 10, JSON.stringify(st));
  const an = ALT.anomalias(h, 2, 2); assert.equal(an.length, 1); assert.equal(an[0].i, 250); assert.equal(h[250] > 8, true, 'el dato no se tocó');
});
test('cobertura del IGN: % del recorrido dentro de las cajas de las hojas (respuesta del WFS, sin red)', () => {
  const src = fs.readFileSync(path.join(H.ROOT, 'src', 'app.js'), 'utf8'), i = src.indexOf('function altCoberturaIGN('), j = src.indexOf('\nconst IGN_WFS', i);
  const cob = new Function(src.slice(i, j) + '\nreturn altCoberturaIGN;')();
  // forma real de la respuesta (consulta del 15/12/2026 al WFS del IGN, Río Grande)
  const fs5 = [{ type: 'Feature', id: 'mde_5m.3886', geometry: null, properties: { nombre: '0029 - 2015 - Ciudades - Rio Grande', proyecto: 'MDE 5m', archivo: '5369-36-1-d.img' }, bbox: [-67.8748507, -53.83335191, -67.74997481, -53.74998153] }];
  const pts = [[-53.80, -67.80], [-53.80, -67.86], [-53.79, -67.76], [-53.70, -67.80]];
  const r = cob([{ capa: 'mde_5m', features: fs5 }, { capa: 'mdt_50cm', features: [] }], pts);
  assert.equal(r.length, 1); assert.equal(r[0].capa, 'mde_5m'); assert.deepEqual(r[0].hojas, ['5369-36-1-d.img']); assert.equal(r[0].pct, 0.75);
});
