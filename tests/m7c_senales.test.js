'use strict';
// M7-C (16/12/2026): señalización y estructuras de largada, llegada y controles (src/m7_senales.js + m7SenProps/rallyProps de app.js).
// Tests de COMPORTAMIENTO con un recorrido SINTÉTICO (no es geografía real) generado con el código real de src/core.js y la zona
// real de src/m7_zonas.js (preset «larga»: distribución FIA completa; «actual»: comprimida):
//   1. posiciones = res.zone.puntos (ida y vuelta); 2. al costado, del lado pedido y a la separación pedida, nada en la trayectoria;
//   3. apoyados en el terreno (taludAt), sin flotar; 4. orientados hacia el auto que llega; 5. presets/niveles; 6. mallas locales
//   (sectores M5); 7. «actual» = rallyProps de HEAD byte a byte; 8. sin el «STOP amarillo» en el modo FIA.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
global.window = global.window || {};
const SRC = path.join(__dirname, '..', 'src');
const Core = require(path.join(SRC, 'core.js'));
const Z = require(path.join(SRC, 'm7_zonas.js'));
const SEN = require(path.join(SRC, 'm7_senales.js'));
const PHYS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'parametros_fisicos.json'), 'utf8'));

// recorrido sintético: arranca en curva (R 90 m) y en pendiente, recta, termina en curva (como tests/m7b_extensiones.test.js)
function recorrido() {
  const P = [[0, 0]], ds = 2; let x = 0, y = 0, th = 0.3;
  const tramo = (largo, k) => { for (let s = 0; s < largo - 1e-9; s += ds) { th += k * ds / 2; x += Math.cos(th) * ds; y += Math.sin(th) * ds; th += k * ds / 2; P.push([x, y]); } };
  tramo(94.2, 1 / 90); tramo(420, 0); tramo(80, -1 / 90);
  return P;
}
const P = recorrido();
const height = (x, y) => 40 + 0.06 * x - 0.02 * y + 1.2 * Math.sin(x / 70) * Math.cos(y / 90);
const CACHE = new Map();
function generar(preset) {
  if (CACHE.has(preset)) return CACHE.get(preset);
  const ext = Z.extension({ preset }), E = Z.ejeRuta(P, ext, preset);
  const r = Core.buildRoute({ pts: E.pts, closed: false, width: 7, hSmooth: 40, height, ditch: 'auto', procAccess: false, bordes: { ...PHYS.costados.bordes_rio_grande, seed: 3 }, tal: { ...PHYS.costados.taludes, k: 1 }, surfaceAt: () => 'GRAVEL' });
  r.zone = Z.zonaRes(r.total, ext, { modo: 'fia', metodo: E.metodo });
  CACHE.set(preset, r); return r;
}
// el suelo que usa app.js (m7SenSuelo): el talud visual de LAT-C; sin dato, el borde de la calzada
const sueloDe = r => (d, lado, e) => { const A = r.taludAt(d, e, lado); return A && Number.isFinite(A.h) ? A.h : null; };
let nW = 0; const wc = () => ++nW;
const armar = (r, o) => SEN.mallas(r, SEN.config(o), { suelo: sueloDe(r), wallCounter: wc });

// proyección de (x, y) sobre el eje: d, distancia lateral con signo (+ izquierda de la ida), medio ancho y altura de la calzada
function proy(r, x, y) {
  let best = null;
  for (let i = 0; i < r.n - 1; i++) { const a = r.C[i], b = r.C[i + 1], vx = b[0] - a[0], vy = b[1] - a[1], L2 = vx * vx + vy * vy || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / L2)), px = a[0] + vx * t, py = a[1] + vy * t, e = Math.hypot(x - px, y - py);
    if (!best || e < best.e) { const L = Math.sqrt(L2), lat = (-(vy / L)) * (x - px) + (vx / L) * (y - py); best = { e, i, t, d: r.dist[i] + t * (r.dist[i + 1] - r.dist[i]), lat, hw: (r.W[i] + (r.W[i + 1] - r.W[i]) * t) / 2, h: r.hs[i] + (r.hs[i + 1] - r.hs[i]) * t }; } }
  return best;
}

