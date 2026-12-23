// UX M9-B: compara dos carpetas de tools/ux_m9b/pagina.js: calzada medida, eje (bits) y sha256 de cada archivo del ZIP.
'use strict';
const fs = require('fs'), path = require('path'), [A, B] = process.argv.slice(2), J = (d, f) => JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')), a = J(A, 'res.json'), b = J(B, 'res.json');
const eje = fs.readFileSync(path.join(A, 'eje.json')).equals(fs.readFileSync(path.join(B, 'eje.json'))), ha = a.zip ? a.zip.h : {}, hb = b.zip ? b.zip.h : {}, K = [...new Set([...Object.keys(ha), ...Object.keys(hb)])];
const dif = K.filter(k => ha[k] !== hb[k]); console.log(JSON.stringify({ calzadaIgual: JSON.stringify(a.malla) === JSON.stringify(b.malla), ejeIgual: eje, archivos: K.length, iguales: K.length - dif.length, distintos: dif, kn5: K.filter(k => /\.kn5$/.test(k)).map(k => [k, ha[k], hb[k] === ha[k]]) }, null, 1));
