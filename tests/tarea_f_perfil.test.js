const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Core = require('../src/core.js');

// Tarea F1: perfil transversal real. El eje y el ancho NO cambian; sí cambian bombeo,
// borde/banquina, cuneta y contratalud. Todo con semilla, continuo y reproducible.
const CFG = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'parametros_fisicos.json'), 'utf8'));
const PF = CFG.costados.bordes_rio_grande.perfil_F;

const LINE = [];
for (let d = 0; d <= 1200; d += 100) LINE.push([d, 0]);

function opts(extra = {}) {
  return {
    pts: LINE,
    closed: false,
    width: 8,
    hSmooth: 0,
    height: (x, y) => 100 + 0.01 * x + 0.002 * y,
    ditch: 'both',
    profileOnly: true,
    procAccess: false,
    bordes: {
      seed: 7,
      tramo_min_m: 50,
      tramo_max_m: 300,
      transicion_m: 20,
      probabilidad: { A: 0.35, B: 0.2, C: 0.2, D: 0.25 },
      A: { cortes_cordon: 0 },
      perfil_F: PF,
    },
    ...extra,
  };
}

function hAt(r, i, off, sd) {
  const p = r.SP[i][sd > 0 ? 0 : 1].pts;
  for (let k = 0; k + 1 < p.length; k++) {
    const a = p[k], b = p[k + 1];
    if (off >= a[0] && off <= b[0]) {
      const t = (off - a[0]) / Math.max(1e-9, b[0] - a[0]);
      return a[1] + (b[1] - a[1]) * t;
    }
  }
  return p[p.length - 1][1];
}

// v10: un solo tipo activo para medir la geometría de ese perfil sin mezcla de pesos.
function forceProfile(tipo, seed = 3) {
  return Core.buildRoute(opts({
    bordes: {
      seed, tramo_min_m: 50, tramo_max_m: 300, transicion_m: 20,
      probabilidad: { A: +(tipo === 'A'), B: +(tipo === 'B'), C: +(tipo === 'C'), D: +(tipo === 'D') },
      A: { cortes_cordon: 0 }, perfil_F: PF,
    },
  }));
}

test('F2-cordón: un corte que anula la cuneta no rompe el detalle del perfil F', () => {
  // Punto 3: los perfiles laterales son uniformes (10 columnas + 2 colas). La antigua rama
  // heredada de 8 puntos ya no existe: el perfil plano también tiene 10 columnas. Se conserva
  // la prueba de robustez (la ruta con el acceso ancho construye y genera el detalle) y se
  // fija la nueva invariante: ningún perfil lateral queda incompleto.
  const r = Core.buildRoute(opts({ accesses: [{ d: 600, sd: 1, w: 200 }], profileOnly: false }));
  const plana = r.SP.some((pair, i) => {
    const w = (r.pesos && r.pesos[0][i]) || {};
    return ((w.A || 0) + (w.C || 0)) >= 0.35;
  });
  assert.ok(plana, 'el fixture debe incluir una rama con peso A/C');
  assert.equal(r.SP.filter(pair => pair[0].pts.length < 10).length, 0, 'todos los perfiles laterales deben ser completos (>=10 columnas)');
  assert.ok(r.meshes.some(m => m.cordonDetail), 'las ramas perfil F sí generan detalle');
});

