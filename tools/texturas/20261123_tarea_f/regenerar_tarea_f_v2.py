"""Regenera Tarea F v2 tras revisión Claude (2026-11-23).

Genera texturas de cuneta/pasto desde fotos propias de bordes, con compuertas
G0 repetición, G1 objetos extraños, G2 costuras, calibración de brillo contra
referencia de camino (Tarea G/piloto4) y hojas de contacto con foto origen.

No toca src/, exports AC, ni fotos fuente. Los rechazos previos se mueven a
_descartados/ antes de escribir salidas nuevas.
"""
from __future__ import annotations

import json
import math
import shutil
import sys
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps, ImageStat

ROOT = Path(r"C:\Users\Lucas\generador-de-pistas")
sys.path.insert(0, str(ROOT / "tools" / "texturas"))
sys.path.insert(0, str(ROOT / "tools" / "texturas" / "20261123_piloto4"))

import compuertas as c  # noqa: E402
import dds_writer  # noqa: E402
import detector_repeticion as rep  # noqa: E402
from pbr_pipeline import _wrap_gaussian, color_stats, seam_metrics  # noqa: E402
from seamless import reparar_saltos, tile_final  # noqa: E402

FOTOS = ROOT / "assets_fuente" / "fotos_bordes_lucas_20261123"
OUT = ROOT / "assets_fuente" / "texturas_fotos" / "20261123_tarea_f_cunetas"
DOCS = ROOT / "docs" / "texturas" / "20261123_tarea_f"
SHEETS = ROOT / "docs" / "texturas" / "contact_sheets"
ROAD_REF = ROOT / "assets_fuente/texturas_fotos/20261123_piloto4/sets_pbr/piso_ripio_compactado_oeste_v4/piso_ripio_compactado_oeste_v4_albedo_2k.png"
COIRON_V4 = ROOT / "assets_fuente/texturas_fotos/20261123_piloto4/atlas/coiron_procedural_v4"
LADO = 1024


@dataclass
class Spec:
    key: str
    sources: list[str]
    crop_boxes: list[tuple[float, float, float, float]] | None  # relative l,t,r,b
    target_lum_p50: float
    sat_max: float
    notes: str


SPECS = [
    Spec(
        "tf_cuneta_fondo",
        ["IMG_7011.jpg", "IMG_7039.jpg", "IMG_7042.jpg", "IMG_7014.jpg", "IMG_6982.jpg"],
        [(0.05, 0.35, 0.95, 0.95), (0.05, 0.25, 0.95, 0.85), (0.05, 0.35, 0.95, 0.95), (0.05, 0.35, 0.95, 0.95), (0.05, 0.35, 0.95, 0.95)],
        target_lum_p50=118.0,
        sat_max=0.22,
        notes="Fondo de cuneta: tierra/finos beige-marrón, terrones, polvo, hojas/ramitas pequeñas; sin ripio gris dominante.",
    ),
    Spec(
        "tf_cuneta_pared",
        ["IMG_7014.jpg", "IMG_6982.jpg", "IMG_7011.jpg", "IMG_7039.jpg"],
        [(0.05, 0.15, 0.95, 0.75), (0.05, 0.10, 0.95, 0.70), (0.05, 0.10, 0.95, 0.70), (0.05, 0.10, 0.95, 0.70)],
        target_lum_p50=122.0,
        sat_max=0.24,
        notes="Pared de cuneta: tierra compactada, piedras incrustadas, raíces/terrones, tono más cálido que fondo.",
    ),
    Spec(
        "tf_cordon_ripio",
        ["IMG_6970.jpg", "IMG_6972.jpg", "IMG_7011.jpg"],
        [(0.05, 0.45, 0.95, 0.98), (0.05, 0.45, 0.95, 0.98), (0.05, 0.55, 0.95, 0.98)],
        target_lum_p50=128.0,
        sat_max=0.20,
        notes="Cordón de ripio real con terrones; sin tinte azulado ni grilla evidente.",
    ),
    Spec(
        "tf_pasto_ralo",
        ["IMG_6968.jpg", "IMG_6983.jpg", "IMG_6992.jpg", "IMG_6970.jpg"],
        [(0.05, 0.20, 0.95, 0.80), (0.05, 0.20, 0.95, 0.80), (0.05, 0.20, 0.95, 0.80), (0.05, 0.05, 0.95, 0.45)],
        target_lum_p50=108.0,
        sat_max=0.28,
        notes="Pasto corto denso tileable, estepa seca; sin plantas únicas repetidas ni objetos extraños.",
    ),
]


