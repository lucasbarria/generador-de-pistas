"""C1 · instalación en carpeta nueva de AC (nunca sobrescribe)."""
from __future__ import annotations

import shutil
import zipfile
from pathlib import Path

from .common import PipelineError, sha256_file

DEFAULT_TRACKS = Path(r'D:\steam\steamapps\common\assettocorsa\content\tracks')


def install_zip(zip_path: Path | str, track: str, *, tracks_root: Path = DEFAULT_TRACKS,
                run_dir: Path | None = None) -> dict:
    src, dest = Path(zip_path), Path(tracks_root) / track
    if not src.is_file():
        raise PipelineError(f'No existe el ZIP: {src}')
    if dest.exists():
        raise PipelineError(f'La pista ya existe y no se sobrescribe: {dest}')
    prefix = f'content/tracks/{track}/'
    with zipfile.ZipFile(src) as z:
        names = z.namelist()
        if not any(n.startswith(prefix) for n in names):
            raise PipelineError(f'El ZIP no contiene {prefix}')
        dest.parent.mkdir(parents=True, exist_ok=True)
        staging = Path(str(dest) + f'.pipeline_tmp_{sha256_file(src)[:8]}')
        if staging.exists():
            raise PipelineError(f'Staging ya existente, no se sobrescribe: {staging}')
        try:
            z.extractall(staging)
            # Solo se mueve si el destino sigue sin existir (otro proceso pudo crearla).
            if dest.exists():
                raise PipelineError(f'La pista apareció durante la instalación: {dest}')
            (staging / 'content' / 'tracks' / track).rename(dest)
        finally:
            if staging.exists():
                shutil.rmtree(staging, ignore_errors=True)
    result = {'zip': str(src), 'zip_sha256': sha256_file(src),
              'track': track, 'installed': str(dest), 'overwrote': False}
    if run_dir is not None:
        from .common import write_json
        write_json(Path(run_dir) / 'instalacion.json', result)
    return result
