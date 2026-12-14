// paintSideBands optimizada (14/12/2026, docs/auditorias/OPTIMIZACION_EXPORTACION_2026_12_14.md, sección 7) contra
// paintSideBandsRef (la versión anterior, sin cambios): las bandas sb_* y sus máscaras mk_* tienen que salir byte a byte iguales.
// Corre en Chrome headless (los lienzos y las fotos de la banda están en index.html); se saltea sin Playwright/Chrome o sin
// index.html compilado. Las dos funciones se toman del src/app.js ACTUAL (por si index.html quedó atrás).
// Caso chico sintético (sin generar una pista): un tramo de 100 m por lado a la resolución de la vista previa (128 × 1024), con
// los cuatro tipos de borde (A–D) y mezclas, cordón viejo y nuevo, cunetas a mano (barro, piedras, pasto, igual, tierra) y los
// modos de material «photo» y «full» (fórmulas distintas). Además, EXPORT_PERF.original = true tiene que usar la referencia.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'src/app.js'), 'utf8');
const pick = name => // desde la llave del cuerpo (el parámetro opt = {} también tiene llaves)
   { const i = src.search(new RegExp('^(async )?function\\*? ' + name + '\\(', 'm')); assert.ok(i >= 0, 'falta ' + name); let d = 0; for (let k = src.indexOf(') {', i) + 2; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}') { d--; if (!d) return src.slice(i, k + 1); } } };

let chromium = null;
try { chromium = require('playwright').chromium; } catch (e) {
  try { chromium = require(path.join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), 'playwright')).chromium; } catch (e2) { chromium = null; }
}
const CHROME = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => fs.existsSync(p));
const idx = path.join(ROOT, 'index.html');
const sinNavegador = !chromium || !CHROME ? 'sin Playwright/Chrome: bandas headless salteadas'
  : !fs.existsSync(idx) || !fs.readFileSync(idx, 'latin1').includes('function sbMeans') ? 'index.html sin compilar (correr python3 build.py): bandas headless salteadas' : false;
function servidor() {
  return new Promise(res => {
    const s = http.createServer((q, r) => {
      const f = path.join(ROOT, path.normalize(decodeURIComponent(q.url.split('?')[0])).replace(/^([.][.][\\/])+/, ''));
      if (!f.startsWith(ROOT)) { r.writeHead(403); r.end(); return; }
      fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); } else r.end(b); });
    }).listen(0, '127.0.0.1', () => res(s));
  });
}

