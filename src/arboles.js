// ===== UX M5 (23/12/2026): árboles automáticos editables — datos y reglas (sin interfaz; la interfaz está en arboles_editor.js) =====
// El bosque se genera SIEMPRE igual (Core.buildTrees no mira las ediciones) y después se le aplican los cambios: se sacan los bloques de los árboles
// tocados y los movidos se vuelven a armar en su lugar nuevo, en mallas aparte. Los demás árboles no cambian ni un bit. La misma función se usa al
// generar y al editar en vivo.
// IDENTIDAD: la celda de la grilla (gx, gy) dentro de un «bosque» = semilla (lugar + Variante) y origen del tramo (lat0, lon0). De la celda sale todo
// lo demás (lugar, forma). Si la semilla o el origen cambian, es otro bosque: esos cambios quedan guardados sin aplicarse, y se avisa.
// DATO (S.arbolesEd; campo opcional «arboles» del proyecto; null = sin cambios):
//   { v: 1, g: [{ s: semilla, o: [lat0, lon0], q: [gx, gy, gx, gy…] quitados,
//                 m: [{ c: [gx, gy], f: ficha (bosque.fl), p?: [x, y] lugar nuevo en m del tramo, r?: giro en grados, h?, b?, l?, a? }] }] }
//   h: tamaño (franja del límite del bosque) · b / l: [variante…] de la biblioteca (árbol / tronco caído) · a: ramas hacia el camino. Van en el dato para
//   que un árbol movido siga siendo el mismo aunque después el camino pase por su lugar original.
(function (G) {
  'use strict';
  const MAX = 200000, MAX_MOV = 5000, fin = v => typeof v === 'number' && isFinite(v), ent = v => Number.isInteger(v) && Math.abs(v) < 1e7, D2 = Math.PI / 180;
  const clave = (x, y) => x + ',' + y, copia = D => D ? JSON.parse(JSON.stringify(D)) : null;
  const mismo = (g, F) => g.s === F.seed && Math.abs(g.o[0] - F.o[0]) < 1e-9 && Math.abs(g.o[1] - F.o[1]) < 1e-9;
  const grupo = (D, F) => (D && D.g.find(g => mismo(g, F))) || null;
  const cuantos = g => g ? g.q.length / 2 + g.m.length : 0;
  const giro = r => { const v = +(((r % 360) + 360) % 360).toFixed(2); return v === 360 ? 0 : v; };
  // ---------- validar lo que trae un proyecto ----------
  const biblio = (b, n) => Array.isArray(b) && b.length === n && b.every(v => fin(v) || (typeof v === 'string' && /^[A-Z_0-9]{1,12}$/.test(v)));
  function normalizar(raw, avisos) {
    const av = avisos || []; if (raw == null) return null; if (typeof raw !== 'object' || !Array.isArray(raw.g)) { av.push('datos con un formato desconocido'); return null; }
    const out = []; let mal = 0, n = 0;
    for (const g of raw.g.slice(0, 50)) {
      if (!g || !ent(g.s) || !Array.isArray(g.o) || !fin(g.o[0]) || !fin(g.o[1])) { mal++; continue; }
      const q = [], m = [], v = new Set(); let F = out.find(x => x.s === g.s && x.o[0] === g.o[0] && x.o[1] === g.o[1]); if (F) { mal++; continue; }
      for (const e of Array.isArray(g.m) ? g.m : []) {
        const c = e && e.c; if (!Array.isArray(c) || !ent(c[0]) || !ent(c[1]) || !Number.isInteger(e.f) || e.f < 0 || e.f > 511 || v.has(clave(c[0], c[1])) || m.length >= MAX_MOV) { mal++; continue; }
        const x = { c: [c[0], c[1]], f: e.f }; if (e.p != null) { if (!Array.isArray(e.p) || !fin(e.p[0]) || !fin(e.p[1])) { mal++; continue; } x.p = [e.p[0], e.p[1]]; } if (fin(e.r) && giro(e.r)) x.r = giro(e.r); if (!x.p && !x.r) { mal++; continue; }
        if (fin(e.h) && e.h > 0 && e.h <= 1) x.h = e.h; if (biblio(e.b, 4)) x.b = e.b.slice(); if (biblio(e.l, 3)) x.l = e.l.slice();
        if (Array.isArray(e.a) && e.a.length <= 8 && e.a.every(k => Array.isArray(k) && k.length === 3 && k.every(fin))) x.a = e.a.map(k => k.slice()); v.add(clave(c[0], c[1])); m.push(x); n++; }
      const L = Array.isArray(g.q) ? g.q : []; if (L.length % 2) mal++;
      for (let i = 0; i + 1 < L.length; i += 2) { if (!ent(L[i]) || !ent(L[i + 1]) || n >= MAX) { mal++; continue; } const k = clave(L[i], L[i + 1]); if (v.has(k)) { mal++; continue; } v.add(k); q.push(L[i], L[i + 1]); n++; }
      if (q.length || m.length) out.push({ s: g.s, o: [g.o[0], g.o[1]], q, m });
    }
    if (mal) av.push(`${mal} cambio(s) con datos inválidos`); return out.length ? { v: 1, g: out } : null;
  }
  // ---------- cambios (siempre devuelven un dato nuevo) ----------
  const cerrar = D => { D.g = D.g.filter(g => g.q.length || g.m.length); return D.g.length ? D : null; };
  function abrir(D, F) { const N = copia(D) || { v: 1, g: [] }; let g = grupo(N, F); if (!g) { g = { s: F.seed, o: [F.o[0], F.o[1]], q: [], m: [] }; N.g.push(g); } return [N, g]; }
  // saca del dato los cambios de esas celdas (Set de claves)
  function sinCeldas(g, C) { const q = []; for (let i = 0; i < g.q.length; i += 2) if (!C.has(clave(g.q[i], g.q[i + 1]))) q.push(g.q[i], g.q[i + 1]); g.q = q; g.m = g.m.filter(e => !C.has(clave(e.c[0], e.c[1]))); }
  // la ficha de un árbol del bosque actual (número i): lo que hace falta para volver a armarlo igual. bib = instancias originales de la biblioteca
  function ficha(F, bib, i) { const e = { c: [F.gx[i], F.gy[i]], f: F.fl[i] }, h = F.hs.get(i), a = F.rm.get(i), b = F.bib[i] >= 0 && bib ? bib[F.bib[i]] : null, l = b && (e.f & 128) ? bib[F.bib[i] + 1] : null;
    if (h != null) e.h = h; if (a) e.a = a.map(k => k.slice()); if (b) e.b = [b.tipo, b.variante, b.escala, b.giro]; if (l && l.tipo === 'L_CAI') e.l = [l.variante, l.escala, l.giro]; return e; }
  // mover y/o girar: e = ficha o el cambio que ya tenía; p = [x, y] o null (en su lugar); r = giro total
  function mover(D, F, e, p, r) { const [N, g] = abrir(D, F), y = copia(e), x = { c: y.c, f: y.f }; sinCeldas(g, new Set([clave(e.c[0], e.c[1])])); if (p) x.p = [+p[0].toFixed(2), +p[1].toFixed(2)]; if (giro(r || 0)) x.r = giro(r); for (const k of ['h', 'b', 'l', 'a']) if (y[k] !== undefined) x[k] = y[k]; /* mismo orden que normalizar */ if (x.p || x.r) g.m.push(x); return cerrar(N); }
  function quitar(D, F, celdas) { const [N, g] = abrir(D, F); sinCeldas(g, new Set(celdas.map(c => clave(c[0], c[1])))); for (const c of celdas) g.q.push(c[0], c[1]); return cerrar(N); }
  function restaurar(D, F, celdas) { const [N, g] = abrir(D, F); sinCeldas(g, new Set(celdas.map(c => clave(c[0], c[1])))); return cerrar(N); }
  const soloDe = (D, F) => { const g = grupo(D, F); return g ? { v: 1, g: [copia(g)] } : null; }; // sin los cambios de otros bosques
  const sinDe = (D, F) => { const N = copia(D); if (!N) return null; N.g = N.g.filter(g => !mismo(g, F)); return cerrar(N); }; // sin los de este
  const ajenos = (D, F) => D ? D.g.reduce((a, g) => a + (F && mismo(g, F) ? 0 : cuantos(g)), 0) : 0;
  // qué pasó entre dos estados (para el historial). null = nada
  function etiqueta(a, b) { if (JSON.stringify(a || null) === JSON.stringify(b || null)) return null; const c = D => { let q = 0; const m = new Map(); for (const g of D ? D.g : []) { q += g.q.length / 2; for (const e of g.m) m.set(g.s + '|' + clave(e.c[0], e.c[1]), JSON.stringify([e.p, e.r])); } return { q, m }; }, A = c(a), B = c(b), dq = B.q - A.q;
    if (dq > 0) return dq === 1 ? 'Árbol borrado' : `${dq} árboles borrados`; if (dq < 0) return dq === -1 ? 'Árbol devuelto' : `${-dq} árboles devueltos`; if (B.m.size < A.m.size) return B.m.size === A.m.size - 1 ? 'Árbol devuelto a su lugar' : `${A.m.size - B.m.size} árboles devueltos a su lugar`;
    for (const [k, v] of B.m) if (A.m.get(k) !== v) { const [p, r] = JSON.parse(v), [p0, r0] = A.m.has(k) ? JSON.parse(A.m.get(k)) : [null, null]; return JSON.stringify(p) !== JSON.stringify(p0) ? 'Árbol movido' : r !== r0 ? 'Árbol girado' : 'Árbol cambiado'; } return 'Árboles cambiados'; }

  // ---------- aplicar al resultado ----------
  // R.bosque (Core.buildTrees) + R.bosque.o = [lat0, lon0]. A partir de acá R.bosque guarda también lo original de lo tocado (base) para poder volver.
  const PARTES = ['v', 'uv', 'n', 'f', 'blocks', 'arb'];
  const nivel = (R, m) => R.meshes.indexOf(m);
  // o: origen del tramo [lat0, lon0]; antes: cuántas instancias de la biblioteca (rocas) van delante de las de los árboles en R.bibInstancias
  function preparar(R, o, antes) { const F = R.bosque; if (!F || F.o) return F || null; F.o = o; if (antes) for (let i = 0; i < F.n; i++) if (F.bib[i] >= 0) F.bib[i] += antes; F.orig = new Map(); F.firma = new Map(); F.orden = R.meshes.filter(m => m.arb); F.vacias = new Set(); F.ed = new Map(); F.cache = new Map(); F.bib0 = R.bibInstancias || null; return F; }
  // números de los árboles que ya no van en su lugar (quitados, movidos o en una zona despejada con la goma). num: clave → número
  const nk = (x, y) => (x + 1048576) * 2097152 + (y + 1048576); // la celda como un solo número (rápido: un tramo de 40 km tiene cientos de miles de árboles)
  function tocados(R, D, despejado) {
    const F = R.bosque, g = grupo(D, F), C = new Set(); if (g) { for (let i = 0; i < g.q.length; i += 2) C.add(nk(g.q[i], g.q[i + 1])); for (const e of g.m) C.add(nk(e.c[0], e.c[1])); }
    const fuera = new Uint8Array(F.n), num = new Map(); let n = 0; if (!C.size && !despejado) return { g, fuera, n, num };
    for (let i = 0; i < F.n; i++) { if (C.size && C.has(nk(F.gx[i], F.gy[i]))) { fuera[i] = 1; n++; num.set(clave(F.gx[i], F.gy[i]), i); } else if (despejado) { const c = F.celda(F.gx[i], F.gy[i]); if (despejado(c.x, c.y)) { fuera[i] = 1; n++; } } }
    return { g, fuera, n, num };
  }
  // deja en m solo los bloques que no están en «fuera» (partes de b = lo original). Los vértices son los mismos objetos: nada se mueve
  function filtrar(m, b, fuera) {
    const nb = b.arb.length, N = b.v.length, ini = i => b.blocks ? b.blocks[i] : i * m.block, map = new Int32Array(N), v = [], uv = [], n = b.n ? [] : null, bl = [], ar = []; map.fill(-1);
    for (let i = 0; i < nb; i++) { if (fuera[b.arb[i]]) continue; const a = ini(i), z = i + 1 < nb ? ini(i + 1) : N; bl.push(v.length); ar.push(b.arb[i]); for (let k = a; k < z; k++) { map[k] = v.length; v.push(b.v[k]); uv.push(b.uv[k]); if (n) n.push(b.n[k]); } }
    const f = []; for (const t of b.f) { const a = map[t[0]]; if (a < 0) continue; f.push(a === t[0] ? t : t.map(i => map[i])); }
    m.v = v; m.uv = uv; if (n) m.n = n; m.f = f; if (b.blocks) m.blocks = bl; m.arb = Int32Array.from(ar); m._bb = null;
  }
  const volver = (m, b) => { for (const k of PARTES) if (b[k] !== undefined) m[k] = b[k]; m._bb = null; };
  // mallas del bosque vacías: salen de la lista (un KN5 no puede llevar una malla sin vértices) y vuelven a su mismo lugar
  function lugar(R, F, m) { const k = F.orden.indexOf(m); for (let i = k + 1; i < F.orden.length; i++) { const j = nivel(R, F.orden[i]); if (j >= 0) return j; } for (let i = k - 1; i >= 0; i--) { const j = nivel(R, F.orden[i]); if (j >= 0) return j + 1; } return R.meshes.length; }
  function ultima(R, F) { for (let i = F.orden.length - 1; i >= 0; i--) { const j = nivel(R, F.orden[i]); if (j >= 0) return j + 1; } return R.meshes.length; }

  // Deja R como salió del generador (antes de mover el bosque con el terreno). Devuelve las mallas que hay que sacar del visor
  function original(R) { const F = R.bosque, sacadas = []; if (!F || !F.orig) return sacadas; for (const [, q] of F.ed) { const j = nivel(R, q.m); if (j >= 0) R.meshes.splice(j, 1); sacadas.push(q.m); } F.ed = new Map(); F.cache.clear();
    for (const [m, b] of F.orig) if (!m.fuera) volver(m, b); for (const m of F.orden) if (F.vacias.has(m)) { F.vacias.delete(m); R.meshes.splice(lugar(R, F, m), 0, m); } F.orig.clear(); F.firma.clear(); if (F.bib0) R.bibInstancias = F.bib0; return sacadas; }

  // Aplica D. env: { T: Core.treeTools(…) del terreno y el camino actuales, trunkDist, suelo(x, y) → altura o null, despejado(x, y) | null, km }.
  // Devuelve { cambio: mallas que cambiaron por dentro, nuevas, sacadas (para el visor), quitados, movidos, sinTerreno: [cambio], ajenos }
  function aplicar(R, D, env) {
    const F = R.bosque, out = { cambio: [], nuevas: [], sacadas: [], quitados: 0, movidos: 0, sinTerreno: [], ajenos: ajenos(D, F) }; if (!F) return out;
    F.celda = (x, y) => env.Core.arbolCelda(F, x, y); const t = tocados(R, D, env.despejado || null), g = t.g; F.fueraDe = t.fuera; F.num = t.num;
    // 1) mallas del bosque: solo las que tienen (o tenían) algo tocado
    for (const m of F.orden) {
      const b = F.orig.get(m), arb = b ? b.arb : m.arb; let s = ''; if (t.n) for (let i = 0; i < arb.length; i++) if (t.fuera[arb[i]]) s += i + ' '; const s0 = F.firma.get(m) || ''; if (s === s0) continue;
      if (m.fuera) { /* generación por sector: la malla está vacía; se saca si se quedaría sin ningún árbol, igual que generando todo */ const todos = s.split(' ').length - 1 === arb.length, j = nivel(R, m); if (todos && j >= 0) { R.meshes.splice(j, 1); F.vacias.add(m); } else if (!todos && j < 0) { R.meshes.splice(lugar(R, F, m), 0, m); F.vacias.delete(m); } if (s) F.firma.set(m, s); else F.firma.delete(m); if (!b) F.orig.set(m, { arb }); continue; }
      const B = b || Object.fromEntries(PARTES.map(k => [k, m[k]])); if (!s) { volver(m, B); F.orig.delete(m); F.firma.delete(m); } else { F.orig.set(m, B); F.firma.set(m, s); filtrar(m, B, t.fuera); }
      const j = nivel(R, m); if (!m.v.length) { if (j >= 0) { R.meshes.splice(j, 1); F.vacias.add(m); out.sacadas.push(m); } } else if (j < 0) { R.meshes.splice(lugar(R, F, m), 0, m); F.vacias.delete(m); out.nuevas.push(m); } else out.cambio.push(m);
    }
    // 2) los movidos: el mismo árbol, llevado entero (girado sobre su pie) a su lugar nuevo
    const T = env.T, grupos = new Map(), bibN = new Map(), usados = new Set(); let oculta = null;
    for (const e of g && F.n ? g.m : []) {
      const k = clave(e.c[0], e.c[1]), c = F.celda(e.c[0], e.c[1]), g0 = T.hAt(c.x, c.y), x1 = e.p ? e.p[0] : c.x, y1 = e.p ? e.p[1] : c.y, h1 = e.p ? env.suelo(x1, y1) : g0 ? g0.h : null; if (h1 == null || !g0) { out.sinTerreno.push(e); continue; }
      out.movidos++; usados.add(k); const d1 = T.rd(x1, y1, 260), kind = e.f & 3, choca = env.trunkDist > 0 && kind !== 2 && d1 <= env.trunkDist, lejos = (e.f & 12) === 8, bibl = !!e.b && ((e.f & 16) !== 0 || (lejos && d1 <= 40)); // una lámina traída cerca del camino pasa a ser un árbol completo de la biblioteca
      const sg = JSON.stringify([e, g0.h, h1, choca, bibl]), ca = F.cache.get(k); let P = ca && ca.sg === sg && ca.T === T ? ca : null;
      if (!P) { P = { sg, T, piezas: bibl ? [] : piezas(env.Core, T, F, e, c, g0.h, x1, y1, h1, choca) }; if (bibl && choca) P.piezas.push(tronco(T, F, e, x1, y1, h1)); F.cache.set(k, P); }
      for (const p of P.piezas) { const kk = [p.tag, p.mat, Math.floor(x1 / 90), Math.floor(y1 / 90)].join('|'), L = grupos.get(kk) || grupos.set(kk, []).get(kk); L.push([k, p]); }
      if (e.b) { const z = +h1.toFixed(2), dr = bibl ? Math.min(40, Math.max(0, +d1.toFixed(1))) : +d1.toFixed(1), L = [{ x: +x1.toFixed(2), y: +y1.toFixed(2), z, tipo: e.b[0], variante: e.b[1], escala: e.b[2], giro: +(e.b[3] + (e.r || 0)).toFixed(3), dr, full: bibl ? 1 : 0, hx: +c.x.toFixed(2), hy: +c.y.toFixed(2), hr: e.r || 0, k }];
        if (e.l) L.push({ x: +x1.toFixed(2), y: +y1.toFixed(2), z, tipo: 'L_CAI', variante: e.l[0], escala: e.l[1], giro: +(e.l[2] + (e.r || 0)).toFixed(3), dr: +d1.toFixed(1) }); bibN.set(k, L); }
    }
    for (const k of F.cache.keys()) if (!usados.has(k)) F.cache.delete(k);
    // 3) mallas aparte para los movidos (por celda de 90 m, etiqueta y material). Las que quedan iguales no se tocan
    const ed = new Map(); for (const [kk, L] of [...grupos].sort((a, b) => a[0] < b[0] ? -1 : 1)) { L.sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0); let parte = 0, n = 0, C = []; const cierra = () => { if (C.length) ed.set(kk + '|' + parte++, C); C = []; n = 0; }; for (const q of L) { if (n + q[1].v.length > 60000) cierra(); C.push(q); n += q[1].v.length; } cierra(); }
    for (const [id, q] of F.ed) { const L = ed.get(id); if (!L || L.length !== q.L.length || L.some((x, i) => x[1] !== q.L[i][1])) { const j = nivel(R, q.m); if (j >= 0) R.meshes.splice(j, 1); F.ed.delete(id); out.sacadas.push(q.m); } }
    let pos = ultima(R, F); for (const [id, L] of ed) { const y = F.ed.get(id); if (y) { const j = nivel(R, y.m); if (j >= 0) R.meshes.splice(j, 1); pos = ultima(R, F); } }
    const orden = new Map(); for (const [id, L] of ed) { let q = F.ed.get(id); if (!q) { q = { L, m: juntar(id, L) }; out.nuevas.push(q.m); } orden.set(id, q); R.meshes.splice(pos++, 0, q.m); } F.ed = orden;
    // 4) biblioteca (árboles completos del KN5): misma lista y mismo orden; los tocados se cambian o se sacan
    if (F.bib0) { if (!t.n && !bibN.size) R.bibInstancias = F.bib0; else { const sal = new Map(), pone = new Map(); for (let i = 0; i < F.n; i++) if (t.fuera[i] && F.bib[i] >= 0) { const b = F.bib[i], k = clave(F.gx[i], F.gy[i]); sal.set(b, k); if (F.fl[i] & 128) sal.set(b + 1, null); }
      const L = []; F.bib0.forEach((x, i) => { if (!sal.has(i)) { L.push(x); return; } const k = sal.get(i); if (k && bibN.has(k)) { L.push(...bibN.get(k)); pone.set(k, 1); } }); for (const [k, x] of bibN) if (!pone.has(k)) L.push(...x); R.bibInstancias = L; } }
    out.quitados = t.n - [...t.num.keys()].filter(k => usados.has(k)).length; F.info = out; return out;
  }
  const mover3 = (P, c, x1, y1, dz, r) => { const cs = Math.cos(r * D2), sn = Math.sin(r * D2), hecho = new Map(), hn = new Map(), dx = x1 - c.x, dy = y1 - c.y; // los arreglos compartidos (cara de adelante y de atrás) siguen compartidos
    if (!r && !dx && !dy && !dz) return P; P.v = P.v.map(v => hecho.get(v) || (() => { const w = r ? (() => { const a = v[0] - c.x, b = v[1] - c.y; return [x1 + a * cs - b * sn, y1 + a * sn + b * cs, v[2] + dz]; })() : [v[0] + dx, v[1] + dy, v[2] + dz]; hecho.set(v, w); return w; })());
    if (r && P.n) P.n = P.n.map(v => hn.get(v) || (() => { const w = [v[0] * cs - v[1] * sn, v[0] * sn + v[1] * cs, v[2]]; hn.set(v, w); return w; })()); return P; };
  function piezas(Core, T, F, e, c, h0, x1, y1, h1, choca) {
    const L = []; if (e.f & 128) { // tronco caído: se vuelve a apoyar en el suelo de su lugar nuevo
      const a = c.rb * Math.PI * 2 + (e.r || 0) * D2, La = 3 + c.ra * 60, q = T.hAt(x1 + Math.cos(a) * La, y1 + Math.sin(a) * La), m = { name: 'A0b', tag: 'A0b', mat: 'bark', v: [], uv: [], f: [], lod: T.LOD.full, pvHide: false }; T.tube(m, [[x1, y1, h1 + 0.15], [x1 + Math.cos(a) * La, y1 + Math.sin(a) * La, (q ? q.h : h1) + 0.12]], [0.2 + c.rb * 0.15, 0.12], 6, 2); L.push(m);
    } else { const s = Core.arbolSuelto(T, F, { gx: e.c[0], gy: e.c[1], fl: e.f & ~16, hs: e.h, rm: e.a }); for (const p of s.piezas) L.push(mover3(p, c, x1, y1, h1 - h0, e.r || 0)); }
    if (choca) L.push(tronco(T, F, e, x1, y1, h1, c)); return L;
  }
  function tronco(T, F, e, x, y, h) { const c = F.celda(e.c[0], e.c[1]), m = { tag: 'WALL', mat: 'bark', v: [], uv: [], f: [], physOnly: true }; T.tronco(m, x, y, h, e.f & 3, c.ra); return m; }
  function juntar(id, L) { const p0 = L[0][1], wall = p0.tag === 'WALL', m = { name: '', mat: p0.mat, v: [], uv: [], f: [], blocks: [], arbEd: [] }; if (p0.n) m.n = []; if (p0.lod) m.lod = p0.lod; if (wall) m.physOnly = true; else m.pvHide = !!p0.pvHide;
    const [, , cx, cy, parte] = id.split('|'); m.name = wall ? nomWall(+cx, +cy, +parte) : `TREES_${p0.tag}_ED_${cx}_${cy}_${p0.mat}_${parte}`.replace(/-/g, 'm'); // el nombre sale del lugar: el mismo en vivo, al regenerar y por sectores
    for (const [k, p] of L) { const b = m.v.length; m.blocks.push(b); m.arbEd.push(k); for (const v of p.v) m.v.push(v); for (const u of p.uv) m.uv.push(u); if (m.n) for (const n of p.n) m.n.push(n); for (const t of p.f) m.f.push([t[0] + b, t[1] + b, t[2] + b]); } return m; }
  const nomWall = (cx, cy, p) => `${100000000 + ((cx + 2048) * 4096 + cy + 2048) * 4 + p}WALL`; // un número por celda, lejos de los demás WALL
  // el árbol de un vértice del visor: { i: número } (en su lugar), { k: clave } (movido) o null
  function deVertice(m, v) { const A = m.arb || m.arbEd; if (!A || !A.length) return null; let i; if (m.blocks) { let a = 0, b = m.blocks.length - 1; while (a < b) { const c = (a + b + 1) >> 1; if (m.blocks[c] <= v) a = c; else b = c - 1; } i = a; } else i = Math.floor(v / m.block); return i >= A.length ? null : m.arb ? { i: A[i] } : { k: A[i] }; }
  // ¿hay algo aplicado? (el ajuste al soltar tiene que devolver el bosque original antes de moverlo con el terreno)
  const activo = R => !!(R && R.bosque && R.bosque.orig && (R.bosque.orig.size || R.bosque.ed.size || R.bosque.vacias.size));

  const API = { MAX, clave, grupo, cuantos, ajenos, normalizar, ficha, mover, quitar, restaurar, original, soloDe, sinDe, etiqueta, giro, preparar, aplicar, deVertice, activo, mismo };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.ARBED = API;
})(typeof window !== 'undefined' ? window : globalThis);
