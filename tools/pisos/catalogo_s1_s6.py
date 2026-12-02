"""Catálogo fuente de la paleta de suelos S1-S6 (piso aleatorio AC/RBR).

Paso 1 del orden acordado (docs/PISO_ALEATORIO_RBR_AC.md): listar qué fotos
alimentan cada material S1-S6, con hojas de contacto para que Claude/Lucas las
revisen ANTES de generar los tiles. Este script NO genera texturas ni baja
ningún umbral: solo mide color/detalle por foto, preselecciona por reglas y
arma hojas de contacto.

Reglas de preselección (heurística declarada, no aprobación):
- GRIS:  saturación mediana < 0.12
- MARRÓN: matiz 10-55 grados con saturación >= 0.12
- Dentro de marrón: CLARO (V>0.55), MEDIO (0.35<V<=0.55), OSCURO (V<=0.35)
- HUELLA (S6): marrón oscuro/medio con DETALLE BAJO (compacto y liso)

La clasificación final la hace Claude/Lucas con las hojas de contacto.
"""
from __future__ import annotations

import argparse
import json
import math
import statistics
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
FUENTES = {
    'rio_grande': ROOT / 'presets' / 'pisos' / 'ripio_rio_grande' / 'fotos_referencia',
    'bordes_20261123': ROOT / 'assets_fuente' / 'fotos_bordes_lucas_20261123',
    'parque_heic': ROOT / 'assets_fuente' / 'fotos_parque_nacional' / 'heic',
}
OUT_DIR = ROOT / 'docs' / 'pisos' / 'hojas_contacto_s1_s6'
DOC = ROOT / 'docs' / 'pisos' / 'PALETA_S1_S6_FUENTE.md'

# Asignaciones explícitas del plan (docs/PISO_ALEATORIO_RBR_AC.md): se listan
# aunque falten como archivo; el catálogo declara qué hay y qué no.
PLAN = {
    'S1': ('gris compactado (base aprobada v4b)', ['compactado oeste v4b']),
    'S2': ('gris pedregoso (base aprobada v4)', ['pedregoso este v4']),
    'S3': ('marrón', ['7005', '7006', '7007', '7008', '6971', '6972',
                       'RG 6865-6909 marrones']),
    'S4': ('marrón claro (finos secos, pocas piedras)', ['7019', '7020', '7021',
                                                          'cuneta finos v4']),
    'S5': ('marrón oscuro sin piedras (húmedo/compacto)', ['6965', '7019',
                                                           '7038', '7039', '7040',
                                                           '7041', '7042']),
    'S6': ('huella (compacta, lisa, más oscura)', ['6965', '7019']),
}

# Fotos asignadas explícitamente por el plan: siempre encabezan su hoja.
EXPLICITAS = {
    'S3': ['IMG_7005', 'IMG_7006', 'IMG_7007', 'IMG_7008', 'IMG_6971', 'IMG_6972'],
    'S4': ['IMG_7019', 'IMG_7020', 'IMG_7021'],
    'S5': ['IMG_6965', 'IMG_7019', 'IMG_7038', 'IMG_7039', 'IMG_7040', 'IMG_7041', 'IMG_7042'],
    'S6': ['IMG_6965', 'IMG_7019'],
}


def _cargar(p: Path) -> Image.Image | None:
    try:
        if p.suffix.lower() in ('.heic', '.heif'):
            import pillow_heif
            pillow_heif.register_heif_opener()
        img = Image.open(p)
        img.load()
        return img
    except Exception:
        return None


