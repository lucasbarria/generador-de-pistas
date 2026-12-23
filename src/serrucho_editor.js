// ---------- SERRUCHO EDITABLE: interfaz (UX M4, 22/12/2026) ----------
// Herramienta «Serrucho» del editor: los datos y las reglas están en src/serrucho.js; la forma, en src/lateral.js. Acá: qué serruchos automáticos
// tiene el camino (con sus medidas de verdad) y los controles del panel. Todo pasa por S.edits y el historial del editor.
const SERRV = { res: null, fren: null };
// serruchos automáticos SIN tocar, con lo que mide cada uno en el camino actual
function serrAutos() { const r = edR(); if (!r || !r.K || !RELIEF.A) return []; const out = [], g = d => geoMix({ key: { a: r.SURF[fixIdxR(r, d)] } }).corrug;
  if (SERRV.res !== r) { SERRV.res = r; SERRV.fren = Core.frenadas(r.K, r.dist, r.step || 2); }
  for (const c of SERRV.fren) { if (!(c.b - c.a >= 2)) continue; const m = RELIEF.serrFrenada(c.ref, g(c.ref)), h = m.amp * c.pico * RELIEF.A; if (h < 0.0005) continue; // menos de medio milímetro no es un serrucho (asfalto, hielo, curva muy abierta)
    out.push({ ref: c.ref, d0: c.a, d1: c.b, b0: c.b0, b1: c.b1, h, onda: m.onda, ramp: 0.4 * (c.b - c.a) }); }
  return out; }
const serrLista = () => SERRUCHO.lista(serrAutos(), S.edits);
// el que hay en d (primero los tocados a mano)
function serrEn(d, conQuitados) { let f = null; for (const q of serrLista()) if (d >= q.d0 && d <= q.d1 && (conQuitados || q.tipo !== 'off') && (!f || (f.tipo === 'auto' && q.tipo !== 'auto') || (f.tipo === q.tipo && q.d1 - q.d0 < f.d1 - f.d0))) f = q; return f; }
const serrCm = m => (m * 100).toFixed(1).replace('.', ',') + ' cm';
const serrNom = q => q.a ? 'Serrucho automático de frenada' : 'Serrucho a mano';
// parámetros del panel (los de ED_PARAMS)
const serrParams = e => e.off ? [] : [['h', 'Amplitud (la mitad de valle a cresta)', 'm', 0.001, ...LATERAL.SERR.h], ['onda', 'Separación entre crestas', 'm', 0.1, ...LATERAL.SERR.onda], ['largo', 'Largo', 'm', 1, LATERAL.SERR.largo[0]], ['ramp', 'Entrada y salida suaves', 'm', 1, ...LATERAL.SERR.ramp], ['d0', 'Desde', 'm', 1, 0], ['d1', 'Hasta', 'm', 1, 0]];
const serrTxt = e => e.off ? 'Serrucho automático quitado' : `Serrucho ${serrCm(e.h)} cada ${(+e.onda).toFixed(1).replace('.', ',')} m${latTxt(e)}${e.auto ? ' (automático modificado)' : ''}`;
// reemplaza el automático q.a por una edición con `cambio` hecho: UN comando del historial
function serrTocar(q, cambio, msg) { if (q.e) return q.e; edPushUndo(); const e = SERRUCHO.deAuto(q.a); cambio(e); S.edits.push(e); edElegir(e); S.sel = { d0: e.d0, d1: e.d1 }; if (msg) log(msg); editsChanged(); edRefresh(); edPanel(); return e; }
function serrQuitar(q) { serrTocar(q, e => { e.off = true; }, `${serrNom(q)} km ${hueKm(q.d0)}–${hueKm(q.d1)} quitado (se puede volver a poner).`); }
// vuelve el automático como lo generó la app
function serrRestaurar(e) { if (!e || !e.auto || !S.edits.includes(e)) return; edPushUndo(); S.edits.splice(S.edits.indexOf(e), 1); if (ED.active === e) ED.active = null; if (ED.elegido === e) ED.elegido = null; log('Serrucho automático restaurado.'); editsChanged(); edRefresh(); edPanel(); }
// panel sin una edición elegida: el automático que hay en el punto (se edita ahí mismo)
function serrVpHtml(d) { const q = serrEn(d, true); if (!q || !q.a || q.tipo === 'mod') return '';
  if (q.tipo === 'off') return `<div class="vp-e"><b>${serrNom(q)} quitado</b> (km ${hueKm(q.d0)}–${hueKm(q.d1)}) <button class="b sm" data-sva="reponer">Volver a poner</button></div>`;
  const e = SERRUCHO.deAuto(q.a);
  return `<div class="vp-e"><b>${serrNom(q)}</b> km ${hueKm(q.d0)}–${hueKm(q.d1)} <button class="b sm" data-sva="quitar" title="Quitar este serrucho automático (se puede volver a poner)">🗑 Quitar</button></div>`
    + '<div class="mut">Cambiá un valor o el lado: queda como ajuste de este serrucho y se puede restaurar.</div>' + edLadoHtml('', 'data-svl')
    + serrParams(e).map(([k, n, u, st, mn, mx]) => `<label class="vp-p">${n} <span><input type="number" data-svk="${k}" value="${+(k === 'largo' ? e.d1 - e.d0 : e[k]).toFixed(3)}" step="${st}"${mn != null ? ` min="${mn}"` : ''}${mx != null ? ` max="${mx}"` : ''}> ${u}</span></label>`).join(''); }
