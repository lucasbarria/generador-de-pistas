"""C4 — compuertas automáticas de aprobación (PASS/FAIL por criterio)."""
from __future__ import annotations

from pathlib import Path

from .common import PipelineError, write_json
from .image_audit import hamming
from .performance import fps_regression

EXPECTED_CAPTURES = 9  # 7 sectores + 2 vistas verificadas
VIEW_ORDER = ('base', 'window', 'curb')
VIEW_LABELS = {'base': 'F5/base', 'window': 'ventanilla', 'curb': 'ras_del_cordon'}
DEFAULT_MIN_VIEW_HAMMING = 16
VIEW_MAX_POSITION_ERROR_M = 0.30
VIEW_MIN_DIRECTION_COS = 0.98


def check_view_diversity(captures: dict | None, *, min_hamming: int = DEFAULT_MIN_VIEW_HAMMING) -> dict:
    """Compara ahash de las tres vistas tomadas en el MISMO instante de replay.

    Falla si falta alguna vista, si el app no confirmó la cámara real, si los
    tiempos de replay no coinciden o si dos encuadres tienen un ahash demasiado
    parecido. El valor por defecto es 16 bits sobre 256 (6,25 %).
    """
    items = (captures or {}).get('captures', [])
    by_view: dict[str, dict] = {}
    for rec in items:
        view = (rec.get('replay') or {}).get('view')
        if view in VIEW_ORDER and view not in by_view:
            by_view[view] = rec
    missing = [v for v in VIEW_ORDER if v not in by_view]
    if missing:
        return {'ok': False, 'detail': 'faltan vistas: ' + ', '.join(VIEW_LABELS[v] for v in missing),
                'pairwise': {}}

    times = []
    for v in VIEW_ORDER:
        try:
            times.append(float((by_view[v].get('replay') or {}).get('replay_time_objetivo_s')))
        except (TypeError, ValueError):
            times.append(float('nan'))
    if any(t != t for t in times) or max(times) - min(times) > 1e-6:
        return {'ok': False, 'detail': 'las tres vistas no son del mismo instante de replay: '
                + ', '.join(f'{VIEW_LABELS[v]}={t}' for v, t in zip(VIEW_ORDER, times)),
                'pairwise': {}}

    for v in ('window', 'curb'):
        cc = by_view[v].get('view_camera') or {}
        if not cc.get('ok'):
            return {'ok': False, 'detail': f'{VIEW_LABELS[v]}: cámara no confirmada por el app',
                    'pairwise': {}}
        err, cos = cc.get('position_error_m'), cc.get('direction_cos')
        if err is None or float(err) > VIEW_MAX_POSITION_ERROR_M:
            return {'ok': False, 'detail': f'{VIEW_LABELS[v]}: error de cámara {err} m',
                    'pairwise': {}}
        if cos is None or float(cos) < VIEW_MIN_DIRECTION_COS:
            return {'ok': False, 'detail': f'{VIEW_LABELS[v]}: dirección de cámara {cos}',
                    'pairwise': {}}

    hashes: dict[str, str] = {}
    for v in VIEW_ORDER:
        value = by_view[v].get('audit', {}).get('metrics', {}).get('ahash')
        if not isinstance(value, str) or len(value) < 64:
            return {'ok': False, 'detail': f'{VIEW_LABELS[v]}: falta ahash en la auditoría',
                    'pairwise': {}}
        hashes[v] = value

    pairwise: dict[str, int] = {}
    bad: list[str] = []
    for i, a in enumerate(VIEW_ORDER):
        for b in VIEW_ORDER[i + 1:]:
            key = f'{a}_vs_{b}'
            dist = hamming(hashes[a], hashes[b])
            pairwise[key] = dist
            if dist < min_hamming:
                bad.append(f'{VIEW_LABELS[a]}↔{VIEW_LABELS[b]}={dist}')
    detail = ', '.join(f'{VIEW_LABELS[a]}↔{VIEW_LABELS[b]}={pairwise[f"{a}_vs_{b}"]}'
                       for i, a in enumerate(VIEW_ORDER) for b in VIEW_ORDER[i + 1:])
    if bad:
        return {'ok': False,
                'detail': f'ahash demasiado parecido (umbral {min_hamming}): ' + ', '.join(bad),
                'pairwise': pairwise}
    return {'ok': True, 'detail': f'ahash distintos (umbral {min_hamming}): ' + detail,
            'pairwise': pairwise}


