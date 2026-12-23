// UX M9: auditoría de la página publicada (evidencia). Uso: flock /tmp/chrome.lock node tools/ux_m9/auditoria_recorrido.js <index.html de 2b6dacc>
const { pagina } = require('./pagina.js'), { redReal, redSimulada, ll } = require('./red.js');
const OUT=''+require('path').join(__dirname,'..','..','PHASE_M9_UX')+'/capturas/antes/';
(async()=>{ const R={};
 let W = await pagina({ html:process.argv[2], red: redReal(require('os').tmpdir()+'/ux_m9_red') });
 try{ await W.foto(OUT+'01_inicio_publicado.jpg');
 R.inicio = await W.ev(`const m=document.getElementById('m8ini'); return {txt:m.innerText.slice(0,900), tapaMapa: getComputedStyle(m).position, gen: document.getElementById('m8gen').disabled, ver: JSON.stringify(typeof BUILD!=='undefined'?BUILD:null)}`);
 await W.clic('#m8mapa'); await W.sleep(4000); await W.foto(OUT+'02_mapa_clasico_simple.jpg');
 R.simple = await W.ev(`const vis=e=>e.offsetParent!==null; return {hint:$('#hint').innerText, info:$('#routeInfo').innerText, gen:$('#gen').disabled, genTitle:$('#gen').title, visibles:[...document.querySelectorAll('aside input,aside select,aside button,aside textarea')].filter(vis).length, ids:[...document.querySelectorAll('aside input[id],aside select[id],aside button[id],aside textarea[id]')].filter(vis).map(e=>e.id)}`);
 // generar sin recorrido
 await W.ev(`$('#gen').click(); await new Promise(r=>setTimeout(r,6000));`,60000);
 R.genSin = await W.ev(`return {log:$('#log').innerText, gen:$('#gen').disabled, prog:$('#prog').innerText, res:!!S.result}`); await W.foto(OUT+'03_generar_sin_recorrido.jpg');
 await W.ev(`document.getElementById('modeAdv').click()`); await W.sleep(300); await W.foto(OUT+'04_avanzado_clasico.jpg');
 R.adv = await W.ev(`const vis=e=>e.offsetParent!==null; return {visibles:[...document.querySelectorAll('aside input,aside select,aside button,aside textarea')].filter(vis).length, total:document.querySelectorAll('aside input,aside select,aside button,aside textarea').length, alto:document.querySelector('aside').scrollHeight}`);
 }catch(e){R.err=String(e)} finally{ R.exc=W.excepciones; await W.cerrar(); }
 // recorrido en modos, red simulada
 const op={}; W = await pagina({ html:process.argv[2], red: redSimulada(op) });
 try{ await W.clic('#m8mapa'); await W.ev(`map.setView(${JSON.stringify(ll(300,200))},14); document.getElementById('modeAdv').click();`); await W.sleep(2500);
 const est=`return {info:$('#routeInfo').innerText, hint:$('#hint').innerText, n:G.path.length, pasos:G.steps.length, geom:(S.routeGeom||[]).length, wps:S.wps.length}`;
 R.red=await W.ev(`return [G.nodes.size,G.edges.size]`);
 await W.clicMapa(ll(-250,30)); R.p1=await W.ev(est); await W.clicMapa(ll(-120,14)); R.p2=await W.ev(est); await W.foto(OUT+'05_calle_por_calle.jpg');
 await W.clicMapa(ll(2300,200)); R.lejos=await W.ev(est); await W.sleep(500);
 await W.clicMapa(ll(400,150)); R.p3=await W.ev(est);
 await W.clicMapa(ll(1540,-200),8); R.shift=await W.ev(est);
 await W.ev(`$('#undo').click()`); R.undo=await W.ev(est);
 // auto
 await W.ev(`$('#clear').click(); $('#traceMode').value='auto'; $('#traceMode').onchange();`); await W.clicMapa(ll(-250,30)); await W.clicMapa(ll(1300,215)); await W.sleep(800); R.autoOk=await W.ev(est); await W.foto(OUT+'06_ruta_automatica.jpg');
 op.osrm='caido'; await W.clicMapa(ll(1500,500)); await W.sleep(1500); R.autoCaido=await W.ev(est); await W.foto(OUT+'07_osrm_caido_linea_recta.jpg');
 op.osrm='sinruta'; await W.ev(`$('#undo').click()`); await W.sleep(1500); R.autoSinRuta=await W.ev(est);
 await W.ev(`$('#clear').click(); $('#traceMode').value='free'; $('#traceMode').onchange();`); await W.clicMapa(ll(-250,300)); await W.clicMapa(ll(600,400)); R.libre=await W.ev(est);
 // findAlt
 await W.ev(`$('#clear').click(); $('#traceMode').value='pick'; $('#traceMode').onchange();`); R.findSin=await W.ev(`$('#findAlt').click(); await new Promise(r=>setTimeout(r,800)); return $('#routeInfo').innerText`);
 R.find=await W.ev(`$('#stA').value='${ll(-1500,120)}'; $('#stB').value='${ll(2600,300)}'; const t=Date.now(); $('#findAlt').click(); for(let i=0;i<60;i++){await new Promise(r=>setTimeout(r,1000)); if(!/Descargando/.test($('#routeInfo').innerText)) break;} return [$('#routeInfo').innerText, Date.now()-t, S.alts&&S.alts.length]`); R.teselasFind=op.pedidas.filter(u=>/pbf/.test(u)).length; await W.sleep(800); await W.foto(OUT+'08_buscar_caminos_reales.jpg');
 R.stage=await W.ev(`$('#goStage').click(); await new Promise(r=>setTimeout(r,1500)); return $('#routeInfo').innerText`);
 // editar tras otra ruta: ediciones que quedan
 R.edits=await W.ev(`S.edits=[{kind:'bump',d:200,r:20,h:.5}]; $('#clear').click(); return S.edits.length`);
 }catch(e){R.err2=String(e)} finally{ R.exc2=W.excepciones; await W.cerrar(); }
 require('fs').writeFileSync(require('os').tmpdir()+'/ux_m9_aud1.json',JSON.stringify(R,null,1)); console.log(JSON.stringify(R,null,1));
})();
