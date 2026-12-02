"""Matriz var_a/var_b/bigstones con telemetría IA real (derivada del smoke).

Usa el mismo camino que ``smoke_ai_telemetry`` (perfil aislado, lock, TYPE=2,
foco forzado, copia de CSV frescos y restauración). La IA de AC se retira tras
1 vuelta en este tramo (sin pit lane), así que cada corrida de N vueltas se
compone de N sesiones consecutivas idénticas (mismo auto/setup/IA/perfil);
los tramos parados se recortan y los cruces de meta se acumulan. Genera el
informe con gráficos solo con corridas válidas. Nunca abre AC sin --execute y
aviso previo de 3 minutos.
"""
from __future__ import annotations

import argparse
import json
import time
from dataclasses import fields
from pathlib import Path

from .ac_lock import require_ac_free
from .common import ROOT, PipelineError, new_run_dir, sha256_file, write_json
from .smoke_ai_telemetry import execute as smoke_execute
from .variant_telemetry import RunSummary, analyze_run, write_report


def _parse_matrix(spec: str) -> list[dict]:
    runs = []
    for item in spec.split(","):
        item = item.strip()
        if not item:
            continue
        variant, layout, reps = item.split(":")
        for rep in range(1, int(reps) + 1):
            runs.append({"variant": variant.strip(), "layout": layout.strip(), "repeat": rep})
    return runs


def _movement(csv_path: Path) -> tuple[dict, float | None, int]:
    import csv as _csv
    rows = []
    with csv_path.open("r", encoding="utf-8", errors="replace", newline="") as f:
        rows = list(_csv.DictReader(f))
    kmh, pos = [], []
    for r in rows:
        try:
            kmh.append(float(r["kmh"]))
        except Exception:
            pass
        try:
            pos.append(float(r["pos"]))
        except Exception:
            pass
    wraps = 0
    for a, b in zip(pos, pos[1:]):
        if b + 0.5 < a:
            wraps += 1
    hz = None
    ts = []
    for r in rows:
        try:
            ts.append(float(r["t"]))
        except Exception:
            pass
    if len(ts) > 2:
        dt = [b - a for a, b in zip(ts, ts[1:]) if 0 < b - a < 5]
        if dt:
            hz = 1.0 / (sum(dt) / len(dt))
    return ({
        "samples": len(rows),
        "kmh_max": max(kmh) if kmh else None,
        "kmh_mean": (sum(kmh) / len(kmh)) if kmh else None,
        "pos_min": min(pos) if pos else None,
        "pos_max": max(pos) if pos else None,
        "pos_span": (max(pos) - min(pos)) if pos else None,
        "lap_wraps": wraps,
        "hz_real_declared": hz,
    }, hz, len(rows))


