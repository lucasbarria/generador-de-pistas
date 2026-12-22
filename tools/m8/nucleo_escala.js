// M8-A (20/12/2026): costo del núcleo (src/core.js de ESTE árbol) por largo, sin navegador. Mide lo que hoy paga CADA edición
// en vivo del editor: una cuenta del perfil (profileOnly) y, si la edición cambia ancho/superficie/huellones/forma, una cuenta
// completa del camino (Core.buildRouteAsync con todas las mallas). Ambas son O(largo total): no dependen del tamaño de la edición.
// Uso: node --max-old-space-size=3000 tools/m8/nucleo_escala.js --km 3,6,10,20 [--tipo mixto] [--out x.json]
// El eje es el mismo generador sintético de los proyectos de prueba (tools/m8/fixtures.js); no es un camino real.
'use strict';
const fs = require('fs'), path = require('path');
const { eje } = require('./fixtures');
const a = process.argv.slice(2), o = {}; for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) { const k = a[i].slice(2); o[k] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true; }
const SRC = path.resolve(o.src || path.join(__dirname, '..', '..', 'src'));
globalThis.RODADAS = require(path.join(SRC, 'rodadas.js'));
const Core = require(path.join(SRC, 'core.js'));
const bell = (x, half) => Math.abs(x) >= half ? 0 : 0.5 * (1 + Math.cos(Math.PI * x / half));
(async () => {
  const out = [];
  for (const km of String(o.km || '3,6').split(',').map(Number)) {
    const P = eje(o.tipo || 'mixto', km), lat0 = P[0][0], k = 111320, pts = P.map(([la, lo]) => [(lo - P[0][1]) * k * Math.cos(lat0 * Math.PI / 180), (la - lat0) * k]);
    const edits = [];
    const fns = () => ({ offsetAt: d => { let s = 0; for (const e of edits) if (e.kind === 'bump') s += e.h * bell(d - e.d, e.len / 2); return s; }, offsetBreaks: [],
      widthAt: d => { let w = 7; for (const e of edits) if (e.kind === 'width' && d >= e.d0 && d <= e.d1) w = e.w; return w; } });
    const args = { closed: false, width: 7, hSmooth: 20, ditch: 'both', procAccess: false, stones: 0, pts, height: (x, y) => 8 * Math.sin(x / 400) * Math.cos(y / 520) + 3 * Math.sin((x + y) / 170) };
    const med = { km };
    global.gc && global.gc();
    let t = Date.now(); const r0 = await Core.buildRouteAsync({ ...args, ...fns() }, null, 1e9); med.msCuentaCompleta = Date.now() - t;
    let v = 0, f = 0; for (const m of r0.meshes) { v += m.v.length; f += m.f.length; } med.n = r0.n; med.mallasCamino = r0.meshes.length; med.vertices = v; med.triangulos = f;
    med.heapMB = Math.round(process.memoryUsage().heapUsed / 1e6);
    edits.push({ kind: 'bump', d: r0.total / 2, h: 0.5, len: 10 });
    t = Date.now(); await Core.buildRouteAsync({ ...args, ...fns(), profileOnly: true }, null, 1e9); med.msPerfilPorLomo = Date.now() - t;
    edits.push({ kind: 'width', d0: r0.total / 2 + 100, d1: r0.total / 2 + 150, w: 8 });
    t = Date.now(); const r1 = await Core.buildRouteAsync({ ...args, ...fns() }, null, 1e9); med.msCuentaCompletaPorAncho50m = Date.now() - t;
    // malla idéntica = mismo material, misma cantidad de vértices/caras y mismas coordenadas (huella exacta; el orden en la lista no importa)
    const huella = m => { let h = 0; for (const p of m.v) h = (h * 31 + Math.round(p[0] * 1e3) * 7 + Math.round(p[1] * 1e3) * 13 + Math.round(p[2] * 1e3)) % 2147483647; return m.mat + '|' + m.v.length + '|' + m.f.length + '|' + h; };
    const H0 = new Map(); for (const m of r0.meshes) { const k = huella(m); H0.set(k, (H0.get(k) || 0) + 1); }
    let igual = 0; for (const m of r1.meshes) { const k = huella(m), c = H0.get(k) || 0; if (c) { igual++; H0.set(k, c - 1); } }
    med.mallasIgualesTrasAncho = igual; med.fraccionReconstruidaInnecesaria = +(igual / r1.meshes.length).toFixed(3);
    out.push(med); console.log(JSON.stringify(med));
  }
  if (o.out) fs.writeFileSync(o.out, JSON.stringify(out, null, 1));
})().catch(e => { console.error(e); process.exit(1); });
