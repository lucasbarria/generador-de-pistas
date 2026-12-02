from pathlib import Path, re
p=Path(r'C:\Users\Lucas\generador-de-pistas\tools\texturas\20261123_tarea_f\regenerar_tarea_f_v2.py')
t=p.read_text(encoding='utf-8')

old_synth = r'''def synth_texture(crops: list[np.ndarray], rng: np.random.Generator) -> np.ndarray:
    canvas = random_crop(crops[0], rng, 0.7, 0.95).copy()
    for _ in range(120):
        src = crops[int(rng.integers(0, len(crops)))]
        patch_src = random_crop(src, rng, 0.18, 0.55)
        sz = int(rng.integers(LADO // 7, LADO // 3))
        patch = cv2.resize((patch_src*255).astype(np.uint8),(sz,sz),interpolation=cv2.INTER_AREA).astype(np.float32)/255.0
        y = int(rng.integers(0, LADO - sz)); x = int(rng.integers(0, LADO - sz))
        yy, xx = np.mgrid[0:sz,0:sz].astype(np.float32)
        d = np.sqrt(((xx-(sz-1)/2)/(sz/2))**2 + ((yy-(sz-1)/2)/(sz/2))**2)
        mask = np.clip(1.0-d,0,1)**1.6
        alpha = float(rng.uniform(0.30,0.60))
        canvas[y:y+sz,x:x+sz] = canvas[y:y+sz,x:x+sz]*(1-alpha*mask[...,None]) + patch*alpha*mask[...,None]
    canvas = np.clip(canvas + rng.normal(0,0.010,size=canvas.shape).astype(np.float32), 0, 1)
    low = _wrap_gaussian(canvas, LADO*0.10)
    canvas = np.clip(canvas - 0.70*(low - float(np.median(lum(canvas)))), 0, 1)
    return np.clip(canvas,0,1)'''
new_synth = r'''def synth_texture(crops: list[np.ndarray], rng: np.random.Generator) -> np.ndarray:
    # build base by averaging differently jittered random crops to avoid same-structure repetition
    base = np.zeros((LADO,LADO,3), dtype=np.float32)
    for i in range(6):
        src = crops[int(rng.integers(0,len(crops)))]
        cimg = random_crop(src, rng, 0.35, 0.90)
        base += cimg / 6.0
    canvas = np.clip(base,0,1)
    for _ in range(180):
        src = crops[int(rng.integers(0, len(crops)))]
        patch_src = random_crop(src, rng, 0.12, 0.60)
        sz = int(rng.integers(LADO // 8, LADO // 2))
        patch = cv2.resize((patch_src*255).astype(np.uint8),(sz,sz),interpolation=cv2.INTER_AREA).astype(np.float32)/255.0
        # per-patch jitter
        patch = np.clip(patch * (1.0 + rng.normal(0,0.05,size=(1,1,3)).astype(np.float32)),0,1)
        if rng.random()<0.2:
            patch = cv2.GaussianBlur(patch,(3,3),0.6)
        y = int(rng.integers(0, LADO - sz)); x = int(rng.integers(0, LADO - sz))
        yy, xx = np.mgrid[0:sz,0:sz].astype(np.float32)
        d = np.sqrt(((xx-(sz-1)/2)/(sz/2))**2 + ((yy-(sz-1)/2)/(sz/2))**2)
        mask = np.clip(1.0-d,0,1)**float(rng.uniform(1.2,2.2))
        alpha = float(rng.uniform(0.25,0.65))
        canvas[y:y+sz,x:x+sz] = canvas[y:y+sz,x:x+sz]*(1-alpha*mask[...,None]) + patch*alpha*mask[...,None]
    # break periodicity with non-uniform warp-like offset via local shuffle of small blocks
    for _ in range(30):
        sz = int(rng.integers(LADO//12, LADO//6))
        y1=int(rng.integers(0,LADO-sz)); x1=int(rng.integers(0,LADO-sz))
        y2=int(rng.integers(0,LADO-sz)); x2=int(rng.integers(0,LADO-sz))
        a = canvas[y1:y1+sz,x1:x1+sz].copy(); b = canvas[y2:y2+sz,x2:x2+sz].copy()
        m = np.linspace(0,1,sz,dtype=np.float32); mm=(m[:,None]*m[None,:]); mm=np.minimum(mm,mm[::-1,:]); mm=np.minimum(mm,mm[:,::-1]); mm=(mm/max(mm.max(),1e-6))**0.8
        mm=mm[...,None]*0.35
        canvas[y1:y1+sz,x1:x1+sz] = canvas[y1:y1+sz,x1:x1+sz]*(1-mm)+b*mm
        canvas[y2:y2+sz,x2:x2+sz] = canvas[y2:y2+sz,x2:x2+sz]*(1-mm)+a*mm
    canvas = np.clip(canvas + rng.normal(0,0.008,size=canvas.shape).astype(np.float32), 0, 1)
    low = _wrap_gaussian(canvas, LADO*0.12)
    canvas = np.clip(canvas - 0.75*(low - float(np.median(lum(canvas)))), 0, 1)
    return np.clip(canvas,0,1)'''
if old_synth not in t:
    print('synth not found')
else:
    t = t.replace(old_synth, new_synth)
    p.write_text(t, encoding='utf-8')
    print('ok')
