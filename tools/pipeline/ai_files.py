"""C2(b) — generación de ``pit_lane.ai`` y ``data/ai_hints.ini``.

El ``fast_lane.ai`` instalado tiene esta estructura verificada::

    int32 version = 7
    int32 count
    count * (int_index + float x,y,z)        # 16 B
    count * (float x,y,z,float)              # 16 B
    count * (float x,y,z,float)              # 16 B
    count * (float x,y,z,float)              # 16 B
    count * (float x,y,z,float)              # 16 B
    count * (float x,y,z)                    # 12 B
    16 B de cola

La ``pit_lane.ai`` que genera este módulo es un **fallback**: un prefijo de la
línea rápida cerca de salida/meta. Sirve para que AC encuentre el archivo y
pueda spawnar IA, pero **no sustituye una pit lane grabada con el app de AI**.
Queda registrado en el manifest para no presentarlo como algo que no es.
"""
from __future__ import annotations

import struct
from dataclasses import dataclass
from pathlib import Path

from .common import PipelineError, copy2, sha256_file, write_json, write_text

STRIDES = (16, 16, 16, 16, 16, 12)
TAIL_BYTES = 16
HEADER_BYTES = 8
DEFAULT_HINTS = (
    ('HINT_0', 0.02, 0.08, 0.85),
    ('HINT_1', 0.35, 0.45, 0.90),
    ('HINT_2', 0.70, 0.78, 0.90),
)


@dataclass(frozen=True)
class AIData:
    version: int
    arrays: tuple[bytes, ...]

    @property
    def count(self) -> int:
        return len(self.arrays[0]) // STRIDES[0]

    def to_bytes(self) -> bytes:
        out = bytearray(struct.pack('<ii', self.version, self.count))
        for arr in self.arrays:
            out.extend(arr)
        out.extend(b'\x00' * TAIL_BYTES)
        return bytes(out)


def parse_ai(path: Path | str) -> AIData:
    raw = Path(path).read_bytes()
    if len(raw) < HEADER_BYTES + TAIL_BYTES:
        raise PipelineError(f'AI demasiado corto: {path}')
    version, count = struct.unpack_from('<ii', raw, 0)
    if count <= 0:
        raise PipelineError(f'AI con count inválido ({count}): {path}')
    expected = HEADER_BYTES + count * sum(STRIDES) + TAIL_BYTES
    if len(raw) != expected:
        raise PipelineError(f'Tamaño de AI inesperado: {len(raw)} != {expected} ({path})')
    arrays = []
    off = HEADER_BYTES
    for stride in STRIDES:
        size = count * stride
        arrays.append(raw[off:off + size])
        off += size
    return AIData(version, tuple(arrays))


def prefix_ai(data: AIData, count: int) -> AIData:
    if count <= 0 or count > data.count:
        raise PipelineError(f'count fuera de rango: {count} (total {data.count})')
    arrays = tuple(arr[:count * stride] for arr, stride in zip(data.arrays, STRIDES))
    return AIData(data.version, arrays)


def generate_pit_lane(fast_lane: Path | str, destination: Path | str, *,
                      fraction: float = 0.12, min_points: int = 24,
                      max_points: int = 240, run_dir: Path | None = None) -> dict:
    src, dst = Path(fast_lane), Path(destination)
    if not src.is_file():
        raise PipelineError(f'No existe fast_lane.ai: {src}')
    if dst.exists():
        raise PipelineError(f'No se sobrescribe la salida existente: {dst}')
    data = parse_ai(src)
    count = min(max(int(data.count * fraction), min_points), max_points, data.count)
    trimmed = prefix_ai(data, count)
    payload = trimmed.to_bytes()
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_bytes(payload)
    info = {'source': str(src), 'source_sha256': sha256_file(src),
            'destination': str(dst), 'destination_sha256': sha256_file(dst),
            'source_points': data.count, 'pit_points': count,
            'strategy': 'fast_lane_prefix',
            'limitation': 'fallback: no es una pit lane grabada; solo permite que AC encuentre el archivo'}
    if run_dir is not None:
        write_json(Path(run_dir) / 'pit_lane_manifest.json', info)
    return info


def generate_ai_hints(destination: Path | str, *, hints=DEFAULT_HINTS,
                      run_dir: Path | None = None) -> dict:
    dst = Path(destination)
    if dst.exists():
        raise PipelineError(f'No se sobrescribe la salida existente: {dst}')
    lines = ['; Generado por tools/pipeline/ai_files.py (valores conservadores).',
             '; START/END son fracciones de la vuelta sobre fast_lane.ai.', '']
    for name, start, end, value in hints:
        lines += [f'[{name}]', f'START={start:.3f}', f'END={end:.3f}', f'VALUE={value:.3f}', '']
    dst.parent.mkdir(parents=True, exist_ok=True)
    write_text(dst, '\n'.join(lines), overwrite=False)
    info = {'destination': str(dst), 'destination_sha256': sha256_file(dst),
            'hints': [{'section': n, 'start': s, 'end': e, 'value': v} for n, s, e, v in hints],
            'limitation': 'valores heurísticos, no medidos en pista'}
    if run_dir is not None:
        write_json(Path(run_dir) / 'ai_hints_manifest.json', info)
    return info


def stage_ai_files(stage_root: Path | str, fast_lane: Path | str, *,
                   run_dir: Path | None = None) -> dict:
    """Deja ``ai/pit_lane.ai`` y ``data/ai_hints.ini`` en un staging nuevo."""
    root = Path(stage_root)
    if root.exists() and any(root.iterdir()):
        raise PipelineError(f'El staging de IA no está vacío: {root}')
    pit = generate_pit_lane(fast_lane, root / 'ai' / 'pit_lane.ai', run_dir=run_dir)
    hints = generate_ai_hints(root / 'data' / 'ai_hints.ini', run_dir=run_dir)
    return {'stage': str(root), 'pit_lane': pit, 'ai_hints': hints}


def install_ai_into_track(stage_root: Path | str, track_dir: Path | str) -> dict:
    """Copia los archivos de IA a una pista instalada, sin sobrescribir nada."""
    root, dest_root = Path(stage_root), Path(track_dir)
    pairs = (('ai/pit_lane.ai', 'ai/pit_lane.ai'),
             ('data/ai_hints.ini', 'data/ai_hints.ini'))
    copied = []
    for src_rel, dst_rel in pairs:
        src, dst = root / src_rel, dest_root / dst_rel
        if not src.is_file():
            raise PipelineError(f'Falta archivo de IA en staging: {src}')
        if dst.exists():
            raise PipelineError(f'La pista ya tiene {dst_rel}; no se sobrescribe')
        copied.append({'source': str(src), 'destination': str(dst),
                       'sha256': sha256_file(src)})
    for item in copied:
        copy2(item['source'], item['destination'])
    return {'track_dir': str(dest_root), 'copied': copied, 'overwrote': False}
