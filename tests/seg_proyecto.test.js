// SEG-01/02/03: proyectos .pista.json ajenos no pueden meter HTML ejecutable, se validan enteros antes de tocar la
// interfaz y guardan/avisan la versión. Ejecuta las funciones reales de src/ (extraídas del fuente, sin copiar código).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const src = f => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
const fx = f => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8'));
const app = src('app.js'), ed = src('editor3d.js');
const grab = (code, start) => { const i = code.indexOf(start); if (i < 0) throw new Error('no encuentro ' + start); let d = 0, j = code.indexOf('{', i); for (; j < code.length; j++) { if (code[j] === '{') d++; else if (code[j] === '}' && --d === 0) break; } return code.slice(i, j + 1); };
const bloque = (code, a, b) => { const i = code.indexOf(a), j = code.indexOf(b); if (i < 0 || j < i) throw new Error('no encuentro ' + a); return code.slice(i, j + b.length); };
const line = (code, start) => { const i = code.indexOf(start); if (i < 0) throw new Error('no encuentro ' + start); return code.slice(i, code.indexOf('\n', i)); };

// validador puro
const V = new Function(bloque(app, '// <proyecto_valida>', '// </proyecto_valida>') + '\nreturn { ProyectoValida, PROYECTO_SCHEMA };')();
const PV = V.ProyectoValida;

// textos y HTML de los cambios (app.js + editor3d.js)
const SURF = new Function(grab(app, 'const SURF = {') + ';\nreturn SURF;')(); // superficies reales de la app
const RAS_NAME = { cresta: 'Cresta' }, PISO_CUN = { igual: 'Igual', pasto: 'Pasto' }, D2R = Math.PI / 180, fmtG = g => (g * 100).toFixed(1) + ' %';
const S = { edits: [], result: null };
const ctx = { SURF, RAS_NAME, PISO_CUN, D2R, fmtG, S, Math, isFinite, String, Object };
const code = [grab(app, 'const EDIT_TXT = {') + ';', line(app, 'const fmtH = h =>'), grab(app, 'function editTxtPlano(e)'), grab(app, 'function editTxt(e)'),
  grab(app, 'function escHtml(s)'), grab(app, 'function where(e)'), grab(app, 'function editsHtml(list, activo)'),
  grab(ed, 'function edNearHtml(near, activo, todos)'), grab(ed, 'function edTransInfo(e)'), grab(app, 'function idGeneracionActual()'),
  'return { EDIT_TXT, editTxt, editTxtPlano, editsHtml, edNearHtml, escHtml, idGeneracionActual };'].join('\n');
const F = new Function(...Object.keys(ctx), code)(...Object.values(ctx));

// todas las etiquetas del HTML generado tienen que ser las nuestras y sin atributos on*/javascript:
function htmlSeguro(html) {
  const malas = [];
  for (const m of html.matchAll(/<\s*\/?\s*([a-zA-Z][\w-]*)([^>]*)>/g)) {
    if (!['div', 'span', 'button', 'b'].includes(m[1].toLowerCase())) malas.push('etiqueta ' + m[1]);
    if (/\son\w+\s*=/i.test(m[2]) || /javascript:/i.test(m[2])) malas.push('atributo ' + m[2]);
  }
  return malas;
}

test('SEG-01: la lista de cambios de un proyecto malicioso no deja HTML ejecutable', () => {
  const st = fx('proyecto_xss.pista.json');
  // aun SIN pasar por el validador (p. ej. un autoguardado viejo), el HTML sale escapado
  const crudo = st.edits.filter(e => e && typeof e === 'object');
  const h1 = F.editsHtml(crudo, null), h2 = F.edNearHtml(crudo.filter(e => e.kind !== 'raise' && e.kind !== 'floor'), null, crudo);
  for (const h of [h1, h2]) {
    assert.deepEqual(htmlSeguro(h), []);
    assert.doesNotMatch(h, /<script|<img|<svg|<iframe/i);
  }
  assert.match(h1, /&lt;img src=x onerror=alert\(1\)&gt;/, 'el texto peligroso aparece como texto, escapado');
  assert.match(h1, /Cambio desconocido/, 'un tipo fuera de la lista blanca no ejecuta nada');
  assert.match(h2, /&lt;svg onload=alert\(1\)&gt;/);
});

