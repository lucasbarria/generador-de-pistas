// Auditoría de superficies 10/12/2026 (docs/auditorias/superficies_2026_12): surfaces.ini real extraído de app.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const L = fs.readFileSync(__dirname + '/../src/app.js', 'utf8').split('\n');
const s = L.findIndex(l => l.startsWith('const SURF = {')), e = L.findIndex((l, i) => i > s && l.startsWith('}).map(([k, d])'));
const a = L.findIndex(l => l.startsWith('const SIDE_SURF')), b = L.findIndex(l => l.startsWith('function surfacesIni'));
const end = L.findIndex((l, i) => i > b && /^}\s*$/.test(l));
const X = new Function('HUM', [L.slice(s, e + 1).join('\n'), L.slice(a, end + 1).join('\n').replace(/^\/\/.*$/gm, ''),
  'const log = () => {}; const aguaCfg = () => ({ hum: HUM });', 'return { SURF, MATDEF, surfDef, acKeyMap, wetFriction, surfacesIni };'].join('\n'));
const dry = X(0), ROAD_KEYS = ['ROAD', 'STONY', 'GRAVEL', 'CLAY', 'WET', 'LOOSE', 'MUD', 'SNOW', 'ICE'];
const parse = ini => Object.fromEntries(ini.split('[SURFACE_').slice(1).map(sec => { const o = {}; for (const m of sec.matchAll(/^([A-Z_]+)=(.*)$/gm)) o[m[1]] = m[2]; return [o.KEY, o]; }));
const SIDE = []; for (const q of ['DITCH', 'SOFT', 'VERGE']) for (const k of ROAD_KEYS) SIDE.push(q + k);
const KEYS = [...Object.keys(dry.SURF), ...SIDE];
test('ROAD_KEYS del app coincide con el usado en la prueba', () => { assert.match(L.join('\n'), /const ROAD_KEYS = \['ROAD', 'STONY', 'GRAVEL', 'CLAY', 'WET', 'LOOSE', 'MUD', 'SNOW', 'ICE'\];/); });
test('ninguna clave AC contiene a otra (todas las superficies + costados de cada piso del editor)', () => {
  const v = Object.values(dry.acKeyMap(KEYS)); assert.deepEqual(v.filter(x => v.some(y => y !== x && y.includes(x))), []); });
test('pisos del camino: DIRT_ADDITIVE 0 e IS_VALID_TRACK 1 (sin ensuciar cubiertas en AC sin CSP)', () => {
  const ini = parse(dry.surfacesIni(KEYS.filter(k => dry.surfDef(k)))), M = dry.acKeyMap(KEYS);
  for (const k of ROAD_KEYS) { const r = ini[M[k] || k]; assert.ok(r, k); assert.equal(r.DIRT_ADDITIVE, '0', k); assert.equal(r.IS_VALID_TRACK, '1', k); } });
test('cada superficie exportada tiene FRICTION en (0, 1] y DAMPING >= 0', () => {
  const ini = parse(dry.surfacesIni(KEYS.filter(k => dry.surfDef(k))));
  for (const [k, r] of Object.entries(ini)) { assert.ok(+r.FRICTION > 0 && +r.FRICTION <= 1, k + ' ' + r.FRICTION); assert.ok(+r.DAMPING >= 0, k); } });
test('costados: menos agarre que su piso, nunca más', () => {
  for (const k of SIDE) { const d = dry.surfDef(k), base = dry.SURF[k.replace(/^(DITCH|SOFT|VERGE)/, '')]; assert.ok(d.mu < base.mu, k); } });
test('orden de agarre en seco: asfalto > ripio > nieve > barro > hielo (post-M5 16/12: nieve +10 % = 0,55 > barro 0,52)', () => {
  const m = k => dry.SURF[k].mu; assert.ok(m('ROAD') > m('GRAVEL') && m('GRAVEL') > m('SNOW') && m('SNOW') > m('MUD') && m('MUD') > m('ICE')); });
test('lluvia: el agarre baja y nunca sube; sin lluvia no cambia', () => {
  const wet = X(1); for (const k of KEYS) { const d = dry.surfDef(k); if (!d) continue; assert.equal(dry.wetFriction(k, d), 1, k); assert.ok(wet.wetFriction(k, d) <= 1, k); } });
test('toda superficie de MATDEF tiene física en SURF', () => { for (const k of Object.keys(dry.MATDEF)) assert.ok(dry.SURF[k], k); });
test('tira continua del camino: asfalto, mojado, nieve, hielo, tierra y barro conservan su material; solo ripio y pedregoso van en la tira de ripio', () => {
  const i = L.findIndex(l => l.startsWith('const STRIP_OWN_MAT')); assert.ok(i >= 0);
  const f = new Function(L[i] + '\n' + L[i + 1] + '\nreturn onRoadStrip;')();
  for (const m of ['asphalt', 'wet', 'snow', 'ice', 'clay', 'mud']) assert.equal(f({ road: true, ds: [], mat: m }), false, m);
  for (const m of ['gravel', 'loose']) assert.equal(f({ road: true, ds: [], mat: m }), true, m);
  assert.equal(f({ road: true, mat: 'gravel' }), false); // sin coordenadas de camino (ds) no se puede tirar
  const src = L.join('\n'); assert.match(src, /roads = r\.meshes\.filter\(onRoadStrip\)/); assert.match(src, /r\.meshes\.filter\(m => !onRoadStrip\(m\)\)/); });
