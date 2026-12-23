// ===== UX M9 fase 7 (23/12/2026): el editor muestra las herramientas de lo que se toca =====
// No hay herramientas nuevas ni otro editor: son los mismos botones de editor3d.js (ED_TOOLS), el pincel (pincel_editor.js) y los objetos
// (objetos.js). Acá se decide CUÁLES se ven, según lo que se tocó en la vista 3D, y se lleva la cámara a un sector de la revisión.
// ED.tool = 'nada': ninguna herramienta elegida; un toque elige lo que hay ahí. Con una herramienta elegida se sigue usando esa sobre el camino.
// Las reglas de M1 no cambian: tocar no crea nada y elegir un elemento no cambia la herramienta.
// Parte pura (node: tests/ux_m9_editor.test.js): GRUPOS, grupoDe, grupoDeEdicion, enBorde, explicar, sectores, estadoRevision.
var EDM9 = (function (W) {
  // [herramienta, nombre en el grupo]. 'pt:x' = pincel de terreno con esa acción; 'ob:x' = objeto de ese tipo
  const GRUPOS = {
    curva: { n: 'Curva', t: [['curve', '✋ Mover la curva'], ['bank', '⟋ Peralte']] },
    camino: { n: 'Camino', t: [['width', '↔ Ancho'], ['floor', '🟫 Superficie'], ['height', '⇕ Altura'], ['jump', '⤴ Salto'], ['bump', '◠ Lomo'], ['pothole', '◡ Bache'], ['ruts', '〰 Huellones'], ['serr', '≋ Serrucho']] },
    borde: { n: 'Borde', t: [['floor', '🟫 Cuneta'], ['barrier', '🚧 Barrera']] },
    terreno: { n: 'Terreno', t: [['pt:s', '⬆ Subir'], ['pt:b', '⬇ Bajar'], ['pt:z', '≈ Suavizar'], ['pt:a', '▬ Aplanar']] },
    entorno: { n: 'Entorno', t: [['place', '🏠 Objetos y árboles']] },
    agua: { n: 'Agua', t: [['pothole', '◡ Pozo'], ['ob:charco', '💧 Charco'], ['ob:lake', '🌊 Lago']] },
    todas: { n: 'Todas las herramientas', t: null },
  };
  const DE_CAMINO = new Set(['curva', 'camino', 'borde']), R_CURVA = 150;
  const GRUPO_KIND = { shape: 'curva', bank: 'curva', barr: 'borde', section: 'borde' };
  // grupo de una edición que ya existe. actual: el que está a la vista (un pozo tocado como agua sigue siendo agua)
  function grupoDeEdicion(e, actual) { if (!e) return null; if (e.kind === 'pothole' && actual === 'agua') return 'agua'; if (e.kind === 'piso') return e.road && e.road !== 'keep' ? 'camino' : 'borde'; return GRUPO_KIND[e.kind] || 'camino'; }
  // t: { que: 'agua' | 'objeto' | 'suelo', lat, hw, ancho del borde, radio }
  function enBorde(t) { return Math.abs(t.lat) > t.hw && Math.abs(t.lat) <= t.hw + t.borde; }
  function grupoDe(t) { if (t.que === 'agua') return 'agua'; if (t.que === 'objeto') return 'entorno'; if (Math.abs(t.lat) <= t.hw) return t.radio && t.radio <= R_CURVA ? 'curva' : 'camino'; return enBorde(t) ? 'borde' : 'terreno'; }

  // ---------- revisión en palabras simples ----------
  // tipo de zona de VALID → [texto, herramienta que lo corrige, su nombre, grupo], de más a menos importante
  const num = (v, k = 1) => Math.abs(v).toFixed(k).replace('.', ',').replace(/,0$/, '');
  const TIPOS = [
    ['calzadas que se pisan', () => 'El camino se pisa con otra parte del tramo', 'curve', 'Mover la curva', 'curva'],
    ['terreno atraviesa el camino', z => `El terreno tapa el camino (${Math.round(z.val * 100)} cm)`, 'smooth', 'Suavizar el camino', 'camino'],
    ['cambio brusco de ancho', () => 'El ancho cambia de golpe', 'width', 'Ancho', 'camino'],
    ['peralte fuerte', z => `El camino está muy inclinado hacia un lado (${num(Math.atan(z.val) * 180 / Math.PI)}°)`, 'bank', 'Peralte', 'curva'],
    ['quiebre de cresta', () => 'Loma con un quiebre brusco', 'smooth', 'Suavizar el camino', 'camino'],
    ['quiebre de hondonada', () => 'Hondonada con un quiebre brusco', 'smooth', 'Suavizar el camino', 'camino'],
    ['pendiente fuerte', z => `${z.val > 0 ? 'Subida' : 'Bajada'} muy fuerte (${Math.round(Math.abs(z.val) * 100)} %)`, 'height', 'Altura', 'camino'],
    ['desvío respecto del dato', z => `El camino quedó ${num(z.val)} m más ${z.val > 0 ? 'alto' : 'bajo'} que la altura medida`, 'height', 'Altura', 'camino'],
    ['árbol en el camino', () => 'Hay un árbol movido a mano sobre el camino o una barrera', 'place', 'Objetos y árboles', 'entorno'], // UX M5
    ['pico en el dato de elevación', () => 'La altura medida tiene un salto raro: puede ser un árbol o un error del dato', 'smooth', 'Suavizar el camino', 'camino'],
  ];
  const ORIGEN = { 'medición confirmada': 'El terreno medido también es así: puede estar bien.', 'posible error de medición': 'Puede ser un error del dato de altura.', 'interpolación / suavizado': 'Sale de cómo se suavizó el camino.', 'corregido a mano': 'Lo editaste vos.' };
  function explicar(z) { const k = TIPOS.findIndex(t => t[0] === z.type), t = TIPOS[k]; return t ? { orden: k, texto: t[1](z), herr: t[2], herrN: t[3], grupo: t[4], nota: ORIGEN[z.cls] || '' } : { orden: TIPOS.length, texto: z.type, herr: null, herrN: '', grupo: 'camino', nota: ORIGEN[z.cls] || '' }; }
  // zonas (una por tipo) → sectores del camino: las que se tocan se juntan, salvo que quede un sector de más de 200 m. Cada zona queda en uno solo.
  function sectores(zonas) {
    const out = []; for (const z of (zonas || []).slice().sort((a, b) => a.d0 - b.d0 || a.d1 - b.d1)) { const u = out[out.length - 1];
      if (u && z.d0 <= u.d1 + 15 && (z.d1 <= u.d1 || z.d1 - u.d0 <= 200)) { u.d1 = Math.max(u.d1, z.d1); u.zonas.push(z); } else out.push({ d0: z.d0, d1: z.d1, zonas: [z] }); }
    for (const s of out) { const m = s.zonas.map(explicar).sort((a, b) => a.orden - b.orden), v = new Set(); s.motivos = m.filter(x => !v.has(x.texto) && v.add(x.texto)); s.texto = s.motivos[0].texto; }
    return out;
  }
  // rep: lo que devuelve VALID.run (null = falló). estado: 'bien' | 'revisar' | 'nose'
  function estadoRevision(rep, falla) {
    if (!rep) return { estado: 'nose', texto: 'No se pudo comprobar', nota: falla || '', sectores: [] };
    const sin = rep.n ? Object.entries(rep.src || {}).reduce((a, [k, v]) => a + (/^Sin dato/.test(k) ? v : 0), 0) / rep.n : 1, nan = rep.n ? (rep.nan || 0) / rep.n : 1, falta = Math.min(1, Math.max(sin, nan)), pct = Math.max(1, Math.round(falta * 100)), S9 = sectores(rep.zones);
    if (falta > 0.5) return { estado: 'nose', texto: 'No se pudo comprobar', nota: `Falta la altura medida en el ${pct} % del tramo.`, sectores: S9 };
    const nota = falta > 0 ? `En el ${pct} % del tramo no hay altura medida: ahí no se comprobó.` : '';
    return S9.length ? { estado: 'revisar', texto: `Hay ${S9.length} sector${S9.length > 1 ? 'es' : ''} para revisar`, nota, sectores: S9 } : { estado: 'bien', texto: 'Correcto', nota, sectores: S9 };
  }
  const PURO = { GRUPOS, grupoDe, grupoDeEdicion, enBorde, explicar, sectores, estadoRevision };
  if (typeof document === 'undefined') return PURO;

  // ---------- interfaz ----------
  const $id = id => document.getElementById(id);
  let grupo = null, toque = null, sector = null, hasta = false, clave = '', armado = false;
  const css = `.m9no{display:none!important}#vpGrupos{display:flex;flex-wrap:wrap;gap:4px;margin:8px 0 0}#vpGrupos button{background:none;color:#cfd4d9;border:1px solid #fff3;border-radius:14px;padding:5px 10px;font:inherit;font-size:12px;cursor:pointer}#vpGrupos button[aria-pressed=true]{background:#e6e9ec;color:#111}
#vpTools .ancho{grid-column:1/-1}#vpHasta{order:90}#vpSoltar{order:91}#vpTools input{grid-column:1/-1;padding:6px 8px}#vpanel .m9sec{border-left:3px solid #ffd200;padding:4px 8px;margin:6px 0}#viewer3d canvas{touch-action:none}
#vmas{display:flex;flex-wrap:wrap;gap:5px;align-items:center;flex-basis:100%;order:9}#vmas[hidden]{display:none}#edBar button{min-height:32px}#vpanel a{color:#9ecbff}#vpanel.m9-uno .ob-types{display:none}#vpanel,#edHist{color-scheme:dark}body.m9-on.m9-3d:not(.m9-vista) #coordHud{display:none!important}
@media(max-width:900px){#vtop{gap:5px}#vbar button,#edBar button{min-height:40px}#edBar{flex-wrap:wrap}#vpanel{max-height:46%;bottom:138px}#viewer.noprof #vpanel{bottom:8px}#vpTools{grid-template-columns:repeat(3,1fr)}#vpTools.usando .b:not(.on):not(.ancho),#vpTools.usando input{display:none}#vpTools.usando .ancho{grid-column:auto}#vpTools .b,#vpGrupos button,#vpanel .b.sm,#vpParams .b{min-height:40px}#vpGrupos{flex-wrap:nowrap;overflow-x:auto}#vpGrupos button{flex:0 0 auto}#vhint,#viewer.noprof #vhint{top:104px;bottom:auto;max-width:90%}#vpanel .vp-p input,#vpanel .vp-p select{min-height:36px;font-size:16px}#vpanel .vp-help{display:none}}`;
  const neutra = () => ED.tool === 'nada' && !edElegido();
  const eligiendo = () => ED.tool === 'place' && OB.type === 'select';
  const boton = t => document.querySelector(`#vpTools button[data-tool="${t}"]`);

  function montar() {
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    const g = $id('vpGrupos'), T = $id('vpTools'); if (!g || !T) return;
    g.innerHTML = Object.entries(GRUPOS).map(([k, x]) => `<button type="button" data-g="${k}" aria-pressed="false">${x.n}</button>`).join(''); g.querySelectorAll('button').forEach(b => { b.onclick = () => elegirGrupo(b.dataset.g); });
    T.querySelectorAll('button[data-tool]').forEach(b => { b.dataset.nombre = b.textContent; const f = b.onclick; b.onclick = ev => { armado = b.dataset.tool !== 'place'; hasta = false; if (b.dataset.tool === 'place') OB.type = 'select'; f.call(b, ev); }; });
    for (const x of ['terreno', 'agua']) for (const [k, n] of GRUPOS[x].t) if (k.includes(':')) { const b = document.createElement('button'); b.type = 'button'; b.className = 'b'; b.dataset.m9 = k; b.textContent = n; b.onclick = () => armarOtra(k); T.appendChild(b); }
    const q = document.createElement('input'); q.id = 'vpBusca'; q.type = 'search'; q.placeholder = 'Buscar una herramienta'; q.setAttribute('aria-label', 'Buscar una herramienta'); q.oninput = () => pintar(true); T.prepend(q);
    const mk = (id, t, f, tip) => { const b = document.createElement('button'); b.type = 'button'; b.id = id; b.className = 'b ancho'; b.textContent = t; b.title = tip; b.onclick = f; T.appendChild(b); };
    mk('vpHasta', '⇥ Marcar hasta otro punto', () => { hasta = true; edHint('Tocá el camino donde termina.'); pintar(true); }, 'Elegir un tramo: el próximo toque marca dónde termina (o Shift+clic)');
    mk('vpSoltar', '✓ Listo', () => soltar(), 'Dejar esta herramienta y volver a elegir tocando (Esc)');
    const v = $id('vmasBtn'), m = $id('vmas'); if (v && m) v.onclick = () => { m.hidden = !m.hidden; v.setAttribute('aria-expanded', String(!m.hidden)); v.classList.toggle('on', !m.hidden); document.body.classList.toggle('m9-vista', !m.hidden); };
    ED.tool = 'nada'; pintar(true);
  }
  // deja la herramienta. soloSiHay: devuelve false si no había ninguna (Esc sigue con lo suyo)
  function soltar(soloSiHay) {
    if (hasta) { hasta = false; edHint(''); pintar(true); if (soloSiHay) return true; }
    if (soloSiHay && (ED.tool === 'nada' || eligiendo())) return false;
    if (typeof pincelSalir === 'function') { pincelSalir(); PT.msg = ''; } ED.tool = 'nada'; ED.armado = null; armado = false; OB.sel = null; if (typeof arbElegir === 'function') arbElegir(null); if (ED.active && ED.active !== ED.elegido) ED.active = null; sector = null;
    edRefresh(); obRings(null); drawProfile(); return true;
  }
  function elegirGrupo(g) {
    grupo = g; const G = GRUPOS[g]; hasta = false; sector = null; if (toque && toque.grupo !== g && !(DE_CAMINO.has(g) && DE_CAMINO.has(toque.grupo))) toque = null;
    { const e = edElegido(); if (e && g !== 'todas' && grupoDeEdicion(e, g) !== g) ED.elegido = ED.active = null; }
    if (typeof arbElegir === 'function') arbElegir(null); if (g === 'entorno') { OB.sel = null; if (ED.tool === 'place') obRings(null); if (ED.tool !== 'place') { boton('place').onclick(); return; } } else if (ED.tool !== 'nada' && g !== 'todas' && !(G.t || []).some(([k]) => k === ED.tool)) { soltar(); return; }
    edRefresh();
  }
  function armarOtra(k) {
    const [q, x] = k.split(':'), t = toque; ED.elegido = ED.active = null;
    if (q === 'pt') { boton('terreno').onclick(); PT.op = x; if (t && t.grupo === 'terreno') { PT.km = +(t.d / 1000).toFixed(3); PT.lado = t.lat >= 0 ? 'L' : 'R'; PT.lat = Math.round(Math.abs(t.lat)); } pincelPanel(); return; }
    boton('place').onclick(); if (x === 'charco') { OB.type = 'nat'; OB.natT = 'charco'; } else OB.type = x; armado = true; obPanel(); obRings(null); pintar(true);
  }

  // qué se ve en el panel (barato: no rehace nada si no cambió; se llama también al arrastrar)
  function pintar(ya) {
    const T = $id('vpTools'), g0 = $id('vpGrupos'); if (!T || !g0) return; const e = edElegido(); if (e && grupo !== 'todas') grupo = grupoDeEdicion(e, grupo);
    const busca = ($id('vpBusca') || {}).value || '', punto = !!(S.sel && S.sel.d1 - S.sel.d0 < 1), k = [grupo, ED.tool, armado, OB.type, busca, punto, hasta, !!OB.sel, e ? e.kind : ''].join('|'); if (!ya && k === clave) return; clave = k;
    g0.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.g === grupo))); const G = GRUPOS[grupo], todas = grupo === 'todas', en = new Map((G && G.t) || []), Q = busca.trim().toLowerCase();
    const pincel = ED.tool === 'terreno' && !e, orden = [...en.keys()];
    T.querySelectorAll('button[data-tool]').forEach(b => { const n = b.dataset.tool; b.style.order = orden.indexOf(n) + 1; b.textContent = en.get(n) || b.dataset.nombre; b.classList.toggle('m9no', todas ? !!Q && !(b.dataset.nombre + ' ' + b.title).toLowerCase().includes(Q) : !en.has(n) || n === 'place'); b.classList.toggle('on', n === ED.tool); });
    T.querySelectorAll('button[data-m9]').forEach(b => { const n = b.dataset.m9; b.style.order = orden.indexOf(n) + 1; b.classList.toggle('m9no', !en.has(n) || (n.startsWith('pt:') && pincel)); b.classList.toggle('on', armado && ED.tool === 'place' && (n === 'ob:' + OB.type || (n === 'ob:charco' && OB.type === 'nat' && OB.natT === 'charco'))); });
    $id('vpanel').classList.toggle('m9-uno', ED.tool === 'place' && (grupo === 'agua' || (eligiendo() && !!OB.sel))); /* un objeto tocado: lo suyo, no la lista de cosas para poner (vuelve con «Entorno») */ T.classList.toggle('usando', ED.tool !== 'nada' && !eligiendo()); $id('vpBusca').classList.toggle('m9no', !todas); $id('vpHasta').classList.toggle('m9no', !(punto && !pincel && ED.tool !== 'place' && (todas || DE_CAMINO.has(grupo)))); $id('vpHasta').classList.toggle('on', hasta); $id('vpSoltar').classList.toggle('m9no', ED.tool === 'nada' || eligiendo());
  }
  const nombreToque = t => t.que === 'objeto' ? t.nombre : t.que === 'agua' ? 'Agua' : t.grupo === 'curva' ? `Curva a la ${t.k > 0 ? 'izquierda' : 'derecha'} (radio ${Math.round(t.radio)} m)` : t.grupo === 'borde' ? `Borde ${t.lat > 0 ? 'izquierdo' : 'derecho'}` : t.grupo === 'terreno' ? `Terreno, a ${Math.round(Math.abs(t.lat))} m del camino` : 'Camino';
  // panel cuando no hay herramienta y lo elegido no es el camino. true = ya está dibujado
  function panelPropio() {
    if (!neutra() || (S.sel && (!toque || DE_CAMINO.has(toque.grupo)))) return false; const t = toque;
    $id('vpSel').textContent = t ? nombreToque(t) : 'Tocá lo que quieras cambiar'; $id('vpSum').textContent = t ? `Km ${(t.d / 1000).toFixed(2).replace('.', ',')}` : 'O elegí de esta lista'; $id('vpNear').innerHTML = '';
    $id('vpData').innerHTML = ''; $id('vpParams').innerHTML = ayuda() || '<div class="mut">Una curva, el camino, el borde, el terreno, un árbol, un objeto o el agua: aparecen las herramientas de eso.</div>'; return true;
  }
  function ayuda() {
    if (sector && S.sel) { const s = sector, m = s.motivos[0]; return `<div class="m9sec"><b>${escHtml(m.texto)}</b>${s.motivos.slice(1).map(x => `<div>${escHtml(x.texto)}</div>`).join('')}${m.nota ? `<div class="mut">${escHtml(m.nota)}</div>` : ''}${m.herr ? `<button type="button" class="b sm" data-m9fix="${m.herr}">Corregir con «${escHtml(m.herrN)}»</button>` : ''}</div>`; }
    if (toque && toque.nota) return `<div class="mut">${escHtml(toque.nota)}</div>`;
    return grupo ? '<div class="mut">Elegí qué querés cambiar.</div>' : '';
  }

  // ---------- qué hay donde se tocó ----------
  const AGUA = /WATER|AGUA|CHARCO/i, esAgua = m => AGUA.test(m.name || '') || /^(water|puddle)/i.test(m.mat || '');
  const corta = (bb, ax, ay, bx, by) => { let t0 = 0, t1 = 1; for (const [a, d, lo, hi] of [[ax, bx - ax, bb.minx - 0.5, bb.maxx + 0.5], [ay, by - ay, bb.miny - 0.5, bb.maxy + 0.5]]) { if (Math.abs(d) < 1e-9) { if (a < lo || a > hi) return false; continue; } let u = (lo - a) / d, v = (hi - a) / d; if (u > v) [u, v] = [v, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) return false; } return true; };
  // primero el suelo (camino y terreno); después lo que haya delante, solo en las mallas que cruza el rayo
  function mirar(ev, soloSuelo) {
    const rc = edRay(ev), suelo = [], resto = []; for (const [m, o] of PV.byMesh) { if (!o.visible || m.physOnly || /^LINES_|SKY|HORIZ/i.test(m.name || '')) continue; if (/^(tuft|fade_)/.test(m.mat || '') || /^ROCKS_side|_(ramas|pozos|monticulos|pastoborde)$/.test(m.name || '')) continue; /* pasto, pintura y piedritas del borde: no son «un objeto» */ if ((m.route || m.terrain || m.side || m.mat === 'farland') && !esAgua(m)) suelo.push(o); else resto.push([m, o]); }
    const h = rc.intersectObjects(suelo, false)[0]; let mejor = h ? { que: 'suelo', p: h.point, dist: h.distance } : null; if (soloSuelo) return mejor;
    const o = rc.ray.origin, f = h ? h.point : rc.ray.at(1500, new THREE.Vector3()); rc.far = h ? h.distance + 0.05 : 1500;
    for (const [m, x] of resto) { if (!corta(edMeshBB(m), o.x, -o.z, f.x, -f.z)) continue; const Q = rc.intersectObject(x, false), q = (m.arb || m.arbEd) && typeof arbOpaco === 'function' ? Q.find(z => arbOpaco(m.mat, z.uv)) /* UX M5 */ : Q[0]; if (q && (!mejor || q.distance < mejor.dist || (esAgua(m) && q.distance < mejor.dist + 0.05))) { mejor = { que: esAgua(m) ? 'agua' : 'objeto', p: q.point, dist: q.distance, m, v: q.face ? q.face.a : null }; rc.far = q.distance; } }
    return mejor;
  }
  const anchoBorde = (r, i, lat) => { const P = r.SP && r.SP[i] && r.SP[i][lat > 0 ? 0 : 1]; const u = P && P.pts && P.pts.length > 2 ? P.pts[P.pts.length - 2][0] : 3; return Math.max(2, Math.min(8, Number.isFinite(u) ? u : 3)); };
  const NOMBRE_MALLA = [[/tree|arbol|leaf|hoja|copa|veg|bosque|trunk|tronco|lenga|pino|arbusto|mata/i, 'Árbol o planta'], [/rock|boulder|piedra|roca/i, 'Piedra'], [/fence|alambr|fpost/i, 'Alambrado'], [/senal|sign|banner/i, 'Cartel'], [/brail|WALL|bconc/i, 'Barrera u obra']];

  // un toque en la vista 3D. true = ya se resolvió acá
  function tocar(ev) {
    const r = edR(); if (!r) return false; const libre = ED.tool === 'nada' || eligiendo();
    if (hasta || ev.shiftKey) { const q = edPickRoad(ev); hasta = false; edHint(''); if (q) { if (eligiendo()) ED.tool = 'nada'; edSelect(q.d, ED.anchor != null, q.lat); } pintar(true); return true; }
    if (ED.tool === 'place' && !libre) return false; // poniendo objetos: cada toque pone uno (objetos.js)
    if (!libre) { const q = edPickRoad(ev); if (q) { sector = null; toque = null; edSelect(q.d, false, q.lat); return true; } } // herramienta elegida: sigue sobre el camino
    const o = libre ? obNear(ev, ev.pointerType === 'touch' ? 34 : 24) : null; if (o) { tomarObjeto(o); return true; }
    if (typeof arbElegir === 'function') arbElegir(null);
    const h = mirar(ev, !libre); if (libre && typeof arbTocado === 'function') { const k = arbTocado(ev, h); if (k && arbInfo(k)) { tomarArbol(k); return true; } } /* UX M5 */ if (!h) return true; const x = h.p.x, y = -h.p.z, q = edNearestD(x, y), p = edAt(q.d), k = curvatura(r, p.i), t = { que: h.que, d: q.d, lat: q.lat, hw: p.hw, borde: anchoBorde(r, p.i, q.lat), radio: k ? 1 / Math.abs(k) : 0, k };
    if (Math.hypot(x - p.x, y - p.y) > Math.abs(q.lat) + 1) t.lat = (q.lat < 0 ? -1 : 1) * q.dist; // más allá de las puntas del tramo
    if (h.que === 'agua') { const L = S.placed.find(o => (o.k === 'lake' || (o.k === 'nat' && o.t === 'charco')) && (() => { const [a, b] = obXY(o); return Math.hypot(a - x, b - y) <= (o.k === 'lake' ? o.r : 4); })()); if (L) { tomarObjeto(L); return true; } t.nota = 'Esta agua la puso la app. Podés hacer un pozo o agregar un charco o un lago.'; }
    if (h.que === 'objeto') { const n = (h.m.name || '') + ' ' + (h.m.mat || ''); t.nombre = (NOMBRE_MALLA.find(q => q[0].test(n)) || [0, 'Objeto'])[1]; }
    t.grupo = grupoDe(t); toque = t; sector = null; grupo = t.grupo; armado = false;
    if (ED.tool === 'place') OB.sel = null; if (ED.tool !== 'nada') { if (typeof pincelSalir === 'function') pincelSalir(); ED.tool = 'nada'; }
    if (t.grupo === 'entorno') { S.sel = null; ED.elegido = ED.active = null; boton('place').onclick(); $id('vpSel').textContent = nombreToque(t) + ' (puesto por la app)'; $id('vpSum').textContent = 'Lo sacás con «Goma de árboles»; los objetos puestos por vos se mueven y se borran.'; edBuildSelMesh(); return true; }
    if (t.grupo === 'terreno' || (t.grupo === 'agua' && Math.abs(t.lat) > t.hw + t.borde)) { S.sel = null; ED.elegido = ED.active = null; selInfo(); drawSel(); edRefresh(); edBuildSelMesh(); obRings(null); drawProfile(); return true; }
    obRings(null); edSelect(t.d, false, t.lat);
    if (!edElegido()) { const e = S.edits.find(e => (e.kind === 'serr' || e.kind === 'ruts') && !e.off && t.d >= e.d0 && t.d <= e.d1 && Math.abs(t.lat) <= t.hw && !(e.lado && e.lado !== (t.lat > 0 ? 'L' : 'R'))); if (e) { edElegir(e); edRefresh(); } }
    if (neutra()) $id('vpSel').textContent = nombreToque(t) + ' · km ' + (t.d / 1000).toFixed(2).replace('.', ','); return true;
  }
  const curvatura = (r, i) => { let k = 0; if (r.K) for (let j = Math.max(0, i - 4); j <= Math.min(r.n - 1, i + 4); j++) if (Math.abs(r.K[j]) > Math.abs(k)) k = r.K[j]; return k; };
  function tomarArbol(k) { toque = null; sector = null; armado = false; S.sel = null; ED.elegido = ED.active = null; grupo = 'entorno'; arbElegir(k); boton('place').onclick(); obRings(null); selInfo(); drawSel(); edBuildSelMesh(); pintar(true); } // UX M5
  function tomarObjeto(o) { toque = null; sector = null; armado = false; S.sel = null; ED.elegido = ED.active = null; grupo = o.k === 'lake' || (o.k === 'nat' && o.t === 'charco') ? 'agua' : 'entorno'; OB.sel = o; if (typeof arbElegir === 'function') arbElegir(null), OB.sel = o; boton('place').onclick(); obRings(null); selInfo(); drawSel(); edBuildSelMesh(); pintar(true); }

  // ---------- ir a un sector de la revisión (s: { d0, d1 }, de sectores() o una zona de VALID) ----------
  function irASector(s) {
    const r = edR(); if (!r || !s) return false; if (!s.motivos) s = sectores([s])[0]; const V = $id('viewer'); if (V.style.display !== 'block') $id('openViewer').click(); if (PV.drive) $id('drive').click();
    ED.panelOn = true; soltar(); toque = null; const d0 = edClampD(s.d0), d1 = Math.max(d0, edClampD(s.d1)); ED.elegido = ED.active = null; S.sel = { d0, d1: d1 - d0 < 1 ? d0 : d1 }; ED.anchor = d0; sector = s; grupo = s.motivos[0].grupo;
    selInfo(); drawSel(); edRefresh(); edBuildSelMesh(); drawProfile(); renderEdits(); volar(d0, d1); return true;
  }
  function volar(d0, d1) {
    const c = PV.controls, cam = PV.camera; if (!c || !cam) return; const m = (d0 + d1) / 2, p = edAt(m), D = Math.max(35, Math.min(150, (d1 - d0) * 0.7 + 30)), a = v3(p.x, p.y, p.h), b = v3(p.x - p.T[0] * D + p.N[0] * D * 0.35, p.y - p.T[1] * D + p.N[1] * D * 0.35, p.h + D * 0.55);
    const t0 = c.target.clone(), c0 = cam.position.clone(), T0 = performance.now(), paso = () => { const k = Math.min(1, (performance.now() - T0) / 450), s = k * k * (3 - 2 * k); c.target.lerpVectors(t0, a, s); cam.position.lerpVectors(c0, b, s); if (PV.invalidate) PV.invalidate(2); if (k < 1) requestAnimationFrame(paso); }; paso();
  }
  // después de generar: desde la largada, mirando el camino. Si se regenera el mismo recorrido la cámara queda donde estaba.
  let visto = ''; function verInicio() { const r = edR(), c = PV.controls; if (!r || !c || !PV.camera) return; const g = S.routeGeom || [], k = g.length + '|' + g[0] + '|' + g[g.length - 1]; if (k === visto) return; visto = k; const d = Math.min(60, r.total / 3), p = edAt(d), q = edAt(0), h = Math.max(p.h, q.h) + 22; c.target.copy(v3(p.x, p.y, p.h)); PV.camera.position.copy(v3(q.x - q.T[0] * 12 + q.N[0] * 14, q.y - q.T[1] * 12 + q.N[1] * 14, h)); c.update(); if (PV.invalidate) PV.invalidate(3); }
  document.addEventListener('click', ev => { const b = ev.target.closest && ev.target.closest('[data-m9fix]'); if (!b) return; const s = sector, t = b.dataset.m9fix; boton(t).onclick(); sector = s; grupo = GRUPOS[s.motivos[0].grupo].t.some(q => q[0] === t) ? s.motivos[0].grupo : 'todas'; pintar(true); });
  montar();
  return Object.assign({}, PURO, { pintar, panelPropio, ayuda, tocar, soltar, elegirGrupo, irASector, verInicio, limpiar: () => { toque = null; sector = null; hasta = false; }, estado: () => ({ grupo, tool: ED.tool, armado, hasta, toque: toque && { ...toque }, sector: sector && { d0: sector.d0, d1: sector.d1, texto: sector.texto }, visibles: [...document.querySelectorAll('#vpTools button:not(.m9no)')].sort((a, b) => getComputedStyle(a).order - getComputedStyle(b).order).map(b => b.dataset.tool || b.dataset.m9 || b.id) }) });
})(typeof window !== 'undefined' ? window : globalThis);
if (typeof module !== 'undefined' && module.exports) module.exports = EDM9;