def execute(args: argparse.Namespace) -> dict:
    if not args.i_confirmed_3min_notice:
        raise PipelineError("Falta --i-confirmed-3min-notice")
    require_ac_free("run_variant_ai_matrix")
    batch = new_run_dir("variant_ai_matrix", prefix="run")
    sessions_per_cell = max(1, (args.laps + args.laps_per_session - 1) // args.laps_per_session)
    plan = {"matrix": args.matrix, "runs": _parse_matrix(args.matrix),
            "laps_per_cell": args.laps, "laps_per_session": args.laps_per_session,
            "sessions_per_cell": sessions_per_cell,
            "laps_note": "La IA de AC se retira tras 1 vuelta en este tramo "
                          "(sin pit lane); cada celda de N vueltas se compone de "
                          "N sesiones consecutivas identicas y se declara.",
            "ai_level": args.ai_level, "ai_car": args.ai_car,
            "sample_hz_target": args.sample_hz, "session_type": args.session_type,
            "timeout_s": args.timeout_s,
            "notice": "El aviso de 3 minutos debe darse antes del primer AC y la "
                      "secuencia no debe ser interrumpida por Lucas."}
    write_json(batch / "plan.json", plan)
    summaries = []
    for spec in plan["runs"]:
        layout = spec["layout"]
        tag = f"{spec['variant']}_{layout}_rep{spec['repeat']}"
        sub = batch / tag
        sub.mkdir(parents=True, exist_ok=True)
        cell_csvs: list[Path] = []
        session_infos: list[dict] = []
        cell_fail = None
        first_t0 = None
        for s_i in range(sessions_per_cell):
            require_ac_free(f"matrix.{tag}.s{s_i + 1}")
            ns = argparse.Namespace(
                execute=True, i_confirmed_3min_notice=True,
                profile_home=args.profile_home, profile=args.profile,
                track=args.track, layout=layout, car=args.car, skin=args.skin,
                laps=args.laps_per_session, ai_level=args.ai_level, ai_car=args.ai_car,
                sample_hz=args.sample_hz, session_type=args.session_type,
                spawn_set='START', timeout_s=args.timeout_s, poll_s=args.poll_s,
                shm_sample=False, shm_poll_hz=200.0,
            )
            smoke = smoke_execute(ns)
            write_json(sub / f"smoke_result_s{s_i + 1}.json", smoke)
            try:
                start = json.loads((Path(smoke["run_dir"]) / "start.json").read_text(encoding="utf-8"))
                if first_t0 is None:
                    first_t0 = start["run_t0"]
            except Exception:
                pass
            csvs = [p for p in (Path(smoke["run_dir"]) / "telemetry").glob("rg_telemetria_ai_*.csv")
                    if p.stat().st_size > 1000]
            if not csvs:
                cell_fail = f"sesión {s_i + 1}: sin CSV IA fresco"
                break
            csv_path = max(csvs, key=lambda p: p.stat().st_mtime)
            mv, hz_s, rows_s = _movement(csv_path)
            sidecar_file = csv_path.with_name(csv_path.name + ".channels.json")
            sidecar = json.loads(sidecar_file.read_text(encoding="utf-8")) if sidecar_file.is_file() else None
            session_infos.append({
                "session": s_i + 1, "csv": str(csv_path),
                "sha256": sha256_file(csv_path), "csv_mtime": csv_path.stat().st_mtime,
                "movement": mv, "channels_sidecar": sidecar, "run_dir": smoke["run_dir"],
                "personal_race_intact": smoke.get("personal_race_intact"),
            })
            if mv["kmh_max"] is None or mv["kmh_max"] < 5:
                cell_fail = f"sesión {s_i + 1}: IA no se movió (kmh_max < 5)"
                break
            if mv["lap_wraps"] < 1:
                cell_fail = f"sesión {s_i + 1}: sin cruce de meta"
                break
            if sidecar is None or not sidecar.get("ai_car_present"):
                cell_fail = f"sesión {s_i + 1}: sidecar no confirma auto IA"
                break
            cell_csvs.append(csv_path)
            time.sleep(3)
        if cell_fail is not None or len(cell_csvs) < sessions_per_cell:
            reason = cell_fail or (f"faltan sesiones ({len(cell_csvs)}/{sessions_per_cell})")
            summaries.append({"variant": spec["variant"], "layout": layout,
                              "repeat": spec["repeat"], "ok": False, "reason": reason,
                              "sessions": session_infos})
            continue
        s = analyze_run(cell_csvs, layout=layout, variant=spec["variant"], repeat=spec["repeat"])
        sd = s.as_dict()
        sd.update({
            "source": "ai_car",
            "sessions": session_infos,
            "csv_sha256": [i["sha256"] for i in session_infos],
            "csv_mtime": [i["csv_mtime"] for i in session_infos],
            "freshness_filter_epoch": first_t0,
        })
        reason = None
        m = sd.get("movement") or {}
        if m.get("lap_wraps") is None or m["lap_wraps"] < args.laps:
            reason = f"solo {m.get('lap_wraps')} vuelta(s); se requieren {args.laps}"
        elif args.min_hz_real is not None and sd.get("hz_estimate") is not None \
                and sd["hz_estimate"] < args.min_hz_real:
            reason = f"Hz real {sd['hz_estimate']:.2f} < mínimo {args.min_hz_real}"
        sd["ok"] = reason is None
        sd["reason"] = reason
        write_json(sub / "summary.json", sd)
        summaries.append(sd)
        time.sleep(3.0)

    allowed = {f.name for f in fields(RunSummary)}
    objs = [RunSummary(**{k: v for k, v in s.items() if k in allowed})
            for s in summaries if s.get("ok")]
    report = ROOT / "docs" / "pipeline" / "TELEMETRIA_VARIANTES.md"
    assets = ROOT / "docs" / "pipeline" / "telemetria_assets"
    if objs:
        write_report(objs, report, assets)
    result = {"ok": bool(summaries) and all(s.get("ok") for s in summaries),
              "batch_dir": str(batch), "summaries": summaries,
              "report": str(report) if objs else None,
              "laps_per_cell": args.laps, "sessions_per_cell": sessions_per_cell,
              "laps_note": plan["laps_note"],
              "hz_note": "AC Python se actualiza por frame: la tasa real se mide y se declara; "
                         "no se interpone ni se sintetiza."}
    write_json(batch / "result.json", result)
    return result


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--execute", action="store_true")
    ap.add_argument("--i-confirmed-3min-notice", action="store_true")
    ap.add_argument("--profile-home", default=r"C:\Users\Lucas\AppData\Local\Temp\opencode\ac_v2_profile")
    ap.add_argument("--profile", default="")
    ap.add_argument("--track", default="rio_grande_varpilot")
    ap.add_argument("--car", default="ks_audi_a1s1")
    ap.add_argument("--skin", default="00_sepang_blue_pearl_effect_br")
    ap.add_argument("--matrix", default="var_a:var_a:3,var_b:var_b:3,var_a:var_a_bigstones:2")
    ap.add_argument("--laps", type=int, default=2,
                    help="Vueltas totales por celda")
    ap.add_argument("--laps-per-session", type=int, default=1,
                    help="Vueltas por sesión (la IA de AC se retira tras 1 en este tramo)")
    ap.add_argument("--ai-level", type=int, default=95)
    ap.add_argument("--ai-car", type=int, default=1)
    ap.add_argument("--sample-hz", type=float, default=50.0)
    ap.add_argument("--session-type", type=int, default=2)
    ap.add_argument("--timeout-s", type=int, default=600)
    ap.add_argument("--poll-s", type=float, default=5.0)
    ap.add_argument("--min-hz-real", type=float, default=None,
                    help="Si se da, corridas por debajo de esta tasa real se marcan inválidas")
    args = ap.parse_args()
    if not args.execute:
        print(json.dumps({"mode": "plan", "plan": _parse_matrix(args.matrix),
                          "sessions_per_cell": max(1, (args.laps + args.laps_per_session - 1) // args.laps_per_session)}, indent=2))
        return 0
    print(json.dumps(execute(args), ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