def font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for p in [r"C:\Windows\Fonts\segoeui.ttf", r"C:\Windows\Fonts\arial.ttf"]:
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def load_rgb(path: Path) -> np.ndarray:
    return np.asarray(Image.open(path).convert("RGB"), dtype=np.float32) / 255.0


def save_png(arr: np.ndarray, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)).save(path)


def lum(arr: np.ndarray) -> np.ndarray:
    return 0.299 * arr[..., 0] + 0.587 * arr[..., 1] + 0.114 * arr[..., 2]


def crop_rel(im: Image.Image, box: tuple[float, float, float, float]) -> Image.Image:
    w, h = im.size
    l, t, r, b = box
    box_px = (int(l * w), int(t * h), int(r * w), int(b * h))
    box_px = (max(0, box_px[0]), max(0, box_px[1]), min(w, box_px[2]), min(h, box_px[3]))
    return im.crop(box_px)


def remove_sky_and_artifacts(arr: np.ndarray) -> np.ndarray:
    # arr float RGB
    hsv = cv2.cvtColor((np.clip(arr, 0, 1) * 255).astype(np.uint8), cv2.COLOR_RGB2HSV).astype(np.float32)
    h, s, v = hsv[..., 0] / 180, hsv[..., 1] / 255, hsv[..., 2] / 255
    sky = (arr[..., 2] > arr[..., 0] * 1.08) & (arr[..., 2] > 0.45) & (v > 0.45)
    red = (arr[..., 0] > 0.30) & (arr[..., 0] > arr[..., 1] * 1.35) & (arr[..., 0] > arr[..., 2] * 1.35)
    bright = v > 0.92
    mask = (sky | red | bright).astype(np.uint8)
    mask = cv2.dilate(mask, np.ones((9, 9), np.uint8), iterations=1)
    if mask.mean() < 0.001:
        return arr
    # inpaint in uint8
    img = (np.clip(arr, 0, 1) * 255).astype(np.uint8)
    inp = cv2.inpaint(img, mask * 255, 7, cv2.INPAINT_TELEA)
    return inp.astype(np.float32) / 255.0


def normalize_exposure(arr: np.ndarray, target_p50: float, sat_max: float) -> tuple[np.ndarray, dict]:
    arr = np.clip(arr, 0, 1).astype(np.float32)
    l = lum(arr)
    p50 = float(np.percentile(l, 50) * 255)
    scale = target_p50 / max(p50, 1e-3)
    scale = float(np.clip(scale, 0.70, 1.35))
    out = np.clip(arr * scale, 0, 1)
    # tame saturation lightly
    hsv = cv2.cvtColor((out * 255).astype(np.uint8), cv2.COLOR_RGB2HSV).astype(np.float32)
    sat_mean = float(hsv[..., 1].mean() / 255)
    sat_scale = 1.0
    if sat_mean > sat_max:
        sat_scale = sat_max / max(sat_mean, 1e-6)
        hsv[..., 1] = np.clip(hsv[..., 1] * sat_scale, 0, 255)
        out = cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2RGB).astype(np.float32) / 255.0
    # remove blue cast a bit for ripio/earth
    mean = out.reshape(-1, 3).mean(axis=0)
    if mean[2] > mean[0] * 1.03:
        out[..., 2] *= 0.97
        out[..., 0] *= 1.01
        out = np.clip(out, 0, 1)
    l2 = lum(out)
    return out, {
        "p50_before": round(p50, 2),
        "scale": round(scale, 4),
        "sat_mean_before": round(sat_mean, 4),
        "sat_scale": round(sat_scale, 4),
        "p50_after": round(float(np.percentile(l2, 50) * 255), 2),
        "mean_rgb_after": [round(float(x) * 255, 2) for x in out.reshape(-1, 3).mean(axis=0)],
    }


