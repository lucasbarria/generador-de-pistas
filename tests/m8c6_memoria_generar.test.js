// M8-C6 (21/12/2026): memoria que GENERAR dejaba retenida sin uso (40 km se cortaba por el guardia de memoria de la pestaña al armar la
// vista previa). En Chrome headless con el index.html compilado (se saltea sin Chrome o sin compilar), proyecto SINTÉTICO de 0,8 km en la
// estepa al sur de Río Grande (tools/m8/fixtures.js; no es un camino real ni Parque Nacional), arquitectura 2. Después de generar y del GC:
// - las mallas enteras de la calzada que devuelve el núcleo (antes de partirlas por tira de 80 m) ya no viven (WeakRef);
// - las mallas del pasto y los costados que sideToTerrain reemplazó tampoco; S.result.res.meshes son las mismas de S.result.meshes;
// - la vista previa usa índices de 16 bits en las mallas de menos de 65 536 vértices (y siguen apuntando a vértices que existen);
// - la DataTexture de cada máscara del camino lee los mismos bytes de __raw (sin copia);
// - la vista previa suelta la copia Float32 de cada malla y la rearma al leerla (PVLAZY): misma imagen (píxel a píxel) y mismos golpes del
//   Raycaster que con todas las copias guardadas (PVLAZY.on = false).
// Que la SALIDA no cambia (texturas, mallas, terreno) se comprueba con tools/m8c5/identidad.js (docs/UX_M8_REBUILD/IMPLEMENTADO_C6.md).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), IDX = path.join(ROOT, 'index.html');
const CHROME = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => fs.existsSync(p));
const salto = !CHROME ? 'sin Chrome' : !fs.existsSync(IDX) || !fs.readFileSync(IDX, 'latin1').includes('M8-C6') ? 'index.html sin compilar con M8-C6 (python3 build.py)' : false;

