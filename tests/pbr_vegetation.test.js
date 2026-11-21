// Prueba (node tests/pbr_vegetation.test.js): distribución de árboles y clasificación de vegetación Fase 2.
// Extrae las funciones REALES de src/ (no copias) y usa las fotos confirmadas que ya están en AB_REF.
const fs = require('fs'), path = require('path'), src = f => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
const grab = (code, start) => { const i = code.indexOf(start); if (i < 0) throw new Error('no encuentro ' + start); let d = 0, j = code.indexOf('{', i); for (; j < code.length; j++) { if (code[j] === '{') d++; else if (code[j] === '}' && --d === 0) break; } return code.slice(i, j + 1); };
const balance = (str, start) => { let d = 0, q = null, esc = false; for (let i = start; i < str.length; i++) { const c = str[i]; if (q) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === q) q = null; continue; } if (c === '"' || c === "'") { q = c; continue; } if (c === '{' || c === '[') d++; else if (c === '}' || c === ']') { d--; if (!d) return i + 1; } } return -1; };
const app = src('app.js'), core = src('core.js');
let failures = 0;
const ok = (cond, name, extra) => { console.log((cond ? 'ok  ' : 'MAL ') + name + (extra ? ' → ' + extra : '')); if (!cond) failures++; };
const near = (a, b) => Math.abs(a - b) < 1e-9;

// ---- Helpers puros de distribución (src/core.js) ----
const CF = new Function('Math', [
  grab(core, 'function hash2'), grab(core, 'function vn2c'), grab(core, 'function treeCell'),
  grab(core, 'function treeEdgeFactor'), grab(core, 'function treeEdgeShrub'),
  'return { hash2, vn2c, treeCell, treeEdgeFactor, treeEdgeShrub };',
].join('\n'))(Math);

ok(near(CF.treeCell(3, 5, 3, 0, 1)[0], (3 + CF.hash2(3, 5, 2)) * 3) && near(CF.treeCell(3, 5, 3, 0, 1)[1], (5 + CF.hash2(3, 5, 3)) * 3),
  'treeCell con valores por defecto = jitter histórico');
const cA = CF.treeCell(3, 5, 3, 11, 1.35), cB = CF.treeCell(3, 5, 3, 11, 1.35), cC = CF.treeCell(3, 5, 3, 12, 1.35);
ok(near(cA[0], cB[0]) && near(cA[1], cB[1]), 'treeCell es determinista para la misma semilla');
ok(cA[0] !== cC[0] || cA[1] !== cC[1], 'treeCell cambia con otra semilla', JSON.stringify(cA) + ' vs ' + JSON.stringify(cC));
ok(CF.treeEdgeFactor(false, 0, 0, 3) === 1, 'sin franja de borde = densidad sin multiplicar');
// Regresión E1: si no se pasa edgeBoost, el multiplicador debe ser el histórico 3.5 en cualquier coordenada.
const hist = [CF.treeEdgeFactor(true, 0, 0), CF.treeEdgeFactor(true, 137, -42), CF.treeEdgeFactor(true, 137, -42, null)];
ok(hist.every(v => v === 3.5), 'edgeBoost omitido = multiplicador histórico constante 3,5', hist.join(' '));
const ef = [0, 17, 39, 61, 88].map(x => CF.treeEdgeFactor(true, x, x * 0.7, 3));
ok(ef.every(v => v >= 3 * 0.4 - 1e-9 && v <= 3 * 1.6 + 1e-9) && new Set(ef.map(v => v.toFixed(3))).size > 1,
  'franja junto al camino con claros (multiplicador variable)', ef.map(v => v.toFixed(2)).join(' '));
ok(CF.treeEdgeShrub(2, 3, 0, 1) === true, 'edgeShrub=1 conserva el arbusto forzado histórico');
const sh = Array.from({ length: 40 }, (_, k) => CF.treeEdgeShrub(k, 7, 0, 0.55));
ok(sh.some(Boolean) && sh.some(v => !v), 'edgeShrub=0,55 deja claros entre arbustos');

// ---- Clasificador (src/app.js) con fotos reales del repo ----
const VC = new Function(grab(app, 'const VEGCLASS = {') + '\nreturn VEGCLASS;')();
const iAB = app.indexOf('const AB_REF = '), st = app.indexOf('{', iAB), en = balance(app, st);
const AB = JSON.parse(app.slice(st, en));
const foto = id => AB.photos.find(p => p.id === id);
const e1 = VC.foto(foto('480c2481')), e2 = VC.foto(foto('c7118f3d')), e3 = VC.foto(foto('944f2e2b'));
ok([e1, e2, e3].every(e => e && e.nivel === 'identificada' && e.tipo === 'lenga'),
  'fotos confirmadas con "lengas" → especie identificada', [e1, e2, e3].map(e => e && e.evidencia).join(','));
const eNo = VC.foto(foto('7b74f407'));
ok(eNo && eNo.nivel === 'estimada' && eNo.tipo === 'lenga', 'foto sin confirmar con "lengas" → estimada, no identificada');
ok(VC.foto(foto('2233d841')) === null, 'foto sin taxón citado → sin evidencia de especie');
const ctx = { centro: [0, 0], radio: 100, fotos: AB.photos };
ok(VC.evidence(10, 10, ctx).nivel === 'identificada', 'evidence dentro del radio usa foto confirmada');
ok(VC.evidence(500, 500, ctx).nivel === 'procedural', 'evidence fuera del radio → procedural');
ok(VC.evidence(10, 10, { fotos: AB.photos }).nivel === 'procedural', 'sin centro definido → procedural');
const lbl = VC.label('wood', VC.evidence(10, 10, ctx));
ok(/lenga/.test(lbl) && /identificada/.test(lbl), 'etiqueta distingue especie identificada', lbl);
ok(/procedural/.test(VC.label('grass', { nivel: 'procedural' })), 'etiqueta distingue vegetación procedural');
ok(/estimada/.test(VC.label('scrub', { nivel: 'estimada', tipo: 'conífera', evidencia: 'x' })), 'etiqueta distingue tipo estimado');
const csv = VC.report([{ desde_m: 0, hasta_m: 100, lat: -54.592, lon: -67.23, land: 'wood', nivel: 'identificada', tipo: 'lenga', evidencia: '480c2481' }]);
ok(/^CLASIFICACIÓN DE VEGETACIÓN/.test(csv) && /desde_m,hasta_m/.test(csv) && /480c2481/.test(csv) && /lenga/.test(csv), 'informe CSV con evidencia y nivel');

// El llamado real debe pasar los nuevos parámetros sin romper el contrato de Core.buildTrees
ok(/seed: vegSeed, jitter: 1\.35, edgeBoost: 3, edgeShrub: 0\.55/.test(app), 'rebuild pasa seed/jitter/edgeBoost/edgeShrub a Core.buildTrees');
ok(/treeEdgeFactor\(edge, x, y, o\.edgeBoost\)/.test(core), 'buildTrees reenvía edgeBoost explícito; omitirlo mantiene el default histórico');
ok(/edgeBoost  = multiplicador de densidad junto al camino\. Si se omite: 3,5 constante/.test(core), 'el contrato documentado en core.js coincide con la regresión E1');
ok(/function buildTrees\(o, progress\)/.test(core), 'firma de Core.buildTrees sin cambios');

console.log(failures ? `\nFALLÓ: ${failures} comprobaciones` : '\nOK: distribución y clasificación verificadas con datos reales del repo');
process.exit(failures ? 1 : 0);
