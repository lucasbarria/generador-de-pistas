// M3-FX (15/12/2026), regla dura: con los efectos apagados el KN5 de una pista con barro queda igual que en 81b1552 salvo
// mud_nm.dds (P1), y una pista sin barro queda idéntica. En Chrome headless (Playwright + index.html compilado con este código):
// buildKN5 real con el normalOf de ahora y con el de 81b1552 (tests/fixtures/m3fx_normalOf_81b1552.txt, puesto en su caché).
// Los efectos de agua (P2–P4) no entran al KN5: van en extension/ (tests/efectos_agua.test.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
let chromium = null;
try { chromium = require('playwright').chromium; } catch (e) {
  try { chromium = require(path.join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), 'playwright')).chromium; } catch (e2) { chromium = null; }
}
const CHROME = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => fs.existsSync(p));
const idx = path.join(ROOT, 'index.html');
const sinNavegador = !chromium || !CHROME ? 'sin Playwright/Chrome: KN5 headless salteado'
  : !fs.existsSync(idx) || !fs.readFileSync(idx, 'latin1').includes('barroNormalData') ? 'index.html sin compilar con M3-FX (correr python3 build.py): salteado' : false;
const viejo = fs.readFileSync(path.join(__dirname, 'fixtures', 'm3fx_normalOf_81b1552.txt'), 'utf8').trim()
  .replace('const NMAP = {}; const normalOf = m => {', 'window.__normalOf81b = (NMAP => m => {').replace(/; };$/, '; })({});');
function servidor() {
  return new Promise(res => {
    const s = http.createServer((q, r) => {
      const f = path.join(ROOT, path.normalize(decodeURIComponent(q.url.split('?')[0])).replace(/^([.][.][\\/])+/, ''));
      if (!f.startsWith(ROOT)) { r.writeHead(403); r.end(); return; }
      fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); } else r.end(b); });
    }).listen(0, '127.0.0.1', () => res(s));
  });
}

test('KN5: con barro solo cambia mud_nm.dds respecto de 81b1552; sin barro, byte a byte igual', { skip: sinNavegador, timeout: 300000 }, async () => {
  const srv = await servidor(), browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage(); const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.goto(`http://127.0.0.1:${srv.address().port}/index.html`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => typeof PISOS_CV !== 'undefined' && !!PISOS_CV.tierra, null, { timeout: 60000 });
    await page.evaluate(code => { (0, eval)(code); }, viejo);
    const r = await page.evaluate(async () => {
      const q = (name, mat, o) => ({ name, mat, v: [[o, 0, 0], [o + 4, 0, 0], [o + 4, 4, 0], [o, 4, 0]], f: [[0, 1, 2], [0, 2, 3]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]] });
      const leer = async b => { const u = new Uint8Array(await b.arrayBuffer()), dv = new DataView(u.buffer); let p = 6; const ver = dv.getInt32(p, true); p += 4; if (ver > 5) p += 4;
        const nt = dv.getInt32(p, true); p += 4; const tex = {};
        for (let i = 0; i < nt; i++) { p += 4; const ln = dv.getInt32(p, true); p += 4; const nm = new TextDecoder().decode(u.slice(p, p + ln)); p += ln; const sz = dv.getInt32(p, true); p += 4;
          const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', u.slice(p, p + sz)))].map(x => x.toString(16).padStart(2, '0')).join(''); tex[nm] = h; p += sz; }
        const resto = [...new Uint8Array(await crypto.subtle.digest('SHA-256', u.slice(p)))].map(x => x.toString(16).padStart(2, '0')).join('');
        return { tex, resto, bytes: u.length }; };
      const kn5 = async (R, conViejo) => { const K = 'mud|' + tierraHum(); delete NMAP[K]; if (conViejo) NMAP[K] = window.__normalOf81b('mud');
        try { return await leer(await buildKN5(R, 'zz', false, { profile: false, noEmpties: true })); } finally { delete NMAP[K]; } };
      const cv = (col, n) => { const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'); x.fillStyle = col; x.fillRect(0, 0, n, n); for (let k = 0; k < 30; k++) { x.fillStyle = `rgba(${(k * 53) % 255},${(k * 97) % 255},${(k * 29) % 255},0.5)`; x.fillRect((k * 37) % n, (k * 61) % n, 9, 7); } return c; };
      for (const [m, col] of [['road', 'rgb(120,110,95)'], ['gravel', 'rgb(130,120,100)'], ['mud', 'rgb(80,64,50)']]) if (!TEX[m]) TEX[m] = cv(col, 128); // sin generar no hay texturas de pista: lienzos fijos (iguales en las dos corridas)
      const conBarro = { meshes: [q('1ROAD', 'road', 0), q('2MUD', 'mud', 5), q('3GRAVEL', 'gravel', 10)], spawnList: [], res: null };
      const sinBarro = { meshes: [q('1ROAD', 'road', 0), q('3GRAVEL', 'gravel', 10)], spawnList: [], res: null };
      return { cb: [await kn5(conBarro, false), await kn5(conBarro, true)], sb: [await kn5(sinBarro, false), await kn5(sinBarro, true)], alt: !!(surfGenCanvas('mud') && surfGenCanvas('mud').__alt) };
    });
    assert.deepEqual(errores, [], 'errores de página');
    assert.ok(r.alt, 'el barro tiene su altura (P1 activo)');
    const [nuevo, antes] = r.cb, nombres = Object.keys(antes.tex);
    assert.deepEqual(Object.keys(nuevo.tex), nombres, 'mismas texturas en el mismo orden');
    assert.ok(nombres.includes('mud_nm.dds'), `el KN5 con barro lleva mud_nm.dds (${nombres.join(', ')})`);
    for (const n of nombres) if (n !== 'mud_nm.dds') assert.equal(nuevo.tex[n], antes.tex[n], `textura ${n} igual`);
    assert.notEqual(nuevo.tex['mud_nm.dds'], antes.tex['mud_nm.dds'], 'el normal del barro cambió (P1)');
    assert.equal(nuevo.resto, antes.resto, 'materiales, nodos y mallas idénticos');
    assert.deepEqual(r.sb[0], r.sb[1], 'sin barro: KN5 idéntico');
    console.log(`# KN5 con barro ${nuevo.bytes} B: ${nombres.length} texturas, solo mud_nm.dds distinta; sin barro idéntico (${r.sb[0].bytes} B)`);
  } finally { await browser.close(); srv.close(); }
});
