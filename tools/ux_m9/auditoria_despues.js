// UX M9: auditoría de la página publicada (evidencia). Uso: flock /tmp/chrome.lock node tools/ux_m9/auditoria_despues.js <index.html de 2b6dacc>
const { pagina } = require('./pagina.js'), { redReal, redSimulada, ll } = require('./red.js');
const OUT=''+require('path').join(__dirname,'..','..','PHASE_M9_UX')+'/capturas/antes/';
(async()=>{ const R={}; let W;
 try{ W = await pagina({ html:process.argv[2], red: redSimulada({}) });
 R.sin=await W.ev(`document.getElementById('m8mapa').click(); const t=Date.now(); $('#gen').click(); for(let i=0;i<90;i++){await new Promise(r=>setTimeout(r,1000)); if(!$('#gen').disabled) break;} return {ms:Date.now()-t, log:$('#log').innerText, gen:$('#gen').disabled}`); 
 // M8 1 km y después
 R.gen=await W.ev(`INICIO_M8.ui.abrir(); INICIO_M8.ui.seleccionar({km:1}); const t=Date.now(); await INICIO_M8.ui.generarTramo(); return {ms:Date.now()-t, visor:$('#viewer').style.display, tname:$('#tname').value, dens:[$('#density').value,$('#density').dataset.manual], banner: !!$('#zonaBanner'), arb:(S.result.trees||[]).length, estado:INICIO_M8.ui.estado().progreso.fin}`,1500000);
 await W.sleep(4000); await W.foto(OUT+'09_despues_de_generar.jpg');
 R.visor=await W.ev(`const vis=e=>e.offsetParent!==null&&getComputedStyle(e).visibility!=='hidden'; return {botones:[...document.querySelectorAll('#viewer button,#viewer select,#viewer input')].filter(vis).map(e=>e.id||e.textContent.trim().slice(0,25))}`);
 await W.ev(`$('#closeViewer').click()`); await W.sleep(800); await W.foto(OUT+'10_volver_al_mapa.jpg');
 R.tras=await W.ev(`const p=e=>{const r=e.getBoundingClientRect(); return [Math.round(r.top),r.height>0, r.top<innerHeight]}; return {zip:p($('#zipBtn')),val:p($('#valBtn')),ver:p($('#openViewer')),alto:document.querySelector('aside').scrollHeight,vh:innerHeight}`);
 R.v=await W.ev(`$('#valBtn').click(); await new Promise(r=>setTimeout(r,1500)); return $('#valOut').innerText.slice(0,600)`);
 // cambio de recorrido después de generar
 R.cambia=await W.ev(`$('#undo').click(); return {n:G.path.length, res:!!S.result, aviso:$('#log').innerText.slice(-200), info:$('#routeInfo').innerText}`);
 }catch(e){R.err=String(e)} finally{ R.exc=W.excepciones; await W.cerrar(); }
 try{ W = await pagina({ html:process.argv[2], red: redReal(require('os').tmpdir()+'/ux_m9_red'), consulta:'?ui=v2' });
 await W.foto(OUT+'11_v2_inicio.jpg'); await W.ev(`document.getElementById('m8mapa').click()`); await W.sleep(2500);
 for (const p of ['proyecto','recorrido','entorno','edicion','revision','exportacion']){ await W.ev(`UIV2.irA('${p}')`); await W.sleep(300); await W.foto(OUT+'12_v2_simple_'+p+'.jpg',45); }
 R.otros=await W.ev(`UIV2.setModo('avanzado'); const g=[...document.querySelectorAll('.v2grupo')].find(e=>/Otros/.test(e.querySelector('h3').textContent)); return g? {txt:g.innerText.slice(0,500), ids:[...g.querySelectorAll('input[id],select[id],button[id],textarea[id]')].map(e=>e.id)}:null`);
 await W.ev(`UIV2.irA('entorno'); const g=[...document.querySelectorAll('.v2grupo')].find(e=>/Otros/.test(e.querySelector('h3').textContent)); g&&g.scrollIntoView()`); await W.sleep(400); await W.foto(OUT+'13_v2_otros.jpg');
 R.v2=await W.ev(`const vis=e=>e.offsetParent!==null, o={}; for(const m of ['simple','avanzado','diag']){UIV2.setModo(m); o[m]={}; for(const p of Object.keys(UIV2.panels)){UIV2.irA(p); o[m][p]=[...document.querySelectorAll('aside input,aside select,aside button,aside textarea')].filter(vis).filter(e=>UIV2.panels[p].contains(e)).length}} return {o, fuera:[...document.querySelectorAll('aside > section')].filter(s=>s.offsetParent!==null).map(s=>s.id||s.innerText.slice(0,40))}`);
 }catch(e){R.err2=String(e)} finally{ R.exc2=W.excepciones; await W.cerrar(); }
 require('fs').writeFileSync(require('os').tmpdir()+'/ux_m9_aud2.json',JSON.stringify(R,null,1)); console.log(JSON.stringify(R,null,1).replace(/",\n\s+"/g,'", "'));
})();
