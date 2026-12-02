"""Tarea F v3 - multi-source Efros-Freeman quilting, G0/G1/G2 gates.

No commits. No overwrite of evidence/zip/backups/originals. Failed outputs moved to _descartados.
"""
from __future__ import annotations

import json, shutil, sys
from dataclasses import dataclass
from pathlib import Path
from datetime import datetime

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps, ImageStat

ROOT = Path(r"C:\Users\Lucas\generador-de-pistas")
sys.path.insert(0, str(ROOT / "tools" / "texturas"))
sys.path.insert(0, str(ROOT / "tools" / "texturas" / "20261123_piloto4"))
sys.path.insert(0, str(ROOT / "tools" / "texturas" / "20261123_tarea_f"))

import compuertas as c  # noqa: E402
import dds_writer  # noqa: E402
import detector_repeticion as rep  # noqa: E402
from pbr_pipeline import _wrap_gaussian, color_stats, seam_metrics  # noqa: E402
from quilting_tf_v3 import quilt_multi, make_variants  # noqa: E402

FOTOS = ROOT / "assets_fuente" / "fotos_bordes_lucas_20261123"
OUT = ROOT / "assets_fuente" / "texturas_fotos" / "20261123_tarea_f_cunetas"
DOCS = ROOT / "docs" / "texturas" / "20261123_tarea_f"
SHEETS = ROOT / "docs" / "texturas" / "contact_sheets"
ROAD_REF = ROOT / "assets_fuente/texturas_fotos/20261123_piloto4/sets_pbr/piso_ripio_compactado_oeste_v4/piso_ripio_compactado_oeste_v4_albedo_2k.png"
COIRON_V4 = ROOT / "assets_fuente/texturas_fotos/20261123_piloto4/atlas/coiron_procedural_v4"
SIZE = 2048  # 2048 viable; 4096 possible but heavier

@dataclass
class Spec:
    key: str
    sources: list[str]
    crop_boxes: list[tuple[float,float,float,float]]
    target_lum_p50: float
    sat_max: float
    notes: str

SPECS = [
    Spec("tf_cuneta_fondo", ["IMG_7011.jpg","IMG_7039.jpg","IMG_7042.jpg","IMG_7014.jpg","IMG_6982.jpg"],
         [(0.05,0.35,0.95,0.95),(0.05,0.25,0.95,0.85),(0.05,0.35,0.95,0.95),(0.05,0.35,0.95,0.95),(0.05,0.35,0.95,0.95)],
         118.0, 0.22, "Fondo cuneta: tierra/finos beige-marrón, terrones, polvo, hojas/ramitas pequeñas; sin ripio gris dominante."),
    Spec("tf_cuneta_pared", ["IMG_7014.jpg","IMG_6982.jpg","IMG_7011.jpg","IMG_7039.jpg"],
         [(0.05,0.15,0.95,0.75),(0.05,0.10,0.95,0.70),(0.05,0.10,0.95,0.70),(0.05,0.10,0.95,0.70)],
         122.0, 0.24, "Pared cuneta: tierra compactada, piedras incrustadas, raíces/terrones, tono más cálido."),
    Spec("tf_cordon_ripio", ["IMG_6970.jpg","IMG_6972.jpg","IMG_7011.jpg"],
         [(0.05,0.45,0.95,0.98),(0.05,0.45,0.95,0.98),(0.05,0.55,0.95,0.98)],
         128.0, 0.20, "Cordón ripio real con terrones; sin tinte azulado ni grilla evidente."),
    Spec("tf_pasto_ralo", ["IMG_6968.jpg","IMG_6983.jpg","IMG_6992.jpg","IMG_6970.jpg"],
         [(0.05,0.20,0.95,0.80),(0.05,0.20,0.95,0.80),(0.05,0.20,0.95,0.80),(0.05,0.05,0.95,0.45)],
         108.0, 0.28, "Pasto corto denso tileable, estepa seca; sin plantas únicas repetidas ni objetos extraños."),
]


def font(size: int):
    for p in [r"C:\Windows\Fonts\segoeui.ttf", r"C:\Windows\Fonts\arial.ttf"]:
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()

def save_png(arr: np.ndarray, path: Path):
    path.parent.mkdir(parents=True, exist_ok=True)
    if arr.dtype != np.uint8:
        arr = (np.clip(arr,0,1)*255+0.5).astype(np.uint8)
    Image.fromarray(arr).save(path)

