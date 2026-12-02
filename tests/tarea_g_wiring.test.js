// Tarea G (integración): el exportador de app.js debe tomar la curva y las props del perfil,
// no numeros hardcodeados. No ejecuta la app: inspecciona el código real y el template.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'src', 'app.js'), 'utf8');
const tpl = fs.readFileSync(path.join(root, 'src', 'template.html'), 'utf8');
const ac = JSON.parse(fs.readFileSync(path.join(root, 'config', 'render', 'ac.json'), 'utf8'));
const rbr = JSON.parse(fs.readFileSync(path.join(root, 'config', 'render', 'rbr.json'), 'utf8'));

test('G-1: buildZip exige perfiles AC y RBR antes de escribir el ZIP', () => {
  assert.ok(app.includes("if (typeof RenderProfiles !== 'undefined') RenderProfiles.guardExport(RP_AC);"));
  assert.ok(app.includes("if (typeof RenderProfiles !== 'undefined') RenderProfiles.guardExport(RP_RBR);"));
  assert.ok(app.includes("Falta el módulo de perfiles de render (config/render/ac.json). Exportación bloqueada."));
  assert.ok(app.includes("Falta el módulo de perfiles de render (config/render/rbr.json). Exportación bloqueada."));
});

test('G-2: renderOverrides entra y sale del proyecto', () => {
  assert.ok(app.includes("renderOverrides: (typeof RenderProfiles !== 'undefined' ? RenderProfiles.serializeOverrides() : {})"));
  assert.ok(app.includes("if (typeof RenderProfiles !== 'undefined') RenderProfiles.setOverrides(st.renderOverrides || {});"));
});

test('G-3: ext_config.ini concatena el bloque del perfil sin duplicar secciones', () => {
  assert.ok(app.includes("const extra = (typeof RenderProfiles !== 'undefined') ? RenderProfiles.extConfig(RP_AC, baseExt) : '';"));
  assert.ok(app.includes("await add(trPrefix + 'extension/ext_config.ini', baseExt + (extra ? '\\r\\n' + extra : '')"));
});

test('G-4: KN5 y albedo leen el perfil; el shader aprobado no se toca', () => {
  assert.ok(app.includes("return RenderProfiles.kn5Props(RenderProfiles.normalizeClase(mat || '', RP_AC), RP_AC);"));
  assert.ok(app.includes("out = RenderProfiles.albedo('calzada', out, RP_AC);"));
  assert.ok(app.includes("return RenderProfiles.albedo('calzada', src, RP_AC);"));
  assert.ok(app.includes("D ? { shader: 'ksMultilayer_fresnel_nm', alpha: false }"));
  assert.doesNotMatch(app, /const SOIL_GAIN\s*=\s*0\.44/);
  assert.ok(app.includes("const SOIL_GAIN = SOIL_CAL ? SOIL_CAL.albedoGain : 1;"));
});

test('G-5: el módulo se inyecta antes de la app y los JSON traen la calibración v9', () => {
  assert.ok(tpl.includes('/*RENDER_MODULE*/'));
  assert.ok(tpl.indexOf('/*RENDER_MODULE*/') < tpl.indexOf('/*APP*/'));
  assert.equal(ac.default.albedoGain, 0.44);
  assert.equal(ac.default.contrast, 1.45);
  assert.equal(ac.default.pivot, 160);
  assert.equal(ac.default.ksAmbient, 0.26);
  assert.equal(ac.default.ksDiffuse, 0.4);
  assert.equal(ac.global.exposure, 0.74);
  assert.equal(ac.restricciones.ksDiffuseMin, 0.3);
  assert.equal(rbr.default.albedoGain, 1);
  assert.equal(rbr.extConfig.incluirGlobal, false);
});