test('SEG-01: kind fuera de la lista blanca (constructor, __proto__, etc.) no llama a nada', () => {
  for (const kind of ['constructor', '__proto__', 'toString', 'hasOwnProperty', '<b>x</b>', 42, null]) {
    assert.equal(F.editTxtPlano({ kind, d0: 0, d1: 1 }), 'Cambio desconocido', String(kind));
  }
  assert.equal(F.editTxtPlano(null), 'Cambio desconocido');
  // un cambio conocido con datos rotos no rompe el panel
  assert.match(F.editTxtPlano({ kind: 'piso', d0: 0, d1: 1, cuneta: 'zzz' }), /datos incompletos/);
});

test('SEG-01: lista blanca del validador = tipos con texto en EDIT_TXT (y peralte vs banco de ripio separados)', () => {
  assert.deepEqual([...PV.KINDS].sort(), Object.keys(F.EDIT_TXT).sort());
  assert.match(F.editTxtPlano({ kind: 'bank', d0: 0, d1: 50, deg: 3, abs: true }), /^Inclinación 3°/);
  assert.match(F.editTxtPlano({ kind: 'gbank', d: 100, int: 1.5, side: 'L' }), /^Banco de ripio ×1.5 a la izquierda/);
});

test('SEG-02: el proyecto malicioso se valida: descarta lo peligroso con aviso y el resto carga', () => {
  const st = fx('proyecto_xss.pista.json'), antes = JSON.stringify(st);
  const r = PV.validar(st, { surfaces: Object.keys(SURF) });
  assert.equal(r.ok, true, r.errores.join(' | '));
  assert.equal(JSON.stringify(st), antes, 'el validador no modifica el objeto recibido');
  const kinds = r.proyecto.edits.map(e => e.kind);
  assert.deepEqual(kinds, ['segc', 'profile', 'piso', 'bump'], 'quedan solo los cambios con datos válidos');
  assert.ok(r.avisos.some(a => /Cambio 1 descartado: tipo desconocido/.test(a)));
  assert.ok(r.avisos.some(a => /Cambio 2 descartado: tipo desconocido "constructor"/.test(a)));
  assert.ok(r.avisos.some(a => /Cambio 5 descartado: h no es un número válido/.test(a)));
  assert.ok(r.avisos.some(a => /Cambio 6 descartado: len no es un número válido/.test(a)));
  assert.equal(r.proyecto.placed.length, 1, 'el objeto con giro no numérico se descarta');
  assert.ok(r.avisos.some(a => /Objeto 2 descartado: rot/.test(a)));
  // lo que pasa la validación también sale escapado al panel
  const h = F.editsHtml(r.proyecto.edits, null);
  assert.deepEqual(htmlSeguro(h), []);
  assert.doesNotMatch(h, /NaN|undefined/);
});

test('SEG-02: números inválidos (1e999 = Infinity) rechazan el proyecto entero', () => {
  const r = PV.validar(fx('proyecto_numeros_invalidos.pista.json'));
  assert.equal(r.ok, false); assert.equal(r.proyecto, null);
  assert.ok(r.errores.some(e => /wps/.test(e)), r.errores.join(' | '));
  for (const x of [NaN, Infinity, -Infinity]) {
    const st = { app: 'generador-de-pistas', view: [-53, -67, 14], entorno: { densidad: x } };
    const rr = PV.validar(st); assert.equal(rr.ok, false); assert.ok(rr.errores.some(e => /entorno\.densidad: número inválido/.test(e)));
    const re = PV.validar({ app: 'generador-de-pistas', edits: [{ kind: 'bump', d: 10, h: x, len: 5 }] });
    assert.equal(re.ok, true); assert.equal(re.proyecto.edits.length, 0, 'cambio con número no finito: descartado');
  }
});

test('SEG-02: tipos inválidos y claves peligrosas rechazan el proyecto con errores claros', () => {
  const r = PV.validar(fx('proyecto_tipos_invalidos.pista.json'));
  assert.equal(r.ok, false);
  const t = r.errores.join(' | ');
  for (const re of [/mode: modo desconocido/, /inputs: control con nombre inválido "__proto__"/, /inputs\.density: valor inválido/, /edits: tiene que ser una lista/, /rect: área inválida/, /renderOverrides\.ac\.global\.exp: número inválido/]) assert.match(t, re);
  assert.equal(PV.validar(null).ok, false);
  assert.equal(PV.validar([]).ok, false);
  assert.match(PV.validar({ app: 'otra' }).errores[0], /No es un proyecto del generador/);
  assert.equal(PV.validar({ app: 'generador-de-pistas', view: [100, 0, 14] }).ok, false, 'latitud fuera de rango');
});

