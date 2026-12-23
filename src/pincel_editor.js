// ===== UX M3 (22/12/2026): pincel de terreno en el editor 3D =====
// Datos, fórmula y reglas: src/pincel.js. Acá: el dato en el estado (S.pincelTerreno), la vista previa, la consolidación y los controles.
// - Mientras se arrastra solo se mueven vértices de la vista 3D (nunca el modelo) con la MISMA función que consolida (PINCEL … con()).
// - Al soltar: una pincelada = un comando de deshacer; se recalcula solo su zona (Core.patchTerrain) y lo que se apoya en ella.
// - El camino no se rehace: ninguna malla del núcleo depende del terreno generado.
var PT = { op: 's', r: 20, ks: 1, kz: 0.8, prot: true, km: null, lado: 'L', lat: 40, largo: 0, alt: '', trazo: null, pv: null, raf: 0, t: 0, ring: null, msg: '', stats: null }; // var: editor3d.js lo mira con typeof
const PT_TXT = { s: 'Sube el terreno formando una loma: la intensidad son los metros que sube en el centro.', b: 'Baja el terreno formando un hueco: la intensidad son los metros que baja en el centro.',
  z: 'Quita crestas, quiebres y pozos sin cambiar la pendiente general.', a: 'Lleva el terreno a una misma altura: la del punto donde empezás.' };

// ---------- datos ----------
const pincelBase = B => ({ P: B.P, h0: B.h0 || 0, natural: (x, y) => { const h = B.height(x, y); return Number.isFinite(h) ? h : 0; } });
function pincelCargar(st) { const av = []; S.pincelTerreno = PINCEL.normalizar(st && st.pincelTerreno, av); if (av.length) log('Terreno editado con el pincel: ' + av.slice(0, 5).join(' · ') + (av.length > 5 ? ` (y ${av.length - 5} más)` : '') + '. Eso se descartó.', 'warn'); }
// lo que necesita el terreno (rebuildGen → terOpts): {} sin pinceladas
function pincelTerOpts(B) { const K = S.pincelTerreno ? PINCEL.crear(S.pincelTerreno, pincelBase(B)) : null; return K ? { pincel: K, pincelDato: S.pincelTerreno } : {}; }
// ¿Cambió lo que había debajo (elevación) o al lado (trazado) desde que se hicieron? Las pinceladas quedan en su lugar del mapa; se avisa una vez y se
// anota lo nuevo (n: altura natural, c: distancia al eje). «Aplanar» conserva su altura respecto del terreno natural.
function pincelRevisar(B, res) {
  const D = S.pincelTerreno; if (!D || !res || !res.C) return null; const b = pincelBase(B), eje = [], elev = []; let mx = 0;
  const T = D.t.map((s, i) => { const [x, y] = PINCEL.puntos(s, B.P)[0], q = { ...s }, n = +(b.natural(x, y) + b.h0).toFixed(3); let d2 = Infinity; for (const p of res.C) { const e = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (e < d2) d2 = e; } const c = Math.min(999, Math.round(Math.sqrt(d2)));
    if (s.n != null && Math.abs(n - s.n) > 0.05) { elev.push(i + 1); mx = Math.max(mx, Math.abs(n - s.n)); if (s.o === 'a') q.a = +(s.a + n - s.n).toFixed(3); q.n = n; } else if (s.n == null) q.n = n;
    if (s.c != null && Math.abs(c - s.c) > 2) eje.push(i + 1); if (s.c == null || Math.abs(c - s.c) > 2) q.c = c; return q; });
  const lista = L => L.length === 1 ? `la pincelada ${L[0]}` : `${L.length} pinceladas`;
  if (eje.length) log(`El camino se movió cerca del terreno editado con el pincel (${lista(eje)}): lo editado queda en su lugar del mapa y el camino nuevo queda protegido. Revisá esa zona en la vista 3D.`, 'warn');
  if (elev.length) log(`Cambió la elevación debajo del terreno editado con el pincel (${lista(elev)}, hasta ${mx.toFixed(1).replace('.', ',')} m): Subir, Bajar y Suavizar siguen sobre el terreno nuevo y Aplanar se corrió lo mismo.`, 'warn');
  const nuevo = { v: 1, t: T }; if (JSON.stringify(nuevo) !== JSON.stringify(D)) S.pincelTerreno = nuevo; return { eje, elev };
}
function pincelAfuera(B, ter) { const D = S.pincelTerreno; if (!D || !ter) return 0; const res = (B.bbox.maxx - B.bbox.minx) / (ter.nx - 1) || 1, R = S.live && S.live.terOpts ? S.live.terOpts.res : res;
  const n = D.t.filter(s => !PINCEL.puntos(s, B.P).some(([x, y]) => { const i = Math.round((x - B.bbox.minx) / R), j = Math.round((y - B.bbox.miny) / R); return i >= 0 && j >= 0 && i < ter.nx && j < ter.ny && ter.need[j * ter.nx + i]; })).length;
  if (n) log(`${n} pincelada(s) de terreno quedaron fuera del terreno generado: no se ven ni se exportan, pero siguen guardadas en el proyecto (se pueden borrar en la herramienta «Terreno»).`, 'warn'); return n; }

