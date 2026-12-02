const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const D = require('../src/recon/ao_diagnostic.js');
const root = path.join(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'docs', 'manifiesto_canales_ao_rough_h.json'), 'utf8'));

function canvasWithMean(channels) {
  const mean = channels.map(c => Math.round(c.mean));
  return {
    width: 2, height: 2,
    getContext() {
      return {
        getImageData() {
          const data = new Uint8ClampedArray(2 * 2 * 4);
          for (let i = 0; i < 4; i++) {
            data[i * 4] = mean[0];
            data[i * 4 + 1] = mean[1];
            data[i * 4 + 2] = mean[2];
            data[i * 4 + 3] = 255;
          }
          return { data };
        },
      };
    },
  };
}

function presetItems() {
  return manifest.files.map(f => ({
    name: f.file.replace(/\.png$/i, '.dds'),
    sourceName: f.file,
    cv: canvasWithMean(f.channels),
    pre: true,
  }));
}

test('AO-1: los ítems .dds del preset se reconocen y se comparan con el manifiesto', () => {
  const got = presetItems();
  const items = D.aoDiagnosticItems(got);
  assert.equal(items.length, 4);
  assert.ok(items.every(i => /\.png$/i.test(i.sourceName)));
  const logs = [];
  const report = D.reportAoRoughH(got, manifest, (msg, cls) => logs.push({ msg, cls }));
  assert.equal(report.measured.length, 4);
  assert.equal(report.ok, true);
  assert.equal(report.status, 'unknown');
  assert.equal(logs.length, 1);
  assert.match(logs[0].msg, /NO se usan como AO\/rugosidad\/altura/);
  assert.equal(logs[0].cls, '');
});

test('AO-1: también acepta el nombre .png del blob leído', () => {
  const got = manifest.files.slice(0, 1).map(f => ({ name: f.file, cv: canvasWithMean(f.channels) }));
  const report = D.reportAoRoughH(got, manifest);
  assert.equal(report.measured.length, 1);
  assert.equal(report.items[0].sourceName, manifest.files[0].file);
  assert.equal(report.ok, true);
});

test('AO-1: la integración en app.js pasa sourceName y llama al diagnóstico al cargar el preset', () => {
  const app = fs.readFileSync(path.join(root, 'src', 'app.js'), 'utf8');
  assert.match(app, /sourceName: n \+ '\.png'/);
  assert.match(app, /if \(got\.length\) reportAoRoughH\(got\)/);
  assert.match(app, /function reportAoRoughH\(got\) \{ return Recon\.reportAoRoughH\(got, AO_ROUGH_MANIFEST, log\); \}/);
});

test('AO-1: el módulo de diagnóstico no asigna slots PBR', () => {
  const diagnostic = fs.readFileSync(path.join(root, 'src', 'recon', 'ao_diagnostic.js'), 'utf8');
  assert.doesNotMatch(diagnostic, /\baoMap\s*[:=]|\broughnessMap\s*[:=]|\bmetalnessMap\s*[:=]/);
  assert.doesNotMatch(diagnostic, /MeshStandardMaterial|MeshPhysicalMaterial/);
});
