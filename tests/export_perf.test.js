// Optimización de la exportación (14/12/2026, docs/auditorias/OPTIMIZACION_EXPORTACION_2026_12_14.md).
// La ruta optimizada (dxt1Encode/dxt5Encode/mipmaps sin arreglos por píxel) tiene que dar EXACTAMENTE los mismos bytes que la
// ruta original (dxt1EncodeRef/dxt5EncodeRef y los bucles de antes, que siguen en app.js detrás de EXPORT_PERF.original).
// 1) En Node: codificadores y canvasToDDS/rgbaToDDS extraídos de src/app.js, con imágenes aleatorias, de textura, bordes raros y un
//    «alfabeto» {0, 85, 170, 255} que produce empates exactos de distancia (si el desempate cambia, el test falla: probado a mano).
// 2) En Chrome headless (si hay Playwright + index.html compilado): buildKN5 real con texturas de lienzo y con alfa, KN5 entero
//    por la ruta original y por la optimizada → mismo SHA-256.
// 3) El reloj por etapa (EXPORTKIT.createStageClock) acumula y ordena sin tocar nada más.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'src/app.js'), 'utf8');
const pick = name => { const i = src.search(new RegExp('^(async )?function ' + name + '\\(', 'm')); assert.ok(i >= 0, 'falta ' + name); let d = 0; for (let k = src.indexOf('{', i); k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}') { d--; if (!d) return src.slice(i, k + 1); } } };
const dxtRefSrc = /^const dxtRef = .*$/m.exec(src); assert.ok(dxtRefSrc, 'falta dxtRef');
const NOMBRES = ['dxt1Encode', 'dxt1EncodeRef', 'dxt5Encode', 'dxt5EncodeRef', 'bleedRGB', 'rgbaToDDS', 'canvasToDDS'];
const H = new Function('EXPORT_PERF', 'SOIL_GAIN', [dxtRefSrc[0], ...NOMBRES.map(pick), 'return {' + NOMBRES.join(',') + '};'].join('\n'));
const PERF = { original: false, t() { return 0; }, add() { } };
const K = H(PERF, 1); // SOIL_GAIN solo se usa con soilContrast (no se prueba acá: depende de los perfiles de render)
const conRuta = (original, fn) => { PERF.original = original; try { return fn(); } finally { PERF.original = false; } };

// generador determinista (mulberry32)
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
function imagen(w, h, tipo, seed) {
  const r = rng(seed), d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4;
    if (tipo === 'ruido') { d[i] = r() * 256; d[i + 1] = r() * 256; d[i + 2] = r() * 256; d[i + 3] = r() * 256; }
    else if (tipo === 'textura') { const b = 110 + 60 * Math.sin(x * 0.31 + y * 0.17) + 25 * r(); d[i] = b; d[i + 1] = b * 0.85; d[i + 2] = b * 0.6; d[i + 3] = x % 13 < 3 ? 0 : 255; }
    else if (tipo === 'alfabeto') { const A = [0, 85, 170, 255]; for (let c = 0; c < 4; c++) d[i + c] = A[(r() * 4) | 0]; } // genera empates exactos en la paleta (desempate del índice 3)
    else if (tipo === 'plano') { d[i] = 128; d[i + 1] = 64; d[i + 2] = 200; d[i + 3] = 255; } // bloques de un color (c0 == c1)
    else { const v = (x >> 2) % 2 ? 255 : 0; d[i] = v; d[i + 1] = 255 - v; d[i + 2] = v; d[i + 3] = (x + y) % 2 ? 0 : 255; } } // tablero: empates en la paleta
  return d;
}
const TAM = [[1, 1], [3, 5], [4, 4], [6, 10], [16, 8], [33, 17], [64, 64], [128, 32]];
const TIPOS = ['ruido', 'textura', 'plano', 'tablero', 'alfabeto'];
const sha = u8 => crypto.createHash('sha256').update(u8).digest('hex');

test('dxt1Encode y dxt5Encode optimizados = versiones de referencia, byte a byte', () => {
  let n = 0;
  for (const [w, h] of TAM) for (const tipo of TIPOS) {
    const img = imagen(w, h, tipo, w * 131 + h);
    assert.deepEqual(K.dxt1Encode(img, w, h), K.dxt1EncodeRef(img, w, h), `DXT1 ${tipo} ${w}x${h}`);
    assert.deepEqual(K.dxt5Encode(img, w, h), K.dxt5EncodeRef(img, w, h), `DXT5 ${tipo} ${w}x${h}`);
    n += 2;
  }
  // alfa constante en 255 y en 0 (las dos ramas del ajuste a0 == a1)
  for (const a of [0, 255, 17]) { const img = imagen(16, 16, 'ruido', a); for (let i = 3; i < img.length; i += 4) img[i] = a; assert.deepEqual(K.dxt5Encode(img, 16, 16), K.dxt5EncodeRef(img, 16, 16), `alfa ${a}`); n++; }
  assert.ok(n > 60);
});