test('M8-C6: generar no retiene mallas reemplazadas ni copias de la vista previa', { skip: salto, timeout: 1200000 }, async () => {
  const { abrir, evaluar, sleep } = require('../tools/estabilidad/cdp.js');
  const { proyecto } = require('../tools/m8/fixtures.js');
  const P = proyecto({ tipo: 'mixto', km: 0.8 }); P.arquitectura = 2;
  // GP_ROOT_TEXTURAS: carpeta con las texturas del preset (presets/ de Git LFS). Sin ellas no hay pack ni terreno pintado por sectores
  // (S.terrMap) y sideToTerrain no corre: esa parte se saltea (se informa)
  const B = await abrir({ html: IDX, root: process.env.GP_ROOT_TEXTURAS || ROOT, terreno: P.estab_sintetico.terreno, heapMB: 3000, chrome: CHROME });
  const ev = async (js, tope = 600000) => { const r = await evaluar(B.S, `(async()=>{${js}})()`, tope, B.ev.caidaP); assert.ok(r.ok, (r.error || 'colgado') + ' en: ' + js.slice(0, 120)); return r.valor; };
  try {
    for (let t = 0; t < 240; t++) { const r = await evaluar(B.S, 'typeof window.loadProject', 5000); if (r.ok && r.valor === 'function') break; await sleep(500); }
    await evaluar(B.S, fs.readFileSync(path.join(ROOT, 'tools/m8/driver_m8.js'), 'utf8'), 30000);
    // WeakRef a las mallas de la calzada recién salidas del núcleo y a las que sideToTerrain reemplaza (mismo camino que la interfaz)
    await ev(`window.__wCalzada = []; window.__wCostado = [];
      const f = Core.buildRouteAsync; Core.buildRouteAsync = async function () { const r = await f.apply(this, arguments); if (r && r.meshes) for (const m of r.meshes) if (onRoadStrip(m)) __wCalzada.push(new WeakRef(m)); return r; };
      const g = sideToTerrain; sideToTerrain = function (L) { const out = g.apply(this, arguments), sale = new Set(out); for (const m of L) if (!sale.has(m)) __wCostado.push(new WeakRef(m)); return out; };
      window.__P = ${JSON.stringify(P)}; await loadProject(__P); await generate(); await __M8.quieto(); Core.buildRouteAsync = f; sideToTerrain = g; return true;`, 900000);
    await B.S('HeapProfiler.collectGarbage'); await sleep(300); await B.S('HeapProfiler.collectGarbage');
    const r = await ev(`const R = S.result, todas = new Set(R.meshes);
      const geo = []; PV.group.traverse(o => { if (o.geometry && o.geometry.index) geo.push(o.geometry); });
      const ix = { n: geo.length, u16: 0, u32: 0, malos: 0 }; for (const g of geo) { const a = g.index.array, nv = g.attributes.position.count; if (a instanceof Uint16Array) ix.u16++; else if (a instanceof Uint32Array) ix.u32++; if (nv < 65536 && !(a instanceof Uint16Array)) ix.malos++; let mx = 0; for (let i = 0; i < a.length; i++) if (a[i] > mx) mx = a[i]; if (mx >= nv) ix.malos++; }
      let mk = 0, mkComp = 0; for (const k of Object.keys(TEX)) { if (!/^mk_rs_\\d+$/.test(k)) continue; const M0 = TEX[k], e = M0 && M0.__raw ? PV_SHARED_TEX.get(M0) : null, t = e && e.get('mkraw'); if (!t || !t.tex || !t.tex.image) continue; mk++; if (t.tex.image.data.buffer === M0.__raw.buffer) mkComp++; }
      return { calzada: __wCalzada.length, calzadaViva: __wCalzada.filter(w => w.deref()).length, costado: __wCostado.length, costadoVivo: __wCostado.filter(w => w.deref()).length,
        resFuera: R.res.meshes.filter(m => !todas.has(m)).length, res: R.res.meshes.length, ix, mk, mkComp, detalle: !!(DETAIL.enabled() && DETAIL.terrain()), terrMap: !!S.terrMap };`);
    console.log('#', JSON.stringify(r));
    assert.ok(r.calzada >= 5, 'mallas de la calzada vistas: ' + r.calzada);
    assert.equal(r.calzadaViva, 0, 'mallas enteras de la calzada que siguen vivas después de partirlas por tira');
    if (r.terrMap) { assert.ok(r.costado >= 5, 'mallas de los costados convertidas: ' + r.costado); assert.equal(r.costadoVivo, 0, 'mallas de los costados reemplazadas por sideToTerrain que siguen vivas'); }
    else console.log('# sin texturas del preset (GP_ROOT_TEXTURAS): sin S.terrMap, sideToTerrain no corre; no se prueba esa parte');
    assert.ok(r.res > 0); assert.equal(r.resFuera, 0, 'mallas de S.result.res.meshes que no están en S.result.meshes');
    assert.ok(r.ix.n > 50 && r.ix.u16 > 50, 'índices de 16 bits en la vista previa: ' + JSON.stringify(r.ix)); assert.equal(r.ix.malos, 0, 'índices: ' + JSON.stringify(r.ix));
    // sin las texturas del preset (build sin LFS) no hay detalle multicapa ni DataTexture de las máscaras
    if (r.detalle) { assert.ok(r.mk >= 5, 'máscaras con DataTexture: ' + r.mk); assert.equal(r.mkComp, r.mk, 'máscaras con copia propia de los bytes'); }
    // vista previa sin la copia de cada malla (PVLAZY): misma imagen y mismo punto del Raycaster que con todas las copias guardadas
    const vista = `const hex = async u8 => [...new Uint8Array(await crypto.subtle.digest('SHA-256', u8))].map(x => x.toString(16).padStart(2, '0')).slice(0, 12).join('');
      $('#viewer').style.display = 'block'; PV.camera.position.set(PV.controls.target.x + 30, PV.controls.target.y + 25, PV.controls.target.z + 30); PV.controls.update();
      for (let i = 0; i < 3; i++) { PV.render(); await new Promise(r => requestAnimationFrame(r)); } PV.render();
      const gl = PV.renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const rc = new THREE.Raycaster(), golpes = []; for (const [x, y] of [[0, 0], [0.3, -0.4], [-0.5, -0.2], [0.1, -0.8]]) { rc.setFromCamera({ x, y }, PV.camera); const q = rc.intersectObjects(PV.group.children, false)[0]; golpes.push(q ? [q.object.name, q.point.x, q.point.y, q.point.z, q.faceIndex] : null); }
      return { img: await hex(px), w, h, golpes, sueltas: PVLAZY.sueltas, rearmadas: PVLAZY.rearmadas };`;
    const v1 = await ev(vista);
    const v0 = await ev(`PVLAZY.on = false; await showPreview(S.result, true); ${vista}`);
    console.log('# vista', JSON.stringify({ v1, v0 }).slice(0, 600));
    assert.ok(v1.sueltas > 50 && v1.rearmadas > 0, 'copias de la vista soltadas/rearmadas: ' + v1.sueltas + '/' + v1.rearmadas);
    assert.ok(v1.golpes.filter(Boolean).length >= 2, 'el Raycaster no tocó nada: ' + JSON.stringify(v1.golpes));
    assert.deepEqual(v1.golpes, v0.golpes, 'Raycaster con y sin las copias');
    assert.equal(v1.img, v0.img, 'imagen de la vista previa con y sin las copias');
    assert.deepEqual(B.ev.excepciones, [], 'excepciones en la página');
  } finally { await B.cerrar(); }
});