test('F1-bombeo: centro = eje, borde cae 2–4 % y el peralte sigue en curvas', () => {
  const recta = Core.buildRoute(opts());
  const hw = recta.W[0] / 2;
  let min = 1, max = 0;
  for (let i = 0; i < recta.n; i++) {
    assert.equal(recta.surfH(i, 0), recta.hs[i], 'el centro no se mueve');
    min = Math.min(min, recta.CROWN[i]); max = Math.max(max, recta.CROWN[i]);
    const caida = (recta.surfH(i, 0) - recta.surfH(i, hw)) / hw - recta.SL[i];
    assert.ok(Math.abs(caida - recta.CROWN[i]) < 1e-9, `bombeo medido ${caida} != ${recta.CROWN[i]}`);
    for (const s of [-hw, -hw / 2, 0, hw / 2, hw]) {
      const esperado = recta.hs[i] - recta.CROWN[i] * Math.abs(s) + recta.SL[i] * s;
      assert.equal(recta.surfH(i, s), esperado);
    }
  }
  assert.ok(min >= 0.02 && max <= 0.04, `bombeo fuera de 2–4 %: ${min}..${max}`);
  assert.ok(max - min > 0.0005, 'el bombeo debe variar por tramo con semilla');

  // curva cerrada: la curvatura lleva el bombeo al extremo alto (peralte natural)
  const R = 60, curva = [];
  for (let a = 0; a <= Math.PI / 2; a += 0.03) curva.push([R * Math.sin(a), R * (1 - Math.cos(a))]);
  const rc = Core.buildRoute(opts({ pts: curva }));
  const maxCurva = Math.max(...rc.CROWN);
  assert.ok(maxCurva >= 0.039, `curva cerrada debe llegar a ~4 %: ${maxCurva}`);
  console.log(`# bombeo recta ${(min * 100).toFixed(2)}–${(max * 100).toFixed(2)} % · curva R60 ${(maxCurva * 100).toFixed(2)} % · centro idéntico al eje`);
});

test('F1-continuidad: perfil longitudinal sin escalones en ningún lado ni transición A/B/C/D', () => {
  const r = Core.buildRoute(opts());
  let peor = { salto: 0 };
  // En coordenada de perfil (mismo vértice k) no puede haber salto. En offset fijo se mide
  // sólo la calzada/canal interior y el campo: en la pared exterior el offset cruza una
  // pendiente de ~2:1 que se desplaza lateralmente, no es un escalón de la superficie.
  for (const sd of [1, -1]) {
    const kSide = sd > 0 ? 0 : 1;
    for (let k = 0; k < 10; k++) for (let i = 1; i < r.n; i++) {
      const salto = Math.abs(r.SP[i][kSide].pts[k][1] - r.SP[i - 1][kSide].pts[k][1]);
      if (salto > peor.salto) peor = { salto, d: r.dist[i], que: `vértice ${k}`, sd };
    }
    for (const off of [0, 0.5, 1, 1.5, 2, 5, 6]) for (let i = 1; i < r.n; i++) {
      const salto = Math.abs(hAt(r, i, off, sd) - hAt(r, i - 1, off, sd));
      if (salto > peor.salto) peor = { salto, d: r.dist[i], que: `off ${off}`, sd };
    }
  }
  // antes del arreglo había saltos de 0,28–0,41 m al cruzar un límite de tipo o caer CF a 0
  assert.ok(peor.salto <= 0.21, `escalón de ${peor.salto.toFixed(3)} m en d=${peor.d} ${peor.que} lado=${peor.sd}`);
  console.log(`# continuidad: máximo Δ por paso de 2 m = ${peor.salto.toFixed(3)} m en ${peor.que} (antes 0,41 m)`);
});

test('F1-pendientes: borde suave, talud interior de ripio y pared exterior más empinada pero finita', () => {
  const r = Core.buildRoute(opts());
  let borde = 0, interior = 0, exterior = 0;
  for (let i = 0; i < r.n; i++) for (const side of [0, 1]) {
    const p = r.SP[i][side].pts;
    const e01 = p[1][0] - p[0][0];
    if (e01 > 0.05) borde = Math.max(borde, Math.abs(p[1][1] - p[0][1]) / e01);
    for (let k = 1; k <= 5; k++) {
      const de = p[k][0] - p[k - 1][0];
      if (de < 0.1) continue;
      const s = Math.abs(p[k][1] - p[k - 1][1]) / de;
      if (k <= 3) interior = Math.max(interior, s);
      else exterior = Math.max(exterior, s);
    }
  }
  assert.ok(borde <= 0.3, `borde demasiado empinado: ${borde}`);
  assert.ok(interior <= 1.2, `talud interior demasiado empinado: ${interior}`);
  assert.ok(exterior <= 3, `pared exterior no puede ser vertical: ${exterior}`);
  assert.ok(exterior > interior, 'la pared exterior debe ser más empinada que el talud interior (foto 6896)');
  console.log(`# pendientes |m|: borde ${borde.toFixed(2)} · interior ${interior.toFixed(2)} · exterior ${exterior.toFixed(2)}`);
});

