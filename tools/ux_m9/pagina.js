// UX M9: abre la página en Chrome (tools/estabilidad/cdp.js) con la red de red.js y da clics y toques de verdad (Input.*).
'use strict';
const fs = require('fs'), path = require('path'), ROOT = path.join(__dirname, '..', '..');
const { abrir, evaluar, sleep } = require('../estabilidad/cdp.js');
async function pagina({ html = path.join(ROOT, 'index.html'), red, consulta = '', ventana = '1400,900', heapMB = 2500, terreno = { amp: 12, onda: 600 }, movil = null }) {
  const B = await abrir({ html, root: ROOT, terreno, heapMB, red, consulta, ventana });
  const ev = async (js, tope = 900000) => { const r = await evaluar(B.S, `(async()=>{${js}})()`, tope, B.ev.caidaP); if (!r.ok) throw new Error((r.error || 'colgado') + ' en: ' + js.slice(0, 200)); return r.valor; };
  const listo = async () => { for (let t = 0; t < 240; t++) { const r = await evaluar(B.S, 'typeof window.loadProject === "function" && document.readyState === "complete"', 5000); if (r.ok && r.valor) break; await sleep(500); } await sleep(1200); };
  if (movil) { await B.S('Emulation.setDeviceMetricsOverride', { width: movil[0], height: movil[1], deviceScaleFactor: 1, mobile: true }); await B.S('Emulation.setTouchEmulationEnabled', { enabled: true }); }
  await listo();
  const px = p => ev(`const r = map.getContainer().getBoundingClientRect(), q = map.latLngToContainerPoint(${JSON.stringify(p)}); return [Math.round(r.left + q.x), Math.round(r.top + q.y)];`);
  const clicXY = async (x, y, mod = 0) => { if (movil) { await B.S('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await B.S('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
    else for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await B.S('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: type === 'mouseMoved' ? 0 : 1, modifiers: mod }); await sleep(450); };
  const clicMapa = async (p, mod) => { const [x, y] = await px(p); await clicXY(x, y, mod); return [x, y]; };
  const clic = async sel => { const q = await ev(`const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); await new Promise(r => setTimeout(r, 120)); const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, t = document.elementFromPoint(x, y); return { x, y, w: r.width, h: r.height, tapado: !(t && (t === e || e.contains(t) || t.contains(e))) && (t ? t.tagName + '#' + t.id + '.' + t.className : 'nada') };`);
    if (!q || !q.w) throw new Error('no se ve ' + sel + ' ' + JSON.stringify(q)); if (q.tapado) throw new Error(sel + ' está tapado por ' + q.tapado); await clicXY(q.x, q.y); return q; };
  const foto = async (archivo, calidad = 55) => { const r = await B.S('Page.captureScreenshot', { format: 'jpeg', quality: calidad }); fs.mkdirSync(path.dirname(archivo), { recursive: true }); fs.writeFileSync(archivo, Buffer.from(r.data, 'base64')); };
  return { B, S: B.S, ev, px, clicXY, clicMapa, clic, foto, sleep, listo, cerrar: B.cerrar, excepciones: B.ev.excepciones, consola: B.ev.consola };
}
module.exports = { pagina, ROOT };
