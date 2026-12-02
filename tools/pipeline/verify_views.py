"""Verifica sin abrir AC que las tres vistas son distintas en una corrida.

Uso::

    python -m tools.pipeline.verify_views --run-dir <directorio_de_corrida>
    python -m tools.pipeline.verify_views --run-dir <v10> --legacy

El modo ``--legacy`` mapea los nombres de la corrida v10 para demostrar que la
compuerta nueva la rechazaría (tiempos distintos y ahash base↔cordón=10).
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .common import read_json
from .gates import check_view_diversity, DEFAULT_MIN_VIEW_HAMMING

LEGACY_FILES = {
    'base': 'sector_02_pos3076.png',
    'window': 'lateral_sector_06_pos0909.png',
    'curb': 'primer_plano_sector_02_pos3076.png',
}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description='Verificación C4 de las tres vistas (sin AC)')
    ap.add_argument('--run-dir', type=Path, required=True)
    ap.add_argument('--min-hamming', type=int, default=DEFAULT_MIN_VIEW_HAMMING)
    ap.add_argument('--legacy', action='store_true',
                    help='mapea los nombres de la corrida v10 para diagnóstico')
    ns = ap.parse_args(argv)
    captures_file = ns.run_dir / 'capturas' / 'capturas.json'
    if not captures_file.is_file():
        print(f'No existe {captures_file}', file=sys.stderr)
        return 2
    data = read_json(captures_file)
    records = list(data.get('captures', []))
    # En corridas viejas el closeup y las poses viven en listas separadas.
    for key in ('closeups', 'reference_poses'):
        records.extend(data.get(key, []))
    if ns.legacy:
        by_name = {Path(r.get('png', '')).name: r for r in records}
        records = []
        for view, name in LEGACY_FILES.items():
            if name not in by_name:
                print(f'Falta la captura legacy {name}', file=sys.stderr)
                return 2
            rec = dict(by_name[name])
            rec['replay'] = dict(rec.get('replay') or {})
            rec['replay']['view'] = view
            records.append(rec)
    result = check_view_diversity({'captures': records}, min_hamming=ns.min_hamming)
    print(json.dumps({'status': 'PASS' if result['ok'] else 'FAIL',
                      'detail': result['detail'], 'pairwise': result['pairwise']},
                     ensure_ascii=False, indent=2))
    return 0 if result['ok'] else 2


if __name__ == '__main__':
    raise SystemExit(main())