test('F1-tipos A/B/C/D: forma distinta, D sin cuneta y B con canal de 0,28–0,8 m', () => {
  const force = ty => Core.buildRoute(opts({
    bordes: {
      seed: 3, tramo_min_m: 50, tramo_max_m: 300, transicion_m: 20,
      probabilidad: { A: +(ty === 'A'), B: +(ty === 'B'), C: +(ty === 'C'), D: +(ty === 'D') },
      A: { cortes_cordon: 0 }, perfil_F: PF,
    },
  }));
  const extreme = r => {
    let shallow = 0, deep = 0, crest = 0, width = 0;
    for (let i = 0; i < r.n; i++) {
      const p = r.SP[i][1].pts, edge = p[0][1];
      let minH = edge; for (let k = 0; k <= 5; k++) minH = Math.min(minH, p[k][1]);
      shallow = Math.min(shallow, edge - minH); deep = Math.max(deep, edge - minH);
      crest = Math.max(crest, r.CKR[i]); width = Math.max(width, p[4][0]);
    }
    return { shallow, deep, crest, width };
  };
  const A = extreme(force('A')), B = extreme(force('B')), C = extreme(force('C')), D = extreme(force('D'));
  assert.ok(A.crest > 0.1 && A.deep > 0.05, `tipo A: cordón y canal ${JSON.stringify(A)}`);
  assert.ok(B.deep >= 0.2 && B.deep <= 0.85, `tipo B: profundidad ${B.deep} fuera de 0,28–0,8 m (± error)`);
  assert.ok(C.width > 1.5, `tipo C: banquina ancha ${C.width}`);
  assert.ok(D.shallow <= 0.08, `tipo D: no debe tener cuneta ${D.shallow}`);
  console.log(`# tipos: A cordón ${A.crest.toFixed(2)} m · B canal ${B.deep.toFixed(2)} m · C banquina ${C.width.toFixed(2)} m · D caída ${D.shallow.toFixed(2)} m`);
});

test('F1-semilla: lados independientes, repetible con la misma semilla y distinta con otra', () => {
  const a = Core.buildRoute(opts());
  const b = Core.buildRoute(opts());
  const c = Core.buildRoute(opts({ bordes: { ...opts().bordes, seed: 8 } }));
  assert.deepEqual(a.CROWN, b.CROWN);
  assert.deepEqual(a.SP, b.SP);
  assert.deepEqual(a.tipos, b.tipos);
  assert.notDeepEqual(a.tipos, c.tipos, 'otra semilla debe cambiar los tramos');
  let distintos = 0;
  for (let i = 0; i < a.n; i++) if (a.tipos[0][i] !== a.tipos[1][i]) distintos++;
  assert.ok(distintos > a.n * 0.1, `los lados no son independientes: ${distintos}/${a.n}`);
  for (let i = 0; i < a.n; i++) {
    const suma = Object.values(a.pesos[0][i]).reduce((x, y) => x + y, 0);
    assert.ok(Math.abs(suma - 1) < 1e-9, `pesos de tipo no normalizados en ${i}: ${suma}`);
  }
  console.log(`# semilla: ${distintos}/${a.n} secciones con tipo distinto por lado · pesos suman 1 · repetible`);
});

