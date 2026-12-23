// UX M9-B: ancho y peralte a lo largo de un recorrido automático (el de la pantalla inicial), solo el núcleo, sin navegador ni texturas.
// node tools/ux_m9b/largo.js 5 [10 20 …]   → por largo: tiempo, memoria, ancho, reparto del peralte, cambio máximo por metro, estaciones con el signo al revés
'use strict';
const path = require('path'), R = path.join(__dirname, '..', '..'), F = require(path.join(R, 'tools', 'm8c2', 'fixtures.js'))(path.join(R, 'src')), TA = require(path.join(R, 'src', 'trazado_auto.js'));
for (const km of process.argv.slice(2).map(Number)) {
  const t = TA.trazadoAutomatico({ km, semilla: 7, centro: null }), [la0, lo0] = t.pts[0], k = 111320, pts = t.pts.map(([a, b]) => [(b - lo0) * k * Math.cos(la0 * Math.PI / 180), (a - la0) * k]);
  const base = { ...F.casos.liviano(1), pts, width: 4, arq: 2, bankAt: () => null, peralteAuto: { max: 4 } }, t0 = Date.now(), r = F.Core.buildRoute(base), ms = Date.now() - t0;
  const g = r.SL.map(x => Math.atan(x) * 180 / Math.PI), a = g.map(Math.abs), pc = f => +(100 * a.filter(f).length / r.n).toFixed(1); let c = 0, mal = 0; for (let i = 1; i < r.n; i++) c = Math.max(c, Math.abs(g[i] - g[i - 1]) / (r.dist[i] - r.dist[i - 1])); for (let i = 0; i < r.n; i++) if (Math.abs(r.K[i]) > 0.008 && a[i] > 0.3 && Math.sign(g[i]) === Math.sign(r.K[i])) mal++;
  console.log(JSON.stringify({ km: +(r.total / 1000).toFixed(2), s: +(ms / 1000).toFixed(1), rssMB: Math.round(process.memoryUsage().rss / 1048576), ancho: [Math.min(...r.W.slice(0, 5)), r.W.reduce((x, y) => Math.max(x, y), 0)], peralteMax: +a.reduce((x, y) => Math.max(x, y), 0).toFixed(2), 'pct <0,1°': pc(x => x < 0.1), 'pct 0,1–2°': pc(x => x >= 0.1 && x < 2), 'pct ≥2°': pc(x => x >= 2), gradosPorMetroMax: +c.toFixed(3), signoAlReves: mal, estaciones: r.n }));
}
