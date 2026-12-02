#!/usr/bin/env python3
"""Mide FPS reales de una pista instalada sin capturas ni interacción.

Uso:
  python -m tools.pipeline.measure_perf --version rio_grande_visual_v3 \
      --replay <acreplay> --salida <perf_base.json> --duracion-s 18

Abre AC solo dentro de la sesión aislada del pipeline, lee acpmf_graphics,
restaura el perfil y deja el JSON medido en --salida. Nunca toca el race.ini
personal ni el foco de Lucas.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

from .ac_lock import ACLockError, require_ac_free
from .ac_session import ac_session
from .common import PipelineError, new_run_dir
from .perf_sampler import FPSSampler
from .race_config import configure_replay_profile
from .session_profile import DEFAULT_PROFILE, restore_profile


def measure(*, version: str, replay: Path, profile: Path, output: Path,
            duration_s: float = 18.0, car: str = 'ks_audi_a1s1') -> dict:
    output = Path(output)
    if output.exists():
        raise PipelineError(f'La salida ya existe, no se sobrescribe: {output}')
    require_ac_free('measure_perf.inicio')
    run_dir = new_run_dir(f'perf_{version}', prefix='run')
    configure_replay_profile(Path(profile), run_dir, track=version, car=car,
                             replay=Path(replay), require_control_sha=True)
    sampler = FPSSampler(run_dir / 'perf_medido.json')
    try:
        with ac_session(profile_home=Path(profile).parent.parent, run_dir=run_dir):
            sampler.start()
            time.sleep(duration_s)
            result = sampler.stop()
    finally:
        restore_profile(Path(profile), run_dir)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n',
                      encoding='utf-8')
    return {'result': result, 'run_dir': str(run_dir), 'output': str(output)}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--version', required=True)
    ap.add_argument('--replay', type=Path, required=True)
    ap.add_argument('--profile', type=Path, default=DEFAULT_PROFILE)
    ap.add_argument('--salida', type=Path, required=True)
    ap.add_argument('--duracion-s', type=float, default=18.0)
    ap.add_argument('--car', default='ks_audi_a1s1')
    args = ap.parse_args(argv)
    try:
        info = measure(version=args.version, replay=args.replay, profile=args.profile,
                       output=args.salida, duration_s=args.duracion_s, car=args.car)
    except (PipelineError, ACLockError) as e:
        print(f'ERROR: {e}', file=sys.stderr)
        return 2
    print(json.dumps(info, ensure_ascii=False))
    return 0 if info['result'].get('ok') else 3


if __name__ == '__main__':
    raise SystemExit(main())
