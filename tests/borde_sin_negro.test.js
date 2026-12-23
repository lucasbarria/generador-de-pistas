// 23/12/2026: el suelo del borde (side_*) no puede usar la lámina de matas de coirón (fondo negro): dejaba una franja negra junto al talud.
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8');
const TF_MAT = new Function(src.slice(src.indexOf('const TF_MAT = {'), src.indexOf('};', src.indexOf('const TF_MAT = {')) + 2) + ' return TF_MAT;')();
test('ningún suelo usa la lámina tf_coiron', () => { for (const [m, t] of Object.entries(TF_MAT)) assert.notEqual(t, 'tf_coiron', m); for (const k of ['side_a', 'side_b', 'side_c', 'side_d']) assert.ok(TF_MAT[k], k); });
