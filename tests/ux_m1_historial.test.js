// UX M1 (22/12/2026, aprobación UX M8 §3 y §4-M1): historial del editor por operación lógica, independiente de OK / Cancelar, y vista
// previa común por vértices. Pruebas de COMPORTAMIENTO: se ejecuta el código real de src/editor3d.js (la sección del historial y la de
// la vista previa) en un contexto con el estado del editor simulado (sin Chrome). La prueba en la página real (selección, herramientas,
// arrastre, autoguardado, cámara) está en tests/ux_m1_editor_chrome.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), vm = require('vm');
const ED_SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'editor3d.js'), 'utf8');
const entre = (a, b) => { const i = ED_SRC.indexOf(a), j = ED_SRC.indexOf(b, i); assert.ok(i >= 0 && j > i, 'no encuentro ' + a); return ED_SRC.slice(i, j); };
const grab = start => { const i = ED_SRC.indexOf(start); assert.ok(i >= 0, start); let d = 0, j = ED_SRC.indexOf('{', i);
  for (; j < ED_SRC.length; j++) { if (ED_SRC[j] === '{') d++; else if (ED_SRC[j] === '}' && --d === 0) break; } return ED_SRC.slice(i, j + 1); };
const linea = a => { const i = ED_SRC.indexOf(a); assert.ok(i >= 0, a); return ED_SRC.slice(i, ED_SRC.indexOf('\n', i)); };

// contexto: la sección «deshacer» completa (edSnap … edVolverAlGuardado) con lo que usa de afuera simulado
function historial() {
  const code = entre('// ---------- deshacer ----------', '// descripción de cada operación del historial');
  const c = { S: { edits: [], placed: [], huellones: null, result: null, live: null }, ED: { undo: [], redo: [], rb: {} }, OB: { sel: null, active: () => false },
    logs: [], cambios: 0, autos: 0, JSON, Math, Date, Object, Set, Map, isFinite, console, setTimeout: (f) => { c._t = f; return 1; }, clearTimeout: () => {} };
  c.log = (t, k) => c.logs.push([t, k]); c.editsChanged = () => { c.cambios++; }; c.obRefresh = () => {}; c.obPanel = () => {}; c.obLakeCommit = () => {};
  c.edBar = () => {}; c.edBarSoon = () => {}; c.edR = () => null; c.edClampLog = () => ({ borrados: [], cortados: [] }); c.liveCommit = () => {}; c.saveAutoNow = () => { c.autos++; };
  vm.createContext(c); vm.runInContext(code + '\nObject.assign(globalThis, { edSnap, edPushUndo, edPending, edEnCurso, edEstadoGuardable, edFinOperacion, edRestore, edUndo, edConfirm, edCancel, edMarcarGuardado, edVolverAlGuardado, edValida, edAutoguardarPronto });', c);
  return c;
}
// un comando como lo hace la interfaz: guardar el antes, cambiar, avisar
const cmd = (c, fn, op) => { c.edPushUndo(op); fn(); c.editsChanged(); };

test('M1: OK ya no vacía el historial (antes: ED.undo = [] al confirmar) y se puede deshacer lo confirmado', () => {
  const c = historial(), { S, ED } = c;
  cmd(c, () => S.edits.push({ kind: 'bump', d: 100, h: 0.3, len: 10 }));
  cmd(c, () => { S.edits[0].h = 0.6; });
  assert.equal(ED.undo.length, 2); assert.ok(c.edPending(), 'hay cambios sin confirmar');
  c.edConfirm();
  assert.equal(ED.session, null, 'confirmado'); assert.equal(ED.undo.length, 2, 'el historial sigue entero después de OK');
  assert.ok(c.autos >= 1, 'OK autoguarda');
  c.edUndo(false); assert.equal(S.edits[0].h, 0.3, 'deshacer después de OK vuelve a 0,3');
  assert.ok(c.edPending(), 'deshacer después de OK deja algo sin confirmar (vuelve a abrir la sesión)');
  c.edUndo(false); assert.equal(S.edits.length, 0);
  c.edUndo(true); c.edUndo(true); assert.equal(S.edits[0].h, 0.6, 'rehacer dos veces');
});

