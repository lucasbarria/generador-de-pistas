"""Capturas AC en sesión viva de cuneta/cordón (layouts varpilot con piedras).

Sin replay: la IA de AC se retira tras 1 vuelta en este tramo y el retarget de
replay exige nombres de pista de igual largo, así que las vistas verificadas
(ventanilla / ras del cordón) se disparan en una sesión con el auto del
jugador estacionado en AC_START_0 (layout elegido por CONFIG_TRACK). El app
``rg_cam_views`` ancla la cámara al auto 0, resuelve el rumbo del auto
estacionado desde sus puntos de contacto y VERIFICA la pose real (error de
posición <= 0.30 m y coseno de dirección >= 0.98) antes de confirmar.

Hay piedras grandes a 5.9-20 m de los slots de arranque; junto a las vistas
validadas por defecto se apunta el mismo encuadre a las piedras más cercanas
(``window_stone`` / ``curb_stone``, overrides explícitos en el JSON de
trigger). Nunca se abre AC sin --execute y aviso previo de 3 minutos.
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import time
from pathlib import Path

from PIL import Image

from . import ac_control, closeup_app
from .ac_control import send_key
from .ac_lock import acquire, release, require_ac_free
from .capture_ac import ReplayTarget, _release_view, _trigger_view
from .common import (PipelineError, new_run_dir, sha256_file, write_json)
from .image_audit import load_config
from .ocr import hud_words, run_ocr
from .race_config import PERSONAL_RACE, build_parked_player_race_ini
from .session_profile import (DEFAULT_PROFILE, assert_camera_fixed,
                              prepare_profile, read_camera_state,
                              restore_profile)
from .win32_window import (capture_client, find_ac_windows, focus_window,
                           inspect_window, is_foreground, park_cursor, topmost,
                           wait_for_focus)

AC_ROOT = Path(r"D:\steam\steamapps\common\assettocorsa")

# Rumbo de marcha en la largada derivado de la línea IA/telemetría (el auto
# mira hacia -x con leve deriva +z). Solo es el último recurso: el app usa
# primero los puntos de contacto reales del auto estacionado.
START_FORWARD = [-0.983, 0.0, 0.183]

# Piedras grandes más cercanas al slot 0 (de variable_bigstones.kn5, seed
# v3c): (1153.4,-324.4) a 13.5 m atrás-derecha y (1127.0,-321.9) a ~15.2 m
# adelante / ~3.2 m a la derecha del auto en AC_START_0.
VIEWS = {
    'window': {
        'label': 'ventanilla (encuadre validado)',
        'view': 'window', 'overrides': None,
    },
    'window_stone': {
        'label': 'ventanilla apuntando a la piedra a ~15 m',
        'view': 'window',
        'overrides': {'look_ahead_m': 15.2, 'look_right_m': 3.2,
                      'look_down_m': 0.7, 'fov': 62,
                      'motivo': 'piedra grande a ~15.2 m adelante / 3.2 m derecha'},
    },
    'curb': {
        'label': 'ras del cordón (encuadre validado)',
        'view': 'curb', 'overrides': None,
    },
    'curb_stone': {
        'label': 'ras del cordón apuntando a la piedra a ~15 m',
        'view': 'curb',
        'overrides': {'look_ahead_m': 15.2, 'look_right_m': 3.2,
                      'look_down_m': 0.15, 'fov': 68,
                      'motivo': 'piedra grande a ras del suelo desde el cordón'},
    },
}


def _wait_session_csv(profile: Path, t0: float, timeout_s: float) -> Path | None:
    """Señal de sesión viva: el app RG_CAL escribe filas en out/rg_cal_*.csv."""
    out = profile / 'out'
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        for f in sorted(out.glob('rg_cal_*.csv')):
            try:
                if f.stat().st_mtime >= t0 - 2 and f.stat().st_size > 200:
                    return f
            except OSError:
                continue
        time.sleep(2.0)
    return None


def _capture_once(output: Path, name: str, hwnd: int, cfg: dict,
                  log, retries: int = 4) -> dict:
    """Captura el área cliente y audita; los rechazados quedan como evidencia."""
    png = output / name
    if png.exists():
        raise PipelineError(f'La salida ya existe, no se sobrescribe: {png}')
    last = None
    for attempt in range(1, retries + 1):
        buf, width, height, meta = capture_client(hwnd)
        Image.frombytes('RGB', (width, height), buf, 'raw', 'BGRX', 0, 1).save(png)
        words = run_ocr(png)
        from .image_audit import audit
        verdict = audit(png, words, cfg=cfg)
        last = {'attempt': attempt, 'ocr_words': words, 'audit': verdict,
                'meta': meta}
        log({'event': 'CAPTURE_TRY', 'file': name, 'attempt': attempt,
             'ocr_words': [w.get('text') for w in words], 'ok': verdict['ok']})
        if verdict['ok'] and not words:
            last['accepted'] = True
            return last
        if attempt < retries:
            # El frame rechazado es evidencia: nunca se borra ni se sobrescribe.
            rejected = png.with_name(f'{png.stem}.rechazado_intento{attempt}.png')
            if rejected.exists():
                raise PipelineError(f'No se sobrescribe el rechazo existente: {rejected}')
            png.replace(rejected)
            time.sleep(1.0)
    # La captura final se conserva EN SU RUTA con su veredicto auditado.
    last['accepted'] = False
    return last


def _probe_screen(hwnd: int, probes_dir: Path, idx: int) -> dict:
    """Sonda OCR: captura el cuadro actual y cuenta palabras de HUD/panel."""
    probes_dir.mkdir(parents=True, exist_ok=True)
    png = probes_dir / f'probe_{idx:02d}.png'
    buf, width, height, meta = capture_client(hwnd)
    Image.frombytes('RGB', (width, height), buf, 'raw', 'BGRX', 0, 1).save(png)
    words = run_ocr(png)
    hud = hud_words(words)
    return {'png': str(png), 'width': width, 'height': height, 'meta': meta,
            'ocr_words': [w.get('text') for w in words], 'words': words,
            'hud_words': hud, 'clean': not hud}


def _click_at(hwnd: int, cx: int, cy: int, *, crop_left: int = 0, crop_top: int = 0) -> dict:
    """Clic izquierdo en coords del área cliente capturada, solo si AC tiene el foco.

    ``cx``/``cy`` vienen del espacio de la imagen capturada (área cliente ya
    recortada por ``capture_client``): se convierten a pantalla sumando el
    rect de la ventana y el recorte de bordes.
    """
    import ctypes
    u = ctypes.windll.user32
    windows = find_ac_windows()
    win = next((w for w in windows if w.hwnd == hwnd), None)
    if win is None or not is_foreground(win):
        return {'ok': False, 'reason': 'AC no está en primer plano'}
    sx = int(win.rect.left) + int(crop_left) + int(cx)
    sy = int(win.rect.top) + int(crop_top) + int(cy)
    u.SetCursorPos(sx, sy)
    time.sleep(0.15)
    u.mouse_event(0x0002, 0, 0, 0, None)  # LEFTDOWN
    time.sleep(0.05)
    u.mouse_event(0x0004, 0, 0, 0, None)  # LEFTUP
    return {'ok': True, 'screen_x': sx, 'screen_y': sy}


def _dismiss_session_screen(hwnd: int, run: Path, log) -> dict:
    """Descarta la pantalla de inicio de sesión de AC con tecla, clic y sonda OCR.

    La pantalla "SESSION INFORMATION / Skip" tapa la vista en sesión viva y no
    se va sola (run_20261124_145643/145811/145957). RETURN inicia la
    transición (espera larga); si persiste, clic en "Skip" localizado por OCR
    de la propia sonda; si sigue, clic al centro del área 3D. Todo se verifica
    con sonda OCR antes de dar por limpia la pantalla.
    """
    probes = run / 'probes'
    state = {'attempts': []}

    def probe(i: int) -> dict:
        p = _probe_screen(hwnd, probes, i)
        log({'event': 'PROBE', 'idx': i, 'clean': p['clean'],
             'hud_words': p['hud_words'][:8]})
        return p

    current = probe(0)
    state['initial'] = current
    idx = 1
    if not current['clean']:
        for combo in ('RETURN', 'SPACE'):
            sent = send_key(combo, log=log)
            time.sleep(6.0)  # la transición de cámara de AC tarda varios segundos
            current = probe(idx)
            state['attempts'].append({'combo': combo, 'sent': sent, 'idx': idx})
            idx += 1
            if current['clean']:
                break
    if not current['clean']:
        # Clic en "Skip" (u otra palabra accionable) según el OCR de la sonda.
        crop = (current.get('meta') or {}).get('crop') or {}
        crop_left, crop_top = int(crop.get('left', 0)), int(crop.get('top', 0))
        target_word = next((w for w in reversed(current.get('words') or [])
                            if str(w.get('text', '')).lower().startswith('skip')), None)
        if target_word is None:
            # sin palabra localizable: clic al centro del área 3D
            target_word = {'x': int(current.get('width', 1822) * 0.55),
                           'y': int(current.get('height', 953) * 0.5), 'text': '(centro)'}
        cx = int(target_word.get('x', 260)) + int(target_word.get('w', 20) or 20) // 2
        cy = int(target_word.get('y', 350)) + int(target_word.get('h', 10) or 10) // 2
        click = _click_at(hwnd, cx, cy, crop_left=crop_left, crop_top=crop_top)
        log({'event': 'CLICK_SKIP', **click, 'word': target_word.get('text')})
        time.sleep(5.0)
        current = probe(idx)
        state['attempts'].append({'click': click, 'word': str(target_word.get('text')),
                                  'client_xy': [cx, cy], 'idx': idx})
        idx += 1
    if not current['clean']:
        # Último recurso: clic al centro del área 3D.
        crop = (current.get('meta') or {}).get('crop') or {}
        cx, cy = int(current.get('width', 1822) * 0.55), int(current.get('height', 953) * 0.5)
        click = _click_at(hwnd, cx, cy, crop_left=int(crop.get('left', 0)),
                          crop_top=int(crop.get('top', 0)))
        log({'event': 'CLICK_CENTER', **click})
        time.sleep(4.0)
        current = probe(idx)
        state['attempts'].append({'click': click, 'word': '(centro)', 'idx': idx})
    state['final_clean'] = current['clean']
    return state


def execute(args: argparse.Namespace) -> dict:
    if not args.i_confirmed_3min_notice:
        raise PipelineError('Falta --i-confirmed-3min-notice')
    require_ac_free('capture_bigstones_live')
    profile_home = Path(args.profile_home)
    profile = Path(args.profile) if args.profile else profile_home / 'Documents' / 'Assetto Corsa'
    run = new_run_dir('bigstones_live', prefix='run')
    output = run / 'capturas'
    output.mkdir(parents=True, exist_ok=True)
    log_path = run / 'capture_log.jsonl'

    def log(record: dict) -> None:
        with log_path.open('a', encoding='utf-8') as f:
            f.write(json.dumps(record, ensure_ascii=False, default=str) + '\n')

    app_info = closeup_app.install(run)
    log({'event': 'APP_INSTALLED', 'sha256': app_info['sha256']})

    race = profile / 'cfg' / 'race.ini'
    backups = run / 'profile_backups'
    backups.mkdir(parents=True, exist_ok=True)
    race_bak = backups / f'race.ini.{sha256_file(race)[:12]}.bak'
    if not race_bak.exists():
        shutil.copy2(race, race_bak)
    personal_before = sha256_file(PERSONAL_RACE) if PERSONAL_RACE.is_file() else None

    # El taskbar nuevo de CSP deja la pantalla "SESSION CONTROL / Skip" tapando
    # la vista en sesión viva (ver run_20261124_145643). Se desactiva SOLO en
    # el perfil aislado de capturas y se restaura al terminar.
    from .common import ini_set_or_add
    gui = profile / 'extension' / 'config' / 'gui.ini'
    gui_bak = backups / f'gui.ini.{sha256_file(gui)[:12]}.bak'
    if not gui_bak.exists():
        shutil.copy2(gui, gui_bak)
    gui.write_bytes(ini_set_or_add(gui.read_bytes(), 'NEW_UI', 'REPLACE_TASKBAR', '0'))
    generated = build_parked_player_race_ini(
        race.read_bytes(), track=args.track, car=args.car, skin=args.skin,
        config_track=args.layout, session_type=1, duration_minutes=10)
    race.write_bytes(generated)
    (run / 'race_ini_generated.ini').write_bytes(generated)

    prep = prepare_profile(profile, run, camera_mode='0', drivable_mode='0',
                           allow_camera_keys=False, closeup_app=True)
    expected_camera = {'camera': read_camera_state(profile).as_dict()}

    env = os.environ.copy()
    env['USERPROFILE'] = str(profile_home)
    lock = acquire('pipeline-run', f'capturas bigstones {args.layout}')
    t0 = time.time()
    write_json(run / 'start.json', {
        'profile': str(profile), 'layout': args.layout, 'run_t0': t0,
        'race_ini_generated_sha256': sha256_file(run / 'race_ini_generated.ini'),
        'camera': expected_camera['camera'], 'prep': prep.get('camera'),
        'views': {k: v for k, v in VIEWS.items()},
    })
    proc = None
    records = []
    result = {'ok': False, 'run_dir': str(run), 'layout': args.layout}
    try:
        proc = subprocess.Popen([str(AC_ROOT / 'acs.exe')], cwd=str(AC_ROOT), env=env,
                                stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                stderr=subprocess.DEVNULL)
        csv_path = _wait_session_csv(profile, t0, timeout_s=150.0)
        if csv_path is None:
            raise PipelineError('La sesión no arrancó: sin CSV de RG_CAL fresco en 150 s')
        log({'event': 'SESSION_READY', 'csv': str(csv_path), 't_rel': round(time.time() - t0, 1)})

        windows = find_ac_windows()
        if len(windows) != 1:
            raise PipelineError(f'Se esperaba una ventana de acs.exe, hay {len(windows)}')
        win = windows[0]
        parked = park_cursor()
        log({'event': 'CURSOR_PARKED', **parked})
        time.sleep(3.0)

        screen_state = _dismiss_session_screen(win.hwnd, run, log)
        result['session_screen'] = screen_state

        cfg_audit = load_config(None)
        view_errors = []
        with topmost(win.hwnd):
            for name, spec in VIEWS.items():
                assert_camera_fixed(profile, expected_camera)
                if not is_foreground(win):
                    focus_window(win.hwnd)
                try:
                    target = ReplayTarget(
                        name=f'{name}_{args.layout}.png', sector=0, pos=0.0,
                        replay_time_s=0.0, lap_time_s=None, segment_offset_s=None,
                        view=spec['view'])
                    ov = dict(spec['overrides'] or {})
                    ov.setdefault('car_forward', START_FORWARD)
                    view_info = _trigger_view(profile, target, log, time.sleep, overrides=ov)
                    focus = wait_for_focus(win, timeout=2.0, min_area_ratio=0.001)
                    if not focus['ok']:
                        raise PipelineError(f'{name}: foco/superposición: {focus.get("reason")}')
                    try:
                        captured = _capture_once(output, target.name, win.hwnd, cfg_audit, log)
                    finally:
                        _release_view(profile, view_info['token'], time.sleep)
                except PipelineError as e:
                    # La vista fallada se registra y se continúa con las demás:
                    # nunca se abortan las tomas restantes por un encuadre.
                    log({'event': 'VIEW_FAIL', 'view': name, 'error': str(e)})
                    view_errors.append({'view': name, 'error': str(e)})
                    continue
                rec = {'name': name, 'label': spec['label'], 'view': spec['view'],
                       'overrides': spec['overrides'],
                       'png': str(output / target.name),
                       'png_sha256': sha256_file(output / target.name),
                       'focus': focus, 'window': inspect_window(win.hwnd).as_dict(),
                       'view_camera': view_info, 'capture': captured,
                       'status': 'PASS' if captured.get('accepted') else 'AUDIT_NO_APROBADO',
                       }
                records.append(rec)
                write_json(run / 'capturas.json', {'layout': args.layout, 'captures': records})
                time.sleep(1.0)
    finally:
        if proc is not None and proc.poll() is None:
            subprocess.run(['taskkill', '/PID', str(proc.pid), '/T', '/F'],
                           capture_output=True, text=True)
            try:
                proc.wait(timeout=15)
            except subprocess.TimeoutExpired:
                pass
        try:
            restore_profile(profile, run)
        except Exception as e:  # la restauración es crítica pero no debe ocultar errores previos
            log({'event': 'RESTORE_FAIL', 'error': str(e)})
        for b in backups.glob('gui.ini.*.bak'):
            shutil.copy2(b, gui)
        try:
            closeup_app.remove(run)
        except Exception as e:
            log({'event': 'APP_REMOVE_FAIL', 'error': str(e)})
        release('pipeline-run')

    log_path_txt = profile / 'logs' / 'log.txt'
    if log_path_txt.exists():
        shutil.copy2(log_path_txt, run / 'ac_log.txt')
    personal_after = sha256_file(PERSONAL_RACE) if PERSONAL_RACE.is_file() else None
    result.update({
        'ok': bool(records) and all(r['view_camera'].get('ok') for r in records),
        'captures': records, 'view_errors': view_errors,
        'personal_race_intact': personal_before == personal_after,
        'app_sha256': app_info['sha256'],
    })
    write_json(run / 'result.json', result)
    return result


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument('--execute', action='store_true')
    ap.add_argument('--i-confirmed-3min-notice', action='store_true')
    ap.add_argument('--profile-home', default=r'C:\Users\Lucas\AppData\Local\Temp\opencode\ac_v2_profile')
    ap.add_argument('--profile', default='')
    ap.add_argument('--track', default='rio_grande_varpilot')
    ap.add_argument('--layout', default='var_a_bigstones')
    ap.add_argument('--car', default='ks_audi_a1s1')
    ap.add_argument('--skin', default='00_sepang_blue_pearl_effect_br')
    args = ap.parse_args()
    if not args.execute:
        print(json.dumps({'mode': 'plan', 'layout': args.layout,
                          'views': list(VIEWS), 'profile': str(DEFAULT_PROFILE)}, indent=2))
        return 0
    print(json.dumps(execute(args), ensure_ascii=False, indent=2))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
