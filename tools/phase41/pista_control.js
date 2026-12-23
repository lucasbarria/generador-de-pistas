// PHASE41 · pista de control de ~5 km. GEOMETRÍA DE PRUEBA CONTROLADA: el trazado está inventado con rectas y arcos (PLANO, abajo). NO es un
// camino real ni una medición de Río Grande; solo se apoya en la estepa de esa zona. Siempre da el mismo archivo (sin azar ni fecha).
// Proyecto NUEVO: ancho (4 m), peralte y demás ajustes son los que trae la app. Todo lo agregado (cunetas, pisos, baches, huellones, alturas,
// rocas, charcos) son ediciones y objetos que un usuario pone desde el editor.
//   node tools/phase41/pista_control.js proyecto SALIDA_DIR            → phase41_control.pista.json + sectores.json
//   node tools/phase41/pista_control.js vistas eje.json SALIDA.json    → vistas para capture_cuneta_test02_live.py --views-json
// eje.json lo escribe tools/ux_m9b/pagina.js al generar. Las vistas llevan la ALTURA de esa generación: si la pista se genera con otro terreno
// (p. ej. el real en la PC), hay que rehacerlas con el eje de ESA generación.
'use strict';
const fs = require('fs'), path = require('path');
const LA = -53.86, LO = -67.93, K = 111320, D2R = Math.PI / 180;
// [id, largo m, radio m] · radio > 0 = izquierda, < 0 = derecha, 0 = recta
let PLANO = [['ripio', 380, 0], ['c1', 100, 90], ['cunetas', 300, 0], ['c2', 90, -60], ['terreno', 320, 0], ['c3', 140, -140], ['piedras', 340, 0],
  ['horquilla', 16 * 150 * D2R, -16], ['r1', 120, 0], ['c4', 120, 110], ['pozos', 320, 0], ['enl1', 60, 45], ['enl2', 70, -45], ['enl3', 60, 45], ['r2', 60, 0],
  ['huellas', 300, 0], ['c5', 110, -70], ['humedo', 220, 0], ['c6', 80, 35], ['charcos', 300, 0], ['c7', 200, -400], ['altura', 480, 0], ['c8', 110, -55], ['superficies', 480, 0], ['c9', 110, 120], ['r3', 200, 0]];
// --corta (o P41_CORTA=1): solo algunos sectores (~1,6 km), para medir más rápido y exportar con poca memoria. No es la pista de control.
const CORTA = process.argv.includes('--corta') || process.env.P41_CORTA === '1'; if (CORTA) PLANO = PLANO.filter(p => ['ripio', 'c2', 'terreno', 'piedras', 'horquilla', 'pozos', 'charcos'].includes(p[0])).map(p => p[0] === 'ripio' ? ['ripio', 140, 0] : p);
const INI = {}; let LARGO = 0; for (const [n, L] of PLANO) { INI[n] = LARGO; LARGO += L; }
// punto [x, y, tx, ty] del plano a la distancia s
function trazar(paso) { const out = []; let x = 0, y = 0, a = 0, s = 0; const h = 0.05; let sig = 0;
  for (const [, L, R] of PLANO) for (let q = 0; q < L - 1e-9; q += h) { if (s >= sig - 1e-9) { out.push([x, y, Math.cos(a), Math.sin(a), s]); sig += paso; } a += R ? h / R : 0; x += Math.cos(a) * h; y += Math.sin(a) * h; s += h; }
  return out; }