test('canvasToDDS (DXT1 y BGRA32, con y sin grado) y rgbaToDDS (DXT1/DXT5): ruta optimizada = ruta original', () => {
  for (const [w, h] of [[64, 64], [128, 32], [33, 17], [256, 256]]) for (const tipo of TIPOS) {
    const raw = imagen(w, h, tipo, w + h * 7);
    for (const dxt of [true, false]) for (const grade of [null, [0.8, 0.79, 0.72]]) {
      const cv = { width: w, height: h, __raw: raw };
      const a = conRuta(true, () => K.canvasToDDS(cv, grade, dxt, false)), b = conRuta(false, () => K.canvasToDDS(cv, grade, dxt, false));
      assert.equal(sha(b), sha(a), `canvasToDDS ${tipo} ${w}x${h} dxt=${dxt} grado=${!!grade}`);
    }
    if ((w & (w - 1)) === 0 && (h & (h - 1)) === 0) for (const five of [false, true]) {
      const a = conRuta(true, () => K.rgbaToDDS(new Uint8ClampedArray(raw), w, h, five)), b = conRuta(false, () => K.rgbaToDDS(new Uint8ClampedArray(raw), w, h, five));
      assert.equal(sha(b), sha(a), `rgbaToDDS ${tipo} ${w}x${h} DXT${five ? 5 : 1}`);
    }
  }
});

test('la ruta optimizada es más rápida que la original (DXT5 1024×1024 con mipmaps)', () => {
  const raw = imagen(1024, 1024, 'textura', 3);
  const medir = original => { const t = process.hrtime.bigint(); const out = conRuta(original, () => K.rgbaToDDS(new Uint8ClampedArray(raw), 1024, 1024, true)); return [Number(process.hrtime.bigint() - t) / 1e6, out]; };
  const [tO, a] = medir(true), [tN, b] = medir(false);
  assert.equal(sha(b), sha(a));
  console.log(`# rgbaToDDS DXT5 1024²: original ${tO.toFixed(0)} ms → optimizada ${tN.toFixed(0)} ms (×${(tO / tN).toFixed(1)})`);
  assert.ok(tN < tO, `la optimizada (${tN} ms) no es más rápida que la original (${tO} ms)`);
});

test('reloj por etapa: acumula por clave, cuenta llamadas y ordena por tiempo', () => {
  const EK = require('../src/exportkit.js');
  let t = 1000; const c = EK.createStageClock(() => t);
  t += 50; c.add('KN5 (armar)', 40); c.add('KN5 (armar)', 10); c.since('ZIP: cerrar', 1040); t += 50;
  const r = c.report();
  assert.equal(r.totalMs, 100);
  assert.deepEqual(r.stages.map(s => [s.etapa, s.ms, s.n, s.pct]), [['KN5 (armar)', 50, 2, 50], ['ZIP: cerrar', 10, 1, 10]]);
  assert.match(c.text(), /total 0\.1 s/);
});

// ---------- KN5 entero en Chrome headless: ruta original vs optimizada ----------
let chromium = null;
try { chromium = require('playwright').chromium; } catch (e) {
  try { chromium = require(path.join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), 'playwright')).chromium; } catch (e2) { chromium = null; }
}
const CHROME = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => fs.existsSync(p));
const idx = path.join(ROOT, 'index.html');
const sinNavegador = !chromium || !CHROME ? 'sin Playwright/Chrome: KN5 headless salteado'
  : !fs.existsSync(idx) || !fs.readFileSync(idx, 'latin1').includes('EXPORT_PERF') ? 'index.html sin compilar con EXPORT_PERF (correr python3 build.py): KN5 headless salteado' : false;
function servidor() {
  return new Promise(res => {
    const s = http.createServer((q, r) => {
      const f = path.join(ROOT, path.normalize(decodeURIComponent(q.url.split('?')[0])).replace(/^([.][.][\\/])+/, ''));
      if (!f.startsWith(ROOT)) { r.writeHead(403); r.end(); return; }
      fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); } else r.end(b); });
    }).listen(0, '127.0.0.1', () => res(s));
  });
}

