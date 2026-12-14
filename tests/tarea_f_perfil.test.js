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

// SEG-06 (b): bombeo APAGADO a propósito. src/core.js (CROWN): `return 0 * (CMB.min + …)` con el comentario
// «test45 (Claude 1/12): sin bombeo; con sol bajo la mitad izquierda quedaba en sombra (dos tonos)»;
// docs/NIGHT_SESSION_STATUS.md:18 lo registra como decisión tomada con Lucas. La auditoría lo reabre como
// GEO-04 (volver a poner el bombeo y corregir las normales visuales): cuando GEO-04 entre, este test debe
// volver a la spec 2–4 % que queda abajo como todo.
test('F1-bombeo: centro = eje, sin bombeo (test45) y el peralte sigue mandando en curvas', () => {
  const recta = Core.buildRoute(opts());
  const hw = recta.W[0] / 2;
  for (let i = 0; i < recta.n; i++) {
    assert.equal(recta.surfH(i, 0), recta.hs[i], 'el centro no se mueve');
    assert.equal(recta.CROWN[i], 0, 'test45: bombeo en 0');
    for (const s of [-hw, -hw / 2, 0, hw / 2, hw]) {
      assert.equal(recta.surfH(i, s), recta.hs[i] + recta.SL[i] * s, 'sección = eje + peralte');
    }
  }
  // curva cerrada con peralte pedido (bankAt): la calzada se inclina hacia adentro y el centro sigue en el eje
  const R = 60, curva = [];
  for (let a = 0; a <= Math.PI / 2; a += 0.03) curva.push([R * Math.sin(a), R * (1 - Math.cos(a))]);
  const rc = Core.buildRoute(opts({ pts: curva, bankAt: () => 4 }));
  const mid = Math.floor(rc.n / 2), hwc = rc.W[mid] / 2;
  assert.ok(Math.abs(rc.SL[mid]) > Math.tan(3 * Math.PI / 180), `peralte en la curva: ${rc.SL[mid]}`);
  assert.equal(rc.surfH(mid, 0), rc.hs[mid]);
  assert.ok(Math.abs(rc.surfH(mid, hwc) - rc.surfH(mid, -hwc)) > 0.4, 'los bordes quedan a distinta altura en la curva');
  assert.equal(Math.max(...rc.CROWN), 0, 'test45: tampoco hay bombeo en curva');
});

test('F1-bombeo (GEO-04, spec original): borde cae 2–4 % y llega a ~4 % en curva cerrada', {
  todo: 'bombeo apagado por test45 (core.js CROWN = 0); reactivar con GEO-04 (normales visuales verticales en el export)',
}, () => {
  const recta = Core.buildRoute(opts());
  const min = Math.min(...recta.CROWN), max = Math.max(...recta.CROWN);
  assert.ok(min >= 0.02 && max <= 0.04, `bombeo fuera de 2–4 %: ${min}..${max}`);
  assert.ok(max - min > 0.0005, 'el bombeo debe variar por tramo con semilla');
  const R = 60, curva = [];
  for (let a = 0; a <= Math.PI / 2; a += 0.03) curva.push([R * Math.sin(a), R * (1 - Math.cos(a))]);
  assert.ok(Math.max(...Core.buildRoute(opts({ pts: curva })).CROWN) >= 0.039, 'curva cerrada debe llegar a ~4 %');
});

