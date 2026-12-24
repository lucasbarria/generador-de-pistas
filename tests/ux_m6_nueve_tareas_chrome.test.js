// UX M6: las nueve tareas de usuario seguidas en un mismo proyecto nuevo, sintético, de 0,8 km (tools/ux_m6/nueve_tareas.js). Se saltea sin Chrome o sin compilar.
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), IDX = path.join(__dirname, '..', 'index.html');
const CHROME = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => fs.existsSync(p));
const salto = !CHROME ? 'sin Chrome' : !fs.existsSync(IDX) || !fs.readFileSync(IDX, 'latin1').includes('G.ARBED = API') ? 'index.html sin compilar (python3 build.py)' : false;
test('UX M6: generar, lomo, bache derecho, ancho, cuneta izquierda, huellones, terreno, árbol, historial, autoguardado, guardar, validar y exportar', { skip: salto, timeout: 1800000 }, async () => {
  const r = await require('../tools/ux_m6/nueve_tareas.js').correr({ km: 0.8, heapMB: 3500, chrome: CHROME });
  assert.deepEqual(r.tareas.filter(t => !t.ok), []); assert.equal(r.tareas.length, 13); assert.deepEqual(r.excepciones, []);
});
