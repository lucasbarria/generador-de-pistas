"""Smoke aislado de telemetría del auto IA real en AC.

Diferencia respecto de ``run_variant_ai_test``: NO llama a ``prepare_profile``
(ni toca camera_manager.ini/controls.ini) y NO usa ``ac_session``. Se usa para
aislar el crash 0xC0000005 del runner y validar el app ``rg_ai_telemetry``.

Requiere aviso previo de 3 minutos, lock libre y perfil aislado.
"""
from __future__ import annotations

import argparse
import csv
import json
import os
import shutil
import subprocess
import time
from pathlib import Path

from .ac_lock import acquire, release, require_ac_free
from .common import (PipelineError, ini_get, ini_set, ini_set_or_add,
                     new_run_dir, sha256_file, write_json)
from .race_config import PERSONAL_RACE, build_ai_race_ini
from .session_profile import DEFAULT_PROFILE
from .shm_sampler import SharedMemorySampler
from .win32_window import find_ac_windows, focus_window, is_foreground

AC_ROOT = Path(r"D:\steam\steamapps\common\assettocorsa")
AI_PATTERNS = ("rg_telemetria_ai_*.csv", "rg_cal_ai_*.csv")


def _copy_fresh(src: Path, dst: Path, t0: float) -> list[dict]:
    dst.mkdir(parents=True, exist_ok=True)
    out = []
    for pat in AI_PATTERNS + ("*.channels.json",):
        for f in sorted(src.glob(pat)):
            st = f.stat()
            if st.st_size <= 0 or st.st_mtime < t0 - 2:
                continue
            target = dst / f.name
            # Destino siempre dentro de un run dir nuevo: refrescar para que
            # sidecars y cola de CSV reflejen el estado final de la sesión.
            shutil.copy2(f, target)
            out.append({"name": f.name, "size": target.stat().st_size,
                        "sha256": sha256_file(target)})
    return sorted(out, key=lambda d: d["name"])


def _lap_wraps(csv_path: Path) -> int:
    """Cuenta cruces de meta (pos baja bruscamente) en el CSV vivo del auto IA."""
    wraps = 0
    prev = None
    try:
        with csv_path.open('r', encoding='utf-8', errors='replace', newline='') as f:
            reader = csv.DictReader(f)
            for row in reader:
                try:
                    p = float(row.get('pos', ''))
                except (TypeError, ValueError):
                    continue
                if prev is not None and p + 0.5 < prev:
                    wraps += 1
                prev = p
    except OSError:
        pass
    return wraps


