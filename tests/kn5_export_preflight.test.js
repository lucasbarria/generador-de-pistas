// AC-01 / AC-02 / SEG-11: exportación KN5 REAL (buildKN5 de src/app.js) en Chrome headless + compuerta tools/kn5_preflight.py.
// - kn5MeshFinite (pura) se prueba en Node sin navegador.
// - El resto carga index.html (la app compilada) en Chrome headless y le inyecta buildKN5 + kn5MeshFinite del src/app.js
//   ACTUAL (así el test mide el fuente aunque index.html no se haya recompilado; build.py necesita assets que no están en git).
//   Si no hay Playwright o Chrome, esos tests se saltean con aviso (no fallan).
// La exportación es SINTÉTICA y corta (dos o tres quads con materiales propios zz_*): el export completo de un .pista.json
// por la interfaz tarda minutos en headless (tools/pipeline/chrome_export.js) y no entra en node --test.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'src/app.js'), 'utf8');
// funciones de nivel superior: desde «function nombre(» hasta la primera «\n}» en la columna 0
function fuente(nombre) {
  const m = new RegExp('^(async )?function ' + nombre + '\\(', 'm').exec(src); assert.ok(m, 'falta ' + nombre);
  const fin = src.indexOf('\n}\n', m.index); assert.ok(fin > 0, 'sin cierre ' + nombre);
  return src.slice(m.index, fin + 2);
}
const kn5MeshFinite = new Function(fuente('kn5MeshFinite') + '; return kn5MeshFinite;')();
const kn5NodeNames = new Function(fuente('kn5NodeNames') + '; return kn5NodeNames;')();
const quad = (name, o = 0) => ({ name, mat: 'zz', v: [[o, 0, 0], [o + 1, 0, 0], [o + 1, 1, 0], [o, 1, 0]], f: [[0, 1, 2], [0, 2, 3]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]] });

test('SEG-11: kn5MeshFinite acepta una malla sana y corta NaN/Infinity nombrando la malla', () => {
  assert.equal(kn5MeshFinite(quad('OK_1'), [[0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1]], true), true);
  const pos = quad('3ROAD_7'); pos.v[2][1] = NaN;
  assert.throws(() => kn5MeshFinite(pos, null, false), /3ROAD_7.*posición no finita en el vértice 2/);
  const nor = quad('TREES_4');
  assert.throws(() => kn5MeshFinite(nor, [[0, 0, 1], [0, 0, 1], [0, Infinity, 1], [0, 0, 1]], false), /TREES_4.*normal no finita en el vértice 2/);
  const uv = quad('GRASS_2'); uv.uv[3][0] = -Infinity;
  assert.throws(() => kn5MeshFinite(uv, null, true), /GRASS_2.*UV no finita en el vértice 3/);
  assert.equal(kn5MeshFinite(uv, null, false), true, 'con UV de mundo (modo foto) m.uv no se escribe: no corta');
  const corta = quad('LINES_1'); corta.uv.pop();
  assert.throws(() => kn5MeshFinite(corta, null, true), /LINES_1.*3 UV para 4 vértices/);
});