test('paintSideBands optimizada = paintSideBandsRef byte a byte (bandas y máscaras, photo y full, cunetas a mano)', { skip: sinNavegador, timeout: 300000 }, async () => {
  const srv = await servidor(), browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage(); const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.goto(`http://127.0.0.1:${srv.address().port}/index.html`, { waitUntil: 'load', timeout: 180000 });
    await page.evaluate(code => { (0, eval)(code); }, ['paintSideBands', 'paintSideBandsG', 'paintSideBandsAsync', 'paintSideBandsRef'].map(pick).join('\n'));
    const r = await page.evaluate(async () => {
      const hex = async u8 => [...new Uint8Array(await crypto.subtle.digest('SHA-256', u8))].map(x => x.toString(16).padStart(2, '0')).join('');
      // tramo sintético: filas cada 2 m, perfiles de franjas que cambian con d, tipos de borde por tramos y mezclados
      const WS = [{ A: 1 }, { B: 1 }, { C: 1 }, { D: 1 }, { A: 0.3, B: 0.2, C: 0.3, D: 0.2 }], filas = sd => { const out = [];
        for (let d = 0; d <= 98; d += 2) { const k = 0.05 * Math.sin(d / 7 + sd); out.push({ d, arcK: [0, 0.42 + k, 0.84 + k, 1.1 + k, 1.35 + 2 * k, 2.1 + k], w: { A: 0, B: 0, C: 0, D: 0, ...WS[Math.floor(d / 21) % 5] }, old: Math.floor(d / 13) % 2 === 0 }); }
        return out; };
      const res = { sideBands: { L: filas(0), R: filas(1.3) }, SB: { W: 6.4, P: 100, M: 1.2 } }, names = ['sb_L_0', 'sb_R_0'];
      const pintar = async fn => { for (const n of names) { delete TEX[n]; delete TEX['mk_' + n]; } const np = await fn(res, null, { noPreview: true }); const h = [];
        for (const n of names) { const cv = TEX[n], mk = TEX['mk_' + n], im = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
          let v = 0; for (let i = 0; i < im.length; i += 4 * 97) v += Math.abs(im[i] - im[0]) + Math.abs(im[i + 1] - im[1]); // la banda no es lisa (el test no compara imágenes vacías)
          h.push({ n, wh: cv.width + 'x' + cv.height, img: await hex(im), mk: await hex(mk.__raw), mkImg: await hex(mk.getContext('2d').getImageData(0, 0, mk.width, mk.height).data), v }); }
        return { np, h }; };
      const edits0 = S.edits, modo0 = EXPORT_MATERIAL_MODE, casos = [];
      const cunetas = [{ kind: 'piso', d0: 0, d1: 30, side: 'both', road: 'MUD', cuneta: 'barro' }, { kind: 'piso', d0: 30, d1: 50, side: 'L', road: 'SNOW', cuneta: 'piedras' },
        { kind: 'piso', d0: 50, d1: 70, side: 'R', road: 'ICE', cuneta: 'pasto' }, { kind: 'piso', d0: 70, d1: 85, side: 'both', road: 'keep', cuneta: 'igual' }, { kind: 'piso', d0: 85, d1: 100, side: 'both', road: 'keep', cuneta: 'tierra' }];
      try {
        for (const modo of ['photo', 'full']) for (const ed of [[], cunetas]) {
          EXPORT_MATERIAL_MODE = modo; S.edits = ed;
          const ref = await pintar(paintSideBandsRef), nueva = await pintar(paintSideBands);
          // REN-05: la versión que cede al navegador (la que usa generar) pinta lo mismo y deja correr otras tareas en el medio
          let ticks = 0; const iv = setInterval(() => ticks++, 0); let asinc; try { asinc = await pintar(paintSideBandsAsync); } finally { clearInterval(iv); } asinc.ticks = ticks;
          let nRef = 0; const r0 = paintSideBandsRef; paintSideBandsRef = (...a) => { nRef++; return r0(...a); };
          EXPORT_PERF.original = true; let orig; try { orig = await pintar(paintSideBands); } finally { EXPORT_PERF.original = false; paintSideBandsRef = r0; }
          casos.push({ modo, cunetas: ed.length, ref, nueva, orig, nRef, asinc });
        }
      } finally { S.edits = edits0; EXPORT_MATERIAL_MODE = modo0; }
      return casos;
    });
    assert.deepEqual(errores, [], 'errores de página');
    assert.equal(r.length, 4);
    for (const c of r) {
      const caso = `${c.modo}, ${c.cunetas ? 'con' : 'sin'} cunetas a mano`;
      assert.equal(c.ref.np, 2, caso + ': la referencia no pintó las dos bandas'); assert.equal(c.nueva.np, 2, caso);
      for (const b of c.ref.h) { assert.equal(b.wh, '128x1024', caso); assert.ok(b.v > 1000, `${caso}: ${b.n} sale lisa (v=${b.v})`); }
      assert.deepEqual(c.nueva.h, c.ref.h, caso + ': la banda optimizada difiere de paintSideBandsRef');
      assert.equal(c.asinc.np, 2, caso); assert.deepEqual(c.asinc.h, c.ref.h, caso + ': paintSideBandsAsync difiere de paintSideBandsRef');
      assert.ok(c.asinc.ticks > 0, caso + ': paintSideBandsAsync no soltó el hilo (ningún temporizador corrió mientras pintaba)');
      assert.equal(c.nRef, 1, caso + ': EXPORT_PERF.original no pasó por paintSideBandsRef'); assert.deepEqual(c.orig.h, c.ref.h, caso);
    }
    // los casos no son iguales entre sí (si lo fueran, el test no estaría probando las ramas photo/full ni las cunetas)
    assert.equal(new Set(r.map(c => c.ref.h[0].img)).size, 4, 'los cuatro casos dieron la misma imagen');
    console.log(`# bandas sintéticas: ${r.length} casos × 2 bandas, imagen y máscara idénticas a paintSideBandsRef`);
  } finally { await browser.close(); srv.close(); }
});
