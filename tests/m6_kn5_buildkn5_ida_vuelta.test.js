// M6-A: ida y vuelta KN5 → lector (src/kn5_lector.js) → ESCRITOR REAL del generador (buildKN5 de src/app.js) → KN5,
// en Chrome headless sobre index.html (mismo método que tests/kn5_export_preflight.test.js). Mide qué conserva y qué pierde
// el camino «regenerar con buildKN5» para decidir la arquitectura de exportación de M6 (docs/m6/ARQUITECTURA.md):
//   se conserva: geometría (triángulos por material), UV, nombres de malla (salvo partición de mallas físicas grandes),
//                puntos AC_* (posición y dirección), material asignado a cada malla;
//   se pierde:   jerarquía (queda aplanada), mallas con huesos, normales/tangentes originales (se recalculan), shaders,
//                propiedades y texturas originales (buildKN5 las arma con el catálogo del generador).
// Sin Playwright/Chrome/index.html el test se saltea con aviso.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');
const L = require('../src/kn5_lector.js');

const ROOT = path.join(__dirname, '..');
const FX = path.join(__dirname, 'fixtures', 'm6');
const src = fs.readFileSync(path.join(ROOT, 'src/app.js'), 'utf8');
function fuente(nombre) {
  const m = new RegExp('^(async )?function ' + nombre + '\\(', 'm').exec(src); assert.ok(m, 'falta ' + nombre);
  const fin = src.indexOf('\n}\n', m.index); return src.slice(m.index, fin + 2);
}
let chromium = null;
try { chromium = require('playwright').chromium; } catch (e) {
  try { chromium = require(path.join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), 'playwright')).chromium; } catch (e2) { chromium = null; }
}
const CHROME = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => fs.existsSync(p));
const sinNavegador = !chromium || !CHROME || !fs.existsSync(path.join(ROOT, 'index.html')) ? 'sin Playwright/Chrome/index.html: ida y vuelta con buildKN5 salteada' : false;

function servidor() {
  return new Promise(res => {
    const s = http.createServer((q, r) => {
      const f = path.join(ROOT, path.normalize(decodeURIComponent(q.url.split('?')[0])).replace(/^([.][.][\\/])+/, ''));
      if (!f.startsWith(ROOT)) { r.writeHead(403); r.end(); return; }
      fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); } else r.end(b); });
    }).listen(0, '127.0.0.1', () => res(s));
  });
}
// triángulos por material como multiconjunto de posiciones de mundo (redondeadas a 1 mm; orden de vértices canónico:
// buildKN5 puede invertir el sentido de una cara para alinearla con su normal)
function triangulosPorMaterial(M, prefijo) {
  const out = new Map();
  for (const n of M.mallas) {
    if (n.clase !== 2) continue;
    const g = L.mallaGeometria(M, n), mat = (M.materiales[n.material] || {}).nombre, k = (prefijo || '') + mat;
    const key = i => { const p = L.punto(n.mundo, g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]); return p.map(x => Math.round(x * 1000)).join(','); };
    const lista = out.get(k) || out.set(k, []).get(k);
    for (let t = 0; t < g.idx.length; t += 3) lista.push([key(g.idx[t]), key(g.idx[t + 1]), key(g.idx[t + 2])].sort().join('|'));
  }
  for (const v of out.values()) v.sort();
  return out;
}

