"""C3 — captura robusta de la ventana de ``acs.exe`` (sin conductor, sin pantalla).

Hay dos modos:

1. **Legado** (por CSV vivo): espera ``pos`` dentro de tolerancia. Se mantiene
   por compatibilidad, pero no es el método validado en T6B.
2. **Reloj de repetición** (validado): los tiempos de los 7 sectores se derivan
   de la CSV original, se ancla ``iCurrentTime`` de ``acpmf_graphics``, se
   pausa con ``CTRL+SPACE`` y se captura el área cliente de ``acs.exe``. Las
   laterales S3/S6 usan F7/F5 con reintento a cuadro quieto hasta OCR limpio.

Ejemplo del modo validado::

    python -m tools.pipeline.capture_ac --profile <perfil aislado> \
      --output <carpeta nueva> --replay-targets <replay_targets_reset_aware.json> \
      --version v3 --allow-camera-keys

Antes de cada captura se comprueba, en este orden:
  1. lock de AC libre (``AC_EN_USO.lock``);
  2. cámara/HUD fijos por el perfil aislado;
  3. AC en primer plano y sin ventanas encima (TOPMOST temporal, nunca cierra nada);
  4. reloj de repetición + ``pos`` derivada de la CSV original dentro de ±tol;
  5. captura de sóla el área cliente con ``PrintWindow`` (no de la pantalla);
  6. OCR + métricas de imagen (HUD, bloques, costuras, repetición).

Si algo falla, escribe el motivo en ``capturas.json`` y termina con error.
"""
from __future__ import annotations

import argparse
import json
import shutil
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

from PIL import Image

from . import ac_control, replay_clock
from .ac_lock import ACLockError, require_ac_free
AC_OWNER = 'pipeline-run'


def _require_ac_available(action: str) -> None:
    """Exige lock libre, salvo que sea el lock propio de ``ac_session``."""
    try:
        require_ac_free(action)
    except ACLockError:
        from .ac_lock import read_lock
        own = read_lock()
        if own is None or getattr(own, 'owner', None) != AC_OWNER:
            raise
from .common import PipelineError, new_run_dir, read_json, sha256_file, write_json
from .image_audit import audit, load_config
from .ocr import run_ocr
from .session_profile import DEFAULT_PROFILE, assert_camera_fixed, read_camera_state
from .telemetry import find_pos_window, select_live
from .win32_window import (CaptureError, SHELL_CLASSES, capture_client, capture_window,
                           find_ac_windows, hide_replay_bar, inspect_window, park_cursor,
                           topmost, wait_for_focus)

DEFAULT_SECTOR_POSITIONS = replay_clock.DEFAULT_SECTOR_POSITIONS
# Laterales validadas en T6B: (sector, pos, tecla de cámara).
LATERALS = ((3, 0.4542, 'F7'), (6, 0.9091, 'F5'))
# Primer plano: cámara libre fija a 1,5 m, disparada justo después del sector 2.
CLOSEUP_SECTOR = 2
CLOSEUP_CAMERA_KEY = 'F7'
CLOSEUP_HEIGHT_M = 1.5
# Modo verificado: los TRES encuadres se toman en el MISMO instante de replay
# (sector 2) para que el ahash compare cámaras, no paisajes distintos.
VIEW_SECTOR = 2
VIEW_SPECS = {
    # Ventanilla: junto al lado derecho del auto, mirando al cordón.
    'window': {'height_m': 1.05, 'right_m': 0.82, 'ahead_m': 0.15,
               'look_ahead_m': 0.45, 'look_right_m': 0.85, 'look_down_m': 0.55,
               'fov': 62},
    # Ras del cordón: delante y abajo, mirando por encima del bordillo.
    'curb': {'height_m': 0.28, 'right_m': 0.35, 'ahead_m': 2.20,
             'look_ahead_m': 3.20, 'look_right_m': 0.10, 'look_down_m': 0.12,
             'fov': 68},
}
VIEW_CAMERA_MODE = 6  # acsys.CM.Free
VIEW_MAX_POSITION_ERROR_M = 0.30
VIEW_MIN_DIRECTION_COS = 0.98
VIEW_SETTLE_FRAMES = 6
# V6: tomas comparativas dentro de la misma sesión de AC (no cuentan en las 9).
POSE_SECTOR = 3
POSE_MODES = {
    'rbr_ref': {'height_m': 1.5, 'ahead_m': 0.0, 'look_m': 25.0},
    'tile_far': {'height_m': 1.5, 'ahead_m': 0.0, 'look_m': 40.0},
}


@dataclass(frozen=True)
class ReplayTarget:
    name: str
    sector: int
    pos: float
    replay_time_s: float
    lap_time_s: float | None
    segment_offset_s: float | None
    camera_key: str | None = None
    lateral: bool = False
    closeup: bool = False
    pose: str | None = None
    view: str | None = None  # 'window' | 'curb' en el modo verificado


def _image_from_bgra(buf: bytes, width: int, height: int) -> Image.Image:
    return Image.frombytes('RGB', (width, height), buf, 'raw', 'BGRX', 0, 1)