const FINO = trazar(0.5), en = s => FINO[Math.max(0, Math.min(FINO.length - 1, Math.round(s / 0.5)))];
const ll = (x, y) => [+(LA + y / K).toFixed(7), +(LO + x / (K * Math.cos(LA * D2R))).toFixed(7)];
const lugar = (s, lat) => { const [x, y, tx, ty] = en(s), c = corr(s); return ll(x - ty * lat + c[2], y + tx * lat + c[3]); }; // lat > 0 = izquierda
// el camino generado redondea las curvas: su distancia d se atrasa respecto del plano. Corrección medida (d = s + CORR) por tramo; ver `calibrar`.
// [desde s, corrección de d (los 60 m de la zona de largada, menos lo que recortan las curvas), corrimiento x, y del eje generado]
const CORR = [['ripio', 60, 0, 0], ['c1', 59.89, -0.12, 0.19], ['cunetas', 59.76, -0.06, 0.03], ['c2', 59.6, 0.09, -0.24], ['terreno', 59.38, -0.02, -0.04], ['c3', 59.28, -0.19, -0.15], ['piedras', 59.15, -0.15, -0.03], ['horquilla', 57.9, -0.49, 0.88], ['r1', 56.81, -0.09, -0.08], ['c4', 56.68, -0.07, -0.19], ['pozos', 56.59, -0.01, 0.03], ['enl1', 56.32, 0.26, -0.21], ['enl2', 55.83, -0.31, 0.31], ['enl3', 55.32, 0.22, -0.26], ['r2', 55.12, -0.06, 0.02], ['huellas', 55.12, -0.06, 0.01], ['c5', 54.89, -0.15, 0.24], ['humedo', 54.69, 0, 0], ['c6', 54.14, 0.39, -0.31], ['charcos', 53.6, -0.01, -0.01], ['c7', 53.58, -0.07, -0.02], ['altura', 53.56, -0.03, 0], ['c8', 53.23, -0.18, 0.29], ['superficies', 52.91, 0.01, 0.01], ['c9', 52.85, 0, -0.14], ['r3', 52.78, 0.01, -0.02]];
const corr = s => { let c = CORR[0]; if (!CORTA) for (const q of CORR) if (s >= INI[q[0]] - 1e-6) c = q; return c; };
const D = s => +(s + corr(s)[1]).toFixed(1);
const E = [], O = [], SEC = [];
const sector = (id, nombre, s0, s1, que, ver) => SEC.push({ id, nombre, s0, s1, que, ver });
const ed = (kind, o) => { const q = { kind, ...o }; for (const k of ['d', 'd0', 'd1']) if (q[k] != null) q[k] = D(q[k]); E.push(q); };
const nat = (t, s, lat, o) => O.push({ k: 'nat', t, ll: lugar(s, lat), rot: 0, s: 1, sd: 1000 + O.length * 37, ...o });

// ---- 1 · ripio normal: nada agregado (lo que hace el motor solo)
if (INI.ripio != null) { const a = INI.ripio; sector('ripio', 'Ripio normal', a + 80, a + PLANO[0][1], 'Sin ediciones: calzada, borde, banquina, cuneta y terreno automáticos.', [a + 120, a + 220, a + 320].filter(q => q < a + PLANO[0][1])); }
// ---- 2 · banquinas y cunetas
if (INI.cunetas != null) { const a = INI.cunetas; ed('section', { d0: a + 20, d1: a + 80, side: 'both', ditch: 0.45, wf: null, berm: 0.8, talud: null, alto: null, eros: null, suav: null });
  ed('section', { d0: a + 110, d1: a + 170, side: 'both', ditch: 0.9, wf: null, berm: 0.5, talud: 1.5, alto: null, eros: null, suav: null });
  ed('section', { d0: a + 200, d1: a + 250, side: 'L', ditch: 0, wf: null, berm: 2, talud: null, alto: null, eros: null, suav: null });
  sector('cunetas', 'Banquinas y cunetas', a + 10, a + 260, 'Cuneta de 0,45 m (los dos lados), de 0,90 m (los dos lados) y banquina de 2 m sin cuneta (izquierda).', [a + 50, a + 95, a + 140, a + 225]); }
// ---- 3 · transiciones de terreno: piso de la cuneta distinto por lado y talud alto
if (INI.terreno != null) { const a = INI.terreno; ed('piso', { d0: a + 20, d1: a + 80, side: 'both', road: 'keep', cuneta: 'pasto' }); ed('piso', { d0: a + 80, d1: a + 140, side: 'both', road: 'keep', cuneta: 'tierra' });
  ed('piso', { d0: a + 140, d1: a + 200, side: 'both', road: 'keep', cuneta: 'piedras' });
  ed('section', { d0: a + 230, d1: a + 300, side: 'R', ditch: 0.45, wf: null, berm: null, talud: 1, alto: 2, eros: null, suav: null });
  sector('terreno', 'Transiciones de terreno', a + 10, a + 310, 'Cuneta de pasto, de tierra y de piedras (60 m cada una) y talud de 2 m a la derecha.', [a + 50, a + 80, a + 140, a + 170, a + 265]); }