test('KN5 real (buildKN5): la ruta optimizada sale byte a byte igual que la original', { skip: sinNavegador, timeout: 240000 }, async () => {
  const srv = await servidor(), browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage(); const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.goto(`http://127.0.0.1:${srv.address().port}/index.html`, { waitUntil: 'load', timeout: 180000 });
    // funciones del src ACTUAL (por si index.html quedó atrás); EXPORT_PERF y dxtRef vienen del index.html compilado
    await page.evaluate(code => { (0, eval)(code); }, ['dxt1Encode', 'dxt5Encode', 'dxt1EncodeRef', 'dxt5EncodeRef', 'rgbaToDDS', 'canvasToDDS', 'ddsInfo', 'ddsFijoDxt', 'kn5MeshFinite', 'kn5NodeNames', 'partVisMesh', 'kn5MatTexData', 'buildKN5'].map(pick).join('\n'));
    const r = await page.evaluate(async () => {
      const cv = (col, n) => { const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'); x.fillStyle = col; x.fillRect(0, 0, n, n);
        for (let k = 0; k < 40; k++) { x.fillStyle = `rgba(${(k * 53) % 255},${(k * 97) % 255},${(k * 29) % 255},${(k % 5) / 4})`; x.fillRect((k * 37) % n, (k * 61) % n, 7 + k % 23, 5 + k % 17); } return c; };
      const q = (name, mat, o) => ({ name, mat, v: [[o, 0, 0], [o + 1, 0, 0], [o + 1, 1, 0], [o, 1, 0]], f: [[0, 1, 2], [0, 2, 3]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]] });
      TEX.zz_a = cv('rgb(120,90,60)', 256); TEX.zz_b = cv('rgb(40,140,70)', 128); TEX.zz_c = cv('rgb(200,200,190)', 64);
      TEX.zz_b.__dxt = true; // DXT1 con mipmaps (las otras dos van en BGRA32)
      const n = { ref1: 0, ref5: 0 }, r1 = dxt1EncodeRef, r5 = dxt5EncodeRef; // contar por qué ruta pasa cada corrida
      dxt1EncodeRef = (...a) => { n.ref1++; return r1(...a); }; dxt5EncodeRef = (...a) => { n.ref5++; return r5(...a); };
      const rc = document.createElement('canvas'); rc.width = rc.height = 128; const rx = rc.getContext('2d'); rx.fillStyle = 'rgba(90,70,50,0.5)'; rx.fillRect(10, 10, 90, 60);
      rc.__raw = rx.getImageData(0, 0, 128, 128).data; TEX.fade_rodada_zz = rc; RODADA_VAR.fade_rodada_zz = 1; // calco con alfa: rgbaToDDS DXT5
      const R = { meshes: [q('ZZA_1', 'zz_a', 0), q('ZZB_1', 'zz_b', 3), q('ZZC_1', 'zz_c', 6), q('ZZR_1', 'fade_rodada_zz', 9)], spawnList: [], res: null };
      const hex = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer()))].map(x => x.toString(16).padStart(2, '0')).join('');
      const run = async original => { EXPORT_PERF.original = original; n.ref1 = n.ref5 = 0; try { const b = await buildKN5(R, 'zz', false, { profile: false, noEmpties: true }); return { sha: await hex(b), bytes: b.size, ref1: n.ref1, ref5: n.ref5 }; } finally { EXPORT_PERF.original = false; } };
      const o1 = await run(true), n1 = await run(false), o2 = await run(true);
      dxt1EncodeRef = r1; dxt5EncodeRef = r5;
      delete TEX.zz_a; delete TEX.zz_b; delete TEX.zz_c; delete TEX.fade_rodada_zz; delete RODADA_VAR.fade_rodada_zz;
      return { o1, n1, o2 };
    });
    assert.deepEqual(errores, [], 'errores de página');
    assert.equal(r.o1.sha, r.o2.sha, 'la ruta original no es determinista: la comparación no vale');
    assert.ok(r.n1.bytes > 60000, `KN5 demasiado chico (${r.n1.bytes} B): las texturas no entraron`); // LAT-A T7: las BGRA32 de material ahora salen en DXT (antes > 100 000 B)
    assert.ok(r.o1.ref1 > 0 && r.o1.ref5 > 0, `la ruta original no pasó por los codificadores de referencia: ${JSON.stringify(r.o1)}`);
    assert.equal(r.n1.ref1 + r.n1.ref5, 0, 'la ruta optimizada usó los codificadores de referencia');
    assert.equal(r.n1.sha, r.o1.sha, 'el KN5 de la ruta optimizada difiere del original');
    console.log(`# KN5 sintético ${r.n1.bytes} B: sha256 ${r.n1.sha.slice(0, 16)}… igual en ruta original y optimizada`);
  } finally { await browser.close(); srv.close(); }
});