def _parse_positions(values: str) -> list[float]:
    out = []
    for part in values.split(','):
        part = part.strip()
        if not part:
            continue
        try:
            v = float(part)
        except ValueError as e:
            raise PipelineError(f'expected-pos no es número: {part!r}') from e
        if not 0.0 <= v <= 1.0:
            raise PipelineError(f'expected-pos fuera de rango: {v}')
        out.append(v)
    if not out:
        raise PipelineError('Faltan posiciones esperadas (--expected-pos)')
    return out


def _wait_until(cond: Callable[[], object], timeout: float, sleep: Callable[[float], None],
                step: float = 0.1):
    deadline = time.monotonic() + timeout
    while True:
        value = cond()
        if value:
            return value
        if time.monotonic() >= deadline:
            return None
        sleep(step)


def _filename(name: str) -> str:
    return name if name.endswith('.png') else name + '.png'


def _trigger_closeup(profile: Path, target: ReplayTarget,
                     log: Callable[[dict], None], sleep: Callable[[float], None]) -> dict:
    """Pide al app de CSP que fije la cámara libre y espera su acknowledge real."""
    out_dir = Path(profile) / 'out'
    out_dir.mkdir(parents=True, exist_ok=True)
    trigger = out_dir / 'rg_cam_closeup_trigger.json'
    ack = out_dir / 'rg_cam_closeup_ack.json'
    if ack.exists():
        prev = ack.with_name(f'rg_cam_closeup_ack.anterior{time.time_ns()}.json')
        ack.replace(prev)
    token = f'{target.name}_{time.strftime("%Y%m%dT%H%M%S")}_{time.time_ns()}'
    pose = target.pose or 'closeup'
    cfg = POSE_MODES.get(pose, {'height_m': CLOSEUP_HEIGHT_M, 'ahead_m': 2.5, 'look_m': 1.5})
    write_json(trigger, {'token': token, 'mode': pose,
                         'height_m': cfg['height_m'], 'ahead_m': cfg['ahead_m'],
                         'look_m': cfg['look_m'],
                         'motivo': f'captura P1-bis v6 ({pose})'})
    log({'event': 'CLOSEUP_TRIGGER', 'file': target.name, 'token': token,
         'mode': pose, 'height_m': cfg['height_m'], 'look_m': cfg['look_m']})
    deadline = time.monotonic() + 8.0
    while time.monotonic() < deadline:
        if ack.is_file():
            data = read_json(ack)
            if data.get('token') == token:
                log({'event': 'CLOSEUP_CAMERA', 'file': target.name, **data})
                if not data.get('ok'):
                    raise PipelineError(f'{target.name}: cámara libre FAIL: {data.get("reason")}')
                return data
        sleep(0.1)
    raise PipelineError(f'{target.name}: el app rg_cam_closeup no confirmó la cámara en 8 s')


def _view_paths(profile: Path) -> tuple[Path, Path, Path]:
    out_dir = Path(profile) / 'out'
    return (out_dir / 'rg_cam_views_trigger.json',
            out_dir / 'rg_cam_views_ack.json',
            out_dir / 'rg_cam_views_release.json')


def _trigger_view(profile: Path, target: ReplayTarget,
                  log: Callable[[dict], None], sleep: Callable[[float], None],
                  overrides: dict | None = None) -> dict:
    """Pide un encuadre al app verificado y exige cámara real confirmada.

    ``overrides`` permite apuntar el MISMO encuadre verificado a un objetivo
    concreto (p. ej. una piedra a 15 m) sin cambiar el mecanismo verificado.
    """
    view = target.view
    if view not in VIEW_SPECS:
        raise PipelineError(f'{target.name}: vista desconocida {view!r}')
    trigger, ack, release = _view_paths(profile)
    trigger.parent.mkdir(parents=True, exist_ok=True)
    for path in (ack, release):
        if path.exists():
            prev = path.with_name(f'{path.stem}.anterior{time.time_ns()}.json')
            # AC (app rg_cam_views) puede tener el ack abierto un instante al
            # releerlo: el replace choca con WinError 32 y tumba la corrida
            # entera (run_20261130_110802). Se reintenta corto antes de rendirse.
            for intento in range(10):
                try:
                    path.replace(prev)
                    break
                except PermissionError:
                    if intento == 9:
                        raise
                    time.sleep(0.3)
    token = f'{target.name}_{view}_{time.strftime("%Y%m%dT%H%M%S")}_{time.time_ns()}'
    cfg = dict(VIEW_SPECS[view])
    if overrides:
        cfg.update(overrides)
    cfg.update({'token': token, 'view': view, 'mode': view,
                'camera_mode': VIEW_CAMERA_MODE,
                'max_position_error_m': VIEW_MAX_POSITION_ERROR_M,
                'min_direction_cos': VIEW_MIN_DIRECTION_COS,
                'settle_frames': VIEW_SETTLE_FRAMES,
                'motivo': f'encuadre verificado {view} en el mismo instante de replay'})
    write_json(trigger, cfg)
    log({'event': 'VIEW_TRIGGER', 'file': target.name, 'view': view, 'token': token,
         'height_m': cfg['height_m'], 'right_m': cfg['right_m'],
         'ahead_m': cfg['ahead_m'], 'fov': cfg['fov']})
    deadline = time.monotonic() + 10.0
    while time.monotonic() < deadline:
        if ack.is_file():
            data = read_json(ack)
            if data.get('token') == token:
                log({'event': 'VIEW_CAMERA', 'file': target.name, 'view': view, **data})
                if not data.get('ok'):
                    raise PipelineError(f'{target.name}: cámara {view} FAIL: '
                                        f'{data.get("reason") or data}')
                err = data.get('position_error_m')
                cos = data.get('direction_cos')
                if err is None or float(err) > VIEW_MAX_POSITION_ERROR_M:
                    raise PipelineError(f'{target.name}: error de cámara {err} m '
                                        f'> {VIEW_MAX_POSITION_ERROR_M} m')
                # La cámara libre devuelve el eje con signo invertido (cos=-1 exacto
                # con posición perfecta): se exige |cos| y el sentido de la mirada se
                # confirma por el contenido del PNG (cordón/piedras a la derecha).
                if cos is None or abs(float(cos)) < VIEW_MIN_DIRECTION_COS:
                    raise PipelineError(f'{target.name}: dirección de cámera |{cos}| < '
                                        f'{VIEW_MIN_DIRECTION_COS}')
                return data
        sleep(0.1)
    raise PipelineError(f'{target.name}: el app rg_cam_views no confirmó {view} en 10 s')


