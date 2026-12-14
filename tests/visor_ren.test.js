// REN-01..04: memoria del visor 3D. Ejecuta las funciones REALES de src/app.js y src/entorno.js
// (extraídas del fuente) con un THREE mínimo que cuenta texturas creadas y liberadas.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const app = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
const entorno = fs.readFileSync(path.join(__dirname, '..', 'src', 'entorno.js'), 'utf8');

function grabFn(code, name) {
  const i = code.indexOf('function ' + name + '('); if (i < 0) throw new Error('no encuentro ' + name);
  let d = 0, j = code.indexOf('{', i), q = null, esc = false;
  for (; j < code.length; j++) { const c = code[j];
    if (q) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; continue; }
    if (c === '{') d++; else if (c === '}' && --d === 0) break;
  }
  return code.slice(i, j + 1);
}
function grabLine(code, start) { const i = code.indexOf(start); if (i < 0) throw new Error('no encuentro ' + start); return code.slice(i, code.indexOf('\n', i)); }

function fakeThree() {
  const stats = { created: 0, disposed: 0, materials: 0, matDisposed: 0 };
  class Texture { constructor(image) { this.image = image; stats.created++; this.repeat = { set(x, y) { this.x = x; this.y = y; } }; this.nDispose = 0; }
    dispose() { this.nDispose++; stats.disposed++; } }
  class CanvasTexture extends Texture { }
  class DataTexture extends Texture { constructor(d, w, h) { super({ d, w, h }); this.isDataTexture = true; } }
  class Material { constructor(o) { Object.assign(this, o || {}); this.userData = {}; stats.materials++; } dispose() { stats.matDisposed++; this.disposed = true; } }
  class Vector4 { constructor(...a) { this.a = a; } }
  class V3 { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } clone() { return new V3(this.x, this.y, this.z); }
    distanceTo(o) { return Math.hypot(this.x - o.x, this.y - o.y, this.z - o.z); } }
  return { stats, THREE: { CanvasTexture, DataTexture, Texture, Vector4, MeshLambertMaterial: Material, RepeatWrapping: 1, ClampToEdgeWrapping: 2, RGBAFormat: 3, LinearFilter: 4, DoubleSide: 2 }, V3 };
}

// Entorno con las funciones reales del visor.
function visor() {
  const F = fakeThree();
  const names = ['pvSharedTex', 'pvDefaultMask', 'dtPrototype', 'pvDetail', 'pvOwnTex', 'pvReleaseTex', 'pvDispose', 'pvCullLimit', 'pvFogFar', 'pvCull', 'exportReleasePreview'];
  const body = [grabLine(app, 'const PV_TEX_USERS = new WeakMap()'), grabLine(app, 'const PV_SHARED_TEX = new WeakMap()'), 'let PV_DEF_MASK = null;',
    ...names.map(n => grabFn(app, n)), 'return { ' + names.join(', ') + ', PV_TEX_USERS };'].join('\n');
  const T = { R: { id: 'R' }, G: { id: 'G' }, B: { id: 'B' }, A: { id: 'A' } }; // lienzos 512×4096 del detalle (simulados)
  const ctx = { THREE: F.THREE, PV: { renderer: null }, TEX: {}, ROAD_TILE_MULT: 3, DETAIL: { of: k => (/^(rs_|tc_|gravel)/.test(k) ? { multV: null } : null), terrain: () => T },
    maskCanvas: () => ({ mask: true }), EXPORT: { marks: [], mark(n, o) { this.marks.push([n, o]); } }, PVGRASS: { n: 0, dispose() { this.n++; } }, console };
  const keys = Object.keys(ctx);
  const fns = new Function(...keys, body)(...keys.map(k => ctx[k]));
  return { ...fns, ...ctx, F, T };
}
const mat = (F) => new F.THREE.MeshLambertMaterial({});

