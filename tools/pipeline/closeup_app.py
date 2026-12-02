"""Instalación efímera del app de CSP que fija los encuadres verificados.

El app se copia a ``apps/python`` solo durante la corrida y se retira al final.
Si ya existe un directorio ajeno, la corrida aborta: nunca se sobrescribe nada.

El app anterior ``rg_cam_closeup`` NO se sobrescribe: queda como copia histórica
en ``_descartados/`` y su fuente original sigue intacta en ``ac_apps/``.
"""
from __future__ import annotations

import shutil
from pathlib import Path

from .common import PipelineError, sha256_file, write_json

APP_NAME = 'rg_cam_views'
APP_SOURCE = Path(__file__).resolve().parent / 'ac_apps' / APP_NAME / f'{APP_NAME}.py'
AC_APPS = Path(r'D:\steam\steamapps\common\assettocorsa\apps\python')
MANIFEST = 'cam_views_app.json'


def install(run_dir: Path) -> dict:
    run_dir = Path(run_dir)
    if not APP_SOURCE.is_file():
        raise PipelineError(f'No existe el app de cámara: {APP_SOURCE}')
    target_dir = AC_APPS / APP_NAME
    target = target_dir / f'{APP_NAME}.py'
    src_hash = sha256_file(APP_SOURCE)
    created = False
    if target.exists():
        existing = sha256_file(target)
        if existing != src_hash:
            raise PipelineError(f'Ya existe {target} con otro contenido; no se sobrescribe')
    else:
        if target_dir.exists() and any(target_dir.iterdir()):
            raise PipelineError(f'Directorio ajeno en {target_dir}; no se sobrescribe')
        target_dir.mkdir(parents=True, exist_ok=True)
        shutil.copy2(APP_SOURCE, target)
        created = True
    info = {'source': str(APP_SOURCE), 'sha256': src_hash, 'target': str(target),
            'created_by_pipeline': created, 'installed': True, 'removed': False,
            'replaces': 'rg_cam_closeup'}
    write_json(run_dir / MANIFEST, info)
    return info


def remove(run_dir: Path) -> dict:
    run_dir = Path(run_dir)
    path = run_dir / MANIFEST
    if not path.is_file():
        # Compatibilidad con corridas viejas: si sólo está el manifiesto anterior,
        # se retira ese app en lugar de dejarlo instalado.
        old = run_dir / 'closeup_app.json'
        if old.is_file():
            path = old
        else:
            return {'removed': False, 'reason': 'sin manifiesto'}
    import json
    info = json.loads(path.read_text(encoding='utf-8'))
    target = Path(info['target'])
    if not info.get('created_by_pipeline'):
        info['removed'] = False
        info['reason'] = 'preexistente; se conserva'
        write_json(path, info)
        return info
    if target.is_file():
        actual = sha256_file(target)
        if actual != info['sha256']:
            info['removed'] = False
            info['reason'] = 'el archivo cambió; se conserva'
            write_json(path, info)
            return info
        target.unlink()
    parent = target.parent
    if parent.is_dir() and not any(parent.iterdir()):
        parent.rmdir()
    info['removed'] = True
    write_json(path, info)
    return info