test('F1-física/visual: malla de colisión y proxy SIDEVIS salen del mismo SP, sin normales nulas', () => {
  const r = Core.buildRoute(opts({ profileOnly: false, sideVis: true }));
  const phys = r.meshes.filter(m => m.physOnly), vis = r.meshes.filter(m => m.sideVis);
  assert.ok(phys.length > 0, 'debe haber malla física invisible de costado');
  assert.ok(vis.length > 0, 'debe haber proxy visual SIDEVIS');
  for (const m of vis) {
    assert.ok(m.v.length > 0 && m.f.length > 0, `${m.name} vacía`);
    const N = Core.computeNormals(m);
    for (let i = 0; i < N.length; i++) assert.ok(Math.hypot(...N[i]) > 0.5, `${m.name} normal nula en ${i}`);
  }
  assert.equal(r.surfH(0, 0), r.hs[0]);
  console.log(`# física/visual: ${phys.length} mallas physOnly · ${vis.length} SIDEVIS · normales unitarias`);
});

test('F2-cordón triangular: se mantiene (0,25–0,5 m de alto, 0,8–1,5 m de base), con cortes y arista viva', () => {
  const forceA = Core.buildRoute(opts({
    bordes: { ...opts().bordes, probabilidad: { A: 1, B: 0, C: 0, D: 0 }, A: { cortes_cordon: 0 } },
  }));
  let altoMin = Infinity, altoMax = 0, baseMin = Infinity, baseMax = 0, n = 0;
  for (let i = 0; i < forceA.n; i++) for (const si of [0, 1]) {
    if ((forceA.CF[si][i] ?? 1) < 0.9) continue;
    const ckh = (si ? forceA.CKR : forceA.CKL)[i];
    if (ckh < 0.12) continue;
    const p = forceA.SP[i][si].pts, base = p[9][0] - p[4][0]; // v10: pie interior k4 → pie exterior k9
    n++; altoMin = Math.min(altoMin, ckh); altoMax = Math.max(altoMax, ckh);
    baseMin = Math.min(baseMin, base); baseMax = Math.max(baseMax, base);
  }
  assert.ok(n > 500, `pocas secciones de cordón: ${n}`);
  assert.ok(altoMin >= 0.23 && altoMax <= 0.5, `alto ${altoMin.toFixed(3)}..${altoMax.toFixed(3)} fuera de 0,25–0,5 m`);
  assert.ok(baseMin >= 0.8 && baseMax <= 1.51, `base ${baseMin.toFixed(3)}..${baseMax.toFixed(3)} fuera de 0,8–1,5 m`);
  assert.ok(altoMax - altoMin > 0.1 && baseMax - baseMin > 0.3, 'altura y base deben variar cada pocos metros');

  const mixta = Core.buildRoute(opts({ profileOnly: false }));
  assert.ok(mixta.cordonDetalle.cuts > 0, 'los cortes deben poder aplanar el cordón');
  let secsB = 0, profunda = 0;
  for (let i = 0; i < mixta.n; i++) for (const si of [0, 1]) {
    if ((mixta.pesos[si][i].B || 0) < 0.8) continue;
    secsB++; const p = mixta.SP[i][si].pts, edge = p[0][1];
    let min = edge; for (let k = 0; k <= 5; k++) min = Math.min(min, p[k][1]);
    profunda = Math.max(profunda, edge - min);
  }
  assert.ok(secsB > 0 && profunda > 0.3, 'la cuneta honda B sigue viva dentro de la mezcla A/B/C/D');
  console.log(`# cordón: alto ${altoMin.toFixed(2)}–${altoMax.toFixed(2)} m · base ${baseMin.toFixed(2)}–${baseMax.toFixed(2)} m · ${mixta.cordonDetalle.cuts} cortes · B hasta ${profunda.toFixed(2)} m`);
});

