// M5-I7 (16/12/2026): inventario de memoria de una página del generador DESPUÉS de «Generar» (solo medición, no cambia nada).
// Devuelve, por familia, lo que crece con el largo: vértices de las mallas, píxeles de los canvas (TEX), teselas del DEM, la grilla
// del terreno y los arreglos del eje. Lo usa m5_orquestar_sectores.js --inventario (antes de armar el KN5) y el pre-eval de etapas
// (PRE_ETAPAS: anota heap y hora en cada control de memoria de «Generar»).
'use strict';
const INVENTARIO = `(() => { const R = S.result, fam = {}, B = S.base;
  for (const m of R.meshes) { const k = (/^\\d*([A-Za-z]+)/.exec(m.name) || [])[1] || m.name; const f = fam[k] || (fam[k] = { n: 0, v: 0, f: 0, fuera: 0 }); f.n++; f.v += m.v.length; f.f += m.f.length; if (m.fuera) f.fuera++; }
  const tex = {}; let mpxTot = 0; for (const [k, cv] of Object.entries(TEX)) { if (!cv || !cv.width) continue; const p = (/^[a-z]+_?/i.exec(k) || [k])[0]; const t = tex[p] || (tex[p] = { n: 0, mpx: 0 }); t.n++; t.mpx = +(t.mpx + cv.width * cv.height / 1e6).toFixed(2); mpxTot += cv.width * cv.height / 1e6; }
  const nDem = DEM.tiles ? DEM.tiles.size : 0, nDemF = typeof DEMF !== 'undefined' && DEMF.tiles ? DEMF.tiles.size : null;
  const ter = R.ter ? { nx: R.ter.nx, ny: R.ter.ny, MB: +((R.ter.H ? R.ter.H.byteLength : 0) / 1e6).toFixed(1), CH: R.ter.CH } : null;
  return { km: +(R.res.dist.at(-1) / 1000).toFixed(3), heapMB: Math.round(performance.memory.usedJSHeapSize / 1e6), vertices: R.meshes.reduce((a, m) => a + m.v.length, 0),
    fam: Object.fromEntries(Object.entries(fam).sort((a, b) => b[1].v - a[1].v)), tex: Object.fromEntries(Object.entries(tex).sort((a, b) => b[1].mpx - a[1].mpx)), texMpx: Math.round(mpxTot),
    dem: { teselas: nDem, MB: +(nDem * 65536 * 4 / 1e6).toFixed(1), z: DEM.z, demf: nDemF }, ter, eje: { n: R.res.n, segs: R.res.segs.length }, bbox: B.bbox, etapas: window.M5_ETAPAS || null };
})()`;
// pre-eval: anota { etapa, t (ms Unix), heapMB } en cada memGenCheck (entre etapas de «Generar»)
const PRE_ETAPAS = `window.M5_ETAPAS = []; { const _mg = memGenCheck; memGenCheck = function (e) { const m = performance.memory; window.M5_ETAPAS.push({ e, t: Date.now(), heapMB: m ? Math.round(m.usedJSHeapSize / 1e6) : null }); return _mg.apply(this, arguments); }; }`;
module.exports = { INVENTARIO, PRE_ETAPAS };
