'use strict';
// M7-D (16/12/2026): cronómetros editables (src/m7_crono.js). Tests de COMPORTAMIENTO con tramos SINTÉTICOS generados con el código
// real de core.js + m7_zonas.js (no es geografía real):
//   1. apagado (por defecto) no genera mallas ni archivos; la configuración se guarda y se vuelve a leer igual (proyecto);
//   2. posición recomendada: cerca del auto, del lado del piloto, sin invadir la calzada, mirando al piloto y legible desde la grilla;
//   3. edición: cada botón cambia exactamente su campo; campos numéricos; arrastre con el mouse (no cruza el camino); restablecer;
//   4. legibilidad (tamaño angular del dígito) y oclusión (árbol, cartel, objeto) desde el ojo del piloto;
//   5. mallas con material propio y topología fija (el editor las mueve en el lugar); líneas del script = las de AC_AB_*.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
global.window = global.window || {};
const SRC = path.join(__dirname, '..', 'src');
const Core = require(path.join(SRC, 'core.js'));
const Z = require(path.join(SRC, 'm7_zonas.js'));
const M = require(path.join(SRC, 'm7_crono.js'));
const PHYS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'parametros_fisicos.json'), 'utf8'));
const APP = fs.readFileSync(path.join(SRC, 'app.js'), 'utf8');
function fuente(nombre) {
  const m = new RegExp('^function ' + nombre + '\\(', 'm').exec(APP); if (!m) throw new Error('no está ' + nombre);
  let d = 0; for (let j = APP.indexOf('{', m.index); j < APP.length; j++) { const c = APP[j]; if (c === '{') d++; else if (c === '}' && --d === 0) return APP.slice(m.index, j + 1); }
  throw new Error('sin cierre ' + nombre);
}
const routeEmpties = new Function(fuente('routeEmpties') + '\nreturn routeEmpties;')();

// tramo recto de 600 m y tramo que ARRANCA en curva (R 90 m) y en pendiente, como tests/m7b_extensiones.test.js
function recto() { const P = []; for (let x = 0; x <= 600; x += 2) P.push([x, 0]); return P; }
function curvo() {
  const P = [[0, 0]], ds = 2; let x = 0, y = 0, th = 0.3;
  const tramo = (largo, k) => { for (let s = 0; s < largo - 1e-9; s += ds) { th += k * ds / 2; x += Math.cos(th) * ds; y += Math.sin(th) * ds; th += k * ds / 2; P.push([x, y]); } };
  tramo(94.2, 1 / 90); tramo(420, 0); tramo(80, -1 / 90); return P;
}
function generar(P, preset, height) {
  const ext = Z.extension({ preset }), E = Z.ejeRuta(P, ext, preset);
  const r = Core.buildRoute({ pts: E.pts, closed: false, width: 7, hSmooth: 40, height: height || ((x, y) => 40 + 0.06 * x - 0.02 * y), ditch: 'auto', procAccess: false,
    bordes: { ...PHYS.costados.bordes_rio_grande, seed: 3 }, tal: { ...PHYS.costados.taludes, k: 1 }, surfaceAt: () => 'GRAVEL' });
  r.zone = Z.zonaRes(r.total, ext, { modo: 'fia', metodo: E.metodo }); return r;
}
const RECTO = generar(recto(), 'actual'), CURVO = generar(curvo(), 'media'), LARGA = generar(curvo(), 'larga');
const ON = { on: true };
const caja = (nombre, cx, cy, z0, z1, mx, my, mat) => { // prisma (6 caras) para usar de obstáculo
  const v = [], f = [], P = [[cx - mx, cy - my], [cx + mx, cy - my], [cx + mx, cy + my], [cx - mx, cy + my]];
  for (const z of [z0, z1]) for (const p of P) v.push([p[0], p[1], z]);
  for (const [a, b, c, d] of [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) f.push([a, b, c], [a, c, d]);
  return { name: nombre, mat: mat || 'bark', v, f };
};
// distancia en planta desde el eje del camino de un punto (para «no invade la calzada»)
function latDe(r, x, y) { let best = Infinity; for (let i = 1; i < r.n; i++) { const a = r.C[i - 1], b = r.C[i], vx = b[0] - a[0], vy = b[1] - a[1], L2 = vx * vx + vy * vy || 1e-9;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / L2)); best = Math.min(best, Math.hypot(a[0] + vx * t - x, a[1] + vy * t - y)); } return best; }

