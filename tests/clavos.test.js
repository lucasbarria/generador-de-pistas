// HIELO fase 2: huellas de neumáticos con CLAVOS sobre hielo (perfil hielo_clavos, calco fade_rodada_clavos), sistema universal de rodadas.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = __dirname + '/../src/';
const R = require(path + 'rodadas.js');
globalThis.RODADAS = R;
const Core = require(path + 'core.js');

// ruta con rectas largas y una horquilla cerrada (radio ~30 m) para tener los cuatro estados
const PTS = []; for (let d = 0; d <= 300; d += 20) PTS.push([d, 0]);
for (let a = 1; a <= 12; a++) { const t = -Math.PI / 2 + Math.PI * a / 12; PTS.push([300 + 30 * Math.cos(t), 30 + 30 * Math.sin(t)]); }
for (let d = 280; d >= 0; d -= 20) PTS.push([d, 60]);
const ROD = extra => ({ on: true, seed: 10, trafico: 1, sep: 1.5, secundarias: null, dispersion: 1, ancho: 0.2, filas: 4, humClima: 0, ...(extra || {}) });
const ruta = (key, rod, extra) => Core.buildRoute({ pts: PTS, closed: false, width: 7, hSmooth: 0, height: () => 100, ditch: 'both', procAccess: false,
  reliefAt: () => 0, surfaceAt: () => key, rodadas: rod, ...(extra || {}) });
const decals = r => r.meshes.filter(m => /^DECAL_.*RODADA/.test(m.name));

test('perfil hielo_clavos: sin surco, solo calco, mat fade_rodada_clavos', () => {
  const P = R.PERFIL.hielo_clavos;
  assert.deepEqual({ prof: P.prof, labio: P.labio, ancho: P.ancho, mat: P.mat, sec: P.sec, fis: P.fis }, { prof: 0, labio: 0, ancho: 0.2, mat: 'fade_rodada_clavos', sec: 0.8, fis: false });
  assert.equal(R.perfilDeClave('ICE', 0, true), 'hielo_clavos');
  assert.equal(R.perfilDeClave('ICE', 0, false), 'hielo');
  assert.equal(R.perfilDeClave('ICE', 0), 'hielo', 'sin el parámetro, como antes');
});

test('ICE con clavos → calcos fade_rodada_clavos (y ninguno fade_rodada_hielo)', () => {
  const r = ruta('ICE', ROD({ clavos: true })), D = decals(r).filter(m => !m.salida); /* 12/12: las salidas al pasto van con calco de nieve (rodadas_curvas) */
  assert.ok(r.rodadas.perfil(150).mat === 'fade_rodada_clavos');
  assert.ok(D.length > 0); assert.deepEqual([...new Set(D.map(m => m.mat))], ['fade_rodada_clavos']);
  for (const m of D) { const col = m.clavos * 2; for (const [u] of m.uv) assert.ok(u >= col / 8 - 1e-9 && u <= (col + 2) / 8 + 1e-9, `u ${u} fuera del estado ${m.clavos}`);
    for (const v of m.v) assert.ok(v.every(Number.isFinite)); }
  // también desde o.hielo.clavos
  const r2 = ruta('ICE', ROD(), { hielo: { cobertura: 0.3, variante: 'auto', semilla: 1, clavos: true } });
  assert.ok(decals(r2).some(m => m.mat === 'fade_rodada_clavos'));
});

test('clavos desactivados → perfil hielo (fade_rodada_hielo)', () => {
  for (const rod of [ROD({ clavos: false }), ROD()]) { const r = ruta('ICE', rod);
    assert.equal(R.perfilDeClave('ICE', 0, false), 'hielo'); assert.equal(r.rodadas.perfil(150).mat, 'fade_rodada_hielo');
    assert.ok(!decals(r).some(m => m.mat === 'fade_rodada_clavos')); }
});