def evaluate(*, tests_ok: bool, geometry_report: dict, personal_race_intact: bool,
             overwrite_free: bool, captures: dict | None,
             perf_current: dict | None = None, perf_base: dict | None = None,
             artifacts_current: dict | None = None, artifacts_base: dict | None = None,
             allow_missing_optional: bool = False, run_dir: Path | None = None,
             require_views: bool = False,
             min_view_hamming: int = DEFAULT_MIN_VIEW_HAMMING) -> dict:
    checks: list[dict] = []

    def add(name: str, ok: bool, detail: str = '') -> None:
        checks.append({'name': name, 'status': 'PASS' if ok else 'FAIL', 'detail': detail})

    add('tests_en_verde', tests_ok)
    add('geometria_identica', bool(geometry_report.get('ok')),
        '; '.join(geometry_report.get('reasons', [])))
    add('race_ini_personal_intacto', personal_race_intact)
    add('nada_sobrescrito', overwrite_free)

    caps_ok = False
    cap_detail = 'sin capturas'
    if captures is not None:
        items = captures.get('captures', [])
        caps_ok = bool(captures.get('ok')) and len(items) == EXPECTED_CAPTURES
        bad = []
        for rec in items:
            if not rec.get('audit', {}).get('ok'):
                bad.append(f"{rec.get('name')}: auditoría")
            if not rec.get('focus', {}).get('ok'):
                bad.append(f"{rec.get('name')}: foco/superposición")
        if bad:
            caps_ok = False
        cap_detail = f'{len(items)}/{EXPECTED_CAPTURES} capturas' + (('; ' + ', '.join(bad)) if bad else '')
    add('capturas_validas', caps_ok, cap_detail)

    if require_views:
        views = check_view_diversity(captures, min_hamming=min_view_hamming)
        add('vistas_tres_distintas', views['ok'], views['detail'])

    perf = fps_regression(perf_current, perf_base)
    if allow_missing_optional and perf['reason'].startswith('faltan métricas'):
        checks.append({'name': 'fps_sin_regresion', 'status': 'SKIP', 'detail': perf['reason']})
    else:
        add('fps_sin_regresion', perf['ok'], perf['reason'])

    art_ok = False
    art_detail = 'sin métricas de artefactos'
    if artifacts_current is not None and artifacts_base is not None:
        # Comparador A/B: la métrica de artefactos es real (fallos por imagen),
        # no un porcentaje de píxeles cambiados por el cambio de textura.
        cur_imgs = artifacts_current.get('images', len(artifacts_current.get('per_image', [])))
        base_imgs = artifacts_base.get('images', len(artifacts_base.get('per_image', [])))
        cur_fails = list(artifacts_current.get('artifact_fails', []))
        base_fails = list(artifacts_base.get('artifact_fails', []))
        art_ok = cur_imgs == EXPECTED_CAPTURES and not cur_fails
        art_detail = (f'artefactos actuales={len(cur_fails)}/{cur_imgs}, '
                      f'base={len(base_fails)}/{base_imgs}; '
                      f'black_cluster_max_px={artifacts_current.get("black_cluster_max_px", 0)}; '
                      f'toast={artifacts_current.get("toast_count", 0)}')
        if cur_fails:
            art_detail += '; ' + '; '.join(cur_fails[:3])
        add('artefactos_no_regresan', art_ok, art_detail)
    elif allow_missing_optional:
        checks.append({'name': 'artefactos_no_regresan', 'status': 'SKIP', 'detail': art_detail})
    else:
        add('artefactos_no_regresan', art_ok, art_detail)

    failed = [c for c in checks if c['status'] == 'FAIL']
    result = {'status': 'FAIL' if failed else 'PASS', 'checks': checks,
              'failed': [c['name'] for c in failed]}
    if run_dir is not None:
        write_json(Path(run_dir) / 'compuertas.json', result)
    if failed:
        raise PipelineError('C4 FAIL: ' + ', '.join(result['failed']))
    return result
