from pathlib import Path, re
p=Path(r'C:\Users\Lucas\generador-de-pistas\tools\texturas\20261123_tarea_f\regenerar_tarea_f_v2.py')
text=p.read_text(encoding='utf-8')
old=r'''def build_candidate(spec: Spec) -> tuple[np.ndarray, dict]:
    crops = []
    src_meta = []
    for i, name in enumerate(spec.sources):
        p = FOTOS / name
        im = Image.open(p).convert("RGB")
        box = spec.crop_boxes[i] if spec.crop_boxes and i < len(spec.crop_boxes) else (0.05, 0.2, 0.95, 0.9)
        imc = crop_rel(im, box)
        imc = ImageOps.fit(imc, (LADO, LADO), method=Image.Resampling.LANCZOS)
        arr = np.asarray(imc, dtype=np.float32) / 255.0
        arr = remove_sky_and_artifacts(arr)
        crops.append(arr)
        src_meta.append({"file": name, "box_rel": list(box)})
    # blend multiple crops to avoid single-photo repetition; use weighted average + local variation
    base = np.zeros_like(crops[0])
    weights = np.linspace(1.0, 0.65, len(crops))
    weights /= weights.sum()
    for w, arr in zip(weights, crops):
        base += w * arr
    # inject high-frequency detail from other crops by patch shuffling
    rng = np.random.default_rng(20261123 + sum(ord(c) for c in spec.key))
    detail = base.copy()
    for arr in crops[1:]:
        for _ in range(24):
            sz = int(rng.integers(LADO // 8, LADO // 4))
            y = int(rng.integers(0, LADO - sz))
            x = int(rng.integers(0, LADO - sz))
            ys = int(rng.integers(0, LADO - sz))
            xs = int(rng.integers(0, LADO - sz))
            patch = arr[ys:ys + sz, xs:xs + sz]
            m = np.linspace(0, 1, sz, dtype=np.float32)
            mask = (m[:, None] * m[None, :])
            mask = np.minimum(mask, mask[::-1, :])
            mask = np.minimum(mask, mask[:, ::-1])
            mask = mask / max(mask.max(), 1e-6)
            mask = (mask ** 0.7)[..., None]
            detail[y:y + sz, x:x + sz] = detail[y:y + sz, x:x + sz] * (1 - 0.35 * mask) + patch * (0.35 * mask)
    detail = np.clip(detail, 0, 1)
    detail, calib = normalize_exposure(detail, spec.target_lum_p50, spec.sat_max)
    # de-emphasize large-scale lighting
    low = _wrap_gaussian(detail, LADO * 0.08)
    detail = np.clip(detail - 0.55 * (low - float(np.median(lum(detail)))), 0, 1)
    detail = np.clip(detail, 0, 1)
    return detail, {"sources": src_meta, "calibration": calib}'''
new=r'''def random_crop(arr: np.ndarray, rng: np.random.Generator, min_frac=0.45, max_frac=0.85) -> np.ndarray:
    h, w = arr.shape[:2]
    frac = float(rng.uniform(min_frac, max_frac))
    sz = int(min(h, w) * frac)
    y = int(rng.integers(0, h - sz + 1))
    x = int(rng.integers(0, w - sz + 1))
    crop = arr[y:y+sz, x:x+sz]
    crop = cv2.resize((np.clip(crop,0,1)*255).astype(np.uint8), (LADO, LADO), interpolation=cv2.INTER_AREA).astype(np.float32)/255.0
    if rng.random() < 0.5: crop = crop[:, ::-1]
    if rng.random() < 0.3: crop = crop[::-1, :]
    crop = np.rot90(crop, int(rng.integers(0,4))).copy()
    jitter = 1.0 + rng.normal(0, 0.03, size=(1,1,3)).astype(np.float32)
    return np.clip(crop * jitter, 0, 1)


def synth_texture(crops: list[np.ndarray], rng: np.random.Generator) -> np.ndarray:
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
    return np.clip(canvas,0,1)


def build_candidate(spec: Spec, seed: int = 0) -> tuple[np.ndarray, dict]:
    crops = []; src_meta = []
    rng = np.random.default_rng(20261123 + seed + sum(ord(c) for c in spec.key))
    for i, name in enumerate(spec.sources):
        im = Image.open(FOTOS / name).convert("RGB")
        box = spec.crop_boxes[i] if spec.crop_boxes and i < len(spec.crop_boxes) else (0.05,0.2,0.95,0.9)
        arr = np.asarray(ImageOps.fit(crop_rel(im, box), (LADO,LADO), Image.Resampling.LANCZOS), dtype=np.float32)/255.0
        arr = remove_sky_and_artifacts(arr)
        crops.append(arr)
        src_meta.append({"file": name, "box_rel": list(box)})
    detail = synth_texture(crops, rng)
    detail, calib = normalize_exposure(detail, spec.target_lum_p50, spec.sat_max)
    low = _wrap_gaussian(detail, LADO*0.08)
    detail = np.clip(detail - 0.50*(low - float(np.median(lum(detail)))), 0, 1)
    return np.clip(detail,0,1), {"sources": src_meta, "calibration": calib, "seed": seed}'''
if old not in text:
    print('NOT FOUND')
else:
    p.write_text(text.replace(old,new), encoding='utf-8')
    print('ok')