test('SEG-02: rangos razonables en cambios', () => {
  const ok = e => PV.motivoEdit(e, Object.keys(SURF)) === null;
  assert.ok(ok({ kind: 'raise', d0: 0, d1: 0, h: 1, r: 30 }));
  assert.ok(!ok({ kind: 'raise', d0: 0, d1: 0, h: 1e9 }), 'altura absurda');
  assert.ok(!ok({ kind: 'bank', d0: 0, d1: 10, deg: 400 }), 'inclinación > 90°');
  assert.ok(!ok({ kind: 'width', d0: 0, d1: 10, w: -3 }), 'ancho negativo');
  assert.ok(!ok({ kind: 'surface', d0: 0, d1: 10, key: 'LAVA' }), 'superficie desconocida');
  assert.ok(!ok({ kind: 'jump', d: 10, h: 1 }), 'salto sin largo');
  assert.ok(!ok({ kind: 'smooth' }), 'sin tramo');
  assert.ok(ok({ kind: 'bank', d: 120, int: 1, side: 'auto' }), 'banco de ripio viejo (se migra después)');
});

test('SEG-02: un proyecto legítimo viejo (sin schema ni meta) sigue cargando entero', () => {
  const st = fx('proyecto_legado_pisos.pista.json'), antes = JSON.stringify(st);
  const r = PV.validar(st, { surfaces: Object.keys(SURF) });
  assert.equal(r.ok, true, r.errores.join(' | '));
  assert.deepEqual(r.avisos, []);
  assert.equal(r.proyecto.edits.length, st.edits.length);
  assert.equal(r.proyecto.placed.length, st.placed.length);
  assert.equal(r.proyecto.schema, 1, 'sin campo schema = esquema 1');
  const { schema, ...resto } = r.proyecto; assert.equal(JSON.stringify(resto), antes, 'la migración no cambia ningún dato');
  // y los cambios típicos que arma el editor también pasan
  const tipicos = [{ kind: 'raise', d0: 100, d1: 300, h: 0, h1: 2, f0: 25, f1: 25, lv: 2, puente: true }, { kind: 'ruts', d0: 0, d1: 90, D: 0.14, rw: 0.23, sep: 1.56, irr: 0.4, ramp: 15 },
    { kind: 'section', d0: 0, d1: 50, side: 'both', ditch: null, wf: null, berm: 0.5, talud: 2, alto: null, eros: null, suav: null }, { kind: 'rasante', type: 'cresta', d: 40, h: 1, lenIn: 30, top: 5, lenOut: 30, pIn: 1, pOut: 1, round: 0.5 },
    { kind: 'profile', pts: [{ d: 0, h: 1, lock: true }, { d: 50, h: 2 }], interp: 'pchip', vc: 30, blend: 15 }, { kind: 'shape', d: 50, dx: 2, dy: -1, r: 40 }, { kind: 'lock', d: 10, h: 0.3, ref: 'dato', r: 25 },
    { kind: 'barr', d0: 0, d1: 50, tipo: 'guard', side: 'both', off: 0.7 }, { kind: 'flat', d0: 0, d1: 20, ref: 'abs', h: 2, k: 1, f: 25 }, { kind: 'grade', d0: 0, d1: 50, dh: 3, f: 25 }];
  const rt = PV.validar({ app: 'generador-de-pistas', edits: tipicos });
  assert.deepEqual(rt.avisos, []); assert.equal(rt.proyecto.edits.length, tipicos.length);
});

