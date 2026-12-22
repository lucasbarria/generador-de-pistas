// M8-A (20/12/2026): copia de tools/estabilidad/fixtures.js (rama estabilidad-largos), sin cambios de lógica.
// ESTABILIDAD-LARGOS (16/12/2026): proyectos SINTÉTICOS reproducibles para reproducir el cuelgue del editor en tramos largos.
// NO son caminos reales. Tres tipos de recorrido sobre la estepa al sur de Río Grande (lejos de Parque Nacional):
//   recto   — rectas largas con curvas muy abiertas, terreno casi plano
//   sinuoso — curvas encadenadas (radios ~40–150 m), terreno ondulado suave
//   mixto   — curvas + rectas, terreno con pendientes marcadas y superficies distintas (ediciones de piso cada ~1,5 km)
// El terreno lo sirve el harness (tools/estabilidad/cdp.js) como teselas Terrarium sintéticas: `terreno` va en el proyecto.
// Uso: node tools/estabilidad/fixtures.js --tipo mixto --km 6 --out x.pista.json   (o require: proyecto({tipo, km}))
'use strict';
const fs = require('fs');
const PASO_M = 25, LAT0 = -53.86, LON0 = -67.93;
const TIPOS = {
  recto: { rumbo: d => 200 + 6 * Math.sin(d / 2500), terreno: { amp: 6, onda: 900 } },
  sinuoso: { rumbo: d => 200 + 70 * Math.sin(d / 260) + 25 * Math.sin(d / 97 + 1), terreno: { amp: 12, onda: 600 } },
  mixto: { rumbo: d => { const f = (d % 3000) / 3000; return 200 + (f < 0.35 ? 4 * Math.sin(d / 1800) : 45 * Math.sin(d / 330) + 15 * Math.sin(d / 120)); }, terreno: { amp: 45, onda: 700 } },
};
function eje(tipo, km) {
  const T = TIPOS[tipo]; if (!T) throw new Error('tipo desconocido: ' + tipo);
  const out = []; let lat = LAT0, lon = LON0; const L = Math.round(km * 1000);
  for (let d = 0; d <= L; d += PASO_M) {
    out.push([+lat.toFixed(7), +lon.toFixed(7)]);
    const r = T.rumbo(d) * Math.PI / 180;
    lat += Math.cos(r) * PASO_M / 111320; lon += Math.sin(r) * PASO_M / (111320 * Math.cos(lat * Math.PI / 180));
  }
  return out;
}
function proyecto({ tipo = 'mixto', km = 2 }) {
  const pts = eje(tipo, km), nombre = `estab_${tipo}_${String(km).replace('.', '_')}km`;
  const edits = [];
  if (tipo === 'mixto') { const cun = ['tierra', 'pasto', 'piedras', 'barro']; let k = 0; // pisos RGMASK (pedregoso/ripio) y cunetas a mano
    for (let d = 400; d + 300 < km * 1000; d += 1500, k++) { edits.push({ kind: 'floor', d0: d, d1: d + 300, type: k % 2 ? 'ripio' : 'pedregoso', len: 40, irr: 0.3 });
      edits.push({ kind: 'piso', d0: d + 700, d1: d + 900, side: 'both', road: 'keep', cuneta: cun[k % cun.length] }); } }
  return { v: 1, app: 'generador-de-pistas', saved: '2026-12-16T00:00:00.000Z', mode: 'route',
    inputs: { tname: nombre, closed: false, withSrc: false, withRBR: false, invertSpawn: false, valOk: false, mode: 'route', veg: true, density: '1' },
    pick: { path: pts.map(([a, b]) => 'f:' + a + ',' + b), steps: [0], virtual: [] }, wps: [], edits, gps: null, rect: null, spawn: null, side: [], placed: [], recon: null,
    view: [pts[0][0], pts[0][1], 14],
    estab_sintetico: { _: 'ESTABILIDAD-LARGOS: recorrido SINTÉTICO (no es un camino real). Ver docs/ESTABILIDAD_LARGOS/REPRODUCCION.md.', tipo, km, terreno: TIPOS[tipo].terreno } };
}
// altura sintética (m) en coordenadas de píxel globales (z, X, Y): suma de senos, continua entre teselas
function alturaSintetica(terreno, z, X, Y) {
  const mpp = 156543.03 * Math.cos(LAT0 * Math.PI / 180) / 2 ** z, x = X * mpp, y = Y * mpp, w = terreno.onda, a = terreno.amp;
  return 120 + a * (0.6 * Math.sin(x / w) * Math.cos(y / (w * 1.3)) + 0.3 * Math.sin((x + y) / (w * 0.45) + 1) + 0.1 * Math.sin(x / (w * 0.17)) * Math.sin(y / (w * 0.21)));
}
if (require.main === module) {
  const a = process.argv.slice(2), o = {}; for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) { const k = a[i].slice(2); o[k] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true; }
  const P = proyecto({ tipo: o.tipo || 'mixto', km: +o.km || 2 }); fs.writeFileSync(o.out, JSON.stringify(P)); console.log(o.out, P.pick.path.length, 'puntos');
}
module.exports = { eje, proyecto, alturaSintetica, TIPOS };