def lum(arr: np.ndarray) -> np.ndarray:
    a = arr.astype(np.float32)
    if a.max() > 1.5: a /= 255.0
    return 0.299*a[...,0]+0.587*a[...,1]+0.114*a[...,2]

def crop_rel(im: Image.Image, box):
    w,h = im.size; l,t,r,b = box
    px=(int(l*w),int(t*h),int(r*w),int(b*h))
    px=(max(0,px[0]),max(0,px[1]),min(w,px[2]),min(h,px[3]))
    return im.crop(px)

def remove_artifacts(arr: np.ndarray) -> np.ndarray:
    hsv = cv2.cvtColor((np.clip(arr,0,1)*255).astype(np.uint8), cv2.COLOR_RGB2HSV).astype(np.float32)
    h,s,v = hsv[...,0]/180, hsv[...,1]/255, hsv[...,2]/255
    sky = (arr[...,2]>arr[...,0]*1.08)&(arr[...,2]>0.45)&(v>0.45)
    red = (arr[...,0]>0.30)&(arr[...,0]>arr[...,1]*1.35)&(arr[...,0]>arr[...,2]*1.35)
    bright = v>0.94
    blue_obj = (arr[...,2]>arr[...,0]*1.2)&(arr[...,2]>arr[...,1]*1.15)&(arr[...,2]>0.35)
    mask = (sky|red|bright|blue_obj).astype(np.uint8)
    mask = cv2.dilate(mask, np.ones((9,9),np.uint8),1)
    if mask.mean() < 0.001: return arr
    img = (np.clip(arr,0,1)*255).astype(np.uint8)
    return cv2.inpaint(img, mask*255, 7, cv2.INPAINT_TELEA).astype(np.float32)/255.0

def normalize_exposure(arr: np.ndarray, target_p50: float, sat_max: float):
    a = np.clip(arr.astype(np.float32),0,1)
    if a.max()>1.5: a/=255.0
    l = lum(a); p50=float(np.percentile(l,50)*255)
    scale=float(np.clip(target_p50/max(p50,1e-3),0.70,1.35))
    out=np.clip(a*scale,0,1)
    hsv=cv2.cvtColor((out*255).astype(np.uint8),cv2.COLOR_RGB2HSV).astype(np.float32)
    sat_mean=float(hsv[...,1].mean()/255); sat_scale=1.0
    if sat_mean>sat_max:
        sat_scale=sat_max/max(sat_mean,1e-6)
        hsv[...,1]=np.clip(hsv[...,1]*sat_scale,0,255)
        out=cv2.cvtColor(hsv.astype(np.uint8),cv2.COLOR_HSV2RGB).astype(np.float32)/255.0
    mean=out.reshape(-1,3).mean(axis=0)
    if mean[2]>mean[0]*1.03:
        out[...,2]*=0.97; out[...,0]*=1.01; out=np.clip(out,0,1)
    return out, {"p50_before":round(p50,2),"scale":round(scale,4),"sat_mean_before":round(sat_mean,4),"sat_scale":round(sat_scale,4),"p50_after":round(float(np.percentile(lum(out),50)*255),2)}

def load_sources(spec: Spec) -> list[np.ndarray]:
    srcs=[]
    for i,name in enumerate(spec.sources):
        im=Image.open(FOTOS/name).convert('RGB')
        box=spec.crop_boxes[i] if i < len(spec.crop_boxes) else (0.05,0.2,0.95,0.9)
        arr=np.asarray(ImageOps.fit(crop_rel(im,box),(1536,1536),Image.Resampling.LANCZOS),dtype=np.float32)/255.0
        arr=remove_artifacts(arr)
        srcs.append(arr)
    return srcs