test('apagado (por defecto): sin mallas ni archivos; configuración vacía o rota = por defecto', () => {
  for (const c of [undefined, '', '{roto', {}, { on: false }, { on: 'true' }]) {
    const n = M.normalizar(c); assert.equal(n.on, false); assert.equal(n.relojes, null);
    assert.deepEqual(M.mallas(c, RECTO), []); assert.deepEqual(M.archivos(c, RECTO), []);
  }
  // sin zona de largada y llegada («Largada, llegada y controles» apagado) tampoco hay relojes
  assert.deepEqual(M.mallas(ON, { ...RECTO, zone: null }), []); assert.deepEqual(M.archivos(ON, { ...RECTO, zone: null }), []);
  // «estático»: mallas con su textura fija pero sin script
  assert.equal(M.mallas({ on: true, modo: 'estatico' }, RECTO).length, 6); assert.deepEqual(M.archivos({ on: true, modo: 'estatico' }, RECTO), []);
});

test('posición recomendada: cerca y legible desde el auto, del lado del piloto, sin invadir la calzada, mirando al piloto', () => {
  for (const [nombre, r] of [['recto', RECTO], ['curvo media', CURVO], ['curvo larga', LARGA]]) {
    const L = M.relojes(ON, r); assert.deepEqual(L.map(x => x.tipo), ['largada', 'llegada', 'stop'], nombre);
    for (const rl of L) {
      const k = M.comprobar(rl, r, ON, r.meshes), p = M.pose(rl, r), o = M.ojos(rl, r)[0];
      assert.equal(k.estado, 'ok', `${nombre}/${rl.id}: ${JSON.stringify(k.principal.motivos)}`);
      assert.equal(rl.lado, 'izq'); assert.ok(rl.auto);
      assert.ok(k.dAuto >= 5 && k.dAuto <= 15, `${nombre}/${rl.id}: a ${k.dAuto} m del auto (en planta)`);
      assert.ok(k.principal.px >= M.CRIT.px && k.principal.angFrente <= M.CRIT.conoH && k.principal.angCara < 1, `${nombre}/${rl.id}`);
      // ningún vértice del reloj (panel + soporte) a menos de 0,3 m del borde de la calzada
      const V = M.vertices(rl, r); for (const v of [...V.disp, ...V.sop]) assert.ok(latDe(r, v[0], v[1]) >= p.F.hw + M.MARGEN_BORDE - 0.02, `${nombre}/${rl.id}: vértice a ${latDe(r, v[0], v[1]).toFixed(2)} m del eje (medio ancho ${p.F.hw})`);
      // a la izquierda del auto que llega
      assert.ok((p.P[0] - o.x) * -o.T[1] + (p.P[1] - o.y) * o.T[0] > 0, `${nombre}/${rl.id}: a la izquierda`);
      assert.ok(p.zb - p.z0 >= 1.1 && p.zb - p.z0 <= 1.5);
    }
    // largada: delante de la línea, a 3–6 m como dice ARQUITECTURA (6 m para que entre en el cono con el frente sobre la línea)
    const lg = L[0]; assert.equal(lg.s, 6); assert.equal(M.comprobar(lg, r, ON, null).filas.find(f => f.ojo === 'linea' && f.hOjo === 1.1).ok, true);
  }
});