def execute(args: argparse.Namespace) -> dict:
    if not args.i_confirmed_3min_notice:
        raise PipelineError("Falta --i-confirmed-3min-notice")
    require_ac_free("smoke_ai_telemetry")
    profile_home = Path(args.profile_home)
    profile = Path(args.profile) if args.profile else profile_home / "Documents" / "Assetto Corsa"
    run = new_run_dir("smoke_ai_telemetry", prefix="run")
    backups = run / "backups"
    backups.mkdir(parents=True, exist_ok=True)

    race = profile / "cfg" / "race.ini"
    pyini = profile / "cfg" / "python.ini"
    video = profile / "cfg" / "video.ini"
    gui = profile / "extension" / "config" / "gui.ini"
    for p in (race, pyini, video, gui):
        dst = backups / f"{p.name}.{sha256_file(p)[:12]}.bak"
        if not dst.exists():
            shutil.copy2(p, dst)

    personal_before = sha256_file(PERSONAL_RACE) if PERSONAL_RACE.is_file() else None
    pyb = pyini.read_bytes()
    for app in ("RG_TELEMETRIA", "RG_CAL"):
        if ini_get(pyb, app, "ACTIVE") is not None:
            pyb = ini_set(pyb, app, "ACTIVE", "0")
    pyini.write_bytes(ini_set_or_add(pyb, "RG_AI_TELEMETRY", "ACTIVE", "1"))
    # El lector externo usa acpmf_physics/shared memory (física), no un app
    # Python dentro del juego: muestreo propio a 50 Hz sin depender de FPS.
    pyini.write_bytes(ini_set_or_add(pyini.read_bytes(),
                                     "RG_SHARED_MEMORY_READER", "ACTIVE", "0"))
    # Quitarse apps de UI innecesarias reduce la carga por frame del perfil
    # aislado de telemetría (no se toca el perfil personal).
    for app in ("CHAT", "GMETER"):
        if ini_get(pyb, app, "ACTIVE") is not None:
            pyini.write_bytes(ini_set(pyini.read_bytes(), app, "ACTIVE", "0"))

    # El app Python muestrea una vez por frame: con la configuración gráfica
    # alta del perfil aislado solo daba ~42 Hz reales. Esta configuración es
    # SOLO del perfil aislado de telemetría; se restaura al terminar y no
    # afecta a las capturas visuales ni al perfil personal.
    vb = video.read_bytes()
    for section, key, value in (
        ("ASSETTOCORSA", "WORLD_DETAIL", "0"),
        ("CUBEMAP", "SIZE", "128"),
        ("EFFECTS", "RENDER_SMOKE_IN_MIRROR", "0"),
        ("EFFECTS", "SMOKE", "0"),
        ("MIRROR", "SIZE", "128"),
        ("POST_PROCESS", "DOF", "0"),
        ("POST_PROCESS", "ENABLED", "0"),
        ("POST_PROCESS", "FXAA", "0"),
        ("POST_PROCESS", "GLARE", "0"),
        ("POST_PROCESS", "HEAT_SHIMMER", "0"),
        ("POST_PROCESS", "QUALITY", "0"),
        ("POST_PROCESS", "RAYS_OF_GOD", "0"),
        ("REFRESH", "VALUE", "0"),
        ("VIDEO", "AAQUALITY", "0"),
        ("VIDEO", "AASAMPLES", "0"),
        ("VIDEO", "ANISOTROPIC", "1"),
        ("VIDEO", "FPS_CAP_MS", "0"),
        ("VIDEO", "FULLSCREEN", "0"),
        ("VIDEO", "HEIGHT", "480"),
        ("VIDEO", "SHADOW_MAP_SIZE", "256"),
        ("VIDEO", "VSYNC", "0"),
        ("VIDEO", "WIDTH", "640"),
    ):
        vb = ini_set_or_add(vb, section, key, value)
    video.write_bytes(vb)
    video_sha = sha256_file(video)

    gb = gui.read_bytes()
    for section, key, value in (
        ("NEW_UI", "SIMPLIFIED_RENDER", "1"),
    ):
        gb = ini_set_or_add(gb, section, key, value)
    gui.write_bytes(gb)
    gui_sha = sha256_file(gui)

    ai_cfg = profile / "cfg" / "rg_ai_telemetry.ini"
    ai_cfg.write_text("[RG_AI_TELEMETRY]\nCAR=%d\nHZ=%g\n" % (args.ai_car, args.sample_hz),
                      encoding="utf-8")
    generated_race = build_ai_race_ini(
        race.read_bytes(), track=args.track, car=args.car, skin=args.skin,
        ai_count=1, laps=args.laps, ai_level=args.ai_level,
        config_track=args.layout, session_type=args.session_type,
        spawn_set=args.spawn_set)
    race.write_bytes(generated_race)
    (run / "race_ini_generated.ini").write_bytes(generated_race)
    race_gen_sha = sha256_file(run / "race_ini_generated.ini")

    env = os.environ.copy()
    env["USERPROFILE"] = str(profile_home)
    lock = acquire("pipeline-run", "smoke telemetría IA real")
    t0 = time.time()
    log = {"profile": str(profile), "layout": args.layout, "run_t0": t0,
           "ai_car": args.ai_car, "sample_hz": args.sample_hz,
           "session_type": args.session_type, "spawn_set": args.spawn_set,
           "race_ini_generated_sha256": race_gen_sha,
           "video_ini_telemetry_sha256": video_sha,
           "gui_ini_telemetry_sha256": gui_sha}
    write_json(run / "start.json", log)
    proc = None
    shm = None
    shm_info = None
    try:
        proc = subprocess.Popen([str(AC_ROOT / "acs.exe")], cwd=str(AC_ROOT), env=env,
                                stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                stderr=subprocess.DEVNULL)
        if args.shm_sample:
            shm = SharedMemorySampler(run / "shm" / "rg_telemetria_shared.csv",
                                      poll_hz=args.shm_poll_hz,
                                      stop_after_s=args.timeout_s - 10)
            shm.start()
        copied = []
        deadline = t0 + args.timeout_s
        last_sig = None
        stable_since = None
        exit_recorded = False
        focus_events = []
        last_focus_state = None
        while time.time() < deadline:
            # AC no larga la cuenta mientras otra ventana tiene el foco.
            windows = find_ac_windows()
            ac_win = next((w for w in windows if is_foreground(w)), None)
            if ac_win is None and windows:
                focus = focus_window(windows[0].hwnd)
                event = {"t": round(time.time() - t0, 1), "hwnd": windows[0].hwnd,
                         "foreground_before": focus.get("foreground_before"),
                         "foreground_after": focus.get("foreground"), "ok": focus.get("ok")}
                if event != last_focus_state:
                    focus_events.append(event)
                    last_focus_state = event
            copied = _copy_fresh(profile / "out", run / "telemetry", t0)
            ai_files = [f for f in (run / "telemetry").glob("rg_*_ai_*.csv")
                        if f.is_file() and f.stat().st_size > 1000]
            sig = tuple((f.name, f.stat().st_size, round(f.stat().st_mtime, 1))
                        for f in sorted(ai_files))
            if ai_files and time.time() - t0 > 45.0:
                # Con DURATION_MINUTES > 0 el IA sigue vuelta tras vuelta: se
                # corta en cuanto registra las vueltas pedidas (cruces de meta).
                laps_csv = [f for f in ai_files if f.name.startswith('rg_telemetria_ai_')]
                if laps_csv:
                    wraps = _lap_wraps(max(laps_csv, key=lambda p: p.stat().st_mtime))
                    if wraps >= args.laps:
                        write_json(run / "laps_done.json",
                                   {"wraps": wraps, "target": args.laps,
                                    "t_rel": round(time.time() - t0, 1)})
                        break
                if sig != last_sig:
                    last_sig, stable_since = sig, time.time()
                elif stable_since is not None and time.time() - stable_since > 20.0:
                    break
            else:
                last_sig, stable_since = None, None
            poll = proc.poll()
            if poll is not None and not exit_recorded:
                write_json(run / "ac_exit.json", {"poll": poll, "t": time.time()})
                exit_recorded = True
            time.sleep(args.poll_s)
        copied = _copy_fresh(profile / "out", run / "telemetry", t0)
        if shm is not None:
            shm.stop()
            shm.join(timeout=5)
            shm_info = shm.sidecar(run / "shm" / "rg_telemetria_shared.channels.json")
    finally:
        if shm is not None and shm.is_alive():
            shm.stop()
        if proc is not None and proc.poll() is None:
            subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"],
                           capture_output=True, text=True)
            try:
                proc.wait(timeout=15)
            except subprocess.TimeoutExpired:
                pass
        # Restaurar por contenido, sin depender del nombre calculado arriba.
        for b in backups.glob("race.ini.*.bak"):
            shutil.copy2(b, race)
        for b in backups.glob("python.ini.*.bak"):
            shutil.copy2(b, pyini)
        for b in backups.glob("video.ini.*.bak"):
            shutil.copy2(b, video)
        for b in backups.glob("gui.ini.*.bak"):
            shutil.copy2(b, gui)
        release("pipeline-run")
        time.sleep(1.0)

    log_path = profile / "logs" / "log.txt"
    log_text = log_path.read_text(encoding="utf-8", errors="replace") if log_path.exists() else ""
    if log_text:
        (run / "ac_log.txt").write_text(log_text, encoding="utf-8")
    tail = log_text[-1500:]
    personal_after = sha256_file(PERSONAL_RACE) if PERSONAL_RACE.is_file() else None
    result = {"run_dir": str(run), "copied": copied, "poll": proc.poll() if proc else None,
              "personal_race_intact": personal_before == personal_after,
              "session_type": args.session_type, "spawn_set": args.spawn_set,
              "race_ini_generated_sha256": race_gen_sha,
              "video_ini_telemetry_sha256": video_sha,
              "gui_ini_telemetry_sha256": gui_sha,
              "shm": shm_info, "focus_events": focus_events, "log_tail": tail}
    write_json(run / "result.json", result)
    return result


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--execute", action="store_true")
    ap.add_argument("--i-confirmed-3min-notice", action="store_true")
    ap.add_argument("--profile-home", default=r"C:\Users\Lucas\AppData\Local\Temp\opencode\ac_v2_profile")
    ap.add_argument("--profile", default="")
    ap.add_argument("--track", default="rio_grande_varpilot")
    ap.add_argument("--layout", default="var_a")
    ap.add_argument("--car", default="ks_audi_a1s1")
    ap.add_argument("--skin", default="00_sepang_blue_pearl_effect_br")
    ap.add_argument("--laps", type=int, default=2)
    ap.add_argument("--ai-level", type=int, default=95)
    ap.add_argument("--ai-car", type=int, default=1)
    ap.add_argument("--sample-hz", type=float, default=50.0)
    ap.add_argument("--session-type", type=int, default=3,
                    help="2=clasificación (sin semáforo), 3=carrera")
    ap.add_argument("--spawn-set", default='START')
    ap.add_argument("--timeout-s", type=int, default=300)
    ap.add_argument("--poll-s", type=float, default=5.0)
    ap.add_argument("--shm-sample", action="store_true",
                    help="Muestrear también acpmf_physics externamente (evidencia de Hz y AI)")
    ap.add_argument("--shm-poll-hz", type=float, default=200.0)
    args = ap.parse_args()
    if not args.execute:
        print(json.dumps({"mode": "plan", "args": vars(args)}, indent=2))
        return 0
    print(json.dumps(execute(args), ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
