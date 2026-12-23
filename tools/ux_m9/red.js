// UX M9 (22/12/2026): respuestas de red para probar el mapa sin depender de Internet.
//  redSimulada(op): calles SINTÉTICAS (no son caminos reales) en la estepa al sur de Río Grande, como teselas vectoriales de verdad
//    (MVT z14, la misma capa «transportation» que lee app.js), OSRM y buscador simulados. op: { osrm: 'ok'|'sinruta'|'caido'|'lejos', teselas: 'ok'|'caidas'|'vacias', lento: ms }.
//    Se puede cambiar op.* mientras corre la página. op.pedidas = lista de URL que pidió.
//  redReal(carpeta): pide a los servicios verdaderos con curl (respeta el proxy del entorno) y guarda cada respuesta en disco. Solo para evidencia.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFile } = require('child_process');
const Z = 14, EXT = 4096, W = 2 ** Z;
const LAT0 = -53.80, LON0 = -68.20, MLAT = 111320, MLON = 111320 * Math.cos(LAT0 * Math.PI / 180);
const ll = (x, y) => [LAT0 + y / MLAT, LON0 + x / MLON]; // metros este/norte desde el centro → [lat, lon]
// Red de prueba (metros). Camino principal de tierra O→E con una curva sin cruces (vértices intermedios), un cruce en (0,0), otro en
// (1500,200), un camino lateral que termina (fin de calle), una ruta pavimentada N–S y un lazo que vuelve al principal.
const CALLES = [
  { n: 'oeste', cls: 'track', pts: [[-2000, 0], [-1500, 120], [-1000, -80], [-500, 60], [0, 0]] },
  { n: 'este1', cls: 'track', pts: [[0, 0], [400, 150], [800, 60], [1200, 220], [1500, 200]] },
  { n: 'este2', cls: 'minor', pts: [[1500, 200], [2000, 100], [2600, 300], [3200, 250]] },
  { n: 'ruta_n', cls: 'primary', surface: 'paved', pts: [[0, 0], [60, 600], [0, 1300]] },
  { n: 'ruta_s', cls: 'primary', surface: 'paved', pts: [[0, 0], [-40, -700], [0, -1400]] },
  { n: 'lazo', cls: 'track', pts: [[1500, 200], [1600, 700], [1100, 1100], [500, 900], [60, 600]] },
  { n: 'fin', cls: 'track', pts: [[1500, 200], [1550, -300], [1700, -700]] },
];
const aTesela = ([la, lo]) => { const r = la * Math.PI / 180; return [(lo + 180) / 360 * W * EXT, (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * W * EXT]; };
function vi(n) { const o = []; while (n > 127) { o.push(n % 128 | 128); n = Math.floor(n / 128); } o.push(n); return o; }
const zz = n => n < 0 ? -n * 2 - 1 : n * 2, campo = (f, w, b) => [...vi(f << 3 | w), ...(w === 2 ? vi(b.length) : []), ...b], txt = s => [...Buffer.from(s, 'utf8')];
const conBuffer = 64; // margen de la tesela, como las verdaderas
function tesela(x, y, calles = CALLES) {
  const keys = ['class', 'surface'], vals = [], val = v => { let i = vals.indexOf(v); if (i < 0) i = vals.push(v) - 1; return i; }, feats = [];
  for (const c of calles) { const g = c.pts.map(p => aTesela(ll(...p))).map(([a, b]) => [Math.round(a - x * EXT), Math.round(b - y * EXT)]);
    if (Math.max(...g.map(p => p[0])) < -conBuffer || Math.min(...g.map(p => p[0])) > EXT + conBuffer || Math.max(...g.map(p => p[1])) < -conBuffer || Math.min(...g.map(p => p[1])) > EXT + conBuffer) continue;
    const geo = [...vi(1 << 3 | 1)]; let px = 0, py = 0; g.forEach((p, i) => { if (i === 1) geo.push(...vi((g.length - 1) << 3 | 2)); geo.push(...vi(zz(p[0] - px)), ...vi(zz(p[1] - py))); px = p[0]; py = p[1]; });
    const tags = [0, val(c.cls), ...(c.surface ? [1, val(c.surface)] : [])];
    feats.push(campo(2, 2, [...campo(2, 2, tags.flatMap(vi)), ...campo(3, 0, vi(2)), ...campo(4, 2, geo)])); }
  if (!feats.length) return Buffer.alloc(0);
  return Buffer.from(campo(3, 2, [...campo(1, 2, txt('transportation')), ...feats.flat(), ...keys.flatMap(k => campo(3, 2, txt(k))), ...vals.flatMap(v => campo(4, 2, campo(1, 2, txt(v)))), ...campo(5, 0, vi(EXT)), ...campo(15, 0, vi(2))]));
}
const J = (o, status = 200) => ({ status, tipo: 'application/json', cuerpo: JSON.stringify(o) });
function redSimulada(op = {}) {
  op.pedidas = op.pedidas || [];
  return async u => {
    if (/tiles\.openfreemap\.org\/planet$/.test(u)) { op.pedidas.push(u); return op.teselas === 'caidas' ? { status: 503 } : J({ tiles: ['https://tiles.openfreemap.org/planet/prueba/{z}/{x}/{y}.pbf'] }); }
    const t = /openfreemap\.org\/planet\/prueba\/(\d+)\/(\d+)\/(\d+)\.pbf/.exec(u);
    if (t) { op.pedidas.push(u); if (op.lento) await new Promise(r => setTimeout(r, op.lento)); if (op.teselas === 'caidas') return { status: 503 }; return { status: 200, tipo: 'application/vnd.mapbox-vector-tile', cuerpo: op.teselas === 'vacias' ? '' : tesela(+t[2], +t[3]) }; }
    if (/router\.project-osrm\.org/.test(u)) { op.pedidas.push(u); if (op.osrm === 'caido') return { status: 503 }; if (op.osrm === 'sinruta') return J({ code: 'NoRoute', message: 'Impossible route' }, 400);
      const c = /driving\/([^?]+)/.exec(u)[1].split(';').map(s => s.split(',').map(Number)); // une los puntos con un quiebre al medio (se distingue de la recta)
      const g = []; c.forEach((p, i) => { if (i) { const q = c[i - 1]; g.push([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 + 0.002]); } g.push(p); });
      return J({ code: 'Ok', routes: [{ geometry: { coordinates: g }, distance: 1 }], waypoints: c.map(p => ({ location: p, distance: op.osrm === 'lejos' ? 850 : 3, name: '' })) }); }
    if (/photon\.komoot\.io/.test(u)) { op.pedidas.push(u); return J({ features: [{ geometry: { coordinates: [LON0, LAT0] }, properties: { name: 'Lugar de prueba' } }] }); }
    return null;
  };
}
function redReal(carpeta) {
  fs.mkdirSync(carpeta, { recursive: true });
  return u => new Promise(res => { if (!/^https:/.test(u) || /fonts\.g/.test(u)) return res(null);
    const f = path.join(carpeta, crypto.createHash('sha1').update(u).digest('hex')), meta = f + '.json';
    if (fs.existsSync(meta)) return res({ ...JSON.parse(fs.readFileSync(meta, 'utf8')), cuerpo: fs.existsSync(f) ? fs.readFileSync(f) : '' });
    execFile('curl', ['-sS', '-m', '25', '-A', 'generador-de-pistas-prueba', '-o', f, '-w', '%{http_code} %{content_type}', u], (e, out) => { if (e) return res({ status: 599, cuerpo: '' });
      const [st, ...ct] = String(out).trim().split(' '), m = { status: +st, tipo: ct.join(' ') || 'application/octet-stream' }; if (+st < 500) fs.writeFileSync(meta, JSON.stringify(m)); res({ ...m, cuerpo: fs.existsSync(f) ? fs.readFileSync(f) : '' }); }); });
}
module.exports = { redSimulada, redReal, tesela, CALLES, ll, LAT0, LON0 };
