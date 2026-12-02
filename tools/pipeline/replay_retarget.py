"""C2(a) — reasignar un ``.acreplay`` a otra pista sin tocar el original.

El replay de AC guarda el nombre de la pista dos veces:
  * como string con prefijo ``int32`` de longitud cerca del inicio;
  * dentro del ``race.ini`` embebido (``TRACK=...``).

Se reescriben **ambas** en una copia nueva. El original se verifica por SHA
antes y después. Solo se permite si ambos nistas tienen el mismo largo, para
no corromper los offsets binarios.
"""
from __future__ import annotations

import struct
from dataclasses import dataclass
from pathlib import Path

from .common import PipelineError, sha256_file, write_json


@dataclass(frozen=True)
class RetargetResult:
    source: Path
    destination: Path
    manifest: Path
    source_sha_before: str
    source_sha_after: str
    destination_sha: str
    occurrences: tuple[int, ...]
    old_track: str
    new_track: str

    def as_dict(self) -> dict:
        return {'source': str(self.source), 'destination': str(self.destination),
                'manifest': str(self.manifest), 'source_sha256_before': self.source_sha_before,
                'source_sha256_after': self.source_sha_after,
                'source_intact': self.source_sha_before == self.source_sha_after,
                'destination_sha256': self.destination_sha,
                'offsets_rewritten': list(self.occurrences),
                'old_track': self.old_track, 'new_track': self.new_track}


def retarget_replay(source: Path | str, destination: Path | str, *,
                    old_track: str, new_track: str, run_dir: Path | None = None) -> RetargetResult:
    src, dst = Path(source), Path(destination)
    if not src.is_file():
        raise PipelineError(f'No existe el replay original: {src}')
    if src.resolve() == dst.resolve():
        raise PipelineError('El destino debe ser una copia, nunca el original')
    if dst.exists():
        raise PipelineError(f'No se sobrescribe la salida existente: {dst}')
    old, new = old_track.encode('ascii'), new_track.encode('ascii')
    if len(old) != len(new):
        raise PipelineError(f'El nuevo nombre debe tener el mismo largo ({len(old)} bytes): '
                            f'{old_track!r} -> {new_track!r}')

    before = sha256_file(src)
    data = src.read_bytes()
    offsets: list[int] = []
    pos = 0
    while True:
        pos = data.find(old, pos)
        if pos < 0:
            break
        offsets.append(pos)
        pos += len(old)
    if not offsets:
        raise PipelineError(f'El replay no contiene {old_track!r}: no se reescribe nada')

    prefixed = 0
    for off in offsets:
        if off >= 4 and struct.unpack_from('<i', data, off - 4)[0] == len(old):
            prefixed += 1
    if prefixed < 1:
        raise PipelineError('No se encontró el nombre con prefijo de longitud; formato desconocido')
    embedded = sum(1 for off in offsets if data[max(0, off - 6):off].endswith(b'TRACK='))
    if embedded < 1:
        raise PipelineError('No se encontró TRACK= en el race.ini embebido; formato desconocido')

    out = bytearray(data)
    for off in offsets:
        out[off:off + len(old)] = new
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_bytes(out)

    after = sha256_file(src)
    if after != before:
        raise PipelineError('El replay original cambió durante la copia')
    result = RetargetResult(src, dst, Path(''), before, after, sha256_file(dst),
                            tuple(offsets), old_track, new_track)
    if run_dir is not None:
        manifest = Path(run_dir) / f'{dst.stem}_retarget.json'
        result = RetargetResult(src, dst, manifest, before, after, sha256_file(dst),
                                tuple(offsets), old_track, new_track)
        write_json(manifest, result.as_dict())
    return result
