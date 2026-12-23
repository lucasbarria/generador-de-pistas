// ===== UX M5 (23/12/2026): árboles automáticos en el editor 3D — elegir, mover, girar, borrar y devolver =====
// Datos y reglas: src/arboles.js (ARBED). Acá: el dato en el estado (S.arbolesEd), la generación, el ajuste en vivo, el mouse y el panel (grupo «Entorno»).
// - Tocar un árbol lo elige; no cambia nada. Arrastrarlo mueve una copia liviana en la vista; al soltar es UN comando de deshacer.
// - Solo se rehacen las mallas donde está ese árbol. El camino, el terreno y los demás árboles no se tocan.
// - Los árboles completos de la biblioteca (los más cercanos al camino) nunca se dibujaron en la vista, solo salen en el KN5: con «Entorno» abierto se
//   muestran como una silueta para poder elegirlos (capa aparte; no entra al modelo ni a la exportación).
var ARB = { sel: null, mov: null, capa: null, capaDe: null, marca: null, radio: 15, msg: '', stats: null }; // var: otros archivos lo miran con typeof
// altura de cada variante de la biblioteca (medida en sus OBJ), en m con escala 1
const ARB_ALTO = { L_REN: [2000, 9.7, 10.9, 11.9, 6.9, 10.3, 9.7, 10.5, 7.7], NIRE: [300, 4.1, 4.4, 5.6, 3], L_ADU: [400, 17.7, 18.6] }, arbAltoBib = (t, v, e) => ((ARB_ALTO[t] || [])[v - (ARB_ALTO[t] || [0])[0] + 1] || 8) * e, arbKm = v => v.toFixed(3).replace('.', ',');

// ---------- datos ----------
function arbCargar(st) { const av = []; S.arbolesEd = ARBED.normalizar(st && st.arboles, av); ARB.sel = null; ARB.msg = ''; if (av.length) log('Árboles editados: ' + av.join(' · ') + '. Eso se descartó.', 'warn'); }
const arbF = () => { const R = S.result; return R && R.mode === 'route' && R.bosque && R.bosque.o ? R.bosque : null; };
const arbZonasSin = () => S.placed.filter(o => o.k === 'clear').map(o => { const [x, y] = obXY(o); return [x, y, o.r]; });
// altura donde se apoya un árbol movido: el terreno o, si está más arriba, lo que se ve del camino y sus costados. null = no hay terreno generado
function arbSuelo(R, T) { return (x, y) => { const g = T.hAt(x, y); if (!g) return null; let h = g.h; if (T.rd(x, y, 60) > 30) return h;
  for (const m of R.meshes) { if (!(m.route || m.side) || m.physOnly || m.pvHide || !m.v.length || /^(tuft|line|water|puddle|fade_)/.test(String(m.mat)) || /^LINES_|^ROCKS|^STONES|_(ramas|pozos|monticulos|pastoborde)$/.test(m.name || '')) continue;
    const bb = edMeshBB(m); if (x < bb.minx || x > bb.maxx || y < bb.miny || y > bb.maxy) continue;
    for (const f of m.f) { const a = m.v[f[0]], b = m.v[f[1]], c = m.v[f[2]], d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]); if (Math.abs(d) < 1e-9) continue; const u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d; if (u < 0 || u > 1) continue; const v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d; if (v < 0 || u + v > 1) continue; const z = u * a[2] + v * b[2] + (1 - u - v) * c[2]; if (z > h) h = z; } }
  return h; }; }
// lo que necesita ARBED.aplicar del tramo actual. Las cuentas del bosque (T) se guardan hasta que cambie el camino o el terreno (arbSoltarBosque)
function arbEnv(R, base) { const F = R.bosque, o = R.o, b = base || { ter: R.ter, bbox: R.bbox, segs: R.res.segs };
  if (!F.T) { F.T = Core.treeTools({ ter: b.ter, bbox: b.bbox, res: o.res, segs: b.segs, leafVar: true, lean: o.treeLean || 0, windAz: 0 }); F.suelo = arbSuelo(R, F.T); }
  const Z = arbZonasSin().filter(z => !F.zonas0.some(q => q[0] === z[0] && q[1] === z[1] && q[2] >= z[2])); // zonas de la goma puestas después de generar
  return { Core, T: F.T, trunkDist: o.treeHit ? 30 : 0, suelo: F.suelo, despejado: Z.length ? (x, y) => Z.some(z => (x - z[0]) ** 2 + (y - z[1]) ** 2 < z[2] * z[2]) : null }; }

