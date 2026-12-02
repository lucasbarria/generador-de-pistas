"""Envoltorio del OCR local de Windows (Windows.Media.Ocr vía PowerShell)."""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path
from typing import Callable

from .common import PipelineError

PS1 = Path(__file__).with_name('ocr_windows.ps1')
HUD_WORDS = (
    'km/h', 'kph', 'rpm', 'gear', 'lap', 'laptime', 'fuel', 'tyre', 'tire',
    'position', 'remaining', 'session', 'driver', 'air', 'asphalt', 'wind',
    'track grip', 'grip:', 'time:', 'fps', 'split', 'delta', 'best',
)


def run_ocr(image: Path, *, runner: Callable[..., subprocess.CompletedProcess] | None = None) -> list[dict]:
    """Devuelve palabras reconocidas: ``[{text,x,y,w,h}]``. Falla si OCR no responde."""
    if not PS1.is_file():
        raise PipelineError(f'Falta el OCR: {PS1}')
    runner = runner or subprocess.run
    cp = runner(['powershell.exe', '-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass',
                 '-File', str(PS1), str(Path(image).resolve())],
                capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=120)
    out = (cp.stdout or '').strip()
    if not out:
        raise PipelineError(f'OCR sin salida (rc={cp.returncode}): {cp.stderr}')
    try:
        data = json.loads(out)
    except json.JSONDecodeError as e:
        raise PipelineError(f'OCR devolvió JSON inválido: {out[:200]}') from e
    if not data.get('ok'):
        raise PipelineError(f'OCR falló: {data.get("error")}')
    return data.get('words', [])


def hud_words(words: list[dict], *, extra: tuple[str, ...] = ()) -> list[str]:
    keys = set(w.lower() for w in HUD_WORDS) | set(w.lower() for w in extra)
    found = []
    for word in words:
        t = word.get('text', '').strip().lower().strip('.:-')
        if t in keys:
            found.append(word.get('text', ''))
        elif any(t.startswith(k) or t.endswith(k) for k in keys if len(k) >= 4):
            found.append(word.get('text', ''))
    return found


def border_words(words: list[dict], width: int, height: int, margin: float = 0.12) -> list[dict]:
    mx, my = width * margin, height * margin
    return [w for w in words
            if w['x'] < mx or w['y'] < my or w['x'] + w['w'] > width - mx
            or w['y'] + w['h'] > height - my]
