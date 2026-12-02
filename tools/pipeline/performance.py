"""C1/C4 — métricas de rendimiento y compuerta de regresión.

AC no escribe FPS en el CSV de ``rg_cal`` ni en un log estable, así que el
pipeline admite un JSON externo (``--perf``) con este formato::

    {"fps_mean": 58.2, "fps_min": 41.0, "load_seconds": 9.3,
     "memory_mb_peak": 4210.0}

Se aceptan alias españoles e ingleses. Si el archivo falta, el gate de C4 lo
marca como FAIL en una corrida real (nunca se inventa un número).
"""
from __future__ import annotations

from pathlib import Path

from .common import PipelineError, read_json

_ALIASES = {
    'fps_mean': ('fps_mean', 'fps_medio', 'fps_promedio', 'fps_avg', 'average_fps', 'fps'),
    'fps_min': ('fps_min', 'fps_minimo', 'min_fps', 'minimum_fps'),
    'load_seconds': ('load_seconds', 'tiempo_carga_s', 'load_time_s', 'load_s'),
    'memory_mb_peak': ('memory_mb_peak', 'memoria_mb_pico', 'peak_memory_mb', 'memory_mb'),
}


def read_perf(path: Path | str | None) -> dict | None:
    if path is None:
        return None
    p = Path(path)
    if not p.is_file():
        raise PipelineError(f'No existe el archivo de rendimiento: {p}')
    raw = read_json(p)
    if not isinstance(raw, dict):
        raise PipelineError(f'JSON de rendimiento inválido: {p}')
    out: dict[str, float] = {}
    for key, names in _ALIASES.items():
        for name in names:
            if name in raw and raw[name] not in (None, ''):
                out[key] = float(raw[name])
                break
    return {'source': str(p), 'metrics': out, 'raw': raw}


def fps_regression(current: dict | None, base: dict | None) -> dict:
    """Calcula regresión de FPS medio y mínimo. Ninguno de los dos puede caer >10 %."""
    result = {'ok': False, 'reason': '', 'current': None, 'base': None,
              'mean_drop_pct': None, 'min_drop_pct': None}
    if current is None or base is None:
        result['reason'] = 'faltan métricas de rendimiento actuales o base'
        return result
    cm, bm = current['metrics'], base['metrics']
    if 'fps_mean' not in cm or 'fps_mean' not in bm:
        result['reason'] = 'falta fps_mean en las métricas actuales o base'
        return result
    if bm['fps_mean'] <= 0:
        result['reason'] = 'fps_mean base debe ser > 0'
        return result
    result['mean_drop_pct'] = round((bm['fps_mean'] - cm['fps_mean']) / bm['fps_mean'] * 100.0, 2)
    if 'fps_min' in cm and 'fps_min' in bm and bm['fps_min'] > 0:
        result['min_drop_pct'] = round((bm['fps_min'] - cm['fps_min']) / bm['fps_min'] * 100.0, 2)
    drops = [d for d in (result['mean_drop_pct'], result['min_drop_pct']) if d is not None]
    result['ok'] = max(drops) <= 10.0
    result['current'] = cm
    result['base'] = bm
    if not result['ok']:
        result['reason'] = 'regresión de FPS mayor al 10 %: ' + ', '.join(f'{d}%' for d in drops)
    return result