// ---------- al generar (rebuildGen, con las mallas ya armadas) ----------
// Devuelve { bosque, bib }: lo que va a S.result. Sin cambios guardados no toca ninguna malla.
function arbGenerar(B, o, res, ter, meshes, tr, rocas) {
  const bib = [].concat(rocas || [], (tr && tr.bibInstancias) || []), n = S.arbolesEd ? S.arbolesEd.g.reduce((a, g) => a + ARBED.cuantos(g), 0) : 0;
  if (!tr || !tr.bosque || !tr.bosque.n) { if (n) log(`Este tramo no tiene árboles automáticos: ${n} cambio(s) de árboles quedan guardados sin aplicarse.`, 'warn'); return { bib, bosque: undefined }; }
  const R = { o, meshes, bosque: tr.bosque, bibInstancias: bib, res, ter, bbox: B.bbox }, F = ARBED.preparar(R, [B.lat0, B.lon0], (rocas || []).length); F.zonas0 = arbZonasSin();
  if (S.arbolesEd) { const q = ARBED.aplicar(R, S.arbolesEd, arbEnv(R)); F.T = F.suelo = null; if (q.quitados || q.movidos) log(`Árboles editados a mano: ${q.movidos} movido(s) o girado(s), ${q.quitados} borrado(s).`); arbInformar(R, q, res); }
  return { bib: R.bibInstancias, bosque: F };
}
function arbInformar(R, q, res) {
  if (q.ajenos) log(`${q.ajenos} cambio(s) de árboles son de otro bosque (cambió el recorrido o la Variante) y no se aplicaron a ningún árbol. Siguen guardados: vuelven si volvés a ese recorrido y esa Variante, o se borran en «Entorno».`, 'warn');
  if (q.sinTerreno.length) log(`${q.sinTerreno.length} árbol(es) movido(s) quedaron donde ya no hay terreno generado: no se ven ni se exportan, pero siguen guardados.`, 'warn');
}
// Avisos de los movidos que quedaron sobre el camino o una barrera (después de generar o de cambiar el camino). Una línea.
function arbRevisar() { const L = arbMalPuestos(); if (L.length) log(`Árboles movidos para revisar: ${L.slice(0, 4).map(q => `km ${arbKm(q.d / 1000)} (${q.txt})`).join(' · ')}${L.length > 4 ? ` y ${L.length - 4} más` : ''}.`, 'warn'); return L; }
function arbMalPuestos() { const F = arbF(), g = F && ARBED.grupo(S.arbolesEd, F), L = []; for (const e of g ? g.m : []) { const c = Core.arbolCelda(F, e.c[0], e.c[1]), [x, y] = e.p || [c.x, c.y], a = arbAviso(x, y); if (a) L.push({ e, x, y, ...a }); } return L; }
// ¿dónde cae? { txt, grave, d } o null
function arbAviso(x, y) {
  const r = edR(); if (!r) return null; const q = edNearestD(x, y), p = edAt(q.d), at = Math.hypot(x - p.x, y - p.y), d = q.d; if (at <= p.hw + 0.3) return { txt: 'sobre el camino', grave: true, d };
  for (const m of S.result.meshes) { if (!m.barrier || !edHit(edMeshBB(m), { minx: x - 1, miny: y - 1, maxx: x + 1, maxy: y + 1 })) continue; for (const f of m.f) for (let k = 0; k < 3; k++) { const a = m.v[f[k]], b = m.v[f[(k + 1) % 3]], dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L)) : 0; if (Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t) < 0.6) return { txt: 'encima de una barrera', grave: true, d }; } }
  if (arbF() && arbEnv(S.result).T.rd(x, y, 20) < 0) return at < p.hw + 12 ? { txt: 'en la cuneta', d } : { txt: 'sobre un camino lateral', grave: true, d }; return null;
}
// para la revisión del tramo (VALID): solo lo que está sobre el camino o una barrera
const arbZonasMal = () => typeof S !== 'undefined' && S.arbolesEd && edR() ? arbMalPuestos().filter(q => q.grave) : [];