def _release_view(profile: Path, token: str,
                  sleep: Callable[[float], None]) -> None:
    """Ordena al app que deje de reaplicar la cámara antes de restaurar la base."""
    _, _, release = _view_paths(profile)
    write_json(release, {'token': token, 'released_at': time.time()})
    sleep(0.2)


def build_replay_plan(target_info: dict, *, include_laterals: bool = True,
                      allow_camera_keys: bool = False,
                      include_closeup: bool = False,
                      include_reference_poses: bool = False,
                      include_verified_views: bool = False) -> list[ReplayTarget]:
    """Convierte tiempos calculados desde CSV en 7 sectores + 2 vistas verificadas."""
    sectores = target_info.get('sectores') or []
    if not sectores and 'replay_time_s' in target_info:
        positions = target_info.get('posiciones', DEFAULT_SECTOR_POSITIONS)
        sectores = [{'sector': i, 'pos': p,
                     'replay_time_s': t,
                     'lap_time_s': (target_info.get('lap_time_s') or [None] * len(positions))[i - 1],
                     'segment_offset_s': (target_info.get('segment_offset_s') or [None] * len(positions))[i - 1]}
                    for i, (p, t) in enumerate(zip(positions, target_info['replay_time_s']), 1)]
    if len(sectores) < 7:
        raise PipelineError(f'Se necesitan 7 sectores; el plan tiene {len(sectores)}')

    if include_laterals and not allow_camera_keys and not include_verified_views:
        raise PipelineError('Las laterales necesitan --allow-camera-keys y un perfil '
                            'con ACTION_CHANGE_CAMERA.KEY habilitado')
    # En el modo verificado no se usan teclas F7/F5: las dos vistas las fija el
    # app CSP en el MISMO instante que la base (sector 2).
    by_sector = ({} if include_verified_views else
                 {sector: (pos, key) for sector, pos, key in LATERALS} if include_laterals else {})
    plan: list[ReplayTarget] = []
    for s in sectores[:7]:
        idx, pos = int(s['sector']), float(s['pos'])
        plan.append(ReplayTarget(
            name=f'sector_{idx:02d}_pos{int(round(pos * 10000)):04d}.png',
            sector=idx, pos=pos, replay_time_s=float(s['replay_time_s']),
            lap_time_s=s.get('lap_time_s'), segment_offset_s=s.get('segment_offset_s')))
        if include_verified_views and idx == VIEW_SECTOR:
            # Mismo replay_time_s y misma pos que la base: sólo cambia la cámara.
            pos_tag = int(round(pos * 10000))
            plan.append(ReplayTarget(
                name=f'ventanilla_sector_{idx:02d}_pos{pos_tag:04d}.png',
                sector=idx, pos=pos, replay_time_s=float(s['replay_time_s']),
                lap_time_s=s.get('lap_time_s'), segment_offset_s=s.get('segment_offset_s'),
                view='window'))
            plan.append(ReplayTarget(
                name=f'primer_plano_sector_{idx:02d}_pos{pos_tag:04d}.png',
                sector=idx, pos=pos, replay_time_s=float(s['replay_time_s']),
                lap_time_s=s.get('lap_time_s'), segment_offset_s=s.get('segment_offset_s'),
                view='curb', closeup=True))
        elif include_closeup and idx == CLOSEUP_SECTOR:
            if not allow_camera_keys:
                raise PipelineError('El primer plano legacy necesita --allow-camera-keys (F7)')
            plan.append(ReplayTarget(
                name=f'primer_plano_sector_{idx:02d}_pos{int(round(pos * 10000)):04d}.png',
                sector=idx, pos=pos, replay_time_s=float(s['replay_time_s']),
                lap_time_s=s.get('lap_time_s'), segment_offset_s=s.get('segment_offset_s'),
                camera_key=CLOSEUP_CAMERA_KEY, closeup=True))
        # La lateral legacy se toma justo después de su sector: el reloj de
        # repetición es monotónico y no se puede retroceder al terminar el sector 7.
        if idx in by_sector:
            lpos, key = by_sector[idx]
            plan.append(ReplayTarget(
                name=f'lateral_sector_{idx:02d}_pos{int(round(lpos * 1000)):04d}.png',
                sector=idx, pos=lpos, replay_time_s=float(s['replay_time_s']),
                lap_time_s=s.get('lap_time_s'), segment_offset_s=s.get('segment_offset_s'),
                camera_key=key, lateral=True))
            if include_reference_poses and not include_verified_views and idx == POSE_SECTOR:
                if not allow_camera_keys:
                    raise PipelineError('Las poses V6 necesitan --allow-camera-keys (F7)')
                for pose, prefix in (('rbr_ref', 'encuadre_rbr'), ('tile_far', 'lejos_40m')):
                    plan.append(ReplayTarget(
                        name=f'{prefix}_sector_{idx:02d}_pos{int(round(lpos * 1000)):04d}.png',
                        sector=idx, pos=lpos, replay_time_s=float(s['replay_time_s']),
                        lap_time_s=s.get('lap_time_s'), segment_offset_s=s.get('segment_offset_s'),
                        camera_key=CLOSEUP_CAMERA_KEY, pose=pose))
    return plan


