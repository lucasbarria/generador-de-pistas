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

function copyFixture(dest) {
  fs.mkdirSync(dest, { recursive: true });
  fs.mkdirSync(path.join(dest, 'src'), { recursive: true });
  fs.copyFileSync(path.join(root, 'build.py'), path.join(dest, 'build.py'));
  for (const name of ['core.js', 'template.html', 'rgmask.js', 'exportkit.js', 'app.js', 'editor3d.js', 'objetos.js', 'entorno.js', 'render_profiles.js']) {
    fs.copyFileSync(path.join(root, 'src', name), path.join(dest, 'src', name));
  }
  for (const dir of ['vendor', 'recon']) {
    fs.cpSync(path.join(root, 'src', dir), path.join(dest, 'src', dir), { recursive: true });
  }
  fs.cpSync(path.join(root, 'config', 'render'), path.join(dest, 'config', 'render'), { recursive: true });
  const tfDir = 'assets_fuente/texturas_fotos/20261123_tarea_f_cunetas';
  const assets = ['config/parametros_fisicos.json', 'docs/manifiesto_canales_ao_rough_h.json',
    'assets_fuente/texturas_rbr/det_ripio_T.dds'];
  for (const name of ['tf_cordon_ripio', 'tf_cuneta_fondo', 'tf_cuneta_pared', 'tf_pasto_ralo', 'tf_coiron', 'tf_transicion']) {
    assets.push(`${tfDir}/${name}_1k.dds`);
  }
  for (const rel of assets) {
    const target = path.join(dest, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(root, rel), target);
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
  const r = spawnSync('python', ['build.py'], {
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

test('BUILD-1: base sigue al commit real aunque no cambie el id del bundle', () => {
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
    assert.match(fs.readFileSync(path.join(dest, 'index.html'), 'utf8'), new RegExp(b.id));

    const badGit = fakeGit(dest, 'git-bad', false);
    const c = runBuild(dest, { BUILD_GIT: badGit, BUILD_NO_GIT: '1' });
    assert.equal(c.base, null, 'sin Git no se inventa un hash');
    assert.equal(c.baseStatus, 'unavailable');
    assert.equal(c.id, a.id);
  } finally {
    fs.rmSync(dest, { recursive: true, force: true });
  }
});