def gate_image(path: Path, seed: int) -> dict:
    g2=c.analizar_costuras(path)
    g1=c.detectar_rectangulo_oscuro(path)
    rep_r=rep.analizar_imagen(path, side=256, periodo_tile=None, seed=seed)
    a=np.asarray(Image.open(path).convert('RGB'),dtype=np.float32)/255.0
    red=(a[...,0]>0.32)&(a[...,0]>a[...,1]*1.35)&(a[...,0]>a[...,2]*1.25)
    blue=(a[...,2]>a[...,0]*1.18)&(a[...,2]>a[...,1]*1.10)&(a[...,2]>0.35)
    artifact={'red_frac':round(float(red.mean()),6),'blue_frac':round(float(blue.mean()),6),'pass':bool(red.mean()<0.001 and blue.mean()<0.03)}
    g1_pass=g1['resultado']=='PASS' and artifact['pass']
    return {
        'G0_repeticion':{'pass':rep_r['pasa'],'razones':rep_r['razones'],'autocorrelacion':rep_r['autocorrelacion_2d'],'parches':rep_r['parches_desplazados']},
        'G1_objetos':{'pass':g1_pass,'candidatos':g1['candidatos'],'artifact':artifact},
        'G2_costuras':{'pass':g2['resultado']=='PASS','razones':g2['razones'],'metricas':seam_metrics(a),'max_salto':max(g2['saltos_filas']+g2['saltos_columnas']) if g2['saltos_filas'] else 0},
        'color':color_stats(a),
        'pasa':bool(rep_r['pasa'] and g1_pass and g2['resultado']=='PASS'),
    }

def contact_sheet(key, tile_path, origin_path, out_path, variants):
    n=320
    tile=ImageOps.fit(Image.open(tile_path).convert('RGB'),(n,n),Image.Resampling.LANCZOS)
    mos=np.tile(np.asarray(tile,dtype=np.uint8),(3,3,1))
    mos=Image.fromarray(mos).resize((n,n),Image.Resampling.LANCZOS)
    origin=ImageOps.fit(Image.open(origin_path).convert('RGB'),(n,n),Image.Resampling.LANCZOS)
    cols=[('tile',tile),('3x3',mos),('origen',origin)] + [(v[0], ImageOps.fit(Image.open(v[1]).convert('RGB'),(n,n),Image.Resampling.LANCZOS)) for v in variants[:3]]
    sheet=Image.new('RGB',(n*len(cols), n+34),(245,245,245)); d=ImageDraw.Draw(sheet); f=font(14); fs=font(11)
    for i,(lab,im) in enumerate(cols):
        sheet.paste(im,(i*n,34)); d.text((i*n+6,8),f'{key} {lab}' if i<2 else lab, fill=(10,10,10), font=f if i<2 else fs)
    out_path.parent.mkdir(parents=True, exist_ok=True); sheet.save(out_path, quality=92)

def make_masks():
    n=1024
    x=np.linspace(0,1,n,dtype=np.float32)[None,:]; y=np.linspace(0,1,n,dtype=np.float32)[:,None]
    def pnoise(seed):
        out=np.zeros((n,n),dtype=np.float32)
        for k in range(1,7):
            ph=seed*k*0.17
            out += (1.0/k)*np.sin(2*np.pi*k*x+ph)*np.cos(2*np.pi*(k*0.73)*y-ph*0.6)
            out += (0.7/k)*np.sin(2*np.pi*k*(x+y*0.7)+ph*1.3)
        out-=out.min(); out/=max(out.max()-out.min(),1e-6); return out
    n1,n2=pnoise(11),pnoise(29)
    prof={'mask_camino_cordon':0.18,'mask_cordon_cuneta':0.34,'mask_cuneta_pasto':0.72}
    paths={}
    for name,center in prof.items():
        boundary=center+(n1-0.5)*0.10+(n2-0.5)*0.04
        m=np.clip((x-boundary)/0.10+0.5,0,1).astype(np.float32)
        p=OUT/f'{name}_1k.png'; save_png(np.repeat(m[...,None],3,axis=2),p); paths[name]=str(p)
    return paths

def road_ref_stats():
    im=Image.open(ROAD_REF).convert('RGB'); arr=np.asarray(im,dtype=np.float32)/255.0; l=lum(arr)
    return {'path':str(ROAD_REF),'mean_rgb':[round(float(x),2) for x in ImageStat.Stat(im).mean],'lum_mean':round(float(l.mean())*255,2),'lum_p50':round(float(np.percentile(l,50))*255,2)}

