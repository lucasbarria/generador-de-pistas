// M8-C2 (20/12/2026): recorridos SINTÉTICOS para validar la arquitectura 2 del núcleo (Core.buildRoute) sin navegador: varios juegos
// de opciones que recorren las partes del núcleo (máscara real y franjas, relieve, costados de Río Grande con banda pintada y talud,
// barro con piel y barro profundo, huellones, rodadas con salidas, parches, líneas, hielo con clavos, ediciones de forma/ancho/lomos).
// No son caminos reales ni Parque Nacional. huella(res) = sha256 de TODO lo que sale del núcleo (mallas con nombres, banderas y
// geometría; perfil; bandas; segmentos). Uso: const F = require('./fixtures')(srcDir); F.casos.mascara(km, extra) → opciones.
'use strict';
const path = require('path'), fs = require('fs'), crypto = require('crypto');
module.exports = function (src) {
  src = path.resolve(src);
  globalThis.RODADAS = require(path.join(src, 'rodadas.js'));
  const Core = require(path.join(src, 'core.js')), RG = require(path.join(src, 'rgmask.js'));
  const PHYS = JSON.parse(fs.readFileSync(path.join(src, '..', 'config', 'parametros_fisicos.json'), 'utf8'));
  const eje = (km, tipo) => { const P = []; const L = km * 1000; for (let d = 0; d <= L; d += 20) { const y = tipo === 'recto' ? 0 : 260 * Math.sin(d / 380) + 90 * Math.sin(d / 97); P.push([d, y]); } return P; };
  const height = (x, y) => 8 * Math.sin(x / 400) * Math.cos(y / 520) + 3 * Math.sin((x + y) / 170) + 0.002 * x;
  const cls = m => m.bank > 0.4 ? 'B' : m.trk > 0.4 ? 'T' : Math.max(m.ridge, m.windrow) > 0.45 || m.loose > 0.6 ? 'L' : 'N';
  const mascara = () => { RG.setFloors('ripio', [], []); return {
    bandClass: (d, s, hw) => { const c = {}, dw = 0.12 * hw / 10 * 1.5; for (const [a, b] of [[0, 0], [-0.15, -dw], [0.15, dw], [-0.15, dw], [0.15, -dw]]) { const k = cls(RG.at(d + a, s + b, hw)); c[k] = (c[k] || 0) + 1; }
      let best = 'N', bn = -1; for (const k of ['B', 'T', 'L', 'N']) if ((c[k] || 0) > bn) { bn = c[k] || 0; best = k; } return best; },
    onCurv: (K, dist, step, closed, total) => { const N = Math.ceil(total) + 2, B = new Float32Array(N), BS = new Int8Array(N), CUT = new Float32Array(N), CS = new Int8Array(N);
      for (let d = 0, i = 0; d < N; d++) { while (i < K.length - 2 && dist[i + 1] < d) i++; const k = K[Math.min(i, K.length - 1)]; B[d] = Math.min(1, Math.abs(k) * 40); BS[d] = k >= 0 ? -1 : 1; CUT[d] = Math.min(1, Math.abs(k) * 30); CS[d] = k >= 0 ? 1 : -1; }
      RG.setCurves({ B, BS, CUT, CS, shift: 0.35, ancho: 1.6 }); },
    bankAt: (d, s, hw) => RG.at(d, s, hw).bank || 0,
    reliefAt: (d, s, hw, c) => { const m = RG.at(d, s, hw, true); const R = globalThis.RODADAS && globalThis.RODADAS.current; const q = R ? R.at(d, s) : null;
      return -0.02 * m.trk + 0.01 * m.ridge + 0.004 * Math.sin(d / 3.1) * Math.cos(s * 1.7) * (1 + Math.abs(c.G || 0)) - (q ? 0.01 * q.comp : 0) + (c.vis ? 0.006 * Math.sin(d * 2.3 + s * 3) : 0); } }; };
  const base = (km, tipo) => ({ pts: eje(km, tipo), closed: false, width: 7, hSmooth: 30, height, procAccess: true, stones: 1 });
  const surf = L => (d, h) => { const k = Math.floor(d / 330) % 5; return k === 2 ? 'MUD' : k === 4 ? 'STONY' : 'GRAVEL'; };
  // «liviano»: las opciones del banco del núcleo de M8-C (tools/m8c/nucleo_m8c.js: sin piedras ni accesos, máscara real en franjas y
  // relieve con sus firmas para las cachés del editor): entra en memoria a 40 km también con la arquitectura 1
  const liviano = () => { const M = mascara(); const F64 = new Float64Array(1), U = new Uint32Array(F64.buffer), o2 = new Uint32Array(2);
    const reliefFirma = (d, c) => { let h1 = 0x811c9dc5 | 0, h2 = 7; const add = x => { F64[0] = +x; h1 = Math.imul(h1 ^ U[0], 16777619); h1 = Math.imul(h1 ^ U[1], 16777619); h2 = Math.imul(h2 ^ U[1], 0x5bd1e995) ^ U[0]; };
      add(d); for (const x of RG.firmaBandas(d)) add(x); add(c.G || 0); o2[0] = h1 >>> 0; o2[1] = h2 >>> 0; return o2; };
    return { ...M, reliefAt: (d, s, hw, c) => { const m = RG.at(d, s, hw, true); return -0.02 * m.trk + 0.01 * m.ridge + 0.004 * Math.sin(d / 3.1) * Math.cos(s * 1.7) * (1 + Math.abs(c.G || 0)); },
      bandClassFirma: d => RG.firmaBandas(d), bandClassVer: () => RG.versionBandas(), reliefFirma, reliefVer: () => RG.versionBandas() }; };
  const casos = {
    liviano: (km = 2, x = {}) => ({ ...base(km), procAccess: false, stones: 0, ditch: 'both', surfaceAt: () => 'GRAVEL', ...liviano(), ...x }),
    mascara: (km = 2, x = {}) => ({ ...base(km), ditch: 'both', surfaceAt: () => 'GRAVEL', ...mascara(), ...x }),
    costados: (km = 2, x = {}) => ({ ...base(km), ditch: 'auto', bordes: { ...PHYS.costados.bordes_rio_grande, seed: 3 }, tal: { ...PHYS.costados.taludes, k: 1 }, surfaceAt: () => 'GRAVEL', sideVis: true, semillaBordes: 5, semillaPatrones: 9, ...mascara(), ...x }),
    // M8-C3: «app» = «costados» con las firmas de las cachés del editor que pasa la app (franjas y relieve por fila: routeArgs de app.js)
    app: (km = 2, x = {}) => { const M = mascara(), L = liviano(); return { ...base(km), ditch: 'auto', bordes: { ...PHYS.costados.bordes_rio_grande, seed: 3 }, tal: { ...PHYS.costados.taludes, k: 1 }, surfaceAt: () => 'GRAVEL', sideVis: true, semillaBordes: 5, semillaPatrones: 9, ...M,
      bandClassFirma: L.bandClassFirma, bandClassVer: L.bandClassVer, reliefFirma: L.reliefFirma, reliefVer: L.reliefVer, ...x }; },
    pisos: (km = 2, x = {}) => ({ ...base(km), ditch: 'auto', bordes: { ...PHYS.costados.bordes_rio_grande, seed: 2 }, tal: { ...PHYS.costados.taludes, k: 1 }, sideVis: true, surfaceAt: surf(km), barroProf: 1, barroRampa: 8,
      rutAt: d => (d > 900 && d < 1050) ? { D: 0.08, tw: 0.8 } : null, rodadas: { on: true, seed: 4, trafico: 1.2 }, parches: { mats: new Set(['gravel', 'mud', 'loose']), L: 10 }, lines: false, ...mascara(), ...x }),
    hielo: (km = 1.2, x = {}) => ({ ...base(km), ditch: 'both', surfaceAt: () => 'GRAVEL', rodadas: { on: true, seed: 7, clavos: true }, hielo: { cobertura: 0.4, semilla: 3, clavos: true }, ...mascara(), ...x }),
  };
  const bell = (x, half) => Math.abs(x) >= half ? 0 : 0.5 * (1 + Math.cos(Math.PI * x / half));
  // ediciones como las de editFns de la app (forma, ancho, lomos, peralte)
  const edits = E => ({ widthAt: d => { let w = 7; for (const e of E) if (e.kind === 'width' && d >= e.d0 && d <= e.d1) w = e.w; return w; },
    bankAt0: null, offsetAt: d => { let s = 0; for (const e of E) if (e.kind === 'bump') s += e.h * bell(d - e.d, e.len / 2); return s; }, offsetBreaks: [],
    shapeAt: E.some(e => e.kind === 'shape') ? d => { let x = 0, y = 0; for (const e of E) if (e.kind === 'shape') { const w = bell(d - e.d, e.r); x += e.dx * w; y += e.dy * w; } return [x, y]; } : null });
  const H = () => { const h = crypto.createHash('sha256'); const F = new Float64Array(1), B = new Uint8Array(F.buffer);
    const v = x => { if (x == null) h.update('~'); else if (typeof x === 'number') { F[0] = x; h.update(B); } else if (typeof x === 'string' || typeof x === 'boolean') h.update(typeof x + String(x) + '|');
      else if (ArrayBuffer.isView(x) || Array.isArray(x)) { h.update('[' + x.length); for (const y of x) v(y); h.update(']'); }
      else if (x instanceof Map || x instanceof Set) { h.update('M'); for (const y of x) v(y); }
      else if (typeof x === 'object') { for (const k of Object.keys(x).sort()) { if (typeof x[k] === 'function') continue; h.update(k + ':'); v(x[k]); } } };
    return { v, fin: () => h.digest('hex') }; };
  const MALLA_EXCL = new Set(['route', 'riMin', 'riMax', '_bb']); // cachés que agrega el editor (no son la malla)
  const huellaMalla = m => { const h = H(); for (const k of Object.keys(m).sort()) { if (MALLA_EXCL.has(k) || typeof m[k] === 'function') continue; h.v(k); h.v(m[k]); } return h.fin(); };
  const huella = (r, opt = {}) => { const h = H(); h.v(r.meshes.length); for (const m of r.meshes) h.v(huellaMalla(m));
    for (const k of ['C', 'hs', 'W', 'SL', 'SURF', 'dist', 'total', 'n', 'DL', 'DR', 'EX', 'segs', 'SB', 'sideBands', 'accessPts', 'CKL', 'CKR']) { h.v(k); h.v(r[k]); }
    if (!opt.sinStats) { h.v('stats'); h.v(r.stones); } return h.fin(); };
  return { Core, RG, casos, edits, huella, huellaMalla, PHYS };
};
