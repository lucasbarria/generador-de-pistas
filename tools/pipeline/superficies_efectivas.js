// Valores físicos EFECTIVOS de cada superficie (10/12/2026, proyecto de realismo).
// Aplica config/parametros_fisicos.json sobre SURF igual que app.js al compilar y arma el surfaces.ini real.
// Uso: node tools/pipeline/superficies_efectivas.js [surfaces.ini instalado] > salida.md
const fs = require('fs'), path = require('path'), R = path.join(__dirname, '..', '..');
const L = fs.readFileSync(path.join(R, 'src', 'app.js'), 'utf8').split('\n');
const s = L.findIndex(l => l.startsWith('const SURF = {')), e = L.findIndex((l, i) => i > s && l.startsWith('}).map(([k, d])'));
const a = L.findIndex(l => l.startsWith('const SIDE_SURF')), b = L.findIndex(l => l.startsWith('function surfacesIni'));
const end = L.findIndex((l, i) => i > b && /^}\s*$/.test(l));
const ph = L.findIndex(l => l.startsWith('if (PHYS && PHYS.superficies)'));
const PHYS = JSON.parse(fs.readFileSync(path.join(R, 'config', 'parametros_fisicos.json'), 'utf8'));
const mk = (withPhys, hum) => new Function('PHYS', [L.slice(s, e + 1).join('\n'), 'const DECL = JSON.parse(JSON.stringify(SURF));',
  withPhys ? L.slice(ph, ph + 2).join('\n') : '', L.slice(a, end + 1).join('\n').replace(/^\/\/.*$/gm, ''),
  `const log = () => {}; const aguaCfg = () => ({ hum: ${hum} });`, 'return { SURF, DECL, surfDef, acKeyMap, wetFriction, surfacesIni };'].join('\n'))(PHYS);
const P = mk(true, 0), PW = mk(true, 1);
const parse = ini => Object.fromEntries(ini.split('[SURFACE_').slice(1).map(sec => { const o = {}; for (const m of sec.matchAll(/^([A-Z_]+)=(.*)$/gm)) o[m[1]] = m[2].trim(); return [o.KEY, o]; }));
const RK = ['ROAD', 'STONY', 'GRAVEL', 'CLAY', 'WET', 'LOOSE', 'MUD', 'SNOW', 'ICE'];
const KEYS = [...Object.keys(P.SURF)]; for (const q of ['DITCH', 'SOFT', 'VERGE']) for (const k of RK) KEYS.push(q + k);
const AK = P.acKeyMap(KEYS), ini = parse(P.surfacesIni(KEYS.filter(k => P.surfDef(k)), AK)), iniW = parse(PW.surfacesIni(KEYS.filter(k => PW.surfDef(k)), AK));
const inst = process.argv[2] ? parse(fs.readFileSync(process.argv[2], 'utf8')) : {};
const f = (x, n = 3) => x == null || x === '' ? '—' : (+x).toFixed(n).replace(/\.?0+$/, '') || '0';
const rows = [];
for (const k of KEYS) { const d = P.surfDef(k); if (!d) continue; const key = AK[k] || k, r = ini[key] || {}, w = iniW[key] || {}, I = inst[key];
  const decl = P.DECL[k], ov = PHYS.superficies[k] && typeof PHYS.superficies[k] === 'object' && 'friction' in PHYS.superficies[k] ? PHYS.superficies[k] : null;
  const cambia = ov && (ov.friction !== decl.mu || ov.damping !== decl.damp);
  rows.push(`| ${k} | ${key} | ${decl ? f(decl.mu) + ' / ' + f(decl.damp) : 'derivada'} | ${ov ? f(ov.friction) + ' / ' + f(ov.damping) + (cambia ? ' **(pisa)**' : '') : '—'} | ${f(r.FRICTION)} / ${f(r.DAMPING)} | ${r.DIRT_ADDITIVE} | ${r.IS_VALID_TRACK} | ${r._EXT_SURFACE_TYPE ? r._EXT_SURFACE_TYPE + ' ' + r._EXT_SURFACE_TYPE_MODIFIER : '—'} | ${f(w.FRICTION)} | ${I ? f(I.FRICTION) + ' / ' + f(I.DAMPING) + ' / dirt ' + I.DIRT_ADDITIVE : 'no está'} |`); }
console.log(`| Clave interna | Clave AC | Declarado SURF (FRICTION / DAMPING) | parametros_fisicos.json | Compilado y exportado hoy | DIRT | Pista válida | CSP | Con lluvia plena | Instalado en ux254 (FRICTION / DAMPING / DIRT) |
|---|---|---|---|---|---|---|---|---|---|
${rows.join('\n')}`);