def _capture_validated(output: Path, target: ReplayTarget, hwnd: int, cfg: dict,
                       previous_hashes: list[str], log: Callable[[dict], None],
                       sleep: Callable[[float], None], *, retries: int = 8) -> dict:
    """Captura el área cliente y exige OCR vacío; reintenta con el cuadro quieto."""
    png = output / target.name
    if png.exists():
        raise PipelineError(f'La salida ya existe, no se sobrescribe: {png}')
    last = {'reasons': ['sin intentos'], 'ocr_words': []}
    for attempt in range(1, retries + 1):
        hidden = hide_replay_bar(hwnd)
        log({'event': 'REPLAY_BAR_HIDE', 'file': target.name, 'attempt': attempt, **hidden})
        buf, width, height, meta = capture_client(hwnd)
        Image.frombytes('RGB', (width, height), buf, 'raw', 'BGRX', 0, 1).save(png)
        words = run_ocr(png)
        verdict = audit(png, words, cfg=cfg, previous_hashes=previous_hashes)
        last = {'reasons': verdict['reasons'], 'ocr_words': words, 'audit': verdict, 'meta': meta}
        log({'event': 'CAPTURE_TRY', 'file': target.name, 'attempt': attempt,
             'ocr_words': [w.get('text') for w in words], 'ok': verdict['ok']})
        if verdict['ok'] and not words:
            last['accepted'] = True
            return last
        # El frame rechazado es evidencia: nunca se borra ni se sobrescribe.
        rejected = png.with_name(f'{png.stem}.rechazado_intento{attempt}.png')
        if rejected.exists():
            raise PipelineError(f'No se sobrescribe el rechazo existente: {rejected}')
        png.replace(rejected)
        if attempt < retries:
            sleep(1.0)  # la barra de controles de replay se oculta con el cuadro quieto
    # V6: un sector defectuoso NO aborta el run. Se conserva el último rechazo,
    # se deja la captura con su nombre canónico marcada FAIL y se sigue.
    final_rejected = png.with_name(f'{png.stem}.rechazado_intento{retries}.png')
    if final_rejected.is_file() and not png.exists():
        shutil.copy2(final_rejected, png)
    fail = {'name': png.stem, 'png': str(png), 'reasons': last['reasons'],
            'ocr_words': last['ocr_words'], 'rechazo': str(final_rejected)}
    write_json(output / f'{png.stem}.FAIL.json', fail)
    last['accepted'] = False
    last['fail'] = fail
    return last


