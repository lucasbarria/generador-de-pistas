// UX M5: abre la página con un recorrido SINTÉTICO (tools/estabilidad/fixtures.js) y bosque en todos lados; con mouse de verdad (CDP Input).
'use strict';
const fs = require('fs'), path = require('path'), raiz = path.join(__dirname, '..', '..');
const { abrir, evaluar, sleep } = require('../estabilidad/cdp'), { proyecto } = require('../estabilidad/fixtures');
async function pagina({ html = path.join(raiz, 'index.html'), root = raiz, km = 0.8, tipo = 'mixto', arq = 2, densidad = '1', heapMB = 3500, gpu = null, chrome, tierra = 'wood', log = () => {} } = {}) {
  const P = proyecto({ tipo, km }); if (arq === 2) P.arquitectura = 2; Object.assign(P, { ladosIndep: 1, patrones: 2, semillaArboles: 1, camino: 2 }); P.inputs.density = String(densidad); P.inputs.withSrc = false;
  const B = await abrir({ html, root, terreno: P.estab_sintetico.terreno, heapMB, gpu, log, ...(chrome ? { chrome } : {}) }), W = { B, P, sleep };
  W.ev = async (js, t = 3600000) => { const r = await evaluar(B.S, `(async()=>{${js}})()`, t, B.ev.caidaP); if (!r.ok) throw new Error((r.error || 'colgado') + ' en: ' + js.slice(0, 200)); return r.valor; };
  for (let t = 0; t < 240; t++) { const r = await evaluar(B.S, 'typeof window.loadProject', 5000); if (r.ok && r.valor === 'function') break; await sleep(500); }
  await evaluar(B.S, fs.readFileSync(path.join(__dirname, 'pagina.js'), 'utf8'), 30000); await W.ev(`landAtG = () => ${JSON.stringify(tierra)}; window.confirm = () => true; try { window.showSaveFilePicker = undefined; } catch (e) { } EXPORT.hasFSAccess = () => false; return 1;`);
  W.generar = p => W.ev(`const t = performance.now(); await loadProject(${JSON.stringify(p || P)}); await generate(); const ms = performance.now() - t; await __A5.quieto(); $('#viewer').style.display = 'block'; ED.panelOn = true; window.dispatchEvent(new Event('resize')); edRefresh(); await new Promise(r => setTimeout(r, 600)); return { ms: Math.round(ms), n: S.result.bosque ? S.result.bosque.n : 0, km: S.result.length / 1000 };`);
  const m = (type, x, y, b = 1) => B.S('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: b, clickCount: 1 });
  W.clic = async (x, y) => { await m('mouseMoved', x, y, 0); await m('mousePressed', x, y); await m('mouseReleased', x, y, 0); await sleep(250); };
  W.arrastrar = async (a, b, { soltar = true, pasos = 8 } = {}) => { await m('mouseMoved', a[0], a[1], 0); await m('mousePressed', a[0], a[1]); for (let k = 1; k <= pasos; k++) { await m('mouseMoved', a[0] + (b[0] - a[0]) * k / pasos, a[1] + (b[1] - a[1]) * k / pasos); await sleep(90); } if (soltar) { await m('mouseReleased', b[0], b[1], 0); await W.ev('await __A5.quieto(); return 1;'); } };
  W.soltar = async b => { await m('mouseReleased', b[0], b[1], 0); await W.ev('await __A5.quieto(); return 1;'); };
  W.tecla = async (key, code) => { for (const type of ['keyDown', 'keyUp']) await B.S('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: code }); await sleep(200); };
  W.captura = async f => { await sleep(900); const r = await B.S('Page.captureScreenshot', { format: 'jpeg', quality: 72 }); fs.writeFileSync(f, Buffer.from(r.data, 'base64')); };
  W.cerrar = () => B.cerrar(); return W;
}
module.exports = { pagina };