// ---- 4 · piedras
if (INI.piedras != null) { const a = INI.piedras; ed('floor', { d0: a + 30, d1: a + 150, type: 'pedregoso', len: 25, irr: 0.6 });
  for (const [s, lat, o] of [[190, 2.6, { s: 0.6 }], [200, -2.8, { s: 0.8, rot: 40 }], [212, 3.4, { s: 1, rot: 75 }], [226, -3.6, { s: 1.3, rot: 110 }], [240, 5, { s: 1.6, rot: 20 }]]) nat('roca', a + s, lat, o);
  for (const [s, lat, o] of [[260, 2.7, { s: 0.8 }], [272, -2.9, { s: 1, rot: 60 }], [284, 1.2, { s: 0.5, rot: 30 }]]) nat('piedras', a + s, lat, o);
  sector('piedras', 'Piedras', a + 30, a + 300, 'Piso pedregoso de 120 m; después 5 rocas semienterradas al costado (0,6 a 1,6 de tamaño) y 3 grupos de piedras (el último sobre la calzada).', [a + 90, a + 150, a + 205, a + 226, a + 272]); }
// ---- 5 · pozos y baches
if (INI.pozos != null) { const a = INI.pozos; for (const [s, o] of [[40, { h: 0.06, len: 1.6, lado: 'L', w: 0.9, lat: 0.8 }], [60, { h: 0.1, len: 2, lado: 'R', w: 1.1, lat: -0.8 }], [80, { h: 0.15, len: 2.4, lado: 'L', w: 1.3, lat: 0.9, rot: 25 }],
    [110, { h: 0.08, len: 1.5, lado: 'L', w: 0.8, lat: 0.7 }], [112.5, { h: 0.1, len: 1.8, lado: 'R', w: 1, lat: -0.9, rot: -20 }], [115, { h: 0.07, len: 1.4, lado: 'L', w: 0.8, lat: 1.1 }], [150, { h: 0.12, len: 4 }], [185, { h: 0.25, len: 8 }]]) ed('pothole', { d: a + s, ...o });
  ed('bump', { d: a + 220, h: 0.12, len: 5 }); ed('serr', { d0: a + 245, d1: a + 290, h: 0.02, onda: 1.8, ramp: 6 });
  sector('pozos', 'Pozos y baches', a + 30, a + 300, 'Pozos sueltos de 6, 10 y 15 cm; grupo de tres; bache de 12 cm y depresión de 25 cm a todo el ancho; lomo de 12 cm; serrucho de 2 cm.', [a + 40, a + 60, a + 80, a + 112, a + 150, a + 185]); }
// ---- 6 · huellas y rodadas
if (INI.huellas != null) { const a = INI.huellas; ed('ruts', { d0: a + 30, d1: a + 90, D: 0.07, rw: 0.23, sep: 1.56, irr: 0.4, ramp: 12 }); ed('ruts', { d0: a + 110, d1: a + 180, D: 0.14, rw: 0.23, sep: 1.56, irr: 0.4, ramp: 15 });
  ed('ruts', { d0: a + 205, d1: a + 270, D: 0.1, rw: 0.26, irr: 0.5, ramp: 12, lado: 'R', lat: -0.8 });
  sector('huellas', 'Huellas y rodadas', a, a + 280, 'Rodadas automáticas; huellones de 7 y 14 cm (las dos ruedas) y uno de 10 cm solo a la derecha.', [a + 15, a + 60, a + 145, a + 237]); }
// ---- 7 · húmedo: tierra arcillosa y barro
if (INI.humedo != null) { const a = INI.humedo; ed('piso', { d0: a + 20, d1: a + 100, side: 'both', road: 'CLAY', cuneta: 'igual' }); ed('piso', { d0: a + 100, d1: a + 190, side: 'both', road: 'MUD', cuneta: 'barro' });
  sector('humedo', 'Húmedo', a + 20, a + 190, 'Tierra arcillosa (80 m) y barro (90 m), con el clima «Húmedo» de la app.', [a + 60, a + 100, a + 145]); }