test('REN-01: las texturas de detalle no crecen con la cantidad de tiras rs_*', () => {
  const cuenta = n => { const V = visor(); const mats = [];
    for (let i = 0; i < n; i++) mats.push(V.pvDetail(mat(V.F), 'rs_' + i));
    return { creadas: V.F.stats.created, V, mats }; };
  const a = cuenta(25), b = cuenta(125);
  assert.equal(a.creadas, 5, '4 de detalle + 1 máscara por defecto, compartidas');
  assert.equal(b.creadas, a.creadas, '10 km (125 tiras) usa las mismas texturas que 2 km (25 tiras)');
  // todos los materiales apuntan a los MISMOS objetos Texture (Three r128 sube una textura GL por objeto)
  const u = m => { const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <uv_vertex>', fragmentShader: '#include <common>\n#include <map_fragment>' }; m.onBeforeCompile(sh); return sh.uniforms; };
  const u0 = u(b.mats[0]), u9 = u(b.mats[99]);
  for (const k of ['detR', 'detG', 'detB', 'detA', 'detMask']) assert.equal(u0[k].value, u9[k].value, k + ' compartida');
  assert.equal(u0.detR.value.repeat.x, 3, 'el repeat se conserva');
  assert.equal(b.mats[0].customProgramCacheKey(), b.mats[99].customProgramCacheKey(), 'un solo programa de shader');
});

test('REN-01: máscaras propias (__raw) se comparten por lienzo y se renuevan si cambian los bytes', () => {
  const V = visor(); const raw = new Uint8ClampedArray(16), cv = { width: 2, height: 2, __raw: raw };
  V.TEX.mk_tc_1 = cv; V.TEX.mk_tc_2 = cv;
  const m1 = V.pvDetail(mat(V.F), 'tc_1'), m2 = V.pvDetail(mat(V.F), 'tc_2');
  const mk = m => [...m.userData.pvTex].find(t => t.isDataTexture);
  assert.ok(mk(m1) && mk(m1) === mk(m2), 'misma máscara → misma DataTexture');
  cv.__raw = new Uint8ClampedArray(16);
  const m3 = V.pvDetail(mat(V.F), 'tc_1');
  assert.notEqual(mk(m3), mk(m1), 'bytes nuevos → textura nueva (no se muestra una máscara vieja)');
});

test('REN-03: pvDispose libera cada textura compartida una sola vez, con el último material', () => {
  const V = visor(); const mats = [0, 1, 2].map(i => V.pvDetail(mat(V.F), 'rs_' + i));
  const tex = [...mats[0].userData.pvTex];
  V.pvDispose(mats[0]); V.pvDispose(mats[1]);
  assert.ok(tex.every(t => t.nDispose === 0), 'siguen en uso por rs_2');
  V.pvDispose(mats[2]);
  assert.ok(tex.every(t => t.nDispose === 1), 'liberadas al soltar el último');
  // reusar después de liberar: la caché devuelve la misma Texture y vuelve a contarla (Three la sube de nuevo)
  const m4 = V.pvDetail(mat(V.F), 'rs_4'); V.pvDispose(m4);
  assert.ok(tex.every(t => t.nDispose === 2));
});

test('REN-03: exportReleasePreview libera normal/AO/detalle registrados, materiales sin malla y el pasto', () => {
  const V = visor(); const F = V.F;
  const nm = new F.THREE.Texture({}), ao = new F.THREE.Texture({}), map = new F.THREE.Texture({});
  const m1 = V.pvDetail(V.pvOwnTex(mat(F), map, nm, ao), 'rs_0');
  const suelto = V.pvOwnTex(mat(F), new F.THREE.Texture({})); // en PV.mats pero sin malla en la escena
  const ajenoMap = new F.THREE.Texture({}), ajeno = new F.THREE.MeshLambertMaterial({ map: ajenoMap }); // material que no pasó por pvMat
  const geo = { n: 0, dispose() { this.n++; } }, depth = mat(F);
  V.PV.mats = { rs_0: m1, x: suelto };
  V.PV.group = { children: [{ geometry: geo, material: m1, customDepthMaterial: depth }, { geometry: geo, material: ajeno }] };
  V.exportReleasePreview({});
  assert.equal(nm.nDispose, 1); assert.equal(ao.nDispose, 1); assert.equal(map.nDispose, 1);
  assert.equal(ajenoMap.nDispose, 1, 'material ajeno: comportamiento anterior (map + material)');
  assert.ok(m1.disposed && suelto.disposed && ajeno.disposed && depth.disposed);
  assert.equal(geo.n, 2); assert.equal(V.PVGRASS.n, 1, 'PVGRASS.dispose');
  assert.deepEqual(Object.keys(V.PV.mats), []); assert.equal(V.PV.byMesh.size, 0);
  const mark = V.EXPORT.marks.at(-1); assert.equal(mark[0], 'preview_released'); assert.equal(mark[1].materiales, 3);
});

test('REN-02: en modo seguro el detalle multicapa no se arma', () => {
  const V = visor(); V.PV.safe = 1; const m = V.pvDetail(mat(V.F), 'rs_0');
  assert.equal(m.onBeforeCompile, undefined); assert.equal(V.F.stats.created, 0);
});

test('REN-04: culling conservador por distancia (no saca mallas de PV.byMesh ni muestra lo oculto)', () => {
  const V = visor(); const { V3 } = V.F;
  const mk = (src, x) => [src, { visible: true, geometry: { boundingSphere: { center: new V3(x, 0, 0), radius: 5 } } }];
  const piedra = { name: 'STONES_1', mat: 'stone', lod: [0, 40] }, arbol = { name: 'TREES_A_1', mat: 'tree', lod: [110, 320] },
    terreno = { name: 'TERRAIN_0', mat: 'grass', terrain: true }, tira = { name: 'RS_1', mat: 'rs_1', route: true }, fis = { name: '1WALL', mat: 'bark', physOnly: true };
  assert.equal(V.pvCullLimit(terreno, 2730), Infinity);
  assert.equal(V.pvCullLimit(piedra, 2730), 150);
  assert.equal(V.pvCullLimit({ lod: [0, 60] }, 2730), 180);
  assert.equal(V.pvCullLimit(arbol, 2730), 2730, 'árboles: sólo por niebla');
  V.PV.scene = { fog: { isFog: true, far: 2600 } };
  V.PV.camera = { position: new V3(0, 0, 0) };
  const byMesh = new Map([mk(piedra, 400), mk(arbol, 1000), mk(terreno, 9000), mk(tira, 5000), mk(fis, 0)]); V.PV.byMesh = byMesh;
  const ocultas = V.pvCull(true);
  const vis = s => byMesh.get(s).visible;
  assert.equal(vis(piedra), false); assert.equal(vis(arbol), true); assert.equal(vis(terreno), true);
  assert.equal(vis(tira), false, 'tapada por la niebla'); assert.equal(vis(fis), false, 'física sigue oculta');
  assert.equal(ocultas, 2); assert.equal(byMesh.size, 5, 'PV.byMesh intacto (editor y selección)');
  V.PV.camera.position = new V3(4900, 0, 0); V.pvCull(true);
  assert.equal(vis(tira), true); assert.equal(vis(piedra), false); assert.equal(vis(fis), false);
  assert.equal(V.pvCull(false), -1, 'sin moverse no recalcula');
  V.PV.safe = 2; V.PV.camera.position = new V3(3500, 0, 0); V.pvCull(true);
  assert.equal(vis(tira), false, 'modo seguro 2: hasta 1 km');
});

test('REN-03: PVGRASS reusa un material y dispose() lo libera', () => {
  const a = entorno.indexOf('const PVGRASS'), b = entorno.indexOf('// ---------- Huellones', a);
  const F = fakeThree();
  const scene = { removed: 0, remove() { this.removed++; } };
  const P = new Function('THREE', 'PV', entorno.slice(a, b) + '\nreturn PVGRASS;')(F.THREE, { scene });
  const m1 = P.material(), m2 = P.material();
  assert.equal(m1, m2); assert.equal(F.stats.materials, 1);
  const o = { n: 0, dispose() { this.n++; } }; P.objs = [o]; P.G = { tuft: { n: 0, dispose() { this.n++; } } }; const g = P.G.tuft;
  P.dispose();
  assert.ok(m1.disposed); assert.equal(o.n, 1); assert.equal(g.n, 1); assert.equal(P.G, null);
  assert.notEqual(P.material(), m1, 'después de dispose crea uno nuevo');
});
