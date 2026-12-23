// UX M3, paso 0 (22/12/2026): las texturas de la biblioteca (assets/biblioteca) se cargan solas al abrir la página. Si terminaban después de que el
// proyecto fijara el pasto, la primera generación salía con otro pasto, borde y terreno (vista 3D y KN5): por eso «pack/entorno B» fallaba a veces.
// Módulo real (src/biblioteca.js) y el tramo real de photoReady (src/app.js), con imágenes que llegan tarde. La app completa: tools/ux_m3/carrera_texturas.js.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
function cargar(ms) {
  const lienzo = nom => ({ nom, width: 4, height: 4, getContext: () => ({ drawImage(im) { this.im = im; }, getImageData: () => ({ data: new Uint8ClampedArray(64) }) }) });
  class Image { set src(u) { this.url = u; this.width = this.height = 4; if (ms != null) setTimeout(() => this.onload && this.onload(), ms); } }
  const g = { Image, document: { createElement: () => lienzo('c') }, makeVergeTex: () => lienzo('verge'), log: () => {} }, module = { exports: {} };
  new Function('module', 'window', 'Image', 'document', 'makeVergeTex', 'log', 'fetch', fs.readFileSync(path.join(ROOT, 'src/biblioteca.js'), 'utf8'))(module, {}, g.Image, g.document, g.makeVergeTex, g.log, async () => ({ ok: true, json: async () => ({}) }));
  return { B: module.exports, lienzo };
}
test('texturasListas espera a las cargas en curso y no cuelga si una no llega', async () => {
  const { B } = cargar(15), TEX = {}, DEF = {}; const p = B.cargarCatalogo().then(() => { B.aplicarTexturasSuelo(TEX, DEF); B.aplicarTexturasVegetacion(TEX, DEF); }); assert.equal(TEX.grass, undefined);
  assert.equal(await B.texturasListas(), true); assert.ok(TEX.grass && TEX.forest && TEX.verge, 'ya están puestas'); await p;
  const C = cargar(null).B; C.cargarCatalogo().then(() => C.aplicarTexturasSuelo({}, {})); const t0 = Date.now(); assert.equal(await C.texturasListas(60), false); assert.ok(Date.now() - t0 < 2000);
});
test('photoReady: un proyecto abierto antes de que lleguen queda igual que si se abre después; un pack propio vuelve a mandar', async () => {
  const app = fs.readFileSync(path.join(ROOT, 'src/app.js'), 'utf8'), a = app.indexOf('if (window.BIBLIOTECA && BIBLIOTECA.texturasListas) {'), b = app.indexOf("if (typeof refreshPreviewTextures === 'function' && S.result)", a); assert.ok(a > 0 && b > a);
  const correr = async (pedido, pack) => { const { B, lienzo } = cargar(10), TEX = {}, L = []; B.cargarCatalogo().then(() => B.aplicarTexturasSuelo(TEX, {})); const PASTO = lienzo('pasto del proyecto'), G = lienzo('pack'), PACK = { on: !!pack, set: pack ? { grass: G } : {}, apply() { L.push('pack'); TEX.grass = G; } };
    const handler = () => { TEX.grass = PASTO; }; if (pedido) handler(); await new Function('window', 'BIBLIOTECA', 'PACK', 'TEX', 'log', 'pastoPedido', '$', `return (async () => { ${app.slice(a, b)} })()`)({ BIBLIOTECA: B }, B, PACK, TEX, () => {}, pedido, () => ({ onchange: handler })); return { g: TEX.grass.nom, L }; };
  assert.equal((await correr(true, false)).g, 'pasto del proyecto'); assert.notEqual((await correr(false, false)).g, 'pasto del proyecto'); assert.deepEqual((await correr(false, true)), { g: 'pack', L: ['pack'] });
});