test('M1: Cancelar vuelve a lo confirmado y es un comando más (↶ lo deshace)', () => {
  const c = historial(), { S, ED } = c;
  cmd(c, () => S.edits.push({ kind: 'bump', d: 100, h: 0.3, len: 10 })); c.edConfirm();
  cmd(c, () => { S.edits[0].h = 0.9; }); cmd(c, () => S.edits.push({ kind: 'pothole', d: 300, h: 0.2, len: 6 }));
  const n = ED.undo.length; c.edCancel();
  assert.equal(S.edits.length, 1); assert.equal(S.edits[0].h, 0.3, 'Cancelar: lo confirmado');
  assert.equal(ED.undo.length, n + 1, 'Cancelar agrega una entrada (no borra el historial)');
  c.edUndo(false); assert.equal(S.edits.length, 2, 'deshacer «Cancelar» recupera lo descartado'); assert.equal(S.edits[0].h, 0.9);
});

test('M1: cambios seguidos del mismo campo = un comando; otro campo u otra edición = otro comando; un comando vacío no deja entrada', () => {
  const c = historial(), { S, ED } = c;
  cmd(c, () => S.edits.push({ kind: 'bump', d: 100, h: 0.3, len: 10 })); const e = S.edits[0];
  for (const h of [0.35, 0.4, 0.45, 0.5]) cmd(c, () => { e.h = h; }, { clave: 'num:h', ref: e }); // como tipear o mantener apretada la flechita (< 600 ms)
  assert.equal(ED.undo.length, 2, 'crear + UN comando para los cuatro cambios de altura');
  cmd(c, () => { e.len = 12; }, { clave: 'num:len', ref: e }); assert.equal(ED.undo.length, 3, 'otro campo: otro comando');
  c.edUndo(false); assert.equal(c.S.edits[0].len, 10, 'deshacer el largo');
  c.edUndo(false); assert.equal(S.edits[0].h, 0.3, 'un deshacer vuelve los cuatro cambios juntos');
  // un comando que no cambió nada (p. ej. un arrastre sin mover) no deja una entrada vacía: el próximo la reusa
  const n = ED.undo.length; c.edPushUndo(); c.edPushUndo(); assert.equal(ED.undo.length, n + 1, 'dos comandos sin cambios en el medio = una entrada');
});

test('M1: lo que se guarda no incluye una operación a medio hacer ni ediciones inválidas', () => {
  const c = historial(), { S, ED } = c;
  cmd(c, () => S.edits.push({ kind: 'bump', d: 100, h: 0.3, len: 10 }));
  // arrastre en curso: el estado guardable es el de antes del arrastre
  c.edPushUndo(); ED.drag = { e: S.edits[0] }; S.edits[0].h = 1.7;
  assert.equal(c.edEstadoGuardable().e[0].h, 0.3, 'durante el arrastre se guarda lo de antes');
  ED.drag = null; assert.equal(c.edEstadoGuardable().e[0].h, 1.7, 'al soltar ya va lo nuevo');
  // número todavía sin aplicar
  ED.numPend = true; c.edPushUndo({ clave: 'num:h', ref: S.edits[0] }); S.edits[0].h = 2.2; assert.equal(c.edEstadoGuardable().e[0].h, 1.7); ED.numPend = false;
  // una edición con NaN nunca se guarda
  S.edits.push({ kind: 'pothole', d: NaN, h: 0.2, len: 6 }); assert.deepEqual(c.edEstadoGuardable().e.map(e => e.kind), ['bump']);
});

test('M1: al terminar una operación que deja datos inválidos se descarta la operación entera (no se borra la edición que había)', () => {
  const c = historial(), { S, ED } = c;
  cmd(c, () => S.edits.push({ kind: 'bump', d: 100, h: 0.3, len: 10 }));
  assert.equal(c.edFinOperacion(), true, 'operación válida'); c._t && c._t(); assert.ok(c.autos >= 1, 'y se autoguarda');
  c.edPushUndo(); S.edits[0].h = NaN; // p. ej. una cuenta de la manija que dio NaN
  assert.equal(c.edFinOperacion(), 'revertida'); assert.equal(S.edits.length, 1); assert.equal(S.edits[0].h, 0.3, 'volvió al valor de antes de la operación');
  assert.ok(c.logs.some(([t, k]) => /datos inválidos/.test(t) && k === 'err'), 'avisa');
});

