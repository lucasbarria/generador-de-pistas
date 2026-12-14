// FASE 3 · seguridad (docs/auditorias/FASE3_AUDITORIA_VISUAL_SEGURIDAD.md §4): SEG3-01/02/03 (escape del HTML que viene de
// archivos del usuario), SEG3-04 (GPX/KML válidos con «&» y «<» en el nombre), SEG3-05 (cartel con tipo desconocido),
// SEG3-06 (fetch con tiempo de espera) y SEG3-09 (promesas de la biblioteca con catch).
// Ejecuta el código real de src/app.js y src/objetos.js (extraído del fuente, sin DOM: lo que hace falta se inyecta).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const SRC = path.join(__dirname, '..', 'src');
const app = fs.readFileSync(path.join(SRC, 'app.js'), 'utf8');
const obj = fs.readFileSync(path.join(SRC, 'objetos.js'), 'utf8');

// función de primer nivel: `function nombre(` (o `async function`) hasta su `}` de cierre en la columna 0
function fn(src, nombre) {
  const m = new RegExp('^(async )?function ' + nombre + '\\(', 'm').exec(src); if (!m) throw new Error('no encuentro la función ' + nombre);
  const fin1 = src.indexOf('\n', m.index), l1 = src.slice(m.index, fin1);
  if ((l1.match(/{/g) || []).length === (l1.match(/}/g) || []).length) return l1;
  return src.slice(m.index, src.indexOf('\n}', m.index) + 2);
}
// objeto o constante de primer nivel: `const NOMBRE = {` hasta `\n};`
function bloque(src, inicio) { const i = src.indexOf(inicio); if (i < 0) throw new Error('no encuentro ' + inicio); return src.slice(i, src.indexOf('\n};', i) + 3); }
const linea = (src, inicio) => { const i = src.indexOf(inicio); if (i < 0) throw new Error('no encuentro ' + inicio); return src.slice(i, src.indexOf('\n', i)); };

const XSS = '<img src=x onerror=alert(1)>';
const HELP = fn(app, 'escHtml') + '\n' + fn(app, 'urlSegura') + '\n' + fn(app, 'matlibSanearManifiesto') + '\n' + fn(app, 'libInfoLista') + '\n';

test('SEG3-01: el manifiesto de un ZIP de biblioteca se sanea (clave, URL solo http/https, tamaño numérico)', () => {
  const { sanear } = new Function(HELP + 'return { sanear: matlibSanearManifiesto };')();
  const man = { version: 1, materiales: [
    { key: 'malo', name: XSS, url: 'javascript:alert(1)', cat: 'camino', sizeM: 1, license: '<b>x</b>' },
    { key: '../../x', name: 'clave rara', url: 'https://ok', cat: 'camino', sizeM: 1 },
    { key: 'raro', name: 'tamaño texto', url: 'data:text/html,hola', cat: 'otra', sizeM: 'grande' },
    { key: 'bien', name: 'Ripio', url: 'https://polyhaven.com/a/gravel', cat: 'camino', sizeM: 2.5, license: 'CC0' },
    null, 'texto',
  ] };
  const out = sanear(man);
  assert.deepEqual(out.map(m => m.key), ['malo', 'raro', 'bien']);
  assert.equal(out[0].url, '', 'javascript: no se guarda');
  assert.equal(out[1].url, '', 'data: no se guarda');
  assert.equal(out[1].sizeM, 2, 'un tamaño que no es número queda en 2 m (no rompe el panel)');
  assert.equal(out[1].cat, 'entorno');
  assert.equal(out[2].url, 'https://polyhaven.com/a/gravel');
  assert.deepEqual(sanear({ materiales: 'no es lista' }), []);
  assert.deepEqual(sanear(null), []);
});

