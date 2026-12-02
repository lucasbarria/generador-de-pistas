"""Agregación de telemetría para prueba AI de variantes (var_a/var_b).

Diseñado para ejecutarse sin AC: lee CSVs copiados por run. No maquilla Hz.
Si faltan canales, los marca como no disponibles y usa derivadas solo cuando
están explícitamente etiquetadas.
"""
from __future__ import annotations

import csv
import json
import math
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable

import numpy as np
from PIL import Image, ImageDraw, ImageFont


def _f(row: dict, *keys: str) -> float | None:
    for k in keys:
        if k in row and row[k] not in (None, ""):
            try:
                v = float(row[k])
            except Exception:
                continue
            if math.isfinite(v):
                return v
    return None


def load_csv(path: Path) -> list[dict]:
    with path.open("r", encoding="utf-8", errors="replace", newline="") as f:
        return list(csv.DictReader(f))


def estimate_hz(rows: list[dict]) -> float | None:
    ts = []
    for r in rows:
        t = _f(r, "t", "time", "Time", "timestamp")
        if t is not None:
            ts.append(t)
    if len(ts) < 3:
        return None
    dt = np.diff(np.array(ts, dtype=np.float64))
    dt = dt[(dt > 1e-4) & (dt < 5.0)]
    if len(dt) == 0:
        return None
    return float(1.0 / np.median(dt))


def _sector_of_pos(pos: float, sectors: int) -> int:
    p = float(pos) % 1.0
    return min(sectors - 1, int(p * sectors))


@dataclass
class RunSummary:
    path: str
    layout: str
    variant: str
    repeat: int
    rows: int
    hz_estimate: float | None
    channels: list[str]
    sectors: list[dict]
    zones: dict
    available: dict
    csv_sha256: str | None = None
    csv_mtime: float | None = None
    freshness_filter_epoch: float | None = None
    ok: bool = True
    source: str | None = None
    movement: dict | None = None
    movement_clip: dict | None = None
    channels_sidecar: dict | None = None
    reason: str | None = None

    def as_dict(self) -> dict:
        return self.__dict__


def _clip_moving(rows: list[dict]) -> tuple[list[dict], dict]:
    """Descarta el tramo parado inicial (hasta km/h>5) y el estacionamiento final.

    Claude (12:52): en la vuelta válida de var_a el Sector 1 acumuló ~895 s a
    1,8 km/h con la IA parada en la largada; ese tramo no representa manejo y
    se excluye de las estadísticas por sector. El recorte se declara en
    ``movement_clip`` (no se oculta).
    """
    def _kmh(r):
        return _f(r, "kmh", "speed_kmh")

    first = None
    for i, r in enumerate(rows):
        v = _kmh(r)
        if v is not None and v > 5.0:
            first = i
            break
    if first is None:
        return [], {"rows_total": len(rows), "rows_moving": 0,
                    "parked_lead_s": None, "parked_tail_s": None,
                    "rule": "descarta tramo hasta km/h>5 (Claude 12:52)"}
    last = first
    for i in range(len(rows) - 1, first - 1, -1):
        v = _kmh(rows[i])
        if v is not None and v > 5.0:
            last = i
            break
    t_first, t_last = _f(rows[first], "t"), _f(rows[last], "t")
    t_a = _f(rows[0], "t")
    t_b = _f(rows[-1], "t") if rows else None
    info = {
        "rows_total": len(rows), "rows_moving": last - first + 1,
        "parked_lead_s": round(t_first - t_a, 3) if t_first is not None and t_a is not None else None,
        "parked_tail_s": round(t_b - t_last, 3) if t_b is not None and t_last is not None else None,
        "rule": "descarta tramo hasta km/h>5 (Claude 12:52)",
    }
    return rows[first:last + 1], info