test('SEG-02: loadProject valida antes de tocar la interfaz (inválido = nada cambia)', async () => {
  const body = grab(app, 'async function loadProjectG(st)'); // loadProject(st) = loadProjectG(st) con la vista 3D en pausa (REABRIR-40KM)
  const llamadas = [];
  const espia = n => (...a) => { llamadas.push(n); return { style: {}, dataset: {}, onchange() {} }; };
  const stubs = { ProyectoValida: PV, SURF, setTimeout: fn => fn(), setExportMaterialMode: espia('setExportMaterialMode'), RenderProfiles: { setOverrides: espia('setOverrides') },
    document: { getElementById: espia('getElementById') }, $: espia('$'), setMode: espia('setMode'), log: espia('log'), S: { edits: ['previo'] }, ED: {}, G: {}, Recon: {}, resetReconAssist: espia('resetReconAssist'), renderReconPanel: espia('renderReconPanel') };
  const loadProject = new Function(...Object.keys(stubs), body + '\nreturn loadProjectG;')(...Object.values(stubs));
  for (const f of ['proyecto_numeros_invalidos.pista.json', 'proyecto_tipos_invalidos.pista.json']) {
    await assert.rejects(loadProject(fx(f)), /datos inválidos y no se cargó nada/);
  }
  await assert.rejects(loadProject({ app: 'otra' }), /No es un proyecto del generador/);
  assert.deepEqual(llamadas, [], 'no se tocó ningún control');
  assert.deepEqual(stubs.S.edits, ['previo'], 'el estado anterior queda igual');
});

test('SEG-03: metadatos de guardado y aviso de versión', () => {
  const B = { id: 'abc123', version: '2026.12.13+abc1234', base: '0123456789abcdef', commit: 'fedcba9876543210' };
  const m = PV.metadatos(B, 'gen-1');
  assert.deepEqual(m, { appVersion: B.version, commit: B.commit, buildId: 'abc123', idGeneracion: 'gen-1' });
  assert.equal(PV.metadatos({ version: 'x', base: 'b0' }).commit, 'b0', 'sin commit de GitHub usa la base de compilación');
  assert.equal(V.PROYECTO_SCHEMA, PV.SCHEMA); assert.ok(PV.SCHEMA >= 2);
  // mismo build: sin aviso
  assert.equal(PV.avisoVersion({ schema: PV.SCHEMA, meta: m }, B), null);
  // otra versión de la app
  const otro = PV.avisoVersion({ schema: PV.SCHEMA, meta: { appVersion: '2026.11.25+05c9d68', commit: '601473e0f00b' } }, B);
  assert.match(otro, /2026\.11\.25\+05c9d68 \(commit 601473e\) y esta es la 2026\.12\.13\+abc1234/);
  // proyecto viejo sin datos
  assert.match(PV.avisoVersion(fx('proyecto_legado_pisos.pista.json'), B), /versión anterior de la app.*se abre igual/);
  // formato más nuevo: avisa, no bloquea
  const nuevo = { app: 'generador-de-pistas', schema: PV.SCHEMA + 1, meta: m };
  assert.match(PV.avisoVersion(nuevo, B), /formato más nuevo/);
  assert.equal(PV.validar(nuevo).ok, true);
  assert.equal(PV.validar({ app: 'generador-de-pistas', schema: 'x' }).ok, false);
});

test('SEG-03: id de generación estable por generación y nuevo al regenerar', () => {
  S.result = null; assert.equal(F.idGeneracionActual(), null);
  S.result = { genId: 1 }; const a = F.idGeneracionActual(), a2 = F.idGeneracionActual();
  assert.ok(typeof a === 'string' && a.length >= 8); assert.equal(a, a2);
  S.result = { genId: 2 }; assert.notEqual(F.idGeneracionActual(), a);
  S.result = null;
});

// Auditoría 14/12 (calidad de tests): las mutaciones «sin clase on en el cambio activo» y «lista vacía sin mensaje» en
// editsHtml pasaban todos los tests. Este fija la estructura que usa renderEdits (data-k = índice, .on = activo).
test('editsHtml: un renglón por cambio con su índice, el activo marcado y mensaje si no hay cambios', () => {
  const L = [{ kind: 'bump', d: 1500, h: 0.4, len: 8 }, { kind: 'pothole', d: 250, h: 0.3, len: 6 }];
  const h = F.editsHtml(L, L[1]);
  assert.deepEqual([...h.matchAll(/<div class="edit( on)?" data-k="(\d+)">/g)].map(m => [m[2], !!m[1]]), [['0', false], ['1', true]]);
  assert.deepEqual([...h.matchAll(/<button class="x" data-k="(\d+)"/g)].map(m => m[1]), ['0', '1']);
  assert.match(h, /1\.50 km/); assert.match(h, /0\.25 km/);
  assert.doesNotMatch(F.editsHtml(L, null), / on"/);
  assert.equal(F.editsHtml([], null), '<div class="mut">Todavía no hay cambios.</div>');
});