// ---- 8 · charcos de 3 profundidades: un pozo hecho a mano y el agua encima
if (INI.charcos != null) { const a = INI.charcos; for (const [s, lat, h, prof, len, w, t] of [[50, 0.8, 0.05, 3, 3, 1.2, 0.7], [80, -0.8, 0.05, 3, 3, 1.2, 0.7], [120, 0.85, 0.1, 7, 4, 1.4, 0.8], [150, -0.85, 0.1, 7, 4, 1.4, 0.8]]) { ed('pothole', { d: a + s, h, len, lado: lat > 0 ? 'L' : 'R', w, lat }); nat('charco', a + s, lat, { prof, s: t }); }
  ed('pothole', { d: a + 200, h: 0.22, len: 9 }); nat('charco', a + 200, 0, { prof: 16, s: 1.6 }); ed('pothole', { d: a + 250, h: 0.2, len: 5, lado: 'R', w: 1.7, lat: -1 }); nat('charco', a + 250, -1, { prof: 15, s: 1 });
  sector('charcos', 'Charcos de tres profundidades', a + 40, a + 265, 'Agua de 3 cm (km +50 y +80), 7 cm (+120 y +150) y 15–16 cm (+200, todo el ancho; +250, derecha), cada una dentro de un pozo más hondo.', [a + 50, a + 80, a + 120, a + 150, a + 200, a + 250]); }
// ---- 9 · cambios de altura
if (INI.altura != null) { const a = INI.altura; ed('rasante', { type: 'cresta', d: a + 80, h: 1.5, lenIn: 40, top: 8, lenOut: 40, pIn: 1, pOut: 1, round: 0.4 }); ed('rasante', { type: 'valle', d: a + 200, h: -1.5, lenIn: 45, top: 6, lenOut: 45, pIn: 1, pOut: 1, round: 0.4 });
  ed('rasante', { type: 'compresion', d: a + 290, h: -0.7, lenIn: 14, top: 0, lenOut: 12, pIn: 1.4, pOut: 0.8, round: 0.6 }); ed('raise', { d0: a + 370, d1: a + 370, h: 2, r: 50 });
  sector('altura', 'Cambios de altura', a + 30, a + 420, 'Cresta de 1,5 m, valle de 1,5 m, compresión de 0,7 m y loma de 2 m.', [a + 80, a + 200, a + 290, a + 370]); }
// ---- 10 · cambios de superficie
if (INI.superficies != null) { const a = INI.superficies; for (const [q, r, k] of [[60, 140, 'CLAY'], [140, 220, 'STONY'], [220, 300, 'GRAVEL'], [300, 380, 'ROAD']]) ed('piso', { d0: a + q, d1: a + r, side: 'both', road: k, cuneta: k === 'ROAD' ? 'pasto' : 'igual' });
  sector('superficies', 'Cambios de superficie', a + 40, a + 420, 'Ripio → tierra arcillosa → pedregoso → ripio → asfalto → ripio (80 m cada uno).', [a + 60, a + 140, a + 220, a + 300, a + 380]); }
for (const [id, n, v] of [['c2', 'Curva derecha R60', 45], ['horquilla', 'Horquilla R16', 21], ['enl2', 'Enlazadas R45', 35], ['c6', 'Curva izquierda R35', 40], ['c8', 'Curva derecha R55', 55]]) { const L = PLANO.find(p => p[0] === id); if (L) sector(id, n, INI[id], INI[id] + L[1], 'Curva con peralte automático, sin ediciones.', [INI[id] + v]); }