def _stats(img: Image.Image) -> dict | None:
    """Color/detalle del recorte central (evita cielo/borde superior)."""
    w, h = img.size
    img = img.convert('RGB').crop((int(w * 0.2), int(h * 0.35),
                                   int(w * 0.9), int(h * 0.95)))
    img.thumbnail((256, 256))
    a = np.asarray(img, dtype=np.float32) / 255.0
    if a.size == 0:
        return None
    mx = a.max(axis=2)
    mn = a.min(axis=2)
    v = mx
    sat = np.where(mx > 1e-6, (mx - mn) / np.maximum(mx, 1e-6), 0.0)
    # matiz aproximado (grados 0-360) solo donde hay color
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    d = np.maximum(mx - mn, 1e-6)
    hue = np.zeros_like(mx)
    m = (mx == r)
    hue[m] = (60 * ((g - b) / d) % 360)[m]
    m = (mx == g) & ~m
    hue[m] = (60 * ((b - r) / d) + 120)[m]
    m = (mx == b) & ~(mx == r) & ~(mx == g)
    hue[m] = (60 * ((r - g) / d) + 240)[m]
    sel = (v > 0.15) & (sat > 0.08)
    if sel.sum() < 200:
        sel = v > 0.15
    hue_s = hue[sel]
    # mediana circular
    ang = np.deg2rad(hue_s)
    med_ang = math.atan2(np.sin(ang).mean(), np.cos(ang).mean())
    hue_med = (math.degrees(med_ang) + 360.0) % 360.0
    gris = Image.fromarray((a * 255).astype('uint8')).convert('L')
    ga = np.asarray(gris, dtype=np.float32)
    lap = (ga[:-2, 1:-1] + ga[2:, 1:-1] + ga[1:-1, :-2] + ga[1:-1, 2:] - 4 * ga[1:-1, 1:-1])
    detalle = float(lap.var()) / 1000.0
    return {'hue_med': round(float(hue_med), 1),
            'sat_med': round(float(np.median(sat[sel])), 3),
            'v_med': round(float(np.median(v)), 3),
            'detalle': round(detalle, 2)}


def _clasifica(s: dict) -> str:
    if s['sat_med'] < 0.12:
        return 'GRIS'
    if 10.0 <= s['hue_med'] <= 55.0:
        if s['v_med'] > 0.55:
            return 'MARRON_CLARO'
        if s['v_med'] > 0.35:
            return 'MARRON_MEDIO'
        return 'MARRON_OSCURO'
    return 'OTRO'