def build_spec(spec: Spec, road: dict):
    tmp=OUT/f'_tmp_{spec.key}'
    if tmp.exists(): shutil.rmtree(tmp)
    tmp.mkdir(parents=True, exist_ok=True)
    sources=load_sources(spec)
    best=None; tries=[]
    for seed in [101,102,103,104,105,106]:
        tile_u8, qmeta = quilt_multi(sources, out_size=SIZE, candidates=220, passes=2, seed=seed)
        tile_f = tile_u8.astype(np.float32)/255.0
        tile_f, calib = normalize_exposure(tile_f, spec.target_lum_p50, spec.sat_max)
        # periodic-safe low-freq flattening
        low=_wrap_gaussian(tile_f, SIZE*0.10)
        tile_f=np.clip(tile_f - 0.45*(low - float(np.median(lum(tile_f)))),0,1)
        out_png=tmp/f'{spec.key}_seed{seed}.png'
        save_png(tile_f,out_png)
        g=gate_image(out_png, seed=700+seed)
        tries.append({'seed':seed,'quilt':qmeta,'calibration':calib,'gates':g,'path':str(out_png)})
        score=sum([g['G0_repeticion']['pass'],g['G1_objetos']['pass'],g['G2_costuras']['pass']])
        score += (0.01 if g['G0_repeticion']['pass'] else -g['G0_repeticion']['parches']['mae'])
        if best is None or score>best['score']: best={'score':score,'seed':seed,'path':out_png,'gates':g,'calibration':calib,'quilt':qmeta,'arr':tile_f}
        print(f'  seed {seed} pass={g["pasa"]} mae={g["G0_repeticion"]["parches"]["mae"]} pico={g["G0_repeticion"]["autocorrelacion"]["pico"]} g2={g["G2_costuras"]["pass"]}')
        if g['pasa']:
            break
    # build 2-3 variants from chosen base
    chosen=best
    var_specs=[(f'{spec.key}_var1', chosen['seed']+11),(f'{spec.key}_var2', chosen['seed']+29),(f'{spec.key}_var3', chosen['seed']+47)]
    variants=[]
    for vname,vseed in var_specs:
        vrng=np.random.default_rng(vseed)
        dy=int(vrng.integers(0,SIZE)); dx=int(vrng.integers(0,SIZE))
        v=np.roll(np.roll(chosen['arr'],dy,axis=0),dx,axis=1).copy()
        # periodic-safe macro modulation
        noise=vrng.random((SIZE,SIZE),dtype=np.float32)
        mod=_wrap_gaussian(noise, SIZE*0.09); mod=(mod-mod.min())/max(1e-6,mod.max()-mod.min()); mod=0.96+0.08*mod
        v=np.clip(v*mod[...,None],0,1)
        vp=tmp/f'{vname}_2k.png'; save_png(v,vp)
        vg=gate_image(vp, seed=vseed+500)
        variants.append({'name':vname,'path':str(vp),'seed':vseed,'shift':[dy,dx],'gates':vg})
    # vertex-color macro spec
    macro_spec={
        'type':'vertex_color_macro_variation',
        'description':'Multiplicar albedo tileable por un color macro de baja frecuencia por vértice (R=G=B en 0.92..1.08 o leve tinte cálido/frío <=2%) muestreado en world-space. Rompe repetición a distancia sin cambiar tile base.',
        'recommended':'vertex color RGB linear 0.92-1.08, frecuencia espacial 3-8m, mezclado multiplicativo sobre albedo antes de iluminación',
        'mask_asset':'generar en runtime o bakear por malla; no requiere textura extra grande',
    }
    return {'spec':spec.__dict__, 'road_ref':road, 'tries':tries, 'chosen':{k:v for k,v in chosen.items() if k!='arr'}, 'variants':variants, 'macro_vertex_variation':macro_spec, 'approved_internal':chosen['gates']['pasa'] and all(v['gates']['pasa'] for v in variants)}

def discard(paths, reason, dest_root):
    dest=dest_root/datetime.now().strftime('%Y%m%d_%H%M%S')/reason
    dest.mkdir(parents=True, exist_ok=True)
    for p in paths:
        p=Path(p)
        if p.exists(): shutil.move(str(p), str(dest/p.name))
    return str(dest)

