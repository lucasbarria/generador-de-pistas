# uso: cap_tierra.py PUERTO ETIQUETA  -> /tmp/sup/cap/<etiqueta>_<mat>_<clima>.jpg + json de colores medidos
import base64,json,sys
from playwright.sync_api import sync_playwright
port,tag=sys.argv[1],sys.argv[2]
JS="""(a)=>{const [c,m]=a; document.getElementById('agua_clima').value=c; document.getElementById('agua_clima').dispatchEvent(new Event('change'));
 const v = m==='clay' ? pisoFoto('clay') : m==='mud' ? barroMix() : m==='rod_tierra' ? (delete TEX.fade_rodada_tierra, null) : null; if(!v) return null;
 const N=v.width, x=v.getContext('2d'), d=x.getImageData(0,0,N,v.height).data; let r=0,g=0,b=0,n=0; for(let i=0;i<d.length;i+=4*7){r+=d[i];g+=d[i+1];b+=d[i+2];n++;}
 const t=document.createElement('canvas'); t.width=t.height=512; t.getContext('2d').drawImage(v,0,0,N/2,N/2,0,0,512,512);
 return {img:t.toDataURL('image/jpeg',0.88), mean:[r/n,g/n,b/n], hum: tierraHum(), N};}"""
out={}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--use-gl=angle','--use-angle=swiftshader'])
    pg=b.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('http://127.0.0.1:%s/index.html'%port); pg.wait_for_function('typeof window.loadProject==="function"',timeout=180000); pg.wait_for_timeout(6000)
    opts=pg.evaluate("[...document.getElementById('agua_clima').options].map(o=>o.value)")
    for c in opts:
        for m in ['clay','mud']:
            r=pg.evaluate(JS,[c,m])
            if not r: continue
            open('/tmp/sup/cap/%s_%s_%s.jpg'%(tag,m,c),'wb').write(base64.b64decode(r['img'].split(',')[1]))
            out['%s|%s'%(m,c)]={'mean':[round(v,1) for v in r['mean']],'hum':r['hum'],'N':r['N']}
    out['errores']=errs[:5]; b.close()
json.dump(out,open('/tmp/sup/cap/%s.json'%tag,'w'),indent=1); print(json.dumps(out))
