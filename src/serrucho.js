// ---------- SERRUCHO EDITABLE (UX M4, 22/12/2026) ----------
// Un solo dato: S.edits { kind: 'serr', d0, d1, h, onda, ramp, lado? }. h = amplitud (m, la mitad de valle a cresta), onda = separación entre
// crestas (m), ramp = metros de entrada y de salida. La forma la pone LATERAL (src/lateral.js, zSerr), igual que lomos y baches de un lado.
// Los AUTOMÁTICOS (frenada y aceleración de cada curva cerrada, Core.frenadas) no se copian al proyecto. Cuando se toca uno, una edición lo
// reemplaza (con `off: true`, solo lo saca) y se sabe cuál es por: auto: 'f' · curva = m del punto más cerrado de la curva (se busca a menos de 15 m)
// · b0, b1 = hasta dónde llegaba (qué rehacer y repintar).
// OJO: las «zonas de serrucho al azar» (RELIEF.serrZonas) NO llegan al camino: RELIEF.at compara un objeto con > 0 (hallazgo del 14/12,
// tests/ux08_geo_interruptores.test.js; activarlas cambia la salida de todos los proyectos: decisión de Lucas). Por eso acá no aparecen.
// «Restaurar» = borrar esa edición. Si el automático ya no existe (cambió el recorrido), la edición queda como un serrucho a mano; con off no hace nada.
// Puro (sin DOM ni azar).
(function (G) {
  'use strict';
  const L = typeof module !== 'undefined' && module.exports ? require('./lateral.js') : G.LATERAL, R = L.SERR, DEF = { h: 0.012, onda: 1.5, ramp: 6 };
  const fin = x => typeof x === 'number' && Number.isFinite(x), cl = (v, [a, b]) => Math.max(a, Math.min(b, v)), r3 = v => +v.toFixed(3);
  const es = e => !!e && e.kind === 'serr';
  // ¿la edición e es la del automático a? (a = { ref })
  const casa = (e, a) => es(e) && !!e.auto && Math.abs(e.curva - a.ref) < 15;
  // automáticos que el camino no tiene que hacer: null = ninguno (nada cambia)
  function quitados(edits) { const f = (edits || []).filter(e => es(e) && e.auto && fin(e.curva)).map(e => e.curva); return f.length ? { f } : null; }
  function nuevo(d0, d1) { const a = Math.min(d0, d1), b = Math.max(d1, d0, a + R.largo[0]); return { kind: 'serr', d0: r3(a), d1: r3(b), h: DEF.h, onda: DEF.onda, ramp: r3(cl(Math.min(DEF.ramp, (b - a) / 3), R.ramp)) }; }
  // edición que reemplaza a un automático, con sus mismos valores. a = { ref, d0, d1, h, onda, ramp, b0, b1 }
  function deAuto(a) { const d1 = Math.max(a.d1, a.d0 + R.largo[0]); return { kind: 'serr', auto: 'f', curva: r3(a.ref), b0: r3(a.b0), b1: r3(a.b1), d0: r3(a.d0), d1: r3(d1), h: +cl(a.h, R.h).toFixed(4), onda: +cl(a.onda, R.onda).toFixed(2), ramp: +cl(a.ramp, R.ramp).toFixed(1) }; }
  // cambia un valor, siempre dentro de rango (fuera de rango el proyecto descartaría la edición al abrirlo). 'largo' mueve el final.
  function campo(e, k, v, total) { if (!fin(v)) return e; const T = total > 0 ? total : Infinity, m = R.largo[0];
    if (k === 'd0') e.d0 = Math.max(0, Math.min(v, e.d1 - m)); else if (k === 'd1' || k === 'largo') e.d1 = Math.min(Math.max(k === 'd1' ? v : e.d0 + v, e.d0 + m), Math.max(T, e.d0 + 0.5)); else if (R[k]) e[k] = cl(v, R[k]); return e; }
  // copia suelta (a mano) de una edición
  function suelta(e) { const q = JSON.parse(JSON.stringify(e)); for (const k of ['auto', 'curva', 'b0', 'b1', 'off']) delete q[k]; return q; }
  // todos los serruchos del camino, ordenados: { tipo: 'auto' | 'mod' | 'off' | 'manual', d0, d1, h, onda, lado?, a? (automático), e? (edición) }
  function lista(autos, edits) { const out = [], usadas = new Set();
    for (const a of autos || []) { const e = (edits || []).filter(e => casa(e, a) && !(autos || []).some(o => Math.abs(o.ref - e.curva) < Math.abs(a.ref - e.curva)))[0]; // el automático más cercano a su referencia, como Core.frenadaDe
      if (!e || usadas.has(e)) { out.push({ tipo: 'auto', d0: a.d0, d1: a.d1, h: a.h, onda: a.onda, a }); continue; }
      usadas.add(e); out.push({ tipo: e.off ? 'off' : 'mod', d0: e.off ? a.d0 : e.d0, d1: e.off ? a.d1 : e.d1, h: e.h, onda: e.onda, ...(e.lado ? { lado: e.lado } : {}), a, e }); }
    for (const e of edits || []) if (es(e) && !usadas.has(e)) out.push({ tipo: e.off ? 'off' : 'manual', d0: e.d0, d1: e.d1, h: e.h, onda: e.onda, ...(e.lado ? { lado: e.lado } : {}), e });
    return out.sort((p, q) => p.d0 - q.d0 || p.d1 - q.d1); }
  // lado que cambia entre dos listas de ediciones para cada serrucho distinto: 'L' | 'R' | 'los dos'. Un automático que se toca por primera vez o se
  // restaura cambia los dos lados; si ya tenía lado y lo conserva, cambia solo ese.
  function ladoCambio(e, A, B) { if (!e.auto) return e.lado || 'los dos'; const q = X => X.find(x => es(x) && x.auto === e.auto && x.curva === e.curva), a = q(A), b = q(B); return a && b && a.lado && a.lado === b.lado ? a.lado : 'los dos'; }
  // automáticos que aparecen o desaparecen entre dos listas: tramos [b0, b1]
  function autosCambio(A, B) { const k = e => e.auto + '|' + (e.curva ?? ''), f = X => new Map((X || []).filter(e => es(e) && e.auto).map(e => [k(e), e])), a = f(A), b = f(B), out = [];
    for (const [x, y] of [[a, b], [b, a]]) for (const [i, e] of x) if (!y.has(i)) out.push([e.b0 ?? e.d0, e.b1 ?? e.d1]); return out; }
  const API = { DEF, RANGO: R, es, casa, quitados, nuevo, deAuto, campo, suelta, lista, ladoCambio, autosCambio };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.SERRUCHO = API;
})(typeof window !== 'undefined' ? window : globalThis);