def main():
    OUT.mkdir(parents=True, exist_ok=True); DOCS.mkdir(parents=True, exist_ok=True); SHEETS.mkdir(parents=True, exist_ok=True)
    road=road_ref_stats()
    results=[]
    any_pass=False
    for spec in SPECS:
        print('BUILD', spec.key)
        r=build_spec(spec, road)
        chosen_path=Path(r['chosen']['path'])
        var_paths=[Path(v['path']) for v in r['variants']]
        all_paths=[chosen_path]+var_paths
        all_ok=r['approved_internal']
        if all_ok:
            # promote: copy chosen as base 2k and 1k, variants, dds 1k
            base2k=OUT/f'{spec.key}_2k.png'; base1k=OUT/f'{spec.key}_1k.png'
            shutil.copy2(chosen_path, base2k)
            Image.open(base2k).resize((1024,1024),Image.Resampling.LANCZOS).save(base1k)
            dds1=OUT/f'{spec.key}_1k.dds'
            if dds1.exists(): dds1.unlink()
            dds_writer.write_dxt1(np.asarray(Image.open(base1k).convert('RGB')), dds1)
            for v in r['variants']:
                vp=Path(v['path']); dst=OUT/f"{v['name']}_2k.png"; shutil.copy2(vp,dst)
                Image.open(dst).resize((1024,1024),Image.Resampling.LANCZOS).save(OUT/f"{v['name']}_1k.png")
            contact=SHEETS/f'contact_{spec.key}_v3_3x3.png'
            contact_sheet(spec.key, str(base2k), str(FOTOS/spec.sources[0]), contact, [(v['name'], v['path']) for v in r['variants']])
            r['outputs']={'base_2k':str(base2k),'base_1k':str(base1k),'dds_1k':str(dds1),'contact':str(contact)}
            any_pass=True
        else:
            reason=f'{spec.key}_G0_FAIL' if not r['chosen']['gates']['G0_repeticion']['pass'] else f'{spec.key}_GATE_FAIL'
            dest=discard(all_paths+[chosen_path.parent], reason, OUT/'_descartados'/'tf_v3')
            r['discarded_to']=dest
            r['outputs']={}
            contact=SHEETS/f'contact_{spec.key}_v3_FAILED_3x3.png'
            # save contact from tmp before discard? already moved; regenerate from in-memory? easiest: skip or note
            r['contact_note']='contact no promovido por gate fail'
        results.append(r)
        print('RESULT', spec.key, 'approved_internal=', r['approved_internal'])

    masks=make_masks()
    manifest={
        'tarea':'Tarea F v3 - quilting Efros-Freeman multi-foto',
        'fecha':datetime.now().isoformat(timespec='seconds'),
        'estado':'NO_APROBADO_QA_INTERNO' if not all(r['approved_internal'] for r in results) else 'PENDIENTE_REVISION_VISUAL',
        'fuente_revision':'docs/texturas/REVISION_CLAUDE_TEXTURAS_TF.md',
        'estrategia':{
            'quilting':'Efros-Freeman min-error boundary cuts, candidatos muestreados desde múltiples fotos por textura',
            'tamano':SIZE,
            'variantes_por_textura':3,
            'variacion_macro':'vertex color multiplicativo low-freq (spec en resultados) + modulación periódica-safe en variantes',
            'calibracion':'p50 luminancia por spec, sat_max, referencia camino piloto4',
        },
        'road_reference':road,
        'gates':{'G0':'detector_repeticion side=256, periodo_tile=None','G1':'compuertas.detectar_rectangulo_oscuro + heurística rojo/azul','G2':'compuertas.analizar_costuras'},
        'resultados':results,
        'coiron':{'status':'NO_SUELO_TILEABLE','approved_internal':False,'accion':'No regenerado como suelo; usar atlas GrassFX v4 existente','referencia':str(COIRON_V4)},
        'transicion':{'status':'MASCARA_RUIDO','approved_internal':False,'accion':'No textura con corte duro; máscaras de mezcla con ruido','mask_assets':masks,'doc':str(DOCS/'TRANSICION_MEZCLA_RUIDO.md')},
    }
    out_json=DOCS/'COMPUERTAS_TAREA_F_v3.json'
    def _json_default(o):
        if isinstance(o, Path):
            return str(o)
        if isinstance(o, np.ndarray):
            return o.tolist()
        if isinstance(o, (np.integer, np.floating, np.bool_)):
            return o.item()
        raise TypeError(f'Object of type {o.__class__.__name__} is not JSON serializable')
    out_json.write_text(json.dumps(manifest, ensure_ascii=False, indent=2, default=_json_default), encoding='utf-8')
    print('WROTE', out_json)
    return 0

if __name__=='__main__':
    raise SystemExit(main())
