// M5-I6 (16/12/2026): perfil de peso por km («Calidad del tramo», #perfilPeso). Se ejecuta el bloque real de src/app.js
// (desde MAX_KM hasta kmCheck) y se comprueba:
//   - «auto» (el valor por defecto) da EXACTAMENTE lo de antes a cualquier largo: hasta 10 km todo el detalle (bandas 512×8192,
//     matas y gravilla al 100 %, calcos cada 0,5 m) y arriba el perfil liviano (256×4096, 40 % × 10/km, calcos cada 1 m);
//   - máxima / equilibrada / optimizada dan lo mismo a 2 km que a 50 km (no dependen del largo: la densidad por km es constante);
//   - equilibrada solo cambia la resolución de las bandas a lo largo (la geometría no cambia);
//   - optimizada no baja la densidad con el largo como el liviano (40 % constante: 50 km lleva 5 veces lo del liviano);
//   - paintSideBands y paintSideBandsRef toman el tamaño de la banda del perfil (LARGO.sbFull) y, sin perfil, SBP (512×8192);
//   - el <select id="perfilPeso"> del panel tiene una opción por perfil y «auto» seleccionada.
// Y el desglose del KN5 (tools/m5_desglose_kn5.py) clasifica bien un KN5 mínimo armado acá (texturas, mallas, distancia, duplicados).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');

function bloque() {
  const ini = src.indexOf('const MAX_KM = 60, WARN_KM = 10;'), fin = src.indexOf('function kmCheck(km)');
  assert.ok(ini > 0 && fin > ini);
  return new Function(src.slice(ini, fin) + '\nreturn { LARGO, largoSet, largoTexto, perfilPeso, WARN_KM };')();
}
// referencia: el largoSet de antes de I6 (ac4516d), copiado literalmente, más lo que leían paintSideBands y los calcos
function antes(km) {
  const on = km > 10, f = on ? 0.4 * Math.min(1, 10 / km) : 1;
  return { on, stones: f, tuft: f, banda: on ? [256, 4096] : [512, 8192], filas: on ? 2 : 4 };
}
const SBP = { NU: 512, NV: 8192 };
const banda = L => { const F = L.sbFull || SBP; return [F.NU, F.NV]; };
const filas = L => L.filas || (L.on ? 2 : 4);

test('perfil auto (por defecto) = comportamiento de antes a cualquier largo', () => {
  const P = bloque();
  for (const km of [0, 0.5, 2.6, 8, 10, 10.01, 12, 20, 50, 60]) {
    for (const per of [undefined, 'auto', 'cualquiera']) {
      const L = P.largoSet(km, per), A = antes(km);
      assert.equal(L.on, A.on, km + ' km'); assert.equal(L.tuft, A.tuft); assert.equal(L.stones, A.stones);
      assert.deepEqual(banda(L), A.banda, km + ' km banda'); assert.equal(filas(L), A.filas); assert.equal(L.perfil, 'auto');
    }
    assert.equal(P.largoTexto(P.largoSet(km)), km > 10 ? P.largoTexto(P.largoSet(km, 'auto')) : '');
  }
});

