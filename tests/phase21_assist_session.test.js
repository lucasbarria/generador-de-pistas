// Regresión de estado pegajoso: SYNTHETIC TEST DATA. Prueba la sesión centralizada
// usada por app.js al cambiar de proyecto/recorrido, sin tocar ediciones legítimas.
const test = require('node:test');
const assert = require('node:assert/strict');

const A = require('../src/recon/assist.js');
const M = require('../src/recon/model.js');

function project(name) {
  const p = M.blankProject({ name: 'SYNTHETIC TEST DATA · ' + name });
  M.setRoute(p, [[-54.6, -67.2], [-54.609, -67.2]], { kind: 'synthetic-test-data', label: 'SYNTHETIC TEST DATA' });
  p.route.lengthMeters = 1000;
  return p;
}

function opts() {
  return {
    surface: [
      { d: 0, materialClass: 'GRAVEL', provenance: 'measured', ref: 'SYNTH-s0' },
      { d: 400, materialClass: 'GRAVEL', provenance: 'measured', ref: 'SYNTH-s400' },
      { d: 410, materialClass: 'DIRT', provenance: 'estimated', ref: 'SYNTH-s410' },
      { d: 460, materialClass: 'GRAVEL', provenance: 'measured', ref: 'SYNTH-s460' },
    ],
    profile: [
      { d: 0, elevation: 100, provenance: 'measured', ref: 'SYNTH-p0' },
      { d: 8, elevation: 103.2, provenance: 'measured', ref: 'SYNTH-p8' },
    ],
    vegetation: [{ d0: 100, d1: 220, mode: 'procedural', value: 'grass', provenance: 'estimated', ref: 'SYNTH-v1' }],
    osm: [{ d0: 130, d1: 190, cover: 'forest', ref: 'SYNTH-o1' }],
    slopes: [{ d0: 300, d1: 380, ratio: 0.1, provenance: 'estimated', ref: 'SYNTH-sl1' }],
    reviews: [{ d0: 400, d1: 460, materialClass: 'DIRT', status: 'approved', ref: 'SYNTH-r1' }],
    config: { uniformMeters: 300, minTransitionMeters: 25, slopeMin: 0.3, slopeMax: 4 },
  };
}

test('cambiar de proyecto limpia issues/planes y bloquea planes calculados con evidencia vieja', () => {
  const session = A.createAssistSession();
  const first = project('uno');
  session.sources = A.detectIssues(first, { points: first.route.points, lengthMeters: 1000 }, opts());
  session.sources._issues = session.sources;
  assert.ok(session.sources._issues.length > 0, 'el primer proyecto tiene problemas detectados');
  const issue = session.sources._issues[0];
  const plan = A.planFix(first, issue, Object.assign({}, opts(), { session }));
  assert.equal(plan.sessionGeneration, 0);
  const engine = A.memoryEngine();
  const applied = A.applyFix(first, plan, engine, { routeLength: 1000, session });
  assert.equal(applied.applied, true);
  session.plans.set(issue.id, plan);
  session.applied.set(issue.id, applied);

  const generation = A.resetAssistSession(session);
  assert.equal(generation, 1);
  assert.equal(session.sources, null);
  assert.equal(session.plans.size, 0);
  assert.equal(session.applied.size, 0);

  const second = project('dos');
  const legit = { id: 'legitimo', kind: 'surface', d0: 0, d1: 10, key: 'GRAVEL' };
  const engine2 = A.memoryEngine({ edits: [legit] });
  assert.throws(
    () => A.applyFix(second, plan, engine2, { routeLength: 1000, session }),
    /obsoleto|otro proyecto/i,
  );
  assert.deepEqual(engine2.snapshot().edits, [legit], 'no se borraron las ediciones del proyecto nuevo');
  assert.throws(
    () => A.undoFix(second, applied.undoToken, engine2, { routeLength: 1000, session }),
    /obsoleto|otro proyecto/i,
  );
});

test('createAssistSession devuelve mapas vacíos y reset es idempotente sobre el nuevo estado', () => {
  const session = A.createAssistSession();
  assert.equal(session.sources, null);
  assert.equal(session.plans.size, 0);
  assert.equal(session.applied.size, 0);
  assert.equal(session.generation, 0);
  A.resetAssistSession(session);
  assert.equal(session.generation, 1);
  assert.equal(session.sources, null);
});