// ---------- consolidación (la llama liveCommitNow) ----------
// qué cambió respecto de lo que ya tiene el terreno: { zonas, solo } y deja la fórmula nueva en L.terOpts. null = nada
const pincelClave = D => D && D.t ? { t: D.t.map(s => { const q = { ...s }; delete q.c; if (s.o !== 'a') delete q.n; return q; }) } : null; // c y n (salvo Aplanar) son solo para los avisos
function pincelCambio(L) {
  const o = L.terOpts; if (!o || o.pincelDato === (S.pincelTerreno || undefined) || (!o.pincelDato && !S.pincelTerreno)) return null; const B = pincelBase(S.base), D = PINCEL.diferencia(pincelClave(o.pincelDato), pincelClave(S.pincelTerreno), B, o.res);
  o.pincelDato = S.pincelTerreno || undefined; o.pincel = PINCEL.crear(S.pincelTerreno || { v: 1, t: [] }, { ...B, vacio: true }); return D.zonas.length ? { zonas: D.zonas, solo: D.libre ? 'libre' : 'pincel' } : null;
}
// sin ninguna pincelada: el terreno vuelve a la cuenta de siempre
function pincelTrasCambio(L) { const o = L.terOpts; if (o && o.pincel && !o.pincel.n) { delete o.pincel; delete o.pincelDato; } }
function pincelPoner(D) { edPushUndo(); S.pincelTerreno = D && D.t.length ? D : null; pincelPreviaFin(true); if (edFinOperacion() === 'revertida') return; const t0 = performance.now(); return liveCommit().then(() => { PT.stats = { ...(PT.stats || {}), ms: Math.round(performance.now() - t0) }; edBar(); pincelPanel(); }); }
function pincelConsolidar(s) {
  if (S.pincelTerreno && S.pincelTerreno.t.length >= PINCEL.RANGO.max) { PT.msg = `Llegaste al máximo de ${PINCEL.RANGO.max} pinceladas.`; pincelPreviaFin(); pincelPanel(); return null; }
  const ef = pincelPrevia(s); if (!ef || !ef.n) { pincelPreviaFin(); PT.msg = ef && ef.fuera ? 'Ahí no hay terreno generado.' : !s.libre && ef && ef.prot ? 'No cambió nada: esa zona es del camino y está protegida.' : 'No cambió nada: el terreno ya estaba así.'; pincelPanel(); return null; }
  PT.msg = `${PINCEL.OPS[s.o]}: cambio de hasta ${ef.max.toFixed(2).replace('.', ',')} m.`;
  const [x, y] = PINCEL.puntos(s, S.base.P)[0], q = { ...s, n: s.n != null ? s.n : +(S.base.height(x, y) + (S.base.h0 || 0)).toFixed(3), c: Math.min(999, Math.round(edNearestD(x, y).dist)) };
  return pincelPoner({ v: 1, t: [...(S.pincelTerreno ? S.pincelTerreno.t : []), q] });
}