// ---------- en vivo ----------
function arbVisor(q) { if (!PV.byMesh || !PV.group) return; q.sacadas.forEach(pvRemove); for (const m of q.cambio) { pvRemove(m); pvAdd(m); } q.nuevas.forEach(m => { if (!PV.byMesh.has(m)) pvAdd(m); }); }
// las mallas de la biblioteca que dejó una exportación se arman de nuevo en la próxima (tenían los árboles de antes)
function arbSinFusion(R) { if (!R.__bibFusion) return; for (const m of R.meshes) if (m.bib && PV.byMesh) pvRemove(m); R.meshes = R.meshes.filter(m => !m.bib); delete R.__bibFusion; }
function arbAplicar() { const R = S.result, F = arbF(); if (!F) return null; const t0 = performance.now(); arbSinFusion(R); const q = ARBED.aplicar(R, S.arbolesEd, arbEnv(R)); arbVisor(q); ARB.capaDe = null; ARB.stats = { ms: +(performance.now() - t0).toFixed(1), mallas: q.cambio.length + q.nuevas.length }; arbCapa(); if (PV.invalidate) PV.invalidate(2); return q; }
// ajuste al soltar una edición del camino o del terreno (liveCommitNow): el bosque vuelve a ser el original, se acomoda como siempre y se le aplican otra vez los cambios
function arbSoltarBosque(R) { const F = R && R.bosque; if (!F) return null; F.T = F.suelo = null; ARB.capaDe = null; if (ARB.mov) arbMovCancelar(); return ARBED.activo(R) || S.arbolesEd ? { sacadas: ARBED.original(R) } : null; }
function arbRearmar(R, A, tocadas) { if (!A) return; const q = ARBED.aplicar(R, S.arbolesEd, arbEnv(R)); for (const m of q.cambio) tocadas.delete(m); arbVisor({ ...q, sacadas: [...A.sacadas, ...q.sacadas] }); if (q.sinTerreno.length) arbInformar(R, { ajenos: 0, sinTerreno: q.sinTerreno }, R.res); }
// goma (objetos.js): saca ya los automáticos de la zona marcada y los movidos que estén ahí. El historial lo lleva la goma. ya: al soltar
function arbGoma(x, y, r, ya) { const F = arbF(); if (!F) return false; const g = ARBED.grupo(S.arbolesEd, F), C = []; if (r) for (const e of g ? g.m : []) { const c = Core.arbolCelda(F, e.c[0], e.c[1]), [a, b] = e.p || [c.x, c.y]; if ((a - x) ** 2 + (b - y) ** 2 < r * r) C.push(e.c); } if (C.length) S.arbolesEd = ARBED.quitar(S.arbolesEd, F, C);
  const t = performance.now(); if (ya || t - (ARB.tGoma || 0) > 250) { arbAplicar(); ARB.tGoma = performance.now(); } return true; }
// un cambio = un comando del historial
function arbPoner(D, msg) { edPushUndo(); S.arbolesEd = D; ARB.msg = msg || ''; if (edFinOperacion() === 'revertida') return null; const q = arbAplicar(); edBar(); obRings(); obPanel(); return q; }

// ---------- el árbol elegido ----------
// { k: clave, c: [gx, gy], i: número o null, e: cambio (movido o girado) o null, quitado, x, y: dónde está, ficha }
function arbInfo(k) { const F = arbF(); if (!F || !k) return null; const c = k.split(',').map(Number), g = ARBED.grupo(S.arbolesEd, F), e = g ? g.m.find(m => m.c[0] === c[0] && m.c[1] === c[1]) || null : null; let quitado = false; if (g) for (let i = 0; i < g.q.length && !quitado; i += 2) quitado = g.q[i] === c[0] && g.q[i + 1] === c[1];
  let i = F.num && F.num.has(k) ? F.num.get(k) : null; if (i == null) for (let j = 0; j < F.n; j++) if (F.gx[j] === c[0] && F.gy[j] === c[1]) { i = j; break; } if (i == null && !e) return null; if (i != null && !e && !quitado && F.fueraDe && F.fueraDe[i]) return null; // la goma
  const p = Core.arbolCelda(F, c[0], c[1]), ficha = e || ARBED.ficha(F, F.bib0, i); return { k, c, i, e, quitado, x: e && e.p ? e.p[0] : p.x, y: e && e.p ? e.p[1] : p.y, x0: p.x, y0: p.y, ficha }; }
const arbSel = () => { const q = ARB.sel ? arbInfo(ARB.sel) : null; if (!q) ARB.sel = null; return q; };
const arbNombre = q => { const f = q.ficha.f, k = f & 3; return f & 128 ? 'Tronco caído' : f & 32 ? 'Árbol seco' : k === 2 ? 'Arbusto' : k === 0 ? 'Conífera' : (f & 16) && q.ficha.b ? (q.ficha.b[0] === 'NIRE' ? 'Ñire' : 'Lenga') : 'Árbol de hoja'; };
const arbAlto = q => { const F = arbF(), c = Core.arbolCelda(F, q.c[0], q.c[1]); return (q.ficha.f & 3) === 2 ? 2 : (q.ficha.f & 16) && q.ficha.b ? arbAltoBib(q.ficha.b[0], q.ficha.b[1], q.ficha.b[2]) : (7 + c.ra * 9) * (q.ficha.h || 1); };
const arbAltura = (x, y) => { const R = S.result, h = arbEnv(R).suelo(x, y); return h == null ? obGround()(x, y) : h; };
function arbElegir(k) { ARB.sel = k || null; ARB.msg = ''; if (k) OB.sel = null; }

