// M8-A (20/12/2026): ¿cuán local es el cambio de una edición en el resultado del núcleo? Compara alturas del eje (hs) y anchos (W)
// antes/después de una lomada de 10 m y de un ancho de 50 m en el medio del tramo. Uso: node tools/m8/nucleo_localidad.js
const path=require('path'); globalThis.RODADAS=require(require('path').join(__dirname,'..','..','src','rodadas.js')); const Core=require(require('path').join(__dirname,'..','..','src','core.js')); const {eje}=require('./fixtures');
const bell=(x,h)=>Math.abs(x)>=h?0:0.5*(1+Math.cos(Math.PI*x/h));
(async()=>{ for (const km of [6,20]) { const P=eje('mixto',km),lat0=P[0][0],k=111320,pts=P.map(([la,lo])=>[(lo-P[0][1])*k*Math.cos(lat0*Math.PI/180),(la-lat0)*k]);
 const edits=[]; const fns=()=>({offsetAt:d=>{let s=0;for(const e of edits)if(e.kind==='bump')s+=e.h*bell(d-e.d,e.len/2);return s;},offsetBreaks:[],widthAt:d=>{let w=7;for(const e of edits)if(e.kind==='width'&&d>=e.d0&&d<=e.d1)w=e.w;return w;}});
 const args={closed:false,width:7,hSmooth:20,ditch:'both',procAccess:false,stones:0,pts,height:(x,y)=>8*Math.sin(x/400)*Math.cos(y/520)+3*Math.sin((x+y)/170)};
 const r0=await Core.buildRouteAsync({...args,...fns()},null,1e9); const mid=r0.total/2;
 const rango=(A,B)=>{let a=-1,b=-1;for(let i=0;i<A.length;i++){if(Math.abs(A[i]-B[i])>1e-6){if(a<0)a=i;b=i;}}return a<0?null:[Math.round(r0.dist[a]-mid),Math.round(r0.dist[b]-mid)];};
 edits.push({kind:'bump',d:mid,h:0.5,len:10}); const r1=await Core.buildRouteAsync({...args,...fns()},null,1e9);
 edits.length=0; edits.push({kind:'width',d0:mid,d1:mid+50,w:8}); const r2=await Core.buildRouteAsync({...args,...fns()},null,1e9);
 console.log(JSON.stringify({km, lomada10m_hs_cambia_m_rel_centro: rango(r0.hs,r1.hs), ancho50m_W_cambia: rango(r0.W,r2.W), ancho50m_hs_cambia: rango(r0.hs,r2.hs)})); } })();