// ---------- vista previa ----------
// Guarda en PT.pv la grilla evaluada (lo que ya estaba no se recalcula en cada movimiento) y qué vértices movió. Solo toca los arreglos del visor.
function pincelPrevia(s) {
  const R = S.result, L = S.live, o = L && L.terOpts, ter = R && R.ter; if (!ter || !o || !PV.byMesh) return null; const t0 = performance.now(); let V = PT.pv;
  if (!V || V.ter !== ter || V.dato !== S.pincelTerreno || V.segs !== o.segs) { pincelPreviaFin(true); const op = { ...o, pincel: PINCEL.crear(S.pincelTerreno || { v: 1, t: [] }, { ...pincelBase(S.base), vacio: true }) }; V = PT.pv = { ter, dato: S.pincelTerreno, segs: o.segs, g: Core.terrenoPincel(ter, op), lagos: o.lakes, m: new Map(), ix: new WeakMap() }; }
  const C = V.g.con(s), bb = C.t.bb, { nx, ny, H, need } = ter, x0 = R.bbox.minx, y0 = R.bbox.miny, res = o.res, N = new Map(); let mx = 0, hay = 0, prot = 0;
  for (let j = Math.max(0, Math.ceil((bb.miny - y0) / res)); j <= Math.min(ny - 1, Math.floor((bb.maxy - y0) / res)); j++) for (let i = Math.max(0, Math.ceil((bb.minx - x0) / res)); i <= Math.min(nx - 1, Math.floor((bb.maxx - x0) / res)); i++) { const k = j * nx + i; if (!need[k]) continue; hay++;
    if (!(s.libre ? V.g.libreDeBorde(i, j) : V.g.libreDeCamino(i, j))) { prot++; continue; } const h = Math.fround(Core.terrenoLagos(o, x0 + i * res, y0 + j * res, C.altura(i, j))); if (h !== H[k]) { N.set(k, h); mx = Math.max(mx, Math.abs(h - H[k])); } }
  // vértices: primero vuelve lo del movimiento anterior y después se aplica el nuevo (siempre desde el modelo: no se acumula)
  const toc = new Set(), poner = (a, m, v, z) => { a[v * 3 + 1] = z; };
  for (const [m, q] of V.m) { const mesh = PV.byMesh.get(m); if (!mesh) { V.m.delete(m); continue; } const a = mesh.geometry.attributes.position.array; for (const v of q.v) poner(a, m, v, m.v[v][2]); q.v.length = 0; toc.add(m); }
  for (const m of R.meshes) { if (!m.terrain || !m.gk || !edHit(edMeshBB(m), bb)) continue; const mesh = PV.byMesh.get(m); if (!mesh) continue; let ix = V.ix.get(m); if (!ix) { ix = new Map(); m.gk.forEach((k, v) => ix.set(k, v)); V.ix.set(m, ix); }
    let q = V.m.get(m), a = null; const it = N.size < ix.size ? N : ix; for (const [k] of it) { const v = ix.get(k), h = N.get(k); if (v === undefined || h === undefined) continue;
      if (!q) { const nr = mesh.geometry.attributes.normal; q = { v: [], nor: nr ? Float32Array.from(nr.array) : null }; V.m.set(m, q); } if (!a) a = mesh.geometry.attributes.position.array; poner(a, m, v, h); q.v.push(v); toc.add(m); } }
  for (const m of toc) { const q = V.m.get(m), g = PV.byMesh.get(m).geometry; g.attributes.position.needsUpdate = true; if (q.v.length) g.computeVertexNormals(); else if (q.nor) { g.attributes.normal.array.set(q.nor); g.attributes.normal.needsUpdate = true; } g.computeBoundingSphere(); }
  V.n = (V.n || 0) + 1; V.ms = performance.now() - t0; PT.stats = { nodos: N.size, mallas: toc.size, msPrevia: +V.ms.toFixed(1), max: mx }; if (PV.invalidate) PV.invalidate(2); return { n: N.size, max: mx, fuera: !hay, prot: hay > 0 && prot === hay, h: N };
}
// deja la vista exactamente como estaba. sinDibujar: la consolidación viene enseguida (la imagen queda hasta que llega)
function pincelPreviaFin(sinDibujar) {
  const V = PT.pv; PT.pv = null; if (!V || !V.m.size) return false; for (const [m, q] of V.m) { const mesh = PV.byMesh && PV.byMesh.get(m); if (!mesh || !q.v.length) continue; const g = mesh.geometry, a = g.attributes.position.array;
    for (const v of q.v) a[v * 3 + 1] = m.v[v][2]; g.attributes.position.needsUpdate = true; if (q.nor) { g.attributes.normal.array.set(q.nor); g.attributes.normal.needsUpdate = true; } g.computeBoundingSphere(); }
  if (PV.invalidate && !sinDibujar) PV.invalidate(2); return true;
}

