"""Utilidades comunes del pipeline (sin dependencias externas)."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import os
import re
import shutil
import time
import unicodedata
from pathlib import Path
from typing import Any, Iterable

ROOT = Path(__file__).resolve().parents[2]
PIPELINE = ROOT / 'tools' / 'pipeline'
LOCK_PATH = PIPELINE / 'AC_EN_USO.lock'
RUNS = PIPELINE / 'runs'
DOCS = ROOT / 'docs' / 'pipeline'
LOCAL_TZ = dt.timezone(dt.timedelta(hours=-3), 'America/Argentina/Buenos_Aires')


def now() -> dt.datetime:
    return dt.datetime.now(LOCAL_TZ)


def stamp() -> str:
    return now().strftime('%Y%m%d_%H%M%S_%f')


def local_time_text() -> str:
    return now().isoformat(timespec='seconds')


def slug(value: str) -> str:
    value = unicodedata.normalize('NFD', value)
    value = re.sub(r'[\u0300-\u036f]', '', value)
    value = re.sub(r'[^A-Za-z0-9]+', '_', value).strip('_').lower()
    return value or 'pista'


def sha256_file(path: Path | str) -> str:
    h = hashlib.sha256()
    with Path(path).open('rb') as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b''):
            h.update(chunk)
    return h.hexdigest().upper()


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest().upper()


def write_json(path: Path | str, data: Any, *, overwrite: bool = True) -> Path:
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    if p.exists() and not overwrite:
        raise FileExistsError(f'La salida ya existe y no se permite sobrescribir: {p}')
    tmp = p.with_name(p.name + '.tmp')
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2, sort_keys=True) + '\n', encoding='utf-8')
    # v12 (30/11): AC (app rg_cam_views) releva el trigger mientras se escribe y el
    # os.replace choca con WinError 5/32 (tumbo la corrida 113840). Reintento corto.
    for intento in range(6):
        try:
            os.replace(tmp, p)
            break
        except PermissionError:
            if intento == 5:
                raise
            time.sleep(0.4)
    return p


def read_json(path: Path | str) -> Any:
    return json.loads(Path(path).read_text(encoding='utf-8'))


def read_text(path: Path | str) -> str:
    raw = Path(path).read_bytes()
    for enc in ('utf-8-sig', 'utf-8', 'cp1252'):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode('utf-8', errors='replace')


def write_text(path: Path | str, text: str, *, overwrite: bool = True) -> Path:
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    if p.exists() and not overwrite:
        raise FileExistsError(f'La salida ya existe y no se permite sobrescribir: {p}')
    p.write_text(text, encoding='utf-8', newline='\n')
    return p


def new_run_dir(name: str, prefix: str = 'run') -> Path:
    d = RUNS / f'{prefix}_{stamp()}_{slug(name)}'
    d.mkdir(parents=True, exist_ok=False)
    return d


def copy2(src: Path | str, dst: Path | str, *, overwrite: bool = False) -> Path:
    s, d = Path(src), Path(dst)
    d.parent.mkdir(parents=True, exist_ok=True)
    if d.exists() and not overwrite:
        raise FileExistsError(f'No se permite sobrescribir: {d}')
    shutil.copy2(s, d)
    return d


def parse_ini(path: Path | str) -> dict[str, dict[str, str]]:
    out: dict[str, dict[str, str]] = {}
    section = ''
    for line in read_text(path).splitlines():
        s = line.strip()
        if not s or s.startswith((';', '#')):
            continue
        if s.startswith('[') and s.endswith(']'):
            section = s[1:-1].strip()
            out.setdefault(section, {})
            continue
        if '=' in s and section:
            k, v = s.split('=', 1)
            out.setdefault(section, {})[k.strip()] = v.strip()
    return out


def ini_set(data: bytes, section: str, key: str, value: str) -> bytes:
    """Reemplaza ``key`` dentro de ``section`` conservando los saltos de línea."""
    text = data.decode('utf-8', errors='replace')
    lines = text.splitlines(keepends=True)
    inside = False
    found = False
    out: list[str] = []
    for line in lines:
        s = line.strip()
        if s.startswith('[') and s.endswith(']'):
            inside = s[1:-1].strip().upper() == section.upper()
            out.append(line)
            continue
        if inside and '=' in s and s.split('=', 1)[0].strip().upper() == key.upper():
            eol = '\r\n' if line.endswith('\r\n') else ('\n' if line.endswith('\n') else '')
            out.append(f'{key}={value}{eol}')
            found = True
        else:
            out.append(line)
    if not found:
        raise ValueError(f'No se encontró {section}.{key}')
    return ''.join(out).encode('utf-8')


def ini_get(data: bytes, section: str, key: str, default: str | None = None) -> str | None:
    text = data.decode('utf-8', errors='replace')
    inside = False
    for line in text.splitlines():
        s = line.strip()
        if s.startswith('[') and s.endswith(']'):
            inside = s[1:-1].strip().upper() == section.upper()
        elif inside and '=' in s:
            k, v = s.split('=', 1)
            if k.strip().upper() == key.upper():
                return v.strip()
    return default


def ensure_ini_section(data: bytes, section: str) -> bytes:
    text = data.decode('utf-8', errors='replace')
    if re.search(rf'(?im)^\[{re.escape(section)}\]\s*$', text):
        return text.encode('utf-8')
    if not text.endswith('\n'):
        text += '\n'
    text += f'\n[{section}]\n'
    return text.encode('utf-8')


def ini_set_or_add(data: bytes, section: str, key: str, value: str) -> bytes:
    """Como ``ini_set``, pero agrega la clave si no existe (crea la sección si falta).

    ``ini_set`` solo reemplaza claves existentes y aborta si faltan; para apps
    efímeras (p. ej. ``RG_CAM_CLOSEUP``) la sección puede no existir todavía.
    """
    if ini_get(data, section, key) is not None:
        return ini_set(data, section, key, value)
    data = ensure_ini_section(data, section)
    text = data.decode('utf-8', errors='replace')
    out: list[str] = []
    for line in text.splitlines(keepends=True):
        out.append(line)
        s = line.strip()
        if s.startswith('[') and s.endswith(']') and s[1:-1].strip().upper() == section.upper():
            eol = '\r\n' if line.endswith('\r\n') else '\n'
            out.append(f'{key}={value}{eol}')
    return ''.join(out).encode('utf-8')


def find_duplicate_paths(paths: Iterable[Path]) -> list[Path]:
    seen: set[str] = set()
    dup = []
    for p in paths:
        key = str(p.resolve()).lower()
        if key in seen:
            dup.append(p)
        seen.add(key)
    return dup


class PipelineError(RuntimeError):
    pass