// ---------- capa del visor: siluetas de los árboles de la biblioteca, marcas de los borrados y el elegido ----------
const arbVisible = () => !!(arbF() && edOn() && ED.tool === 'place' && OB.type === 'select' && PV.scene);
function arbBorrarCapa(n) { const c = ARB[n]; if (!c) return; PV.scene.remove(c); c.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.userData.propio && o.material) o.material.dispose(); }); ARB[n] = null; }
function arbSiluetas() { const F = arbF(), R = S.result, P = [], ids = [], add = (b, k) => { const Ht = arbAltoBib(b.tipo, b.variante, b.escala); P.push([b.x, b.y, b.z, Ht, Ht * 0.85, b.giro * D2R, 1]); ids.push(k); };
  for (let i = 0; i < F.n; i++) if ((F.fl[i] & 16) && !(F.fueraDe && F.fueraDe[i]) && F.bib0) add(F.bib0[F.bib[i]], F.gx[i] + ',' + F.gy[i]); if (S.arbolesEd) for (const b of R.bibInstancias || []) if (b.hx != null && b.full === 1 && b.k) add(b, b.k); return { P, ids }; }
function arbMallaLaminas(P) { const v = [], uv = [], ix = [], nr = []; P.forEach(([x, y, z, H, W, a, kind]) => { const u0 = kind / 4 + 0.006, u1 = (kind + 1) / 4 - 0.006; for (const g of [a, a + Math.PI / 2]) { const dx = Math.cos(g) * W / 2, dy = Math.sin(g) * W / 2; for (const back of [0, 1]) { const c = v.length / 3; for (const [px, py, pz] of [[x - dx, y - dy, z - 0.2], [x + dx, y + dy, z - 0.2], [x + dx, y + dy, z + H], [x - dx, y - dy, z + H]]) { v.push(px, pz, -py); nr.push(0, 1, 0); } uv.push(u0, 0.004, u1, 0.004, u1, 0.992, u0, 0.992); if (back) ix.push(c, c + 2, c + 1, c, c + 3, c + 2); else ix.push(c, c + 1, c + 2, c, c + 2, c + 3); } } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nr, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); return new THREE.Mesh(g, pvMat('tree')); }
function arbCapa() {
  if (!PV.scene) return; const F = arbF(), ver = arbVisible(); if (!ver) { arbBorrarCapa('capa'); arbBorrarCapa('marca'); ARB.capaDe = null; return; }
  if (ARB.capaDe !== F || !ARB.capa) { arbBorrarCapa('capa'); const G = new THREE.Group(), s = arbSiluetas(); if (s.P.length) { const m = arbMallaLaminas(s.P); m.userData.ids = s.ids; G.add(m); G.userData.sil = m; }
    const g = ARBED.grupo(S.arbolesEd, F), v = [], Q = []; if (g) for (let i = 0; i < Math.min(g.q.length, 6000); i += 2) { const c = Core.arbolCelda(F, g.q[i], g.q[i + 1]), t = F.T || arbEnv(S.result).T, h = t.hAt(c.x, c.y); if (!h) continue; Q.push({ k: g.q[i] + ',' + g.q[i + 1], x: c.x, y: c.y, h: h.h + 0.5 }); for (const [a, b] of [[1, 1], [1, -1]]) v.push(c.x - a * 0.6, h.h + 0.5, -(c.y - b * 0.6), c.x + a * 0.6, h.h + 0.5, -(c.y + b * 0.6)); }
    if (v.length) { const l = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3)), new THREE.LineBasicMaterial({ color: 0xff6a5c, depthTest: false, transparent: true, opacity: 0.85 })); l.renderOrder = 29; l.userData.propio = 1; G.add(l); } G.userData.quitados = Q; PV.scene.add(G); ARB.capa = G; ARB.capaDe = F; }
  arbBorrarCapa('marca'); const q = arbSel(); if (q && !ARB.mov) arbMarcar(q.x, q.y, arbAlto(q), q.quitado);
}
function arbMarcar(x, y, alto, quitado) { arbBorrarCapa('marca'); const G = new THREE.Group(), h = arbAltura(x, y), r = obCircle(1.6, quitado ? 0xff6a5c : 0x00e5ff), z = obCircle(ARB.radio, 0xffb14a); r.position.set(x, h + 0.3, -y); r.userData.propio = 1; G.add(r); if (!ARB.mov) { z.position.set(x, h + 0.4, -y); z.material.opacity = 0.35; z.userData.propio = 1; G.add(z); }
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, h, -y), new THREE.Vector3(x, h + alto + 1, -y)]), new THREE.LineBasicMaterial({ color: quitado ? 0xff6a5c : 0x00e5ff, depthTest: false, transparent: true, opacity: 0.8 })); l.renderOrder = 30; l.userData.propio = 1; G.add(l); PV.scene.add(G); ARB.marca = G; }