test('configuración: «actual» por defecto, presets y niveles cambian solo lo que dicen, ajustes editables', () => {
  assert.equal(SEN.config().estilo, 'actual'); assert.equal(SEN.config({ preset: 'xx' }).estilo, 'actual'); assert.equal(SEN.config({ preset: 'actual', nivel: 'completo' }).estilo, 'actual');
  const f = SEN.config({ preset: 'fia' }), rg = SEN.config({ preset: 'regional' }), ti = SEN.config({ preset: 'tierra' }), ni = SEN.config({ preset: 'nieve' });
  assert.equal(f.estilo, 'fia'); assert.equal(f.nivel, 'completo'); assert.ok(f.arcoLargada && f.radio && f.barreras === 'vallas');
  assert.equal(rg.estilo, 'regional'); assert.equal(rg.soporte, 'estaca'); assert.ok(rg.pancarta);
  assert.equal(ti.soporte, 'tripode'); assert.equal(ni.colorLinea, 'rojo'); assert.ok(ni.sep > f.sep);
  const s = SEN.config({ preset: 'fia', nivel: 'simple' }); assert.equal(s.lados, 'derecha'); assert.equal(s.barreras, 'no'); assert.ok(!s.arcoLargada && !s.radio);
  // ajustes del usuario por encima del preset; valores inválidos ignorados; separación con mínimo de 1 m
  const u = SEN.config({ preset: 'fia', arcoLlegada: true, soporte: 'tripode', lados: 'zzz', sep: 0.2, patroTexto: 'Lubricentro X' });
  assert.ok(u.arcoLlegada); assert.equal(u.soporte, 'tripode'); assert.equal(u.lados, 'ambos'); assert.equal(u.sep, 1); assert.equal(u.patroTexto, 'Lubricentro X');
  // el modo FIA no tiene el «STOP amarillo» de rallyProps (no existe en el Apéndice I)
  assert.ok(!Object.keys(SEN.TIPOS).some(t => /amarillo_stop/.test(t)));
  for (const t of Object.values(SEN.TIPOS)) assert.ok(['reglamento', 'propio'].includes(t.fuente));
});

test('posiciones = res.zone.puntos (ida y vuelta), del lado pedido, a la separación pedida y mirando al auto que llega', () => {
  const r = generar('larga'), Zo = r.zone, T = r.total, ZV = Z.zonaVuelta(Zo, T);
  assert.ok(Zo.distribucion.reglamentario, '«larga»: distribución FIA completa');
  const R = armar(r, { preset: 'fia', radio: false }), cart = R.objetos.filter(o => o.clase === 'cartel');
  const tipos = new Set(cart.map(o => o.tipo)); assert.ok(!tipos.has('amarillo_stop'));
  for (const sen of ['ida', 'vuelta']) {
    const pz = sen === 'ida' ? Zo.puntos : ZV.puntos;
    for (const p of Zo.distribucion.puntos) {
      const L = cart.filter(o => o.sentido === sen && o.id === p.id); assert.equal(L.length, 2, `${sen} ${p.id}: un cartel a cada lado`);
      for (const o of L) {
        const dEsp = sen === 'ida' ? pz[p.id] : T - pz[p.id];
        const q = proy(r, o.x, o.y); assert.ok(Math.abs(q.d - dEsp) < 0.5, `${sen} ${p.id}: d ${q.d.toFixed(2)} vs ${dEsp.toFixed(2)}`);
        assert.ok(Math.abs(Math.abs(q.lat) - q.hw - 1.5) < 0.1, `${sen} ${p.id}: a 1,5 m del borde (${(Math.abs(q.lat) - q.hw).toFixed(2)})`);
        assert.equal(Math.sign(q.lat), o.ladoIda, 'lado');
        // mira al que llega: la dirección de marcha de su sentido es +t en la ida y −t en la vuelta
        const ti = r.T[q.i], dirMarcha = sen === 'ida' ? 1 : -1; assert.ok((o.dir[0] * ti[0] + o.dir[1] * ti[1]) * dirMarcha > 0.99);
      }
      const tipoEsp = Zo.distribucion.puntos.find(x => x.id === p.id).tipo; assert.ok(L.every(o => o.tipo === tipoEsp));
    }
  }
  // en la ida, «derecha» del que maneja = lado negativo (a la derecha de la marcha); en la vuelta, al revés
  const S = armar(r, { preset: 'fia', nivel: 'simple' }).objetos.filter(o => o.clase === 'cartel');
  for (const o of S) { const q = proy(r, o.x, o.y); assert.equal(Math.sign(q.lat), o.sentido === 'ida' ? -1 : 1, `${o.sentido} ${o.id}: a la derecha del que maneja`); }
  assert.equal(S.filter(o => o.sentido === 'ida').length, Zo.distribucion.puntos.length);
});

