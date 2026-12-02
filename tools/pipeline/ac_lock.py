"""Guardia del lock de Assetto Corsa.

Regla del equipo (Tarea C): mientras exista ``tools/pipeline/AC_EN_USO.lock``
con ``owner=coordinador``, este módulo prohíbe lanzar AC, enviar teclas,
capturar la pantalla o leer ventanas. La comprobación se hace **antes** de
cualquier llamada a Win32.

Uso desde Python::

    from tools.pipeline.ac_lock import require_ac_free
    with require_ac_free('c3.captura') as guard:
        ...   # aquí ya es seguro usar AC

Uso desde línea de comandos::

    python -m tools.pipeline.ac_lock check
    python -m tools.pipeline.ac_lock acquire --owner pipeline-run --reason "..."
    python -m tools.pipeline.ac_lock release --owner pipeline-run

``acquire`` crea el archivo con ``O_CREAT|O_EXCL`` (atómico en Windows) y
``release`` solo lo borra si el ``owner`` coincide. Ninguna orden libera un
lock ajeno.
"""
from __future__ import annotations

import argparse
import contextlib
import os
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Iterator

from .common import LOCK_PATH, local_time_text  # noqa: F401  (re-export para herramientas)

_AC_TOUCHED = False


class ACLockError(RuntimeError):
    """AC está en uso o el lock no se puede manipular con seguridad."""


@dataclass(frozen=True)
class LockInfo:
    path: Path
    owner: str
    since: str
    reason: str
    raw: str

    @classmethod
    def read(cls, path: Path) -> 'LockInfo':
        raw = path.read_text(encoding='utf-8-sig', errors='replace')
        vals: dict[str, str] = {}
        for line in raw.splitlines():
            if '=' in line:
                k, v = line.split('=', 1)
                vals[k.strip().lower()] = v.strip()
        return cls(path, vals.get('owner', '(sin owner)'), vals.get('since', '(sin fecha)'),
                   vals.get('reason', '(sin motivo)'), raw)

    def message(self) -> str:
        return (f'AC_EN_USO.lock presente: owner={self.owner}, since={self.since}\n'
                f'  motivo: {self.reason}\n'
                f'  archivo: {self.path}')


def read_lock(path: Path | None = None) -> LockInfo | None:
    p = Path(path) if path is not None else LOCK_PATH
    if not p.is_file():
        return None
    return LockInfo.read(p)


def require_ac_free(action: str, *, path: Path | None = None) -> LockInfo | None:
    """Aborta con mensaje claro si AC está reservado. No abre ninguna ventana."""
    info = read_lock(path)
    if info is not None:
        raise ACLockError(
            f'ABORTADO [{action}]: no se puede usar Assetto Corsa.\n'
            f'{info.message()}\n'
            '  El coordinador debe borrar tools/pipeline/AC_EN_USO.lock para liberar AC.')
    return None


@contextlib.contextmanager
def guard(action: str, *, path: Path | None = None) -> Iterator[None]:
    """Compuerta usada por todos los comandos que tocan AC."""
    require_ac_free(action, path=path)
    yield


def acquire(owner: str, reason: str, *, path: Path | None = None) -> LockInfo:
    p = Path(path) if path is not None else LOCK_PATH
    p.parent.mkdir(parents=True, exist_ok=True)
    body = f'owner={owner}\nsince={local_time_text()}\nreason={reason}\n'
    try:
        fd = os.open(p, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o666)
    except FileExistsError as e:
        raise ACLockError(f'Ya existe {p}: otro proceso tiene AC reservado') from e
    try:
        os.write(fd, body.encode('utf-8'))
    finally:
        os.close(fd)
    return LockInfo.read(p)


def release(owner: str, *, path: Path | None = None) -> None:
    p = Path(path) if path is not None else LOCK_PATH
    info = read_lock(p)
    if info is None:
        raise ACLockError(f'No hay lock para liberar: {p}')
    if info.owner != owner:
        raise ACLockError(f'El lock pertenece a {info.owner!r}, no a {owner!r}: no se borra')
    p.unlink()


def mark_ac_touched() -> None:
    """Registro interno para los tests: confirma que pasó la compuerta."""
    global _AC_TOUCHED
    _AC_TOUCHED = True


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description='Compuerta del lock de AC')
    sub = ap.add_subparsers(dest='cmd', required=True)
    sub.add_parser('check', help='Aborta con error si AC está en uso')
    a = sub.add_parser('acquire', help='Toma el lock solo si está libre')
    a.add_argument('--owner', required=True)
    a.add_argument('--reason', required=True)
    r = sub.add_parser('release', help='Libera el lock solo si es tuyo')
    r.add_argument('--owner', required=True)
    ns = ap.parse_args(argv)
    try:
        if ns.cmd == 'check':
            info = read_lock()
            if info is None:
                print('AC_LIBRE: no hay lock; se puede usar AC')
            else:
                print('AC_EN_USO: ' + info.message())
                return 2
        elif ns.cmd == 'acquire':
            info = acquire(ns.owner, ns.reason)
            print('LOCK_ADQUIRIDO: ' + info.message())
        elif ns.cmd == 'release':
            release(ns.owner)
            print('LOCK_LIBERADO')
    except ACLockError as e:
        print(str(e), file=sys.stderr)
        return 2
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