// ---------- mouse ----------
// los huecos transparentes de las hojas no se tocan: se mira el alfa de la textura (copia chica, una por material)
const ARB_ALFA = new Map();
function arbOpaco(mat, uv) { const T = TEX[mat]; if (!uv || !/^(tree|leaves[bc]?)$/.test(mat) || !T || !T.getContext) return true; let A = ARB_ALFA.get(mat); if (!A || A.T !== T) { try { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.drawImage(T, 0, 0, 256, 256); const d = g.getImageData(0, 0, 256, 256).data, a = new Uint8Array(65536); for (let i = 0; i < 65536; i++) a[i] = d[i * 4 + 3]; ARB_ALFA.set(mat, A = { T, a }); } catch (e) { return true; } } const u = uv.x - Math.floor(uv.x), v = 1 - (uv.y - Math.floor(uv.y)); return A.a[Math.min(255, v * 256 | 0) * 256 + Math.min(255, u * 256 | 0)] > 90; }
// qué árbol hay ahí. h: lo que encontró EDM9.mirar ({ m, v, dist }) o null. Devuelve la clave
function arbTocado(ev, h) {
  const F = arbF(); if (!F) return null; const rect = PV.renderer.domElement.getBoundingClientRect(), mx = ev.clientX - rect.left, my = ev.clientY - rect.top, C = ARB.capa; let best = null;
  if (C) for (const q of C.userData.quitados) { const s = edScreen(v3(q.x, q.y, q.h)); if (!s) continue; const d = Math.hypot(s.x - mx, s.y - my); if (d < (ev.pointerType === 'touch' ? 26 : 14) && (!best || d < best.d)) best = { d, k: q.k }; } if (best) return best.k;
  if (C && C.userData.sil) { const q = edRay(ev).intersectObject(C.userData.sil, false).find(x => arbOpaco('tree', x.uv)); if (q && (!h || q.distance < h.dist)) return C.userData.sil.userData.ids[Math.floor(q.face.a / 16)] || null; }
  if (!h || !h.m || h.v == null) return null; const t = ARBED.deVertice(h.m, h.v); return !t ? null : t.k || F.gx[t.i] + ',' + F.gy[t.i];
}
// ¿se agarró el árbol elegido? (cerca del pie, o tocando el tronco o la copa)
function arbAgarre(ev, q) { const h = arbAltura(q.x, q.y), a = edScreen(v3(q.x, q.y, h)), b = edScreen(v3(q.x, q.y, h + arbAlto(q))); if (!a) return false; const r = PV.renderer.domElement.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top, tol = ev.pointerType === 'touch' ? 34 : 24; if (Math.hypot(a.x - x, a.y - y) < tol) return true; if (!b) return false; const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / L)) : 0; return Math.hypot(x - a.x - dx * t, y - a.y - dy * t) < tol; }
const arbEligiendo = () => ED.tool === 'place' && OB.type === 'select';
function arbAbajo(ev) { if (!arbEligiendo() || !ARB.sel || S.busy || ED.regen || ED.rb.run) return false; const q = arbSel(); if (!q || q.quitado || !arbAgarre(ev, q)) return false; const p = obHit(ev); if (!p) return false; const s = edScreen(v3(q.x, q.y, arbAltura(q.x, q.y))), r = PV.renderer.domElement.getBoundingClientRect(), pie = s && Math.hypot(s.x - (ev.clientX - r.left), s.y - (ev.clientY - r.top)) < 40; // agarrado de la copa: se mueve lo que se mueve el mouse
  ARB.mov = { q, x0: ev.clientX, y0: ev.clientY, dx: q.x - p.x, dy: q.y - p.y, pie, x: q.x, y: q.y, fant: null, tapadas: [] }; return true; }