test('caras de los discos hacia el auto que llega; texto sin espejar; dorso gris', () => {
  const r = generar('larga'), R = armar(r, { preset: 'fia', nivel: 'simple', vuelta: false }), m = R.mallas.find(x => /^BANNERS_M7S_/.test(x.name) && x.f.length);
  let frente = 0, dorso = 0;
  const enSlot = (uv, s) => uv[0] >= s[0] / 1024 && uv[0] <= (s[0] + s[2]) / 1024 && uv[1] >= 1 - (s[1] + s[3]) / 1024 && uv[1] <= 1 - s[1] / 1024;
  for (const M of R.mallas.filter(x => /^BANNERS_M7S_/.test(x.name))) for (const f of M.f) {
    const [a, b, c] = f.map(k => M.v[k]), u = f.map(k => M.uv[k]), n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])];
    const cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3, o = R.objetos.filter(x => x.clase === 'cartel').sort((p, q) => Math.hypot(p.x - cx, p.y - cy) - Math.hypot(q.x - cx, q.y - cy))[0];
    const dp = n[0] * o.dir[0] + n[1] * o.dir[1];
    if (u.every(x => enSlot(x, SEN.SLOT.disco(SEN.TIPOS[o.tipo].k)))) { frente++; assert.ok(dp < 0, `${o.id}: la cara del disco mira al auto`); }
    else if (u.every(x => enSlot(x, SEN.SLOT.metal))) { dorso++; assert.ok(dp > 0, 'dorso hacia atrás'); }
  }
  assert.ok(frente >= 16 * 8 && dorso >= 16 * 8, `${frente} / ${dorso}`);
  // sin espejar: el borde derecho de la textura (u máx.) queda a la derecha de quien mira
  const o = R.objetos.find(x => x.clase === 'cartel'), mm = R.mallas.find(x => x.name === 'BANNERS_M7S_' + Math.floor(o.d / 400));
  const s = SEN.SLOT.disco(SEN.TIPOS[o.tipo].k); let iMax = -1, uMax = -1;
  mm.v.forEach((v, k) => { if (Math.hypot(v[0] - o.x, v[1] - o.y) < 0.5 && enSlot(mm.uv[k], s) && mm.uv[k][0] > uMax) { uMax = mm.uv[k][0]; iMax = k; } });
  const v = mm.v[iMax], der = [o.dir[1], -o.dir[0]]; assert.ok((v[0] - o.x) * der[0] + (v[1] - o.y) * der[1] > 0.2, 'u máx. a la derecha de quien mira');
  void m;
});

test('nada en la trayectoria; soportes con colisión solo al costado; apoyados en el terreno (sin flotar)', () => {
  for (const preset of ['larga', 'actual']) {
    const r = generar(preset);
    for (const o of [{ preset: 'fia', arcoLlegada: true, pancarta: true, patrocinador: true }, { preset: 'regional', nivel: 'completo' }, { preset: 'nieve' }, { preset: 'tierra', nivel: 'completo' }]) {
      const R = armar(r, o), tag = `${preset}/${o.preset}`;
      for (const m of R.mallas) {
        if (/^LINES_/.test(m.name)) continue;
        const fis = /^\d+WALL$/.test(m.name);
        for (const v of m.v) { const q = proy(r, v[0], v[1]), fuera = Math.abs(q.lat) - q.hw;
          if (fis) assert.ok(fuera >= 0.9, `${tag}: ${m.name} con colisión a ${fuera.toFixed(2)} m del borde`);
          else if (fuera < 0.5) assert.ok(v[2] >= q.h + 4.9, `${tag}: ${m.name} sobre la calzada a ${(v[2] - q.h).toFixed(2)} m de altura (lat ${fuera.toFixed(2)})`); }
      }
      // las líneas: sobre la calzada, sin física, pegadas a la superficie
      for (const m of R.mallas.filter(x => /^LINES_/.test(x.name))) { assert.ok(m.noShadow); for (const v of m.v) { const q = proy(r, v[0], v[1]); assert.ok(Math.abs(q.lat) <= q.hw + 0.05); assert.ok(v[2] - q.h > -0.3 && v[2] - q.h < 0.4, 'línea pegada a la calzada'); } }
      // sin flotar: la base del soporte está enterrada en el suelo real; el disco a ≥ 1 m del suelo y ≥ 0,8 m sobre la calzada
      for (const c of R.objetos.filter(x => x.clase === 'cartel')) {
        const A = r.taludAt(c.d, c.e, c.ladoIda), g = A && Number.isFinite(A.h) ? A.h : c.suelo;
        assert.ok(c.zBase <= g + 0.01, `${tag} ${c.id}: base ${c.zBase.toFixed(2)} sobre el suelo ${g.toFixed(2)}`);
        assert.ok(c.zBase >= g - 0.6, `${tag} ${c.id}: base demasiado enterrada`);
        if (c.forma === 'disco') { assert.ok(c.zBajo >= g + 0.99 && c.zBajo >= c.borde + 0.79); assert.ok(c.zBajo - g < 3, 'no queda colgado alto'); }
        else assert.ok(c.zBajo >= g + 0.24);
      }
      for (const b of R.objetos.filter(x => x.clase === 'barrera')) for (const p of b.puntos) { const q = proy(r, p[0], p[1]); assert.ok(Math.abs(q.lat) - q.hw > 1.5); }
      for (const a of R.objetos.filter(x => x.clase === 'arco' || x.clase === 'pancarta')) assert.ok(a.luz >= 4.99, `luz libre ${a.luz}`);
    }
  }
});