// ---------- mouse sobre el visor ----------
const pincelOn = () => ED.tool === 'terreno' && !!edR() && typeof PINCEL !== 'undefined' && !(typeof edElegido === 'function' && edElegido());
const pincelK = () => PINCEL.metros(PT.op) ? PT.ks : PT.kz;
// altura que se ve: el terreno del modelo o, sobre el camino, la calzada. No mira la vista previa: el trazo no se «sube» a la loma que va armando
function pincelSuelo(x, y) { const h = obGround()(x, y), q = edNearestD(x, y), p = q.dist < 40 ? edAt(q.d) : null; return p && Math.abs(q.lat) <= p.hw ? Math.max(h, edAt(q.d, q.lat).h) : h; }
function pincelHit(ev) {
  const f = camGround(), r = edRay(ev).ray; if (!f) return null; const en = t => { const x = r.origin.x + r.direction.x * t, y = -(r.origin.z + r.direction.z * t); return [x, y, r.origin.y + r.direction.y * t - f(x, y)]; };
  let t0 = 0, p0 = en(0); if (p0[2] <= 0) return null; for (let t = 1; t < 4000; t += Math.max(1, Math.min(25, p0[2] * 0.4))) { const p = en(t); if (p[2] <= 0) { let a = t0, b = t; for (let k = 0; k < 24; k++) { const m = (a + b) / 2; if (en(m)[2] > 0) a = m; else b = m; } const q = en(b); return { x: q[0], y: q[1], h: f(q[0], q[1]) }; } t0 = t; p0 = p; }
  return null;
}
function pincelAro(p) {
  if (PT.ring) { PV.scene.remove(PT.ring); PT.ring.geometry.dispose(); PT.ring.material.dispose(); PT.ring = null; } if (!p || !PV.scene) { if (PV.invalidate) PV.invalidate(1); return; }
  const f = obGround(), v = []; for (let k = 0; k <= 48; k++) { const a = k / 48 * Math.PI * 2, x = p.x + Math.cos(a) * PT.r, y = p.y + Math.sin(a) * PT.r; v.push(new THREE.Vector3(x, f(x, y) + 0.4, -y)); }
  PT.ring = new THREE.Line(new THREE.BufferGeometry().setFromPoints(v), new THREE.LineBasicMaterial({ color: { s: 0x7cff7c, b: 0xffa24a, z: 0x7cc8ff, a: 0xffe14a }[PT.op], depthTest: false, transparent: true, opacity: 0.9 })); PT.ring.renderOrder = 30; PV.scene.add(PT.ring); if (PV.invalidate) PV.invalidate(1);
}
function pincelArmar(pts, alt) { const o = { o: PT.op, r: PT.r, k: pincelK(), ...(PT.prot ? {} : { libre: 1 }) }; if (PT.op !== 'a') return PINCEL.codificar(o, pts, S.base.P);
  const s0 = PINCEL.codificar({ ...o, a: 0, n: 0 }, pts, S.base.P), [x, y] = PINCEL.puntos(s0, S.base.P)[0], h0 = S.base.h0 || 0; s0.n = +(S.base.height(x, y) + h0).toFixed(3); s0.a = +(alt != null ? alt : pincelSuelo(x, y) + h0).toFixed(3); return s0; }