// ir al serrucho anterior / siguiente (automáticos y a mano)
function serrNavHtml() { const n = serrLista().filter(q => q.tipo !== 'off').length; return n ? `<div class="vp-p">${n} serrucho${n === 1 ? '' : 's'} en el tramo <span><button type="button" class="b sm" data-svn="-1" title="Serrucho anterior">◀</button> <button type="button" class="b sm" data-svn="1" title="Serrucho siguiente">▶</button></span></div>` : ''; }
function serrIr(paso) { const s = S.sel; if (!s) return; const c = (s.d0 + s.d1) / 2, L = serrLista().filter(q => q.tipo !== 'off').map(q => ({ q, m: (q.d0 + q.d1) / 2 })).sort((a, b) => a.m - b.m), v = paso > 0 ? L.find(x => x.m > c + 0.01) || L[0] : L.filter(x => x.m < c - 0.01).pop() || L[L.length - 1]; if (!v) return;
  if (v.q.e) return edFocusEdit(v.q.e, true); ED.elegido = ED.active = null; S.sel = { d0: v.q.d0, d1: v.q.d1 }; ED.anchor = v.q.d0; selInfo(); drawSel(); drawProfile(); edRefresh(); renderEdits(); if ($('#viewer').style.display !== 'none') edFly(v.m); }
function serrVpWire(root, e) { const s = S.sel; if (!root || !s) return; const q = e ? null : serrEn((s.d0 + s.d1) / 2, true);
  root.querySelectorAll('[data-svn]').forEach(b => b.onclick = () => serrIr(+b.dataset.svn));
  root.querySelectorAll('[data-svr]').forEach(b => b.onclick = () => serrRestaurar(e));
  if (!q || !q.a) return;
  root.querySelectorAll('[data-sva]').forEach(b => b.onclick = () => b.dataset.sva === 'quitar' ? serrQuitar(q) : serrRestaurar(q.e));
  root.querySelectorAll('[data-svl]').forEach(b => b.onclick = () => { const l = b.dataset.svl; if (l) { ED.lado = l; serrTocar(q, x => LATERAL.ponerLado(x, l)); } });
  root.querySelectorAll('input[data-svk]').forEach(i => i.onchange = () => { const v = parseFloat(i.value); if (isFinite(v)) serrTocar(q, x => SERRUCHO.campo(x, i.dataset.svk, v, edR().total)); }); }
