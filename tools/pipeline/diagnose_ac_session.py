"""Smoke de diagnóstico: captura la ventana de AC mientras intenta largar.

Abre AC una sola vez con race.ini aislado (SPAWN_SET=START), espera ~40 s y
guarda capturas PrintWindow en un run dir nuevo. No envía teclas, no toca el
perfil personal y cierra AC con taskkill antes de restaurar los cfg.
"""
from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import time
from pathlib import Path

from PIL import Image

from .ac_lock import acquire, release, require_ac_free
from .common import PipelineError, ini_get, ini_set, ini_set_or_add, new_run_dir, sha256_file, write_json
from .race_config import PERSONAL_RACE, build_ai_race_ini
from .session_profile import DEFAULT_PROFILE
from .win32_window import capture_window, find_ac_windows, inspect_window, foreground_hwnd

AC_ROOT = Path(r"D:\steam\steamapps\common\assettocorsa")


def _shot(windows: list, dst: Path) -> list[dict]:
    out = []
    for w in windows:
        try:
            buf, width, height = capture_window(w.hwnd)
            img = Image.frombuffer("RGBA", (width, height), buf, "raw", "BGRA", 0, 1)
            p = dst / f"ac_window_{w.hwnd}_{int(time.time())}.png"
            img.save(p)
            out.append({"hwnd": w.hwnd, "title": w.title, "path": str(p),
                        "size": p.stat().st_size, "width": width, "height": height})
        except Exception as exc:
            out.append({"hwnd": w.hwnd, "title": w.title, "error": str(exc)})
    return out


def execute(args: argparse.Namespace) -> dict:
    if not args.i_confirmed_3min_notice:
        raise PipelineError("Falta --i-confirmed-3min-notice")
    require_ac_free("diagnose_ac_session")
    home = Path(args.profile_home)
    profile = Path(args.profile) if args.profile else home / "Documents" / "Assetto Corsa"
    run = new_run_dir("diagnose_ac_session", prefix="run")
    backups = run / "backups"
    backups.mkdir(parents=True, exist_ok=True)
    race = profile / "cfg" / "race.ini"
    pyini = profile / "cfg" / "python.ini"
    for p in (race, pyini):
        bk = backups / f"{p.name}.{sha256_file(p)[:12]}.bak"
        if not bk.exists():
            shutil.copy2(p, bk)
    before = sha256_file(PERSONAL_RACE) if PERSONAL_RACE.is_file() else None
    pyb = pyini.read_bytes()
    for app in ("RG_TELEMETRIA", "RG_CAL"):
        if ini_get(pyb, app, "ACTIVE") is not None:
            pyb = ini_set(pyb, app, "ACTIVE", "0")
    pyini.write_bytes(ini_set_or_add(pyb, "RG_AI_TELEMETRY", "ACTIVE", "1"))
    (profile / "cfg" / "rg_ai_telemetry.ini").write_text(
        "[RG_AI_TELEMETRY]\nCAR=1\nHZ=50\n", encoding="utf-8")
    race.write_bytes(build_ai_race_ini(
        race.read_bytes(), track=args.track, car=args.car, skin=args.skin,
        ai_count=1, laps=args.laps, ai_level=args.ai_level, config_track=args.layout))

    env = os.environ.copy()
    env["USERPROFILE"] = str(home)
    lock = acquire("pipeline-run", "diagnóstico de sesión AC")
    proc = None
    events = []
    shots = []
    try:
        t0 = time.time()
        write_json(run / "start.json", {"t0": t0, "layout": args.layout, "profile": str(profile)})
        proc = subprocess.Popen([str(AC_ROOT / "acs.exe")], cwd=str(AC_ROOT), env=env,
                                stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                stderr=subprocess.DEVNULL)
        while time.time() - t0 < args.wait_s:
            windows = find_ac_windows()
            fg = foreground_hwnd()
            events.append({"t": round(time.time() - t0, 1),
                           "windows": [w.as_dict() for w in windows],
                           "foreground": fg,
                           "foreground_info": (inspect_window(fg).as_dict() if fg else None)})
            if windows and time.time() - t0 > args.shot_after_s:
                shots.extend(_shot(windows, run))
            poll = proc.poll()
            if poll is not None:
                events[-1]["poll"] = poll
                break
            time.sleep(args.poll_s)
    finally:
        if proc is not None and proc.poll() is None:
            subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"],
                           capture_output=True, text=True)
            try:
                proc.wait(timeout=15)
            except subprocess.TimeoutExpired:
                pass
        for b in backups.glob("race.ini.*.bak"):
            shutil.copy2(b, race)
        for b in backups.glob("python.ini.*.bak"):
            shutil.copy2(b, pyini)
        release("pipeline-run")
        time.sleep(1.0)
    log = profile / "logs" / "log.txt"
    tail = log.read_text(encoding="utf-8", errors="replace")[-2500:] if log.exists() else ""
    after = sha256_file(PERSONAL_RACE) if PERSONAL_RACE.is_file() else None
    result = {"run_dir": str(run), "events": events, "shots": shots,
              "poll": proc.poll() if proc else None,
              "personal_race_intact": before == after, "log_tail": tail}
    write_json(run / "result.json", result)
    return result


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--execute", action="store_true")
    ap.add_argument("--i-confirmed-3min-notice", action="store_true")
    ap.add_argument("--profile-home", default=str(DEFAULT_PROFILE.parent.parent))
    ap.add_argument("--profile", default="")
    ap.add_argument("--track", default="rio_grande_varpilot")
    ap.add_argument("--layout", default="var_a")
    ap.add_argument("--car", default="ks_audi_a1s1")
    ap.add_argument("--skin", default="00_sepang_blue_pearl_effect_br")
    ap.add_argument("--laps", type=int, default=2)
    ap.add_argument("--ai-level", type=int, default=95)
    ap.add_argument("--wait-s", type=int, default=45)
    ap.add_argument("--shot-after-s", type=int, default=25)
    ap.add_argument("--poll-s", type=float, default=5.0)
    args = ap.parse_args()
    if not args.execute:
        print("mode=plan", vars(args))
        return 0
    import json
    print(json.dumps(execute(args), ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