// copia liviana del árbol para arrastrar; el original se esconde en la vista (el modelo no cambia hasta soltar)
function arbFantasma(M) {
  const q = M.q, R = S.result, F = R.bosque, G = new THREE.Group(), f = q.ficha, h0 = arbAltura(q.x, q.y); let L = [];
  if (!((f.f & 16) && f.b)) { const c = F.cache.get(q.k); L = c ? c.piezas.filter(p => !p.pvHide && !p.physOnly) : Core.arbolSuelto(arbEnv(R).T, F, { gx: q.c[0], gy: q.c[1], fl: f.f, hs: f.h, rm: f.a }).piezas.filter(p => !p.pvHide); }
  for (const p of L) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pvPosArr(p), 3)); g.setAttribute('uv', new THREE.BufferAttribute(pvUvArr(p), 2)); g.setIndex(new THREE.BufferAttribute(pvIdxArr(p, Uint32Array), 1)); if (p.n && p.n.length === p.v.length) g.setAttribute('normal', new THREE.BufferAttribute(pvNorArr(p), 3)); else g.computeVertexNormals(); G.add(new THREE.Mesh(g, pvMat(p.mat))); }
  if (!L.length) { const Ht = arbAlto(q); G.add(arbMallaLaminas([[q.x, q.y, h0, Ht, Ht * 0.85, 0, 1]])); } G.traverse(o => { o.frustumCulled = false; });
  for (const [m, mesh] of PV.byMesh) { const A = m.arb || m.arbEd; if (!A || m.physOnly || !mesh.visible) continue; const id = m.arb ? q.i : q.k; if (id == null || (m.arb && q.e)) continue; let a = null; for (let i = 0; i < A.length; i++) { if (A[i] !== id) continue; if (!a) a = mesh.geometry.attributes.position; const b = m.blocks[i], z = i + 1 < m.blocks.length ? m.blocks[i + 1] : m.v.length, X = a.array; for (let k = b + 1; k < z; k++) { X[k * 3] = X[b * 3]; X[k * 3 + 1] = X[b * 3 + 1]; X[k * 3 + 2] = X[b * 3 + 2]; } } if (a) { a.needsUpdate = true; M.tapadas.push(m); } }
  M.h0 = h0; PV.scene.add(G); M.fant = G; }
function arbMueve(ev) { const M = ARB.mov; if (!M) return; M.ev = ev; if (!M.fant && Math.hypot(ev.clientX - M.x0, ev.clientY - M.y0) < (ev.pointerType === 'touch' ? 10 : 4)) return; if (M.raf) return; M.raf = requestAnimationFrame(() => { M.raf = 0; if (ARB.mov === M) arbPaso(M.ev); }); }
function arbPaso(ev) { const M = ARB.mov, t0 = performance.now(), p = obHit(ev); if (!p) return; if (!M.fant) { arbFantasma(M); if (!M.pie) { const a = obHit({ clientX: M.x0, clientY: M.y0 }); if (a) { M.dx = M.q.x - a.x; M.dy = M.q.y - a.y; } } } M.x = p.x + M.dx; M.y = p.y + M.dy; const h = arbEnv(S.result).suelo(M.x, M.y); M.fuera = h == null; M.fant.position.set(M.x - M.q.x, (h == null ? p.h : h) - M.h0, -(M.y - M.q.y)); arbMarcar(M.x, M.y, 2, M.fuera); const a = M.fuera ? { txt: 'donde no hay terreno' } : arbAviso(M.x, M.y); edHint(a ? `Va a quedar ${a.txt}` : 'Soltá para dejarlo acá · Esc cancela'); M.ms = performance.now() - t0; if (PV.invalidate) PV.invalidate(2); }
function arbQuitarFantasma(M) { if (M.raf) cancelAnimationFrame(M.raf); if (M.fant) { PV.scene.remove(M.fant); M.fant.traverse(o => { if (o.geometry) o.geometry.dispose(); }); } edHint(''); }
function arbMovCancelar() { const M = ARB.mov; if (!M) return false; ARB.mov = null; arbQuitarFantasma(M); M.tapadas.forEach(pvSync); arbCapa(); if (PV.invalidate) PV.invalidate(2); return true; }
function arbArriba(ev) { const M = ARB.mov; if (!M) return null; if (M.fant && ev) arbPaso(ev); if (!M.fant) { ARB.mov = null; arbQuitarFantasma(M); arbCapa(); return null; } if (M.fuera) { arbMovCancelar(); ARB.msg = 'Ahí no hay terreno generado: el árbol quedó donde estaba.'; obPanel(); return null; }
  ARB.stats = { msPrevia: +(M.ms || 0).toFixed(1) }; ARB.mov = null; arbQuitarFantasma(M); M.tapadas.forEach(pvSync); return arbMoverA(M.q, M.x, M.y); }

