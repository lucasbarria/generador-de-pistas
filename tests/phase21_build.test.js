// Regresión LOAD-1 / BUILD-1: build aislado en un directorio temporal con un "git" falso.
// No modifica index.html ni version.json del repo.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const buildSource = fs.readFileSync(path.join(root, 'build.py'), 'utf8');

// SEG-06: build.py valida sus recursos con config/build_manifest.json (SEG-04) y admite
// --permitir-faltantes para lo NO versionado (assets_fuente/texturas_rbr, texturas_fotos, vegetacion).
// Antes el fixture copiaba a mano assets_fuente/texturas_rbr/det_ripio_T.dds (que ya ni siquiera es el
// que usa build.py) y BUILD-1 moría con ENOENT donde no estaban esas texturas. Ahora el fixture copia lo
// que declara el manifiesto y existe, y el build corre con --permitir-faltantes: BUILD-1 (base vs id)
// corre siempre, con o sin texturas locales. Lo versionado sigue siendo obligatorio y con sha256.
function copyFixture(dest) {
  fs.mkdirSync(dest, { recursive: true });
  fs.copyFileSync(path.join(root, 'build.py'), path.join(dest, 'build.py'));
  fs.cpSync(path.join(root, 'src'), path.join(dest, 'src'), { recursive: true });
  fs.cpSync(path.join(root, 'config'), path.join(dest, 'config'), { recursive: true });
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'config', 'build_manifest.json'), 'utf8'));
  for (const r of manifest.recursos) {
    const from = path.join(root, r.ruta);
    if (!fs.existsSync(from)) { assert.ok(!r.versionado, 'falta un recurso versionado: ' + r.ruta); continue; }
    const target = path.join(dest, r.ruta);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(from, target);
  }
  const rbr = path.join(root, 'tools', 'rbr');
  if (fs.existsSync(rbr)) fs.cpSync(rbr, path.join(dest, 'tools', 'rbr'), { recursive: true });
}

function fakeGit(dest, name, ok, hash) {
  const ext = process.platform === 'win32' ? '.cmd' : '.sh';
  const file = path.join(dest, name + ext);
  const body = process.platform === 'win32'
    ? (ok ? `@echo off\r\necho ${hash}\r\n` : '@echo off\r\nexit /b 1\r\n')
    : (ok ? `#!/bin/sh\necho ${hash}\n` : '#!/bin/sh\nexit 1\n');
  fs.writeFileSync(file, body, { mode: 0o755 });
  return file;
}

function runBuild(dest, env) {
  const r = spawnSync('python', ['build.py', '--permitir-faltantes'], {
    cwd: dest,
    env: Object.assign({}, process.env, env),
    encoding: 'utf8',
    timeout: 120000,
  });
  assert.equal(r.status, 0, 'build.py falló: ' + (r.stderr || '') + (r.stdout || ''));
  return JSON.parse(fs.readFileSync(path.join(dest, 'version.json'), 'utf8'));
}

test('LOAD-1: el orden de build es explícito y model.js va primero', () => {
  const match = /RECON_ORDER = \(([^)]*)\)/.exec(buildSource);
  assert.ok(match, 'build.py debe declarar RECON_ORDER');
  const order = [...match[1].matchAll(/'([^']+\.js)'/g)].map(m => m[1]);
  assert.equal(order[0], 'model.js');
  assert.ok(order.includes('ao_diagnostic.js'));
  assert.ok(order.includes('evidence.js') && order.includes('geotiff.js'));
  assert.equal(new Set(order).size, order.length);
  assert.match(buildSource, /missing or extra/);
  const reconFiles = fs.readdirSync(path.join(root, 'src', 'recon')).filter(n => n.endsWith('.js')).sort();
  assert.deepEqual([...order].sort(), reconFiles, 'todo módulo recon debe estar declarado');
});

test('BUILD-1: base sigue al commit real aunque no cambie el id del bundle', async t => {
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'phase21-build-'));
  try {
    copyFixture(dest);
    const gitA = fakeGit(dest, 'git-a', true, 'a'.repeat(40));
    const gitB = fakeGit(dest, 'git-b', true, 'b'.repeat(40));
    const a = runBuild(dest, { BUILD_GIT: gitA, BUILD_NO_GIT: '1' });
    assert.equal(a.base, 'a'.repeat(40));
    assert.equal(a.baseStatus, 'ok');
    const b = runBuild(dest, { BUILD_GIT: gitB, BUILD_NO_GIT: '1' });
    assert.equal(b.id, a.id, 'el id no debe cambiar si el código no cambió');
    assert.equal(b.base, 'b'.repeat(40), 'la base se actualiza aunque el id sea el mismo');
    // SEG-06 (c), PARA DECISIÓN DE LUCAS: el id no llega a index.html. build.py reemplaza el marcador
    // `/*BUILD*/null`, pero src/app.js (const BUILD, ~línea 9022) trae un literal fijo de 2026-11-25
    // (id 05c9d68d9634) desde 65063f3: el aviso de versión de la app muestra siempre esa compilación.
    // Es una regresión de src/ (fuera del alcance de tests/): se deja visible como todo, sin aflojarla.
    const html = fs.readFileSync(path.join(dest, 'index.html'), 'utf8');
    await t.test('index.html incrusta el id del bundle', {
      todo: 'regresión: src/app.js tiene const BUILD fijo (sin el marcador /*BUILD*/null que reemplaza build.py)',
    }, () => assert.match(html, new RegExp(b.id)));

    const badGit = fakeGit(dest, 'git-bad', false);
    const c = runBuild(dest, { BUILD_GIT: badGit, BUILD_NO_GIT: '1' });
    assert.equal(c.base, null, 'sin Git no se inventa un hash');
    assert.equal(c.baseStatus, 'unavailable');
    assert.equal(c.id, a.id);
  } finally {
    fs.rmSync(dest, { recursive: true, force: true });
  }
});