test('máxima, equilibrada y optimizada no dependen del largo; qué cambia cada una', () => {
  const P = bloque(), M = {};
  for (const per of ['maxima', 'equilibrada', 'optimizada']) {
    const a = P.largoSet(2, per), r = { tuft: a.tuft, stones: a.stones, banda: banda(a), filas: filas(a) };
    for (const km of [0.5, 8, 10.5, 20, 50]) { const L = P.largoSet(km, per); assert.deepEqual({ tuft: L.tuft, stones: L.stones, banda: banda(L), filas: filas(L) }, r, per + ' ' + km + ' km'); }
    M[per] = r; assert.match(P.largoTexto(P.largoSet(50, per)), /Calidad del tramo/);
  }
  assert.deepEqual(M.maxima, { tuft: 1, stones: 1, banda: [512, 8192], filas: 4 });
  assert.deepEqual(M.equilibrada, { tuft: 1, stones: 1, banda: [512, 4096], filas: 4 }, 'equilibrada: solo la banda a lo largo');
  assert.deepEqual(M.optimizada, { tuft: 0.4, stones: 0.4, banda: [256, 4096], filas: 2 });
  // optimizada a 50 km: 40 % constante = 5 veces la densidad por km del perfil liviano (8 %)
  assert.ok(Math.abs(P.largoSet(50, 'optimizada').tuft / P.largoSet(50, 'auto').tuft - 5) < 1e-9);
  // bytes de banda por 100 m y costado (DXT1 = 0,5 B/px, sin mipmaps): máxima 2 MB, equilibrada 1 MB, optimizada 0,5 MB
  const px = b => b[0] * b[1] / 2; assert.equal(px(M.maxima.banda) / px(M.equilibrada.banda), 2); assert.equal(px(M.maxima.banda) / px(M.optimizada.banda), 4);
  // el objeto de configuración del perfil no se comparte entre llamadas (nadie lo puede pisar)
  const L1 = P.largoSet(3, 'equilibrada'), s1 = L1.sbFull; s1.NV = 1; assert.equal(P.largoSet(3, 'equilibrada').sbFull.NV, 4096);
});

test('las dos versiones de paintSideBands toman el tamaño de la banda del perfil', () => {
  for (const nombre of ['paintSideBands', 'paintSideBandsRef']) {
    const m = new RegExp('^function\\*? ' + nombre + '\\(', 'm').exec(src); assert.ok(m, nombre);
    const a = src.indexOf('const FULL =', m.index); assert.ok(a > 0 && a - m.index < 2000, nombre + ': FULL al principio de la función');
    const FULL = new Function('LARGO', 'SBP', src.slice(a, src.indexOf(';', a) + 1) + ' return FULL;');
    const P = bloque();
    assert.deepEqual(FULL(P.largoSet(5), SBP), SBP, nombre + ' auto ≤ 10 km');
    assert.deepEqual(FULL(P.largoSet(20), SBP), { NU: 256, NV: 4096 }, nombre + ' auto > 10 km');
    assert.deepEqual(FULL(P.largoSet(5, 'equilibrada'), SBP), { NU: 512, NV: 4096 }, nombre + ' equilibrada');
    assert.deepEqual(FULL(P.largoSet(40, 'maxima'), SBP), SBP, nombre + ' máxima > 10 km');
  }
});

test('el panel tiene el selector con los cuatro perfiles y «auto» por defecto', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'template.html'), 'utf8');
  const m = /<select id="perfilPeso">([\s\S]*?)<\/select>/.exec(html); assert.ok(m);
  const ops = [...m[1].matchAll(/<option value="(\w+)"( selected)?>/g)].map(o => [o[1], !!o[2]]);
  assert.deepEqual(ops, [['auto', true], ['maxima', false], ['equilibrada', false], ['optimizada', false]]);
  const P = bloque(); for (const [v] of ops) assert.equal(P.largoSet(30, v).perfil, v, 'el valor de la opción es un perfil que existe');
});