def capture_replay_run(*, profile: Path, output: Path, target_info: dict,
                       rows: list[tuple[float, float]], version: str | None = None,
                       include_laterals: bool = True, allow_camera_keys: bool = False,
                       audit_config: Path | None = None, tolerance: float = 0.02,
                       tol_time_s: float = 0.8, lead_s: float = 0.25,
                       camera_base_key: str = 'F4', start_timeout: float = 180.0,
                       ac_timeout: float = 60.0, include_closeup: bool = False,
                       include_reference_poses: bool = False,
                       include_verified_views: bool = False,
                       state_reader: Callable[[], dict | None] | None = None,
                       key_sender: Callable[[str, object], bool] | None = None,
                       sleep: Callable[[float], None] | None = None) -> dict:
    """Captura por reloj de repetición (método validado en T6B)."""
    # Dentro de run_pipeline el lock es propio (owner=pipeline-run): AC ya fue
    # lanzado por ac_session y esta misma sesión lo liberará al cerrar.
    _require_ac_available('c3.replay.inicio')
    state_reader = state_reader or replay_clock.read_state
    sleep = sleep or time.sleep
    output = Path(output)
    output.mkdir(parents=True, exist_ok=True)
    cfg = load_config(audit_config)
    log_path = output / 'capture_log.jsonl'

    def log(obj: dict) -> None:
        line = json.dumps({'ts': time.strftime('%Y-%m-%dT%H:%M:%S'), **obj}, ensure_ascii=False)
        with log_path.open('a', encoding='utf-8') as f:
            f.write(line + '\n')

    key_sender = key_sender or (lambda combo, win: ac_control.send_key(combo, win, log=log))
    state_cam = read_camera_state(Path(profile))
    expected_camera = {'camera': state_cam.as_dict()}
    plan = build_replay_plan(target_info, include_laterals=include_laterals,
                             allow_camera_keys=allow_camera_keys,
                             include_closeup=include_closeup,
                             include_reference_poses=include_reference_poses,
                             include_verified_views=include_verified_views)
    t_start = rows[0][0] + float(target_info.get('t_inicio_vuelta_rel', 0.0))
    records: list[dict] = []
    closeup_records: list[dict] = []
    pose_records: list[dict] = []
    result = {
        'ok': False, 'mode': 'replay_clock', 'output': str(output),
        'profile': str(profile), 'version': version, 'plan': [p.__dict__ for p in plan],
        'tolerances': {'pos': tolerance, 'tiempo_s': tol_time_s},
        'lead_s': lead_s, 't_start_csv_s': t_start, 'camera': state_cam.as_dict(),
        'captures': records, 'closeups': closeup_records, 'reference_poses': pose_records,
        'verified_views': include_verified_views,
        'view_tolerance': {'position_error_m': VIEW_MAX_POSITION_ERROR_M,
                           'direction_cos': VIEW_MIN_DIRECTION_COS},
    }
    log({'event': 'START', 'version': version, 'plan': result['plan'],
         't_start_csv_s': t_start, 'allow_camera_keys': allow_camera_keys,
         'verified_views': include_verified_views})

    windows = find_ac_windows()
    if len(windows) != 1:
        raise PipelineError(f'Se esperaba una ventana de acs.exe, hay {len(windows)}')
    win = windows[0]
    result['window'] = win.as_dict()
    parked = park_cursor()
    log({'event': 'CURSOR_PARKED', **parked})
    _require_ac_available('c3.replay.captura')
    assert_camera_fixed(profile, expected_camera)

    try:
        with topmost(win.hwnd):
            ready = _wait_until(
                lambda: (lambda s: s if s and s['status'] == replay_clock.AC_REPLAY else None)(state_reader()),
                ac_timeout, sleep, 0.5)
            if not ready:
                raise PipelineError('AC no entró en modo REPLAY')
            if not key_sender('CTRL+R', win):
                raise PipelineError('No se pudo arrancar la repetición (CTRL+R)')
            sleep(0.8)
            if camera_base_key and not key_sender(camera_base_key, win):
                raise PipelineError(f'No se pudo fijar la cámara base ({camera_base_key})')
            running = _wait_until(
                lambda: (lambda s: s if s and s['iCurrentTime'] > 300 else None)(state_reader()),
                start_timeout, sleep, 0.1)
            if not running:
                raise PipelineError('El lap timer no arrancó; la repetición no está corriendo')
            clock = replay_clock.ReplayClock()
            clock.anchor(running['iCurrentTime'] / 1000.0)
            result['anchor'] = {'lap_anchor_s': running['iCurrentTime'] / 1000.0,
                                'estado': running}
            log({'event': 'REPLAY_ANCHOR', **result['anchor']})

            for target in plan:
                _require_ac_available('c3.replay.captura')
                assert_camera_fixed(profile, expected_camera)
                wall_target = clock.wall_target(target.replay_time_s, lead_s=lead_s)
                log({'event': 'WAIT_TARGET', 'file': target.name, 'sector': target.sector,
                     'replay_time_objetivo_s': target.replay_time_s,
                     'objetivo_wall': round(wall_target, 3), 'camera_key': target.camera_key})
                restante = wall_target - time.monotonic()
                if restante > 0:
                    sleep(restante)

                pause_start = time.monotonic()
                if not key_sender('CTRL+SPACE', win):
                    raise PipelineError(f'{target.name}: no se pudo pausar la repetición')
                paused = _wait_until(
                    lambda: (lambda s: s if s and abs(s['replayTimeMultiplier']) < 0.01 else None)(state_reader()),
                    5.0, sleep, 0.05)
                if not paused:
                    raise PipelineError(f'{target.name}: la repetición no pausó')
                sleep(0.15)

                replay_t = clock.replay_time_at(monotonic_t=pause_start)
                pos_real = replay_clock.pos_at_time(rows, t_start, replay_t)
                delta_t = replay_t - target.replay_time_s
                delta_pos = None if pos_real is None else pos_real - target.pos
                log({'event': 'PAUSED', 'file': target.name,
                     'tiempo_replay_real_s': round(replay_t, 3),
                     'delta_tiempo_s': round(delta_t, 3), 'pos_real': pos_real,
                     'delta_pos': delta_pos, 'estado': paused})
                if pos_real is None or abs(delta_pos) > tolerance or abs(delta_t) > tol_time_s:
                    raise PipelineError(f'{target.name}: fuera de rango '
                                        f'(t={replay_t:.3f}, pos={pos_real}, Δpos={delta_pos})')

                if target.camera_key:
                    if not key_sender(target.camera_key, win):
                        raise PipelineError(f'{target.name}: no se pudo cambiar a {target.camera_key}')
                    sleep(0.6)

                closeup_info = None
                if target.closeup or target.pose:
                    closeup_info = _trigger_closeup(profile, target, log, sleep)
                view_info = None
                if target.view:
                    view_info = _trigger_view(profile, target, log, sleep)

                focus = wait_for_focus(win, timeout=2.0, min_area_ratio=0.001)
                if not focus['ok']:
                    raise PipelineError(f'{target.name}: foco/superposición: {focus.get("reason")}')
                try:
                    captured = _capture_validated(
                        output, target, win.hwnd, cfg,
                        [r['audit']['metrics']['ahash']
                         for r in records + closeup_records + pose_records if r.get('audit')],
                        log, sleep)
                finally:
                    if view_info:
                        _release_view(profile, view_info['token'], sleep)
                    if target.camera_key and camera_base_key:
                        key_sender(camera_base_key, win)

                accepted = bool(captured.get('accepted', True))
                fail = captured.get('fail')
                rec = {
                    'index': len(records) + 1, 'name': Path(target.name).stem,
                    'png': str(output / target.name), 'expected_pos': target.pos,
                    'sample': {'t': t_start + replay_t, 'pos': pos_real, 'kmh': None},
                    'telemetry': {'source': 'replay_clock', 'csv': target_info.get('csv'),
                                  'tiempo_replay_real_s': round(replay_t, 3),
                                  'delta_tiempo_s': round(delta_t, 3),
                                  'delta_pos': None if delta_pos is None else round(delta_pos, 6)},
                    'focus': focus, 'window': inspect_window(win.hwnd).as_dict(),
                    'capture_meta': captured['meta'], 'ocr_words': captured['ocr_words'],
                    'audit': captured['audit'], 'closeup_camera': closeup_info,
                    'view_camera': view_info,
                    'status': 'PASS' if accepted else 'FAIL',
                    'replay': {'sector': target.sector, 'lateral': target.lateral,
                               'closeup': target.closeup, 'pose': target.pose,
                               'view': (target.view or
                                        ('base' if include_verified_views
                                         and target.sector == VIEW_SECTOR else None)),
                               'camera_key': target.camera_key,
                               'replay_time_objetivo_s': target.replay_time_s,
                               'lap_time_objetivo_s': target.lap_time_s,
                               'segment_offset_s': target.segment_offset_s,
                               'disparo': 'reloj_repeticion'},
                    'sha256': sha256_file(output / target.name),
                }
                if not accepted:
                    rec['reasons'] = fail['reasons']
                    rec['rechazo'] = fail['rechazo']
                    result.setdefault('failed', []).append(
                        {'name': rec['name'], 'png': rec['png'], 'reasons': fail['reasons']})
                    log({'event': 'CAPTURE_FAIL', 'file': target.name,
                         'reasons': fail['reasons']})
                    print(f'C3 FAIL {target.name}: ' + '; '.join(fail['reasons']))
                write_json(output / (Path(target.name).stem + '.json'), rec)
                if include_verified_views and target.view:
                    # Las dos vistas verificadas cuentan dentro de las 9 capturas
                    # para que C4 pueda compararlas con la base del mismo instante.
                    records.append(rec)
                    log({'event': 'VIEW_CAPTURED', 'file': target.name,
                         'view': target.view, 'sha256': rec['sha256'],
                         'status': rec['status']})
                    print(f'C3 {rec["status"]} VISTA {target.view} {target.name}: '
                          f'pos={pos_real:.4f}')
                elif target.closeup:
                    closeup_records.append(rec)
                    log({'event': 'CLOSEUP_CAPTURED', 'file': target.name,
                         'sha256': rec['sha256'], 'status': rec['status']})
                    print(f'C3 {rec["status"]} PRIMER PLANO {target.name}: pos={pos_real:.4f}, '
                          f'altura={CLOSEUP_HEIGHT_M} m')
                elif target.pose:
                    pose_records.append(rec)
                    log({'event': 'REFERENCE_POSE_CAPTURED', 'file': target.name,
                         'pose': target.pose, 'sha256': rec['sha256'], 'status': rec['status']})
                    print(f'C3 {rec["status"]} POSE {target.pose} {target.name}: pos={pos_real:.4f}')
                else:
                    records.append(rec)
                    log({'event': 'CAPTURED', 'file': target.name, 'sha256': rec['sha256'],
                         'status': rec['status']})
                    print(f'C3 {rec["status"]} {target.name}: pos={pos_real:.4f}')

                if not key_sender('CTRL+SPACE', win):
                    raise PipelineError(f'{target.name}: no se pudo reanudar la repetición')
                clock.add_pause(pause_start)
    except Exception as e:
        result['reason'] = str(e)
        write_json(output / 'capturas.json', result)
        raise

    result['ok'] = not result.get('failed')
    write_json(output / 'capturas.json', result)
    return result


