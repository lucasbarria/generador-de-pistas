"""Prepara y (opcionalmente) ejecuta prueba AI de variantes en AC.

No abre AC por defecto. Con --execute abre AC: el llamador debe haber avisado
3 minutos antes en el chat y respetar lock/perfil aislado/race.ini personal.

Captura telemetría copiando CSVs rg_cal/rg_telemetria del perfil aislado a un
run dir por variante/repetición, luego genera docs/pipeline/TELEMETRIA_VARIANTES.md.
"""
from __future__ import annotations

import argparse
import json
import shutil
import time
from dataclasses import fields
from pathlib import Path

from .ac_lock import require_ac_free
from .ac_session import ac_session
from .common import (ROOT, PipelineError, ini_get, ini_set, ini_set_or_add,
                     new_run_dir, sha256_file, write_json)
from .race_config import write_ai_profile, PERSONAL_RACE
from .session_profile import DEFAULT_PROFILE, prepare_profile, restore_profile
from .variant_telemetry import analyze_run, load_csv, write_report


DEFAULT_TRACKS = Path(r"D:\steam\steamapps\common\assettocorsa\content\tracks")
DEFAULT_TRACK = "rio_grande_varpilot"

# Preferimos SIEMPRE la telemetría del auto IA (índice 1), no la del jugador.
AI_TELEMETRY_PATTERNS = ("rg_telemetria_ai_*.csv", "rg_cal_ai_*.csv")
LEGACY_TELEMETRY_PATTERNS = ("rg_telemetria_*.csv", "rg_cal_*.csv")
ALL_TELEMETRY_PATTERNS = AI_TELEMETRY_PATTERNS + LEGACY_TELEMETRY_PATTERNS


def _is_fresh(path: Path, since_epoch: float | None) -> bool:
    if since_epoch is None:
        return True
    return path.stat().st_mtime >= since_epoch - 2


def _copy_csvs(src: Path, dst: Path, *, since_epoch: float | None = None,
               patterns: tuple[str, ...] = ALL_TELEMETRY_PATTERNS) -> list[Path]:
    """Copia CSV frescos y no vacíos; nunca copia CSV de 0 bytes."""
    dst.mkdir(parents=True, exist_ok=True)
    copied = []
    for pat in patterns:
        for f in sorted(src.glob(pat)):
            if not f.is_file() or f.stat().st_size <= 0:
                continue
            if not _is_fresh(f, since_epoch):
                continue
            target = dst / f.name
            # El destino es un run dir nuevo; refrescar en cada poll para no
            # congelar el sidecar en el estado inicial de acMain.
            shutil.copy2(f, target)
            copied.append(target)
    # Sidecars de disponibilidad real de canales del auto IA.
    for f in sorted(src.glob("*.channels.json")):
        if not _is_fresh(f, since_epoch):
            continue
        target = dst / f.name
        shutil.copy2(f, target)
        copied.append(target)
    return sorted(set(copied))


def _latest_csv(src: Path, patterns: str | tuple[str, ...] | list[str]) -> Path | None:
    pats = (patterns,) if isinstance(patterns, str) else tuple(patterns)
    for pat in pats:
        files = [f for f in src.glob(pat) if f.is_file() and f.stat().st_size > 0]
        if files:
            return max(files, key=lambda p: p.stat().st_mtime)
    return None