const orden = SEC.sort((a, b) => a.s0 - b.s0);
function proyecto() { const P = trazar(4).map(([x, y]) => ll(x, y)); { const [x, y] = FINO[FINO.length - 1]; P.push(ll(x, y)); }
  return { v: 1, app: 'generador-de-pistas', schema: 2, arquitectura: 2, semillaArboles: 1, ladosIndep: 1, patrones: 2, camino: 2, relieve: 2, ediciones: 2, saved: '2026-12-23T00:00:00.000Z', mode: 'route',
    inputs: { tname: CORTA ? 'phase41_corta' : 'phase41_control', closed: false, mode: 'route', veg: true, density: '0', surface: 'gravel' }, pick: { path: P.map(([a, b]) => 'f:' + a + ',' + b), steps: [0], virtual: [] },
    wps: [], edits: E, gps: null, rect: null, spawn: null, side: [], placed: O, recon: null, view: [...P[0], 14],
    phase41: { _: 'PHASE41: geometría de prueba controlada (tools/phase41/pista_control.js). NO es un camino real.' },
    estab_sintetico: { _: 'Terreno SINTÉTICO del harness (senos): solo se usa al generar con tools/ux_m9b/pagina.js. En la app abierta a mano el terreno es el real.', tipo: 'phase41_control', km: +(LARGO / 1000).toFixed(2), terreno: { amp: 6, onda: 500 } } }; }
const sectores = () => ({ _: 'Distancias d en metros del camino generado (las mismas del editor). La largada está en d = 60: el auto aparece en d = 55.', largo: D(LARGO), sectores: orden.map(q => ({ id: q.id, nombre: q.nombre, d0: D(q.s0), d1: D(q.s1), km: [+(D(q.s0) / 1000).toFixed(3), +(D(q.s1) / 1000).toFixed(3)], que: q.que, mirar: q.ver.map(D) })) });

// ---- vistas con pose ABSOLUTA (cam_abs / look_abs, las usa rg_cam_views). En AC (23/12) el auto parado giró de −0,1° a −1,0° y se corrió 0,3 m durante las
// capturas: relativas al auto, las de más de ~1 km quedaban hasta 15 m corridas. Las relativas quedan de respaldo para una versión vieja del app.
// ---- vistas en el marco del auto parado en AC_START_0 (tools/pipeline/ac_apps/rg_cam_views): adelante = tangente en la largada; `right_m` POSITIVO es
// la IZQUIERDA (docs/coordinacion/REGISTRO_COLA.md, test334). El origen del auto está ~0,58 m sobre la calzada.
const AUTO = 0.58;
function vistas(eje) { const d = eje.dist, n = d.length, ix = q => { let i = 0; while (i < n - 1 && d[i + 1] <= q) i++; return i; };
  const at = (q, lat, up) => { const i = ix(q), t = i < n - 1 ? (q - d[i]) / (d[i + 1] - d[i]) : 0, j = Math.min(n - 1, i + 1), m = (a, b) => a + (b - a) * t, T = eje.T[i], hw = eje.W[i] / 2;
    return [m(eje.C[i][0], eje.C[j][0]) - T[1] * lat, m(eje.C[i][1], eje.C[j][1]) + T[0] * lat, m(eje.hs[i], eje.hs[j]) + eje.SL[i] * Math.max(-hw, Math.min(hw, lat)) + up]; };
  const A = at(55, 0, AUTO), f = eje.T[ix(55)], izq = [-f[1], f[0]], out = {};
  const vista = (id, label, c, m, fov) => { const u = [c[0] - A[0], c[1] - A[1]], w = [m[0] - c[0], m[1] - c[1]], p = (a, b) => +(a[0] * b[0] + a[1] * b[1]).toFixed(2);
    out[id] = { label, view: 'window', overrides: { height_m: +(c[2] - A[2]).toFixed(2), right_m: p(u, izq), ahead_m: p(u, f), look_ahead_m: p(w, f), look_right_m: p(w, izq), look_down_m: +(c[2] - m[2]).toFixed(2), fov,
      cam_abs: [c[0], c[2], -c[1]].map(q => +q.toFixed(3)), look_abs: [m[0], m[2], -m[1]].map(q => +q.toFixed(3)) } }; }; // mundo de AC: [este, alto, −norte]. Con esto la vista no depende del auto
  for (const q of orden) q.ver.forEach((s, k) => { const x = D(s), id = `p41_${q.id}_${k + 1}`, t = `${q.nombre} · d ${Math.round(x)}`;
    vista(id + '_auto', t + ' · altura del piloto', at(x - 9, 0, 1.3), at(x + 4, 0, 0.1), 60);
    vista(id + '_cerca', t + ' · de cerca, del borde izquierdo hacia la derecha', at(x - 3.5, 1.6, 1.5), at(x + 1, -1.6, 0), 60); });
  for (const [id, x] of [['ripio', INI.ripio + 220], ['cunetas', INI.cunetas + 140], ['terreno', INI.terreno + 265], ['piedras', INI.piedras + 205]]) for (const sg of [1, -1]) vista(`p41_${id}_perfil_${sg > 0 ? 'izq' : 'der'}`, `Sección hacia ${sg > 0 ? 'la izquierda' : 'la derecha'} · d ${Math.round(D(x))}`, at(D(x) - 5, -sg * 0.5, 1.4), at(D(x) + 1, sg * 5, -0.2), 65);
  for (const [id, x] of [['c2', INI.c2 + 45], ['horquilla', INI.horquilla + 21], ['altura', INI.altura + 80]]) if (INI[id] != null) vista(`p41_${id}_alta`, `Vista alta · d ${Math.round(D(x))}`, at(D(x) - 28, 0, 9), at(D(x) + 5, 0, 0), 60);
  return out; }