test('M1: «Volver al último guardado» recupera el estado abierto/guardado y se puede deshacer', () => {
  const c = historial(), { S } = c;
  S.edits.push({ kind: 'width', d0: 10, d1: 60, w: 8 }); // proyecto abierto con una edición
  cmd(c, () => S.edits.push({ kind: 'bump', d: 100, h: 0.3, len: 10 })); cmd(c, () => { S.edits[0].w = 9; });
  assert.equal(c.edVolverAlGuardado(), true); assert.equal(S.edits.length, 1); assert.equal(S.edits[0].w, 8);
  c.edUndo(false); assert.equal(S.edits.length, 2); assert.equal(S.edits[0].w, 9, '↶ deshace la vuelta');
  c.edMarcarGuardado({ edits: JSON.parse(JSON.stringify(S.edits)), placed: [] }); assert.equal(c.edVolverAlGuardado(), false, 'ya está como lo guardado: nada');
});

// --- vista previa común por vértices ---
function previa(res) {
  const code = [linea('const EDPV = '), linea('const ED_PREVIA_KINDS'), grab('function edPreviaPerfil('), grab('function edPreviaFin('), grab('function edPreviaAplicar(')].join('\n');
  const n = 501, dist = Float64Array.from({ length: n }, (_, i) => i * 2), meshes = [];
  const geom = (m) => { const pos = new Float32Array(m.v.length * 3), nor = new Float32Array(m.v.length * 3); m.v.forEach((v, i) => { pos[i * 3] = v[0]; pos[i * 3 + 1] = v[2]; pos[i * 3 + 2] = -v[1]; nor[i * 3 + 1] = 1; });
    return { attributes: { position: { array: pos, needsUpdate: false }, normal: { array: nor, needsUpdate: false } }, computeVertexNormals() { this.attributes.normal.array.fill(0.5); }, computeBoundingSphere() {} }; };
  for (const [a, b] of [[0, 250], [250, 500]]) { const m = { route: true, v: [], ri: [], rs: [] }; for (let r = a * 2; r <= b * 2; r++) for (let k = -2; k <= 2; k++) { m.v.push([r, k * 1.7, 100 + Math.sin(r / 9) * 0.37]); m.ri.push(r / 2); m.rs.push(k * 1.7); } meshes.push(m); }
  const byMesh = new Map(meshes.map(m => [m, { geometry: geom(m) }]));
  const c = { performance, S: { result: { res: { n, dist, SL: new Float64Array(n), K: new Float64Array(n), ...res }, meshes } }, ED: { rb: {} }, PV: { byMesh } };
  vm.createContext(c); vm.runInContext(code + '\nthis.EDPV = EDPV;', c);
  const foto = () => JSON.stringify(meshes.map(m => [m.v, [...byMesh.get(m).geometry.attributes.position.array], [...byMesh.get(m).geometry.attributes.normal.array]]));
  return { c, meshes, byMesh, foto };
}
test('M1 vista previa: curva (planta), peralte y altura de un punto mueven solo su tramo y al terminar todo queda EXACTAMENTE igual', () => {
  const { c, meshes, byMesh, foto } = previa({}); const antes = foto(), m0 = meshes[0], A = byMesh.get(m0).geometry.attributes.position.array;
  const at = (ri, rs) => m0.ri.findIndex((r, k) => r === ri && m0.rs[k] === rs);
  // curva: el punto del centro se corre (dx, dy) = (2,5, 1,5); a 2× el alcance no se mueve
  const e0 = { kind: 'shape', d: 300, dx: 0, dy: 0, r: 40 };
  assert.equal(c.edPreviaAplicar({ ...e0, dx: 2.5, dy: 1.5 }, e0), true);
  const iC = at(150, 0), iL = at(50, 0), V0 = JSON.parse(antes)[0][0];
  assert.ok(Math.abs(m0.v[iC][0] - V0[iC][0] - 2.5) < 1e-9 && Math.abs(m0.v[iC][1] - V0[iC][1] - 1.5) < 1e-9, 'centro de la curva movido en planta');
  assert.ok(Math.abs(A[iC * 3] - (V0[iC][0] + 2.5)) < 1e-4 && Math.abs(A[iC * 3 + 2] - (-(V0[iC][1] + 1.5))) < 1e-4, 'y en el visor (x, −y)');
  assert.deepEqual(m0.v[iL], V0[iL], 'fuera del alcance no se toca'); assert.equal(c.EDPV.kind, 'shape');
  assert.equal(c.edPreviaFin(), true); assert.equal(foto(), antes, 'curva: todo como antes');
  // peralte absoluto de 5°: el borde izquierdo (rs = +3,4) sube tan(5°)·3,4, el centro no se mueve
  const b0 = { kind: 'bank', d0: 280, d1: 320, abs: true, deg: 0 };
  assert.equal(c.edPreviaAplicar({ ...b0, deg: 5 }, b0), true);
  const iB = at(150, 3.4), iM = at(150, 0), Z0 = JSON.parse(antes)[0][0];
  assert.ok(Math.abs(m0.v[iB][2] - Z0[iB][2] - Math.tan(5 * Math.PI / 180) * 3.4) < 1e-9, 'borde izquierdo peraltado');
  assert.equal(m0.v[iM][2], Z0[iM][2], 'el eje no cambia de altura');
  assert.equal(c.edPreviaFin(), true); assert.equal(foto(), antes, 'peralte: todo como antes');
  // altura de un punto (campana de radio r); altura de un TRAMO no tiene vista previa (la resuelve levelApply)
  const p0 = { kind: 'raise', d0: 300, d1: 300, h: 0, r: 30 };
  assert.equal(c.edPreviaAplicar({ ...p0, h: 1.2 }, p0), true); assert.ok(Math.abs(m0.v[iM][2] - Z0[iM][2] - 1.2) < 1e-9, 'el punto sube 1,2 m');
  c.edPreviaFin(); assert.equal(foto(), antes);
  assert.equal(c.edPreviaAplicar({ kind: 'raise', d0: 280, d1: 330, h: 1, h1: 1 }, { kind: 'raise', d0: 280, d1: 330, h: 0, h1: 0 }), false, 'tramo: sin vista previa');
  // un lomo recién creado (sin versión anterior: e0 = null)
  assert.equal(c.edPreviaAplicar({ kind: 'bump', d: 300, h: 0.5, len: 10 }, null), true); assert.ok(Math.abs(m0.v[iM][2] - Z0[iM][2] - 0.5) < 1e-9);
  c.edPreviaFin(); assert.equal(foto(), antes);
});

test('M1 vista previa: un vértice compartido por dos posiciones de la malla se mueve una vez y vuelve a su valor original', () => {
  const { c, meshes, byMesh, foto } = previa({}); const m0 = meshes[0];
  const k = m0.ri.findIndex((r, q) => r === 150 && m0.rs[q] === 0); m0.v.push(m0.v[k]); m0.ri.push(150); m0.rs.push(0); // mismo arreglo dos veces
  const g = byMesh.get(m0).geometry, pos = new Float32Array(m0.v.length * 3); pos.set(g.attributes.position.array); const o = (m0.v.length - 1) * 3; pos[o] = m0.v[k][0]; pos[o + 1] = m0.v[k][2]; pos[o + 2] = -m0.v[k][1]; g.attributes.position.array = pos; g.attributes.normal.array = new Float32Array(pos.length);
  const antes = foto(), z = m0.v[k][2];
  c.edPreviaAplicar({ kind: 'bump', d: 300, h: 0.5, len: 10 }, { kind: 'bump', d: 300, h: 0, len: 10 });
  assert.ok(Math.abs(m0.v[k][2] - z - 0.5) < 1e-9, 'subió 0,5 m una sola vez (no 1 m)');
  c.edPreviaFin(); assert.equal(foto(), antes);
});