test('SEG3-01: el panel de la biblioteca escapa nombre y licencia y no arma enlaces javascript: (también con registros viejos sin sanear)', () => {
  const { lista } = new Function(HELP + 'return { lista: libInfoLista };')();
  const viejos = [ // como quedaron guardados en IndexedDB antes del arreglo
    { key: 'malo', name: XSS, url: 'javascript:alert(1)', cat: 'camino', sizeM: 1, license: '<script>alert(2)</script>' },
    { key: 'feo', name: 'x', url: '" onmouseover="alert(3)', cat: 'camino', sizeM: '3', license: '' },
    { key: 'bien', name: 'Ripio & tierra', url: 'https://polyhaven.com/a/gravel', cat: 'camino', sizeM: 2.5, license: 'CC0' },
  ];
  const html = lista(viejos, 'camino');
  assert.ok(!html.includes('<img'), html);
  assert.ok(!html.includes('<script'), html);
  assert.ok(!/javascript:/i.test(html), html);
  assert.ok(!html.includes('onmouseover="'), html);
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'), 'el nombre se ve como texto');
  assert.ok(html.includes('<a href="https://polyhaven.com/a/gravel" target="_blank" rel="noopener">Ripio &amp; tierra</a>'));
  assert.ok(html.includes('(3.0 m, )'), 'un tamaño guardado como texto no rompe toFixed');
});

test('SEG3-01: importZip guarda solo lo saneado (ZIP con nombre y enlace maliciosos)', async () => {
  const puestos = [];
  const fakeZip = files => ({ file: n => n in files ? { async: async () => files[n] } : null });
  const files = { 'biblioteca.json': JSON.stringify({ version: 1, materiales: [{ key: 'malo', name: XSS, url: 'javascript:alert(1)', cat: 'camino', sizeM: 1, license: '', extra: '<x>' }, { key: '../fuera', name: 'x' }] }), 'malo_diff.jpg': 'BLOB' };
  const { MATLIB } = new Function('JSZip', 'LOCAL', HELP + bloque(app, 'const MATLIB = {') + '\nreturn { MATLIB };')(
    { loadAsync: async () => fakeZip(files) }, { put: async (st, k, v) => { puestos.push([st, k, v]); } });
  const n = await MATLIB.importZip({});
  assert.equal(n, 1);
  assert.equal(puestos.length, 1);
  const [st, k, v] = puestos[0];
  assert.equal(st, 'mats'); assert.equal(k, 'malo');
  assert.equal(v.url, ''); assert.equal(v.extra, undefined, 'no se guardan campos que no conoce');
  assert.equal(v.diff, 'BLOB');
  await assert.rejects(new Function('JSZip', 'LOCAL', HELP + bloque(app, 'const MATLIB = {') + '\nreturn MATLIB;')({ loadAsync: async () => fakeZip({}) }, {}).importZip({}), /biblioteca\.json/);
});

test('SEG3-02/03: nombres de archivo con comillas y «<» se muestran como texto (pack de texturas y fotos de referencia)', () => {
  const { pack, ref } = new Function(fn(app, 'escHtml') + fn(app, 'packItemHtml') + fn(app, 'refThumbHtml') + 'return { pack: packItemHtml, ref: refThumbHtml };')();
  const nombre = '"><img src=x onerror=alert(1)>.dds';
  const h1 = pack({ name: nombre, role: 'grass', cv: { width: 512, height: 512 } }, 0, [['none', 'Sin usar'], ['grass', 'Pasto']]);
  assert.ok(!h1.includes('<img'), h1);
  assert.ok(h1.includes('title="&quot;&gt;&lt;img src=x onerror=alert(1)&gt;.dds"'));
  assert.ok(h1.includes('<option value="grass" selected>'));
  const h2 = ref({ id: 'ref_1', name: 'foto" onmouseover="alert(1).jpg', a: { ok: true } }, 'ripio · seco');
  assert.ok(!h2.includes('onmouseover="alert'), h2);
  assert.ok(h2.includes('title="foto&quot; onmouseover=&quot;alert(1).jpg"'));
});