test('F2-detalle del cordón: piedras 3D con colisión, rastreras/hoyas en el monte y determinismo', () => {
  const a = Core.buildRoute(opts({ profileOnly: false, sideVis: true }));
  const b = Core.buildRoute(opts({ profileOnly: false, sideVis: true }));
  const cd = a.cordonDetalle;
  assert.deepEqual(cd, b.cordonDetalle, 'el detalle debe salir de la misma semilla');
  assert.ok(cd.secs > 100 && cd.phys > 200 && cd.vis > 100 && cd.roots > 50 && cd.debris > 50,
    `detalle insuficiente: ${JSON.stringify(cd)}`);
  const det = a.meshes.filter(m => m.cordonDetail);
  const matsConTextura = new Set(['stone', 'grass', 'ditchwall']);
  for (const m of det) assert.ok(matsConTextura.has(m.mat), `${m.name}: material ${m.mat} sin TEX (el KN5 no puede exportarlo)`);
  // surfaces.ini toma el sufijo del nombre como clave: si es minúscula, surfDef() devuelve
  // null y el ZIP muere con "Cannot read properties of undefined (reading 'side')".
  const claves = new Set(['ROAD', 'STONY', 'STONYL', 'GRAVEL', 'CLAY', 'LOOSE', 'DITCH', 'DBOT', 'DSLOPE', 'SOFT', 'BANK', 'CORDON', 'GRAVELN', 'STONYN', 'STONYB', 'GRAVA', 'SAND', 'GRASS']);
  for (const m of det.filter(m => m.physStones)) {
    const key = m.name.replace(/^\d+/, '');
    assert.ok(claves.has(key), `${m.name}: clave de superficie "${key}" no válida para AC`);
  }
  const fisicas = det.filter(m => m.physStones), visuales = det.filter(m => m.sideVis);
  assert.ok(fisicas.length > 0 && visuales.length > 0, 'debe haber piedras visibles/colisionantes y proxy del monte');
  for (const m of det) {
    assert.ok(m.v.length > 0 && m.f.length > 0, `${m.name} vacía`);
    for (const v of m.v) for (const q of v) assert.ok(Number.isFinite(q), `${m.name} vértice no finito`);
    const N = Core.computeNormals(m);
    for (let i = 0; i < N.length; i++) assert.ok(Math.hypot(...N[i]) > 0.5, `${m.name} normal nula en ${i}`);
  }
  // el detalle se apoya en el MISMO perfil: ninguna piedra se dibuja fuera del costado modelado
  assert.equal(a.surfH(0, 0), a.hs[0]);
  console.log(`# detalle cordón: ${cd.phys} piedras/terrones con colisión · ${cd.vis} gravilla · ${cd.roots} rastreras · ${cd.debris} hojas · ${det.length} mallas`);
});

test('v10-caras y cresta: cordón A/C con caras con pendiente y cresta redondeada (no muro plano)', () => {
  const r = forceProfile('A');
  let n = 0, pendienteMax = 0, separacionMin = Infinity, separacionMax = 0, caidaMin = Infinity;
  for (let i = 0; i < r.n; i++) for (const si of [0, 1]) {
    const ckh = (si ? r.CKR : r.CKL)[i];
    if ((r.CF[si][i] ?? 1) < 0.9 || ckh < 0.2) continue; // descarta cortes / sin cordón
    const p = r.SP[i][si].pts;
    // 10 puntos del perfil F + 2 de faldón bajo el terreno (comunes a todos los tipos).
    assert.equal(p.length, 12, `perfil con ${p.length} puntos en ${i}/${si}`);
    assert.equal(p[0][0], 0, 'el borde no se mueve');
    // k4 pie interior → k9 pie exterior. Ningún tramo puede ser vertical.
    for (let k = 4; k < 9; k++) {
      const de = p[k + 1][0] - p[k][0], dh = Math.abs(p[k + 1][1] - p[k][1]);
      assert.ok(de > 0.02, `cara sin ancho en ${i}/${si} k${k}`);
      const s = dh / de;
      assert.ok(s < 3, `cara vertical en ${i}/${si} k${k}: |Δh|/Δe=${s.toFixed(2)}`);
      pendienteMax = Math.max(pendienteMax, s);
    }
    // Dos vértices juntos (k6/k7) a altura casi igual: cresta redondeada, sin tope plano.
    const cresta = Math.max(...p.slice(4).map(q => q[1]));
    assert.ok(p[6][1] > cresta - 0.03 && p[7][1] > cresta - 0.03, `cresta no está en k6/k7 (${i}/${si})`);
    assert.ok(Math.abs(p[6][1] - p[7][1]) <= Math.max(0.02, 0.06 * ckh), `cresta quebrada en ${i}/${si}`);
    const sep = p[7][0] - p[6][0];
    assert.ok(sep >= 0.05 && sep <= 0.3, `redondeo de cresta fuera de rango en ${i}/${si}: ${sep.toFixed(3)}`);
    separacionMin = Math.min(separacionMin, sep); separacionMax = Math.max(separacionMax, sep);
    const caida = Math.min(p[6][1], p[7][1]) - Math.max(p[4][1], p[9][1]);
    assert.ok(caida > 0.1, `cordón sin bajada al pasto en ${i}/${si}: ${caida.toFixed(3)} m`);
    caidaMin = Math.min(caidaMin, caida); n++;
  }
  assert.ok(n > 500, `pocas secciones de cordón medibles: ${n}`);
  console.log(`# v10 cordón: ${n} secciones · |Δh|/Δe máx ${pendienteMax.toFixed(2)} · cresta ${separacionMin.toFixed(2)}–${separacionMax.toFixed(2)} m · bajada mín ${caidaMin.toFixed(2)} m`);
});

