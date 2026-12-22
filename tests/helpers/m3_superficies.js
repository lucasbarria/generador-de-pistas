'use strict';
// M3-FIS (15/12/2026): arma en Node el camino REAL de surfaces.ini (SURF de src/app.js + override de
// config/parametros_fisicos.json + surfDef/acKeyMap/wetFriction/surfacesIni) y un camino sintético con Core.buildRoute.
// Lo usan tests/fisica_superficies_m3.test.js y la captura de la línea base (fc300d2).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const ROOT = path.join(__dirname, '..', '..');

function superficies({ hum = 0, controles = null, documento = null, appSrc = null, json = null } = {}) {
  const L = (appSrc || fs.readFileSync(path.join(ROOT, 'src', 'app.js'), 'utf8')).split('\n');
  const s = L.findIndex(l => l.startsWith('const SURF = {')), e = L.findIndex((l, i) => i > s && l.startsWith('}).map(([k, d])'));
  const j0 = L.findIndex(l => l.startsWith('if (PHYS && PHYS.superficies) for')), j1 = L.findIndex((l, i) => i >= j0 && l.includes('MATDEF[k].phys = SURF[k]; }'));
  const a = L.findIndex(l => l.startsWith('const SIDE_SURF')), b = L.findIndex(l => l.startsWith('function surfacesIni'));
  const end = L.findIndex((l, i) => i > b && /^}\s*$/.test(l));
  if ([s, e, j0, j1, a, b, end].some(x => x < 0)) throw new Error('no se encontró un bloque de app.js');
  const PHYS = json || JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'parametros_fisicos.json'), 'utf8'));
  const doc = documento || (controles ? { getElementById: id => (id in controles ? { value: String(controles[id]), defaultValue: '' } : null) } : undefined);
  // textos y restablecer de la interfaz (desde «function fisTextos» hasta antes del cableado de los botones), si existen
  const u0 = L.findIndex(l => l.startsWith('function fisTextos(')), u1 = L.findIndex((l, i) => i > u0 && l.startsWith("if (typeof document !== 'undefined' && document.getElementById('fisBox'))"));
  const ui = u0 > 0 && u1 > u0 ? L.slice(u0, u1).join('\n') : '';
  const f = new Function('HUM', 'PHYS', 'document', 'Event', [L.slice(s, e + 1).join('\n'), L.slice(j0, j1 + 1).join('\n'), L.slice(a, end + 1).join('\n'), ui,
    'function log() {} function aguaCfg() { return { hum: HUM }; }',
    'return { SURF, MATDEF, surfDef, acKeyMap, wetFriction, surfacesIni, fisCfg: typeof fisCfg === "function" ? fisCfg : null, fisAplicar: typeof fisAplicar === "function" ? fisAplicar : null, fisRecomendados: typeof fisRecomendados === "function" ? fisRecomendados : null, fisRestablecer: typeof fisRestablecer === "function" ? fisRestablecer : null, fisTextos: typeof fisTextos === "function" ? fisTextos : null, FIS_CTL: typeof FIS_CTL !== "undefined" ? FIS_CTL : null };'].join('\n'));
  return f(hum, PHYS, doc, class { constructor(t) { this.type = t; } });
}

// claves de una pista de ripio de Río Grande SIN barro, hielo ni charcos (camino, cunetas, banquinas, banco, costados)
const CLAVES_SIN_BARRO = ['GRAVEL', 'GRAVELN', 'LOOSE', 'BANK', 'STONY', 'STONYN', 'STONYL', 'STONYB', 'CLAY', 'ROAD', 'SNOW', 'DSLOPE', 'DBOT', 'DWALL', 'BLOOSE', 'BANQ', 'CORDON',
  'DITCH', 'WALL', 'GRASS', 'DITCHGRAVEL', 'SOFTGRAVEL', 'VERGEGRAVEL', 'DITCHLOOSE', 'VERGECLAY', 'DITCHSTONY', 'VERGEROAD'];

// camino sintético de 1,2 km; con barro: 400–800 m MUD con huellones (rutAt) en 500–700 m
function camino(Core, { barro = false, barroProf, barroRampa } = {}) {
  const PTS = []; for (let d = 0; d <= 1200; d += 50) PTS.push([d, 40 * Math.sin(d / 150)]);
  const o = { pts: PTS, closed: false, width: 7, hSmooth: 0, height: x => 100 + 0.01 * x, ditch: 'both', procAccess: false,
    reliefAt: (d, s) => { let z = 0.03 * Math.sin(d * 1.3) * Math.cos(s * 2); if (globalThis.RODADAS && globalThis.RODADAS.current) z += globalThis.RODADAS.current.dz(d, s, true); return z; },
    rodadas: { on: true, seed: 10, trafico: 1, sep: 1.5, secundarias: null, dispersion: 1, ancho: 0.2, filas: 4, humClima: 0 } };
  if (barro) { o.surfaceAt = d => (d >= 400 && d < 800 ? 'MUD' : 'GRAVEL'); o.rutAt = d => (d >= 500 && d < 700 ? { D: 0.14, tw: 0.78, rw: 0.23 } : null); }
  if (barroProf !== undefined) o.barroProf = barroProf;
  if (barroRampa !== undefined) o.barroRampa = barroRampa;
  return Core.buildRoute(o);
}
function hashMallas(meshes) {
  const h = crypto.createHash('sha256');
  for (const m of meshes) { h.update(m.name + '|' + m.mat + '|' + (m.physOnly ? 1 : 0) + '\n'); h.update(JSON.stringify(m.v)); h.update(JSON.stringify(m.uv)); h.update(JSON.stringify(m.f)); }
  return h.digest('hex');
}
const sha = t => crypto.createHash('sha256').update(t).digest('hex');
module.exports = { superficies, CLAVES_SIN_BARRO, camino, hashMallas, sha, ROOT };
