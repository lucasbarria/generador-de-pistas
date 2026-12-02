"""C1 · orquestador de un comando: proyecto -> pista probada y auditada.

Uso::

    python tools/pipeline/run_pipeline.py --proyecto <json> --version v4 --base v3
    python tools/pipeline/run_pipeline.py --solo-prueba-capturas --version v3 \
        --csv-dir <telemetria> --replay <acreplay>
    python tools/pipeline/run_pipeline.py --offline --version v3   # sin AC/Chrome

Reglas: comprueba el lock **antes** de cualquier uso de AC/Chrome; nunca
sobrescribe; aborta con FAIL si alguna compuerta C4 no pasa; el estado final
siempre queda en ``docs/pipeline/informe_<version>.md`` y en el run directory.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

from .ac_control import restore_minimized_windows
from .ac_lock import ACLockError, require_ac_free
from .ac_session import ac_session
from .ai_files import install_ai_into_track, stage_ai_files
from .artifacts import measure as measure_artifacts
from .capture_ac import capture_run, _parse_positions
from .closeup_app import install as install_closeup_app, remove as remove_closeup_app
from .common import (DOCS, ROOT, PipelineError, new_run_dir, read_json, sha256_file,
                     write_json)
from .export_app import export
from .gates import evaluate
from .install import DEFAULT_TRACKS, install_zip
from .performance import read_perf
from .perf_sampler import FPSSampler
from .race_config import configure_replay_profile, write_ai_profile
from .replay_retarget import retarget_replay
from .report import ab_contact_sheet, contact_sheet, write_report
from .session_profile import DEFAULT_PROFILE, prepare_profile, restore_profile
from .verify_zip import verify

# Posiciones validadas en T6B para el reloj de repetición. El modo legado
# sigue pudiendo recibir otras con --positions.
DEFAULT_POSITIONS = '0.1554,0.3076,0.4542,0.6156,0.7590,0.9091,0.9893'


def _step(steps: list[dict], name: str, status: str, detail='') -> None:
    steps.append({'name': name, 'status': status, 'detail': detail})
    print(f'[{status}] {name}' + (f': {detail}' if detail else ''))


def _run_tests(run_dir: Path) -> bool:
    cp = subprocess.run([sys.executable, '-m', 'unittest', 'discover', '-s', 'tests/pipeline', '-v'],
                        cwd=str(ROOT), capture_output=True, text=True, encoding='utf-8', errors='replace')
    write_json(run_dir / 'tests_pipeline.json', {
        'returncode': cp.returncode, 'stdout_tail': cp.stdout[-6000:],
        'stderr_tail': cp.stderr[-3000:]})
    return cp.returncode == 0


def _compare_captures(before: Path, after: Path, out: Path) -> dict | None:
    if not before.is_dir() or not after.is_dir():
        return None
    if out.exists():
        raise PipelineError(f'La salida del comparador ya existe: {out}')
    cp = subprocess.run([sys.executable, str(ROOT / 'tools' / 'comparador_capturas.py'),
                         '--antes', str(before), '--despues', str(after), '--salida', str(out)],
                        cwd=str(ROOT), capture_output=True, text=True, encoding='utf-8', errors='replace')
    if cp.returncode != 0:
        raise PipelineError('Comparador de capturas falló: ' + (cp.stderr[-800:] or cp.stdout[-800:]))
    return read_json(out / 'resumen.json')


def _artifact_metric(summary: dict | None) -> dict | None:
    return summary


def _finish(run_dir: Path, version: str, status: str, steps: list[dict],
            gates: dict | None, notes: list[str]) -> Path:
    DOCS.mkdir(parents=True, exist_ok=True)
    report = write_report(run_dir, version=version, status=status, steps=steps,
                          gates=gates, notes=notes)
    write_json(run_dir / 'pipeline_result.json', {
        'status': status, 'version': version, 'steps': steps, 'gates': gates,
        'notes': notes, 'report': str(report)})
    return report


def run(args: argparse.Namespace) -> int:
    run_dir = new_run_dir(f'pipeline_{args.version}', prefix='run')
    steps: list[dict] = []
    notes: list[str] = []
    plan = {k: (str(v) if isinstance(v, Path) else v) for k, v in vars(args).items()}
    plan['run_dir'] = str(run_dir)
    write_json(run_dir / 'plan.json', plan)

    tests_ok = _run_tests(run_dir)
    _step(steps, 'tests_pipeline', 'PASS' if tests_ok else 'FAIL',
          'python -m unittest discover -s tests/pipeline')
    if not tests_ok:
        report = _finish(run_dir, args.version, 'FAIL', steps, None,
                         notes + ['Tests en rojo: el pipeline aborta antes de tocar AC o Chrome.'])
        print(f'REPORTE: {report}', file=sys.stderr)
        return 2

    if args.offline:
        _step(steps, 'compuerta_lock', 'SKIP', 'modo offline: no se abre AC ni Chrome')
        _step(steps, 'exportar_instalar', 'SKIP', 'modo offline')
        _step(steps, 'capturas', 'SKIP', 'modo offline')
        note = ('Estado PENDIENTE: el modo offline NO es una corrida real. '
                'Ningún entregable se declara PASS sin corrida real que pase.')
        notes.append(note)
        report = _finish(run_dir, args.version, 'PENDIENTE_REAL', steps, None, notes)
        print(json.dumps({'status': 'PENDIENTE_REAL', 'run_dir': str(run_dir),
                          'report': str(report), 'note': note}, ensure_ascii=False))
        return 0

    # Compuerta dura: con lock no se toca AC, RBR ni Chrome.
    try:
        require_ac_free('run_pipeline.inicio')
    except ACLockError as e:
        _step(steps, 'compuerta_lock', 'FAIL', 'AC_EN_USO.lock presente')
        notes.append(str(e))
        report = _finish(run_dir, args.version, 'ABORTADO_LOCK', steps, None, notes)
        print(str(e) + f'\nREPORTE: {report}', file=sys.stderr)
        return 2
    _step(steps, 'compuerta_lock', 'PASS', 'AC libre; se toma lock propio al lanzar AC')

    profile = Path(args.profile)
    captures_dir: Path | None = None
    geometry: dict = {'ok': False, 'reasons': ['sin verificación de ZIP en esta corrida']}
    perf_current = read_perf(args.perf)
    perf_base = read_perf(args.perf_base)
    artifacts_current = artifacts_base = None
    personal_intact = True
    overwrite_free = True
    gates = None
    verified_views = bool(getattr(args, 'vistas_camara', False) or args.primer_plano)

    try:
        if not args.solo_prueba_capturas:
            exported = export(Path(args.proyecto), output=run_dir / 'export',
                              base_zip=args.base_zip, expected_track=args.version,
                              timeout_ms=args.timeout_ms)
            geometry = exported['verification']
            _step(steps, 'exportar_y_verificar_zip', 'PASS' if geometry['ok'] else 'FAIL',
                  exported['zip'])
            installed = install_zip(exported['zip'], args.version, run_dir=run_dir)
            _step(steps, 'instalar_pista_nueva', 'PASS', installed['installed'])
            if args.fast_lane:
                staged = stage_ai_files(run_dir / 'ai_stage', args.fast_lane, run_dir=run_dir)
                install_ai_into_track(staged['stage'], installed['installed'])
                _step(steps, 'archivos_ia_respaldo', 'PASS', 'pit_lane.ai + ai_hints.ini (fallback)')
            if args.replay:
                source = Path(args.replay)
                dst = run_dir / f'{source.stem}_retarget_{args.version}.acreplay'
                old = args.old_track or source.stem.split('_')[0]
                if old == args.version:
                    replay_file = source
                    _step(steps, 'replay', 'PASS', 'mismo nombre de pista; se usa original en solo lectura')
                else:
                    ret = retarget_replay(source, dst, old_track=old, new_track=args.version,
                                          run_dir=run_dir)
                    replay_file = ret.destination
                    _step(steps, 'replay_reasignado', 'PASS', f"offsets={ret.occurrences}")
                profile_info = configure_replay_profile(profile, run_dir, track=args.version,
                                                        car=args.car, replay=replay_file,
                                                        config_track=getattr(args,'config_track',None))
                _step(steps, 'perfil_replay', 'PASS', 'race.ini aislado; personal intacto')
            else:
                profile_info = write_ai_profile(profile, run_dir, track=args.version,
                                                car=args.car, skin=args.skin,
                                                ai_count=getattr(args,'ai_count',1),
                                                ai_level=getattr(args,'ai_level',100),
                                                laps=getattr(args,'laps',1),
                                                config_track=getattr(args,'config_track',None))
                _step(steps, 'perfil_ia', 'PASS',
                      f"session TYPE=3, CAR_1, AI={getattr(args,'ai_level',100)}, "
                      f"layout={getattr(args,'config_track',None)}")
        else:
            if not args.csv_dir and not (args.replay_targets or args.csv_original):
                raise PipelineError('--solo-prueba-capturas requiere --csv-dir o --replay-targets/--csv-original')
            installed = {'installed': str(Path(DEFAULT_TRACKS) / args.version)}
            if not Path(installed['installed']).is_dir():
                raise PipelineError(f'No existe la pista instalada: {installed["installed"]}')
            _step(steps, 'usar_pista_instalada', 'PASS', installed['installed'])
            if args.track_zip:
                geometry = verify(args.track_zip, expected_track=args.version,
                                  base_zip=args.base_zip, run_dir=run_dir)
                _step(steps, 'verificar_zip', 'PASS' if geometry['ok'] else 'FAIL', str(args.track_zip))
            if args.replay:
                source = Path(args.replay)
                old = args.old_track or source.stem.split('_')[0]
                if old == args.version:
                    replay_file = source
                    _step(steps, 'replay', 'PASS', 'mismo nombre de pista; se usa original en solo lectura')
                else:
                    dst = run_dir / f'{source.stem}_retarget_{args.version}.acreplay'
                    ret = retarget_replay(source, dst, old_track=old, new_track=args.version,
                                          run_dir=run_dir)
                    replay_file = ret.destination
                    _step(steps, 'replay_reasignado', 'PASS',
                          f'{old}->{args.version}; offsets={ret.occurrences}')
                configure_replay_profile(profile, run_dir, track=args.version, car=args.car,
                                         replay=replay_file,
                                         require_control_sha=not args.skip_control_sha,
                                         config_track=getattr(args,'config_track',None))
                if args.weather:
                    # Clima de la sesión de captura (spec §5 INFORME_HORIZONTE_ESTEPA:
                    # nublado fueguino con niebla beige para que el horizonte no tire a
                    # violeta). Solo escribe el race.ini del perfil aislado.
                    from .common import ini_get, ini_set
                    race_ini = profile / 'cfg' / 'race.ini'
                    data = ini_set(race_ini.read_bytes(), 'WEATHER', 'NAME', args.weather)
                    if args.weather_type is not None:
                        data = ini_set(data, 'LIGHTING', '__CM_WEATHER_TYPE', str(args.weather_type))
                    race_ini.write_bytes(data)
                    _step(steps, 'clima_sesion', 'PASS',
                          f'WEATHER NAME={args.weather}' +
                          (f' __CM_WEATHER_TYPE={args.weather_type}' if args.weather_type is not None else ''))
                _step(steps, 'perfil_replay', 'PASS', 'replay configurado en perfil aislado')

        verified_views = bool(args.vistas_camara or args.primer_plano)
        if verified_views:
            closeup = install_closeup_app(run_dir)
            _step(steps, 'app_cameras_verificadas', 'PASS',
                  f"{closeup['target']} (sha256={closeup['sha256'][:12]})")
        prep = prepare_profile(profile, run_dir, camera_mode=args.camera_mode,
                               drivable_mode=args.camera_mode,
                               allow_camera_keys=args.allow_camera_keys,
                               closeup_app=verified_views)
        personal_intact &= bool(prep.get('personal_race_intact', True))
        _step(steps, 'perfil_camara_fija', 'PASS', 'camera/HUD por configuración')

        with ac_session(profile_home=profile.parent.parent, run_dir=run_dir) as session:
            _step(steps, 'lanzar_ac', 'PASS', f'pid={session.pid}, lock owner=pipeline-run')
            sampler = None
            if perf_current is None:
                sampler = FPSSampler(run_dir / 'perf_medido.json')
                sampler.start()
            captures_dir = run_dir / 'capturas'
            telemetry = Path(args.csv_dir) if args.csv_dir else profile / 'out'
            cap = capture_run(
                profile=profile, csv_dir=telemetry,
                positions=_parse_positions(args.positions), output=captures_dir,
                timeout=args.capture_timeout, replay_targets=args.replay_targets,
                csv_original=args.csv_original, version=args.version,
                include_laterals=not args.no_laterales,
                allow_camera_keys=args.allow_camera_keys,
                camera_base_key=args.camera_base_key,
                tol_time_s=args.tol_time_s, lead_s=args.lead_s,
                include_closeup=args.primer_plano,
                include_reference_poses=getattr(args, 'poses_referencia', False),
                include_verified_views=verified_views)
            _step(steps, 'capturas_9_sectores',
                  'PASS' if cap.get('ok') else 'FAIL',
                  f"{str(captures_dir)}; fallos={len(cap.get('failed', []))}")
            if sampler is not None:
                sampled = sampler.stop()
                perf_current = read_perf(run_dir / 'perf_medido.json')
                _step(steps, 'fps_medido_ac', 'PASS' if sampled.get('ok') else 'FAIL',
                      sampled.get('reason') or
                      f"media={sampled.get('fps_mean')}, min={sampled.get('fps_min')}")
        _step(steps, 'cerrar_ac_y_liberar_lock', 'PASS', 'proceso propio terminado')

        sheet = contact_sheet(captures_dir, run_dir / 'hoja_contacto.png')
        _step(steps, 'hoja_contacto', 'PASS', sheet['png'])

        if args.before_captures:
            summary = _compare_captures(Path(args.before_captures), captures_dir,
                                        run_dir / 'comparacion')
            # El gate de artefactos usa detección real (S2/toast/HUD/costuras),
            # no el porcentaje de píxeles cambiados por el cambio de textura.
            artifacts_current = measure_artifacts(captures_dir, run_dir=run_dir)
            artifacts_base = measure_artifacts(Path(args.before_captures),
                                               run_dir=run_dir / 'base')
            ab = ab_contact_sheet(Path(args.before_captures), captures_dir,
                                  run_dir / 'ab_contacto.png')
            _step(steps, 'comparar_con_base', 'PASS', f"mae={summary['mae_rgb_global']}")
            _step(steps, 'artefactos_detectados',
                  'PASS' if not artifacts_current['artifact_fails'] else 'FAIL',
                  f"{len(artifacts_current['artifact_fails'])} fallos")
            _step(steps, 'hoja_contacto_ab', 'PASS', ab['png'])

        if args.rbr:
            from .external_tools import build_rbr
            rbr = build_rbr(Path(args.rbr_package), maps=Path(args.rbr_maps) if args.rbr_maps else None,
                            run_dir=run_dir)
            _step(steps, 'rbr', 'PASS', f"tramo={rbr['stage_id']}")

        gates = evaluate(tests_ok=tests_ok, geometry_report=geometry,
                         personal_race_intact=personal_intact, overwrite_free=overwrite_free,
                         captures=cap, perf_current=perf_current, perf_base=perf_base,
                         artifacts_current=artifacts_current, artifacts_base=artifacts_base,
                         allow_missing_optional=args.allow_missing_optional,
                         run_dir=run_dir, require_views=verified_views)
        _step(steps, 'compuertas_c4', gates['status'],
              ', '.join(f"{c['name']}={c['status']}" for c in gates['checks']))
        status = 'PASS' if gates['status'] == 'PASS' else 'FAIL'
        report = _finish(run_dir, args.version, status, steps, gates, notes)
        print(json.dumps({'status': status, 'run_dir': str(run_dir), 'report': str(report)},
                         ensure_ascii=False))
        return 0
    except (PipelineError, ACLockError) as e:
        notes.append(str(e))
        _step(steps, 'fallo', 'FAIL', str(e))
        report = _finish(run_dir, args.version, 'FAIL', steps, gates, notes)
        print(str(e) + f'\nREPORTE: {report}', file=sys.stderr)
        return 2
    finally:
        # Si el foco exigió minimizar OpenCode/Claude, se devuelven al terminar.
        restored = restore_minimized_windows()
        if restored:
            notes.append(f'Ventanas restauradas tras la captura: {restored}')
        if verified_views:
            try:
                remove_closeup_app(run_dir)  # actualiza cam_views_app.json con removed=true
            except (PipelineError, OSError) as e:
                notes.append('No se pudo retirar el app de cámara: ' + str(e))
                write_json(run_dir / 'closeup_remove_error.json', {'error': str(e)})
        if (run_dir / 'profile_backups').is_dir():
            try:
                restore_profile(profile, run_dir)
            except (PipelineError, OSError) as e:
                notes.append('No se pudo restaurar el perfil aislado: ' + str(e))
                write_json(run_dir / 'restore_error.json', {'error': str(e)})


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description='Pipeline 100 % automático (Tarea C)')
    ap.add_argument('--proyecto', type=Path)
    ap.add_argument('--version', required=True)
    ap.add_argument('--base')
    ap.add_argument('--base-zip', type=Path)
    ap.add_argument('--track-zip', type=Path)
    ap.add_argument('--replay', type=Path)
    ap.add_argument('--old-track')
    ap.add_argument('--fast-lane', type=Path)
    ap.add_argument('--car', default='ks_audi_a1s1')
    ap.add_argument('--skin', default='00_sepang_blue_pearl_effect_br')
    ap.add_argument('--config-track', default=None,
                    help='Layout AC (CONFIG_TRACK), p.ej. var_a/var_b')
    ap.add_argument('--ai-count', type=int, default=1)
    ap.add_argument('--ai-level', type=int, default=100)
    ap.add_argument('--laps', type=int, default=1)
    ap.add_argument('--profile', type=Path, default=DEFAULT_PROFILE)
    ap.add_argument('--csv-dir', type=Path)
    ap.add_argument('--replay-targets', type=Path,
                    help='JSON de tiempos de repetición calculados desde la CSV original')
    ap.add_argument('--csv-original', type=Path,
                    help='CSV original desde la que se calculan los tiempos (reloj de repetición)')
    ap.add_argument('--tol-time-s', type=float, default=0.8)
    ap.add_argument('--lead-s', type=float, default=0.25)
    ap.add_argument('--allow-camera-keys', action='store_true',
                    help='Requiere perfil con cambio de cámara activo para las 2 laterales')
    ap.add_argument('--camera-base-key', default='F4',
                    help='Tecla para fijar la cámara base (F5=capó, F3=persecución)')
    ap.add_argument('--no-laterales', action='store_true',
                    help='Solo 7 sectores (no pasa la compuerta de 9 capturas)')
    ap.add_argument('--primer-plano', action='store_true',
                    help='Alias de --vistas-camara: añade el encuadre a ras del cordón')
    ap.add_argument('--vistas-camara', action='store_true',
                    help='Tres encuadres verificados (F5, ventanilla, cordón) en el mismo instante')
    ap.add_argument('--poses-referencia', action='store_true',
                    help='Añade capturas comparativas v6: encuadre RBR y mirada lejos 40 m')
    ap.add_argument('--positions', default=DEFAULT_POSITIONS)
    ap.add_argument('--camera-mode', default='0')
    ap.add_argument('--capture-timeout', type=float, default=45.0)
    ap.add_argument('--before-captures', type=Path)
    ap.add_argument('--perf', type=Path)
    ap.add_argument('--perf-base', type=Path)
    ap.add_argument('--allow-missing-optional', action='store_true')
    ap.add_argument('--solo-prueba-capturas', action='store_true')
    ap.add_argument('--offline', action='store_true')
    ap.add_argument('--skip-control-sha', action='store_true')
    ap.add_argument('--weather', default=None,
                        help='WEATHER NAME del race.ini de la sesi?n (p. ej. 8_rio_grande_nublado)')
    ap.add_argument('--weather-type', type=int, default=None,
                        help='__CM_WEATHER_TYPE de CSP (opcional)')
    ap.add_argument('--rbr', action='store_true')
    ap.add_argument('--rbr-package', type=Path)
    ap.add_argument('--rbr-maps', type=Path)
    ap.add_argument('--timeout-ms', type=int, default=900000)
    args = ap.parse_args(argv)
    if not args.offline and not args.solo_prueba_capturas and args.proyecto is None:
        ap.error('Falta --proyecto para una corrida completa')
    try:
        return run(args)
    except Exception as e:  # noqa: BLE001 - frontera CLI
        print(f'ERROR inesperado: {e}', file=sys.stderr)
        return 3


if __name__ == '__main__':
    raise SystemExit(main())
