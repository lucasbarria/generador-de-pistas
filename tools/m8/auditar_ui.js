// M8-A (20/12/2026): auditoría de la interfaz ACTUAL (antes de M8). Cuenta los controles VISIBLES en cada modo antes de
// generar, saca capturas (Chrome headless) y, con un proyecto sintético corto, captura el editor 3D con cada herramienta.
// No modifica la app: solo la abre, cambia de modo/paso como lo haría el usuario y lee el DOM.
// Uso (SIEMPRE con flock): flock /tmp/chrome.lock node tools/m8/auditar_ui.js --out evidencias/m8/antes [--km 1.2] [--sin-editor]
'use strict';
const fs = require('fs'), path = require('path');
const { abrir, evaluar, sleep } = require('./cdp');
const { proyecto } = require('./fixtures');
const a = process.argv.slice(2), o = {}; for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) { const k = a[i].slice(2); o[k] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true; }
const ROOT = path.resolve(__dirname, '..', '..'), HTML = path.resolve(o.html || path.join(ROOT, 'index.html')), OUT = path.resolve(o.out || path.join(ROOT, 'evidencias/m8/antes'));
fs.mkdirSync(OUT, { recursive: true });
const log = (...x) => console.log(new Date().toISOString().slice(11, 19), ...x);
// cuenta controles visibles (no ocultos por display/visibility, ni dentro de <details> cerrados) en la barra lateral
const CONTAR = `(() => {
  const vis = el => { if (!el.isConnected) return false; const r = el.getClientRects(); if (!r.length) return false; const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') return false;
    for (let p = el.parentElement; p; p = p.parentElement) { if (p.tagName === 'DETAILS' && !p.open && !(el.closest('summary') && el.closest('summary').parentElement === p)) return false; } return true; };
  const raiz = document.querySelector('aside') || document.body;
  const todos = [...raiz.querySelectorAll('input,select,button,textarea,summary')];
  const tipo = el => el.tagName === 'INPUT' ? 'input:' + (el.type || 'text') : el.tagName.toLowerCase();
  const res = { total: 0, porTipo: {}, plegados: 0, secciones: [] };
  for (const el of todos) { if (el.type === 'hidden') continue; const v = vis(el); if (!v) { if (el.closest('details') && !el.closest('details').open) res.plegados++; continue; } res.total++; const t = tipo(el); res.porTipo[t] = (res.porTipo[t] || 0) + 1; }
  // decisiones = controles que cambian el resultado (inputs y selects visibles; no botones ni summaries)
  res.decisiones = todos.filter(el => vis(el) && (el.tagName === 'SELECT' || (el.tagName === 'INPUT' && !['hidden', 'button', 'file'].includes(el.type)) || el.tagName === 'TEXTAREA')).length;
  res.alturaPx = raiz.scrollHeight; res.pantallas = +(raiz.scrollHeight / innerHeight).toFixed(1);
  for (const h of raiz.querySelectorAll('h2')) if (vis(h)) res.secciones.push(h.textContent.trim().slice(0, 60));
  res.plegablesCerrados = [...raiz.querySelectorAll('details')].filter(d => !d.open && vis(d.querySelector('summary') || d)).length;
  return res; })()`;