// Fase 3 (preflight de test373/374: «nodo duplicado SIDEVIS_L_3/4/7 y R_3 ×2»). Con mallas REALES de Core.buildRoute:
// core.js numera SIDEVIS_<lado>_<pieza> por distancia (pieza = d/100 m) dentro de CADA tramo de costado (cambia con el
// piso, la humedad o cuneta/banquina): si dos tramos comparten una pieza, el nombre se repite; kn5NodeNames (lo que buildKN5
// escribe como nombre de nodo) los deja únicos sin tocar las mallas físicas ni los puntos AC_*.
test('Fase 3: nombres de nodo del KN5 únicos con mallas reales (SIDEVIS repetidos por tramo)', () => {
  const Core = require('../src/core.js');
  const PF = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/parametros_fisicos.json'), 'utf8')).costados.bordes_rio_grande.perfil_F;
  const LINE = []; for (let d = 0; d <= 1200; d += 100) LINE.push([d, 0]);
  const r = Core.buildRoute({ pts: LINE, closed: false, width: 8, hSmooth: 0, height: (x, y) => 100 + 0.01 * x + 0.002 * y, ditch: 'both', profileOnly: false, sideVis: true, procAccess: false,
    surfaceAt: d => (d < 610 ? 'ROAD' : 'GRAVEL'), // cambio de piso a mitad de una pieza de 100 m: dos tramos de costado comparten la pieza 6
    bordes: { seed: 7, tramo_min_m: 50, tramo_max_m: 300, transicion_m: 20, probabilidad: { A: 0.35, B: 0.2, C: 0.2, D: 0.25 }, A: { cortes_cordon: 0 }, perfil_F: PF } });
  const cuenta = new Map(); for (const m of r.meshes) cuenta.set(m.name, (cuenta.get(m.name) || 0) + 1);
  const repetidos = [...cuenta].filter(([, c]) => c > 1).map(([n]) => n);
  assert.ok(repetidos.length > 0 && repetidos.every(n => /^SIDEVIS_/.test(n)), `el fixture debe reproducir los SIDEVIS repetidos: ${repetidos}`);
  const emp = ['AC_START_0', 'AC_PIT_0', 'AC_HOTLAP_START_0'];
  const noms = kn5NodeNames(r.meshes, emp);
  assert.equal(noms.length, r.meshes.length);
  assert.equal(new Set([...noms, ...emp]).size, noms.length + emp.length, 'quedan nodos repetidos');
  r.meshes.forEach((m, i) => {
    if (/^\d/.test(m.name)) assert.equal(noms[i], m.name, `malla física renombrada: ${m.name}`);
    else assert.ok(noms[i] === m.name || noms[i].startsWith(m.name + '__'), `${m.name} → ${noms[i]}`);
  });
  const primera = new Map(); r.meshes.forEach((m, i) => { if (!primera.has(m.name)) primera.set(m.name, noms[i]); });
  for (const [n, nn] of primera) assert.equal(nn, n, `la 1ª aparición de ${n} conserva el nombre`);
  assert.deepEqual(kn5NodeNames([{ name: 'X' }, { name: 'X__2' }, { name: 'X' }]), ['X', 'X__2', 'X__3'], 'no pisa un nombre que ya existe');
  console.log(`# nodos KN5: ${repetidos.length} nombres SIDEVIS repetidos en core → únicos (${repetidos.slice(0, 4).join(', ')})`);
});

let chromium = null;
try { chromium = require('playwright').chromium; } catch (e) {
  try { chromium = require(path.join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), 'playwright')).chromium; } catch (e2) { chromium = null; }
}
const CHROME = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => fs.existsSync(p));
const sinNavegador = !chromium || !CHROME || !fs.existsSync(path.join(ROOT, 'index.html')) ? 'sin Playwright/Chrome/index.html: export headless salteado' : false;

function servidor() {
  return new Promise(res => {
    const s = http.createServer((q, r) => {
      const f = path.join(ROOT, path.normalize(decodeURIComponent(q.url.split('?')[0])).replace(/^([.][.][\\/])+/, ''));
      if (!f.startsWith(ROOT)) { r.writeHead(403); r.end(); return; }
      fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); } else r.end(b); });
    }).listen(0, '127.0.0.1', () => res(s));
  });
}

// lector mínimo de KN5 (solo texturas y materiales) para mirar el resultado sin depender de Python
function texturasYMateriales(b) {
  let p = 6; const i32 = () => { const v = b.readInt32LE(p); p += 4; return v; }, str = () => { const n = i32(), v = b.toString('utf8', p, p + n); p += n; return v; };
  i32(); const tex = {}, mats = [];
  for (let k = i32(); k > 0; k--) { i32(); const nm = str(), ln = b.readUInt32LE(p); p += 4; const d = b.subarray(p, p + ln); p += ln; tex[nm] = { w: d.readUInt32LE(16), h: d.readUInt32LE(12), cero: !d.subarray(128).some(x => x) }; }
  for (let k = i32(); k > 0; k--) { const nm = str(); str(); p += 1 + 1 + 4; for (let q = i32(); q > 0; q--) { str(); p += 40; } const maps = []; for (let q = i32(); q > 0; q--) { str(); i32(); maps.push(str()); } mats.push({ nm, maps }); }
  return { tex, mats };
}
const preflight = f => { try { return { code: 0, out: execFileSync('python3', [path.join(ROOT, 'tools/kn5_preflight.py'), f], { encoding: 'utf8' }) }; } catch (e) { return { code: e.status, out: String(e.stdout) + String(e.stderr) }; } };