def prepare_plan(args: argparse.Namespace) -> dict:
    runs = []
    matrix = getattr(args, "matrix", "")
    if matrix:
        for item in matrix.split(","):
            item = item.strip()
            if not item:
                continue
            variant, layout, reps = item.split(":")
            for rep in range(1, int(reps) + 1):
                runs.append({"variant": variant.strip(), "layout": layout.strip(), "repeat": rep})
    else:
        variants = [v.strip() for v in args.variants.split(",") if v.strip()]
        for v in variants:
            for rep in range(1, args.repeats + 1):
                runs.append({"variant": v, "layout": f"{v}_bigstones" if args.bigstones else v, "repeat": rep})
    plan = {
        "track": args.track,
        "car": args.car,
        "skin": args.skin,
        "ai_level": args.ai_level,
        "ai_count": args.ai_count,
        "laps": args.laps,
        "repeats": args.repeats,
        "bigstones": args.bigstones,
        "matrix": matrix,
        "runs": runs,
        "notes": [
            "No abre AC sin --execute.",
            "Antes de --execute: avisar 3 minutos en chat y confirmar que Lucas no esta manejando.",
            "Hz real se reporta desde CSV; no se maquilla >=50Hz.",
            "AccG real solo si existe canal; si no, derivada marcada desde km/h.",
            "Superficie por rueda en vivo no garantizada; postproceso con cx/cy/cz+KN5.",
            "Cada resumen incluye csv_sha256 para probar CSVs distintos.",
            "La telemetría se lee del auto IA real (índice configurado), nunca del jugador ni de replay.",
            "Se descartan CSV de 0 bytes y se exige movimiento real del auto IA.",
        ],
    }
    return plan

