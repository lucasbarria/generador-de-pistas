// M8-C6 (21/12/2026): qué retiene la memoria en una instantánea del heap de Chrome (.heapsnapshot de tools/m8c6/memoria.js --instantanea).
// Lee el archivo por trozos (no entra entero en un string), arma el árbol de dominadores (Cooper–Harvey–Kennedy, sin aristas débiles) y
// lista: tamaño propio por clase, y los nodos que más memoria retienen con el camino de propiedades desde la raíz (p. ej.
// «(script) S > result > meshes»). Los ArrayBuffer aparecen con su memoria (nodo «system / JSArrayBufferData»).
// Uso: node --max-old-space-size=6000 tools/m8c6/retenedores.js h.heapsnapshot [--top 40] [--json salida.json]
'use strict';
const fs = require('fs');
const a = process.argv.slice(2), o = { top: 40 }; let file = null;
for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) o[a[i].slice(2)] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true; else file = a[i];
// ---- lectura por trozos: cabecera JSON, arreglos de números (nodes, edges, …) y strings al final ----
function leer(file) {
  const fd = fs.openSync(file, 'r'), buf = Buffer.alloc(1 << 24); let head = '', estado = 'head', nombre = null, num = 0, enNum = false, neg = false;
  let meta = null, nodes = null, edges = null, ni = 0, ei = 0, resto = [];
  const empuja = v => { if (nombre === 'nodes') nodes[ni++] = v; else if (nombre === 'edges') edges[ei++] = v; };
  for (;;) { const n = fs.readSync(fd, buf, 0, buf.length, null); if (!n) break; let i = 0;
    while (i < n) {
      if (estado === 'head') { // hasta «"nodes":[»
        const s = buf.toString('latin1', i, n); const k = (head + s).indexOf('"nodes":['); if (k < 0) { head += s; i = n; continue; }
        const usado = k + 9 - head.length; head = (head + s).slice(0, k); const h = JSON.parse(head.replace(/,\s*$/, '') + '}'); meta = h.snapshot;
        nodes = new Float64Array(meta.node_count * meta.meta.node_fields.length); edges = new Uint32Array(meta.edge_count * meta.meta.edge_fields.length);
        estado = 'num'; nombre = 'nodes'; i += usado; continue; }
      if (estado === 'num') { const c = buf[i++];
        if (c >= 48 && c <= 57) { num = num * 10 + (c - 48); enNum = true; continue; }
        if (c === 45) { neg = true; continue; }
        if (enNum) { empuja(neg ? -num : num); num = 0; enNum = false; neg = false; }
        if (c === 93) { estado = 'entre'; head = ''; } continue; } // «]»
      if (estado === 'entre') { // «,"edges":[» o «,"strings":[»
        const s = buf.toString('latin1', i, n); const t = head + s, m = /"([a-z_]+)":\[/.exec(t); if (!m) { head = t; i = n; continue; }
        const usado = m.index + m[0].length - head.length; i += usado; head = ''; nombre = m[1];
        if (nombre === 'strings') { estado = 'str'; continue; } estado = 'num'; continue; }
      if (estado === 'str') { resto.push(Buffer.from(buf.subarray(i, n))); i = n; } } }
  fs.closeSync(fd);
  let txt = Buffer.concat(resto).toString('utf8'); txt = txt.slice(0, txt.lastIndexOf(']'));
  const strings = JSON.parse('[' + txt + ']'); return { meta, nodes, edges, strings };
}
const t0 = Date.now(), { meta, nodes, edges, strings } = leer(file);
const NF = meta.meta.node_fields.length, EF = meta.meta.edge_fields.length, NT = meta.meta.node_types[0], ET = meta.meta.edge_types[0];
const fT = meta.meta.node_fields.indexOf('type'), fN = meta.meta.node_fields.indexOf('name'), fS = meta.meta.node_fields.indexOf('self_size'), fE = meta.meta.node_fields.indexOf('edge_count');
const eT = meta.meta.edge_fields.indexOf('type'), eN = meta.meta.edge_fields.indexOf('name_or_index'), eTo = meta.meta.edge_fields.indexOf('to_node');
const N = meta.node_count, M = meta.edge_count, WEAK = ET.indexOf('weak'), SHORTCUT = ET.indexOf('shortcut');
console.log(`leído en ${((Date.now() - t0) / 1000).toFixed(1)} s: ${N} nodos, ${M} aristas`);
const first = new Uint32Array(N + 1); for (let i = 0, e = 0; i < N; i++) { first[i] = e; e += nodes[i * NF + fE]; } first[N] = M;
const tipo = i => NT[nodes[i * NF + fT]], nom = i => strings[nodes[i * NF + fN]], self = i => nodes[i * NF + fS];
const edgeName = e => { const t = ET[edges[e * EF + eT]], v = edges[e * EF + eN]; return t === 'element' || t === 'hidden' ? '[' + v + ']' : strings[v]; };
const to = e => edges[e * EF + eTo] / NF;
// ---- DFS (post-orden) desde la raíz, sin aristas débiles ----
const po = new Int32Array(N).fill(-1), order = new Uint32Array(N); let np = 0;
{ const st = new Uint32Array(N), it = new Uint32Array(N), vis = new Uint8Array(N); let sp = 0; st[sp] = 0; it[sp] = first[0]; sp++; vis[0] = 1;
  while (sp) { const v = st[sp - 1]; if (it[sp - 1] < first[v + 1]) { const e = it[sp - 1]++; if (edges[e * EF + eT] === WEAK) continue; const w = to(e); if (!vis[w]) { vis[w] = 1; st[sp] = w; it[sp] = first[w]; sp++; } }
    else { po[v] = np; order[np++] = v; sp--; } } }
// predecesores (CSR) de los alcanzables
const pc = new Uint32Array(N + 1); for (let v = 0; v < N; v++) if (po[v] >= 0) for (let e = first[v]; e < first[v + 1]; e++) { if (edges[e * EF + eT] === WEAK) continue; const w = to(e); if (po[w] >= 0) pc[w + 1]++; }
for (let i = 0; i < N; i++) pc[i + 1] += pc[i];
const pr = new Uint32Array(pc[N]), pf = pc.slice(0, N); for (let v = 0; v < N; v++) if (po[v] >= 0) for (let e = first[v]; e < first[v + 1]; e++) { if (edges[e * EF + eT] === WEAK) continue; const w = to(e); if (po[w] >= 0) pr[pf[w]++] = v; }
// --marca texto: los objetos con una propiedad cuyo nombre empieza así (tools/m8c6/reabrir.js --vaciar-viejo) y hasta 6 caminos cortos
// distintos desde la raíz (retenedor directo distinto en cada uno). No arma los dominadores.
if (o.marca) { const dist = new Int32Array(N).fill(-1), padre = new Int32Array(N).fill(-1), cola = new Uint32Array(N); let qi = 0, qf = 1; dist[0] = 0;
  while (qi < qf) { const v = cola[qi++]; for (let e = first[v]; e < first[v + 1]; e++) { if (edges[e * EF + eT] === WEAK) continue; const w = to(e); if (dist[w] < 0) { dist[w] = dist[v] + 1; padre[w] = e; cola[qf++] = w; } } }
  const duenio = e => { let a = 0, b = N; while (b - a > 1) { const m = (a + b) >> 1; if (first[m] <= e) a = m; else b = m; } while (first[a] === first[a + 1]) a--; return a; };
  const nomb = v => `${tipo(v)}:${String(nom(v)).slice(0, 60)}`, ruta = v => { const L = []; let x = v; while (x && L.length < 40) { const e = padre[x], p = duenio(e); L.push(`.${edgeName(e)} → ${nomb(x)}`); x = p; } return L.reverse().join('\n      '); };
  for (let v = 0; v < N; v++) for (let e = first[v]; e < first[v + 1]; e++) if (ET[edges[e * EF + eT]] === 'property' && String(edgeName(e)).startsWith(o.marca)) { console.log(`\n${edgeName(e)} en ${nomb(v)} (nodo ${v})`); const R0 = [];
    for (let k = pc[v]; k < pc[v + 1]; k++) if (dist[pr[k]] >= 0) R0.push(pr[k]); R0.sort((x, y) => dist[x] - dist[y]); for (const p of [...new Set(R0)].slice(0, 6)) { let en = '?'; for (let q = first[p]; q < first[p + 1]; q++) if (to(q) === v && edges[q * EF + eT] !== WEAK) { en = edgeName(q); break; } console.log(`    por .${en} de ${nomb(p)}:\n      ${ruta(p)}`); } }
  process.exit(0); }
// ---- dominadores (en números de post-orden) ----
const idom = new Int32Array(np).fill(-1), R = np - 1; idom[R] = R;
for (let cambio = true, vuelta = 0; cambio; vuelta++) { cambio = false;
  for (let b = np - 2; b >= 0; b--) { const v = order[b]; let nd = -1;
    for (let k = pc[v]; k < pc[v + 1]; k++) { let p = po[pr[k]]; if (idom[p] < 0) continue; if (nd < 0) { nd = p; continue; } let x = p, y = nd; while (x !== y) { while (x < y) x = idom[x]; while (y < x) y = idom[y]; } nd = x; }
    if (nd >= 0 && idom[b] !== nd) { idom[b] = nd; cambio = true; } }
  console.log(`dominadores: vuelta ${vuelta + 1}`); }
const ret = new Float64Array(np); for (let b = 0; b < np; b++) ret[b] += self(order[b]); for (let b = 0; b < np - 1; b++) if (idom[b] >= 0) ret[idom[b]] += ret[b];
const MBf = x => (x / 1e6).toFixed(1);
console.log(`total alcanzable ${MBf(ret[R])} MB (${np} nodos)`);
// ---- tamaño propio por clase ----
const porClase = new Map(); for (let b = 0; b < np; b++) { const v = order[b], k = tipo(v) + ' ' + (tipo(v) === 'object' || tipo(v) === 'native' || tipo(v) === 'hidden' || tipo(v) === 'array' ? nom(v).slice(0, 50) : ''); const q = porClase.get(k) || [0, 0]; q[0] += self(v); q[1]++; porClase.set(k, q); }
const clases = [...porClase].sort((x, y) => y[1][0] - x[1][0]).slice(0, 25);
console.log('\npropio por clase:'); for (const [k, [s, n]] of clases) console.log(`  ${MBf(s).padStart(8)} MB  ${String(n).padStart(9)}  ${k}`);
// ---- camino desde la raíz por el árbol de dominadores (arista del dominador hacia el nodo, o de cualquier retenedor) ----
const aristaDesde = (pv, v) => { for (let e = first[pv]; e < first[pv + 1]; e++) if (to(e) === v && edges[e * EF + eT] !== WEAK) return edgeName(e); return null; };
const etiqueta = v => { const t = tipo(v); return t === 'object' || t === 'native' || t === 'closure' ? nom(v).slice(0, 40) : '(' + t + ')'; };
function camino(b) { const L = []; let x = b, lim = 0; while (x !== R && lim++ < 14) { const d = idom[x], v = order[x], dv = order[d]; let en = aristaDesde(dv, v);
    if (en == null) { for (let k = pc[v]; k < pc[v + 1]; k++) { const p = pr[k]; en = aristaDesde(p, v); if (en != null) { en = '…' + etiqueta(p) + '.' + en; break; } } }
    L.push((en || '?') + ':' + etiqueta(v)); x = d; } return L.reverse().join(' > '); }
// los que más retienen: hijos directos del árbol de dominadores que no sean la raíz ni contenedores del sistema, por orden de tamaño
const cand = []; for (let b = 0; b < np - 1; b++) if (ret[b] > 2e6) cand.push(b); cand.sort((x, y) => ret[y] - ret[x]);
const out = { totalMB: +MBf(ret[R]), clases: clases.map(([k, [s, n]]) => ({ clase: k, MB: +MBf(s), n })), top: [] };
console.log(`\nlos que más retienen (> 2 MB, ${cand.length}):`);
for (const b of cand.slice(0, +o.top)) { const c = camino(b); out.top.push({ MB: +MBf(ret[b]), camino: c }); console.log(`  ${MBf(ret[b]).padStart(8)} MB  ${c.slice(-260)}`); }
if (o.json) fs.writeFileSync(o.json, JSON.stringify(out, null, 1));
// contextos (cierres y el del script) que más retienen y, de cada uno, sus hijos directos en el árbol de dominadores (con el nombre de la variable)
{ const hijos = new Map(); for (let b = 0; b < np - 1; b++) { const d = idom[b]; if (d < 0) continue; let L = hijos.get(d); if (!L) hijos.set(d, L = []); L.push(b); }
  const ctx = cand.filter(b => /Context/.test(nom(order[b])) && tipo(order[b]) === 'hidden' || /^system \/ Context/.test(nom(order[b]))).slice(0, +(o.contextos || 8));
  out.contextos = [];
  for (const b of ctx) { const v = order[b]; let quien = ''; for (let k = pc[v]; k < pc[v + 1]; k++) { const p = pr[k]; if (tipo(p) === 'closure') { quien += (quien ? ', ' : '') + nom(p); if (quien.length > 160) break; } }
    const H = (hijos.get(b) || []).sort((x, y) => ret[y] - ret[x]).slice(0, 15).map(h => ({ MB: +MBf(ret[h]), arista: aristaDesde(v, order[h]), nodo: etiqueta(order[h]) }));
    out.contextos.push({ MB: +MBf(ret[b]), cierres: quien.slice(0, 200), hijos: H });
    console.log(`\ncontexto ${MBf(ret[b])} MB · cierres: ${quien.slice(0, 200)}`); for (const h of H) console.log(`    ${String(h.MB).padStart(8)} MB  ${h.arista} : ${h.nodo}`); }
  if (o.json) fs.writeFileSync(o.json, JSON.stringify(out, null, 1)); }