test('mallas: material propio por reloj, nombres únicos, no físicas, UV completas y topología fija; se mueven en el lugar', () => {
  const ms = M.mallas(ON, RECTO);
  assert.deepEqual(ms.map(m => m.name), ['M7_RELOJ_LARGADA', 'M7_SOPORTE_LARGADA', 'M7_RELOJ_LLEGADA', 'M7_SOPORTE_LLEGADA', 'M7_RELOJ_STOP', 'M7_SOPORTE_STOP']);
  const disp = ms.filter(m => !m.m7soporte); assert.equal(new Set(disp.map(m => m.mat)).size, 3); assert.ok(disp.every(m => /^m7_reloj_/.test(m.mat) && m.v.length === 4 && m.f.length === 2));
  assert.deepEqual(disp[0].uv, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  assert.ok(ms.every(m => !/WALL/.test(m.name)), 'no chocan');
  // normales de la cara del display hacia el piloto
  const rl = M.relojes(ON, RECTO)[0], p = M.pose(rl, RECTO), [a, b, c] = disp[0].v, e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2]]; assert.ok(n[0] * p.N[0] + n[1] * p.N[1] > 0, 'la cara mira al piloto');
  // el editor mueve: mismos objetos, misma cantidad de vértices, posiciones nuevas
  const antes = JSON.stringify(ms[0].v), movido = M.mover(rl, 'subir', RECTO), tocadas = M.actualizarMallas(ms, movido, RECTO);
  assert.equal(tocadas.length, 2); assert.notEqual(JSON.stringify(ms[0].v), antes); assert.equal(ms[0].v.length, 4);
  assert.ok(Math.abs(ms[0].v[0][2] - JSON.parse(antes)[0][2] - 0.1) < 1e-6);
});

test('botones: cada uno cambia su campo (acercar/alejar, izquierda/derecha, subir/bajar, girar, restablecer) y marca «editado»', () => {
  const r = CURVO;
  for (const rl0 of M.relojes(ON, r)) {
    const d0 = M.comprobar(rl0, r, ON, null).dAuto;
    const ac = M.mover(rl0, 'acercar', r), al = M.mover(rl0, 'alejar', r);
    assert.ok(Math.abs(M.comprobar(ac, r, ON, null).dAuto - (d0 - 0.5)) < 0.05, `${rl0.id} acercar`);
    assert.ok(Math.abs(M.comprobar(al, r, ON, null).dAuto - (d0 + 0.5)) < 0.05, `${rl0.id} alejar`);
    assert.equal(ac.auto, false); assert.equal(ac.h, rl0.h); assert.equal(ac.yaw, rl0.yaw);
    const iz = M.mover(rl0, 'izquierda', r), de = M.mover(rl0, 'derecha', r);
    assert.ok(Math.abs(iz.lat - rl0.lat - 0.25) < 1e-9 && iz.s === rl0.s, `${rl0.id} izquierda = se aleja del camino (lado izquierdo)`);
    assert.ok(de.lat <= rl0.lat && de.lat >= M.latMin(de) - 1e-9);
    assert.ok(Math.abs(M.mover(rl0, 'subir', r).h - rl0.h - 0.1) < 1e-9 && Math.abs(M.mover(rl0, 'bajar', r).h - rl0.h + 0.1) < 1e-9);
    assert.ok(Math.abs(M.mover(rl0, 'girarDer', r).yaw - rl0.yaw - 5) < 1e-9 && Math.abs(M.mover(rl0, 'girarIzq', r).yaw - rl0.yaw + 5) < 1e-9);
    // restablecer después de varios movimientos = recomendada
    let x = rl0; for (const a of ['alejar', 'alejar', 'izquierda', 'subir', 'girarDer']) x = M.mover(x, a, r);
    assert.deepEqual(M.mover(x, 'restablecer', r), M.recomendado(rl0.tipo, r, rl0.id));
  }
  // derecha muchas veces: nunca cruza a la calzada (queda en el mínimo)
  let x = M.relojes(ON, r)[0]; for (let k = 0; k < 40; k++) x = M.mover(x, 'derecha', r);
  assert.ok(Math.abs(x.lat - M.latMin(x)) < 1e-3, 'tope en el borde');
  // del lado derecho «izquierda» acerca al camino
  const der = M.fijar(M.relojes(ON, r)[0], 'lado', 'der', r); assert.equal(der.lado, 'der'); assert.ok(M.mover(der, 'izquierda', r).lat < der.lat || der.lat === M.latMin(der));
  assert.ok(M.comprobar(der, r, ON, null).principal.angCara < 1, 'al cambiar de lado vuelve a mirar al piloto');
});

