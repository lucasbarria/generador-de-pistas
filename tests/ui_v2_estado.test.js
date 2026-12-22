// UX-03/UX-04: estado «listo» de la V2. Ejecuta UIV2_HUELLA real de src/ui_v2.js sobre los controles del template.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const { UIV2_HUELLA: HU } = require('../src/ui_v2.js');

// los controles reales del panel (<aside>) del template, con su valor inicial y la zona en la que están
const tpl = fs.readFileSync(path.join(__dirname, '..', 'src', 'template.html'), 'utf8');
const aside = tpl.slice(tpl.indexOf('<aside'), tpl.indexOf('</aside>'));
function controles() {
  const out = [], zonas = [['editor', 'id="editor"'], ['recon', 'id="reconProject"'], ['render', 'id="renderProfilesPanel"']].map(([z, m]) => [z, aside.indexOf(m)]);
  const re = /<(input|select)\b([^>]*)>/g; let m;
  while ((m = re.exec(aside))) {
    const at = m[2], id = (at.match(/\bid="([^"]+)"/) || [])[1]; if (!id) continue;
    const type = m[1] === 'select' ? 'select-one' : ((at.match(/\btype="([^"]+)"/) || [])[1] || 'text');
    let zona = ''; for (const [z, i] of zonas) if (i >= 0 && m.index > i && aside.lastIndexOf('<section', m.index) <= i) zona = z;
    out.push({ id, type, value: (at.match(/\bvalue="([^"]*)"/) || [])[1] || '', checked: /\bchecked\b/.test(at), zona });
  }
  return out;
}
const cambiar = (cs, id, f) => cs.map(c => c.id === id ? Object.assign({}, c, f(c)) : c);
const base = controles();

test('el template tiene los controles que la auditoría señaló como faltantes (hielo, rodadas, variante)', () => {
  for (const id of ['hielo_cob', 'hielo_var', 'hielo_seed', 'hielo_clavos', 'rod_on', 'rod_pasadas', 'rod_disp', 'rod_trocha', 'rod_semilla', 'variante', 'packOn', 'pisoPreset']) // 21/12: envDens se fue con el panel «Entorno nuevo»
    assert.equal(HU.clase(base.find(c => c.id === id)), 'gen', id);
});

test('UX-03: cambiar hielo, rodadas, variante, entorno o piso cambia la huella de generación', () => {
  const h0 = HU.calcular(base, {});
  const casos = [['hielo_cob', c => ({ value: '0.5' })], ['hielo_clavos', c => ({ checked: !c.checked })], ['rod_on', c => ({ checked: !c.checked })], ['rod_pasadas', c => ({ value: c.value + '1' })],
    ['variante', c => ({ value: '2' })], ['packOn', c => ({ checked: !c.checked })] /* 21/12: antes envDens (panel retirado) */, ['pisoPreset', c => ({ value: 'otro' })], ['agua_clima', c => ({ value: 'lluvia' })], ['geo_baches', c => ({ checked: !c.checked })]];
  for (const [id, f] of casos) { const h = HU.calcular(cambiar(base, id, f), {}); assert.notEqual(h.gen, h0.gen, id); assert.equal(h.exp, h0.exp, id); }
  // estado que no vive en un control (rodadas aplicadas, texturas, entorno)
  assert.notEqual(HU.calcular(base, { gen: { rodadas: { D: 0.14 } } }).gen, h0.gen);
});

test('UX-03: lo que no cambia el resultado no invalida el «listo»', () => {
  const h0 = HU.calcular(base, {});
  for (const [id, f] of [['tname', () => ({ value: 'Otro nombre' })], ['valOk', c => ({ checked: !c.checked })], ['showGrip', c => ({ checked: !c.checked })], ['mlyToken', () => ({ value: 'MLY|x' })], ['stA', () => ({ value: 'Ushuaia' })]])
    assert.deepEqual(HU.calcular(cambiar(base, id, f), {}), h0, id);
  // parámetros de las herramientas del editor: entran recién al aplicarlas (por S.edits)
  const ed = base.filter(c => c.zona === 'editor'); assert.ok(ed.length > 10);
  assert.deepEqual(HU.calcular(cambiar(base, ed[0].id, () => ({ value: '123' })), {}), h0);
  // el orden de lectura no importa
  assert.deepEqual(HU.calcular(base.slice().reverse(), {}), h0);
});

test('UX-03: las opciones de exportación solo cambian la parte de exportación', () => {
  const h0 = HU.calcular(base, {});
  for (const id of ['withRBR', 'layouts', 'invertSpawn', 'withSrc']) { const h = HU.calcular(cambiar(base, id, c => ({ checked: !c.checked })), {}); assert.equal(h.gen, h0.gen, id); assert.notEqual(h.exp, h0.exp, id); }
  assert.equal(HU.clase(base.find(c => c.id === 'rpGlobalBrightness')), 'exp');
  assert.notEqual(HU.calcular(base, { exp: { render: { ac: { brillo: 1.1 } } } }).exp, h0.exp);
});

test('UX-04: un ZIP guardado por streaming queda «listo» (antes dependía de #dl visible con blob:)', () => {
  const R = { genId: 1 }, h = 'g.1|e.1';
  assert.equal(HU.estadoZip({ result: R, huella: h, streamed: true, size: 2.5e8 }, R, h, false), 'listo');
  assert.equal(HU.estadoZip({ result: R, huella: h, streamed: false }, R, h, false), 'listo');
  assert.equal(HU.estadoZip(null, R, h, false), 'pendiente');
  assert.equal(HU.estadoZip({ result: { genId: 0 }, huella: h }, R, h, false), 'pendiente'); // ZIP de otra generación
  assert.equal(HU.estadoZip({ result: R, huella: h, streamed: true }, R, 'g.1|e.2', false), 'aviso'); // cambió una opción de exportación
  assert.equal(HU.estadoZip({ result: R, huella: h, streamed: true }, R, h, true), 'aviso'); // la pista quedó desactualizada
  assert.equal(HU.estadoZip({ result: R, huella: null }, R, h, false), 'aviso'); // sin huella: nunca «listo»
});

test('ERR-E2E-01: cambiar el GPX de referencia, el DEM propio o las notas cambia la huella (identificador liviano)', () => {
  const ref = []; for (let i = 0; i < 41; i++) ref.push([-53.795 + i * 1e-4, -67.82, 100 + 0.5 * i]);
  const st = { gpsRefTrack: ref, demCustom: [], userNotes: null };
  assert.equal(typeof HU.fuentes, 'function', 'UIV2_HUELLA.fuentes');
  const f0 = HU.fuentes(st);
  assert.deepEqual(HU.fuentes(JSON.parse(JSON.stringify(st))), f0, 'misma fuente, misma huella');
  // otro GPX con alturas +100 m (caso reproducido) y un solo punto del medio con otra altura
  assert.notEqual(HU.fuentes({ ...st, gpsRefTrack: ref.map(p => [p[0], p[1], p[2] + 100]) }).gen, f0.gen);
  const uno = ref.map(p => p.slice()); uno[20][2] += 1;
  assert.notEqual(HU.fuentes({ ...st, gpsRefTrack: uno }).gen, f0.gen);
  assert.notEqual(HU.fuentes({ ...st, gpsRefTrack: null }).gen, f0.gen);
  // DEM propio (lo que deja readGeoTIFF): agregarlo o cambiarlo cambia la generación
  const dem = { name: 'lidar.tif', W: 100, H: 80, ox: 1, oy: 2, sx: 1, min: 10, max: 50, grid: new Float32Array(8000) };
  const fd = HU.fuentes({ ...st, demCustom: [dem] });
  assert.notEqual(fd.gen, f0.gen); assert.notEqual(HU.fuentes({ ...st, demCustom: [{ ...dem, name: 'otro.tif' }] }).gen, fd.gen);
  // notas: solo exportación
  const fn = HU.fuentes({ ...st, userNotes: [{ d: 10, txt: 'izq 3' }] });
  assert.equal(fn.gen, f0.gen); assert.notEqual(fn.exp, f0.exp);
  // en la huella completa entran por extra.gen / extra.exp
  const h0 = HU.calcular(base, { gen: { fuentes: f0.gen }, exp: { notas: f0.exp } }), h1 = HU.calcular(base, { gen: { fuentes: fd.gen }, exp: { notas: f0.exp } });
  assert.notEqual(h1.gen, h0.gen);
});
