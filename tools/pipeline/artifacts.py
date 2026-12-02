"""C4 — métrica real de artefactos en capturas (negro S2, toast, HUD, costuras).

No mide "cuánto cambió" la imagen (eso es el comparador A/B): mide si hay
artefactos visuales concretos. Una corrida real debe dar cero fallos.
"""
from __future__ import annotations

from pathlib import Path

from .common import PipelineError, write_json
from .image_audit import audit


def measure(capture_dir: Path, *, run_dir: Path | None = None,
            config: Path | None = None) -> dict:
    """Audita todos los PNG de una carpeta de capturas y devuelve un resumen."""
    capture_dir = Path(capture_dir)
    if not capture_dir.is_dir():
        raise PipelineError(f'No existe la carpeta de capturas: {capture_dir}')

    from .image_audit import load_config
    cfg = load_config(config)
    # Los frames rechazados se conservan como evidencia, pero no son capturas válidas.
    images = sorted(p for p in (list(capture_dir.glob('sector_*.png'))
                                + list(capture_dir.glob('lateral_*.png')))
                    if '.rechazado_intento' not in p.name)
    if not images:
        raise PipelineError(f'No hay capturas en {capture_dir}')
    per_image: list[dict] = []
    failed: list[str] = []
    for p in images:
        # OCR ya fue verificado en la captura; aquí se auditan los píxeles.
        v = audit(p, [], cfg=cfg)
        rec = {'name': p.name, 'ok': v['ok'], 'reasons': v['reasons'],
               'black_cluster_area_px': int(v['metrics']['black_cluster_area_px']),
               'toast_dark_ratio': round(float(v['metrics']['toast_dark_ratio']), 4),
               'toast_edge_mean': round(float(v['metrics']['toast_edge_mean']), 5),
               'seam_columns': v['metrics']['seam_columns']}
        per_image.append(rec)
        if not v['ok']:
            failed.append(p.name + ': ' + ', '.join(v['reasons']))
    result = {'source': str(capture_dir), 'images': len(images),
              'artifact_fails': failed, 'per_image': per_image,
              'black_cluster_max_px': max((r['black_cluster_area_px'] for r in per_image), default=0),
              'toast_count': sum(1 for r in per_image if any('toast' in x for x in r['reasons']))}
    if run_dir is not None:
        write_json(Path(run_dir) / 'artefactos.json', result)
    return result
