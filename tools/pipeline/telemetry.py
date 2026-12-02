"""Selección de telemetría viva de AC (CSV de ``rg_cal``).

Un CSV válido para capturas debe:
  * tener encabezado ``t,pos,...``;
  * haber recibido filas nuevas hace poco (``t`` y mtime);
  * tener ``pos`` avanzando en los últimos segundos;
  * no estar terminado (``pos`` pegado en 1.0).

Esto evita repetir el error de T6: capturar con un CSV archivado que terminaba
en ``pos=0.9969``.
"""
from __future__ import annotations

import csv
import math
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable

from .common import PipelineError


@dataclass(frozen=True)
class Sample:
    t: float
    pos: float
    kmh: float


@dataclass(frozen=True)
class TelemetryResult:
    path: Path
    samples: tuple[Sample, ...]
    last_t: float
    last_pos: float
    advanced: float
    age_s: float
    mtime_age_s: float
    ok: bool
    reasons: tuple[str, ...]

    @property
    def last_sample(self) -> Sample:
        return self.samples[-1]

    def as_dict(self) -> dict:
        return {'path': str(self.path), 'rows': len(self.samples),
                'last_t': self.last_t, 'last_pos': self.last_pos,
                'advanced': self.advanced, 'age_s': self.age_s,
                'mtime_age_s': self.mtime_age_s, 'ok': self.ok,
                'reasons': list(self.reasons)}


def read_samples(path: Path) -> tuple[Sample, ...]:
    out: list[Sample] = []
    with path.open('r', encoding='utf-8', errors='replace', newline='') as f:
        reader = csv.DictReader(f)
        fields = {k.strip().lower(): k for k in (reader.fieldnames or [])}
        if 't' not in fields or 'pos' not in fields:
            return ()
        for row in reader:
            try:
                t = float(row[fields['t']])
                pos = float(row[fields['pos']])
            except (TypeError, ValueError, KeyError):
                continue
            if not (math.isfinite(t) and math.isfinite(pos)):
                continue
            try:
                kmh = float(row.get(fields.get('kmh', ''), '0') or 0)
            except (TypeError, ValueError):
                kmh = 0.0
            out.append(Sample(t, pos, kmh))
    return tuple(out)


def evaluate(path: Path, *, now: float | None = None, max_age_s: float = 20.0,
             min_rows: int = 20, window_s: float = 3.0,
             min_advance: float = 0.002, max_final_pos: float = 0.995) -> TelemetryResult:
    now = time.time() if now is None else now
    samples = read_samples(path)
    reasons: list[str] = []
    if len(samples) < min_rows:
        return TelemetryResult(path, samples, 0.0, 0.0, 0.0, float('inf'), float('inf'),
                               False, (f'filas={len(samples)} < {min_rows}',))
    last = samples[-1]
    age = max(0.0, now - last.t)
    mtime_age = max(0.0, now - path.stat().st_mtime)
    # Avance dentro de una ventana móvil, para no confundir "posición final
    # alta" con "sesión en curso".
    cutoff = last.t - window_s
    prior = next((s for s in reversed(samples[:-1]) if s.t <= cutoff), samples[0])
    advanced = last.pos - prior.pos
    if age > max_age_s:
        reasons.append(f'CSV viejo: última fila hace {age:.1f}s > {max_age_s:.1f}s')
    if mtime_age > max_age_s:
        reasons.append(f'CSV sin escrituras recientes: mtime hace {mtime_age:.1f}s')
    if advanced < min_advance:
        reasons.append(f'pos no avanza: delta={advanced:.4f} en {window_s}s')
    if last.pos >= max_final_pos:
        reasons.append(f'sesión terminada: pos={last.pos:.4f} >= {max_final_pos}')
    return TelemetryResult(path, samples, last.t, last.pos, advanced, age, mtime_age,
                           not reasons, tuple(reasons))


def select_live(directory: Path | str, *, pattern: str = 'rg_cal_*.csv',
                now: float | None = None, **kwargs) -> TelemetryResult:
    """Devuelve el CSV vivo más reciente; aborta si ninguno sirve."""
    root = Path(directory)
    candidates = sorted(root.glob(pattern), key=lambda p: p.stat().st_mtime, reverse=True)
    if not candidates:
        raise PipelineError(f'No hay CSV de telemetría {pattern} en {root}')
    evaluated = [evaluate(p, now=now, **kwargs) for p in candidates]
    ok = [r for r in evaluated if r.ok]
    if not ok:
        detail = '\n'.join(f'  {r.path.name}: {"; ".join(r.reasons)}' for r in evaluated)
        raise PipelineError(f'Ningún CSV de telemetría corresponde a la sesión en curso:\n{detail}')
    return ok[0]


def find_pos_window(result: TelemetryResult, expected: float, tolerance: float,
                    *, window_s: float = 2.0) -> Sample | None:
    """Busca una muestra reciente cuya ``pos`` esté dentro de la tolerancia."""
    target_t = result.last_t - window_s
    for sample in reversed(result.samples):
        if sample.t < target_t:
            break
        if abs(sample.pos - expected) <= tolerance:
            return sample
    return None