async function captura(S, archivo, sel) {
  let clip;
  if (sel) { const r = await evaluar(S, `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const b = e.getBoundingClientRect(); return { x: Math.max(0, b.x), y: Math.max(0, b.y), width: Math.max(1, b.width), height: Math.max(1, b.height), scale: 1 }; })()`, 10000); clip = r.ok && r.valor ? r.valor : undefined; }
  const r = await S('Page.captureScreenshot', { format: 'jpeg', quality: 80, ...(clip ? { clip } : {}) });
  fs.writeFileSync(path.join(OUT, archivo), Buffer.from(r.data, 'base64')); log('captura', archivo);
}
// captura de la barra lateral entera (alto completo) para mostrar cuánto hay que bajar
async function capturaLarga(S, archivo) {
  const m = await evaluar(S, `(() => { const e = document.querySelector('aside'); if (!e) return null; return { w: Math.ceil(e.getBoundingClientRect().width), h: Math.min(16000, e.scrollHeight) }; })()`, 10000);
  if (!m.ok || !m.valor) return;
  await S('Emulation.setDeviceMetricsOverride', { width: 1400, height: m.valor.h, deviceScaleFactor: 0.5, mobile: false });
  await sleep(800); await captura(S, archivo, 'aside');
  await S('Emulation.clearDeviceMetricsOverride');
  await sleep(500);
}
(async () => {
  const res = { html: HTML, fecha: new Date().toISOString(), modos: {} };
  const P = proyecto({ tipo: 'mixto', km: +o.km || 1.2 });
  for (const [nombre, query] of [['clasica', ''], ['v2', '?ui=v2']]) {
    const B = await abrir({ html: HTML, root: ROOT, terreno: P.estab_sintetico.terreno, query, log });
    try {
      const t0 = Date.now();
      for (let t = 0; t < 180; t++) { const r = await evaluar(B.S, 'typeof window.loadProject', 5000); if (r.ok && r.valor === 'function') break; await sleep(1000); }
      res.modos[nombre] = { cargaHastaListoMs: Date.now() - t0 }; await sleep(2500);
      if (nombre === 'clasica') {
        for (const m of ['simple', 'adv']) {
          await evaluar(B.S, `setModo(${JSON.stringify(m)})`, 10000); await sleep(800);
          const c = await evaluar(B.S, CONTAR, 20000); res.modos[nombre][m] = c.valor; log(nombre, m, JSON.stringify(c.valor && { total: c.valor.total, decisiones: c.valor.decisiones, pantallas: c.valor.pantallas }));
          await captura(B.S, `ui_${nombre}_${m}_inicio.jpg`); await capturaLarga(B.S, `ui_${nombre}_${m}_barra_completa.jpg`);
        }
        // todo desplegado (lo que existe aunque esté plegado): cota superior de decisiones del modo avanzado
        await evaluar(B.S, `document.querySelectorAll('aside details').forEach(d => d.open = true)`, 10000); await sleep(500);
        const c = await evaluar(B.S, CONTAR, 20000); res.modos[nombre].advDesplegado = c.valor; log(nombre, 'adv desplegado', c.valor && c.valor.total);
        await evaluar(B.S, `document.querySelectorAll('aside details').forEach(d => d.open = false); setModo('simple')`, 10000);
        if (!o['sin-editor']) {
          // proyecto sintético corto, generar y capturar el editor 3D con cada herramienta
          const tg = Date.now(); const g = await evaluar(B.S, `(async()=>{ await loadProject(${JSON.stringify(P)}); await generate(); return S.result ? S.result.meshes.length : null; })()`, 1800000, B.ev.caidaP);
          res.generarCortoMs = Date.now() - tg; log('generado', JSON.stringify(g).slice(0, 200));
          const cs = await evaluar(B.S, CONTAR, 20000); res.modos[nombre].simpleDespuesDeGenerar = cs.valor;
          await captura(B.S, 'ui_clasica_despues_de_generar.jpg');
          await evaluar(B.S, `(async()=>{ if (!ED.panelOn) $('#editCurves').click(); await new Promise(r=>setTimeout(r,1500)); const r=edR(); edSelect(r.dist[Math.floor(r.n*0.5)]); PV.invalidate(5); })()`, 120000);
          await sleep(3000); await captura(B.S, 'ui_editor_curva.jpg');
          const herr = await evaluar(B.S, `[...document.querySelectorAll('#vpTools button')].map(b => [b.dataset.tool, b.textContent.trim()])`, 10000);
          res.herramientasVisor = herr.valor;
          // cada herramienta en un punto DISTINTO: elegir un punto donde ya hay un elemento cambia la herramienta a la de ese elemento
          // (edSelect), y el botón de Lomada/Salto/Depresión crea uno en el acto si hay un punto elegido: la lomada va última.
          const HERR = ['width', 'floor', 'ruts', 'profile', 'place', 'bump'];
          for (const [k, t] of HERR.entries()) {
            await evaluar(B.S, `(async()=>{ const r=edR(); edSelect(r.dist[Math.floor(r.n*${(0.2 + k * 0.12).toFixed(2)})]); const b=[...document.querySelectorAll('#vpTools button')].find(b=>b.dataset.tool===${JSON.stringify(t)}); if (b) b.click(); await new Promise(r=>setTimeout(r,800)); edRefresh(); edPanel(); PV.invalidate(5); })()`, 60000);
            await sleep(2500); await captura(B.S, `ui_editor_${t}.jpg`);
            const pc = await evaluar(B.S, `(() => { const p = document.querySelector('#vpPanel') || document.querySelector('#vpParams'); const q = p ? [...p.querySelectorAll('input,select,button')].filter(e => e.getClientRects().length) : []; return { controles: q.length, numeros: q.filter(e => e.type === 'number').length, texto: p ? p.innerText.slice(0, 600) : null }; })()`, 10000);
            (res.panelPorHerramienta = res.panelPorHerramienta || {})[t] = pc.valor;
          }
        }
      } else {
        const pasos = await evaluar(B.S, `[...document.querySelectorAll('[data-paso], .v2-paso, #v2rail button')].map(b => (b.dataset.paso || b.textContent || '').trim()).filter(Boolean).slice(0, 20)`, 10000);
        res.modos[nombre].pasos = pasos.valor;
        const c = await evaluar(B.S, CONTAR, 20000); res.modos[nombre].inicio = c.valor; log(nombre, 'inicio', c.valor && c.valor.total);
        await captura(B.S, 'ui_v2_proyecto.jpg');
        for (const p of ['recorrido', 'entorno', 'edicion', 'exportacion']) {
          const r = await evaluar(B.S, `(() => { const b = document.querySelector('[data-paso="${p}"]') || [...document.querySelectorAll('button')].find(b => (b.dataset && b.dataset.paso) === '${p}'); if (b) { b.click(); return true; } return false; })()`, 10000);
          await sleep(1200); const c2 = await evaluar(B.S, CONTAR, 20000); res.modos[nombre][p] = c2.valor; await captura(B.S, `ui_v2_${p}.jpg`); log(nombre, p, r.valor, c2.valor && c2.valor.total);
        }
      }
    } catch (e) { res.error = String(e.stack || e); log('ERROR', e); }
    res.excepciones = (res.excepciones || []).concat(B.ev.excepciones.slice(-10));
    await B.cerrar();
  }
  fs.writeFileSync(path.join(OUT, 'auditoria_ui.json'), JSON.stringify(res, null, 1)); log('listo', path.join(OUT, 'auditoria_ui.json'));
  process.exit(0);
})();