def execute(args: argparse.Namespace) -> dict:
    if not args.i_confirmed_3min_notice:
        raise PipelineError("Falta --i-confirmed-3min-notice. Avisar 3 minutos antes en chat.")
    require_ac_free("run_variant_ai_test.execute")
    run_dir = new_run_dir(f"variant_ai_{args.track}", prefix="run")
    plan = prepare_plan(args)
    write_json(run_dir / "plan.json", plan)
    summaries = []
    profile = Path(args.profile)
    tracks = Path(args.tracks)
    for spec in plan["runs"]:
        layout = spec["layout"]
        variant = spec["variant"]
        rep = spec["repeat"]
        sub = run_dir / f"{layout}_{variant}_rep{rep}"
        if sub.exists():
            # should not happen; keep unique
            i=2
            while (run_dir / f"{layout}_{variant}_rep{rep}_{i}").exists():
                i+=1
            sub = run_dir / f"{layout}_{variant}_rep{rep}_{i}"
        sub.mkdir(parents=True, exist_ok=True)
        require_ac_free(f"run_variant_ai_test.{layout}.{variant}.rep{rep}")
        personal_before = sha256_file(PERSONAL_RACE) if PERSONAL_RACE.is_file() else None
        prof = prepare_profile(profile, sub, closeup_app=False)
        # Configuración del app que lee el auto IA (índice 1). Nunca el jugador.
        ai_cfg = profile / "cfg" / "rg_ai_telemetry.ini"
        ai_cfg.write_text(
            "[RG_AI_TELEMETRY]\nCAR=%d\nHZ=%g\n" % (args.ai_car, args.sample_hz),
            encoding="utf-8")
        pyini = profile / "cfg" / "python.ini"
        if pyini.is_file():
            pyb = pyini.read_bytes()
            # Los apps históricos leen el auto 0 (jugador): se apagan para que
            # ningún CSV del jugador pueda confundirse con telemetría IA.
            for app in ("RG_TELEMETRIA", "RG_CAL"):
                if ini_get(pyb, app, "ACTIVE") is not None:
                    pyb = ini_set(pyb, app, "ACTIVE", "0")
            pyb = ini_set_or_add(pyb, "RG_AI_TELEMETRY", "ACTIVE", "1")
            pyini.write_bytes(pyb)
        race_info = write_ai_profile(profile, sub, track=args.track, car=args.car, skin=args.skin,
                                     ai_count=args.ai_count, laps=args.laps, ai_level=args.ai_level,
                                     config_track=layout)
        race_info["requested_layout"] = layout
        race_info["python_ini"] = str(pyini)
        race_info["ai_telemetry_config"] = str(ai_cfg)
        race_info["ai_car"] = args.ai_car
        race_info["sample_hz_target"] = args.sample_hz
        write_json(sub / "race_profile.json", race_info)
        # launch AC; user/agent must have given 3 min notice before calling execute
        run_t0 = time.time()
        with ac_session(profile_home=profile, run_dir=sub) as acs:
            write_json(sub / "ac_session_start.json", {"pid": acs.pid, "profile": str(profile), "layout": layout, "run_t0": run_t0})
            # Espera por CSV IA establishment: el launcher puede informar exit
            # antes de que CSP inicialice Python, así que NO se rompe solo por
            # poll(). Se termina cuando el CSV deja de crecer durante 20 s.
            last_sig = None
            stable_since = None
            exit_recorded = False
            while time.time() - run_t0 < args.timeout_s:
                _copy_csvs(profile / "out", sub / "telemetry", since_epoch=run_t0)
                ai_files = [f for f in (sub / "telemetry").glob("rg_*_ai_*.csv")
                            if f.is_file() and f.stat().st_size > 1000]
                sig = tuple((f.name, f.stat().st_size, round(f.stat().st_mtime, 1))
                            for f in sorted(ai_files))
                if ai_files and time.time() - run_t0 > 45.0:
                    if sig != last_sig:
                        last_sig, stable_since = sig, time.time()
                    elif stable_since is not None and time.time() - stable_since > 20.0:
                        break
                else:
                    last_sig, stable_since = None, None
                if acs.proc and acs.proc.poll() is not None and not exit_recorded:
                    write_json(sub / "ac_exit.json", {"poll": acs.proc.poll(), "t": time.time()})
                    exit_recorded = True
                time.sleep(args.poll_s)
            _copy_csvs(profile / "out", sub / "telemetry", since_epoch=run_t0)
            # diagnostic listing
            out_dir = profile / "out"
            listing = []
            if out_dir.exists():
                for f in sorted(out_dir.glob("*")):
                    st=f.stat()
                    listing.append({"name":f.name,"size":st.st_size,"mtime":st.st_mtime,"fresh":st.st_mtime>=run_t0-2})
            write_json(sub / "profile_out_listing.json", listing)
        restore_profile(profile, sub)
        # AC cierra procesos hijo de forma asíncrona: dar tiempo antes de la
        # siguiente corrida para evitar el 0xC0000005 por carrera de archivos.
        time.sleep(3.0)
        personal_after = sha256_file(PERSONAL_RACE) if PERSONAL_RACE.is_file() else None
        if personal_before != personal_after:
            raise PipelineError("race.ini personal cambió durante prueba AI")
        csv_path = (_latest_csv(sub / "telemetry", AI_TELEMETRY_PATTERNS)
                    or _latest_csv(sub / "telemetry", LEGACY_TELEMETRY_PATTERNS))
        if csv_path is None:
            summaries.append({"variant": variant, "layout": layout, "repeat": rep,
                              "ok": False, "reason": "no fresh non-empty CSV copied during this run"})
            continue
        s = analyze_run(csv_path, layout=layout, variant=variant, repeat=rep)
        sdict = s.as_dict()
        sdict["freshness_filter_epoch"] = run_t0
        sdict["csv_sha256"] = sha256_file(csv_path)
        sdict["csv_mtime"] = csv_path.stat().st_mtime

        source = ("ai_car" if csv_path.name.startswith(("rg_telemetria_ai_", "rg_cal_ai_"))
                  else "player_car_legacy")
        rows = load_csv(csv_path)
        kmh_vals, pos_vals = [], []
        for row in rows:
            try:
                kmh_vals.append(float(row["kmh"]))
            except Exception:
                pass
            try:
                pos_vals.append(float(row["pos"]))
            except Exception:
                pass
        movement = {
            "samples": len(rows),
            "kmh_max": max(kmh_vals) if kmh_vals else None,
            "kmh_mean": (sum(kmh_vals) / len(kmh_vals)) if kmh_vals else None,
            "pos_min": min(pos_vals) if pos_vals else None,
            "pos_max": max(pos_vals) if pos_vals else None,
            "pos_span": (max(pos_vals) - min(pos_vals)) if pos_vals else None,
        }
        sidecar_path = sub / "telemetry" / (csv_path.name + ".channels.json")
        sidecar = None
        if sidecar_path.is_file():
            try:
                sidecar = json.loads(sidecar_path.read_text(encoding="utf-8"))
            except Exception:
                sidecar = None

        reason = None
        if source != "ai_car":
            reason = "CSV is player-car legacy, not AI car"
        elif movement["kmh_max"] is None or movement["kmh_max"] < 5.0:
            reason = "AI car did not move (kmh_max < 5)"
        elif movement["pos_span"] is None or movement["pos_span"] < 0.05:
            reason = "AI car position did not advance (pos_span < 0.05)"
        sdict.update({
            "source": source,
            "movement": movement,
            "channels_sidecar": sidecar,
            "ok": reason is None,
            "reason": reason,
        })
        write_json(sub / "summary.json", sdict)
        summaries.append(sdict)
    report = ROOT / "docs" / "pipeline" / "TELEMETRIA_VARIANTES.md"
    assets = ROOT / "docs" / "pipeline" / "telemetria_assets"
    # Solo resúmenes válidos alimentan el informe; se filtran claves desconocidas.
    from .variant_telemetry import RunSummary
    allowed = {f.name for f in fields(RunSummary)}
    run_objs = [RunSummary(**{k: v for k, v in s.items() if k in allowed})
                for s in summaries if s.get("ok") and "channels" in s]
    if run_objs:
        write_report(run_objs, report, assets)
    result = {"ok": bool(summaries) and all(s.get("ok") for s in summaries),
              "run_dir": str(run_dir), "summaries": summaries, "report": str(report)}
    write_json(run_dir / "result.json", result)
    return result


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--track", default=DEFAULT_TRACK)
    ap.add_argument("--variants", default="var_a,var_b")
    ap.add_argument("--repeats", type=int, default=2)
    ap.add_argument("--matrix", default="", help="variant:layout:repeats, ... overrides variants/repeats")
    ap.add_argument("--laps", type=int, default=2)
    ap.add_argument("--ai-level", type=int, default=95)
    ap.add_argument("--ai-count", type=int, default=1)
    ap.add_argument("--ai-car", type=int, default=1,
                    help="Índice del auto IA a telemetricar (1 = primer IA; 0 = jugador, solo diagnóstico)")
    ap.add_argument("--sample-hz", type=float, default=50.0,
                    help="Frecuencia objetivo real del app de telemetría IA")
    ap.add_argument("--car", default="ks_audi_a1s1")
    ap.add_argument("--skin", default="00_sepang_blue_pearl_effect_br")
    ap.add_argument("--profile", default=str(DEFAULT_PROFILE))
    ap.add_argument("--tracks", default=str(DEFAULT_TRACKS))
    ap.add_argument("--bigstones", action="store_true", default=True)
    ap.add_argument("--no-bigstones", dest="bigstones", action="store_false")
    ap.add_argument("--timeout-s", type=int, default=900)
    ap.add_argument("--poll-s", type=float, default=5.0)
    ap.add_argument("--execute", action="store_true")
    ap.add_argument("--i-confirmed-3min-notice", action="store_true")
    ap.add_argument("--plan-out", default="")
    args = ap.parse_args()
    plan = prepare_plan(args)
    if args.plan_out:
        write_json(Path(args.plan_out), plan)
    if not args.execute:
        print(json.dumps({"mode": "plan", "plan": plan, "execute_command":
                          "python -m tools.pipeline.run_variant_ai_test --execute --i-confirmed-3min-notice --matrix var_a:var_a:3,var_b:var_b:3,var_a:var_a_bigstones:2 --laps 2 --ai-level 95 --ai-car 1 --sample-hz 50"},
                         ensure_ascii=False, indent=2))
        return 0
    res = execute(args)
    print(json.dumps(res, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