// M8-C6: con PVLAZY la copia de las normales de la vista puede estar suelta y rearmarse desde m.v. La vista previa liviana del editor
// (edPreviaAplicar) guarda las normales de ANTES para devolverlas al terminar: tiene que copiarlas antes de mover m.v (si no, guardaba
// las normales rearmadas con los vértices ya movidos y edPreviaFin dejaba la vista con normales que no corresponden).
test('M8-C6: vista previa liviana con las normales sueltas (PVLAZY): al terminar quedan las de antes', () => {
  const vm = require('vm'), ED_SRC = fs.readFileSync(path.join(ROOT, 'src', 'editor3d.js'), 'utf8');
  const linea = a => { const i = ED_SRC.indexOf(a); assert.ok(i >= 0, a); return ED_SRC.slice(i, ED_SRC.indexOf('\n', i)); };
  const grab = start => { const i = ED_SRC.indexOf(start); assert.ok(i >= 0, start); let d = 0, j = ED_SRC.indexOf('{', i);
    for (; j < ED_SRC.length; j++) { if (ED_SRC[j] === '{') d++; else if (ED_SRC[j] === '}' && --d === 0) break; } return ED_SRC.slice(i, j + 1); };
  const code = [linea('const EDPV = '), linea('const ED_PREVIA_KINDS'), grab('function edPreviaPerfil('), grab('function edPreviaFin('), grab('function edPreviaAplicar(')].join('\n');
  const n = 501, dist = Float64Array.from({ length: n }, (_, i) => i * 2), meshes = [];
  // normales que dependen de la posición (como computeVertexNormals): rearmarlas desde m.v movido da otras
  const norDe = m => { const a = new Float32Array(m.v.length * 3); m.v.forEach((v, i) => { a[i * 3] = Math.sin(v[2] * 7); a[i * 3 + 1] = 1; a[i * 3 + 2] = Math.cos(v[2] * 5); }); return a; };
  const geom = m => { const pos = new Float32Array(m.v.length * 3); m.v.forEach((v, i) => { pos[i * 3] = v[0]; pos[i * 3 + 1] = v[2]; pos[i * 3 + 2] = -v[1]; });
    let nor = null; const normal = { needsUpdate: false }; // suelta: se rearma al leerla (como pvLazy)
    Object.defineProperty(normal, 'array', { get() { if (nor === null) nor = norDe(m); return nor; } });
    return { attributes: { position: { array: pos, needsUpdate: false }, normal }, computeVertexNormals() { this.attributes.normal.array.set(norDe(m)); }, computeBoundingSphere() {} }; };
  for (const [a, b] of [[0, 250], [250, 500]]) { const m = { route: true, v: [], ri: [], rs: [] }; for (let r = a * 2; r <= b * 2; r++) for (let c = -2; c <= 2; c++) { m.v.push([r, c * 1.7, 100 + Math.sin(r / 9) * 0.37]); m.ri.push(r / 2); m.rs.push(c * 1.7); } meshes.push(m); }
  const byMesh = new Map(meshes.map(m => [m, { geometry: geom(m) }]));
  const antes = meshes.map(m => [...norDe(m)]);
  const c = { Math, Map, Set, Float64Array, Float32Array, Int32Array, Infinity, performance, S: { result: { res: { n, dist }, meshes } }, ED: { rb: {} }, PV: { byMesh } };
  vm.createContext(c); vm.runInContext(code + '\nthis.EDPV = EDPV;', c);
  const e0 = { kind: 'bump', d: 300, h: 0.3, len: 10 };
  assert.equal(c.edPreviaAplicar({ ...e0, h: 0.8 }, e0), true);
  assert.notDeepEqual([...byMesh.get(meshes[0]).geometry.attributes.normal.array], antes[0], 'durante la vista previa las normales cambian');
  assert.equal(c.edPreviaFin(), true);
  meshes.forEach((m, k) => assert.deepEqual([...byMesh.get(m).geometry.attributes.normal.array], antes[k], 'normales de la malla ' + k + ' como antes'));
});