def random_crop(arr: np.ndarray, rng: np.random.Generator, min_frac=0.45, max_frac=0.85) -> np.ndarray:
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
    return np.clip(detail,0,1), {"sources": src_meta, "calibration": calib, "seed": seed}


def gate_report(arr: np.ndarray, png_path: Path, seed: int) -> dict:
    save_png(arr, png_path)
    g2 = c.analizar_costuras(png_path)
    g1 = c.detectar_rectangulo_oscuro(png_path)
    rep_r = rep.analizar_imagen(png_path, side=256, periodo_tile=None, seed=seed)
    a = np.asarray(Image.open(png_path).convert('RGB'), dtype=np.float32) / 255.0
    red = (a[..., 0] > 0.32) & (a[..., 0] > a[..., 1] * 1.35) & (a[..., 0] > a[..., 2] * 1.25)
    blue = (a[..., 2] > a[..., 0] * 1.18) & (a[..., 2] > a[..., 1] * 1.10) & (a[..., 2] > 0.35)
    artifact = {
        'red_frac': round(float(red.mean()), 6),
        'blue_frac': round(float(blue.mean()), 6),
        'pass': bool(red.mean() < 0.001 and blue.mean() < 0.03),
    }
    g1_pass = g1['resultado'] == 'PASS' and artifact['pass']
    return {
        'G2_costuras': {'pass': g2['resultado'] == 'PASS', 'razones': g2['razones'], 'metricas': seam_metrics(a)},
        'G1_objetos': {'pass': g1_pass, 'candidatos': g1['candidatos'], 'artifact': artifact},
        'G0_repeticion': {'pass': rep_r['pasa'], 'razones': rep_r['razones'], 'autocorrelacion': rep_r['autocorrelacion_2d'], 'parches': rep_r['parches_desplazados']},
        'color': color_stats(a),
        'pasa': bool(g2['resultado'] == 'PASS' and g1_pass and rep_r['pasa']),
    }


def contact_with_origin(key: str, arr: np.ndarray, origin_path: Path, out_path: Path) -> None:
    n = 384
    tile = Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)).resize((n, n), Image.Resampling.LANCZOS)
    mosaic = np.tile(np.clip(arr, 0, 1), (3, 3, 1))
    mosaic = Image.fromarray((mosaic * 255 + 0.5).astype(np.uint8)).resize((n, n), Image.Resampling.LANCZOS)
    origin = ImageOps.fit(Image.open(origin_path).convert('RGB'), (n, n), method=Image.Resampling.LANCZOS)
    sheet = Image.new('RGB', (n * 3, n + 34), (245, 245, 245))
    draw = ImageDraw.Draw(sheet)
    f = font(16)
    fs = font(13)
    labels = [f'{key} tileable', 'mosaico 3x3', f'origen: {origin_path.name}']
    for i, (pim, lab) in enumerate(zip([tile, mosaic, origin], labels)):
        sheet.paste(pim, (i * n, 34))
        draw.text((i * n + 8, 8), lab, fill=(10, 10, 10), font=f if i < 2 else fs)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path, quality=92)