test('SEG3-04: GPX y KML del eje son XML válido aunque el nombre tenga & < > " \'', () => {
  const { gpx, kml } = new Function(fn(app, 'escXml') + fn(app, 'gpxEjeTexto') + fn(app, 'kmlEjeTexto') + 'return { gpx: gpxEjeTexto, kml: kmlEjeTexto };')();
  const nombre = 'Ruta 3 & 21 <Garibaldi> "vieja" \'ida\'';
  const rows = [['-54.8000000', '-68.3000000', '120.00'], ['-54.8010000', '-68.3010000', '121.50']];
  const py = 'import sys, xml.etree.ElementTree as E\nr = E.fromstring(sys.stdin.buffer.read())\nn = [e.text for e in r.iter() if e.tag.endswith("}name")]\nk = [e for e in r.iter() if e.tag.endswith("}trkpt") or e.tag.endswith("}coordinates")]\nprint(n[0]); print(len(k))';
  for (const [tipo, xml] of [['gpx', gpx(nombre, rows)], ['kml', kml(nombre, rows)]]) {
    const r = spawnSync('python3', ['-I', '-c', py], { input: xml });
    if (r.error) { assert.ok(!/<name>[^<]*&(?!amp;|lt;|gt;|quot;|apos;)/.test(xml), 'sin python3: al menos no hay & suelto'); continue; }
    assert.equal(r.status, 0, tipo + ': el XML no se pudo leer: ' + String(r.stderr));
    const [leido, cant] = String(r.stdout).trim().split('\n');
    assert.equal(leido, nombre, tipo + ': el nombre vuelve igual al leerlo');
    assert.ok(+cant >= 1);
  }
});

test('SEG3-05: un cartel con tipo desconocido (proyecto manipulado) no rompe el panel', () => {
  const ini = obj.indexOf('const OB_TYPES = ['), fin = obj.indexOf('\n', obj.indexOf('const signTipo'));
  const consts = obj.slice(ini, fin);
  const stub = () => ({ onclick: null, onchange: null, value: '', textContent: '', querySelectorAll: () => [] });
  const host = stub(); host.innerHTML = '';
  const $ = s => s === '#vpParams' ? host : stub();
  const run = new Function('$', 'ED', 'OB', 'S', 'obStats', consts + '\n' + fn(obj, 'obPanel') + '\nreturn { obPanel, signTipo, SIGN_T };');
  const o = { k: 'sign', t: 'x', ll: [0, 0], s: 1 };
  const M = run($, { tool: 'place' }, { type: 'select', sel: o }, { placed: [o], result: { h0: 0 } }, () => '');
  assert.doesNotThrow(() => M.obPanel());
  assert.ok(host.innerHTML.includes('id="obSt"'), 'el panel se dibujó con el selector de tipo');
  assert.equal(M.signTipo('x'), M.SIGN_T.curvaD);
  assert.equal(M.signTipo('__proto__'), M.SIGN_T.curvaD);
  assert.equal(M.signTipo('km'), M.SIGN_T.km);
  o.t = 'texto'; o.txt = 'A"B'; M.obPanel();
  assert.ok(host.innerHTML.includes('id="obTxt"') && host.innerHTML.includes('value="A&quot;B"'));
});

// fetch de mentira: nunca contesta, salvo que lo aborten (como un servidor que acepta la conexión y se queda callado)
const colgado = (url, init) => new Promise((res, rej) => { init.signal.addEventListener('abort', () => { const e = new Error('The operation was aborted.'); e.name = 'AbortError'; rej(e); }); });
const cargarFetchT = (fetchImpl, logs) => new Function('fetch', 'log', linea(app, 'const FETCH_MS = {') + '\n' + linea(app, 'const FETCH_AVISOS =') + '\n' + fn(app, 'fetchT') + '\n' + bloque(app, 'const LOCAL = {') + '\nreturn { fetchT, LOCAL, FETCH_MS };')(fetchImpl, (m, c) => logs.push([m, c]));

test('SEG3-06: fetchT corta un servidor que no responde y avisa una sola vez por servidor', async () => {
  const logs = [], { fetchT, FETCH_MS } = cargarFetchT(colgado, logs);
  assert.ok(FETCH_MS.api >= 20000 && FETCH_MS.api <= 60000 && FETCH_MS.elevacion >= FETCH_MS.api);
  const t0 = Date.now();
  await assert.rejects(fetchT('https://router.project-osrm.org/route/v1/x', { ms: 60 }), e => e.timeout === true && /router\.project-osrm\.org/.test(e.message) && /tiempo de espera/.test(e.message));
  assert.ok(Date.now() - t0 < 2000);
  await assert.rejects(fetchT('https://router.project-osrm.org/route/v1/y', { ms: 30 }), /tiempo de espera/);
  assert.equal(logs.length, 1, 'un aviso por servidor y por minuto');
  assert.equal(logs[0][1], 'err');
});