test('AC-01 + AC-02: dos exportaciones con una textura cambiada en el medio; ninguna textura en uso sale 4×4 y el preflight pasa', { skip: sinNavegador, timeout: 240000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kn5_ac01_'));
  const srv = await servidor(), browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage(); const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.goto(`http://127.0.0.1:${srv.address().port}/index.html`, { waitUntil: 'load', timeout: 180000 });
    await page.evaluate(code => { (0, eval)(code); }, fuente('kn5MeshFinite') + '\n' + fuente('kn5NodeNames') + '\n' + fuente('partVisMesh') + '\n' + fuente('buildKN5'));
    const r = await page.evaluate(async () => {
      const cv = col => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = col; x.fillRect(0, 0, 256, 256); x.fillStyle = '#123'; x.fillRect(10, 10, 50, 80); return c; };
      const q = (name, mat, o) => ({ name, mat, v: [[o, 0, 0], [o + 1, 0, 0], [o + 1, 1, 0], [o, 1, 0]], f: [[0, 1, 2], [0, 2, 3]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]] });
      const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
      const R = { meshes: [q('ZZA_1', 'zz_a', 0), q('ZZB_1', 'zz_b', 5)], spawnList: [], res: null };
      const run = async RR => new Uint8Array(await (await buildKN5(RR, 'zz', false, { profile: false, noEmpties: true })).arrayBuffer());
      // exportación 1: zz_a y zz_b idénticas → el dedupe deja zz_b.dds como alias de zz_a.dds
      TEX.zz_a = cv('rgb(120,90,60)'); TEX.zz_b = cv('rgb(120,90,60)');
      const k1 = await run(R), alias1 = [...TEXDEDUP.alias];
      // exportación 2: zz_a cambia → zz_b deja de ser duplicada y TIENE que salir con su contenido
      TEX.zz_a = cv('rgb(30,140,40)');
      const k2 = await run(R);
      // SEG-11: una malla con NaN corta la exportación nombrando la malla
      const malo = q('ZZNAN_1', 'zz_a', 9); malo.v[1][2] = NaN;
      let errNaN = null; try { await run({ meshes: [R.meshes[0], malo], spawnList: [], res: null }); } catch (e) { errNaN = e.message; }
      // Fase 3: dos bandas SIDEVIS con el mismo nombre (core.js repite SIDEVIS_<lado>_<pieza> en cada tramo de cuneta)
      const k3 = await run({ meshes: [q('SIDEVIS_L_3', 'zz_a', 0), q('1GRASS', 'zz_b', 3), q('SIDEVIS_L_3', 'zz_a', 6)], spawnList: [], res: null });
      delete TEX.zz_a; delete TEX.zz_b;
      return { k1: b64(k1), k2: b64(k2), k3: b64(k3), alias1, errNaN };
    });
    assert.deepEqual(errores, [], 'errores de página');
    assert.deepEqual(r.alias1, [['zz_b.dds', 'zz_a.dds']], 'la exportación 1 debe dejar el alias que dispara AC-01');
    assert.match(String(r.errNaN), /ZZNAN_1.*posición no finita/);
    for (const [n, b64] of [['exp1', r.k1], ['exp2', r.k2]]) {
      const buf = Buffer.from(b64, 'base64'), f = path.join(dir, n + '.kn5'); fs.writeFileSync(f, buf);
      const { tex, mats } = texturasYMateriales(buf);
      for (const m of mats) for (const t of m.maps) {
        assert.ok(tex[t], `${n}: ${m.nm} usa ${t} y no existe`);
        assert.ok(!(tex[t].w <= 4 && tex[t].h <= 4 && tex[t].cero), `${n}: ${m.nm} usa ${t} y salió como relleno 4×4 (AC-01)`);
      }
      const pf = preflight(f);
      assert.equal(pf.code, 0, `${n}: preflight falló\n${pf.out}`);
      assert.match(pf.out, /PREFLIGHT: OK/);
    }
    { // Fase 3: el KN5 real sale sin nodos repetidos; la malla física conserva su nombre (clave de superficie)
      const f = path.join(dir, 'exp3.kn5'); fs.writeFileSync(f, Buffer.from(r.k3, 'base64'));
      const pf = preflight(f);
      assert.equal(pf.code, 0, `exp3: preflight falló\n${pf.out}`);
      assert.doesNotMatch(pf.out, /nodo duplicado/, pf.out);
      const txt = Buffer.from(r.k3, 'base64').toString('latin1');
      for (const nom of ['SIDEVIS_L_3', 'SIDEVIS_L_3__2', '1GRASS']) assert.ok(txt.includes(nom), `falta el nodo ${nom}`);
    }
  } finally { await browser.close(); srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

// 15/12 (exportación no determinista, OPTIMIZACION_EXPORTACION §9–10): buildKN5 no deja nada cambiado para la exportación
// siguiente. Antes (1) escribía las normales promediadas de las uniones en m.n de R.meshes y el OBJ del paquete RBR de la
// exportación siguiente (que va ANTES del KN5) salía con ellas; (2) pisaba los canales de DETAIL.terrain() con la foto de
// cuneta y desde la 2.ª exportación rs_N.dds del RBR (y la vista 3D) usaban esa foto. Se exporta dos veces el mismo resultado.
test('buildKN5 no cambia R.meshes ni DETAIL.terrain(): OBJ y KN5 iguales export tras export', { skip: sinNavegador, timeout: 240000 }, async () => {
  const srv = await servidor(), browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage(); const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.goto(`http://127.0.0.1:${srv.address().port}/index.html`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => typeof DET_CUNETA_CV !== 'undefined' && DET_CUNETA_CV, null, { timeout: 60000 }).catch(() => {});
    await page.evaluate(code => { (0, eval)(code); }, fuente('kn5MeshFinite') + '\n' + fuente('kn5NodeNames') + '\n' + fuente('buildKN5'));
    const r = await page.evaluate(async () => {
      const cv = col => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = col; x.fillRect(0, 0, 256, 256); x.fillStyle = '#345'; x.fillRect(30, 20, 60, 90); return c; };
      // dos mallas de suelo con un borde común y distinta pendiente: la unión lleva normales promediadas
      const plano = (name, mat, pts) => ({ name, mat, v: pts, f: [[0, 1, 2], [0, 2, 3]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]] });
      const A = plano('1ZZSUELO', 'zz_s1', [[0, 0, 0], [4, 0, 0], [4, 4, 0], [0, 4, 0]]), B = plano('2ZZSUELO', 'zz_s2', [[4, 0, 0], [8, 0, 1.2], [8, 4, 1.2], [4, 4, 0]]);
      const C = plano('3LOOSE', 'loose', [[0, 8, 0], [4, 8, 0], [4, 12, 0], [0, 12, 0]]); // material con multicapa (ml_t_*: DETAIL.terrain)
      TEX.zz_s1 = cv('rgb(120,90,60)'); TEX.zz_s2 = cv('rgb(90,110,70)'); const sinLoose = !TEX.loose; if (sinLoose) TEX.loose = cv('rgb(140,120,100)');
      const R = { meshes: [A, B, C], spawnList: [], res: null };
      const T = DETAIL.terrain(), canales = () => ['R', 'G', 'B', 'A', 'nm'].map(k => T[k]);
      const antesCanales = canales(), conMulticapa = !!(DETAIL.of('loose') && DETAIL.of('loose').chan), fotoCuneta = EXPORT_MATERIAL_MODE === 'photo' && !!DET_CUNETA_CV;
      const obj0 = Core.toOBJ(R.meshes, 'track.mtl');
      const run = async () => new Uint8Array(await (await buildKN5(R, 'zz', false, { profile: false, noEmpties: true })).arrayBuffer());
      const k1 = await run(), obj1 = Core.toOBJ(R.meshes, 'track.mtl'), nTras = R.meshes.map(m => 'n' in m), mismosCanales = canales().every((c, i) => c === antesCanales[i]);
      const k2 = await run(), obj2 = Core.toOBJ(R.meshes, 'track.mtl');
      const igual = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
      delete TEX.zz_s1; delete TEX.zz_s2; if (sinLoose) delete TEX.loose;
      return { kn5Igual: igual(k1, k2), bytes: k1.length, obj01: obj0 === obj1, obj12: obj1 === obj2, nTras, mismosCanales, conMulticapa, fotoCuneta };
    });
    assert.deepEqual(errores, [], 'errores de página');
    assert.ok(r.bytes > 1000, 'se armó el KN5');
    assert.deepEqual(r.nTras, [false, false, false], 'buildKN5 dejó normales (m.n) en R.meshes');
    assert.ok(r.obj01 && r.obj12, 'el OBJ (paquete RBR) cambia después de armar el KN5');
    assert.ok(r.kn5Igual, 'dos KN5 seguidos del mismo resultado son distintos');
    assert.ok(r.conMulticapa, 'el ensayo necesita un material con multicapa (loose)');
    assert.ok(r.mismosCanales, 'buildKN5 cambió los canales de DETAIL.terrain() (rs_N.dds del RBR y la vista 3D de la exportación siguiente)');
    console.log(`# foto de cuneta en el KN5: ${r.fotoCuneta ? 'sí (caso que pisaba la caché)' : 'no'}`);
  } finally { await browser.close(); srv.close(); }
});