test('M6-A: KN5 → lector → buildKN5 real → KN5: conserva geometría, UV y puntos AC; documenta lo que pierde', { skip: sinNavegador, timeout: 300000 }, async () => {
  const fixtures = ['f02_carretera_terreno.kn5', 'f05_objetos_vegetacion.kn5', 'f09_geometria_compleja.kn5'];
  const srv = await servidor(), browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  let res;
  try {
    const page = await browser.newPage(); const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.goto(`http://127.0.0.1:${srv.address().port}/index.html`, { waitUntil: 'load', timeout: 180000 });
    await page.evaluate(code => { (0, eval)(code); }, fs.readFileSync(path.join(ROOT, 'src/kn5_lector.js'), 'utf8') + '\n' + fuente('kn5MeshFinite') + '\n' + fuente('kn5NodeNames') + '\n' + fuente('buildKN5'));
    res = await page.evaluate(async (lista) => {
      const b64d = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
      const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
      const cv = () => { const c = document.createElement('canvas'); c.width = c.height = 16; const x = c.getContext('2d'); x.fillStyle = 'rgb(100,100,100)'; x.fillRect(0, 0, 16, 16); return c; };
      // LAT-D T3 une mallas del mismo material al exportar (los triángulos no cambian, los nombres sí): acá se comparan mallas por nombre
      if (typeof S !== 'undefined' && S) S.fusionKN5 = false;
      const out = {};
      for (const [nombre, datos] of lista) {
        const M = KN5LECTOR.leer(b64d(datos)), P = KN5LECTOR.mallasParaGenerador(M);
        // Los materiales importados se renombran con prefijo m6_: un nombre del catálogo del generador (road, grass, tree…)
        // haría que buildKN5 le aplique SUS shaders y texturas (ver docs/m6/ARQUITECTURA.md, «colisión de nombres»).
        for (const m of P.mallas) m.mat = 'm6_' + m.mat;
        const mats = [...new Set(P.mallas.map(m => m.mat))]; for (const m of mats) TEX[m] = cv();
        const k = await buildKN5({ meshes: P.mallas, spawnList: P.vacios, res: null }, nombre.replace('.kn5', ''), false, { profile: false });
        for (const m of mats) delete TEX[m];
        out[nombre] = { kn5: b64(new Uint8Array(await k.arrayBuffer())), omitidas: P.omitidas, vacios: P.vacios.length };
      }
      return out;
    }, fixtures.map(f => [f, fs.readFileSync(path.join(FX, f)).toString('base64')]));
    assert.deepEqual(errores, [], 'errores de página');
  } finally { await browser.close(); srv.close(); }

  const resumen = [];
  for (const f of fixtures) {
    const A = L.leer(new Uint8Array(fs.readFileSync(path.join(FX, f)))), B = L.leer(new Uint8Array(Buffer.from(res[f].kn5, 'base64')));
    assert.ok(B.avisos.every(a => a.tipo !== 'textura faltante' && a.tipo !== 'índice fuera de rango'), JSON.stringify(B.avisos));
    // geometría: mismos triángulos por material (salvo las mallas con huesos, que el generador no representa)
    const tA = triangulosPorMaterial(A, 'm6_'), tB = triangulosPorMaterial(B);
    assert.deepEqual([...tB.keys()].sort(), [...tA.keys()].sort(), `${f}: materiales`);
    for (const [k, v] of tA) assert.deepEqual(tB.get(k), v, `${f}: triángulos del material ${k}`);
    // UV: mismo conjunto de (posición, UV) por malla visible con el mismo nombre (las mallas físicas grandes se parten y renombran)
    let uvOk = 0;
    for (const a of A.mallas.filter(n => n.clase === 2)) {
      const b = B.mallas.find(n => n.nombre === a.nombre); if (!b) continue;
      const ga = L.mallaGeometria(A, a), gb = L.mallaGeometria(B, b), clave = (g, M, n, i) => L.punto(n.mundo, g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]).concat([g.uv[i * 2], g.uv[i * 2 + 1]]).map(x => Math.round(x * 1000)).join(',');
      const sa = new Set(); for (let i = 0; i < a.nv; i++) sa.add(clave(ga, A, a, i));
      for (let i = 0; i < b.nv; i++) assert.ok(sa.has(clave(gb, B, b, i)), `${f}: ${a.nombre} vértice ${i} con otra posición/UV`);
      uvOk++;
    }
    assert.ok(uvOk > 0, `${f}: ninguna malla conservó el nombre`);
    // puntos AC: posición y dirección
    for (const a of A.nodos.filter(n => n.clase === 1 && /^AC_/.test(n.nombre))) {
      const b = B.nodos.find(n => n.nombre === a.nombre); assert.ok(b, `${f}: falta ${a.nombre}`);
      for (const i of [8, 10, 12, 13, 14]) assert.ok(Math.abs(a.mundo[i] - b.mundo[i]) < 1e-4, `${f}: ${a.nombre}[${i}] ${a.mundo[i]} ≠ ${b.mundo[i]}`);
    }
    // pérdidas conocidas (si alguna deja de cumplirse, actualizar docs/m6/MATRIZ_RECUPERABILIDAD.md)
    const basesA = A.nodos.filter(n => n.clase === 1 && n !== A.raiz && !/^AC_/.test(n.nombre)).length, basesB = B.nodos.filter(n => n.clase === 1 && n !== B.raiz && !/^AC_/.test(n.nombre)).length;
    assert.equal(basesB, 0, `${f}: buildKN5 escribe una jerarquía plana`);
    assert.equal(B.mallas.filter(n => n.clase === 3).length, 0);
    const texIguales = A.texturas.filter(t => B.texturas.some(u => u.longitud === t.longitud && Buffer.compare(Buffer.from(L.textura(A, t)), Buffer.from(L.textura(B, u))) === 0)).length;
    resumen.push(`${f}: ${A.mallas.length}→${B.mallas.length} mallas, jerarquía ${basesA}→${basesB} grupos, omitidas ${res[f].omitidas.length} (huesos), texturas originales conservadas ${texIguales}/${A.texturas.length}, shaders ${[...new Set(A.materiales.map(m => m.shader))].join('/')} → ${[...new Set(B.materiales.map(m => m.shader))].join('/')}`);
  }
  assert.equal(res['f05_objetos_vegetacion.kn5'].omitidas.length, 1, 'f05: la bandera con huesos se omite');
  for (const r of resumen) console.log('# ' + r);
});
