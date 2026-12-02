#!/usr/bin/env python3
"""T6 — comparador de capturas antes/después por sector.

Uso:
  python tools/comparador_capturas.py --antes DIR --despues DIR --salida DIR
                                      [--umbral 24] [--ganancia 4]

Empareja archivos .png por nombre (sector_XX_posYYY.png, lateral_*, etc.), exige
mismas dimensiones y escribe SOLO en --salida (carpeta nueva o vacía):
  metricas_por_sector.csv, mapas/mapa_<nombre>.png, resumen.json.
No abre AC ni Chrome, no genera ni exporta pistas y no sobrescribe evidencias.
"""
import argparse
import csv
import hashlib
import json
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image

SECTOR = re.compile(r'^sector_(\d+)_pos([\d.]+)\.png$', re.I)
NUM = ('sector', 'pos', 'ancho', 'alto', 'mae_rgb', 'rmse_rgb', 'frac_cambiada',
       'lum_antes', 'lum_despues', 'delta_lum', 'sat_antes', 'sat_despues',
       'delta_sat', 'max_diff', 'bbox_cambiada', 'sha_antes', 'sha_despues')


def key_of(name):
    m = SECTOR.match(name)
    if m:
        return int(m.group(1)), name
    return 10**6, name


def lum(rgb):
    a = rgb.astype(np.float64)
    return 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]


def sat(rgb):
    a = rgb.astype(np.float64)
    mx, mn = a.max(axis=-1), a.min(axis=-1)
    return np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-9), 0.0)


def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest().upper()


def fmt(v, nd=4):
    return f'{v:.{nd}f}'


def compare(path_a, path_b, umbral, ganancia, salida):
    with Image.open(path_a) as ia, Image.open(path_b) as ib:
        if ia.size != ib.size:
            raise ValueError(f'{path_a.name}: dimensiones distintas {ia.size} vs {ib.size}')
        a = np.asarray(ia.convert('RGB'), dtype=np.uint8)
        b = np.asarray(ib.convert('RGB'), dtype=np.uint8)
    d = np.abs(a.astype(np.int16) - b.astype(np.int16))
    dmax = d.max(axis=-1)
    mask = dmax >= umbral
    ys, xs = np.nonzero(mask)
    bbox = '' if not len(xs) else f'{int(xs.min())},{int(ys.min())},{int(xs.max())},{int(ys.max())}'
    m = SECTOR.match(path_b.name)
    row = {
        'sector': m.group(1) if m else '',
        'pos': m.group(2) if m else '',
        'ancho': str(a.shape[1]), 'alto': str(a.shape[0]),
        'mae_rgb': fmt(float(d.mean())), 'rmse_rgb': fmt(float(np.sqrt((d.astype(np.float64) ** 2).mean()))),
        'frac_cambiada': fmt(float(mask.mean())),
        'lum_antes': fmt(float(lum(a).mean())), 'lum_despues': fmt(float(lum(b).mean())),
        'delta_lum': fmt(float(lum(b).mean() - lum(a).mean())),
        'sat_antes': fmt(float(sat(a).mean())), 'sat_despues': fmt(float(sat(b).mean())),
        'delta_sat': fmt(float(sat(b).mean() - sat(a).mean())),
        'max_diff': str(int(dmax.max())), 'bbox_cambiada': bbox,
        'sha_antes': sha(path_a), 'sha_despues': sha(path_b),
    }
    # mapa de diferencias: magnificación en gris; rojo = píxel sobre el umbral
    amp = np.clip(dmax * ganancia, 0, 255).astype(np.uint8)
    rgba = np.empty((*amp.shape, 3), dtype=np.uint8)
    rgba[..., 0] = amp
    rgba[..., 1] = np.where(mask, 0, amp)
    rgba[..., 2] = np.where(mask, 0, amp)
    maps = salida / 'mapas'
    maps.mkdir(exist_ok=True)
    Image.fromarray(rgba, 'RGB').save(maps / f'mapa_{path_b.stem}.png')
    return row


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--antes', required=True)
    ap.add_argument('--despues', required=True)
    ap.add_argument('--salida', required=True)
    ap.add_argument('--umbral', type=int, default=24)
    ap.add_argument('--ganancia', type=int, default=4)
    args = ap.parse_args(argv)
    if args.umbral < 1 or args.umbral > 255 or args.ganancia < 1:
        ap.error('umbral debe estar en 1..255 y ganancia >= 1')
    A, B, S = Path(args.antes), Path(args.despues), Path(args.salida)
    for p in (A, B):
        if not p.is_dir():
            ap.error(f'no existe el directorio {p}')
    if S.exists() and any(S.iterdir()):
        ap.error(f'la salida no está vacía (no se sobrescribe evidencia): {S}')
    before = {p.name: p for p in A.glob('*.png')}
    after = {p.name: p for p in B.glob('*.png')}
    comun = sorted(set(before) & set(after), key=key_of)
    if not comun:
        ap.error('no hay archivos .png con el mismo nombre en ambos directorios')
    S.mkdir(parents=True, exist_ok=True)
    filas = [compare(before[n], after[n], args.umbral, args.ganancia, S) for n in comun]
    with (S / 'metricas_por_sector.csv').open('w', encoding='utf8', newline='') as f:
        w = csv.DictWriter(f, fieldnames=NUM)
        w.writeheader()
        w.writerows(filas)
    resumen = {
        'antes': str(A), 'despues': str(B), 'umbral': args.umbral, 'ganancia': args.ganancia,
        'n_sectores': len(filas), 'sectores': [f['sector'] or f['sha_despues'][:8] for f in filas],
        'mae_rgb_global': fmt(sum(float(f['mae_rgb']) for f in filas) / len(filas)),
        'frac_cambiada_global': fmt(sum(float(f['frac_cambiada']) for f in filas) / len(filas)),
        'delta_lum_global': fmt(sum(float(f['delta_lum']) for f in filas) / len(filas)),
        'delta_sat_global': fmt(sum(float(f['delta_sat']) for f in filas) / len(filas)),
        'limite': 'Empareja por nombre y exige igual resolución; no alinea cámaras ni deshace HUD/JSON. '
                  'Una diferencia alta entre capturas de reps distintas NO implica cambio visual del build.',
    }
    (S / 'resumen.json').write_text(json.dumps(resumen, ensure_ascii=False, indent=1) + '\n', encoding='utf8')
    print(json.dumps(resumen, ensure_ascii=False, indent=1))
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except (ValueError, OSError) as e:
        print('ERROR: ' + str(e), file=sys.stderr)
        sys.exit(2)