// KN5 mínimo (formato del exportador: versión 5, vértice de 44 B, índices de 16 bits)
function kn5Minimo() {
  const partes = [], i32 = v => { const b = Buffer.alloc(4); b.writeInt32LE(v); partes.push(b); }, str = s => { const b = Buffer.from(s, 'utf8'); i32(b.length); partes.push(b); };
  const u8 = v => partes.push(Buffer.from([v])), f32s = a => { const b = Buffer.alloc(4 * a.length); a.forEach((v, i) => b.writeFloatLE(v, 4 * i)); partes.push(b); };
  const dds = (w, h, fcc) => { const b = Buffer.alloc(128 + (fcc ? w * h / 2 : w * h * 4)); b.write('DDS ', 0); b.writeUInt32LE(h, 12); b.writeUInt32LE(w, 16); b.writeUInt32LE(1, 28); if (fcc) b.write(fcc, 84); else b.writeUInt32LE(32, 88); return b; };
  partes.push(Buffer.from('sc6969')); i32(5);
  const tex = [['sb_L_3.dds', dds(64, 256, 'DXT1')], ['tuft.dds', dds(32, 32, null)], ['loose.dds', dds(64, 64, 'DXT1')]];
  i32(tex.length); for (const [n, b] of tex) { i32(1); str(n); i32(b.length); partes.push(b); }
  const mats = ['rs_1', 'tuft', 'sb_L_3']; i32(mats.length);
  for (const m of mats) { str(m); str('ksPerPixel'); u8(0); u8(0); i32(0); i32(0); i32(1); str('txDiffuse'); i32(0); str(m === 'rs_1' ? 'loose.dds' : m + '.dds'); }
  const malla = (nombre, mid, verts, idx) => { i32(2); str(nombre); i32(0); u8(1); u8(1); u8(1); u8(1); i32(verts.length); for (const v of verts) f32s([v[0], v[1], v[2], 0, 1, 0, 0, 0, 1, 0, 0]);
    i32(idx.length); const b = Buffer.alloc(idx.length * 2); idx.forEach((x, k) => b.writeUInt16LE(x, 2 * k)); partes.push(b); i32(mid); i32(0); f32s([0, 0, 0, 0, 0, 0]); u8(0); };
  i32(1); str('root'); i32(3); u8(1); f32s(new Array(16).fill(0));
  const camino = []; for (let z = 0; z <= 300; z += 5) camino.push([-3, 0, z], [3, 0, z]);
  malla('1GRAVEL_N', 0, camino, [0, 1, 2]);
  malla('TREES_tufts_T0', 1, [[5, 0, 10], [6, 0, 10], [6, 1, 10], [5, 0, 10]], [0, 1, 2, 0, 2, 3]); // un vértice repetido (0 y 3)
  malla('SIDEVIS_L_3', 2, [[100, 0, 10], [101, 0, 10], [101, 0, 11]], [0, 1, 2]); // a ~97 m del camino
  return Buffer.concat(partes);
}

test('desglose del KN5 (tools/m5_desglose_kn5.py): categorías, fijo/crece, distancia al camino y duplicados', (t) => {
  try { execFileSync('python3', ['-c', 'import numpy, scipy'], { stdio: 'ignore' }); } catch (e) { t.skip('sin numpy/scipy'); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm5i6_')), kn5 = path.join(dir, 't.kn5'), js = path.join(dir, 'o.json');
  fs.writeFileSync(kn5, kn5Minimo());
  execFileSync('python3', [path.join(__dirname, '..', 'tools', 'm5_desglose_kn5.py'), kn5, '--km', '0.3', '--json', js], { stdio: 'ignore' });
  const o = JSON.parse(fs.readFileSync(js, 'utf8'));
  assert.equal(o.texturas['bandas costados sb_*'].crece, 128 + 64 * 256 / 2);
  assert.equal(o.texturas['vegetación'].fijo, 128 + 32 * 32 * 4); assert.deepEqual(Object.keys(o.texturas['vegetación'].formatos), ['BGRA32']);
  assert.equal(o.mallas['camino (físico)'].vertices, 122);
  const mt = o.mallas['matas 3D (TREES_tufts)']; assert.equal(mt.vertices, 4); assert.equal(mt.indices, 6); assert.equal(mt.dup, 1, 'un vértice repetido');
  assert.ok(mt.bandas[0] > 0 && mt.bandas.slice(1).every(x => x === 0), 'las matas están a < 15 m');
  const sv = o.mallas['costados: bandas SIDEVIS']; assert.ok(sv.bandas[2] > 0 && sv.bandas[0] === 0, 'la banda de prueba está a 50–150 m');
  assert.equal(o.total_como_kn5_unico, o.texturas_bytes + o.geometria_bytes);
  assert.equal(o.geometria_bytes, (122 + 4 + 3) * 44 + (3 + 6 + 3) * 2, '44 B por vértice y 2 B por índice');
  fs.rmSync(dir, { recursive: true, force: true });
});