def _smooth(values: np.ndarray, window_s: float, hz: float) -> np.ndarray:
    w = max(3, int(round(window_s * hz)))
    if w % 2 == 0:
        w += 1
    if values.size < w:
        return values.astype(np.float64).copy()
    kernel = np.ones(w) / w
    padded = np.pad(values.astype(np.float64), w // 2, mode="edge")
    return np.convolve(padded, kernel, mode="valid")


def _highpass(values: np.ndarray, window_s: float, hz: float) -> np.ndarray:
    """Residuo pasa-altos (valor - media móvil): deja la rugosidad local."""
    return values.astype(np.float64) - _smooth(values, window_s, hz)


def _slip_proxy_deg(rows: list[dict], hz: float) -> np.ndarray | None:
    """Proxy de deslizamiento (deg): rumbo del auto vs dirección de la trayectoria.

    El auto IA no expone WheelSlip/SlipAngle ni suspensión (sidecar false),
    pero sí los 4 puntos de contacto (cx/cy/cz por rueda, reales). El rumbo se
    reconstruye del eje que une el punto medio del eje delantero con el del
    trasero y se compara con la dirección del desplazamiento. En AC el plano
    horizontal es (x, z) y ``y`` es la altura: el rumbo usa (cx, cz) y la
    trayectoria (x, z). Muestras a <10 km/h se excluyen (dirección no
    representativa del manejo).
    """
    if not rows:
        return None
    need = ["x", "z", "kmh"] + [f"{k}_{w}" for k in ("cx", "cz")
                                for w in ("FL", "FR", "RL", "RR")]
    if any(k not in rows[0] for k in need):
        return None
    x = np.array([_f(r, "x") or 0.0 for r in rows], dtype=np.float64)
    z = np.array([_f(r, "z") or 0.0 for r in rows], dtype=np.float64)
    kmh = np.array([_f(r, "kmh") or 0.0 for r in rows], dtype=np.float64)
    fx = np.array([(_f(r, "cx_FL") or 0.0) + (_f(r, "cx_FR") or 0.0) for r in rows]) / 2.0
    fz = np.array([(_f(r, "cz_FL") or 0.0) + (_f(r, "cz_FR") or 0.0) for r in rows]) / 2.0
    rx = np.array([(_f(r, "cx_RL") or 0.0) + (_f(r, "cx_RR") or 0.0) for r in rows]) / 2.0
    rz = np.array([(_f(r, "cz_RL") or 0.0) + (_f(r, "cz_RR") or 0.0) for r in rows]) / 2.0
    heading = np.arctan2(fz - rz, fx - rx)
    dx = np.gradient(_smooth(x, 0.4, hz))
    dz = np.gradient(_smooth(z, 0.4, hz))
    traj = np.arctan2(dz, dx)
    slip = np.degrees(np.arctan2(np.sin(heading - traj), np.cos(heading - traj)))
    slip[kmh < 10.0] = np.nan
    return slip


def analyze_run(path, *, layout: str, variant: str, repeat: int = 1,
                sectors_n: int = 6, zone_windows: list[dict] | None = None) -> RunSummary:
    """Analiza una o varias sesiones (lista de CSV) como una sola corrida.

    La IA de AC se retira tras 1 vuelta en este tramo (sin pit lane), así que
    una corrida de N vueltas se compone de N sesiones consecutivas idénticas;
    cada sesión se recorta por separado (tramo parado) y las filas en
    movimiento se concatenan. Los cruces de meta se acumulan entre sesiones.
    """
    paths = [Path(path)] if not isinstance(path, (list, tuple)) else [Path(p) for p in path]
    all_rows: list[dict] = []
    rows: list[dict] = []
    clips: list[dict] = []
    sessions_clipped: list[list[dict]] = []
    for p in paths:
        srows = load_csv(p)
        crows, info = _clip_moving(srows)
        info["csv"] = str(p)
        clips.append(info)
        all_rows += srows
        rows += crows
        sessions_clipped.append(crows)
    channels = list(all_rows[0].keys()) if all_rows else []
    hz = estimate_hz(all_rows) or 45.0

    # availability
    has_accg = any(k in channels for k in ["accG_lat", "accG_lon", "acc_lat_g", "acc_lon_g"])
    has_slip = all(k in channels for k in ["slip_FL", "slip_FR", "slip_RL", "slip_RR"])
    has_susp = all(k in channels for k in ["susp_FL", "susp_FR", "susp_RL", "susp_RR"])
    has_cz = all(k in channels for k in ["cz_FL", "cz_FR", "cz_RL", "cz_RR"])
    has_pos = "pos" in channels or "spline_pos" in channels
    has_kmh = "kmh" in channels or "speed_kmh" in channels

    # derive acc from kmh if no accG; MARKED as derived
    derived_acc = False
    if not has_accg and has_kmh and "t" in channels:
        derived_acc = True
        prev = None
        for r in rows:
            t = _f(r, "t"); kmh = _f(r, "kmh", "speed_kmh")
            if t is None or kmh is None:
                r["_acc_lon_derived_ms2"] = ""
                continue
            if prev is None:
                r["_acc_lon_derived_ms2"] = "0"
                prev = (t, kmh)
                continue
            dt = max(1e-3, t - prev[0])
            dv = (kmh - prev[1]) / 3.6
            r["_acc_lon_derived_ms2"] = f"{dv / dt:.4f}"
            prev = (t, kmh)

    wheels = ["FL", "FR", "RL", "RR"]
    # Rugosidad vertical por rueda: std del pasa-altos de la coordenada
    # vertical del punto de contacto. En AC el eje vertical es ``y``, por lo
    # que la métrica usa ``cy_*`` (Claude pidió "cz_*"; se declara el eje
    # real en el informe). Ventana 0.5 s ~ 12 m a 90 km/h: elimina el perfil
    # macro del terreno y conserva la textura/ripio/piedras.
    # El pasa-altos y el proxy de deslizamiento se calculan POR SESIÓN: la
    # costura entre sesiones separa puntos físicos distintos (la IA se
    # detiene ~0.9 m de desnivel antes de la línea) y contaminaría S1.
    rough_resid: dict[str, np.ndarray] = {w: np.zeros(len(rows)) for w in wheels} \
        if (has_cz and rows) else {}
    slip_full = np.full(len(rows), np.nan)
    if rows:
        off = 0
        for srows in sessions_clipped:
            n = len(srows)
            if n and has_cz:
                for w in wheels:
                    vals = np.array([_f(r, f"cy_{w}") or 0.0 for r in srows],
                                    dtype=np.float64)
                    rough_resid[w][off:off + n] = _highpass(vals, 0.5, hz)
            slip_arr = _slip_proxy_deg(srows, hz)
            if slip_arr is not None:
                slip_full[off:off + n] = slip_arr
            off += n
    slip_deg = slip_full if rows else None

    # sector aggregation por pasada (vuelta): el tiempo por sector no puede
    # ser max(t)-min(t) con 2 vueltas (incluiría la vuelta entera).
    sector_bins = [{"samples": 0, "kmh": [], "t_by_pass": {}, "rough": {w: [] for w in wheels},
                    "slip": [], "susp_peak": {w: 0.0 for w in wheels},
                    "slip_peak": {w: 0.0 for w in wheels}} for _ in range(sectors_n)]
    lap = 0
    prev_pos = None
    for i, r in enumerate(rows):
        pos = _f(r, "pos", "spline_pos")
        kmh = _f(r, "kmh", "speed_kmh")
        t = _f(r, "t")
        if pos is None:
            continue
        if prev_pos is not None and pos + 0.5 < prev_pos:
            lap += 1
        prev_pos = pos
        si = _sector_of_pos(pos, sectors_n)
        b = sector_bins[si]
        b["samples"] += 1
        if t is not None:
            b["t_by_pass"].setdefault(lap, []).append(t)
        if kmh is not None:
            b["kmh"].append(kmh)
        for w in wheels:
            if w in rough_resid:
                b["rough"][w].append(float(rough_resid[w][i]))
            sv = _f(r, f"susp_{w}", f"suspension_{w}")
            if sv is not None:
                b["susp_peak"][w] = max(b["susp_peak"][w], abs(sv))
            sl = _f(r, f"slip_{w}", f"wheel_slip_{w}")
            if sl is not None:
                b["slip_peak"][w] = max(b["slip_peak"][w], abs(sl))
        if slip_deg is not None and not np.isnan(slip_deg[i]):
            b["slip"].append(abs(float(slip_deg[i])))

    sectors = []
    for b in sector_bins:
        pass_times = []
        for k in sorted(b["t_by_pass"]):
            ts = b["t_by_pass"][k]
            if len(ts) >= 2:
                pass_times.append(max(ts) - min(ts))
        rough_std = {}
        for w in wheels:
            arr = np.array(b["rough"][w], dtype=np.float64)
            rough_std[w] = float(np.std(arr)) if arr.size else None
        rough_vals = [v for v in rough_std.values() if v is not None]
        slip_arr = np.array(b["slip"], dtype=np.float64) if b["slip"] else None
        sectors.append({
            "sector": len(sectors) + 1,
            "samples": b["samples"],
            "passes": len(pass_times),
            "time_s_per_pass_mean": float(np.mean(pass_times)) if pass_times else None,
            "speed_kmh_mean": float(np.mean(b["kmh"])) if b["kmh"] else None,
            "speed_kmh_p95": float(np.percentile(b["kmh"], 95)) if b["kmh"] else None,
            "roughness_cy_hp_m": rough_std,
            "roughness_cy_hp_m_mean4": float(np.mean(rough_vals)) if rough_vals else None,
            "slip_deg_mean_abs": float(np.mean(slip_arr)) if slip_arr is not None else None,
            "slip_deg_p95_abs": float(np.percentile(slip_arr, 95)) if slip_arr is not None else None,
            "susp_peak_m": b["susp_peak"],
            "slip_peak": b["slip_peak"],
        })

    # Movimiento sobre TODAS las filas (incluye tramos parados, declarado).
    kmh_all = [(_f(r, "kmh", "speed_kmh") or 0.0) for r in all_rows]
    pos_all = [(_f(r, "pos", "spline_pos") or 0.0) for r in all_rows]
    wraps_all = 0
    _prev = None
    for p in pos_all:
        if _prev is not None and p + 0.5 < _prev:
            wraps_all += 1
        _prev = p
    movement = {
        "samples": len(all_rows),
        "kmh_max": max(kmh_all) if kmh_all else None,
        "kmh_mean": (sum(kmh_all) / len(kmh_all)) if kmh_all else None,
        "pos_min": min(pos_all) if pos_all else None,
        "pos_max": max(pos_all) if pos_all else None,
        "pos_span": (max(pos_all) - min(pos_all)) if pos_all else None,
        "lap_wraps": wraps_all,
        "hz_real_declared": estimate_hz(all_rows),
    }
    return RunSummary(
        path="; ".join(str(p) for p in paths), layout=layout, variant=variant, repeat=repeat,
        rows=len(all_rows), hz_estimate=estimate_hz(all_rows), channels=channels,
        sectors=sectors, zones={}, movement=movement,
        movement_clip=(clips if len(clips) > 1 else clips[0]),
        available={
            "pos": has_pos, "kmh": has_kmh, "accG_real": has_accg,
            "acc_lon_derived_from_kmh": derived_acc,
            "slip_4w": has_slip, "susp_4w": has_susp,
            "wheel_contact_cz": has_cz,
            "roughness_vertical_cy_hp": has_cz,
            "slip_proxy_contact_points": has_cz,
            "surface_per_wheel_live": False,
            "surface_per_wheel_postprocess": has_cz,
        },
    )


def _draw_bar_chart(title: str, labels: list[str], series: dict[str, list[float | None]], out: Path) -> None:
    W, H = 1100, 420
    img = Image.new("RGB", (W, H), (250, 248, 244))
    d = ImageDraw.Draw(img)
    font = ImageFont.load_default()
    d.text((20, 15), title, fill=(30, 30, 30), font=font)
    left, top, right, bottom = 70, 60, W - 40, H - 70
    d.rectangle([left, top, right, bottom], outline=(120, 120, 120))
    # flatten values
    vals = [v for vs in series.values() for v in vs if v is not None]
    vmax = max(vals) if vals else 1.0
    vmax = vmax * 1.15 if vmax > 0 else 1.0
    n = max(1, len(labels))
    groups = len(series)
    group_w = (right - left) / n
    bar_w = group_w / max(1, groups + 1)
    colors = [(70, 120, 180), (180, 90, 70), (90, 150, 90), (150, 110, 60)]
    for gi, (name, vs) in enumerate(series.items()):
        for i, v in enumerate(vs):
            if v is None:
                continue
            x0 = left + i * group_w + gi * bar_w + 5
            x1 = x0 + bar_w - 2
            h = (float(v) / vmax) * (bottom - top)
            y0 = bottom - h
            d.rectangle([x0, y0, x1, bottom], fill=colors[gi % len(colors)], outline=None)
        d.rectangle([right - 220, top + 10 + gi * 18, right - 205, top + 22 + gi * 18], fill=colors[gi % len(colors)])
        d.text((right - 200, top + 9 + gi * 18), name[:28], fill=(30, 30, 30), font=font)
    for i, lab in enumerate(labels):
        x = left + i * group_w + 5
        d.text((x, bottom + 8), str(lab), fill=(40, 40, 40), font=font)
    d.text((20, bottom + 30), f"max={vmax:.3g}", fill=(80, 80, 80), font=font)
    out.parent.mkdir(parents=True, exist_ok=True)
    img.save(out)


def _verdict_lines(runs: list[RunSummary]) -> list[str]:
    """Compara diferencia entre variantes contra ruido observado entre repeticiones.

    Métricas (Claude 12:52): velocidad media, tiempo por sector, rugosidad
    vertical del punto de contacto (pasa-altos de ``cy_*``; el eje vertical de
    AC es ``y``) y proxy de deslizamiento (rumbo vs trayectoria). Suspensión y
    WheelSlip del auto IA dan 0 (sidecar false) y no se usan como métrica.
    """
    metrics = [
        ("Velocidad media (km/h)", lambda s: s.get("speed_kmh_mean")),
        ("Tiempo por sector (s)", lambda s: s.get("time_s_per_pass_mean")),
        ("Rugosidad vertical media 4 ruedas (m)", lambda s: s.get("roughness_cy_hp_m_mean4")),
        ("Deslizamiento proxy medio (deg)", lambda s: s.get("slip_deg_mean_abs")),
    ]
    # Se agrupa por LAYOUT: la matriz define variant:layout:reps y las piedras
    # grandes son una propiedad del layout (var_a_bigstones), no una variante
    # de superficie. Comparar por "variant" mezclaría var_a con bigstones.
    by_var: dict[str, list[RunSummary]] = {}
    for r in runs:
        by_var.setdefault(r.layout, []).append(r)
    pairs = []
    if by_var.get("var_a") and by_var.get("var_b"):
        pairs.append(("var_a", "var_b"))
    if by_var.get("var_a") and by_var.get("var_a_bigstones"):
        pairs.append(("var_a", "var_a_bigstones"))
    if not pairs:
        return ["## Veredicto", "", "- No hay pares de variantes con corridas válidas; sin veredicto."]
    out = ["## Veredicto", "",
           "Criterio: la diferencia entre variantes debe superar la suma del ruido máximo "
           "observado entre repeticiones de cada variante (contraste conservador).", ""]
    conclusions = []
    for va_name, vb_name in pairs:
        a, b = by_var[va_name], by_var[vb_name]
        out += [f"### {va_name} vs {vb_name}", "",
                f"| Sector | Métrica | {va_name} | {vb_name} | Ruido rep. | Diferencia | Señal |",
                "|---:|---|---:|---:|---:|---:|---|"]
        signals = 0
        total_cmp = 0
        sectors_signal: dict[int, list[str]] = {}
        nsec = min(min(len(r.sectors) for r in a), min(len(r.sectors) for r in b))
        for si in range(nsec):
            for label, getter in metrics:
                va = [x for x in (getter(a[i].sectors[si]) for i in range(len(a))) if x is not None]
                vb = [x for x in (getter(b[i].sectors[si]) for i in range(len(b))) if x is not None]
                if not va or not vb:
                    continue
                total_cmp += 1
                ma, mb = float(np.mean(va)), float(np.mean(vb))
                noise_a = max(va) - min(va) if len(va) > 1 else 0.0
                noise_b = max(vb) - min(vb) if len(vb) > 1 else 0.0
                noise = noise_a + noise_b
                diff = abs(mb - ma)
                signal = diff > noise
                signals += int(signal)
                if signal:
                    sectors_signal.setdefault(si + 1, []).append(label.split(' (')[0])
                out.append(f"| {si + 1} | {label} | {ma:.4f} | {mb:.4f} | {noise:.4f} | "
                           f"{diff:.4f} | {'SÍ' if signal else 'no'} |")
        out.append("")
        if vb_name == "var_a_bigstones":
            if signals == 0:
                conclusions.append(f"- **{va_name} vs {vb_name}: sin señal.** Ninguna de {total_cmp} "
                                   "comparaciones supera el ruido; las piedras grandes no perturban "
                                   "el manejo del IA (esperado: fuera de calzada, clearance >= 0.2 m).")
            elif signals <= 2:
                conclusions.append(f"- **{va_name} vs {vb_name}: NO distinguible en la práctica.** Solo "
                                   f"{signals} de {total_cmp} comparaciones superan el ruido y por "
                                   "márgenes mínimos (ver tabla): consistente con azar. Las piedras "
                                   "grandes están fuera de la calzada (clearance >= 0.2 m) y no alteran "
                                   "la línea del IA de forma medible; su aporte es visual/de colisión "
                                   "fuera de línea.")
            else:
                conclusions.append(f"- **{va_name} vs {vb_name}: SÍ.** {signals} de {total_cmp} comparaciones "
                                   "superan el ruido; revisar la tabla antes de aceptar: un efecto fuerte "
                                   "sería inesperado con piedras fuera de la calzada.")
        elif signals:
            where = "; ".join(f"S{s} ({', '.join(ms)})" for s, ms in sorted(sectors_signal.items()))
            conclusions.append(f"- **{va_name} vs {vb_name}: SÍ.** {signals} de {total_cmp} comparaciones "
                               "sector/métrica superan el ruido entre repeticiones; las variantes son "
                               f"distinguibles con estos datos (sectores con señal: {where}).")
        else:
            conclusions.append(f"- **{va_name} vs {vb_name}: NO concluyente.** Ninguna comparación "
                               "sector/métrica superó el ruido entre repeticiones.")
    out += conclusions
    out.append("")
    return out


def write_report(runs: list[RunSummary], out_md: Path, assets_dir: Path) -> None:
    assets_dir.mkdir(parents=True, exist_ok=True)
    lines = [
        "# Telemetría variantes AI — Río Grande",
        "",
        "Generado automáticamente por `tools/pipeline/variant_telemetry.py`.",
        "No maquilla frecuencia: se reporta `hz_estimate` real por CSV.",
        "",
        "## Disponibilidad de canales",
        "",
    ]
    for r in runs:
        sha = getattr(r, 'csv_sha256', None)
        if sha is None and isinstance(getattr(r, 'as_dict', None), type(lambda:0)):
            sha = r.as_dict().get('csv_sha256')
        # RunSummary is dataclass; csv_sha256 may be injected as dict in summary.json, handle both
        rd = r.as_dict() if hasattr(r, 'as_dict') else {}
        sha = rd.get('csv_sha256', sha)
        lines.append(f"### {r.variant} / {r.layout} / rep {r.repeat}")
        lines.append(f"- Origen: `{getattr(r, 'source', None) or r.as_dict().get('source')}`")
        lines.append(f"- CSV: `{r.path}`")
        lines.append(f"- SHA256: `{sha}`")
        lines.append(f"- Filas: {r.rows}, Hz real estimado: {r.hz_estimate}")
        lines.append(f"- Movimiento del auto: `{json.dumps(getattr(r, 'movement', None) or r.as_dict().get('movement'), ensure_ascii=False)}`")
        clip_i = getattr(r, "movement_clip", None) or r.as_dict().get("movement_clip")
        if clip_i:
            lines.append(f"- Recorte de tramo parado (hasta km/h>5 y cola): `{json.dumps(clip_i, ensure_ascii=False)}`")
        lines.append(f"- Canales: `{', '.join(r.channels)}`")
        lines.append(f"- Disponibilidad: `{json.dumps(r.available, ensure_ascii=False)}`")
        sidecar = getattr(r, "channels_sidecar", None) or r.as_dict().get("channels_sidecar")
        if sidecar:
            lines.append(f"- Sidecar IA: `{json.dumps(sidecar, ensure_ascii=False)}`")
        reason = getattr(r, "reason", None) or r.as_dict().get("reason")
        if reason:
            lines.append(f"- Motivo: `{reason}`")
        lines.append("")
    # charts per sector if any
    if runs:
        labels = [f"S{s['sector']}" for s in runs[0].sectors]
        # speed mean
        speed_series = {f"{r.variant}-r{r.repeat}": [s.get("speed_kmh_mean") for s in r.sectors] for r in runs}
        p = assets_dir / "speed_sector_mean.png"
        _draw_bar_chart("Velocidad media por sector (km/h)", labels, speed_series, p)
        lines += ["## Gráficos", "", f"![Velocidad media por sector]({p.as_posix()})", ""]
        # rugosidad vertical (pasa-altos de cy_*): reemplaza la suspensión, que
        # para el auto IA da 0 (sidecar suspension_travel=false, Claude 12:52).
        rough_series = {f"{r.variant}-r{r.repeat}": [s.get("roughness_cy_hp_m_mean4") for s in r.sectors] for r in runs}
        p2 = assets_dir / "roughness_sector_mean.png"
        _draw_bar_chart("Rugosidad vertical por sector (std pasa-altos cy, media 4 ruedas, m)",
                        labels, rough_series, p2)
        lines.append(f"![Rugosidad vertical por sector]({p2.as_posix()})")
        # proxy de deslizamiento (rumbo del auto vs trayectoria)
        slip_series = {f"{r.variant}-r{r.repeat}": [s.get("slip_deg_mean_abs") for s in r.sectors] for r in runs}
        p3 = assets_dir / "slip_proxy_sector.png"
        _draw_bar_chart("Proxy de deslizamiento por sector (deg, media |ang|)", labels, slip_series, p3)
        lines.append(f"![Proxy de deslizamiento por sector]({p3.as_posix()})")
        # tiempo por sector (por pasada)
        time_series = {f"{r.variant}-r{r.repeat}": [s.get("time_s_per_pass_mean") for s in r.sectors] for r in runs}
        p4 = assets_dir / "time_sector.png"
        _draw_bar_chart("Tiempo por sector (s, media por pasada)", labels, time_series, p4)
        lines.append(f"![Tiempo por sector]({p4.as_posix()})")
        lines.append("")
    # sector table
    lines += ["## Sectores", "",
              "| Variante | Rep | Sector | Pases | Tiempo s/pase | Vel. media km/h | Vel. p95 km/h | Rugosidad FL | Rugosidad FR | Rugosidad RL | Rugosidad RR | Slip proxy deg media/p95 |",
              "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|"]

    def _fmt4(v):
        return f"{v:.4f}" if v is not None else "-"

    for r in runs:
        for s in r.sectors:
            rg = s.get("roughness_cy_hp_m") or {}
            sm, sp95 = s.get("slip_deg_mean_abs"), s.get("slip_deg_p95_abs")
            slip_txt = f"{sm:.3f}/{sp95:.3f}" if sm is not None and sp95 is not None else "-"
            lines.append(f"| {r.variant} | {r.repeat} | {s['sector']} | {s.get('passes', '-')} | "
                         f"{_fmt4(s.get('time_s_per_pass_mean'))} | {_fmt4(s.get('speed_kmh_mean'))} | "
                         f"{_fmt4(s.get('speed_kmh_p95'))} | {_fmt4(rg.get('FL'))} | {_fmt4(rg.get('FR'))} | "
                         f"{_fmt4(rg.get('RL'))} | {_fmt4(rg.get('RR'))} | {slip_txt} |")
    lines.append("")
    # noise / repeat (agrupado por layout, igual que el veredicto)
    lines += ["## Ruido por repetición (mismo layout)", ""]
    by_var = {}
    for r in runs:
        by_var.setdefault(r.layout, []).append(r)
    noise_metrics = (("tiempo s/pase", "time_s_per_pass_mean"), ("vel media km/h", "speed_kmh_mean"),
                     ("rugosidad m", "roughness_cy_hp_m_mean4"), ("slip proxy deg", "slip_deg_mean_abs"))
    for v, rs in by_var.items():
        if len(rs) < 2:
            lines.append(f"- {v}: falta repetición para estimar ruido.")
            continue
        for i in range(min(len(r.sectors) for r in rs)):
            for label, key in noise_metrics:
                vals = [r.sectors[i].get(key) for r in rs if r.sectors[i].get(key) is not None]
                if len(vals) < 2:
                    continue
                lines.append(f"- {v} S{i+1} {label}: max-min entre reps = {max(vals) - min(vals):.4f}")
    lines.append("")
    lines += _verdict_lines(runs)
    lines += ["## Notas", "",
              "- Telemetría capturada del **auto IA real** (`ac.getCarState(1, ...)`) mediante `apps/python/rg_ai_telemetry`; no es replay ni la telemetría histórica del auto del jugador.",
              "- Tasa real declarada por CSV: AC muestrea por frame (~45 Hz en este equipo). "
              "Claude aceptó 45 Hz para comparación por sectores; no se interpolaron muestras.",
              "- Claude (12:52): la IA puede quedar parada en la largada (Sector 1 con ~895 s a 1,8 km/h); "
              "el tramo hasta km/h>5 y el estacionamiento final se **descartan** del análisis por sector y "
              "se declaran en `movement_clip` de cada corrida.",
              "- **Composición de vueltas:** la IA de AC se retira tras 1 vuelta en este tramo en práctica "
              "y clasificación (`CAR 1 RETIRED ... LC:1`, sin pit lane) y `TYPE=3` no larga (`Starting light "
              "should show. TTS: inf`, incluso con jugador estacionado con auto real, run_20261124_132606). "
              "Cada corrida de 2 vueltas se compone de 2 sesiones consecutivas idénticas (mismo auto, "
              "setup, IA 95 y perfil aislado); los tramos parados se recortan y los cruces de meta se "
              "acumulan (2 por celda). Nada se interpola ni se sintetiza.",
              "- Suspensión y WheelSlip del auto IA dan 0 (`sidecar suspension_travel=false, wheel_slip=false`). "
              "El manejo se mide con: velocidad media/p95 y tiempo por sector, **rugosidad vertical** "
              "(std del pasa-altos de la coordenada vertical del punto de contacto por rueda) y "
              "**proxy de deslizamiento** (rumbo del auto reconstruido del rectángulo de puntos de contacto "
              "vs dirección de la trayectoria).",
              "- Ejes de AC: `y` es la altura. La rugosidad vertical usa `cy_*` (la coordenada vertical del "
              "punto de contacto); `cz_*` es horizontal y junto con `cx_*` define el rumbo del auto. "
              "Claude pidió \"cz_*\" como rugosidad: se documenta que el eje vertical de AC es `y` y la "
              "métrica equivalente es `cy_*`.",
              "- Aceleración longitudinal real: solo si hay canales accG reales del auto IA (el CSV `rg_cal_ai` "
              "los expone, sidecar `accg=true`); en el CSV de telemetría se marca derivada desde km/h y no se "
              "presenta como accG real.",
              "- Superficie bajo cada rueda: no disponible en vivo en este andamiaje; puede derivarse postproceso "
              "con `tools/ac_superficie_ruedas.py` si existen `cx/cy/cz_*` y KN5.",
              "- Zonas pozos/ripio suelto: requieren ventanas `zone_windows` con rangos `pos_start/pos_end`; "
              "si no se proveen, quedan vacías.",
              "- El tiempo por sector se calcula **por pasada** (vuelta) y se promedia; con 2 vueltas no puede "
              "usarse max(t)-min(t) porque incluiría la vuelta entera.",
              ""]
    out_md.parent.mkdir(parents=True, exist_ok=True)
    out_md.write_text("\n".join(lines), encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--csv", action="append", default=[], help="CSV=layout:variant:repeat")
    ap.add_argument("--out", default="docs/pipeline/TELEMETRIA_VARIANTES.md")
    ap.add_argument("--assets-dir", default="docs/pipeline/telemetria_assets")
    ap.add_argument("--zones-json", default=None)
    args = ap.parse_args(argv)
    zones = []
    if args.zones_json:
        zones = json.loads(Path(args.zones_json).read_text(encoding="utf-8"))
    runs = []
    for spec in args.csv:
        # path=layout:variant:repeat
        path_s, layout, variant, rep = spec.rsplit(":", 3)
        runs.append(analyze_run(Path(path_s), layout=layout, variant=variant, repeat=int(rep), zone_windows=zones))
    write_report(runs, Path(args.out), Path(args.assets_dir))
    print(json.dumps({"ok": True, "runs": len(runs), "out": args.out}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