test('v10-cuneta B: fondo con pendiente suave, contratalud 0,8–1,5 H:V y labio sin corte duro', () => {
  const r = forceProfile('B');
  let n = 0, fondoMax = 0, paredMax = 0, hvMin = Infinity, hvMax = 0, labioMax = 0;
  for (let i = 0; i < r.n; i++) for (const si of [0, 1]) {
    const p = r.SP[i][si].pts;
    if (p[0][1] - p[4][1] < 0.2) continue; // cuneta demasiado somera para medir el talud
    // La zanja tiene FONDO: k4 es el punto más bajo del interior y k3 baja suavemente hasta él.
    for (let k = 0; k <= 5; k++) assert.ok(p[k][1] >= p[4][1] - 1e-6, `fondo no es mínimo en ${i}/${si} k${k}`);
    const fondo = Math.abs(p[4][1] - p[3][1]) / Math.max(0.01, p[4][0] - p[3][0]);
    assert.ok(fondo <= 0.25, `fondo con pendiente dura en ${i}/${si}: ${fondo.toFixed(2)}`);
    fondoMax = Math.max(fondoMax, fondo);
    // Pared exterior repartida en k4..k7: lineal, sin tramo vertical (antes Δe≈0,05 m).
    let deTotal = 0, dhTotal = 0;
    for (let k = 4; k < 7; k++) {
      const de = p[k + 1][0] - p[k][0], dh = p[k + 1][1] - p[k][1];
      assert.ok(de > 0.02, `contratalud sin ancho en ${i}/${si} k${k}`);
      assert.ok(dh >= -1e-6, `contratalud baja en ${i}/${si} k${k}`);
      const s = dh / de;
      assert.ok(s <= 1.3, `contratalud vertical en ${i}/${si} k${k}: H:V=${(de / Math.max(1e-6, dh)).toFixed(2)}`);
      paredMax = Math.max(paredMax, s); deTotal += de; dhTotal += dh;
    }
    const hv = deTotal / Math.max(1e-6, dhTotal);
    assert.ok(hv >= 0.75 && hv <= 1.6, `contratalud fuera de 0,8–1,5 H:V en ${i}/${si}: ${hv.toFixed(2)}`);
    hvMin = Math.min(hvMin, hv); hvMax = Math.max(hvMax, hv);
    // Labio de pasto: sube un poco y sigue campo, sin corte marrón|verde.
    assert.ok(p[8][0] - p[7][0] >= 0.05, `labio sin ancho en ${i}/${si}`);
    const labio = Math.abs(p[8][1] - p[7][1]);
    assert.ok(labio <= 0.15, `labio con escalón en ${i}/${si}: ${labio.toFixed(2)} m`);
    labioMax = Math.max(labioMax, labio); n++;
  }
  assert.ok(n > 500, `pocas cunetas B medibles: ${n}`);
  console.log(`# v10 cuneta: ${n} secciones · fondo ≤${fondoMax.toFixed(2)} · pared ≤${paredMax.toFixed(2)} (H:V ${hvMin.toFixed(2)}–${hvMax.toFixed(2)}) · labio ≤${labioMax.toFixed(2)} m`);
});

