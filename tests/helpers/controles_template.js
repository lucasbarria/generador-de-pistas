// FASE 3 (UX): recorre src/template.html y devuelve cada control (input/select/textarea/button) con sus
// atributos, la cadena de ancestros y lo que hace falta para auditarlo (oculto, solo Avanzado, ayuda, sección).
// Sin dependencias (no hay jsdom en el repo): tokenizador mínimo de etiquetas, suficiente para este template.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const VOID = new Set(['input', 'br', 'img', 'meta', 'link', 'hr', 'source', 'area', 'base', 'col', 'wbr', 'embed', 'param', 'track']);
const CONTROLES = new Set(['input', 'select', 'textarea', 'button']);

function atributos(s) {
  const out = {}; const re = /([a-zA-Z_:][\w:.-]*)(?:\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g; let m;
  while ((m = re.exec(s))) out[m[1].toLowerCase()] = m[3] != null ? m[3] : m[4] != null ? m[4] : m[5] != null ? m[5] : '';
  return out;
}
const decodificar = t => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#10;/g, '\n').replace(/&amp;/g, '&');

// Devuelve [{ id, tag, type, attrs, linea, ancestros: [{tag, attrs, texto}], texto }] en orden de aparición.
function leerControles(html) {
  html = html == null ? fs.readFileSync(path.join(ROOT, 'src', 'template.html'), 'utf8') : html;
  // fuera los bloques que no son DOM (estilos, scripts y comentarios)
  const limpio = html.replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, ' '))
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, m => m.replace(/[^\n]/g, ' '));
  const pila = [], out = [], re = /<\/?([a-zA-Z][\w-]*)\b([^>]*)>|([^<]+)/g; let m;
  while ((m = re.exec(limpio))) {
    if (m[3] != null) { const t = m[3].trim(); if (t) { for (const n of pila) n.texto += ' ' + decodificar(t); } continue; }
    const tag = m[1].toLowerCase(), cierre = m[0][1] === '/';
    if (cierre) { for (let i = pila.length - 1; i >= 0; i--) if (pila[i].tag === tag) { const n = pila.splice(i)[0]; if (n.control) n.control.texto = n.texto.trim(); break; } continue; }
    const attrs = atributos(m[2]), linea = limpio.slice(0, m.index).split('\n').length;
    const nodo = { tag, attrs, texto: '', linea };
    if (CONTROLES.has(tag) && attrs.id) {
      const c = { id: attrs.id, tag, type: tag === 'input' ? (attrs.type || 'text').toLowerCase() : tag === 'select' ? 'select-one' : tag === 'button' ? (attrs.type || 'submit') : 'textarea',
        attrs, linea, ancestros: pila.slice().reverse().map(n => ({ tag: n.tag, attrs: n.attrs, nodo: n })), texto: '' };
      if (tag === 'select') { const fin = limpio.indexOf('</select>', m.index); const op = []; const ro = /<option\b([^>]*)>([^<]*)/g; ro.lastIndex = m.index; let o;
        while ((o = ro.exec(limpio)) && o.index < fin) { const a = atributos(o[1]); op.push({ value: a.value != null ? a.value : o[2].trim(), texto: o[2].trim(), selected: 'selected' in a }); } c.opciones = op; }
      out.push(c); nodo.control = c;
    }
    if (!VOID.has(tag) && !/\/\s*$/.test(m[2])) pila.push(nodo);
  }
  return out.map(c => Object.assign(c, { ancestros: c.ancestros.map(a => ({ tag: a.tag, attrs: a.attrs, texto: (a.nodo.texto || '').trim() })) }));
}

const clases = a => (a.class || '').split(/\s+/).filter(Boolean);
const oculto = a => /display\s*:\s*none/.test(a.style || '') || 'hidden' in a;
// ¿Se ve? (sin contar los paneles que solo aparecen después de generar: #editor, #recover, #exportRecovery)
function visibilidad(c) {
  if (c.type === 'file' && oculto(c.attrs)) { const lb = c.ancestros.find(a => a.tag === 'label'); if (lb && !oculto(lb.attrs)) return clases(lb.attrs).includes('adv') || c.ancestros.some(a => clases(a.attrs).includes('adv')) ? 'A' : 'S'; return 'oculto'; }
  const POST = ['editor', 'recover', 'exportRecovery', 'viewer'];
  if (oculto(c.attrs)) return 'oculto';
  for (const a of c.ancestros) { if (POST.includes(a.attrs.id)) return a.attrs.id === 'viewer' ? 'visor' : 'post'; if (oculto(a.attrs)) return 'oculto'; }
  if (clases(c.attrs).includes('simple-only') || c.ancestros.some(a => clases(a.attrs).includes('simple-only'))) return 'S-only';
  if (clases(c.attrs).includes('adv') || c.ancestros.some(a => clases(a.attrs).includes('adv'))) return 'A';
  return 'S';
}
// Ayuda como la resuelve setupHelp() de app.js: HELP[id] o un title en el control o en sus ancestros (hasta 6 niveles, sin <aside>).
function ayuda(c, HELP) {
  if (HELP && HELP[c.id]) return 'HELP';
  if (c.attrs.title) return 'title';
  const cad = c.ancestros.slice(0, 5); // el control + 5 ancestros = 6 niveles
  for (const a of cad) { if (a.tag === 'aside') break; if (HELP && a.attrs.id && HELP[a.attrs.id]) return 'HELP (' + a.attrs.id + ')'; if (a.attrs.title) return 'title (' + a.tag + ')'; }
  return '';
}
function seccion(c) {
  for (const a of c.ancestros) { if (a.tag === 'section' || a.tag === 'aside' || a.attrs.id === 'viewer') { const h = /^\s*([^\n]{0,60})/.exec(a.texto || ''); return a.attrs.id === 'viewer' ? 'Vista 3D' : a.attrs.id === 'editor' ? '4 · Editar el camino' : (h ? h[1].split(/\s{2,}/)[0] : ''); } }
  return '';
}
// HELP de app.js, evaluado tal cual (es un objeto literal de textos).
function leerHELP() {
  const app = fs.readFileSync(path.join(ROOT, 'src', 'app.js'), 'utf8');
  const i = app.indexOf('const HELP = {'); if (i < 0) return {};
  let d = 0, j = app.indexOf('{', i);
  for (let k = j; k < app.length; k++) { const ch = app[k]; if (ch === "'" || ch === '"' || ch === '`') { const q = ch; for (k++; k < app.length && app[k] !== q; k++) if (app[k] === '\\') k++; continue; } if (ch === '{') d++; else if (ch === '}') { d--; if (!d) { j = [j, k]; break; } } }
  return Function('"use strict"; return (' + app.slice(j[0], j[1] + 1) + ');')();
}
// ¿Lo guarda projectState()? (aside input[id], select[id] y textarea[id], salvo archivos, contraseñas y el token)
function guardado(c) {
  if (!c.ancestros.some(a => a.tag === 'aside')) return false;
  if (c.tag === 'button' || c.type === 'file' || c.type === 'password' || c.id === 'mlyToken') return false;
  return c.tag === 'input' || c.tag === 'select' || c.tag === 'textarea';
}

module.exports = { leerControles, visibilidad, ayuda, seccion, leerHELP, guardado, clases, oculto, ROOT };
