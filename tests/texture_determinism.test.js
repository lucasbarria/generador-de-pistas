// Determinismo de texturas: ningún Math.random en la generación de texturas.
// Cubre TODO app.js (no sólo el bloque "Texturas procedurales"): makeEarthTex,
// makeDitchTex, makeSkyTex/makeOvercastTex y objTex están fuera de ese bloque.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'src', 'app.js'), 'utf8');
const appLines = app.split(/\r?\n/);

// Reemplaza comentarios por espacios conservando longitud y saltos de línea, sin tocar
// literales de cadena (evita que un "https://..." se confunda con inicio de comentario).
function stripComments(src) {
  let out = '', i = 0, state = 'code', quote = null;
  while (i < src.length) {
    const c = src[i], d = src[i + 1];
    if (state === 'line') { if (c === '\n') { state = 'code'; out += c; } else out += ' '; i++; continue; }
    if (state === 'block') {
      if (c === '*' && d === '/') { out += '  '; i += 2; state = 'code'; }
      else { out += c === '\n' ? '\n' : ' '; i++; }
      continue;
    }
    if (state === 'string') {
      out += c; i++;
      if (c === '\\' && i < src.length) { out += src[i]; i++; }
      else if (c === quote) state = 'code';
      continue;
    }
    if (c === '/' && d === '/') { out += '  '; i += 2; state = 'line'; continue; }
    if (c === '/' && d === '*') { out += '  '; i += 2; state = 'block'; continue; }
    if (c === '"' || c === "'" || c === '`') { quote = c; state = 'string'; out += c; i++; continue; }
    out += c; i++;
  }
  return out;
}
const code = stripComments(app);

test('A: no queda ningún Math.random en el código de generación de texturas', () => {
  const startMark = '// ---------- Texturas procedurales ----------';
  const endMark = '// ---------- Largada, llegada y controles';
  const objMark = 'function objTex(kind) {';
  const objEndMark = 'const OBJ_MATS =';
  const start = app.indexOf(startMark), end = app.indexOf(endMark, start);
  const objStart = app.indexOf(objMark), objEnd = app.indexOf(objEndMark, objStart);
  assert.ok(start >= 0 && end > start, 'faltan las marcas del bloque de texturas');
  assert.ok(objStart >= 0 && objEnd > objStart, 'falta objTex (está fuera del bloque marcado)');
  const region = code.slice(start, end) + '\n' + code.slice(objStart, objEnd);
  assert.doesNotMatch(region, /Math\s*\.\s*random/, 'Math.random en el bloque de texturas');

  // Precisión extra: en TODO el archivo sólo puede quedar el Math.random del ID ref_*.
  const hits = code.split(/\r?\n/).flatMap((l, i) => /Math\s*\.\s*random/.test(l) ? [i + 1] : []);
  const refLine = appLines.findIndex(l => l.includes("'ref_' + Date.now()") && l.includes('Math.random()')) + 1;
  assert.ok(refLine > 0, 'no se encontró el generador de IDs ref_*');
  assert.deepEqual(hits, [refLine], 'hay Math.random de código fuera del ID ref_*');
  assert.doesNotMatch(code, /const rnd\s*=\s*\(a, b\) => a \+ Math\.random\(\)/, 'queda el rnd global aleatorio');
});