test('v10-UV y calzada: UV en metros en las mallas de borde, sin u=0,999 clampado en sb_*', () => {
  const r = Core.buildRoute(opts({ profileOnly: false, sideVis: true }));
  const base = Core.buildRoute(opts({ profileOnly: true, sideVis: false }));
  // La geometría nueva es sólo del costado: eje, ancho, peralte y altura de calzada intactos.
  assert.deepEqual(r.C, base.C); assert.deepEqual(r.W, base.W);
  assert.deepEqual(r.SL, base.SL); assert.deepEqual(r.hs, base.hs);
  for (let i = 0; i < r.n; i++) for (const s of [-r.W[i] / 2, 0, r.W[i] / 2]) {
    assert.equal(r.surfH(i, s), base.surfH(i, s), `calzada cambiada en ${i}/${s}`);
  }
  const sb = r.meshes.filter(m => /^SIDEVIS_[LR]_\d+$/.test(m.name));
  const bordes = r.meshes.filter(m => /^\d+(BLOOSE|GRASS|CORDON|DBOT|DSLOPE|DWALL|BANQ|DITCH|VERGE)/.test(m.name));
  assert.ok(sb.length > 10 && bordes.length > 10, `mallas de borde insuficientes: sb ${sb.length}, físicas ${bordes.length}`);
  for (const m of sb) {
    assert.equal(m.mat.startsWith('sb_'), true, `${m.name}: material ${m.mat} no es sb_*`);
    for (const uv of m.uv) assert.ok(uv[0] < 0.998, `${m.name}: u clampado en ${uv[0].toFixed(3)} (textura estirada en el borde)`);
  }
  const uMaxBorde = Math.max(...bordes.flatMap(m => m.uv.map(uv => uv[0])));
  assert.ok(uMaxBorde > 5, `UV de borde normalizado en vez de metros: u=${uMaxBorde.toFixed(2)}`);
  const conEscalaReal = bordes.filter(m => m.uv.some(uv => uv[0] > 1.5));
  assert.ok(conEscalaReal.length >= 2, `sólo ${conEscalaReal.length} malla(s) con UV en metros`);
  // La colisión no puede quedarse en la cara interior: la cresta del cordón debe existir
  // en las mallas physOnly, en las mismas coordenadas que el perfil que se dibuja.
  const alturaFisica = new Map();
  for (const m of r.meshes.filter(q => q.physOnly)) for (let j = 0; j < m.v.length; j++) {
    if (!(m.rs && m.rs[j] > 0 && m.ri)) continue;
    const i = m.ri[j]; alturaFisica.set(i, Math.max(alturaFisica.get(i) ?? -Infinity, m.v[j][2]));
  }
  let crestas = 0;
  for (let i = 10; i < r.n - 10; i += 2) {
    const p = r.SP[i][0].pts, cresta = Math.max(p[6][1], p[7][1]);
    if ((r.CF[0][i] ?? 1) < 0.9 || cresta - Math.max(p[4][1], p[9][1]) < 0.12) continue;
    assert.ok((alturaFisica.get(i) ?? -Infinity) >= cresta - 0.01, `cresta ${i} sin colisión física`);
    crestas++;
  }
  assert.ok(crestas > 50, `pocas crestas comprobadas en la física: ${crestas}`);
  console.log(`# v10 UV: ${sb.length} sb_* sin clamp · ${bordes.length} mallas de borde · u hasta ${uMaxBorde.toFixed(2)} m/1,5 · ${crestas} crestas con colisión · calzada idéntica`);
});