def make_mask_assets() -> dict:
    n = LADO
    x = np.linspace(0, 1, n, dtype=np.float32)[None, :]
    y = np.linspace(0, 1, n, dtype=np.float32)[:, None]

    def pnoise(seed):
        out = np.zeros((n, n), dtype=np.float32)
        for k in range(1, 7):
            ph = seed * k * 0.17
            out += (1.0 / k) * np.sin(2 * np.pi * k * x + ph) * np.cos(2 * np.pi * (k * 0.73) * y - ph * 0.6)
            out += (0.7 / k) * np.sin(2 * np.pi * k * (x + y * 0.7) + ph * 1.3)
        out -= out.min()
        out /= max(out.max() - out.min(), 1e-6)
        return out

    n1, n2 = pnoise(11), pnoise(29)
    profiles = {
        'mask_camino_cordon': 0.18,
        'mask_cordon_cuneta': 0.34,
        'mask_cuneta_pasto': 0.72,
    }
    paths = {}
    for name, center in profiles.items():
        boundary = center + (n1 - 0.5) * 0.10 + (n2 - 0.5) * 0.04
        m = np.clip((x - boundary) / 0.10 + 0.5, 0, 1).astype(np.float32)
        pth = OUT / f'{name}_1k.png'
        save_png(np.repeat(m[..., None], 3, axis=2), pth)
        paths[name] = str(pth)
    return paths


def write_transition_doc(mask_paths: dict, road_ref_stats: dict) -> str:
    doc = DOCS / 'TRANSICION_MEZCLA_RUIDO.md'
    lines = [
        '# Transición cuneta/pasto — máscara de mezcla con ruido (v2)',
        '',
        '## Por qué no hay textura de corte',
        'La revisión Claude rechazó `tf_transicion` v1 por corte vertical duro ripio|pasto. La transición no debe ser una textura con borde recto; debe resolverse en el material como mezcla entre texturas tileables usando una máscara con ruido.',
        '',
        '## Assets de máscara generados',
    ]
    for k, v in mask_paths.items():
        lines.append(f'- `{k}`: `{v}` (1K, gris, bordes ruidosos; usar con U=ClampToEdge, V tileable)')
    lines += [
        '',
        '## Aplicación sugerida',
        '1. Usar `tf_cordon_ripio`, `tf_cuneta_fondo`, `tf_cuneta_pared`, `tf_pasto_ralo` como albedos base tileables.',
        '2. Mezclar por máscara: `mix(A,B,mask)` donde mask proviene de `mask_*.png` o ruido procedural equivalente.',
        '3. La coordenada U (transversal) en ClampToEdge; V (longitudinal) puede tilear; estirar máscara en V según largo.',
        '4. Añadir ruido de alta frecuencia sobre la máscara: `mask = saturate(mask + (noise-0.5)*0.18)`.',
        '5. No usar borde recto ni textura con franja pintada.',
        '',
        '## Calibración',
        f'- Referencia camino: `{ROAD_REF}`',
        f'- Stats referencia: `{json.dumps(road_ref_stats, ensure_ascii=False)}`',
        '- TF v2 calibradas por p50 de luminancia con topes por tipo; ver `COMPUERTAS_TAREA_F_v2.json`.',
        '',
        '## Estado',
        'No se entrega textura de transición con corte; se entrega procedimiento y máscaras de mezcla.',
    ]
    doc.write_text('\n'.join(lines), encoding='utf-8')
    return str(doc)


def road_ref_stats() -> dict:
    im = Image.open(ROAD_REF).convert('RGB')
    arr = np.asarray(im, dtype=np.float32) / 255.0
    l = lum(arr)
    return {
        'path': str(ROAD_REF),
        'mean_rgb': [round(float(x), 2) for x in ImageStat.Stat(im).mean],
        'lum_mean': round(float(l.mean()) * 255, 2),
        'lum_p50': round(float(np.percentile(l, 50)) * 255, 2),
    }


