"""Capturas AC de la cuneta de rio_grande_cuneta_test02 (punto 3, 29/11).

Basado en capture_clima_v3_live.py: sesión con el auto del jugador estacionado en
AC_START_0, encuadres verificados por el app rg_cam_views, [WEATHER] NAME en el
race.ini del perfil aislado. Cuatro vistas: cuneta de cerca a 1,2 m del borde
(de costado y a lo largo), desde adentro de la cuneta a lo largo, y camino
adelante para ver el piso. Solo escribe en el perfil aislado; restaura al
terminar. Nunca se abre AC sin --execute y aviso previo de 3 minutos.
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
from .common import (PipelineError, ini_set_or_add, new_run_dir, sha256_file,
                     write_json)
from .image_audit import load_config
from .ocr import hud_words, run_ocr
from .race_config import PERSONAL_RACE, build_parked_player_race_ini
from .session_profile import (DEFAULT_PROFILE, assert_camera_fixed,
                              prepare_profile, read_camera_state,
                              restore_profile)
from .win32_window import (capture_client, find_ac_windows, focus_window,
                            inspect_window, is_foreground, park_cursor, topmost,
                            wait_for_focus, client_area, move_cursor)

AC_ROOT = Path(r"D:\steam\steamapps\common\assettocorsa")

# Rumbo de marcha en la largada (último recurso: el app usa primero los
# puntos de contacto reales del auto estacionado, como en la corrida v2).
START_FORWARD = [-0.983, 0.0, 0.183]

# Cuatro vistas sobre el tramo de prueba. La cuneta del lado derecho, en la
# largada (cum ~55 m del KN5 test02), esta en lat 2,9-5,5 m: banquina loose
# 2,9-4,4, fondo ditchbot 4,4-4,6 y pared ditchwall 4,6-5,5. El origen del auto
# esta ~0,58 m sobre la calzada, por eso las alturas se compensan.
VIEWS = {
    'cuneta_borde_120': {
        'label': 'cuneta a 1,2 m del borde (de costado)',
        'view': 'window',
        'overrides': {'height_m': 0.60, 'right_m': 3.20, 'ahead_m': 1.20,
                      'look_ahead_m': 1.00, 'look_right_m': 1.30,
                      'look_down_m': 1.40, 'fov': 66},
    },
    'cuneta_borde_120_largo': {
        'label': 'cuneta a 1,2 m del borde (a lo largo)',
        'view': 'window',
        'overrides': {'height_m': 0.60, 'right_m': 3.20, 'ahead_m': 0.0,
                      'look_ahead_m': 9.0, 'look_right_m': 1.30,
                      'look_down_m': 0.80, 'fov': 68},
    },
    'cuneta_dentro_largo': {
        'label': 'desde adentro de la cuneta (a lo largo)',
        'view': 'window',
        'overrides': {'height_m': -0.12, 'right_m': 4.55,  # Claude 1/12: +0,5 m (antes la lente rozaba la pared → franja borrosa) 'ahead_m': 0.0,
                      'look_ahead_m': 10.0, 'look_right_m': 0.0,
                      'look_down_m': 0.15, 'fov': 76},
    },
    # spec3 §10 (Claude 07/12): vistas A/D/E/F del escenario de validación
    'talud_lateral': {
        'label': 'A · talud de costado (desde el camino)',
        'view': 'window',
        'overrides': {'height_m': 0.90, 'right_m': 0.50, 'ahead_m': 0.0,
                      'look_ahead_m': 2.0, 'look_right_m': 8.0,
                      'look_down_m': 0.20, 'fov': 70},
    },
    'vegetacion': {
        'label': 'D · vegetación sobre el talud',
        'view': 'window',
        'overrides': {'height_m': 1.20, 'right_m': 5.50, 'ahead_m': -3.0,
                      'look_ahead_m': 8.0, 'look_right_m': 2.0,
                      'look_down_m': 0.60, 'fov': 70},
    },
    'vista_general': {
        'label': 'F · vista general del tramo',
        'view': 'window',
        'overrides': {'height_m': 3.50, 'right_m': -1.0, 'ahead_m': -6.0,
                      'look_ahead_m': 40.0, 'look_right_m': 2.0,
                      'look_down_m': 2.0, 'fov': 70},
    },
    'charcos': {
        'label': 'agua en la cuneta izquierda y suelo mojado (sesión 2)',
        'view': 'window',
        'overrides': {'height_m': 1.10, 'right_m': 0.8, 'ahead_m': -2.5,
                      'look_ahead_m': 5.5, 'look_right_m': 2.4,
                      'look_down_m': 1.1, 'fov': 66},
    },
    # Claude 09/12: árbol cercano a la izquierda (barba de viejo, inclinación, color de hoja) y carteles a la derecha
    'arbol_cerca': {
        'label': 'árboles de la izquierda de cerca (barba de viejo)',
        'view': 'window',
        'overrides': {'height_m': 2.0, 'right_m': -9.0, 'ahead_m': 30.0,
                      'look_ahead_m': 16.0, 'look_right_m': -9.0,
                      'look_down_m': -1.5, 'fov': 45},
    },
    'arbol_cerca2': {
        'label': 'árboles de la izquierda más adelante',
        'view': 'window',
        'overrides': {'height_m': 2.0, 'right_m': -12.0, 'ahead_m': 50.0,
                      'look_ahead_m': 14.0, 'look_right_m': -10.0,
                      'look_down_m': -1.5, 'fov': 45},
    },
    'carteles': {
        'label': 'carteles puestos a mano (derecha, 30-80 m)',
        'view': 'window',
        'overrides': {'height_m': 1.30, 'right_m': 0.0, 'ahead_m': 0.0,
                      'look_ahead_m': 40.0, 'look_right_m': 0.0,
                      'look_down_m': 0.3, 'fov': 40},
    },
    'camino_adelante': {
        'label': 'camino adelante (piso)',
        'view': 'window',
        'overrides': {'height_m': 2.20, 'right_m': 0.0, 'ahead_m': 0.0,
                      'look_ahead_m': 25.0, 'look_right_m': 0.0,
                      'look_down_m': 1.0, 'fov': 60},
    },
}


def _wait_session_csv(profile: Path, t0: float, timeout_s: float,
                      track: str = '') -> Path | None:
    """Señal de sesión viva: el app RG_CAL escribe filas en out/rg_cal_<pista>_*.csv.

    Claude 30/11 (test27c): en capturas encadenadas el CSV de la corrida anterior
    seguía "fresco" (mtime >= t0 - 2) y pasaba por sesión viva, así que la
    corrida no esperaba su propio AC y abortaba con "hay 0" ventanas (p2/p3/p5).
    Ahora solo cuenta un CSV de ESTA pista escrito DESPUÉS de arrancar.
    """
    out = profile / 'out'
    pattern = f'rg_cal_{track}_*.csv' if track else 'rg_cal_*.csv'
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        for f in sorted(out.glob(pattern)):
            try:
                if f.stat().st_mtime >= t0 and f.stat().st_size > 200:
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
    """Clic izquierdo en coords del área cliente capturada, solo si AC tiene el foco."""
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
    """Descarta la pantalla de inicio de sesión de AC con tecla, clic y sonda OCR."""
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
        # Claude 30/11 (v2): el overlay es el MENU DE PAUSA de AC (barra roja izquierda + SESSION
        # INFORMATION/CONTROL; probe_00 de test10). ESC no lo cerraba. El primer icono de la barra
        # (triángulo "reanudar", ~1,6 % x 16 % del área) vuelve a la sesión. Se prueba ANTES que nada.
        crop = (current.get('meta') or {}).get('crop') or {}
        rx, ry = int(current.get('width', 1920) * 0.016), int(current.get('height', 1080) * 0.163)
        try:
            focus_window(hwnd); time.sleep(0.6)
        except Exception:
            pass
        click = _click_at(hwnd, rx, ry, crop_left=int(crop.get('left', 0)), crop_top=int(crop.get('top', 0)))
        log({'event': 'CLICK_RESUME', **click})
        try:
            _c = client_area(hwnd); move_cursor(_c.left + int(_c.width * 0.72), _c.top + int(_c.height * 0.55))
        except Exception:
            pass
        time.sleep(4.0)
        current = probe(idx)
        state['attempts'].append({'click_resume': click, 'idx': idx})
        idx += 1
        # Tras reanudar queda la vista de cabina (tablero con texto): NO es el menú. Si se sigue con
        # ESC/clics, ESC vuelve a abrir la pausa (run_20261130_161803). Se termina acá.
        if click.get('ok'):
            state['resumed'] = True
            return state
    if not current['clean']:
        # Claude 30/11: el overlay es el menú de pausa (ESC) de AC; ESCAPE lo cierra.
        # El clic en 'Skip' que seguía después podía saltear la sesión.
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
    require_ac_free('capture_clima_v3_live')
    profile_home = Path(args.profile_home)
    profile = Path(args.profile) if args.profile else profile_home / 'Documents' / 'Assetto Corsa'
    run = new_run_dir('cuneta_test02_live', prefix='run')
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
    # la vista en sesión viva. Se desactiva SOLO en el perfil aislado de
    # capturas y se restaura al terminar (igual que en la corrida v2).
    gui = profile / 'extension' / 'config' / 'gui.ini'
    # test33 (Claude 1/12): un limpiador de archivos viejos de Temp borra gui.ini ENTRE
    # corridas (el restore le devuelve el mtime de la copia original y cruza el umbral de
    # edad; pasó el 30/11 18:22 y el 1/12 00:52). Si falta se crea un mínimo: la corrida
    # igual escribe sus claves (REPLACE_TASKBAR / HIDE_*) y al final la restaura de su backup.
    if not gui.is_file():
        gui.parent.mkdir(parents=True, exist_ok=True)
        gui.write_bytes(b'[BASIC]\r\nHIDE_UI=0\r\n')
    gui_bak = backups / f'gui.ini.{sha256_file(gui)[:12]}.bak'
    if not gui_bak.exists():
        shutil.copy2(gui, gui_bak)
    gdata = ini_set_or_add(gui.read_bytes(), 'NEW_UI', 'REPLACE_TASKBAR', '0')
    # v12 (30/11, revisión 11:15): ocultar TODA la UI del CSP durante la sesión
    # para capturas limpias (el menú "SESSION CONTROL/Skip" y el taskbar quedaban
    # encima del encuadre). Solo el perfil aislado; se restaura al terminar.
    # v13 (13:17): HIDE_TASKBAR encendía el panel QoS (fps+reloj arriba);
    # el bloque [HIDE] completo lo apaga ("not available with HIDE_PING_TEXT").
    gdata = ini_set_or_add(gdata, 'BASIC', 'HIDE_UI', '1')
    for _k in ('HIDE_PING_TEXT', 'HIDE_DRIVER_STATUS_MESSAGE',
               'HIDE_SYSTEM_MESSAGES', 'HIDE_TASKBAR', 'HIDE_CONSOLE',
               'HIDE_CPU_OCCUPANCY_MESSAGE'):
        gdata = ini_set_or_add(gdata, 'HIDE', _k, '1')
    gui.write_bytes(gdata)
    generated = build_parked_player_race_ini(
        race.read_bytes(), track=args.track, car=args.car, skin=args.skin,
        config_track=(args.config_track or None), session_type=1, duration_minutes=10)
    generated = ini_set_or_add(generated, 'WEATHER', 'NAME', args.weather)
    # Prueba clima: sol alto (12:30) para sombras cortas. Solo afecta este
    # tramo de prueba (perfil aislado), no el race.ini personal.
    generated = ini_set_or_add(generated, 'LIGHTING', 'SUN_ANGLE',
                               f'{float(args.sun_angle):.2f}')
    generated = ini_set_or_add(generated, 'LIGHTING', '__CM_WEATHER_TYPE',
                               str(args.weather_type))
    if getattr(args, 'rain', 0) > 0:  # sesión 2: lluvia para validar RainFX (claves que escribe Content Manager)
        for _k, _v in (('__CM_RAIN_AMOUNT', args.rain), ('__CM_RAIN_WETNESS', min(1.0, args.rain + 0.2)), ('__CM_RAIN_WATER', args.rain)):
            generated = ini_set_or_add(generated, 'WEATHER', _k, f'{float(_v):.2f}')
    race.write_bytes(generated)
    (run / 'race_ini_generated.ini').write_bytes(generated)

    prep = prepare_profile(profile, run, camera_mode='0', drivable_mode='0',
                           allow_camera_keys=False, closeup_app=True)
    expected_camera = {'camera': read_camera_state(profile).as_dict()}

    env = os.environ.copy()
    env['USERPROFILE'] = str(profile_home)
    lock = acquire('pipeline-run', f'capturas cuneta test02 {args.weather}')
    t0 = time.time()
    write_json(run / 'start.json', {
        'profile': str(profile), 'run_t0': t0,
        'race_ini_generated_sha256': sha256_file(run / 'race_ini_generated.ini'),
        'camera': expected_camera['camera'], 'prep': prep.get('camera'),
        'views': {k: v for k, v in VIEWS.items()},
        'track': args.track, 'weather': args.weather,
    })
    proc = None
    records = []
    result = {'ok': False, 'run_dir': str(run), 'track': args.track,
              'weather': args.weather}
    try:
        proc = subprocess.Popen([str(AC_ROOT / 'acs.exe')], cwd=str(AC_ROOT), env=env,
                                stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                stderr=subprocess.DEVNULL)
        csv_path = _wait_session_csv(profile, t0, timeout_s=150.0, track=args.track)
        if csv_path is None:
            raise PipelineError('La sesión no arrancó: sin CSV de RG_CAL fresco en 150 s')
        log({'event': 'SESSION_READY', 'csv': str(csv_path), 't_rel': round(time.time() - t0, 1)})

        windows = find_ac_windows()
        if len(windows) != 1:
            raise PipelineError(f'Se esperaba una ventana de acs.exe, hay {len(windows)}')
        win = windows[0]
        parked = park_cursor()
        # Claude 30/11: con AC a pantalla completa (0,0) el puntero en (8,8) queda sobre el
        # borde izquierdo y AC despliega la barra de apps + SESSION INFO/CONTROL (el "HUD"
        # de test07-09). Se estaciona en el centro-derecha del área 3D, donde AC no muestra nada.
        try:
            _c = client_area(win.hwnd)
            parked = move_cursor(_c.left + int(_c.width * 0.72), _c.top + int(_c.height * 0.55))
        except Exception as _exc:
            log({'event': 'CURSOR_PARK_FALLBACK', 'reason': str(_exc)})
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
                        name=f'{name}.png', sector=0, pos=0.0,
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
                write_json(run / 'capturas.json', {'captures': records,
                                                   'weather': args.weather})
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
            # test33: mtime fresco al restaurar (el limpiador de Temp borra archivos viejos:
            # devolverle el mtime de Nov-19 hacia que gui.ini desapareciera entre corridas).
            gui.touch()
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
        'personal_race_before': personal_before,
        'personal_race_after': personal_after,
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
    ap.add_argument('--track', default='rio_grande_cuneta_test02')
    ap.add_argument('--config-track', default='')
    ap.add_argument('--car', default='gol_power_n7')
    ap.add_argument('--skin', default='rojo')
    ap.add_argument('--weather', default='8_rio_grande_nublado_v3')
    ap.add_argument('--weather-type', type=int, default=18)
    ap.add_argument('--sun-angle', type=float, default=60.0)
    ap.add_argument('--rain', type=float, default=0.0)
    # Claude 10/12 (auditoría de superficies): vistas extra desde un JSON {nombre: {label, view, overrides}}; con --views-only solo esas
    ap.add_argument('--views-json', default='')
    ap.add_argument('--views-only', action='store_true')
    args = ap.parse_args()
    if args.views_json:
        extra = json.loads(Path(args.views_json).read_text(encoding='utf-8'))
        if args.views_only: VIEWS.clear()
        VIEWS.update(extra)
    if not args.execute:
        print(json.dumps({'mode': 'plan', 'track': args.track,
                          'weather': args.weather, 'views': list(VIEWS),
                          'profile': str(DEFAULT_PROFILE)}, indent=2))
        return 0
    # 10/12: la consola de Windows (cp1252) no imprime '→' de las etiquetas: la captura salía bien pero el proceso terminaba con error
    print(json.dumps(execute(args), ensure_ascii=True, indent=2))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
