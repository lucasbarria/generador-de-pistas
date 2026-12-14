// CLI-04 (13/12): el hielo se ubica de preferencia en bajos (hondonada / curvatura cóncava), umbría (terreno que tapa el sol del
// mediodía: norte en el hemisferio sur) y puentes; sigue habiendo azar con semilla y la cobertura total pedida no cambia.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = __dirname + '/../src/';
globalThis.RODADAS = require(path + 'rodadas.js');
const Core = require(path + 'core.js');

const PTS = []; for (let d = 0; d <= 1200; d += 50) PTS.push([d, 0]); // recta hacia el ESTE: izquierda = norte
const bump = (x, a, b) => { const t = Math.max(0, Math.min(1, (x - a) / 40)) * Math.max(0, Math.min(1, (b - x) / 40)); return t; };
function ruta(hielo, h, extra) {
  return Core.buildRoute({ pts: PTS, closed: false, width: 7, hSmooth: 0, height: h, ditch: 'both', procAccess: false,
    reliefAt: () => 0, surfaceAt: () => 'GRAVEL', hielo, ...(extra || {}) });
}
// fracción cubierta de la calzada en [d0, d1] (muestreo regular de hieloAt)
function frac(r, d0, d1) { let c = 0, k = 0; for (let d = d0; d < d1; d += 1) for (let s = -3; s <= 3; s += 0.5) { k++; if (r.hieloAt(d, s) > 0) c++; } return c / k; }
const sumaSemillas = (fn) => { let a = 0; for (const semilla of [1, 2, 3, 4, 5, 6]) a += fn(semilla); return a / 6; };

test('bajos: en una hondonada hay más hielo que en el resto; con sitio:false no', () => {
  const hondo = x => 100 - 3 * Math.exp(-(((x - 600) / 60) ** 2)); // sag de 3 m en d ≈ 600
  const H = (semilla, sitio) => ruta({ cobertura: 0.3, variante: 'compacto', semilla, sitio }, (x) => hondo(x));
  const enBajo = sumaSemillas(s => frac(H(s), 560, 640)), fuera = sumaSemillas(s => frac(H(s), 150, 450) / 2 + frac(H(s), 800, 1100) / 2);
  assert.ok(enBajo > fuera * 1.6, `bajo ${enBajo.toFixed(2)} vs resto ${fuera.toFixed(2)}`);
  const enBajo0 = sumaSemillas(s => frac(H(s, false), 560, 640)), fuera0 = sumaSemillas(s => frac(H(s, false), 150, 450) / 2 + frac(H(s, false), 800, 1100) / 2);
  assert.ok(enBajo0 < fuera0 * 1.6, `ruido puro: bajo ${enBajo0.toFixed(2)} vs resto ${fuera0.toFixed(2)}`);
});

test('umbría: ladera que sube al norte (HS) junta hielo; en el hemisferio norte (lat0 > 0) se invierte', () => {
  // entre x 300 y 600 el terreno sube al NORTE (tapa el sol en el HS); entre 700 y 1000 sube al SUR
  const h = (x, y) => 100 + 0.4 * y * bump(x, 300, 600) - 0.4 * y * bump(x, 700, 1000);
  const R = (semilla, extra) => ruta({ cobertura: 0.3, variante: 'compacto', semilla }, h, extra);
  const norteHS = sumaSemillas(s => frac(R(s), 360, 540)), surHS = sumaSemillas(s => frac(R(s), 760, 940));
  assert.ok(norteHS > surHS * 1.6, `HS: sombra ${norteHS.toFixed(2)} vs sol ${surHS.toFixed(2)}`);
  const norteHN = sumaSemillas(s => frac(R(s, { lat0: 45 }), 360, 540)), surHN = sumaSemillas(s => frac(R(s, { lat0: 45 }), 760, 940));
  assert.ok(surHN > norteHN * 1.6, `HN: sombra ${surHN.toFixed(2)} vs sol ${norteHN.toFixed(2)}`);
});

test('puentes: más hielo sobre el puente', () => {
  const bridge = (x) => x > 500 && x < 560;
  const R = s => ruta({ cobertura: 0.25, variante: 'compacto', semilla: s }, () => 100, { bridge: (x) => bridge(x) });
  const pte = sumaSemillas(s => frac(R(s), 505, 555)), resto = sumaSemillas(s => frac(R(s), 100, 450));
  assert.ok(pte > resto * 1.6, `puente ${pte.toFixed(2)} vs resto ${resto.toFixed(2)}`);
});

test('la cobertura total no cambia, es reproducible con la semilla y otra semilla da otro hielo', () => {
  const hondo = x => 100 - 3 * Math.exp(-(((x - 600) / 60) ** 2));
  const a = ruta({ cobertura: 0.35, variante: 'compacto', semilla: 4 }, hondo), b = ruta({ cobertura: 0.35, variante: 'compacto', semilla: 4 }, hondo);
  const c = ruta({ cobertura: 0.35, variante: 'compacto', semilla: 9 }, hondo), v = ruta({ cobertura: 0.35, variante: 'compacto', semilla: 4, sitio: false }, hondo);
  const fa = frac(a, 0, 1200), fv = frac(v, 0, 1200);
  assert.ok(Math.abs(fa - fv) < 0.05, `cobertura con sitio ${fa.toFixed(3)} vs ruido puro ${fv.toFixed(3)} (pedida 0,35)`);
  const sig = r => r.meshes.filter(m => m.mat === 'fade_hielo').map(m => m.f.length + ':' + m.v.length).join(',');
  assert.equal(sig(a), sig(b)); assert.notEqual(sig(a), sig(c));
  // hay hielo también fuera de los lugares preferidos (no es una máscara binaria)
  assert.ok(frac(a, 100, 450) > 0.02, 'sin nada de hielo fuera del bajo');
});

test('CLI-04 extremos: un recorrido abierto que arranca en subida o termina en bajada no se marca como «bajo» en los primeros/últimos metros', () => {
  // pendiente constante (sin concavidad): antes la ventana asimétrica y el promedio truncado de HO daban propensión máxima en ~16 m
  const medio = r => frac(r, 300, 900);
  const sube = s => ruta({ cobertura: 0.3, variante: 'compacto', semilla: s }, x => 100 + 0.05 * x);
  const baja = s => ruta({ cobertura: 0.3, variante: 'compacto', semilla: s }, x => 200 - 0.05 * x);
  const ini = sumaSemillas(s => frac(sube(s), 0, 16)), mi = sumaSemillas(s => medio(sube(s)));
  const fin = sumaSemillas(s => frac(baja(s), 1184, 1200)), mb = sumaSemillas(s => medio(baja(s)));
  assert.ok(ini < mi * 1.5, `arranque en subida ${ini.toFixed(2)} vs medio ${mi.toFixed(2)}`);
  assert.ok(fin < mb * 1.5, `final en bajada ${fin.toFixed(2)} vs medio ${mb.toFixed(2)}`);
});
