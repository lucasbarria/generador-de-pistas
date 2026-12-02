from PIL import Image, ImageStat
import numpy as np, os, json
root=r'C:\Users\Lucas\generador-de-pistas'
road=root+r'\assets_fuente\texturas_fotos\20261123_piloto4\sets_pbr\piso_ripio_compactado_oeste_v4\piso_ripio_compactado_oeste_v4_albedo_2k.png'
im=Image.open(road).convert('RGB')
arr=np.asarray(im,dtype=np.float32)/255
lum=0.299*arr[...,0]+0.587*arr[...,1]+0.114*arr[...,2]
print('road mean_rgb', [round(x,2) for x in ImageStat.Stat(im).mean], 'lum_mean', round(float(lum.mean())*255,2), 'lum_p50', round(float(np.percentile(lum,50))*255,2))
tfdir=root+r'\assets_fuente\texturas_fotos\20261123_tarea_f_cunetas'
for f in sorted(os.listdir(tfdir)):
    if f.endswith('_1k.png'):
        im=Image.open(os.path.join(tfdir,f)).convert('RGB')
        arr=np.asarray(im,dtype=np.float32)/255
        lum=0.299*arr[...,0]+0.587*arr[...,1]+0.114*arr[...,2]
        print(f, 'mean', [round(x,1) for x in ImageStat.Stat(im).mean], 'lum_p50', round(float(np.percentile(lum,50))*255,1))

base=r'C:\Users\Lucas\generador-de-pistas\assets_fuente\fotos_bordes_lucas_20261123'
for f in sorted(os.listdir(base)):
    if not f.lower().endswith('.jpg'): continue
    im=Image.open(os.path.join(base,f)).convert('RGB')
    a=np.asarray(im,dtype=np.float32)/255
    red=(a[...,0]>0.35) & (a[...,0]>a[...,1]*1.4) & (a[...,0]>a[...,2]*1.4)
    blue_sky=(a[...,2]>a[...,0]*1.1) & (a[...,2]>0.45) & (a[...,1]>a[...,0])
    bright=(a.mean(axis=2)>0.85)
    h,w=a.shape[:2]
    for name,sl in [('top',slice(0,h//3)),('mid',slice(h//3,2*h//3)),('bot',slice(2*h//3,h))]:
        r=red[sl].mean(); b=blue_sky[sl].mean()
        if r>0.001 or b>0.01:
            print(f'{f:25s} {name} red={r:.4f} sky={b:.4f} bright={bright[sl].mean():.4f}')