// compara el plano con el camino generado: cuánto se corre d (para CORR)
function calibrar(eje) { const k0 = eje.dist.findIndex(q => q >= 60), O0 = eje.C[k0], out = []; /* el eje está centrado en el tramo y empieza 60 m antes (zona de largada) */  for (const [n, L] of PLANO) for (const s of [INI[n], INI[n] + L / 2]) { const [x0, y0] = en(s), x = x0 + O0[0], y = y0 + O0[1]; let b = 1e9, q = 0, v; eje.C.forEach((c, i) => { const T = eje.T[i], al = (x - c[0]) * T[0] + (y - c[1]) * T[1], r = Math.hypot(x - c[0], y - c[1]); if (r < b) { b = r; q = eje.dist[i] + al; v = [c[0] + T[0] * al - x, c[1] + T[1] * al - y]; } }); out.push([n, Math.round(s), +(q - s).toFixed(2), +b.toFixed(2), +v[0].toFixed(2), +v[1].toFixed(2)]); } return out; }
// compara dónde estuvo la cámara (capturas.json de la captura en AC) con dónde se pidió: error en m por vista
function comprobar(eje, vs, cap) { return cap.captures.filter(q => vs[q.name]).map(q => { const p = q.view_camera.camera_position_actual, o = vs[q.name].overrides.cam_abs; return [q.name, +Math.hypot(p[0] - o[0], p[2] - o[2]).toFixed(2), +(p[1] - o[1]).toFixed(2)]; }); }
module.exports = { PLANO, INI, LARGO, proyecto, sectores, vistas, calibrar, D, trazar };
if (require.main === module) { const [cmd, a, b] = process.argv.slice(2);
  if (cmd === 'proyecto') { fs.mkdirSync(a, { recursive: true }); fs.writeFileSync(path.join(a, (CORTA ? 'phase41_corta' : 'phase41_control') + '.pista.json'), JSON.stringify(proyecto())); fs.writeFileSync(path.join(a, 'sectores.json'), JSON.stringify(sectores(), null, 1)); console.log(`${a}: ${E.length} ediciones, ${O.length} objetos, ${(LARGO / 1000).toFixed(2)} km, ${orden.length} sectores`); }
  else if (cmd === 'vistas') { const V = vistas(JSON.parse(fs.readFileSync(a, 'utf8'))); fs.writeFileSync(b, JSON.stringify(V, null, 1)); console.log(`${b}: ${Object.keys(V).length} vistas`); }
  else if (cmd === 'calibrar') for (const q of calibrar(JSON.parse(fs.readFileSync(a, 'utf8')))) console.log(q.join('\t'));
  else if (cmd === 'comprobar') { const eje = JSON.parse(fs.readFileSync(a, 'utf8')), L = comprobar(eje, vistas(eje), JSON.parse(fs.readFileSync(b, 'utf8'))); for (const q of L) console.log(q.join('\t')); }
  else { console.error('uso: proyecto DIR | vistas eje.json salida.json | calibrar eje.json | comprobar eje.json capturas.json'); process.exit(1); } }