test('SEG3-06: la lectura del cuerpo también tiene tiempo; un error que no es de tiempo pasa tal cual y no se avisa', async () => {
  const logs = [];
  const lento = (url, init) => Promise.resolve({ ok: true, status: 200, json: () => new Promise((res, rej) => init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })))) });
  const { fetchT } = cargarFetchT(lento, logs);
  await assert.rejects(fetchT('https://nominatim.openstreetmap.org/search?q=a', { ms: 40, leer: r => r.json() }), /nominatim\.openstreetmap\.org.*tiempo de espera/);
  const caido = () => Promise.reject(new TypeError('Failed to fetch'));
  const M2 = cargarFetchT(caido, logs);
  await assert.rejects(M2.fetchT('https://a.b/c', { ms: 1000 }), /Failed to fetch/);
  const bien = (url, init) => Promise.resolve({ ok: true, status: 200, json: async () => ({ code: 'Ok', init }) });
  const M3 = cargarFetchT(bien, logs);
  const j = await M3.fetchT('https://a.b/c', { ms: 1000, cache: 'no-store', leer: r => r.json() });
  assert.equal(j.code, 'Ok'); assert.equal(j.init.cache, 'no-store'); assert.ok(j.init.signal, 'pasa la señal de corte');
  assert.equal(logs.length, 1, 'solo el aviso de nominatim');
});

test('SEG3-06: LOCAL.fetchBlob (teselas de elevación) no queda colgado y conserva el error HTTP con su código', async () => {
  const logs = [], { LOCAL } = cargarFetchT(colgado, logs);
  await assert.rejects(LOCAL.fetchBlob('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/14/1/2.png', { cache: false, ms: 50 }), e => e.timeout && /s3\.amazonaws\.com/.test(e.message));
  const M = cargarFetchT(async () => ({ ok: false, status: 404 }), logs);
  await assert.rejects(M.LOCAL.fetchBlob('https://x.y/z.png', { cache: false }), e => e.status === 404); // copTile marca la celda sin dato con esto
  const M2 = cargarFetchT(async () => ({ ok: true, status: 200, blob: async () => 'PNG' }), logs);
  assert.equal(await M2.LOCAL.fetchBlob('https://x.y/z.png', { cache: false }), 'PNG');
});

test('SEG3-09: si falla una textura de la biblioteca, el error queda en el registro (sin promesa sin atrapar)', async () => {
  const i = app.indexOf('if (window.BIBLIOTECA) BIBLIOTECA.cargarCatalogo().then(');
  const j = app.indexOf("}).catch(e => console.warn('Biblioteca claude_v1:', e.message || e));", i);
  assert.ok(i > 0 && j > i);
  const src = app.slice(i, j) + "}).catch(e => console.warn('Biblioteca claude_v1:', e.message || e));";
  const logs = [], sueltas = []; const h = e => sueltas.push(e); process.on('unhandledRejection', h);
  try {
    const B = { cargarCatalogo: async () => true, listo: () => true, aplicarTexturasSuelo: async () => { throw new Error('PNG roto'); }, aplicarTexturasVegetacion: () => Promise.reject(new Error('hojas rotas')) };
    new Function('window', 'BIBLIOTECA', 'TEX', 'TEX_DEFAULT', 'log', src)({ BIBLIOTECA: B }, B, {}, {}, (m, c) => logs.push([m, c]));
    await new Promise(r => setTimeout(r, 30));
  } finally { process.off('unhandledRejection', h); }
  assert.equal(sueltas.length, 0, 'ninguna promesa sin catch');
  assert.ok(logs.some(([m, c]) => c === 'err' && /Suelo claude_v1/.test(m) && /PNG roto/.test(m)));
  assert.ok(logs.some(([m, c]) => c === 'err' && /Vegetación claude_v1/.test(m) && /hojas rotas/.test(m)));
});