// ---------- operaciones ----------
function arbMoverA(q, x, y) { if (arbEnv(S.result).suelo(x, y) == null) { ARB.msg = 'Ahí no hay terreno generado: no se movió.'; obPanel(); return null; } const a = arbAviso(x, y); return arbPoner(ARBED.mover(S.arbolesEd, arbF(), q.ficha, [x, y], (q.e && q.e.r) || 0), a ? `Quedó ${a.txt}.` : ''); }
function arbGirarA(q, r) { return arbPoner(ARBED.mover(S.arbolesEd, arbF(), q.ficha, q.e && q.e.p ? q.e.p : null, r), ''); }
function arbQuitar(q) { return arbPoner(ARBED.quitar(S.arbolesEd, arbF(), [q.c]), 'Árbol borrado. La cruz roja marca su lugar.'); }
function arbDevolver(q) { return arbPoner(ARBED.restaurar(S.arbolesEd, arbF(), [q.c]), 'El árbol volvió a su lugar.'); }
// por área, a propósito: los árboles que están a menos de r metros de (x, y)
function arbDespejar(x, y, r) { const F = arbF(), g = ARBED.grupo(S.arbolesEd, F), C = [], r2 = r * r; for (let i = 0; i < F.n; i++) { if (F.fueraDe && F.fueraDe[i]) continue; if (F.fl[i] & 256) continue; const c = Core.arbolCelda(F, F.gx[i], F.gy[i]); if ((c.x - x) ** 2 + (c.y - y) ** 2 <= r2) C.push([F.gx[i], F.gy[i]]); } for (const e of g ? g.m : []) { const c = Core.arbolCelda(F, e.c[0], e.c[1]), [a, b] = e.p || [c.x, c.y]; if ((a - x) ** 2 + (b - y) ** 2 <= r2) C.push(e.c); }
  if (!C.length) { ARB.msg = 'No hay árboles automáticos ahí.'; obPanel(); return 0; } arbPoner(ARBED.quitar(S.arbolesEd, F, C), `${C.length} árbol(es) borrados.`); return C.length; }
function arbDevolverZona(x, y, r) { const F = arbF(), g = ARBED.grupo(S.arbolesEd, F), C = [], r2 = r * r, cerca = (a, b) => (a - x) ** 2 + (b - y) ** 2 <= r2; if (g) { for (let i = 0; i < g.q.length; i += 2) { const c = Core.arbolCelda(F, g.q[i], g.q[i + 1]); if (cerca(c.x, c.y)) C.push([g.q[i], g.q[i + 1]]); } for (const e of g.m) { const c = Core.arbolCelda(F, e.c[0], e.c[1]); if (cerca(c.x, c.y) || (e.p && cerca(e.p[0], e.p[1]))) C.push(e.c); } }
  if (!C.length) { ARB.msg = 'No hay árboles cambiados ahí.'; obPanel(); return 0; } arbPoner(ARBED.restaurar(S.arbolesEd, F, C), `${C.length} árbol(es) como los puso la app.`); return C.length; }