def build_and_gate(spec: Spec, road_stats: dict) -> dict:
    best = None
    tries = []
    post_path = OUT / f'{spec.key}_1k.png'
    for seed in range(8):
        candidate, meta = build_candidate(spec, seed=seed)
        pre = gate_report(candidate, OUT / f'_{spec.key}_candidate.png', seed=101 + seed)
        tile, tile_meta = tile_final(candidate, lado=LADO)
        post = gate_report(tile, post_path, seed=501 + seed)
        # if seams fail but repetition ok-ish, try extra repair
        if (not post['G2_costuras']['pass']) and post['G0_repeticion']['pass']:
            tile2, hist2 = reparar_saltos(tile, max_iter=10)
            post2 = gate_report(tile2, post_path, seed=601 + seed)
            if post2['G2_costuras']['pass']:
                tile, post = tile2, post2
                tile_meta = {**tile_meta, 'reparacion_extra': len(hist2)}
        tries.append({'seed': seed, 'tile_meta': tile_meta, 'post': post, 'arr': tile, 'pre': pre, 'meta': meta, 'candidate': candidate})
        g0 = post['G0_repeticion']
        sc = sum([g0['pass'], post['G1_objetos']['pass'], post['G2_costuras']['pass']])
        sc += (0.2 if g0['pass'] else -g0['parches']['mae'])
        sc += -0.001 * g0['autocorrelacion']['pico']
        if best is None or sc > best['score']:
            best = {'score': sc, 'seed': seed, 'candidate': candidate, 'meta': meta, 'pre': pre, 'tile': tile, 'tile_meta': tile_meta, 'post': post}
        if post['pasa']:
            break
    candidate, meta, pre, tile, tile_meta, post = best['candidate'], best['meta'], best['pre'], best['tile'], best['tile_meta'], best['post']
    (OUT / f'_{spec.key}_candidate.png').unlink(missing_ok=True)
    # write chosen
    gate_report(tile, post_path, seed=501 + best['seed'])
    if not post['pasa']:
        for attempt in range(2):
            alt = candidate.copy()
            rng = np.random.default_rng(900 + attempt)
            for _ in range(40):
                sz = int(rng.integers(LADO // 10, LADO // 5))
                y = int(rng.integers(0, LADO - sz)); x = int(rng.integers(0, LADO - sz))
                ys = int(rng.integers(0, LADO - sz)); xs = int(rng.integers(0, LADO - sz))
                alt[y:y+sz, x:x+sz] = 0.7 * alt[y:y+sz, x:x+sz] + 0.3 * alt[ys:ys+sz, xs:xs+sz]
            low = _wrap_gaussian(alt, LADO * 0.10)
            alt = np.clip(alt - 0.75 * (low - float(np.median(lum(alt)))), 0, 1)
            tile2, tm2 = tile_final(alt, lado=LADO)
            post2 = gate_report(tile2, post_path, seed=801 + attempt)
            tries.append({'attempt': attempt + 1, 'tile_meta': tm2, 'post': post2, 'arr': tile2})
            if post2['pasa']:
                tile, tile_meta, post = tile2, tm2, post2
                break
        else:
            def score(r):
                return sum([r['G0_repeticion']['pass'], r['G1_objetos']['pass'], r['G2_costuras']['pass']])
            best = max(tries, key=lambda t: score(t['post']))
            tile, tile_meta, post = best['arr'], best['tile_meta'], best['post']
            gate_report(tile, post_path, seed=999)

    dds_path = OUT / f'{spec.key}_1k.dds'
    if dds_path.exists():
        dds_path.unlink()
    dds_writer.write_dxt1((np.clip(tile, 0, 1) * 255 + 0.5).astype(np.uint8), dds_path)

    origin = FOTOS / spec.sources[0]
    contact = SHEETS / f'contact_{spec.key}_3x3.png'
    contact_with_origin(spec.key, tile, origin, contact)
    return {
        'key': spec.key,
        'sources': spec.sources,
        'origin_contact': str(origin),
        'notes': spec.notes,
        'target_lum_p50': spec.target_lum_p50,
        'road_ref': road_stats,
        'meta': meta,
        'pre_tile': pre,
        'post_tile': post,
        'tile_meta': tile_meta,
        'tries': [{'i': i, 'seed': tr.get('seed', i), 'pasa': tr['post']['pasa'], 'G0': tr['post']['G0_repeticion']['pass'], 'G1': tr['post']['G1_objetos']['pass'], 'G2': tr['post']['G2_costuras']['pass'], 'mae': tr['post']['G0_repeticion']['parches']['mae'], 'pico': tr['post']['G0_repeticion']['autocorrelacion']['pico']} for i, tr in enumerate(tries)],
        'output_png': str(post_path),
        'output_dds': str(dds_path),
        'contact_sheet': str(contact),
        'approved_internal': post['pasa'],
    }


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    DOCS.mkdir(parents=True, exist_ok=True)
    SHEETS.mkdir(parents=True, exist_ok=True)
    road = road_ref_stats()
    results = []
    for spec in SPECS:
        print('GEN', spec.key)
        r = build_and_gate(spec, road)
        results.append(r)
        print(' ->', r['approved_internal'], r['post_tile']['G0_repeticion']['autocorrelacion']['pico'], r['post_tile']['G0_repeticion']['parches']['mae'])

    mask_paths = make_mask_assets()
    trans_doc = write_transition_doc(mask_paths, road)

    coiron = {
        'key': 'tf_coiron',
        'status': 'no_suelo_tileable',
        'approved_internal': False,
        'reason': 'Rechazado como textura de suelo repetida. Coirón debe ir como atlas de tarjetas para GrassFX; se referencia atlas v4 existente.',
        'grassfx_atlas': str(COIRON_V4),
        'grassfx_cards': sorted([str(p) for p in COIRON_V4.glob('coiron_v4_card_*.png')]),
        'atlas_dds': str(COIRON_V4 / 'atlas_coiron_procedural_v4_2k.dds'),
        'meta': str(COIRON_V4 / 'coiron_v4_card_blender_meta.json'),
    }
    trans = {
        'key': 'tf_transicion',
        'status': 'reemplazada_por_mascara_ruido',
        'approved_internal': False,
        'reason': 'Rechazada como textura con corte duro. Se entrega máscara/procedimiento de mezcla con ruido.',
        'doc': trans_doc,
        'mask_assets': mask_paths,
    }

    manifest = {
        'tarea': 'Tarea F · rehacer texturas cunetas/pasto v2',
        'fecha': '2026-11-23',
        'fuente_revision': str(ROOT / 'docs/texturas/REVISION_CLAUDE_TEXTURAS_TF.md'),
        'road_reference': road,
        'compuertas': {
            'G0': 'detector_repeticion.analyze_imagen side=256 periodo_tile=None; pasa si autocorr/grilla y parches bajo umbrales',
            'G1': 'compuertas.detectar_rectangulo_oscuro + heuristica rojo/azul; sin objetos extraños',
            'G2': 'compuertas.analizar_costuras; sin saltos de borde',
        },
        'resultados': results,
        'coiron': coiron,
        'transicion': trans,
        'notas': [
            'No se generan tf_coiron/tf_transicion como suelo tileable; archivos previos quedaron en _descartados/tf_v1_rechazado_claude_20261123.',
            'Brillo calibrado por luminancia p50 respecto a referencia de camino y topes de saturación por material.',
        ],
    }
    out_json = DOCS / 'COMPUERTAS_TAREA_F_v2.json'
    out_json.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
    print('WROTE', out_json)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())


def road_ref_stats() -> dict:
    im = Image.open(ROAD_REF).convert('RGB')
    arr = np.asarray(im, dtype=np.float32) / 255.0
    l = lum(arr)
    return {
        'path': str(ROAD_REF),
        'mean_rgb': [round(float(x), 2) for x in ImageStat.Stat(im).mean],
        'lum_mean': round(float(l.mean()) * 255, 2),
        'lum_p50': round(float(np.percentile(l, 50)) * 255, 2),
    }