test('estado de maniobra: recta / curva leve / curva fuerte / frenada según K y BZ', () => {
  assert.equal(R.estadoClavos(0, 0), 0);
  assert.equal(R.estadoClavos(1 / 100, 0), 1);
  assert.equal(R.estadoClavos(-1 / 25, 1), 2);
  assert.equal(R.estadoClavos(0.001, 0.8), 3);
  assert.equal(R.ESTADOS_CLAVOS.length, 4);
  // en la ruta: hay tramos de recta, de curva fuerte (horquilla) y de frenada antes de entrar
  const r = ruta('ICE', ROD({ clavos: true })), est = new Set(decals(r).map(m => m.clavos));
  for (const e of [0, 2, 3]) assert.ok(est.has(e), `falta el estado ${e}: ${[...est]}`);
  const c0 = r.ctxAt(50), c1 = r.ctxAt(300 + 30 * Math.PI / 2), c2 = r.ctxAt(280);
  assert.equal(R.estadoClavos(c0.K, c0.BZ), 0, 'recta lejos de la curva');
  assert.equal(R.estadoClavos(c1.K, c1.BZ), 2, 'mitad de la horquilla');
  assert.equal(R.estadoClavos(c2.K, c2.BZ), 3, 'frenada antes de la horquilla');
});

test('determinista: misma configuración → mismas mallas', () => {
  const a = decals(ruta('ICE', ROD({ clavos: true }))), b = decals(ruta('ICE', ROD({ clavos: true })));
  assert.equal(JSON.stringify(a.map(m => [m.name, m.mat, m.clavos, m.v, m.uv, m.f])), JSON.stringify(b.map(m => [m.name, m.mat, m.clavos, m.v, m.uv, m.f])));
});

// 12/12 (Lucas pidió clavos sobre la capa de hielo en cualquier piso): sin capa de hielo no hay clavos fuera del ICE; con capa, ver clavos_capa.test.js
test('sin hielo: con clavos activos no aparece fade_rodada_clavos en otros pisos', () => {
  for (const k of ['GRAVEL', 'ROAD', 'SNOW', 'CLAY', 'MUD']) {
    assert.notEqual(R.perfilDeClave(k, 0, true), 'hielo_clavos', k);
    const r = ruta(k, ROD({ clavos: true }), { hielo: null });
    assert.ok(!decals(r).some(m => m.mat === 'fade_rodada_clavos'), k);
  }
});

test('exportación: fade_rodada_clavos en la clase huella de ac.json y en SOAKING_MATERIALS', () => {
  const fs = require('fs'), ac = JSON.parse(fs.readFileSync(__dirname + '/../config/render/ac.json', 'utf8'));
  const h = ac.materialMap.find(e => e.clase === 'huella'); assert.ok(new RegExp(h.match).test('fade_rodada_clavos'));
  // SEG-07: antes era una regex sobre el texto de entorno.js (`SOAKING_MATERIALS[^\n]*fade_rodada_clavos`).
  // Ahora se ejecuta cspExtConfig (la función real) sobre las mallas de una ruta ICE con clavos generada por
  // Core.buildRoute: prueba que el material sale en la ruta Y que el ext_config lo declara en RainFX.
  // La regex vieja se quita porque esta prueba la cubre entera (mismo hecho, verificado de punta a punta).
  const ent = fs.readFileSync(path + 'entorno.js', 'utf8'), i0 = ent.indexOf('function cspExtConfig(');
  assert.ok(i0 >= 0, 'falta cspExtConfig en entorno.js');
  let d = 0, j = ent.indexOf('{', i0), q = null, esc = false;
  for (; j < ent.length; j++) { const c = ent[j];
    if (q) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (c === '{') d++; else if (c === '}' && --d === 0) break; }
  const cspExtConfig = new Function(ent.slice(i0, j + 1) + '\nreturn cspExtConfig;')();
  const r = ruta('ICE', ROD({ clavos: true }));
  assert.ok(r.meshes.some(m => m.mat === 'fade_rodada_clavos'), 'la ruta ICE con clavos debe traer fade_rodada_clavos');
  const soak = cspExtConfig(r).split(/\r?\n/).find(l => l.startsWith('SOAKING_MATERIALS = '));
  assert.ok(soak, 'falta SOAKING_MATERIALS en el ext_config');
  assert.ok(soak.slice('SOAKING_MATERIALS = '.length).split(', ').includes('fade_rodada_clavos'), soak);
  // y sin clavos no se declara un material que la pista no tiene
  const sin = cspExtConfig(ruta('ICE', ROD({ clavos: false }))).split(/\r?\n/).find(l => l.startsWith('SOAKING_MATERIALS = '));
  assert.ok(!sin.split(', ').includes('fade_rodada_clavos'), sin);
});