// ---------- panel ----------
const arbNumHtml = (id, txt, v, st, un, mn, mx) => `<label class="vp-p">${txt} <span><input type="number" id="${id}" value="${v}" step="${st}"${mn != null ? ` min="${mn}"` : ''}${mx != null ? ` max="${mx}"` : ''}> ${un}</span></label>`;
const arbZonaHtml = () => `<div class="vp-e"><b>Alrededor (varios árboles)</b></div>${arbNumHtml('arbRad', 'Radio', ARB.radio, 1, 'm', 2, 100)}<div class="row"><button type="button" class="b sm" id="arbDesp">Borrar los de alrededor</button><button type="button" class="b sm" id="arbDevZ">Devolver los de alrededor</button></div>`;
const arbMsgHtml = () => ARB.msg ? `<div class="mut" role="status" id="arbMsg"${/^Quedó|no hay/.test(ARB.msg) ? ' style="color:#ffb27a"' : ''}>${escHtml(ARB.msg)}</div>` : '';
// true = el panel es el del árbol elegido
function arbPanel() {
  const q = arbSel(); if (!q) return false; const el = $('#vpParams'), F = arbF(), s = edNearestD(q.x, q.y), a = q.quitado ? null : arbAviso(q.x, q.y), nom = arbNombre(q); if (ARB.mov) return true;
  $('#vpSel').textContent = nom; $('#vpSum').textContent = q.quitado ? 'Borrado' : q.e ? (q.e.p ? 'Movido' : 'Girado') : 'Puesto por la app'; $('#vpData').innerHTML = ''; $('#vpNear').innerHTML = '';
  el.innerHTML = q.quitado ? `${arbMsgHtml()}<div class="row"><button type="button" class="b sm" id="arbVuelve">⟲ Volver a poner</button></div>${arbZonaHtml()}`
    : `<div class="vp-t">Arrastralo para moverlo. Solo cambia este árbol.</div>${arbMsgHtml()}${a && !/^Quedó/.test(ARB.msg) ? `<div class="mut" style="color:#ffb27a">Está ${escHtml(a.txt)}.</div>` : ''}<div class="row"><button type="button" class="b sm" id="arbDel" title="Borrar (Supr)">🗑 Borrar</button>${q.e ? '<button type="button" class="b sm" id="arbVuelve">⟲ Como estaba</button>' : ''}<button type="button" class="b sm" data-arbr="-15">↺ 15°</button><button type="button" class="b sm" data-arbr="15">↻ 15°</button></div>`
    + arbNumHtml('arbRot', 'Giro', (q.e && q.e.r) || 0, 5, '°') + arbNumHtml('arbKm', 'En el km', +(s.d / 1000).toFixed(3), 0.001, 'km', 0, +(edR().total / 1000).toFixed(3)) + `<label class="vp-p">Lado <select id="arbLado"><option value="L"${s.lat >= 0 ? ' selected' : ''}>Izquierda</option><option value="R"${s.lat < 0 ? ' selected' : ''}>Derecha</option></select></label>` + arbNumHtml('arbLat', 'Distancia al medio del camino', +Math.abs(s.lat).toFixed(1), 0.5, 'm', 0, 1000)
    + ((q.ficha.f & 16) || (q.e && q.ficha.b && (S.result.bibInstancias || []).some(b => b.k === q.k && b.full === 1)) ? '<div class="mut">Acá se ve simplificado; en el juego sale completo.</div>' : '') + arbZonaHtml();
  const on = (id, f) => { const b = $('#' + id); if (b) b.onclick = f; }, num = (id, f) => { const i = $('#' + id); if (i) i.onchange = () => { const v = parseFloat(i.value); if (isFinite(v)) f(v); else obPanel(); }; };
  on('arbDel', () => arbQuitar(q)); on('arbVuelve', () => arbDevolver(q)); el.querySelectorAll('[data-arbr]').forEach(b => { b.onclick = () => arbGirarA(q, ((q.e && q.e.r) || 0) + +b.dataset.arbr); }); num('arbRot', v => arbGirarA(q, v));
  const lugar = () => { const km = parseFloat($('#arbKm').value), la = parseFloat($('#arbLat').value); if (!isFinite(km) || !isFinite(la)) return obPanel(); const d = edClampD(km * 1000), p = edAt(d, ($('#arbLado').value === 'R' ? -1 : 1) * Math.max(0, Math.min(1000, la))); arbMoverA(q, p.x, p.y); }; num('arbKm', lugar); num('arbLat', lugar); const la = $('#arbLado'); if (la) la.onchange = lugar;
  arbZonaWire(q.x, q.y); return true;
}
function arbZonaWire(x, y) { const i = $('#arbRad'); if (i) i.onchange = () => { const v = parseFloat(i.value); if (isFinite(v)) ARB.radio = Math.max(2, Math.min(100, v)); arbCapa(); obPanel(); if (PV.invalidate) PV.invalidate(2); }; const a = $('#arbDesp'), b = $('#arbDevZ'); if (a) a.onclick = () => arbDespejar(x, y, ARB.radio); if (b) b.onclick = () => arbDevolverZona(x, y, ARB.radio); }
// nada elegido: resumen de lo cambiado, para el panel de «Entorno»
function arbResumenHtml() { const F = arbF(); if (!F || OB.type !== 'select' || OB.sel) return ''; const g = ARBED.grupo(S.arbolesEd, F), q = g ? g.q.length / 2 : 0, m = g ? g.m.length : 0, aj = ARBED.ajenos(S.arbolesEd, F); if (!q && !m && !aj && !ARB.msg) return ''; return `<div class="vp-e"><b>Árboles puestos por la app</b></div>${arbMsgHtml()}${q || m ? `<div class="mut">${m} movido(s) o girado(s) · ${q} borrado(s)</div><div class="row"><button type="button" class="b sm" id="arbTodos">⟲ Devolver todos</button></div>` : ''}${aj ? `<div class="mut">${aj} cambio(s) son de otro recorrido o Variante: no se aplican.</div><div class="row"><button type="button" class="b sm" id="arbAjenos">Borrar esos cambios</button></div>` : ''}`; }
function arbResumenWire() { const F = arbF(), a = $('#arbTodos'), b = $('#arbAjenos'); if (a) a.onclick = () => arbPoner(ARBED.sinDe(S.arbolesEd, F), 'Todos los árboles como los puso la app (↶ lo deshace).'); if (b) b.onclick = () => arbPoner(ARBED.soloDe(S.arbolesEd, F), 'Se borraron los cambios de otros bosques.'); }