test('campos numéricos y arrastre con el mouse', () => {
  const r = RECTO, rl = M.relojes(ON, r)[0], p = M.pose(rl, r);
  assert.equal(M.fijar(rl, 'h', 2.3, r).h, 2.3); assert.equal(M.fijar(rl, 'h', 99, r).h, M.LIM.h[1]); assert.deepEqual(M.fijar(rl, 'h', 'abc', r), rl);
  assert.equal(M.fijar(rl, 'escala', 2, r).escala, 2); assert.equal(M.fijar(rl, 's', 12, r).s, 12); assert.equal(M.fijar(rl, 'yaw', -10, r).yaw, -10);
  const dc = M.fijar(rl, 'dCentro', 7.5, r); assert.ok(Math.abs(M.pose(dc, r).dCentro - 7.5) < 1e-9);
  const da = M.fijar(rl, 'dAuto', 20, r); assert.ok(Math.abs(M.comprobar(da, r, ON, null).dAuto - 20) < 0.05);
  // dCentro dentro de la calzada: queda en el mínimo (no invade)
  const adentro = M.fijar(rl, 'dCentro', 1, r); assert.ok(Math.abs(adentro.lat - M.latMin(adentro)) < 1e-9);
  // arrastre: 10 m más adelante y 2 m más afuera
  const a = M.arrastrar(rl, r, p.P[0] + p.F.T[0] * 10 + p.F.N[0] * 2, p.P[1] + p.F.T[1] * 10 + p.F.N[1] * 2);
  assert.ok(Math.abs(a.s - (rl.s + 10)) < 0.05 && Math.abs(a.lat - (rl.lat + 2)) < 0.05 && a.auto === false);
  // arrastrar al otro lado del camino: queda de su lado, en el borde
  const b = M.arrastrar(rl, r, p.P[0] - p.F.N[0] * 12, p.P[1] - p.F.N[1] * 12); assert.equal(b.lado, 'izq'); assert.ok(Math.abs(b.lat - M.latMin(b)) < 1e-3);
});

test('legibilidad: tamaño angular del dígito con distancia, altura del ojo y FOV; fuera de vista y muy de costado', () => {
  const r = RECTO, rl = M.relojes(ON, r)[0];
  const k = M.comprobar(rl, r, ON, null), f = k.principal;
  assert.ok(Math.abs(f.mrad - M.digito(rl) / f.D * 1000) < 0.06 && Math.abs(f.px - f.mrad / M.mradPorPx(60)) < 0.06);
  assert.deepEqual([...new Set(k.filas.map(x => x.hOjo))], [1, 1.1, 1.25]); assert.deepEqual([...new Set(k.filas.map(x => x.ojo))], ['grilla', 'linea']);
  // alcance: a esa distancia el dígito queda justo en el criterio
  const lejos = M.fijar(rl, 's', 60, r), kl = M.comprobar(lejos, r, ON, null);
  assert.equal(kl.estado, 'no se lee'); assert.ok(kl.principal.D > kl.alcance_m);
  assert.ok(M.alcance(rl, 60) > 2 * M.alcance(M.fijar(rl, 'escala', 0.5, r), 60) - 1e-9);
  // FOV más abierto (más mrad por píxel) → menos píxeles
  assert.ok(M.comprobar(rl, r, { on: true, fov: 90 }, null).principal.px < f.px);
  // muy cerca y muy afuera: fuera del cono de ±35°
  assert.ok(M.comprobar(M.fijar(M.fijar(rl, 's', -3, r), 'lat', 6, r), r, ON, null).principal.motivos.includes('fuera de vista'));
  // girado de espaldas al piloto
  assert.ok(M.comprobar(M.fijar(rl, 'yaw', -85, r), r, ON, null).principal.motivos.includes('muy de costado'));
  // ojo más alto mira el reloj más de abajo: el ángulo hacia arriba baja
  const a = k.filas.filter(x => x.ojo === 'grilla'); assert.ok(a[0].angArriba > a[2].angArriba);
});