def capture_run(*, profile: Path, csv_dir: Path, positions: list[float] | None = None,
                output: Path | None = None, tolerance: float = 0.01,
                timeout: float = 45.0, max_age: float = 20.0,
                min_advance: float = 0.002, audit_config: Path | None = None,
                allow_classes: tuple[str, ...] = tuple(SHELL_CLASSES),
                replay_targets: Path | None = None, csv_original: Path | None = None,
                version: str | None = None, include_laterals: bool = True,
                allow_camera_keys: bool = False, tol_time_s: float = 0.8,
                lead_s: float = 0.25, camera_base_key: str = 'F4',
                start_timeout: float = 180.0, include_closeup: bool = False,
                include_verified_views: bool = False, **kwargs) -> dict:
    """Punto de entrada común. Con ``--replay-targets``/``--csv-original`` usa el reloj validado."""
    if replay_targets is not None or csv_original is not None:
        if csv_original is not None:
            target_info = replay_clock.targets_from_csv(
                csv_original, positions or DEFAULT_SECTOR_POSITIONS)
        else:
            target_info = replay_clock.load_targets(replay_targets, version=version)
        source_csv = csv_original or (Path(target_info['csv']) if target_info.get('csv') else None)
        if source_csv is None or not Path(source_csv).is_file():
            raise PipelineError(f'No se encontró la CSV original para validar pos: {source_csv}')
        target_info['csv'] = str(source_csv)
        return capture_replay_run(
            profile=Path(profile),
            output=Path(output) if output is not None else new_run_dir('captura_ac_replay'),
            target_info=target_info, rows=replay_clock.read_rows(source_csv), version=version,
            include_laterals=include_laterals, allow_camera_keys=allow_camera_keys,
            audit_config=audit_config, tolerance=tolerance, tol_time_s=tol_time_s,
            lead_s=lead_s, camera_base_key=camera_base_key,
            start_timeout=start_timeout, include_closeup=include_closeup,
            include_verified_views=include_verified_views, **kwargs)
    if positions is None:
        raise PipelineError('Faltan posiciones esperadas en el modo legado')
    _require_ac_available('c3.captura.inicio')
    output = Path(output) if output is not None else new_run_dir('captura_ac')
    output.mkdir(parents=True, exist_ok=True)
    cfg = load_config(audit_config)
    state = read_camera_state(profile)
    expected_camera = {'camera': state.as_dict()}
    records: list[dict] = []
    result = {'ok': False, 'mode': 'csv_vivo', 'output': str(output), 'profile': str(profile),
              'csv_dir': str(csv_dir), 'expected_positions': positions,
              'tolerance': tolerance, 'camera': state.as_dict(), 'captures': records}

    print('C3: AC debe estar en primer plano y sin otras ventanas encima. '
          'El pipeline NO cerrará ni minimizará ninguna ventana de Lucas.')
    windows = find_ac_windows()
    if len(windows) != 1:
        raise PipelineError(f'Se esperaba una ventana de acs.exe, hay {len(windows)}: '
                            + ', '.join(w.title for w in windows))
    target = windows[0]
    result['window'] = target.as_dict()

    for index, pos in enumerate(positions, 1):
        name = f'sector_{index:02d}_pos_{pos:.4f}'
        png = output / f'{name}.png'
        meta = output / f'{name}.json'
        if png.exists() or meta.exists():
            raise PipelineError(f'La salida ya existe, no se sobrescribe: {png}')
        deadline = time.monotonic() + timeout
        last_error = 'sin intentos'
        while time.monotonic() < deadline:
            _require_ac_available('c3.captura')
            assert_camera_fixed(profile, expected_camera)
            try:
                focus = wait_for_focus(target, timeout=2.0,
                                       min_area_ratio=0.001)
                if not focus['ok']:
                    last_error = focus.get('reason', 'foco/superposición')
                    time.sleep(0.3)
                    continue
                telemetry = select_live(csv_dir, max_age_s=max_age,
                                        min_advance=min_advance)
                sample = find_pos_window(telemetry, pos, tolerance)
                if sample is None:
                    last_error = (f'pos {telemetry.last_pos:.4f} no alcanza '
                                  f'{pos:.4f} ± {tolerance}')
                    time.sleep(0.15)
                    continue
                target_now = inspect_window(target.hwnd)
                buf, w, h = capture_window(target.hwnd)
                image = _image_from_bgra(buf, w, h)
                image.save(png)
                words = run_ocr(png)
                verdict = audit(png, words, cfg=cfg,
                                previous_hashes=[r['audit']['metrics']['ahash']
                                                 for r in records if r.get('audit')])
                rec = {'index': index, 'name': name, 'png': str(png),
                       'expected_pos': pos, 'sample': {'t': sample.t, 'pos': sample.pos,
                                                       'kmh': sample.kmh},
                       'telemetry': telemetry.as_dict(), 'focus': focus,
                       'window': target_now.as_dict(), 'ocr_words': words,
                       'audit': verdict}
                write_json(meta, rec)
                records.append(rec)
                if not verdict['ok']:
                    # V6: la captura defectuosa es evidencia. Se guarda marcada FAIL y
                    # el run sigue con los demás sectores; la compuerta lo reporta.
                    rec['status'] = 'FAIL'
                    rec['reasons'] = verdict['reasons']
                    write_json(meta, rec)
                    write_json(output / f'{name}.FAIL.json',
                               {'name': name, 'png': str(png), 'meta': str(meta),
                                'reasons': verdict['reasons'], 'ocr_words': words})
                    result.setdefault('failed', []).append(
                        {'name': name, 'png': str(png), 'reasons': verdict['reasons']})
                    print(f'C3 FAIL {name}: ' + '; '.join(verdict['reasons']))
                    last_error = ''
                    break
                print(f'C3 OK {name}: pos={sample.pos:.4f}, OCR={len(words)} palabras')
                last_error = ''
                break
            except (PipelineError, ACLockError, CaptureError, OSError) as e:
                last_error = str(e)
                if png.exists() and any(r['png'] == str(png) for r in records):
                    break
                if png.exists():
                    png.unlink()
                if meta.exists() and not any(r.get('meta') == str(meta) for r in records):
                    meta.unlink()
                time.sleep(0.3)
        else:
            result['reason'] = f'{name}: {last_error}'
            write_json(output / 'capturas.json', result)
            raise PipelineError(result['reason'])
        if last_error:
            result['reason'] = f'{name}: {last_error}'
            write_json(output / 'capturas.json', result)
            raise PipelineError(result['reason'])

    result['ok'] = not result.get('failed')
    write_json(output / 'capturas.json', result)
    return result


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description='C3 captura robusta de AC')
    ap.add_argument('--profile', type=Path, default=DEFAULT_PROFILE)
    ap.add_argument('--csv-dir', type=Path)
    ap.add_argument('--output', type=Path)
    ap.add_argument('--expected-pos', help='modo legado: lista separada por comas')
    ap.add_argument('--tolerance', type=float, default=0.01)
    ap.add_argument('--timeout', type=float, default=45.0)
    ap.add_argument('--max-age', type=float, default=20.0)
    ap.add_argument('--min-advance', type=float, default=0.002)
    ap.add_argument('--audit-config', type=Path)
    ap.add_argument('--replay-targets', type=Path,
                    help='JSON de tiempos calculados desde la CSV original (modo validado)')
    ap.add_argument('--csv-original', type=Path,
                    help='CSV original desde la que se calculan los tiempos (modo validado)')
    ap.add_argument('--version', help='versión dentro de un JSON multi-versión')
    ap.add_argument('--tol-time-s', type=float, default=0.8)
    ap.add_argument('--lead-s', type=float, default=0.25,
                    help='adelanto del disparo para compensar el retardo de la tecla')
    ap.add_argument('--camera-base-key', default='F4')
    ap.add_argument('--start-timeout', type=float, default=180.0)
    ap.add_argument('--allow-camera-keys', action='store_true',
                    help='habilita F7/F5 para las 2 laterales (perfil con cambio de cámara activo)')
    ap.add_argument('--no-laterales', action='store_true',
                    help='solo los 7 sectores (para diagnóstico; la compuerta C4 espera 9)')
    ap.add_argument('--primer-plano', action='store_true',
                    help='alias de --vistas-camara: primer plano a ras del cordón')
    ap.add_argument('--vistas-camara', action='store_true',
                    help='tres encuadres verificados en el mismo instante (base, ventanilla, cordón)')
    ap.add_argument('--poses-referencia', action='store_true',
                    help='capturas comparativas v6 (encuadre RBR y mirada lejos 40 m)')
    ns = ap.parse_args(argv)
    if ns.replay_targets is None and ns.csv_original is None and not ns.expected_pos:
        ap.error('Falta --expected-pos (modo legado) o --replay-targets/--csv-original (modo validado)')
    if ns.replay_targets is None and ns.csv_original is None and ns.csv_dir is None:
        ap.error('El modo legado necesita --csv-dir')
    try:
        result = capture_run(
            profile=ns.profile, csv_dir=ns.csv_dir,
            positions=_parse_positions(ns.expected_pos) if ns.expected_pos else None,
            output=ns.output, tolerance=ns.tolerance, timeout=ns.timeout,
            max_age=ns.max_age, min_advance=ns.min_advance, audit_config=ns.audit_config,
            replay_targets=ns.replay_targets, csv_original=ns.csv_original,
            version=ns.version, include_laterals=not ns.no_laterales,
            allow_camera_keys=ns.allow_camera_keys, tol_time_s=ns.tol_time_s,
            lead_s=ns.lead_s, camera_base_key=ns.camera_base_key,
            start_timeout=ns.start_timeout, include_closeup=ns.primer_plano,
            include_reference_poses=ns.poses_referencia,
            include_verified_views=ns.vistas_camara or ns.primer_plano)
        print(json.dumps({'ok': True, 'mode': result['mode'],
                          'capturas': len(result['captures']),
                          'output': result['output']}, ensure_ascii=False))
        return 0
    except (PipelineError, ACLockError, CaptureError, OSError) as e:
        print(str(e), file=sys.stderr)
        return 2


if __name__ == '__main__':
    raise SystemExit(main())