test('control de distancias: barreras ±5 m en CH, largada y STOP (art. 42.2); radio cada ~5 km; líneas en largada, llegada y STOP', () => {
  const r = generar('larga'), Zo = r.zone, R = armar(r, { preset: 'fia', vuelta: false });
  for (const id of ['ch', 'largada', 'stop']) { const B = R.objetos.filter(o => o.clase === 'barrera' && o.id === id); assert.equal(B.length, 2, id);
    for (const b of B) { assert.ok(Math.abs(b.d0 - (Zo.puntos[id] - 5)) < 1e-6 && Math.abs(b.d1 - (Zo.puntos[id] + 5)) < 1e-6); } }
  const L = R.objetos.filter(o => o.clase === 'linea').map(o => o.id).sort(); assert.deepEqual(L, ['largada', 'llegada', 'stop']);
  const lin = R.objetos.find(o => o.clase === 'linea' && o.id === 'largada'); assert.ok(Math.abs(lin.d - Zo.start) < 1e-9);
  const rad = R.objetos.filter(o => o.clase === 'cartel' && /radio/.test(o.tipo)); assert.ok(rad.some(o => o.tipo === 'azul_radio_medico'), 'médico + radio en la largada (RSG26 §3.4)');
  assert.ok(rad.some(o => o.id === 'radio_stop'));
  // tramo largo sintético: res.zone de 12 km sobre una recta → 2 puntos intermedios con su aviso 100 m antes
  const n = 6500, res = { n, dist: [], C: [], T: [], W: [], hs: [], total: 0 }; for (let i = 0; i < n; i++) { res.dist.push(i * 2); res.C.push([i * 2, 0]); res.T.push([1, 0]); res.W.push(7); res.hs.push(10); }
  res.total = (n - 1) * 2; res.zone = Z.zonaRes(res.total, { pre: 260, post: 295 }, { modo: 'fia' });
  const RL = SEN.mallas(res, SEN.config({ preset: 'fia', vuelta: false }), { wallCounter: wc }), int = RL.objetos.filter(o => /^radio_\d/.test(o.id));
  const L12 = res.zone.distanciaCronometrada; assert.equal(int.filter(o => o.tipo === 'azul_radio').length, Math.ceil(L12 / 5000) - 1);
  for (const o of int.filter(x => x.tipo === 'azul_radio')) { const av = int.find(x => x.id === o.id && x.tipo === 'amarillo_radio'); assert.ok(av && Math.abs((o.d - av.d) - 100) < 1e-6, 'aviso 100 m antes'); }
  const sep = int.filter(x => x.tipo === 'azul_radio').map(o => o.s); assert.ok(Math.max(sep[0], ...sep.slice(1).map((s, k) => s - sep[k]), L12 - sep.at(-1)) <= 5000);
  // en la recta: carteles a la derecha (y < 0), sobre el suelo por defecto (la calzada a 10 m) + 1 m
  for (const c of RL.objetos.filter(o => o.clase === 'cartel' && o.sentido === 'ida' && o.ladoIda < 0)) { assert.ok(c.y < -3.5); assert.ok(Math.abs(c.zBajo - 11) < 1e-9); }
});