test('oclusión: árbol, cartel u objeto entre el ojo y el reloj lo tapan (y se dice qué); fuera de la línea de visión no', () => {
  const r = RECTO, rl = M.relojes(ON, r)[0], p = M.pose(rl, r), o = M.ojos(rl, r)[0], E = [o.x, o.y, o.piso + 1.1];
  const mid = t => [E[0] + (p.centro[0] - E[0]) * t, E[1] + (p.centro[1] - E[1]) * t];
  const [mx, my] = mid(0.6), base = p.z0;
  const arbol = caja('TREES_A0_7', mx, my, base - 1, base + 6, 0.6, 0.6, 'bark');
  let k = M.comprobar(rl, r, ON, [...r.meshes, arbol]);
  assert.equal(k.estado, 'tapado'); assert.equal(k.principal.oclusion.por[0].clase, 'árbol'); assert.match(k.avisos[0], /tapado/);
  const cartel = caja('BANNERS_0', mx, my, base, base + 3, 0.5, 0.5, 'banner');
  assert.equal(M.comprobar(rl, r, ON, [cartel]).principal.oclusion.por[0].clase, 'cartel');
  // un poste fino tapa solo una parte
  const poste = caja('OBJECTS_3', ...mid(0.7), base, base + 5, 0.05, 0.05, 'brail'), kp = M.comprobar(rl, r, ON, [poste]).principal;
  assert.ok(kp.oclusion.n >= 1 && !kp.oclusion.tapado && kp.motivos.includes('parcialmente tapado'));
  // el mismo árbol detrás del reloj o al costado: no tapa
  const atras = caja('TREES_A0_8', p.P[0] - p.N[0] * 3, p.P[1] - p.N[1] * 3, base - 1, base + 6, 0.6, 0.6);
  const costado = caja('TREES_A0_9', mx + p.F.T[0] * 8 + p.F.N[0] * 8, my + p.F.T[1] * 8 + p.F.N[1] * 8, base - 1, base + 6, 0.6, 0.6);
  assert.equal(M.comprobar(rl, r, ON, [atras, costado]).estado, 'ok');
  // sus propias mallas no lo tapan; el pasto y lo oculto no cuentan
  assert.equal(M.comprobar(rl, r, ON, [...M.mallas(ON, r), { ...arbol, name: 'X', mat: 'tuft' }, { ...arbol, name: 'Y', pvHide: true }]).estado, 'ok');
  // mover el reloj con los botones lo saca de atrás del árbol
  let x = rl, n = 0; while (M.comprobar(x, r, ON, [arbol]).estado !== 'ok' && n < 20) { x = M.mover(x, 'alejar', r); x = M.mover(x, 'izquierda', r); n++; }
  assert.equal(M.comprobar(x, r, ON, [arbol]).estado, 'ok'); assert.ok(n >= 1 && n < 20, `${n} pasos`);
});

test('persistencia en el proyecto: ida y vuelta por JSON (input oculto), valores acotados, ids únicos y tope de relojes', () => {
  const r = CURVO;
  let c = { on: true, modo: 'simulado', inicio: 'linea', cuenta: 10, sonido: false, fov: 55, ojoH: 1.2 };
  c = M.agregar(c, 'ch', r); c = M.agregar(c, 'split', r); c = M.agregar(c, 'split', r);
  assert.deepEqual(c.relojes.map(x => x.id), ['largada', 'llegada', 'stop', 'ch_1', 'split_1', 'split_2']);
  c.relojes[0] = M.mover(c.relojes[0], 'alejar', r);
  const txt = M.serializar(c), d = M.normalizar(txt);
  assert.deepEqual(d, M.normalizar(c)); assert.ok(txt.length < 10000, 'entra en un control del proyecto (≤ 10 000 caracteres)');
  assert.equal(d.relojes[0].auto, false); assert.equal(M.relojes(d, r)[0].s, c.relojes[0].s, 'lo movido a mano se respeta al regenerar');
  // los «auto» siguen a la geometría: con otra extensión, el reloj de largada sigue a 6 m de la línea
  assert.equal(M.relojes(M.normalizar(txt), LARGA)[1].s, 6);
  // valores fuera de rango y basura
  const e = M.normalizar({ relojes: [{ id: 'a b', tipo: 'nada', h: 99, escala: -1, yaw: 500, lat: 'x' }, { id: 'a b' }, ...Array(20).fill({ tipo: 'split' })] });
  assert.equal(e.relojes.length, M.MAX_RELOJES); assert.equal(e.relojes[0].id, 'a_b'); assert.equal(e.relojes[1].id, 'a_b_2'); assert.equal(e.relojes[0].tipo, 'largada');
  assert.equal(e.relojes[0].h, M.LIM.h[1]); assert.equal(e.relojes[0].escala, M.LIM.escala[0]); assert.equal(e.relojes[0].yaw, M.LIM.yaw[1]);
  // el panel del generador vive en el <aside> con un input oculto: projectState() lo guarda en inputs y loadProject() lo restaura
  const T = fs.readFileSync(path.join(SRC, 'template.html'), 'utf8'), aside = T.slice(T.indexOf('<aside>'), T.indexOf('</aside>'));
  assert.match(aside, /<input type="hidden" id="m7crono" value=""[^>]*>/ /* M7-G: con title (ayuda) */); assert.match(aside, /<input type="checkbox" id="m7cronoOn">/);
});