def _hoja(items: list[dict], titulo: str, out: Path) -> None:
    """Grilla 4x3 de recortes centrales con etiqueta (nombre + stats)."""
    cell = 256
    label_h = 34
    cols, rows = 4, 3
    img_out = Image.new('RGB', (cols * cell, rows * (cell + label_h)), (24, 24, 24))
    from PIL import ImageDraw
    d = ImageDraw.Draw(img_out)
    for i, it in enumerate(items[:cols * rows]):
        x = (i % cols) * cell
        y = (i // cols) * (cell + label_h)
        if it.get('_img') is not None:
            crop = it['_img'].convert('RGB')
            crop.thumbnail((cell, cell))
            img_out.paste(crop, (x + (cell - crop.width) // 2, y))
        s = it['stats']
        txt = "%s h%s s%s v%s d%s" % (it['nombre'][:22], s['hue_med'] if s else '-',
                                      s['sat_med'] if s else '-', s['v_med'] if s else '-',
                                      s['detalle'] if s else '-')
        d.text((x + 4, y + cell + 8), txt, fill=(240, 240, 240))
    d.text((6, 4), titulo, fill=(255, 220, 120))
    out.parent.mkdir(parents=True, exist_ok=True)
    img_out.save(out, quality=88)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument('--top', type=int, default=12)
    args = ap.parse_args()

    fotos = []
    for fuente, d in FUENTES.items():
        if not d.is_dir():
            continue
        for p in sorted(d.iterdir()):
            if p.suffix.lower() not in ('.jpg', '.jpeg', '.heic', '.heif'):
                continue
            img = _cargar(p)
            if img is None:
                fotos.append({'nombre': p.stem, 'fuente': fuente, 'path': str(p),
                              'stats': None, 'clase': 'ILEGIBLE'})
                continue
            s = _stats(img)
            fotos.append({'nombre': p.stem, 'fuente': fuente, 'path': str(p),
                          'stats': s, 'clase': _clasifica(s) if s else 'ILEGIBLE',
                          '_img': img.copy()})

    por_clase: dict[str, list[dict]] = {}
    for f in fotos:
        por_clase.setdefault(f['clase'], []).append(f)

    # S5: si no hay marrones oscuros por luminancia, usar los más oscuros de
    # MARRON_MEDIO (fotos bien expuestas: el corte central rara vez baja de 0.35).
    s5_base = por_clase.get('MARRON_OSCURO', []) or sorted(
        por_clase.get('MARRON_MEDIO', []), key=lambda f: f['stats']['v_med'])
    # S6: marrón oscuro/medio con menor detalle (compacto y liso)
    s6_pool = [f for f in por_clase.get('MARRON_OSCURO', []) + por_clase.get('MARRON_MEDIO', [])
               if f['stats']]
    s6_pool.sort(key=lambda f: f['stats']['detalle'])

    materiales = {
        'S1_gris_compactado': sorted(por_clase.get('GRIS', []),
                                      key=lambda f: (f['stats'] or {}).get('detalle', 0)),
        'S2_gris_pedregoso': sorted(por_clase.get('GRIS', []),
                                     key=lambda f: -(f['stats'] or {}).get('detalle', 0)),
        'S3_marron': por_clase.get('MARRON_MEDIO', []) + por_clase.get('MARRON_CLARO', []),
        'S4_marron_claro': por_clase.get('MARRON_CLARO', []),
        'S5_marron_oscuro': s5_base,
        'S6_huella': s6_pool,
    }

    # Las fotos asignadas explícitamente por el plan encabezan su hoja.
    por_nombre = {f['nombre']: f for f in fotos}
    for mat, items in materiales.items():
        plan_key = mat.split('_')[0]
        explicitas = [por_nombre[n] for n in EXPLICITAS.get(plan_key, []) if n in por_nombre]
        vistos = {id(f) for f in explicitas}
        materiales[mat] = explicitas + [f for f in items if id(f) not in vistos]

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    lineas = ['# Paleta S1-S6: catálogo fuente (preselección automática, sin aprobar)', '',
              'Paso 1 del orden acordado (`docs/PISO_ALEATORIO_RBR_AC.md`). Este catálogo NO aprueba '
              'nada: mide color/detalle de cada foto, preselecciona por las reglas declaradas abajo y '
              'arma hojas de contacto para que Claude/Lucas elijan las fuentes reales.', '']
    for mat, items in materiales.items():
        hoja = OUT_DIR / f'{mat}.jpg'
        _hoja(items[:args.top], mat, hoja)
        plan_key = mat.split('_')[0]
        plan_desc, plan_fuentes = PLAN.get(plan_key, ('', []))
        lineas += [f'## {mat}', '',
                   f"- Hoja de contacto: `{hoja.relative_to(ROOT).as_posix()}` "
                   f"({len(items)} candidatas, se muestran {min(len(items), args.top)})",
                   f"- Plan original ({plan_desc}): {', '.join(plan_fuentes)}",
                   '- Reglas de preselección: cabecera de `tools/pisos/catalogo_s1_s6.py`.', '']
        for f in items[:args.top]:
            s = f['stats']
            if s:
                tag = ' [plan]' if f['nombre'] in EXPLICITAS.get(plan_key, []) else ''
                lineas.append(f"  - `{f['nombre']}` ({f['fuente']}): h={s['hue_med']} s={s['sat_med']} "
                              f"v={s['v_med']} detalle={s['detalle']} -> {f['clase']}{tag}")
        lineas.append('')
    lineas += ['## Notas', '',
               '- La preselección es heurística (color/detalle del recorte central): la elección final '
               'de fuentes es de Claude/Lucas con las hojas de contacto.',
               '- S1/S2 ya tienen bases aprobadas (compactado oeste v4b, pedregoso este v4): las '
               'candidatas grises son para VARIANTES, no para reemplazo.',
               '- La lección de TF v3 (G0 repetición): los pools de parches deben salir de VARIAS '
               'fotos distintas por material; con pocas fotos el quilting repite y falla G0 '
               '(`COMPUERTAS_TAREA_F_v3.json`).',
               '- Fotos personales de Lucas: no publicar ni commitear sin su OK '
               '(ver `INDICE_FOTOS_PARQUE_NACIONAL.md`).',
               '- Los HEIC del Parque Nacional se leen directo con `pillow_heif`; `IMG_6984` y el '
               'video `IMG_6966` no se descargaron (ver índice).']
    DOC.parent.mkdir(parents=True, exist_ok=True)
    DOC.write_text('\n'.join(lineas), encoding='utf-8')
    print(json.dumps({'ok': True, 'fotos': len(fotos), 'doc': str(DOC),
                      'por_clase': {k: len(v) for k, v in por_clase.items()}}, indent=2))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