test('B: helper determinista, semillas literales fijas y noiseField con semilla explícita', () => {
  assert.match(code, /function rngOf\(seed\) \{ let a = seed >>> 0;/, 'falta rngOf');
  assert.match(code, /const texRng = seed => rngOf\(seed >>> 0\);/, 'falta texRng');
  assert.match(code, /const texRange = R => \(a, b\) => a \+ R\(\) \* \(b - a\);/, 'falta texRange');

  const block = /const TEX_SEEDS = Object\.freeze\(\{([\s\S]*?)\n\}\);/.exec(app);
  assert.ok(block, 'falta el mapa TEX_SEEDS');
  assert.doesNotMatch(block[1], /Date\.now|Math\.random|performance\.now|new Date|Date\(/, 'semillas no literales');
  const seeds = [...block[1].matchAll(/(\w+):\s*(0x[0-9A-Fa-f]+|\d+)/g)].map(m => [m[1], m[2].toLowerCase()]);
  assert.ok(seeds.length >= 17, 'faltan semillas por familia (' + seeds.length + ')');
  assert.equal(new Set(seeds.map(s => s[1])).size, seeds.length, 'semillas duplicadas');
  for (const fam of ['makeTex', 'makeTreeTex', 'roadNoise', 'roadTex', 'groundNoise', 'groundTex', 'bareTreeTex',
    'treeTex2', 'barkTex', 'earthNoise', 'earthTex', 'ditchNoise', 'ditchTex', 'clayNoise', 'overcastTex', 'skyTex', 'objTex']) {
    assert.ok(seeds.some(s => s[0] === fam), 'falta semilla de ' + fam);
  }

  assert.match(code, /function noiseField\(N, cells, seed\) \{/, 'noiseField debe recibir semilla');
  const nfBody = /function noiseField\(N, cells, seed\) \{[\s\S]*?\n\}/.exec(code);
  assert.ok(nfBody && /const R = texRng\(seed\);/.test(nfBody[0]), 'noiseField no usa su semilla');

  function callArgs(open) {
    let depth = 0, quote = null;
    for (let i = open; i < code.length; i++) {
      const c = code[i];
      if (quote) { if (c === '\\') i++; else if (c === quote) quote = null; continue; }
      if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
      if (c === '(') depth++;
      else if (c === ')') { if (depth === 1) return code.slice(open + 1, i); depth--; }
    }
    return '';
  }
  function splitArgs(s) {
    const out = []; let depth = 0, quote = null, cur = '';
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (quote) { cur += c; if (c === '\\') { cur += s[++i]; } else if (c === quote) quote = null; continue; }
      if (c === '"' || c === "'" || c === '`') { quote = c; cur += c; continue; }
      if (c === '(' || c === '[' || c === '{') depth++;
      if (c === ')' || c === ']' || c === '}') depth--;
      if (c === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += c;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }
  const def = code.indexOf('function noiseField(');
  const calls = [...code.matchAll(/\bnoiseField\(/g)].filter(m => m.index !== def);
  assert.ok(calls.length >= 10, 'faltan call sites de noiseField');
  for (const m of calls) {
    const args = splitArgs(callArgs(m.index + m[0].length - 1));
    assert.equal(args.length, 3, 'noiseField sin semilla explícita: ' + code.slice(m.index, m.index + 60));
    assert.doesNotMatch(args[2], /Math\.random|Date\.now/);
  }

  // El rnd global se reemplazó por uno local por función: sin estado compartido entre regeneraciones.
  for (const name of ['makeTreeTex', 'makeRoadTex', 'makeGroundTex', 'makeBareTreeTex', 'makeTreeTex2',
    'makeBarkTex', 'makeOvercastTex', 'makeSkyTex', 'makeDitchTex', 'objTex']) {
    const from = code.indexOf('function ' + name + '(');
    assert.ok(from >= 0, 'falta ' + name);
    const next = code.indexOf('\nfunction ', from + 1);
    const body = code.slice(from, next < 0 ? undefined : next);
    if (/\brnd\(/.test(body)) {
      assert.match(body, /texRng\(TEX_SEEDS\./, name + ' sin semilla propia');
      assert.match(body, /rnd = texRange\(R\)/, name + ' sin rnd local');
    }
  }
});

test('C: el ID ref_* sigue usando Math.random y src/recon quedó intacto', () => {
  assert.ok(appLines.some(l => l.includes("'ref_' + Date.now()") && l.includes('Math.random()')),
    'el ID ref_* debe mantener Math.random para no romper unicidad');

  // Manifest FNV-1a del contenido normalizado (LF) capturado ANTES del fix.
  const expected = {
    'ao_diagnostic.js': '50e65207', 'assist.js': '3b40196e', 'dem.js': 'e14dcd55',
    'evidence.js': 'b4a0fe01', 'formats.js': '4aa2706d', 'geotiff.js': '61ae66a7',
    'model.js': '1cbffe67', 'networks.js': '907b0b0c', 'photos.js': '435fcb1f',
  };
  const fnv = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); };
  const dir = path.join(root, 'src', 'recon');
  const files = fs.readdirSync(dir).filter(n => n.endsWith('.js')).sort();
  assert.deepEqual(files, Object.keys(expected).sort(), 'cambió el conjunto de archivos src/recon');
  for (const f of files) {
    const txt = fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n');
    assert.equal(fnv(txt), expected[f], 'src/recon/' + f + ' fue modificado');
    assert.doesNotMatch(txt, /TEX_SEEDS|texRng|texStrSeed/, 'helper de texturas filtrado a recon');
  }
  assert.match(fs.readFileSync(path.join(dir, 'evidence.js'), 'utf8'), /Date\.now\(\)[\s\S]{0,80}Math\.random\(\)/);
  assert.match(fs.readFileSync(path.join(dir, 'model.js'), 'utf8'), /Date\.now\(\)[\s\S]{0,80}Math\.random\(\)/);
  assert.match(fs.readFileSync(path.join(dir, 'networks.js'), 'utf8'), /o\.random \|\| Math\.random/);
});
