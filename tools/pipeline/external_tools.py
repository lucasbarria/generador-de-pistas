"""C5 — adaptadores para texturas y RBR sin tocar sus zonas de escritura.

Los módulos de texturas y RBR son de otros agentes. Acá solo se invocan como
comandos, con entradas/salidas nuevas, y se registra SKIP si todavía no exponen
la interfaz acordada. Nunca se escribe en ``tools/texturas`` ni en ``tools/rbr``.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

from .common import PipelineError, ROOT, write_json

TEXTURE_MANIFEST = ROOT / 'tools' / 'texturas' / 'pipeline_command.json'
RBR_CONFIG = ROOT / 'tools' / 'rbr_config.txt'


def run_textures(output_dir: Path, *, photos: Path | None = None,
                 manifest: Path = TEXTURE_MANIFEST, run_dir: Path | None = None) -> dict:
    """Llama al comando que exponga el agente de texturas, si ya existe."""
    out = Path(output_dir)
    if out.exists():
        raise PipelineError(f'La salida de texturas ya existe: {out}')
    if not Path(manifest).is_file():
        return {'status': 'SKIP', 'reason': f'falta {manifest}; el agente de texturas aún no expone comando',
                'output': str(out)}
    spec = json.loads(Path(manifest).read_text(encoding='utf-8'))
    argv = spec.get('command') or spec.get('argv')
    if not isinstance(argv, list) or not argv:
        raise PipelineError(f'Manifiesto de texturas sin command/argv: {manifest}')
    out.parent.mkdir(parents=True, exist_ok=True)
    cmd = [str(x).replace('{output}', str(out)).replace('{photos}', str(photos or '')) for x in argv]
    cp = subprocess.run(cmd, cwd=str(ROOT), capture_output=True, text=True,
                        encoding='utf-8', errors='replace')
    result = {'status': 'PASS' if cp.returncode == 0 else 'FAIL', 'command': cmd,
              'returncode': cp.returncode, 'stdout_tail': cp.stdout[-2000:],
              'stderr_tail': cp.stderr[-2000:], 'output': str(out)}
    if run_dir is not None:
        write_json(Path(run_dir) / 'texturas.json', result)
    if cp.returncode != 0:
        raise PipelineError('Comando de texturas falló: ' + (cp.stderr[-500:] or cp.stdout[-500:]))
    return result


def _read_config() -> dict:
    if not RBR_CONFIG.is_file():
        return {}
    out = {}
    for line in RBR_CONFIG.read_text(encoding='utf-8', errors='replace').splitlines():
        if '=' in line:
            k, v = line.split('=', 1)
            out[k.strip()] = v.strip()
    return out


def find_blender45() -> Path | None:
    cfg = _read_config().get('BLENDER')
    candidates = [Path(cfg)] if cfg else []
    bases = [Path(os.environ.get('ProgramFiles', r'C:\Program Files')) / 'Blender Foundation',
             ROOT / 'tools' / 'blender-4.5', Path.home() / 'Downloads', Path.home() / 'Desktop']
    for base in bases:
        if not base.exists():
            continue
        candidates += [base / 'blender.exe'] if (base / 'blender.exe').is_file() else []
        candidates += list(base.glob('blender-4.5*/blender.exe'))
        candidates += list(base.glob('blender-4.5*/blender-4.5*/blender.exe'))
    for p in candidates:
        if p.is_file() and p.name == 'blender.exe':
            return p
    return None


def find_free_stage(maps: Path, start: int = 7001) -> int:
    maps = Path(maps)
    if not maps.is_dir():
        raise PipelineError(f'No existe Maps de RBR: {maps}')
    used = set()
    for p in maps.iterdir():
        if p.is_dir():
            head = p.name.split('-', 1)[0]
            if head.isdigit():
                used.add(int(head))
    n = start
    while n in used or (maps / str(n)).exists():
        n += 1
    return n


def build_rbr(package_dir: Path, *, maps: Path | None = None, stage_id: int | None = None,
              blender: Path | None = None, addon: Path | None = None,
              run_dir: Path | None = None) -> dict:
    """Ejecuta el flujo RBR existente: chequeo previo + Blender 4.5 en background."""
    pkg = Path(package_dir)
    if not pkg.is_dir():
        raise PipelineError(f'No existe el paquete RBR: {pkg}')
    cfg = _read_config()
    maps = Path(maps) if maps is not None else Path(cfg.get('RBR_MAPS', '')) if cfg.get('RBR_MAPS') else None
    blender = Path(blender) if blender is not None else find_blender45()
    addon = Path(addon) if addon is not None else (Path(cfg['ADDON']) if cfg.get('ADDON') else None)
    if maps is None or not maps.is_dir():
        raise PipelineError('Falta la carpeta Maps de RBR (--maps o tools/rbr_config.txt)')
    if blender is None or not blender.is_file():
        raise PipelineError('No se encontró Blender 4.5 (--blender o tools/rbr_config.txt)')
    stage = int(stage_id) if stage_id is not None else find_free_stage(maps)
    maps / str(stage)  # solo cálculo; no se crea nada hasta que lo haga Blender

    pre = subprocess.run([sys.executable,
                          str(ROOT / 'tools' / 'rbr' / 'chequeo_previo.py'), str(pkg)],
                         cwd=str(ROOT), capture_output=True, text=True, encoding='utf-8', errors='replace')
    if pre.returncode != 0:
        raise PipelineError('chequeo_previo de RBR falló: ' + (pre.stderr[-800:] or pre.stdout[-800:]))
    cmd = [str(blender), '--background', '--python',
           str(ROOT / 'tools' / 'rbr' / 'rbr_construir.py'),
           '--', '--datos', str(pkg / 'rbr_datos.json'), '--maps', str(maps), '--id', str(stage)]
    if addon is not None and addon.is_file():
        cmd += ['--addon', str(addon)]
    cp = subprocess.run(cmd, cwd=str(ROOT), capture_output=True, text=True,
                        encoding='utf-8', errors='replace')
    result = {'status': 'PASS' if cp.returncode == 0 else 'FAIL', 'stage_id': stage,
              'blender': str(blender), 'maps': str(maps), 'command': cmd,
              'returncode': cp.returncode, 'stdout_tail': cp.stdout[-2000:],
              'stderr_tail': cp.stderr[-2000:]}
    if run_dir is not None:
        write_json(Path(run_dir) / 'rbr.json', result)
    if cp.returncode != 0:
        raise PipelineError('Blender/RBR falló: ' + (cp.stderr[-800:] or cp.stdout[-800:]))
    return result
