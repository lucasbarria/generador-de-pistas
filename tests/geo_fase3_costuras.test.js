// Fase 3 · validador geométrico: costuras (rajas y huecos entre calzada, banquina, cuneta y talud), triángulos aguja,
// calzadas que se pisan (trazado de entrada imposible) y separación entre el borde de los costados y el terreno.
const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../tools/geo_validador.js');
const E = require('./escenarios/construir.js');
const Core = V.cargarCore();
const esc = id => E.escenarios().find(x => x.id === id);

test('calzadas que se pisan: el validador lo marca y buildRoute devuelve el aviso (no bloquea)', () => {
  const malo = E.construir({ id: 'z6', tipo: 'zigzag', params: { gap: 6, Rvuelta: 16, pendLat: 0.1 } }); // 6 m entre ejes, ancho 7 m
  const r = Core.buildRoute(malo.args), M = V.validar(r, malo.pts);
  assert.ok(V.defectos(M).includes('CALZADAS_SE_PISAN') && M.calzadasPisanM > 0.9 && M.calzadasPisanM < 1.1, JSON.stringify([V.defectos(M), M.calzadasPisanM]));
  assert.equal(r.avisosTrazado.length, 1, JSON.stringify(r.avisosTrazado));
  const z = r.avisosTrazado[0];
  assert.ok(z.solape > 0.9 && z.d1 > z.d0 && z.otroD0 > z.d1 && /se pisan.*km 0,000/.test(z.texto), JSON.stringify(z));
  assert.ok(r.meshes.length > 10, 'la pista se construye igual');
  // 20 m entre ejes: sin aviso
  for (const id of ['zigzag_20', 'zigzag_14', 'horquilla_R5']) { const e = esc(id), q = Core.buildRoute(e.args); assert.deepEqual(q.avisosTrazado, [], id); assert.equal(V.validar(q, e.pts).calzadasSePisan, 0, id); }
  assert.deepEqual(Core.calzadasSePisan({ C: [[0, 0]], W: [7], dist: [0], n: 1 }), []);
});

test('el generador del barrido ya no arma calzadas que se pisan (antes: semillas 28 y 49)', () => {
  for (const s of [27, 28, 49]) { const e = E.aleatorio(s), p = e.params;
    assert.ok(p.gap.every(g => g >= p.width + 2 - 1e-9), `semilla ${s}: ${p.gap} con ancho ${p.width}`);
    const M = V.correr(Core, e); assert.deepEqual(V.defectos(M), [], `semilla ${s}: ${JSON.stringify(V.defectos(M))}`); }
});

test('costuras: rajas y huecos inyectados se detectan; los escenarios rectos no tienen ninguno', () => {
  const e = esc('lomo'), r = Core.buildRoute(e.args), M0 = V.validar(r, e.pts);
  assert.equal(M0.rajasBorde, 0); assert.equal(M0.huecos, 0); assert.equal(M0.carasAguja, 0);
  // raja: el borde interno de una banquina (comparte el borde con la calzada) se levanta 5 cm en un vértice
  const g = r.meshes.find(m => !m.road && m.ri && m.v.some(v => Math.abs(Math.abs(v[1]) - 3.5) < 0.01 && v[0] > 150 && v[0] < 250));
  const k = g.v.findIndex(v => Math.abs(Math.abs(v[1]) - 3.5) < 0.01 && v[0] > 150 && v[0] < 250); g.v[k] = [g.v[k][0], g.v[k][1], g.v[k][2] + 0.05];
  const M1 = V.validar(r, e.pts);
  assert.ok(M1.rajasBorde >= 1 && Math.abs(M1.rajaDzMax - 0.05) < 0.002 && V.defectos(M1).includes('RAJA'), JSON.stringify([M1.rajasBorde, M1.rajaDzMax]));
  // hueco: se sacan las caras de un tramo de pasto en el medio de la malla
  const r2 = Core.buildRoute(e.args), p = r2.meshes.find(m => m.mat === 'grass' && m.ri && !m.blend && m.v.some(v => v[0] > 190 && v[0] < 194));
  const fuera = new Set(p.f.map((f, i) => [f, i]).filter(([f]) => { const v = p.v[f[0]]; return v[0] > 190 && v[0] < 194; }).map(([, i]) => i));
  assert.ok(fuera.size > 4); p.f = p.f.filter((_, i) => !fuera.has(i));
  const M2 = V.validar(r2, e.pts);
  assert.ok(M2.huecos > 0 && V.defectos(M2).includes('HUECO'), JSON.stringify([M2.huecos, M2.huecoEjemplo]));
});

test('GEO-02 (techo de altura junto a otro tramo): la primera columna del costado no se despega de la calzada propia', () => {
  // semilla 9 (ladera 28 %, horquilla de R ≈ 8 m): antes, 1656 puntos de raja de hasta 1,86 m entre la calzada y el costado
  for (const s of [9, 19, 30, 48]) { const M = V.correr(Core, E.aleatorio(s)); assert.equal(M.rajasBorde, 0, `semilla ${s}: raja ${M.rajaDzMax} m ${JSON.stringify(M.rajaEjemplo)}`);
    assert.equal(M.solapeEncima, 0, `semilla ${s}: solape`); }
});

test('borde de los costados contra el terreno: se mide (limitación conocida con ladera fuerte)', async () => {
  const plano = esc('lomo'), rp = Core.buildRoute(plano.args), Tp = await V.terrenoDe(Core, plano, rp);
  assert.ok(Tp.bordes > 300 && Tp.terrenoMenosBordeMin > -0.3, JSON.stringify(Tp));
  // recta con ladera del 25 %: la grilla de 4 m del terreno se hunde bajo el contratalud y queda una zanja detrás del borde
  const lad = E.construir({ id: 'l25', tipo: 'recta', params: { largo: 400 } }); lad.args.height = (x, y) => 100 + 0.25 * y;
  const rl = Core.buildRoute(lad.args), Tl = await V.terrenoDe(Core, lad, rl);
  assert.ok(Tl.terrenoMenosBordeMin < -0.5 && Tl.separados20cm > 100, `si esto falla, la zanja se arregló: actualizar RESULTADOS_VALIDADOR_GEOMETRICO.md (${JSON.stringify(Tl)})`);
});
