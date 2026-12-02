"""C1/C3 — sesión de AC controlada por el pipeline, con lock propio.

Antes de lanzar ``acs.exe`` se exige que no exista ``AC_EN_USO.lock`` y se
toma el lock con owner ``pipeline-run``. El cierre y la liberación son
idempotentes y solo afectan al proceso que este módulo inició.
"""
from __future__ import annotations

import os
import subprocess
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

from .ac_lock import ACLockError, acquire, release, require_ac_free
from .common import PipelineError, write_json

DEFAULT_AC = Path(r'D:\steam\steamapps\common\assettocorsa')
OWNER = 'pipeline-run'


class ACSession:
    def __init__(self, *, profile_home: Path, ac_root: Path = DEFAULT_AC,
                 run_dir: Path | None = None, wait_seconds: float = 2.0):
        self.profile_home = Path(profile_home)
        self.ac_root = Path(ac_root)
        self.run_dir = Path(run_dir) if run_dir is not None else None
        self.wait_seconds = wait_seconds
        self.pid: int | None = None
        self.proc: subprocess.Popen | None = None
        self.locked = False

    def start(self) -> dict:
        require_ac_free('ac_session.start')
        exe = self.ac_root / 'acs.exe'
        if not exe.is_file():
            raise PipelineError(f'No existe acs.exe: {exe}')
        if not self.profile_home.is_dir():
            raise PipelineError(f'No existe el USERPROFILE aislado: {self.profile_home}')
        acquire(OWNER, 'Tarea C: prueba/capturas automáticas')
        self.locked = True
        env = os.environ.copy()
        env['USERPROFILE'] = str(self.profile_home)
        self.proc = subprocess.Popen([str(exe)], cwd=str(self.ac_root), env=env,
                                     stdin=subprocess.DEVNULL,
                                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.pid = self.proc.pid
        time.sleep(self.wait_seconds)
        info = {'pid': self.pid, 'exe': str(exe), 'userprofile': str(self.profile_home),
                'owner': OWNER}
        if self.run_dir is not None:
            write_json(self.run_dir / 'ac_session.json', info)
        return info

    def close(self) -> dict:
        result = {'pid': self.pid, 'terminated': False, 'lock_released': False,
                  'orphans_killed': []}
        if self.proc is not None and self.proc.poll() is None:
            subprocess.run(['taskkill', '/PID', str(self.pid), '/T', '/F'],
                           capture_output=True, text=True)
            try:
                self.proc.wait(timeout=15)
            except subprocess.TimeoutExpired:
                pass
            result['terminated'] = self.proc.poll() is not None
        else:
            # El launcher puede morir (0xC0000005) y dejar el proceso de juego
            # hijo vivo. Con el lock tomado, solo matamos ventanas cuyo ejecutable
            # esté dentro de este AC root; nunca una app ajena.
            try:
                from .win32_window import find_ac_windows
                ac_root_resolved = self.ac_root.resolve()
                for win in find_ac_windows(('acs.exe', 'assettocorsa.exe')):
                    try:
                        if not Path(win.process_path).resolve().is_relative_to(ac_root_resolved):
                            continue
                        subprocess.run(['taskkill', '/PID', str(win.pid), '/T', '/F'],
                                       capture_output=True, text=True)
                        result['orphans_killed'].append({'pid': win.pid,
                                                         'path': win.process_path})
                    except Exception:
                        continue
                time.sleep(1.0)
            except Exception:
                pass
        if self.locked:
            try:
                release(OWNER)
                result['lock_released'] = True
            except ACLockError:
                result['lock_released'] = False
            self.locked = False
        if self.run_dir is not None:
            write_json(self.run_dir / 'ac_session_close.json', result)
        return result


@contextmanager
def ac_session(*, profile_home: Path, ac_root: Path = DEFAULT_AC,
               run_dir: Path | None = None) -> Iterator[ACSession]:
    session = ACSession(profile_home=profile_home, ac_root=ac_root, run_dir=run_dir)
    try:
        session.start()
        yield session
    finally:
        session.close()