function pincelAbajo(ev) { if (!pincelOn() || S.busy || ED.regen || ED.rb.fase === 'calc') return false; const p = pincelHit(ev); if (!p) return false; pincelPreviaFin(true); PT.trazo = { pts: [[p.x, p.y]], alt: PT.op === 'a' ? pincelSuelo(p.x, p.y) + (S.base.h0 || 0) : null }; PT.t = 0; PT.msg = ''; pincelAro(p); pincelPronto(); return true; }
function pincelMueve(ev) { const T = PT.trazo; if (!T) return; const p = pincelHit(ev); if (!p) return; const u = T.pts[T.pts.length - 1]; T.ult = [p.x, p.y]; if (Math.hypot(p.x - u[0], p.y - u[1]) >= Math.max(0.5, PT.r / 12)) T.pts.push([p.x, p.y]); PT.aro = p; pincelPronto(); }
const pincelPts = T => T.ult && Math.hypot(T.ult[0] - T.pts[T.pts.length - 1][0], T.ult[1] - T.pts[T.pts.length - 1][1]) > 0.1 ? [...T.pts, T.ult] : T.pts;
// un cuadro de vista previa por vez, con el intervalo de M1/M8-C (150 ms, o 3 cuadros si dibujar es lento)
function pincelPronto() { if (PT.raf) return; const t1 = performance.now(); PT.raf = requestAnimationFrame(() => { PT.raf = 0; const T = PT.trazo, t = performance.now(); if (!T) return; EDPZ.gap = EDPZ.gap ? Math.max(t - t1, 0.8 * EDPZ.gap) : t - t1; if (PT.t && t - PT.t < edPzIntervalo()) { pincelPronto(); return; } PT.t = t; if (PT.aro) { pincelAro(PT.aro); PT.aro = null; } pincelPrevia(pincelArmar(pincelPts(T), T.alt)); }); }
function pincelArriba() { const T = PT.trazo; if (!T) return null; PT.trazo = null; if (PT.raf) { cancelAnimationFrame(PT.raf); PT.raf = 0; } PT.aro = null; return pincelConsolidar(pincelArmar(pincelPts(T), T.alt)); }
function pincelCancelar() { if (!PT.trazo && !PT.pv) return false; PT.trazo = null; PT.aro = null; if (PT.raf) { cancelAnimationFrame(PT.raf); PT.raf = 0; } pincelPreviaFin(); return true; }
function pincelSobre(ev) { pincelAro(pincelHit(ev)); PV.renderer.domElement.style.cursor = 'crosshair'; }
function pincelSalir() { pincelCancelar(); if (PT.ring) pincelAro(null); if (PV.renderer) PV.renderer.domElement.style.cursor = ''; }

// ---------- con números ----------
function pincelKm() { if (PT.km != null) return PT.km; const r = edR(), d = S.sel ? (S.sel.d0 + S.sel.d1) / 2 : PV.controls && PV.controls.target ? edNearestD(PV.controls.target.x, -PV.controls.target.z).d : r.total / 2; return +(d / 1000).toFixed(3); }
function pincelNumTrazo() { const r = edR(), d = Math.max(0, Math.min(r.total, pincelKm() * 1000)), lat = (PT.lado === 'R' ? -1 : 1) * PT.lat, L = PT.largo, a = Math.max(0, d - L / 2), b = Math.min(r.total, d + L / 2), n = L > 0 ? Math.max(1, Math.ceil((b - a) / Math.max(4, PT.r / 4))) : 0, pts = [];
  for (let k = 0; k <= n; k++) { const p = edAt(n ? a + (b - a) * k / n : d, lat); pts.push([p.x, p.y]); } const alt = parseFloat(String(PT.alt).replace(',', '.')); return pincelArmar(pts, PT.op === 'a' && isFinite(alt) ? alt : null); }
