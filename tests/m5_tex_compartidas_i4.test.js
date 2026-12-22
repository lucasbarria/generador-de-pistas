// M5-I4 (15/12/2026): texturas compartidas entre los KN5 de sector. Se prueban las funciones reales de src/app.js (extraídas por
// nombre): qué texturas se comparten (las que usan 2 o más KN5) y las secciones [SHADER_REPLACEMENT_...] de ext_config.ini
// (cada material que usa una textura compartida la toma del archivo de extension/ con RESOURCE_n / RESOURCE_FILE_n).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const APP = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
function fuente(nombre) {
  const m = new RegExp('^function ' + nombre + '\\(', 'm').exec(APP); if (!m) throw new Error('no está ' + nombre);
  let i = APP.indexOf('{', m.index), d = 0;
  for (let j = i; j < APP.length; j++) { const c = APP[j]; if (c === '{') d++; else if (c === '}' && --d === 0) return APP.slice(m.index, j + 1); }
  throw new Error('sin cierre ' + nombre);
}
const F = new Function([fuente('kn5TexCompartidasNombres'), fuente('kn5TexCompartidasIni'), 'return { kn5TexCompartidasNombres, kn5TexCompartidasIni };'].join('\n'))();

// lector mínimo de INI al estilo CSP: secciones en orden (las «_...» se numeran solas)
function leerIni(txt) {
  const out = []; let cur = null;
  for (const l0 of txt.split(/\r?\n/)) { const l = l0.replace(/;.*$/, '').trim(); if (!l) continue;
    const s = /^\[(.+)\]$/.exec(l); if (s) { out.push(cur = { nombre: s[1], k: {} }); continue; }
    const kv = /^([^=]+?)\s*=\s*(.*)$/.exec(l); if (kv && cur) cur.k[kv[1]] = kv[2]; }
  return out;
}
// qué archivo usa cada (material, ranura) según las secciones
function resolver(secs) {
  const r = new Map();
  for (const s of secs) { if (!/^SHADER_REPLACEMENT_/.test(s.nombre)) continue;
    const mats = s.k.MATERIALS.split(',').map(x => x.trim());
    for (let i = 0; s.k['RESOURCE_' + i] != null; i++) for (const m of mats) r.set(m + '|' + s.k['RESOURCE_' + i], s.k['RESOURCE_FILE_' + i]); }
  return r;
}

test('nombres compartidos: los que usan 2 o más KN5; un ensayo fallido (null) no cuenta', () => {
  const s1 = new Set(['rs_1.dds', 'loose.dds', 'tree.dds', 'ml_t_nm.dds']), s2 = new Set(['rs_9.dds', 'loose.dds', 'tree.dds']),
    pr = new Set(['farland.dds', 'ml_t_nm.dds']);
  assert.deepEqual([...F.kn5TexCompartidasNombres([s1, s2, pr])].sort(), ['loose.dds', 'ml_t_nm.dds', 'tree.dds']);
  assert.equal(F.kn5TexCompartidasNombres([s1, null]).size, 0);
  assert.equal(F.kn5TexCompartidasNombres([s1]).size, 0, 'un solo KN5: nada compartido');
});

test('ext_config: cada material y ranura que usa una textura compartida la toma de su archivo (sin perder ninguno)', () => {
  const usos = [
    ['loose', 'txDiffuse', 'loose.dds'], ['loose', 'txNormal', 'loose_nm.dds'],
    ['tc_3', 'txDetailR', 'ml_t_R.dds'], ['tc_3', 'txDetailNM', 'ml_t_nm.dds'],
    ['tc_7', 'txDetailR', 'ml_t_R.dds'], ['tc_7', 'txDetailNM', 'ml_t_nm.dds'],
    ['tree', 'txDiffuse', 'tree.dds'],
    ['loose', 'txDiffuse', 'loose.dds'], // el mismo uso visto en otro KN5
  ];
  const ini = F.kn5TexCompartidasIni(usos), secs = leerIni(ini), r = resolver(secs);
  for (const [m, slot, f] of usos) assert.equal(r.get(m + '|' + slot), f, `${m} ${slot}`);
  assert.equal(r.size, 7, 'ni más ni menos ranuras que las usadas');
  // tc_3 y tc_7 usan lo mismo: van en una sola sección
  const tc = secs.filter(s => /tc_3/.test(s.k.MATERIALS || '')); assert.equal(tc.length, 1); assert.equal(tc[0].k.MATERIALS, 'tc_3, tc_7');
  // auto-numeradas (CSP numera las «...») y CRLF como el resto de ext_config
  assert.ok(secs.every(s => s.nombre === 'SHADER_REPLACEMENT_...'));
  assert.ok(ini.includes('\r\n') && !/[^\r]\n/.test(ini));
  // cada sección: RESOURCE_i y RESOURCE_FILE_i de 0 en adelante, sin huecos
  for (const s of secs) { const n = Object.keys(s.k).filter(k => /^RESOURCE_\d+$/.test(k)).length;
    for (let i = 0; i < n; i++) assert.ok(s.k['RESOURCE_FILE_' + i], `RESOURCE_FILE_${i} en ${s.k.MATERIALS}`); }
});

test('ext_config: sin usos no agrega nada; los usos incompletos se ignoran', () => {
  assert.equal(F.kn5TexCompartidasIni([]), '');
  assert.equal(F.kn5TexCompartidasIni(null), '');
  assert.equal(F.kn5TexCompartidasIni([[null, 'txDiffuse', 'x.dds'], ['m', null, 'x.dds']]), '');
});

test('ext_config: el mismo resultado sin importar el orden de los usos (cada proceso por sector puede verlos en otro orden)', () => {
  const usos = [['b', 'txDiffuse', 'b.dds'], ['a', 'txDiffuse', 'a.dds'], ['a', 'txNormal', 'a_nm.dds'], ['c', 'txDiffuse', 'b.dds']];
  assert.equal(F.kn5TexCompartidasIni(usos), F.kn5TexCompartidasIni(usos.slice().reverse()));
});
