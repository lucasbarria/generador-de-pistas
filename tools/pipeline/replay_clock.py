"""Reloj de repetición de AC y tiempos de captura derivados de la CSV original.

Motivo: ``rg_cal`` no hace ``flush()`` por fila y ``iCurrentTime`` (lap timer)
se reinicia en medio de la repetición (v2 ≈ 33.2 s, v3 ≈ 76.7 s). El único
reloj monotónico utilizable es el tiempo transcurrido desde que arrancó la
repetición, calculado desde la CSV original y anclado en la memoria compartida
``acpmf_graphics`` de AC.

Este módulo solo lee memoria compartida y CSV. No envía teclas, no abre AC y
no escribe archivos.
"""
from __future__ import annotations

import ctypes
import csv
import mmap
import time
from dataclasses import dataclass
from pathlib import Path

from .common import PipelineError

AC_OFF, AC_REPLAY, AC_LIVE, AC_PAUSE = 0, 1, 2, 3
STATUS_NAMES = {AC_OFF: 'OFF', AC_REPLAY: 'REPLAY', AC_LIVE: 'LIVE', AC_PAUSE: 'PAUSE'}
SHM_NAME = r'Local\acpmf_graphics'
DEFAULT_SECTOR_POSITIONS = [0.1554, 0.3076, 0.4542, 0.6156, 0.7590, 0.9091, 0.9893]


class SPageFileGraphic(ctypes.Structure):
    """Subconjunto del diseño público de ``sim_info.py`` (pack=4)."""
    _pack_ = 4
    _fields_ = [
        ('packetId', ctypes.c_int32),
        ('status', ctypes.c_int32),
        ('session', ctypes.c_int32),
        ('currentTime', ctypes.c_wchar * 15),
        ('lastTime', ctypes.c_wchar * 15),
        ('bestTime', ctypes.c_wchar * 15),
        ('split', ctypes.c_wchar * 15),
        ('completedLaps', ctypes.c_int32),
        ('position', ctypes.c_int32),
        ('iCurrentTime', ctypes.c_int32),
        ('iLastTime', ctypes.c_int32),
        ('iBestTime', ctypes.c_int32),
        ('sessionTimeLeft', ctypes.c_float),
        ('distanceTraveled', ctypes.c_float),
        ('isInPit', ctypes.c_int32),
        ('currentSectorIndex', ctypes.c_int32),
        ('lastSectorTime', ctypes.c_int32),
        ('numberOfLaps', ctypes.c_int32),
        ('tyreCompound', ctypes.c_wchar * 33),
        ('replayTimeMultiplier', ctypes.c_float),
        ('normalizedCarPosition', ctypes.c_float),
    ]


def read_state() -> dict | None:
    """Devuelve el estado del replay o ``None`` si AC no publica memoria."""
    try:
        size = ctypes.sizeof(SPageFileGraphic)
        with mmap.mmap(0, size, SHM_NAME) as mm:
            g = SPageFileGraphic.from_buffer_copy(mm[:size])
    except (OSError, ValueError):
        return None
    return {
        'packetId': g.packetId,
        'status': g.status,
        'status_name': STATUS_NAMES.get(g.status, '?'),
        'currentTime': g.currentTime,
        'iCurrentTime': g.iCurrentTime,
        'replayTimeMultiplier': g.replayTimeMultiplier,
        'pos': g.normalizedCarPosition,
    }


def read_rows(path: Path | str) -> list[tuple[float, float]]:
    with Path(path).open('r', encoding='utf-8-sig', newline='') as f:
        rows = []
        for row in csv.DictReader(f):
            try:
                rows.append((float(row['t']), float(row['pos'])))
            except (KeyError, TypeError, ValueError):
                continue
    if len(rows) < 2:
        raise PipelineError(f'CSV sin filas útiles: {path}')
    return rows


