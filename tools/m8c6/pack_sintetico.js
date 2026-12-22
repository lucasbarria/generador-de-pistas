// M8-C6: pack de texturas SINTÉTICO (mismos roles y semillas que tools/m8c/identidad_pintura.js: ruido determinista sobre un color base,
// no son fotos) para medir con el pack prendido como en la app integrada (pack obligatorio): con det_grass + det_dirt el terreno se pinta
// por sectores (S.terrMap) y sideToTerrain convierte el pasto y los costados. Se evalúa en la página: devuelve RGLIB.on().
'use strict';
module.exports = `(() => { const mk = (seed, base) => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), im = x.createImageData(256, 256); let h = seed;
    for (let i = 0; i < im.data.length; i += 4) { h = (Math.imul(h ^ (h >>> 15), 2246822507) + 12345) >>> 0; const n = (h & 255) - 128; im.data[i] = base[0] + n * 0.3; im.data[i + 1] = base[1] + n * 0.3; im.data[i + 2] = base[2] + n * 0.3; im.data[i + 3] = 255; }
    x.putImageData(im, 0, 0); return c; };
  const R = [['rg_west_dry.dds', 'det_road', [130, 124, 112]], ['rg_east_dry.dds', 'det_road_e', [140, 132, 118]], ['rg_track_compacted.dds', 'det_track', [110, 104, 96]], ['rg_gravel_loose.dds', 'det_loose', [150, 146, 136]],
    ['rg_tire_loose_soil.dds', 'det_dirt', [120, 108, 90]], ['rg_shoulder_berm.dds', 'det_berm', [128, 128, 132]], ['rg_edge_vegetation.dds', 'det_grass', [96, 112, 70]]];
  R.forEach(([n, role, b], k) => PACK.items.push({ name: n, cv: mk(1000 + k, b), role, pre: false })); PACK.on = true; if (PACK.changed) PACK.changed(); return RGLIB.on(); })()`;
