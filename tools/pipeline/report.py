"""C1 — informe y hoja de contacto (revisión visual de Claude)."""
from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw

from .common import PipelineError, write_text

THUMB = (480, 270)
COLS = 3


def contact_sheet(capture_dir: Path, output: Path) -> dict:
    capture_dir, output = Path(capture_dir), Path(output)
    if output.exists():
        raise PipelineError(f'La hoja de contacto ya existe: {output}')
    images = sorted(capture_dir.glob('sector_*.png')) + sorted(capture_dir.glob('lateral_*.png'))
    if not images:
        raise PipelineError(f'No hay PNG en {capture_dir}')
    rows = math.ceil(len(images) / COLS)
    label_h = 22
    sheet = Image.new('RGB', (COLS * THUMB[0], rows * (THUMB[1] + label_h)), (24, 24, 24))
    draw = ImageDraw.Draw(sheet)
    for i, p in enumerate(images):
        with Image.open(p) as im:
            im = im.convert('RGB')
            im.thumbnail(THUMB)
            x = (i % COLS) * THUMB[0]
            y = (i // COLS) * (THUMB[1] + label_h)
            sheet.paste(im, (x, y))
        draw.text((x + 4, y + THUMB[1] + 3), p.stem, fill=(230, 230, 230))
    output.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(output)
    return {'png': str(output), 'images': [str(p) for p in images], 'size': sheet.size}


def ab_contact_sheet(before_dir: Path, after_dir: Path, output: Path) -> dict:
    """Hoja A/B: una fila por captura, base a la izquierda y actual a la derecha."""
    before_dir, after_dir, output = Path(before_dir), Path(after_dir), Path(output)
    if output.exists():
        raise PipelineError(f'La hoja A/B ya existe: {output}')
    before = {p.name: p for p in before_dir.glob('*.png')}
    after = {p.name: p for p in after_dir.glob('*.png')}
    names = sorted(set(before) & set(after))
    if not names:
        raise PipelineError('No hay capturas con el mismo nombre para la hoja A/B')
    label_h = 22
    pair_w = THUMB[0] * 2
    sheet = Image.new('RGB', (pair_w, len(names) * (THUMB[1] + label_h)), (24, 24, 24))
    draw = ImageDraw.Draw(sheet)
    for i, name in enumerate(names):
        y = i * (THUMB[1] + label_h)
        for col, (label, path) in enumerate((('base', before[name]), ('actual', after[name]))):
            with Image.open(path) as im:
                im = im.convert('RGB')
                im.thumbnail(THUMB)
                sheet.paste(im, (col * THUMB[0], y))
            draw.text((col * THUMB[0] + 4, y + THUMB[1] + 3), f'{label}: {path.stem}', fill=(230, 230, 230))
    output.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(output)
    return {'png': str(output), 'pairs': names, 'size': sheet.size}


def write_report(run_dir: Path, *, version: str, status: str, steps: list[dict],
                 gates: dict | None = None, notes: list[str] | None = None) -> Path:
    lines = [f'# Informe pipeline · {version}', '', f'**Estado: {status}**', '',
             '| Paso | Estado | Detalle |', '| --- | --- | --- |']
    for s in steps:
        detail = str(s.get('detail', '')).replace('\n', ' ').replace('|', '\\|')[:300]
        lines.append(f"| {s.get('name')} | {s.get('status')} | {detail} |")
    if gates:
        lines += ['', '## Compuertas C4', '']
        for c in gates.get('checks', []):
            lines.append(f"- **{c['status']}** {c['name']}: {c.get('detail', '')}")
    if notes:
        lines += ['', '## Notas', ''] + [f'- {n}' for n in notes]
    p = Path(run_dir) / f'informe_{version}.md'
    write_text(p, '\n'.join(lines) + '\n')
    return p
