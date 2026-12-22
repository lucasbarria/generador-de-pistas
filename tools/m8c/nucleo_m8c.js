// M8-C: costo del núcleo del editor por largo (sin navegador), antes/después. Camino real del editor (tools/estabilidad/nucleo_editor.js)
// con la máscara real (src/rgmask.js) en las franjas físicas Y en el relieve de la calzada (como RELIEF.at de la app: lee RGMASK.at
// versión malla en cada columna). Con --firma se pasan o.reliefFirma / o.reliefVer (caché del relieve de M8-C); el núcleo de antes
// las ignora. Uso: node --max-old-space-size=3000 tools/m8c/nucleo_m8c.js --src <carpeta src> --km 10 [--firma] [--json]
'use strict';
const path = require('path');
const { contextoEditor } = require('../estabilidad/nucleo_editor.js');
const { eje } = require('../estabilidad/fixtures.js');
const a = process.argv.slice(2), o = {}; for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) { const k = a[i].slice(2); o[k] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true; }
(async () => {
  const src = path.resolve(o.src), km = +o.km || 10, P = eje(o.tipo || 'sinuoso', km), lat0 = P[0][0], k = 111320, pts = P.map(([la, lo]) => [(lo - P[0][1]) * k * Math.cos(lat0 * Math.PI / 180), (la - lat0) * k]);
  const RG = require(path.join(src, 'rgmask.js')); RG.setFloors('ripio', [], []);
  const cls = m => m.bank > 0.4 ? 'B' : m.trk > 0.4 ? 'T' : Math.max(m.ridge, m.windrow) > 0.45 || m.loose > 0.6 ? 'L' : 'N';
  const bandClass = (d, s, hw) => { const c = {}, dw = 0.12 * hw / 10 * 1.5; for (const [x, y] of [[0, 0], [-0.15, -dw], [0.15, dw], [-0.15, dw], [0.15, -dw]]) { const q = cls(RG.at(d + x, s + y, hw)); c[q] = (c[q] || 0) + 1; }
    let best = 'N', bn = -1; for (const q of ['B', 'T', 'L', 'N']) if ((c[q] || 0) > bn) { bn = c[q] || 0; best = q; } return best; };
  const reliefAt = (d, s, hw, c) => { const m = RG.at(d, s, hw, true); return -0.02 * m.trk + 0.01 * m.ridge + 0.004 * Math.sin(d / 3.1) * Math.cos(s * 1.7) * (1 + Math.abs(c.G || 0)); };
  const F = new Float64Array(1), U = new Uint32Array(F.buffer), out2 = new Uint32Array(2);
  const reliefFirma = (d, c) => { let h1 = 0x811c9dc5 | 0, h2 = 7; const add = x => { F[0] = +x; h1 = Math.imul(h1 ^ U[0], 16777619); h1 = Math.imul(h1 ^ U[1], 16777619); h2 = Math.imul(h2 ^ U[1], 0x5bd1e995) ^ U[0]; };
    add(d); for (const x of RG.firmaBandas(d)) add(x); add(c.G || 0); out2[0] = h1 >>> 0; out2[1] = h2 >>> 0; return out2; };
  const args = { closed: false, width: 7, hSmooth: 20, ditch: 'both', procAccess: false, stones: 0, pts, height: (x, y) => 8 * Math.sin(x / 400) * Math.cos(y / 520) + 3 * Math.sin((x + y) / 170),
    surfaceAt: () => 'GRAVEL', reliefAt, bandClass, bandClassFirma: d => RG.firmaBandas(d), bandClassVer: () => RG.versionBandas(), ...(o.firma ? { reliefFirma, reliefVer: () => RG.versionBandas() } : {}) };
  const c = contextoEditor(src, args), r0 = c.S.result.res, mid = r0.total / 2, res = { km, firma: !!o.firma, n: r0.n, msGenerar: c.msGenerar, ediciones: [] };
  const ops = [['lomada', () => c.S.edits.push({ kind: 'bump', d: mid + 700, h: 0.4, len: 12 })], ['altura de la lomada', () => { c.S.edits.find(e => e.kind === 'bump').h = 0.6; }],
    ['ancho', () => c.S.edits.push({ kind: 'width', d0: mid + 300, d1: mid + 400, w: 8.2 })], ['curva (mover punto)', () => c.S.edits.push({ kind: 'shape', d: mid, dx: 2.5, dy: 1.5, r: 60 })],
    ['deshacer (curva)', () => c.S.edits.pop()]];
  for (const [nombre, f] of ops) { f(); const t = Date.now(); await c.liveRoute(); await c.liveCommit(); const RC = c.S.live.cache.relieve;
    res.ediciones.push({ op: nombre, ms: Date.now() - t, filasRelieve: RC ? { reusadas: RC.usadas, calculadas: RC.hechas } : null, heapMB: Math.round(process.memoryUsage().heapUsed / 1e6) }); }
  if (o.json) console.log(JSON.stringify(res)); else { console.log(`${km} km ${o.firma ? 'con caché del relieve' : ''}: generar ${res.msGenerar} ms`); for (const e of res.ediciones) console.log(`  ${e.op.padEnd(22)} ${String(e.ms).padStart(6)} ms  ${e.filasRelieve ? 'relieve reusadas ' + e.filasRelieve.reusadas + ' / calculadas ' + e.filasRelieve.calculadas : ''}  heap ${e.heapMB} MB`); }
})();