// Fase 3 (antes todo de SEG-06 «escalón 0,215 m en d=966, vértice 6»): era un error de la MEDICIÓN, no de la
// malla. En d=966 el lado 0 pasa del perfil denso K2 (A puro, 26 puntos) a la mezcla (A 0,986 + D 0,014,
// re-muestreada a 10+2 = 14 puntos): el vértice 6 del perfil de 26 (x = 2,33 m, canal) y el vértice 6 del de
// 14 (x = 2,87 m, cresta) son puntos DISTINTOS. Medido en offset fijo cada 1 cm en esa transición: 0,096 m.
// Ahora el vértice k se compara sólo entre perfiles con la misma cantidad de puntos, y en los cambios de
// cantidad (denso↔mezcla) se barre el offset cada 5 cm hasta el faldón. El tope (0,21 m) no se aflojó.
test('F1-continuidad: perfil longitudinal sin escalones en ningún lado ni transición A/B/C/D', () => {
  const r = Core.buildRoute(opts());
  let peor = { salto: 0 }, cambios = 0;
  // En coordenada de perfil (mismo vértice k) no puede haber salto. En offset fijo se mide
  // sólo la calzada/canal interior y el campo: en la pared exterior el offset cruza una
  // pendiente de ~2:1 que se desplaza lateralmente, no es un escalón de la superficie.
  for (const sd of [1, -1]) {
    const kSide = sd > 0 ? 0 : 1;
    for (let i = 1; i < r.n; i++) {
      const A = r.SP[i][kSide].pts, B = r.SP[i - 1][kSide].pts;
      if (A.length === B.length) {
        for (let k = 0; k < 10; k++) {
          const salto = Math.abs(A[k][1] - B[k][1]);
          if (salto > peor.salto) peor = { salto, d: r.dist[i], que: `vértice ${k}`, sd };
        }
      } else { // denso K2 ↔ mezcla: otro muestreo; se compara la SUPERFICIE en offset fijo
        cambios++;
        const tope = Math.min(A[A.length - 3][0], B[B.length - 3][0]);
        for (let off = 0; off <= tope; off += 0.05) {
          const salto = Math.abs(hAt(r, i, off, sd) - hAt(r, i - 1, off, sd));
          if (salto > peor.salto) peor = { salto, d: r.dist[i], que: `off ${off.toFixed(2)} (denso↔mezcla)`, sd };
        }
      }
    }
    for (const off of [0, 0.5, 1, 1.5, 2, 5, 6]) for (let i = 1; i < r.n; i++) {
      const salto = Math.abs(hAt(r, i, off, sd) - hAt(r, i - 1, off, sd));
      if (salto > peor.salto) peor = { salto, d: r.dist[i], que: `off ${off}`, sd };
    }
  }
  assert.ok(cambios > 0, 'el fixture debe cruzar al menos un cambio perfil denso ↔ mezcla');
  // antes del arreglo había saltos de 0,28–0,41 m al cruzar un límite de tipo o caer CF a 0
  assert.ok(peor.salto <= 0.21, `escalón de ${peor.salto.toFixed(3)} m en d=${peor.d} ${peor.que} lado=${peor.sd}`);
  console.log(`# continuidad: máximo Δ por paso de 2 m = ${peor.salto.toFixed(3)} m en ${peor.que} (antes 0,41 m) · ${cambios} cambios denso↔mezcla`);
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

// SEG-06 (c), PARA DECISIÓN DE LUCAS: tres specs se contradicen. El test (y el comentario en core.js junto al
// cálculo) dicen alto 0,25–0,5 m «medido con la funda (6970/6972)»; el código hace ckh = min(0,40, alto·0,75)
// → 0,176–0,375 m (el factor 0,75 no está documentado), y K2 punto 5 (docs/RETOMAR_20261125.md:6) pide cresta
// 0,15–0,35 y base 1,1–1,8 m. Además la base se mide con k4/k9, que no valen en el perfil denso K2.
test('F2-cordón triangular: se mantiene (0,25–0,5 m de alto, 0,8–1,5 m de base), con cortes y arista viva', {
  todo: 'alto 0,176–0,375 m: factor 0,75 sin documentar vs spec 0,25–0,5 (funda) vs K2 0,15–0,35: decisión de Lucas',
}, () => {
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

// SEG-06 (c) → Fase 3: REGRESIÓN DEMOSTRADA (error, no decisión). El bloque CDET de src/core.js indexa P[4]/P[6]/P[9]
// («v10: pie interior k4, cresta k6/k7, pie exterior k9»), pero desde K2 punto 5 los tramos A/C puros usan el
// perfil denso de 25/26 puntos: esos índices caen en la primera cara, `crest < 0.08` descarta casi todo y
// quedan 5 secciones con detalle: {"phys":16,"vis":16,"debris":16,"roots":7,"secs":5,…,"crestMax":0}.
// Parche propuesto (no aplicado: core.js fuera del alcance; ver docs/auditorias/FASE3_DECISIONES_LUCAS.md):
// buscar cresta y pies por geometría. Probado en una copia: secs 161, phys 502, vis 502, roots 227,
// debris 478 → este test pasa, y los otros 23 archivos de tests que usan core.js siguen igual.
test('F2-detalle del cordón: piedras 3D con colisión, rastreras/hoyas en el monte y determinismo', {
  todo: 'regresión demostrada: CDET indexa k4/k6/k9 y el perfil K2 denso deja 5 secciones con detalle; parche propuesto en FASE3_DECISIONES_LUCAS.md',
}, () => {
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

// SEG-06: el perfil del cordón cambió por decisión documentada (b): «Tarea K2 punto 5 (montículo, pedido de
// Lucas 23:46)» en src/core.js (mound): 16 puntos por cara, y «si un SOLO tipo manda en este tramo, su perfil
// denso se usa tal cual» (26 puntos con A puro, no 12); limitador global de 38° (docs/RETOMAR_20261125.md:6:
// «limitador 38°, cresta al 50 %, base 1,1–1,8 m»). Los índices fijos k4/k6/k7/k9 ya no valen: se mide por
// geometría (cresta = punto más alto antes de la cola de 2 puntos).
function crestaCordon(p) {
  const L = p.length - 2; // los 2 últimos son el faldón común (06/12 fase B)
  let kc = 2; for (let k = 2; k < L; k++) if (p[k][1] > p[kc][1]) kc = k;
  return { L, kc };
}

test('v10-caras (K2): cordón A/C con caras con pendiente ≤ 38° y sin tramos verticales', () => {
  for (const tipo of ['A', 'C']) {
    const r = forceProfile(tipo);
    let n = 0, pendienteMax = 0;
    for (let i = 0; i < r.n; i++) for (const si of [0, 1]) {
      const ckh = (si ? r.CKR : r.CKL)[i];
      if ((r.CF[si][i] ?? 1) < 0.9 || ckh < 0.2) continue; // descarta cortes / sin cordón
      const p = r.SP[i][si].pts;
      assert.ok(p.length > 12, `${tipo}: perfil K2 denso esperado, hay ${p.length} puntos en ${i}/${si}`);
      assert.equal(p[0][0], 0, 'el borde no se mueve');
      const { L, kc } = crestaCordon(p);
      assert.ok(kc > 2 && kc < L, `${tipo}: cresta fuera del montículo en ${i}/${si}`);
      for (let k = 1; k < L; k++) {
        const de = p[k][0] - p[k - 1][0], s = Math.abs(p[k][1] - p[k - 1][1]) / de;
        assert.ok(de >= 0.05 - 1e-9, `${tipo}: cara sin ancho en ${i}/${si} k${k}`);
        assert.ok(s <= Math.tan(38 * Math.PI / 180) * 1.002, `${tipo}: cara de ${(Math.atan(s) * 180 / Math.PI).toFixed(1)}° > 38° en ${i}/${si} k${k}`);
        pendienteMax = Math.max(pendienteMax, s);
      }
      n++;
    }
    assert.ok(n > 500, `${tipo}: pocas secciones de cordón medibles: ${n}`);
    console.log(`# K2 cordón ${tipo}: ${n} secciones · pendiente máx ${(Math.atan(pendienteMax) * 180 / Math.PI).toFixed(1)}°`);
  }
});

// Fase 3: el todo de SEG-06 juntaba dos cosas. (1) «cresta en pico de 38°»: medido de nuevo en d81b1e8,
// ninguna sección A/C (semilla 3, 631 secciones en A) tiene la cresta en pico; desde el «fix cresta» de K2
// punto 5 (mound(): las dos caras cierran en la misma cresta, rampa de pendiente con 0 en la cresta) la
// pendiente junto a la cresta es < 50 % de 38°. Esa mitad pasa y queda fija. (2) «bajada al pasto > 0,1 m»
// sigue sin cumplirse (A: p10/p50/p90 = 0,006/0,067/0,121 m, 494 de 631 ≤ 0,1): el campo sube con el talud
// junto al cordón («06/12 fase B», core.js) y no hay umbral nuevo documentado. Decisión de Lucas.
const seccionesCordon = (r, fn) => {
  for (let i = 0; i < r.n; i++) for (const si of [0, 1]) {
    const ckh = (si ? r.CKR : r.CKL)[i];
    if ((r.CF[si][i] ?? 1) < 0.9 || ckh < 0.2) continue;
    const p = r.SP[i][si].pts, { L, kc } = crestaCordon(p);
    fn(p, L, kc, i, si);
  }
};
test('v10-cresta (K2): cresta redondeada (sin pico) en A y C', () => {
  for (const tipo of ['A', 'C']) {
    let n = 0;
    seccionesCordon(forceProfile(tipo), (p, L, kc, i, si) => {
      if (kc + 1 >= L) return; // el punto más alto es el campo, no el cordón
      const sIn = Math.abs(p[kc][1] - p[kc - 1][1]) / (p[kc][0] - p[kc - 1][0]);
      const sOut = Math.abs(p[kc + 1][1] - p[kc][1]) / (p[kc + 1][0] - p[kc][0]);
      assert.ok(Math.min(sIn, sOut) < 0.5 * Math.tan(38 * Math.PI / 180), `${tipo}: cresta en pico en ${i}/${si}: ${sIn.toFixed(2)}/${sOut.toFixed(2)}`);
      n++;
    });
    assert.ok(n > 300, `${tipo}: pocas crestas medibles: ${n}`);
  }
});

test('v10-cresta (K2): bajada de la cresta al pasto > 0,1 m', {
  todo: 'bajada al pasto mediana 0,067 m en A (494/631 ≤ 0,1): el campo sube con el talud (06/12 fase B); falta umbral: decisión de Lucas',
}, () => {
  seccionesCordon(forceProfile('A'), (p, L, kc, i, si) => {
    assert.ok(p[kc][1] - p[L - 1][1] > 0.1, `cordón sin bajada al pasto en ${i}/${si}`);
  });
});

// SEG-06 (c), PARA DECISIÓN DE LUCAS: contratalud medido 9,86 H:V (~6°) contra 0,8–1,5 del test. Lo
// documentado es parcial: test186 («pared más tendida», hvE ≥ 1,7) y «06/12 etapa 1 (regla U)» + test216
// («corte en V, debe ser U suave») cambian la sección a una U con 14 puntos. Medido (semilla 3, B puro):
// con o.suavizado = 0 la pared queda en 1,9–3,5 H:V (coherente con test186); con el suavizado por defecto
// de test187 (0,6, «todas deberían tener suavizado, editable») baja a 6,5–15,9 H:V: una cuneta casi sin
// pared. Ningún registro fija cuánto puede tumbar la pared el suavizado. Falta el rango nuevo.
test('v10-cuneta B: fondo con pendiente suave, contratalud 0,8–1,5 H:V y labio sin corte duro', {
  todo: 'contratalud 9,86 H:V: la U (test186/test216) no tiene rango documentado; definir el nuevo rango',
}, () => {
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
  // SEG-06 (b): el tile de las cintas de SUELO es 8 m, no 1,5 m. src/core.js (ROAD_TILE_M): «test28b (Claude
  // 30/11, rechazo test27): las cintas de SUELO (ripio, canal, pared, banquina, accesos) usan la MISMA foto del
  // camino … tile de 8 m: sus UV tienen que repetir cada 8 m (no cada 1,5)». Con un costado de ~7 m, u máx ≈ 0,95:
  // el viejo umbral u > 5 suponía tile 1,5. Se verifica lo que importa (UV en METROS, no normalizada por banda):
  // dentro de cada sección, Δu·8 = distancia 3D real entre columnas vecinas, en cada malla de suelo.
  const suelo = bordes.filter(m => /^\d+(BLOOSE|CORDON|DBOT|DSLOPE|DWALL|BANQ)$/.test(m.name));
  assert.ok(suelo.length >= 6, `pocas cintas de suelo: ${suelo.length}`);
  let pares = 0, uMaxBorde = 0;
  for (const m of suelo) {
    const porSeccion = new Map();
    m.uv.forEach((uv, j) => { const k = uv[1].toFixed(6); if (!porSeccion.has(k)) porSeccion.set(k, []); porSeccion.get(k).push(j); });
    for (const js of porSeccion.values()) {
      js.sort((a, b) => m.uv[a][0] - m.uv[b][0]);
      for (let q = 1; q < js.length; q++) {
        const a = m.v[js[q - 1]], b = m.v[js[q]], cuerda = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        const du = (m.uv[js[q]][0] - m.uv[js[q - 1]][0]) * 8;
        assert.ok(Math.abs(du - cuerda) < 1e-6, `${m.name}: Δu·8=${du.toFixed(4)} ≠ ${cuerda.toFixed(4)} m (UV no está en metros/8)`);
        pares++;
      }
    }
    uMaxBorde = Math.max(uMaxBorde, ...m.uv.map(uv => uv[0]));
  }
  assert.ok(pares > 1000, `pocos pares medidos: ${pares}`);
  console.log(`# v10 UV: ${sb.length} sb_* sin clamp · ${bordes.length} mallas de borde · u hasta ${uMaxBorde.toFixed(2)} (tile 8 m, ${pares} pares) · calzada idéntica`);
});

// Fase 3 (antes todo de SEG-06 «colisión ~9 cm bajo la cresta»): medido de nuevo, NO falta colisión. Con el
// perfil denso K2 la cresta cae fuera de las 10 primeras columnas (CUT_D = 9 en core.js), así que no está en
// las franjas physOnly (BLOOSE/DBOT/CORDON) sino en la cinta exterior GRASS, que es física Y visible y sale de
// los mismos pts. En A/C puros (semillas 3 y 7, ~150 crestas cada una) la cresta tiene un vértice físico a
// < 1 mm de su altura (casi siempre en GRASS). Lo que sí queda abierto es la SUPERFICIE: la cresta y la cara
// exterior del cordón denso conducen y se ven como pasto, no como CORDON (todo de abajo).
const crestasFisicas = (r) => {
  const out = [];
  for (let i = 10; i < r.n - 10; i += 2) {
    const p = r.SP[i][0].pts, { kc } = crestaCordon(p);
    if ((r.CF[0][i] ?? 1) < 0.9 || r.CKL[i] < 0.2) continue;
    let malla = null;
    for (const m of r.meshes) {
      if (m.sideVis || !m.ri || !m.rs || (m.stones && !m.physStones)) continue;
      for (let j = 0; j < m.v.length && !malla; j++) if (m.ri[j] === i && m.rs[j] > 0 && Math.abs(m.v[j][2] - p[kc][1]) < 1e-3) malla = m.name.replace(/^\d+/, '');
      if (malla) break;
    }
    out.push({ i, malla });
  }
  return out;
};
const forceProfileFull = (tipo, seed) => Core.buildRoute(opts({ profileOnly: false, sideVis: true, bordes: {
  seed, tramo_min_m: 50, tramo_max_m: 300, transicion_m: 20,
  probabilidad: { A: +(tipo === 'A'), B: 0, C: +(tipo === 'C'), D: 0 }, A: { cortes_cordon: 0 }, perfil_F: PF } }));

test('v10-colisión: la cresta visible del cordón (A/C) tiene un vértice físico a su misma altura', () => {
  for (const tipo of ['A', 'C']) {
    const cs = crestasFisicas(forceProfileFull(tipo, 7));
    assert.ok(cs.length > 100, `${tipo}: pocas crestas medibles: ${cs.length}`);
    const sin = cs.filter(c => !c.malla);
    assert.equal(sin.length, 0, `${tipo}: crestas sin colisión en ${sin.slice(0, 5).map(c => c.i).join(', ')}`);
    const porMalla = {}; for (const c of cs) porMalla[c.malla] = (porMalla[c.malla] || 0) + 1;
    console.log(`# colisión cresta ${tipo}: ${cs.length} crestas con vértice físico · ${JSON.stringify(porMalla)}`);
  }
});

test('v10-colisión: la cresta del cordón denso tiene superficie de cordón (no GRASS)', {
  todo: 'con el perfil K2 denso la cresta y la cara exterior caen en la cinta GRASS (CUT_D = 9 fijo): se conducen y se ven como pasto',
}, () => {
  for (const tipo of ['A', 'C']) {
    const cs = crestasFisicas(forceProfileFull(tipo, 7));
    const pasto = cs.filter(c => c.malla === 'GRASS').length;
    assert.ok(pasto < cs.length * 0.1, `${tipo}: ${pasto}/${cs.length} crestas con superficie GRASS`);
  }
});