test('ida y vuelta: arcos y líneas compartidos en la misma línea (sin duplicar), cada cara con su texto', () => {
  const r = generar('larga'), R = armar(r, { preset: 'fia', arcoLlegada: true });
  const arcos = R.objetos.filter(o => o.clase === 'arco'); assert.equal(arcos.length, 2, 'largada ida (= llegada vuelta) y llegada ida (= largada vuelta)');
  for (const a of arcos) assert.ok(a.cara2, 'el arco lleva en el dorso el texto del otro sentido');
  const lineas = R.objetos.filter(o => o.clase === 'linea'); assert.equal(lineas.length, 4, 'largada/llegada compartidas + STOP de cada sentido');
  const sin = armar(r, { preset: 'fia', vuelta: false }); assert.ok(sin.objetos.every(o => o.sentido === 'ida'));
  // el caño del arco queda por fuera del disco del cartel de la misma línea, y la barrera por fuera del caño del arco
  for (const ar of arcos) { const q = proy(r, ar.postes[0].x, ar.postes[0].y), eArco = Math.abs(q.lat) - q.hw;
    for (const c of R.objetos.filter(o => o.clase === 'cartel' && Math.abs(o.d - ar.d) < 1)) assert.ok(c.e + SEN.MED.disco / 2 < eArco - 0.2, `disco (${c.e} m) contra caño del arco (${eArco.toFixed(2)} m)`);
    for (const b of R.objetos.filter(o => o.clase === 'barrera' && o.d0 <= ar.d && o.d1 >= ar.d)) assert.ok(b.e > eArco + 0.2, 'barrera por fuera del arco'); }
});

test('liviano y local: dos materiales compartidos, pocos triángulos, mallas de ≤ 400 m (sectores M5)', () => {
  const r = generar('larga');
  for (const o of [{ preset: 'fia', arcoLlegada: true, patrocinador: true, pancarta: true }, { preset: 'regional', nivel: 'completo' }, { preset: 'fia', nivel: 'simple' }]) {
    const R = armar(r, o); assert.ok(R.mallas.every(m => m.mat === 'm7sen' || m.mat === 'm7pan'));
    assert.ok(R.tris < 9000, `${o.preset}: ${R.tris} triángulos`);
    for (const m of R.mallas) { let a = Infinity, b = -Infinity; for (const v of m.v) { const q = proy(r, v[0], v[1]); a = Math.min(a, q.d); b = Math.max(b, q.d); } assert.ok(b - a <= 420, `${m.name}: ${(b - a).toFixed(0)} m`);
      assert.equal(m.v.length, m.uv.length); for (const f of m.f) for (const k of f) assert.ok(k >= 0 && k < m.v.length); for (const u of m.uv) assert.ok(u[0] >= 0 && u[0] <= 1 && u[1] >= 0 && u[1] <= 1); }
  }
  const simple = armar(r, { preset: 'fia', nivel: 'simple', vuelta: false }); assert.ok(simple.tris < 1500, `simple: ${simple.tris}`);
});

test('«actual» = rallyProps de HEAD (4c5e514) byte a byte: mismas mallas, nombres y contador de WALL', (t) => {
  const APP = fs.readFileSync(path.join(SRC, 'app.js'), 'utf8');
  let HEAD; try { HEAD = execFileSync('git', ['-C', path.join(__dirname, '..'), 'show', '4c5e514:src/app.js'], { encoding: 'utf8', maxBuffer: 64 << 20 }); } catch (e) { t.skip('sin historia de git: ' + e.message); return; }
  const fuente = (src, nombre) => { const m = new RegExp('^function ' + nombre + '\\(', 'm').exec(src); if (!m) throw new Error('no está ' + nombre);
    let d = 0; for (let j = src.indexOf('{', m.index); j < src.length; j++) { const c = src[j]; if (c === '{') d++; else if (c === '}' && --d === 0) return src.slice(m.index, j + 1); } throw new Error('sin cierre'); };
  const bn = src => /^const BN = [\s\S]*?\};\n/m.exec(src)[0];
  const nuevo = new Function('M7SENALES', 'log', [bn(APP), fuente(APP, 'rallyProps'), fuente(APP, 'm7SenProps'), 'return { rallyProps, m7SenProps };'].join('\n'))(SEN, () => {});
  const viejo = new Function([bn(HEAD), fuente(HEAD, 'rallyProps'), 'return { rallyProps };'].join('\n'))();
  const h = M => crypto.createHash('sha256').update(JSON.stringify(M.map(m => [m.name, m.mat, m.v, m.uv, m.f]))).digest('hex');
  for (const preset of ['actual', 'larga']) {
    const r = generar(preset); let a = 100, b = 100;
    const A = nuevo.m7SenProps(r, SEN.config({ preset: 'actual' }), { wallCounter: () => ++a }), B = viejo.rallyProps(r, () => ++b);
    assert.equal(h(A), h(B), `${preset}: mismas mallas`); assert.equal(a, b, 'mismo avance del contador de WALL');
    const C = nuevo.m7SenProps(r, SEN.config({ preset: 'fia' }), { wallCounter: () => ++a, suelo: sueloDe(r) }); assert.notEqual(h(C), h(B));
  }
});