function pincelNumPrevia() { const s = pincelNumTrazo(), ef = pincelPrevia(s), [x, y] = PINCEL.puntos(s, S.base.P)[s.p ? s.p.length >> 2 : 0]; pincelAro({ x, y }); PT.msg = !ef || ef.fuera ? 'Ahí no hay terreno generado.' : !ef.n ? (ef.prot ? 'Esa zona es del camino y está protegida.' : 'Ahí el terreno ya está así.') : `Vista previa: cambio de hasta ${ef.max.toFixed(2).replace('.', ',')} m. «Aplicar» lo deja hecho.`; pincelMsg(); return ef; }
function pincelMsg() { const e = $('#ptMsg'); if (e) { e.textContent = PT.msg || ''; e.style.display = PT.msg ? '' : 'none'; } }

// ---------- panel ----------
function pincelPanel() {
  const el = $('#vpParams'); if (!el || ED.tool !== 'terreno' || !edR()) return; const M = PINCEL.metros(PT.op), RG = PINCEL.RANGO, T = S.pincelTerreno ? S.pincelTerreno.t : [], rMin = Math.max(RG.r[0], S.live && S.live.terOpts ? 2 * S.live.terOpts.res : 0); if (PT.r < rMin) PT.r = rMin;
  const num = (id, txt, v, st, un, mn, mx, tip) => `<label class="vp-p"${tip ? ` title="${tip}"` : ''}>${txt} <span><input type="number" id="${id}" value="${v}" step="${st}" min="${mn}" max="${mx}"> ${un}</span></label>`;
  $('#vpSum').innerHTML = `<b>Terreno</b> · ${PINCEL.OPS[PT.op]}`; $('#vpSel').textContent = 'Arrastrá sobre el terreno, al costado del camino'; $('#vpData').innerHTML = ''; $('#vpNear').innerHTML = '';
  el.innerHTML = `<div class="vp-p" role="group" aria-label="Qué hace el pincel"><span>${Object.entries(PINCEL.OPS).map(([k, n]) => `<button type="button" class="b sm${k === PT.op ? ' on' : ''}" data-pt="${k}" aria-pressed="${k === PT.op}">${n}</button>`).join(' ')}</span></div><div class="vp-t">${PT_TXT[PT.op]}</div>`
    + num('ptR', 'Radio', PT.r, 1, 'm', rMin, RG.r[1]) + (M ? num('ptK', 'Intensidad', PT.ks, 0.1, 'm', RG.ks[0], RG.ks[1]) : num('ptK', 'Intensidad', Math.round(PT.kz * 100), 5, '%', 5, 100))
    + `<label class="vp-p" title="La calzada, el cordón, las cunetas y las banquinas quedan exactamente iguales, y el cambio empieza de a poco al alejarse">Proteger el camino <input type="checkbox" id="ptProt"${PT.prot ? ' checked' : ''}></label>${PT.prot ? '' : '<div class="mut" style="color:#ffb27a">Sin protección el terreno puede tapar la cuneta y la calzada. El camino no sube ni baja: para eso está «Altura / pendiente».</div>'}`
    + `<div class="mut">Soltar deja hecho el cambio: cada pincelada se deshace con un ↶. La cámara se mueve con el botón derecho, la rueda o WASD.</div>`
    + `<div class="vp-e"><b>Con números</b></div>` + num('ptKm', 'Centro en el km', pincelKm(), 0.01, 'km', 0, +(edR().total / 1000).toFixed(3))
    + `<label class="vp-p">Lado <select id="ptLado"><option value="L"${PT.lado === 'L' ? ' selected' : ''}>Izquierda</option><option value="R"${PT.lado === 'R' ? ' selected' : ''}>Derecha</option></select></label>` + num('ptLat', 'Distancia al medio del camino', PT.lat, 1, 'm', 0, 1000) + num('ptLargo', 'Largo, siguiendo el camino', PT.largo, 5, 'm', 0, 2000)
    + (PT.op === 'a' ? `<label class="vp-p" title="Vacío = la altura que tiene el terreno en ese punto">Altura <span><input type="number" id="ptAlt" value="${PT.alt}" step="0.1" placeholder="la del punto"> m s. n. m.</span></label>` : '')
    + `<div class="row"><button type="button" class="b sm" id="ptVer">Vista previa</button><button type="button" class="b sm" id="ptGo">Aplicar</button></div><div class="mut" id="ptMsg" role="status"></div>`
    + (T.length ? `<div class="vp-e"><b>${T.length} pincelada${T.length === 1 ? '' : 's'}</b></div><div class="mut">Última: ${escHtml(PINCEL.nombre(T[T.length - 1]))}</div><div class="row"><button type="button" class="b sm" id="ptUlt">Borrar la última</button><button type="button" class="b sm" id="ptTodo">Borrar todas</button></div>` : '');
  pincelMsg(); el.querySelectorAll('button[data-pt]').forEach(b => b.onclick = () => { PT.op = b.dataset.pt; PT.msg = ''; pincelPreviaFin(); pincelAro(null); pincelPanel(); });
  // números: lo escrito se acota al salir del campo; con una vista previa a la vista, la sigue
  const liga = (id, fn, a, b) => { const i = $('#' + id); if (!i) return; i.oninput = () => { const v = parseFloat(i.value); if (!isFinite(v)) return; fn(Math.max(a, Math.min(b, v))); if (PT.pv && !PT.trazo) pincelNumPrevia(); }; i.onchange = () => { const v = parseFloat(i.value), w = isFinite(v) ? Math.max(a, Math.min(b, v)) : null; if (w == null || w !== v) pincelPanel(); }; };
  liga('ptR', v => { PT.r = v; }, rMin, RG.r[1]); if (M) liga('ptK', v => { PT.ks = v; }, ...RG.ks); else liga('ptK', v => { PT.kz = v / 100; }, 5, 100); liga('ptKm', v => { PT.km = v; }, 0, edR().total / 1000); liga('ptLat', v => { PT.lat = v; }, 0, 1000); liga('ptLargo', v => { PT.largo = v; }, 0, 2000);
  const sig = () => { if (PT.pv && !PT.trazo) pincelNumPrevia(); }, al = $('#ptAlt'); if (al) al.oninput = () => { PT.alt = al.value; sig(); }; $('#ptLado').onchange = ev => { PT.lado = ev.target.value; sig(); }; $('#ptProt').onchange = ev => { PT.prot = ev.target.checked; pincelPanel(); sig(); };
  $('#ptVer').onclick = pincelNumPrevia; $('#ptGo').onclick = () => { pincelAro(null); pincelConsolidar(pincelNumTrazo()); };
  const u = $('#ptUlt'), t = $('#ptTodo'); if (u) u.onclick = () => { PT.msg = ''; pincelPoner({ v: 1, t: S.pincelTerreno.t.slice(0, -1) }); }; if (t) t.onclick = () => { PT.msg = 'Terreno como lo generó la app (↶ lo deshace).'; pincelPoner(null); };
}
// historial: qué pasó entre dos estados (null = nada del terreno)
function pincelEtiqueta(a, b) { const A = a && a.t || [], B = b && b.t || []; if (JSON.stringify(pincelClave(a)) === JSON.stringify(pincelClave(b))) return null; if (B.length > A.length) return 'Terreno: ' + PINCEL.nombre(B[B.length - 1]); return B.length ? `Terreno: ${A.length - B.length} pincelada(s) menos` : 'Terreno: borrar las pinceladas'; }