def targets_from_csv(path: Path | str, positions: list[float],
                     *, reset_threshold: float = 0.05) -> dict:
    """Calcula tiempos de repetición y de vuelta desde una CSV original.

    ``replay_time_s`` es monotónico desde el primer movimiento y es el que se
    usa para disparar. ``lap_time_s`` puede reiniciarse y solo sirve como
    información/validación. ``t_inicio_vuelta_rel`` permite convertir el
    tiempo de repetición en tiempo de la CSV para validar ``pos``.
    """
    rows = read_rows(path)
    t0, p0 = rows[0]
    first = next((t for t, p in rows if abs(p - p0) > 0.0001), None)
    if first is None:
        raise PipelineError(f'CSV sin movimiento inicial: {path}')
    resets = [rows[i][0] for i in range(1, len(rows))
              if rows[i][1] < rows[i - 1][1] - reset_threshold]
    starts = [first] + resets

    def cross(target: float) -> float:
        for i in range(1, len(rows)):
            ta, pa = rows[i - 1]
            tb, pb = rows[i]
            if ta >= first and pa <= target <= pb and pb != pa:
                return ta + (target - pa) * (tb - ta) / (pb - pa)
        raise PipelineError(f'No se encontró pos={target} en {path}')

    sectors = []
    for idx, target in enumerate(positions, 1):
        t_cross = cross(target)
        seg = max(j for j, start in enumerate(starts) if start <= t_cross)
        sectors.append({'sector': idx, 'pos': target,
                        'replay_time_s': round(t_cross - first, 3),
                        'lap_time_s': round(t_cross - starts[seg], 3),
                        'segment_offset_s': round(starts[seg] - first, 3),
                        'segmento': seg})
    return {
        'csv': str(path),
        't_inicio_vuelta_rel': round(first - t0, 3),
        'pos_inicial': p0,
        'reinicios_pos_rel': [round(r - t0, 3) for r in resets],
        'sectores': sectors,
        'replay_time_s': [s['replay_time_s'] for s in sectors],
        'lap_time_s': [s['lap_time_s'] for s in sectors],
        'segment_offset_s': [s['segment_offset_s'] for s in sectors],
    }


def pos_at_time(rows: list[tuple[float, float]], t_start: float,
                replay_time_s: float) -> float | None:
    """Interpola la posición de la CSV original para un tiempo de repetición."""
    objetivo = t_start + replay_time_s
    for i in range(1, len(rows)):
        ta, pa = rows[i - 1]
        tb, pb = rows[i]
        if ta <= objetivo <= tb and tb != ta:
            return pa + (pb - pa) * (objetivo - ta) / (tb - ta)
    return None


def load_targets(path: Path | str, version: str | None = None) -> dict:
    """Lee un ``replay_targets_reset_aware.json`` sin modificarlo."""
    import json
    data = json.loads(Path(path).read_text(encoding='utf-8'))
    if 'versiones' in data:
        if version is None:
            raise PipelineError('El JSON tiene varias versiones; falta --version')
        try:
            return data['versiones'][version]
        except KeyError as e:
            raise PipelineError(f'Versión {version!r} no está en {path}') from e
    return data


@dataclass
class ReplayClock:
    """Ancla ``iCurrentTime`` a ``time.monotonic`` y descuenta las pausas."""

    t_anchor: float = 0.0
    clock_anchor_s: float = 0.0
    paused_total_s: float = 0.0
    anchored: bool = False

    def anchor(self, replay_time_s: float, *, monotonic_t: float | None = None) -> None:
        self.t_anchor = time.monotonic() if monotonic_t is None else monotonic_t
        self.clock_anchor_s = float(replay_time_s)
        self.paused_total_s = 0.0
        self.anchored = True

    def replay_time_at(self, *, monotonic_t: float | None = None) -> float:
        if not self.anchored:
            raise PipelineError('El reloj de repetición todavía no se ancló')
        now = time.monotonic() if monotonic_t is None else monotonic_t
        return self.clock_anchor_s + (now - self.t_anchor) - self.paused_total_s

    def wall_target(self, replay_time_s: float, *, lead_s: float = 0.25) -> float:
        if not self.anchored:
            raise PipelineError('El reloj de repetición todavía no se ancló')
        return (self.t_anchor + (float(replay_time_s) - self.clock_anchor_s)
                - lead_s + self.paused_total_s)

    def add_pause(self, started_at: float, *, monotonic_t: float | None = None) -> None:
        now = time.monotonic() if monotonic_t is None else monotonic_t
        self.paused_total_s += max(0.0, now - started_at)