test('script: archivos y ext_config por modo; las líneas son las de AC_AB_* (misma estación); el hash sigue a la geometría', () => {
  const r = CURVO, a = M.archivos(ON, r);
  assert.deepEqual(a.map(f => f.ruta), ['extension/m7_crono.lua', 'extension/sfx/m7_pitido_corto.wav', 'extension/sfx/m7_pitido_largo.wav']);
  assert.ok(a[1].datos.length < 10000 && a[2].datos.length < 40000 && String.fromCharCode(...a[1].datos.slice(0, 4)) === 'RIFF');
  assert.deepEqual(M.archivos({ on: true, modo: 'simulado' }, r).map(f => f.ruta), ['extension/m7_crono.lua']);
  assert.deepEqual(M.archivos({ on: true, sonido: false }, r).map(f => f.ruta), ['extension/m7_crono.lua']);
  const sec = M.extSeccion(ON).split('\r\n'); assert.ok(sec.includes('[SCRIPT_...]') && sec.includes('SCRIPT = m7_crono.lua') && sec.includes('modo = 2') && sec.includes('inicio = 1') && sec.includes('cuenta = 30'));
  assert.ok(M.extSeccion({ on: true, modo: 'simulado', inicio: 'linea', cuenta: 5 }).includes('modo = 1\r\ninicio = 0\r\ncuenta = 5'));
  // líneas de largada y llegada = punto medio de AC_AB_START_L/R y AC_AB_FINISH_L/R (coordenadas de AC: X = x, Z = −y)
  const L = M.lineas(M.normalizar(ON), r), EM = routeEmpties(r, { pits: 4 }, false), em = n => EM.find(e => e[0] === n)[1];
  for (const [lin, a1, b1] of [['largada', 'AC_AB_START_L', 'AC_AB_START_R'], ['llegada', 'AC_AB_FINISH_L', 'AC_AB_FINISH_R']]) {
    const A = em(a1), B = em(b1); assert.ok(Math.abs(L[lin].x - (A[0] + B[0]) / 2) < 1e-6 && Math.abs(L[lin].z + (A[1] + B[1]) / 2) < 1e-6, lin);
    assert.ok(Math.abs(Math.hypot(A[0] - B[0], A[1] - B[1]) / 2 - (L[lin].hw + 1)) < 1e-6);
  }
  assert.ok(Math.abs(L.llegada.d - L.largada.d - r.zone.distanciaCronometrada) <= 2.01);
  // el hash cambia con la posición de un reloj (otro estado guardado) y no con nada más
  const c2 = { on: true, relojes: M.relojes(ON, r).map((x, i) => (i ? x : M.mover(x, 'subir', r))) };
  assert.equal(M.hash(ON, r), M.hash({ on: true, relojes: M.relojes(ON, r) }, r)); assert.notEqual(M.hash(ON, r), M.hash(c2, r));
  assert.match(M.script(ON, r), /\[NO VERIFICADO EN LA PC\]/);
});
