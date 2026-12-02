"""Piloto H4/H5 v2: capa variable con relieve reforzado y generación rápida.

Este módulo es NUEVO: no modifica `variador.py` ni `kn5.py` del piloto v1.
Trabaja sobre la spec/base ya creadas por el piloto v1, sin recrearlas y sin
tocar AC, el export v10 ni las carpetas protegidas del proyecto.

Cambios frente a v1:
  * `dy` con rodadas de 4,1–7,5 cm, hombros definidos, pozos de 5,5–14,5 cm
    con borde perimetral y cordones de ripio de 5,1–9,5 cm.
  * Correlación clave-XZ → coordenada recalculada desde los vértices (v1
    ordenaba los índices de primera aparición y desalineaba `unique_xy`).
  * `np.isin` por malla (78,6 s de 90,5 s en el perfil v1) sustituido por
    `np.searchsorted` sobre claves ordenadas; verification se mantiene.
  * `surfaces.ini` con contraste FIRM 0,850 / SUELTO 0,550 y damping 0,004 / 0,075.

Uso:
  python tools/variador/variador_v2.py init-v2 \
    --spec-dir _tmp_e2e/rio_grande_varpilot \
    --track-dir _tmp_e2e/rio_grande_varpilot_v2 \
    --seed-a 1101 --seed-b 2202

  python tools/variador/variador_v2.py generate \
    --spec-dir _tmp_e2e/rio_grande_varpilot_v2 --seed 1101 \
    --output _tmp_e2e/rio_grande_varpilot_v2/determinismo/seed1101_repeat.kn5
"""

from __future__ import annotations

import argparse
import json
import math
import os
import random
import shutil
import struct
import sys
import time
import zipfile
from pathlib import Path
from typing import Any

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from kn5 import (  # noqa: E402
    IDENTITY,
    compute_normals,
    iter_meshes,
    parse_kn5,
    sha256_bytes,
    sha256_file,
    tangents_from_normals,
    validate_kn5,
    write_kn5,
)

SPEC_VERSION = 2
ROAD_PREFIXES = (
    "GRAVEL",
    "STONY",
    "ST_ON_YL",
    "ST_ON_YN",
    "ST_ON_YB",
    "LOOSE",
    "BL_OO_SE",
    "GR_AV_EL_N",
    "BANK",
)
GRID_Q = 1000  # 1 mm; coincide con el hash estructural de exportkit.js

# (key, FRICTION, DAMPING, SIN_HEIGHT, SIN_LENGTH, DIRT_ADDITIVE, VIBRATION_GAIN)
SURFACES_V2 = [
    ("RIPIO_FIRME", "0.850", "0.004", "0.006", "0.90", "0.12", "0.004"),
    ("RIPIO_SUELTO", "0.550", "0.075", "0.018", "0.25", "0.85", "0.032"),
    ("HUELLO", "0.880", "0.002", "0.004", "1.00", "0.08", "0.003"),
    ("PIEDRA", "0.500", "0.030", "0.006", "0.20", "0.25", "0.014"),
]
SURFACE_KEYS = [s[0] for s in SURFACES_V2]


def dump_json(path: Path, obj: Any) -> None:
    path.write_text(
        json.dumps(obj, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def load_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def surface_of_mesh(name: str) -> str | None:
    key = name.lstrip("0123456789")
    if not key.startswith(ROAD_PREFIXES):
        return None
    if key.startswith(("LOOSE", "BL_OO_SE", "BANK", "ST_ON_YL", "ST_ON_YB")):
        return "RIPIO_SUELTO"
    if key.startswith(("GRAVEL", "GR_AV_EL_N")):
        return "HUELLO"
    return "RIPIO_FIRME"


def pack_keys(x: np.ndarray, z: np.ndarray, q: int = GRID_Q) -> np.ndarray:
    ix = np.rint(np.asarray(x, dtype=np.float64) * q).astype(np.int64)
    iz = np.rint(np.asarray(z, dtype=np.float64) * q).astype(np.int64)
    return (
        (iz.astype(np.uint64) & np.uint64(0xFFFFFFFF)) << np.uint64(32)
    ) | (ix.astype(np.uint64) & np.uint64(0xFFFFFFFF))


def contains_sorted(sorted_keys: np.ndarray, query: np.ndarray) -> np.ndarray:
    """Pertenencia por búsqueda binaria; evita el `unique` interno de np.isin."""
    if sorted_keys.size == 0:
        return np.zeros(np.shape(query), dtype=bool)
    pos = np.searchsorted(sorted_keys, query, side="left")
    safe = np.minimum(pos, sorted_keys.size - 1)
    return (pos < sorted_keys.size) & (sorted_keys[safe] == query)


def make_root(name: str, children: list[dict]) -> dict:
    return {
        "class": 1,
        "name": name,
        "nch": len(children),
        "enabled": True,
        "transform": IDENTITY.copy(),
        "children": children,
    }


def parse_ai(data: bytes) -> np.ndarray:
    """fast_lane.ai v7: (x, y, z, dist, id) por punto, vectorizado."""
    if len(data) < 16:
        raise ValueError("fast_lane.ai truncado")
    ver, n = struct.unpack_from("<ii", data, 0)
    if ver != 7 or n <= 1 or len(data) < 16 + n * 20 + 4 + n * 72 + 4:
        raise ValueError(f"fast_lane.ai inválido (versión {ver}, n={n})")
    xyz = np.frombuffer(data, dtype="<f4", count=n * 4, offset=16).reshape(n, 4)
    ids = np.frombuffer(data, dtype="<i4", count=n, offset=16 + 16 * n)
    out = np.column_stack((xyz.astype(np.float64), ids.astype(np.float64)))
    if not np.isfinite(out).all() or np.any(np.diff(out[:, 3]) < 0):
        raise ValueError("fast_lane.ai con distancias no monótonas o NaN")
    return out


def nearest_ai(
    xy: np.ndarray, ai: np.ndarray, chunk: int = 2048
) -> tuple[np.ndarray, np.ndarray]:
    """Distancia recorrida y desplazamiento lateral respecto de la línea de IA."""
    axyz = ai[:, :3]
    xy_ai = axyz[:, [0, 2]]
    dists = ai[:, 3]
    n = len(xy)
    out_d = np.empty(n, dtype=np.float64)
    out_s = np.empty(n, dtype=np.float64)
    for start in range(0, n, chunk):
        end = min(n, start + chunk)
        p = xy[start:end]
        dx = p[:, 0, None] - xy_ai[None, :, 0]
        dz = p[:, 1, None] - xy_ai[None, :, 1]
        d2 = dx * dx + dz * dz
        j = np.argmin(d2, axis=1)
        jm = np.maximum(0, j - 1)
        jp = np.minimum(len(ai) - 1, j + 1)
        tx = axyz[jp, 0] - axyz[jm, 0]
        tz = axyz[jp, 2] - axyz[jm, 2]
        tl = np.hypot(tx, tz)
        tl[tl < 1e-6] = 1.0
        lx, lz = -tz / tl, tx / tl
        out_d[start:end] = dists[j]
        out_s[start:end] = (p[:, 0] - axyz[j, 0]) * lx + (p[:, 1] - axyz[j, 2]) * lz
    return out_d, out_s


def point_at_distance(ai: np.ndarray, d: float) -> np.ndarray:
    d = float(np.clip(d, ai[0, 3], ai[-1, 3]))
    j = int(np.searchsorted(ai[:, 3], d))
    if j <= 0:
        return ai[0, :3].copy()
    if j >= len(ai):
        return ai[-1, :3].copy()
    d0, d1 = ai[j - 1, 3], ai[j, 3]
    t = (d - d0) / max(1e-6, d1 - d0)
    return ai[j - 1, :3] * (1 - t) + ai[j, :3] * t


def left_normal_at_distance(ai: np.ndarray, d: float) -> tuple[float, float]:
    """Normal lateral izquierda (XZ) en distancia d sobre la AI line."""
    d = float(np.clip(d, ai[0, 3], ai[-1, 3]))
    j = int(np.searchsorted(ai[:, 3], d))
    j = max(1, min(len(ai) - 1, j))
    jm = max(0, j - 1)
    jp = min(len(ai) - 1, j + 1)
    tx = float(ai[jp, 0] - ai[jm, 0])
    tz = float(ai[jp, 2] - ai[jm, 2])
    tl = math.hypot(tx, tz)
    if tl < 1e-6:
        return 0.0, 1.0
    return -tz / tl, tx / tl


def _smoothstep(t: np.ndarray) -> np.ndarray:
    x = np.clip(np.asarray(t, dtype=np.float64), 0.0, 1.0)
    return x * x * (3.0 - 2.0 * x)


def _ring(x: np.ndarray, centre: float, half_width: float) -> np.ndarray:
    """Soporte compacto: 1 en el centro, 0 fuera de [centre±half_width]."""
    u = np.abs(np.asarray(x, dtype=np.float64) - centre) / half_width
    return 1.0 - _smoothstep(u)


def calzada_half_width_profile(ai: np.ndarray, road_arrays: dict, mesh_keys: list[str], spec_road_meta: list[dict]) -> np.ndarray:
    """Semiancho m?ximo de calzada por punto de IA (m), suavizado.

    Usa v?rtices de mallas GRAVEL/STONY/ST_ON_YN como calzada f?sica visible.
    Se usa para colocar piedras grandes fuera de calzada con margen.
    """
    axyz = ai[:, :3].astype(np.float64)
    xy_ai = axyz[:, [0, 2]]
    max_s = np.zeros(len(ai), dtype=np.float64)
    count = np.zeros(len(ai), dtype=np.int32)
    for i, meta in enumerate(spec_road_meta):
        key = meta["name"].lstrip("0123456789")
        if not key.startswith(("GRAVEL", "GR_AV_EL_N", "STONY", "ST_ON_YN")):
            continue
        v = road_arrays[mesh_keys[i]][0]
        x = v[:, 0].astype(np.float64)
        z = v[:, 2].astype(np.float64)
        for start in range(0, len(x), 8192):
            end = min(len(x), start + 8192)
            pp = np.column_stack((x[start:end], z[start:end]))
            dx = pp[:, 0, None] - xy_ai[None, :, 0]
            dz = pp[:, 1, None] - xy_ai[None, :, 1]
            j = np.argmin(dx * dx + dz * dz, axis=1)
            jm = np.maximum(0, j - 1)
            jp = np.minimum(len(ai) - 1, j + 1)
            tx = axyz[jp, 0] - axyz[jm, 0]
            tz = axyz[jp, 2] - axyz[jm, 2]
            tl = np.hypot(tx, tz)
            tl[tl < 1e-6] = 1.0
            lx, lz = -tz / tl, tx / tl
            s = np.abs((pp[:, 0] - axyz[j, 0]) * lx + (pp[:, 1] - axyz[j, 2]) * lz)
            np.maximum.at(max_s, j, s)
            np.add.at(count, j, 1)
    nz = np.where(count > 0)[0]
    if nz.size == 0:
        return np.full(len(ai), 4.5, dtype=np.float64)
    for i in range(len(max_s)):
        if count[i] == 0:
            k = nz[np.argmin(np.abs(nz - i))]
            max_s[i] = max_s[k]
    ker = np.ones(31, dtype=np.float64) / 31.0
    sm = np.convolve(max_s, ker, mode="same")
    # Margen conservador: nunca bajo el p99 observado (~4.5m) + holgura.
    return np.maximum(sm, 4.5)


def calzada_half_at_distance(ai: np.ndarray, half_profile: np.ndarray, d: float) -> float:
    d = float(np.clip(d, ai[0, 3], ai[-1, 3]))
    j = int(np.searchsorted(ai[:, 3], d))
    if j <= 0:
        return float(half_profile[0])
    if j >= len(ai):
        return float(half_profile[-1])
    d0, d1 = ai[j - 1, 3], ai[j, 3]
    t = (d - d0) / max(1e-6, d1 - d0)
    return float(half_profile[j - 1] * (1 - t) + half_profile[j] * t)


def make_params(
    seed: int,
    total: float,
    candidates: np.ndarray | None = None,
) -> dict:
    rng = random.Random(seed)
    phases = tuple(rng.uniform(0, 2 * math.pi) for _ in range(4))

    # Pozos aislados fuera del núcleo de las rodadas (|s| >= 1,35 m).
    # Se anclan a (d,s) de vértices reales: así los 27 pozos tienen al menos
    # un vértice en el centro y la profundidad observada coincide con la dada.
    n_holes = max(20, int(round(total / 100)))  # 27 en 2,67 km
    holes: list[tuple[float, float, float, float, float]] = []
    chosen: list[tuple[float, float]] = []
    if candidates is not None and len(candidates) >= n_holes:
        pool = np.asarray(candidates, dtype=np.float64)
        hole_rng = random.Random(seed + 901)
        for _ in range(n_holes):
            for _attempt in range(300):
                j = hole_rng.randrange(len(pool))
                d0, s0 = float(pool[j, 0]), float(pool[j, 1])
                if all(
                    abs(d0 - d1) > 4.0 or abs(s0 - s1) > 1.0
                    for d1, s1 in chosen
                ):
                    chosen.append((d0, s0))
                    break
            else:  # fallback determinista si no hay hueco libre
                chosen.append((float(pool[hole_rng.randrange(len(pool)), 0]),
                               float(pool[hole_rng.randrange(len(pool)), 1])))
        for hd, hs in chosen:
            hr = rng.uniform(0.35, 0.72)
            depth = rng.uniform(0.055, 0.145)  # 5,5–14,5 cm
            rim = rng.uniform(0.022, 0.040)
            holes.append((hd, hs, hr, depth, rim))
    else:
        for _ in range(n_holes):
            hd = rng.uniform(40, max(41, total - 40))
            sign = 1.0 if rng.random() < 0.5 else -1.0
            hs = sign * rng.uniform(1.35, 2.35)
            hr = rng.uniform(0.35, 0.72)
            depth = rng.uniform(0.055, 0.145)
            rim = rng.uniform(0.022, 0.040)
            holes.append((hd, hs, hr, depth, rim))

    # Zonas de agarre alternas: contraste explícito FIRM/SUELTO.
    n_zones = max(12, int(round(total / 200)))  # 13 en 2,67 km
    zones: list[tuple[float, float, str]] = []
    for k in range(n_zones):
        centre = (k + 0.5) * total / n_zones + rng.uniform(-35, 35)
        half = rng.uniform(30, 58)
        key = "RIPIO_SUELTO" if k % 2 == 0 else "RIPIO_FIRME"
        zones.append((centre - half, centre + half, key))

    return {
        "phases": phases,
        "holes": holes,
        "zones": zones,
        "ridge_height": rng.uniform(0.060, 0.095),  # 6,0–9,5 cm
        "ridge_s": rng.uniform(2.35, 2.65),
        "ridge_width": rng.uniform(0.14, 0.22),
    }


def delta_components(
    d: np.ndarray, s: np.ndarray, params: dict
) -> dict[str, np.ndarray]:
    """Desplazamiento vertical separado por mecanismo (determinista)."""
    p0, p1, p2, p3 = params["phases"]
    d = np.asarray(d, dtype=np.float64)
    s = np.asarray(s, dtype=np.float64)
    wave = (
        0.50 * np.sin(d * 0.21 + p0)
        + 0.30 * np.sin(d * 0.073 + p1) * np.sin(s * 1.1 + p2)
        + 0.20 * np.cos(s * 2.3 + p3)
    )
    w01 = np.clip((wave + 1.0) / 2.0, 0.0, 1.0)

    # Rodadas: valle compacto con hombros laterales definidos.
    trough = _ring(np.abs(s), 0.72, 0.42)
    shoulder = _ring(np.abs(s), 1.30, 0.16)
    rut_depth = 0.055 + 0.020 * w01  # 5,5–7,5 cm antes del factor longitudinal
    rut = -rut_depth * trough * (0.75 + 0.25 * w01)
    rut += 0.025 * shoulder * (0.70 + 0.30 * (1.0 - w01))

    hole = np.zeros_like(d)
    rim = np.zeros_like(d)
    for hd, hs, hr, depth, rim_h in params["holes"]:
        dd = np.hypot(d - hd, s - hs)
        core = 1.0 - _smoothstep(dd / (0.62 * hr))
        hole -= depth * core
        rim += rim_h * _ring(dd, 0.92 * hr, 0.45 * hr)

    ridge = (
        params["ridge_height"]
        * _ring(np.abs(s), params["ridge_s"], params["ridge_width"])
        * (0.85 + 0.15 * w01)
    )

    total = np.clip(rut + hole + rim + ridge, -0.155, 0.100)
    return {
        "total": total,
        "rut": rut,
        "trough": trough,
        "shoulder": 0.025 * shoulder * (0.70 + 0.30 * (1.0 - w01)),
        "hole": hole,
        "rim": rim,
        "ridge": ridge,
    }


def _append_surfaces_v2(source: bytes) -> tuple[bytes, list[str]]:
    text = source.decode("latin-1")
    idx = []
    for line in text.splitlines():
        if line.strip().startswith("[SURFACE_"):
            try:
                idx.append(int(line.strip()[9:-1]))
            except ValueError:
                pass
    first = max(idx, default=-1) + 1
    blocks = []
    for k, (key, fr, damp, sh, sl, dirt, vib) in enumerate(SURFACES_V2):
        blocks.append(
            f"\r\n; Piloto v2: contraste de agarre (FIRM 0,850 / SUELTO 0,550).\r\n"
            f"[SURFACE_{first + k}]\r\nKEY={key}\r\nFRICTION={fr}\r\nDAMPING={damp}\r\n"
            f"WAV=\r\nWAV_PITCH=0\r\nFF_EFFECT=NULL\r\nDIRT_ADDITIVE={dirt}\r\n"
            f"IS_VALID_TRACK=1\r\nBLACK_FLAG_TIME=0\r\nBLACK_FLAG=0\r\n"
            f"SIN_HEIGHT={sh}\r\nSIN_LENGTH={sl}\r\nIS_PITLANE=0\r\n"
            f"VIBRATION_GAIN={vib}\r\nVIBRATION_LENGTH=0.5\r\n"
        )
    return source + b"\r\n" + "".join(blocks).encode("latin-1"), SURFACE_KEYS


def _models_ini(variable_rel: str) -> str:
    return (
        f"; Piloto v2: capa estática compartida + capa variable por semilla.\r\n"
        f"; POSITION/ROTATION en 0: mismo marco, sin transformaciones.\r\n"
        f"[MODEL_0]\r\nFILE=base.kn5\r\nPOSITION=0,0,0\r\nROTATION=0,0,0\r\n\r\n"
        f"[MODEL_1]\r\nFILE={variable_rel}\r\nPOSITION=0,0,0\r\nROTATION=0,0,0\r\n"
    )


def _ui_track(name: str, description: str, length_m: float) -> bytes:
    obj = {
        "name": name,
        "description": description,
        "tags": ["point to point", "rally", "real world"],
        "geotags": ["-53.78971", "-67.80061"],
        "country": "",
        "city": "",
        "length": f"{int(round(length_m))}m",
        "width": "7m",
        "pitboxes": "4",
        "run": "",
    }
    return (json.dumps(obj, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def _read_source_surfaces(source_zip: Path, member_hint: str) -> bytes:
    with zipfile.ZipFile(source_zip) as z:
        names = [n for n in z.namelist() if n.lower().endswith("data/surfaces.ini")]
        if not names:
            raise ValueError(f"No hay data/surfaces.ini en {source_zip}")
        name = member_hint if member_hint in names else names[0]
        return z.read(name)


def _load_pilot_arrays(spec_dir: Path, spec: dict) -> tuple[dict, dict]:
    """Carga arrays y reconstruye la correlación XZ ↔ clave de forma alineada."""
    mesh_keys = [m["key"] for m in spec["road_meta"]]
    with np.load(spec_dir / "spec_data.npz", allow_pickle=False) as zd:
        ai = zd["ai_points"]
        interface_packed = np.sort(zd["interface_packed"])
        interface_y = zd["interface_y"]
        road_arrays = {
            k: (zd[f"{k}_v"].copy(), zd[f"{k}_i"].copy()) for k in mesh_keys
        }
        base_reference_xz = zd.get("unique_packed")

    # v1 desalineó `unique_xy` al ordenar `first` por aparición. Aquí se
    # recalcula desde los propios vértices: np.unique devuelve first alineado.
    all_x = np.concatenate([road_arrays[k][0][:, 0] for k in mesh_keys])
    all_z = np.concatenate([road_arrays[k][0][:, 2] for k in mesh_keys])
    packed_all = pack_keys(all_x, all_z)
    unique_packed, first = np.unique(packed_all, return_index=True)
    unique_xy = np.column_stack((all_x[first], all_z[first])).astype(np.float64)

    # La referencia de interfaz debe estar ordenada por clave para searchsorted.
    order = np.argsort(interface_packed, kind="stable")
    interface_packed = interface_packed[order]
    interface_y = interface_y[order]

    return (
        {
            "ai": ai,
            "interface_packed": interface_packed,
            "interface_y": interface_y,
            "unique_packed": unique_packed,
            "unique_xy": unique_xy,
            "road_arrays": road_arrays,
            "base_reference_xz": base_reference_xz,
        },
        {},
    )


def generate_v2(spec_dir: Path, seed: int, output: Path) -> dict:
    """Genera SOLO un `variable.kn5` v2. Nunca sobrescribe ni toca el base."""
    t0 = time.perf_counter()
    spec_dir = Path(spec_dir).resolve()
    output = Path(output).resolve()
    if output.exists():
        raise FileExistsError(f"Salida ya existe; no se sobrescribe: {output}")
    spec = load_json(spec_dir / "spec.json")
    base_file = spec_dir / spec["base_file"]
    base_before = sha256_file(base_file)
    if base_before != spec["base_sha256"]:
        raise ValueError(
            f"hash del base.kn5 distinto del registrado: {base_before} != {spec['base_sha256']}"
        )
    if not output.parent.exists():
        raise FileNotFoundError(f"No existe la carpeta de destino: {output.parent}")

    data, _ = _load_pilot_arrays(spec_dir, spec)
    ai = data["ai"]
    interface_packed = data["interface_packed"]
    interface_y = data["interface_y"]
    unique_packed = data["unique_packed"]
    unique_xy = data["unique_xy"]
    road_arrays = data["road_arrays"]
    mesh_keys = [m["key"] for m in spec["road_meta"]]

    with np.load(spec_dir / "spec_assets.npz", allow_pickle=False) as za:
        textures = [
            {"name": t["name"], "type": 1, "data": za[f"tex_{k}"].tobytes()}
            for k, t in enumerate(spec["textures"])
        ]
    materials = [dict(m) for m in spec["materials"]]
    big_stone_tex_name = spec.get("big_stone_texture_name", "bigstones_rock_v3c.dds")
    big_stone_n_name = spec.get("big_stone_normal_name", "bigstones_rock_v3c_n.dds")
    big_stone_tex_path = spec.get("big_stone_texture_path")
    big_stone_n_path = spec.get("big_stone_normal_path")
    tex_dir = Path(__file__).resolve().parents[2] / "assets_fuente" / "texturas"
    if not big_stone_tex_path:
        cand = tex_dir / big_stone_tex_name
        if cand.is_file():
            big_stone_tex_path = str(cand)
    if not big_stone_n_path:
        cand_n = tex_dir / big_stone_n_name
        if cand_n.is_file():
            big_stone_n_path = str(cand_n)
    big_stone_material = int(spec.get("big_stone_material", spec.get("stone_material", 0)))
    big_stone_materials = spec.get("big_stone_materials")
    if big_stone_tex_path and Path(big_stone_tex_path).is_file():
        tex_data = Path(big_stone_tex_path).read_bytes()
        tex_idx = None
        for ti, t in enumerate(textures):
            if t["name"] == big_stone_tex_name:
                textures[ti] = {"name": big_stone_tex_name, "type": 1, "data": tex_data}
                tex_idx = ti
                break
        if tex_idx is None:
            textures.append({"name": big_stone_tex_name, "type": 1, "data": tex_data})
        if big_stone_n_path and Path(big_stone_n_path).is_file():
            n_data = Path(big_stone_n_path).read_bytes()
            n_idx = None
            for ti, t in enumerate(textures):
                if t["name"] == big_stone_n_name:
                    textures[ti] = {"name": big_stone_n_name, "type": 1, "data": n_data}
                    n_idx = ti
                    break
            if n_idx is None:
                textures.append({"name": big_stone_n_name, "type": 1, "data": n_data})
        # Tone variation per stone: 4 material variants (vertex color not available in KN5 v5 11-float format).
        # ksPerPixel has no native triplanar; box-mapped UVs are baked in mesh generation.
        # Roughness map generated as reference (bigstones_rock_v3c_r.png); approximated here via low ksSpecular/high rough look.
        tone_variants = [
            {"name": "bigstone_rock_v3c_a", "ka": 0.33, "kd": 0.45, "ks": 0.030, "exp": 10.0},
            {"name": "bigstone_rock_v3c_b", "ka": 0.31, "kd": 0.42, "ks": 0.026, "exp": 9.0},
            {"name": "bigstone_rock_v3c_c", "ka": 0.35, "kd": 0.47, "ks": 0.028, "exp": 9.0},
            {"name": "bigstone_rock_v3c_d", "ka": 0.29, "kd": 0.40, "ks": 0.034, "exp": 12.0},
        ]
        big_stone_materials = []
        for tv in tone_variants:
            maps = [["txDiffuse", 0, big_stone_tex_name]]
            if big_stone_n_path and Path(big_stone_n_path).is_file():
                maps.append(["txNormal", 1, big_stone_n_name])
            materials.append({
                "name": tv["name"],
                "shader": "ksPerPixel",
                "flag1": 0,
                "transparent": False,
                "flag3": 0,
                "props": {
                    "ksAmbient": tv["ka"],
                    "ksDiffuse": tv["kd"],
                    "ksSpecular": tv["ks"],
                    "ksSpecularEXP": tv["exp"],
                    "ksEmissive": 0.0,
                    "ksAlphaRef": 0.0,
                },
                "maps": maps,
            })
            big_stone_materials.append(len(materials) - 1)
        big_stone_material = big_stone_materials[0]
    spec = dict(spec)
    spec["big_stone_material"] = big_stone_material
    spec["big_stone_materials"] = big_stone_materials or [big_stone_material]

    total = float(spec["ai_total_m"])
    d_unique, s_unique = nearest_ai(unique_xy, ai)
    hole_region = (
        (np.abs(s_unique) >= 1.35)
        & (np.abs(s_unique) <= 2.40)
        & (d_unique >= 40)
        & (d_unique <= total - 40)
    )
    hole_candidates = np.column_stack((d_unique[hole_region], s_unique[hole_region]))
    params = make_params(seed, total, hole_candidates)
    comp = delta_components(d_unique, s_unique, params)
    delta_unique = comp["total"].copy()
    iface_unique = contains_sorted(interface_packed, unique_packed)
    delta_unique[iface_unique] = 0.0

    # Centros de malla en una sola pasada (v1 hacía 332 llamadas de 1 punto).
    centres = np.asarray(
        [road_arrays[k][0][:, [0, 2]].mean(axis=0) for k in mesh_keys],
        dtype=np.float64,
    )
    centre_d, _ = nearest_ai(centres, ai)
    road_half_profile = calzada_half_width_profile(ai, road_arrays, mesh_keys, spec["road_meta"])

    children: list[dict] = []
    zone_counts = {key: 0 for key in SURFACE_KEYS}
    zone_overrides = {"RIPIO_SUELTO": 0, "RIPIO_FIRME": 0}
    max_interface_dy = 0.0
    max_interface_dy_ref = 0.0
    max_interface_du = 0.0
    max_interface_dn = 0.0
    max_interface_dt = 0.0
    max_xz_diff = 0.0
    min_delta = 0.0
    max_delta = 0.0
    mean_abs_delta = 0.0
    changed_vertices = 0
    total_road_vertices = 0

    for n, meta in enumerate(spec["road_meta"]):
        v0, idx = road_arrays[meta["key"]]
        v = v0.copy()

        packed = pack_keys(v0[:, 0], v0[:, 2])
        pos = np.searchsorted(unique_packed, packed, side="left")
        safe = np.minimum(pos, unique_packed.size - 1)
        found = (pos < unique_packed.size) & (unique_packed[safe] == packed)
        dv = np.where(found, delta_unique[safe], 0.0)

        v[:, 1] = (v0[:, 1].astype(np.float64) + dv).astype("<f4")
        nrm = compute_normals(v, idx, v0[:, 3:6])
        tan = tangents_from_normals(nrm)
        iface = contains_sorted(interface_packed, packed)
        nrm[iface] = v0[iface, 3:6]
        tan[iface] = v0[iface, 8:11]
        v[:, 3:6] = nrm
        v[:, 8:11] = tan

        if iface.any():
            pi = np.searchsorted(interface_packed, packed[iface], side="left")
            ref_y = interface_y[pi, 1]
            max_interface_dy = max(
                max_interface_dy,
                float(np.max(np.abs(v[iface, 1] - v0[iface, 1]))),
            )
            max_interface_dy_ref = max(
                max_interface_dy_ref, float(np.max(np.abs(v[iface, 1] - ref_y)))
            )
            max_interface_du = max(
                max_interface_du,
                float(np.max(np.abs(v[iface, 6:8] - v0[iface, 6:8]))),
            )
            max_interface_dn = max(
                max_interface_dn,
                float(np.max(np.abs(v[iface, 3:6] - v0[iface, 3:6]))),
            )
            max_interface_dt = max(
                max_interface_dt,
                float(np.max(np.abs(v[iface, 8:11] - v0[iface, 8:11]))),
            )
        max_xz_diff = max(
            max_xz_diff, float(np.max(np.abs(v[:, [0, 2]] - v0[:, [0, 2]])))
        )
        min_delta = min(min_delta, float(dv.min()))
        max_delta = max(max_delta, float(dv.max()))
        mean_abs_delta += float(np.abs(dv).sum())
        total_road_vertices += len(dv)
        changed_vertices += int((np.abs(dv) > 1e-6).sum())

        key = surface_of_mesh(meta["name"])
        for a, b, zone_key in params["zones"]:
            if a <= centre_d[n] <= b:
                if zone_key != key:
                    zone_overrides[zone_key] += 1
                key = zone_key
                break
        zone_counts[key] += 1
        children.append(
            {
                "class": 2,
                "name": f"1{key}_{n:04d}",
                "nch": 0,
                "enabled": True,
                "flags": list(meta["flags"]),
                "v": v,
                "i": idx,
                "mat": int(meta["mat"]),
                "layer": int(meta["layer"]),
                "lod": np.asarray(meta["lod"], dtype="<f4"),
                "center": np.asarray(meta["center"], dtype="<f4"),
                "radius": float(meta["radius"]),
                "cast": bool(meta["cast"]),
                "children": [],
            }
        )

    # ---------- cordones de ripio suelto peque?os (malla 1PIEDRA_VAR) ----------
    rstone = random.Random(seed + 4242)
    stone_v: list[np.ndarray] = []
    stone_i: list[np.ndarray] = []
    n_stones = 420
    stone_heights: list[float] = []
    for k in range(n_stones):
        d = (k + rstone.random()) * total / n_stones
        s = rstone.uniform(-2.6, 2.6)
        p = point_at_distance(ai, d)
        pdelta = float(delta_components(np.array([d]), np.array([s]), params)["total"][0])
        cx, cy, cz = float(p[0]), float(p[1] + pdelta), float(p[2])
        radius = rstone.uniform(0.09, 0.26)
        height = rstone.uniform(0.05, 0.10)  # 5-10 cm
        stone_heights.append(height)
        rot = rstone.uniform(0, 2 * math.pi)
        bottom: list[tuple[float, float, float]] = []
        top: list[tuple[float, float, float]] = []
        for q in range(4):
            a = rot + q * math.pi / 2 + rstone.uniform(-0.16, 0.16)
            r = radius * rstone.uniform(0.75, 1.20)
            x, z = cx + math.cos(a) * r, cz + math.sin(a) * r
            bottom.append((x, cy - 0.012, z))
            top.append((x * 0.55 + cx * 0.45, cy + height, z * 0.55 + cz * 0.45))
        sv = np.zeros((8, 11), dtype="<f4")
        for q in range(4):
            sv[q, :3] = bottom[q]
            sv[q + 4, :3] = top[q]
        suv = np.array([[p[0] / 2, p[2] / 2] for p in sv[:, :3]], dtype="<f4")
        sv[:, 6:8] = suv
        si = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7]
        for q in range(4):
            j = (q + 1) % 4
            si += [q, j, 4 + j, q, 4 + j, 4 + q]
        sidx = np.array(si, dtype="<u2")
        sn = compute_normals(sv, sidx, sv[:, 3:6])
        st = tangents_from_normals(sn)
        sv[:, 3:6] = sn
        sv[:, 8:11] = st
        stone_v.append(sv)
        stone_i.append(sidx)

    # ---------- piedras grandes de cuneta/pie de cord?n (1PIEDRA_GRANDE_VAR) ----------
    # Claude 02:01: bloques redondeados/angulosos, MAS ANCHOS QUE ALTOS
    # (alto/ancho 0.4-0.8), irregulares, blanco-grisaceos con manchas, enterradas
    # 20-40% en tierra, rodeadas de piedras chicas, NUNCA sobre calzada.
    # Malla irregular 300-800 tri por piedra: icosfera subdividida + ruido + squash.
    rbig = random.Random(seed + 9137)
    big_v: list[np.ndarray] = []
    big_i: list[np.ndarray] = []
    big_mat_ids: list[int] = []
    small_around_v: list[np.ndarray] = []
    small_around_i: list[np.ndarray] = []
    small_around_m: list[int] = []
    col_v: list[np.ndarray] = []
    col_i: list[np.ndarray] = []
    n_big_target = 180
    big_sizes: list[float] = []
    big_heights: list[float] = []
    big_abs_s: list[float] = []
    big_clearances: list[float] = []
    big_tris: list[int] = []
    big_hw_ratios: list[float] = []
    big_burial: list[float] = []

    # --- icosphere helpers (deterministic, no deps) ---
    ico_t = (1.0 + 5.0 ** 0.5) / 2.0
    ico_base_verts = [
        (-1, ico_t, 0), (1, ico_t, 0), (-1, -ico_t, 0), (1, -ico_t, 0),
        (0, -1, ico_t), (0, 1, ico_t), (0, -1, -ico_t), (0, 1, -ico_t),
        (ico_t, 0, -1), (ico_t, 0, 1), (-ico_t, 0, -1), (-ico_t, 0, 1),
    ]
    ico_base_faces = [
        (0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11),
        (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
        (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9),
        (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1),
    ]

    def _ico_subdiv(vtx, faces, subdiv=2):
        v = [np.array(x, dtype=np.float64) for x in vtx]
        f = [tuple(x) for x in faces]
        for _ in range(subdiv):
            cache = {}
            nf = []
            def mid(i1, i2):
                k = (i1, i2) if i1 < i2 else (i2, i1)
                if k in cache:
                    return cache[k]
                m = v[i1] + v[i2]
                m = m / np.linalg.norm(m)
                idx = len(v)
                v.append(m)
                cache[k] = idx
                return idx
            for a, b, c in f:
                ab = mid(a, b); bc = mid(b, c); ca = mid(c, a)
                nf.extend([(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)])
            f = nf
        vv = np.array(v, dtype=np.float64)
        vv /= np.linalg.norm(vv, axis=1, keepdims=True)
        return vv, np.array(f, dtype=np.int32)

    ico_v2, ico_f2 = _ico_subdiv(ico_base_verts, ico_base_faces, 2)  # 320 faces
    ico_v1, ico_f1 = _ico_subdiv(ico_base_verts, ico_base_faces, 1)  # 80 faces

    def _rock_mesh(rng, size_x, size_z, height, burial_ratio):
        # Target 300-800 tri/stone. subdiv2=320, subdiv3=1280.
        # Use subdiv2 and selectively subdivide ~35% faces for ~656 tri.
        vtx, faces = _ico_subdiv(ico_base_verts, ico_base_faces, 2)
        extra = rng.sample(range(len(faces)), k=max(0, int(len(faces) * 0.35)))
        if extra:
            cache = {}
            vlist = [np.array(x, dtype=np.float64) for x in vtx]
            extra_set = set(extra)
            nf = []
            def mid(i1, i2):
                kk = (i1, i2) if i1 < i2 else (i2, i1)
                if kk in cache:
                    return cache[kk]
                m = vlist[i1] + vlist[i2]
                m = m / np.linalg.norm(m)
                idxm = len(vlist)
                vlist.append(m)
                cache[kk] = idxm
                return idxm
            for fi, (a, b, c) in enumerate(faces):
                if fi in extra_set:
                    ab = mid(a, b); bc = mid(b, c); ca = mid(c, a)
                    nf.extend([(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)])
                else:
                    nf.append((a, b, c))
            vtx = np.array(vlist, dtype=np.float64)
            vtx /= np.linalg.norm(vtx, axis=1, keepdims=True)
            faces = np.array(nf, dtype=np.int32)
        # scale to ellipsoid: wider than tall
        sx, sy, sz = size_x / 2.0, height / 2.0, size_z / 2.0
        vtx = vtx.copy()
        vtx[:, 0] *= sx
        vtx[:, 1] *= sy
        vtx[:, 2] *= sz
        # anisotropic noise
        for vi in range(vtx.shape[0]):
            n1 = math.sin(vtx[vi, 0] * 7.3 + rng.uniform(0, 6.28)) * math.cos(vtx[vi, 2] * 5.9)
            n2 = math.sin(vtx[vi, 1] * 11.1 + rng.uniform(0, 6.28))
            rscale = 1.0 + 0.18 * n1 + 0.08 * n2
            vtx[vi, 0] *= rscale
            vtx[vi, 2] *= (1.0 + 0.14 * n2 - 0.06 * n1)
            vtx[vi, 1] *= (1.0 + 0.10 * n1)
        # flatten bottom/top slightly for angular look
        y_min, y_max = vtx[:, 1].min(), vtx[:, 1].max()
        yr = max(1e-6, y_max - y_min)
        for vi in range(vtx.shape[0]):
            yn = (vtx[vi, 1] - y_min) / yr
            if yn < 0.18:
                vtx[vi, 1] = y_min + (vtx[vi, 1] - y_min) * 0.65
            if yn > 0.82:
                vtx[vi, 1] = y_max - (y_max - vtx[vi, 1]) * 0.72
        # cut/bury: move down so burial_ratio of height is below ground (y=0 local)
        y_min, y_max = vtx[:, 1].min(), vtx[:, 1].max()
        htot = max(1e-6, y_max - y_min)
        vtx[:, 1] -= y_min + burial_ratio * htot
        # remove faces fully below -0.02 (buried deep) to save tris
        keep = []
        for f in faces:
            ys = vtx[list(f), 1]
            if ys.max() > -0.03:
                keep.append(f)
        faces = np.array(keep, dtype=np.int32)
        if len(faces) < 100:
            vtx, faces = _ico_subdiv(ico_base_verts, ico_base_faces, 2)
            vtx[:, 0] *= sx; vtx[:, 1] *= sy; vtx[:, 2] *= sz
            y_min, y_max = vtx[:, 1].min(), vtx[:, 1].max()
            htot = max(1e-6, y_max - y_min)
            vtx[:, 1] -= y_min + burial_ratio * htot
        vtx[:, 1] = np.maximum(vtx[:, 1], -0.04)
        # Remove degenerate faces and enforce outward winding after perturbation.
        faces = np.asarray(faces, dtype=np.int32).reshape(-1, 3)
        if len(faces):
            tri = vtx[faces]
            nrm_tri = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
            area = np.linalg.norm(nrm_tri, axis=1)
            keep = area > 1e-8
            faces = faces[keep]
            if len(faces):
                tri = vtx[faces]
                nrm_tri = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
                c = tri.mean(axis=1)
                center = vtx.mean(axis=0)
                flip = np.einsum('ij,ij->i', nrm_tri, c - center) < 0
                if np.any(flip):
                    ff = faces[flip].copy()
                    faces[flip, 1] = ff[:, 2]
                    faces[flip, 2] = ff[:, 1]
                # Drop non-manifold/degenerate after flip check by re-evaluating area.
                tri = vtx[faces]
                nrm_tri = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
                faces = faces[np.linalg.norm(nrm_tri, axis=1) > 1e-8]
        if len(faces) < 80:
            vtx, faces = _ico_subdiv(ico_base_verts, ico_base_faces, 2)
            vtx[:, 0] *= sx; vtx[:, 1] *= sy; vtx[:, 2] *= sz
            y_min, y_max = vtx[:, 1].min(), vtx[:, 1].max()
            htot = max(1e-6, y_max - y_min)
            vtx[:, 1] -= y_min + burial_ratio * htot
            vtx[:, 1] = np.maximum(vtx[:, 1], -0.04)
        return vtx.astype(np.float64), faces.astype(np.int32)

    def _box_uvs(pos, nrm, scale=0.7):
        # Box-mapped UVs (triplanar bake alternative): pick dominant normal axis per vertex.
        # ksPerPixel has no native triplanar in this pipeline; this is the solid fallback.
        u = np.zeros(pos.shape[0], dtype=np.float32)
        v = np.zeros(pos.shape[0], dtype=np.float32)
        an = np.abs(nrm)
        xdom = (an[:, 0] >= an[:, 1]) & (an[:, 0] >= an[:, 2])
        ydom = (an[:, 1] > an[:, 0]) & (an[:, 1] >= an[:, 2])
        zdom = ~(xdom | ydom)
        u[xdom] = pos[xdom, 2] * scale
        v[xdom] = pos[xdom, 1] * scale
        u[ydom] = pos[ydom, 0] * scale
        v[ydom] = pos[ydom, 2] * scale
        u[zdom] = pos[zdom, 0] * scale
        v[zdom] = pos[zdom, 1] * scale
        return u, v

    def _convex_hull_tris(pts):
        # Cheap convex collision proxy: icosphere scaled to bbox extents.
        p = np.asarray(pts, dtype=np.float64)
        mn, mx = p.min(axis=0), p.max(axis=0)
        c = (mn + mx) / 2
        ext = (mx - mn) / 2 + 1e-4
        hv, hf = _ico_subdiv(ico_base_verts, ico_base_faces, 1)
        hv = hv.copy()
        hv[:, 0] = hv[:, 0] * ext[0] + c[0]
        hv[:, 1] = hv[:, 1] * ext[1] + c[1]
        hv[:, 2] = hv[:, 2] * ext[2] + c[2]
        return hv.astype(np.float64), hf.astype(np.uint32)

    for k in range(n_big_target):
        placed = False
        for _attempt in range(28):
            d = (k + rbig.random()) * total / n_big_target + rbig.uniform(-3.5, 3.5)
            d = float(np.clip(d, 8.0, total - 8.0))
            side = -1.0 if rbig.random() < 0.5 else 1.0
            half = calzada_half_at_distance(ai, road_half_profile, d)
            margin = rbig.uniform(0.55, 1.35)
            s_abs = half + margin + rbig.uniform(0.0, 1.25)
            if s_abs > half + 3.2:
                s_abs = half + rbig.uniform(0.65, 2.8)
            s = side * s_abs
            # size: tope absoluto 0.8m; mayoría 0.2-0.6m; más ancho que alto.
            roll = rbig.random()
            if roll < 0.80:
                width = rbig.uniform(0.20, 0.60)
            elif roll < 0.98:
                width = rbig.uniform(0.60, 0.75)
            else:
                width = rbig.uniform(0.75, 0.80)
            length = width * rbig.uniform(0.75, 1.25)
            length = min(length, 0.80)
            width = min(width, 0.80)
            hw_ratio = rbig.uniform(0.40, 0.80)  # alto/ancho
            visible_h = width * hw_ratio
            visible_h = min(visible_h, 0.80)
            burial = rbig.uniform(0.20, 0.40)
            total_h = visible_h / max(0.6, 1.0 - burial)
            total_h = min(total_h, 1.20)  # allows burial but visible stays <=0.8
            # footprint radius for clearance
            radius = max(width, length) * 0.5
            clearance = s_abs - radius - half
            if clearance < 0.20:
                continue
            p = point_at_distance(ai, d)
            lx, lz = left_normal_at_distance(ai, d)
            pdelta = float(delta_components(np.array([d]), np.array([s]), params)["total"][0])
            cx = float(p[0] + s * lx)
            cy = float(p[1] + pdelta)
            cz = float(p[2] + s * lz)
            rot = rbig.uniform(0, 2 * math.pi)
            cosr, sinr = math.cos(rot), math.sin(rot)

            rv, rf = _rock_mesh(rbig, width, length, total_h, burial)
            # rotate around Y and translate
            rx = rv[:, 0] * cosr - rv[:, 2] * sinr
            rz = rv[:, 0] * sinr + rv[:, 2] * cosr
            rv[:, 0] = rx + cx
            rv[:, 1] = rv[:, 1] + cy
            rv[:, 2] = rz + cz

            # Safety: remove degenerates and ensure outward winding on final world geometry.
            rf = np.asarray(rf, dtype=np.uint32).reshape(-1, 3)
            tri = rv[rf]
            ntri = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
            area = np.linalg.norm(ntri, axis=1)
            keep = area > 1e-8
            rf = rf[keep]
            if len(rf):
                tri = rv[rf]
                ntri = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
                center = rv.mean(axis=0)
                cc = tri.mean(axis=1) - center
                flip = np.einsum('ij,ij->i', ntri, cc) < 0
                if np.any(flip):
                    tmp = rf[flip, 1].copy()
                    rf[flip, 1] = rf[flip, 2]
                    rf[flip, 2] = tmp
            nvtx = rv.shape[0]
            sv = np.zeros((nvtx, 11), dtype="<f4")
            sv[:, 0:3] = rv.astype("<f4")
            sidx = rf.astype(np.uint32)
            idx_n = sidx.astype("<u2") if sidx.max() < 65535 else sidx.astype("<u4")
            sn = compute_normals(sv, idx_n, sv[:, 3:6])
            # If normals end up inverted vs face/centroid, flip affected faces and recompute.
            tri = rv[sidx]
            f_n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
            f_a = np.linalg.norm(f_n, axis=1)
            good = f_a > 1e-8
            if np.any(good):
                f_n[good] /= f_a[good][:, None]
                v_n = sn[sidx[good]].mean(axis=1)
                dot = np.einsum('ij,ij->i', f_n[good], v_n)
                badf = np.where(good)[0][dot < 0]
                if len(badf):
                    tmp = sidx[badf, 1].copy()
                    sidx[badf, 1] = sidx[badf, 2]
                    sidx[badf, 2] = tmp
                    idx_n = sidx.astype("<u2") if sidx.max() < 65535 else sidx.astype("<u4")
                    sn = compute_normals(sv, idx_n, sv[:, 3:6])
            st = tangents_from_normals(sn)
            # Box-mapped UVs (triplanar bake alternative) for real rock texture mapping.
            uvs_u, uvs_v = _box_uvs(rv, sn, scale=0.7)
            sv[:, 6] = uvs_u
            sv[:, 7] = uvs_v
            sv[:, 3:6] = sn
            sv[:, 8:11] = st
            tone_mat = int(spec.get("big_stone_materials", [spec.get("big_stone_material", spec["stone_material"])])[k % max(1, len(spec.get("big_stone_materials", [1])))])
            big_v.append(sv)
            big_i.append(sidx)
            big_mat_ids.append(tone_mat)
            big_sizes.append(max(width, length))
            big_heights.append(visible_h)
            big_abs_s.append(abs(s))
            big_clearances.append(clearance)
            big_tris.append(int(rf.shape[0]))
            big_hw_ratios.append(hw_ratio)
            big_burial.append(burial)

            # Collision proxy (convex, cheap) - separate mesh, not render-cast.
            hv, hf = _convex_hull_tris(rv)
            hsv = np.zeros((hv.shape[0], 11), dtype="<f4")
            hsv[:, 0:3] = hv.astype("<f4")
            hsv[:, 3] = 0.0; hsv[:, 4] = 1.0; hsv[:, 5] = 0.0
            hsv[:, 8] = 1.0
            col_v.append(hsv)
            col_i.append(hf.astype(np.uint32))

            # small stones around base
            n_small = rbig.randint(4, 9)
            for si in range(n_small):
                ang = rbig.uniform(0, 2 * math.pi)
                dist = radius * rbig.uniform(0.8, 1.8)
                scx = cx + math.cos(ang) * dist
                scz = cz + math.sin(ang) * dist
                sw = rbig.uniform(0.05, 0.14)
                sl = sw * rbig.uniform(0.7, 1.3)
                sh = sw * rbig.uniform(0.35, 0.75)
                sbur = rbig.uniform(0.25, 0.50)
                srv, srf = _ico_subdiv(ico_base_verts, ico_base_faces, 1)
                srv = srv.copy()
                srv[:, 0] *= sw / 2; srv[:, 1] *= (sh / max(0.5, 1 - sbur)) / 2; srv[:, 2] *= sl / 2
                for vi in range(srv.shape[0]):
                    n1 = math.sin(srv[vi, 0] * 13 + si) * 0.15
                    srv[vi] *= (1.0 + n1)
                y0, y1 = srv[:, 1].min(), srv[:, 1].max()
                ht = max(1e-6, y1 - y0)
                srv[:, 1] -= y0 + sbur * ht
                srv[:, 1] = np.maximum(srv[:, 1], -0.02)
                srot = rbig.uniform(0, 2 * math.pi)
                cr, srn = math.cos(srot), math.sin(srot)
                rx2 = srv[:, 0] * cr - srv[:, 2] * srn
                rz2 = srv[:, 0] * srn + srv[:, 2] * cr
                srv[:, 0] = rx2 + scx
                srv[:, 1] = srv[:, 1] + cy
                srv[:, 2] = rz2 + scz
                ssv = np.zeros((srv.shape[0], 11), dtype="<f4")
                ssv[:, 0:3] = srv.astype("<f4")
                ssidx = srf.astype(np.uint32)
                ssn = compute_normals(ssv, ssidx.astype("<u2"), ssv[:, 3:6])
                sst = tangents_from_normals(ssn)
                su, svuv = _box_uvs(srv, ssn, scale=0.9)
                ssv[:, 6] = su
                ssv[:, 7] = svuv
                ssv[:, 3:6] = ssn
                ssv[:, 8:11] = sst
                small_around_v.append(ssv)
                small_around_i.append(ssidx)
                small_around_m.append(tone_mat)
            placed = True
            break
        if not placed:
            continue

    # merge small stones into big stone mesh for single draw/material
    if small_around_v:
        big_v.extend(small_around_v)
        big_i.extend(small_around_i)
        big_mat_ids.extend(small_around_m)

    sv_all = np.concatenate(stone_v)
    si_all = np.concatenate(stone_i)
    box_min = sv_all[:, :3].min(axis=0)
    box_max = sv_all[:, :3].max(axis=0)
    centre = (box_min + box_max) / 2
    radius = float(max(np.linalg.norm(sv_all[:, :3] - centre, axis=1)))
    children.append(
        {
            "class": 2,
            "name": "1PIEDRA_VAR",
            "nch": 0,
            "enabled": True,
            "flags": [True, True, False],
            "v": sv_all,
            "i": si_all,
            "mat": int(spec["stone_material"]),
            "layer": 0,
            "lod": np.zeros(2, dtype="<f4"),
            "center": centre.astype("<f4"),
            "radius": radius,
            "cast": True,
            "children": [],
        }
    )

    big_stone_summary = {"count": 0}
    if big_v:
        def _emit_big_mesh(name, verts, faces, mat_idx, cast=True, flags=None):
            bmin = verts[:, :3].min(axis=0)
            bmax = verts[:, :3].max(axis=0)
            bc = (bmin + bmax) / 2
            br = float(max(np.linalg.norm(verts[:, :3] - bc, axis=1)))
            return {
                "class": 2,
                "name": name,
                "nch": 0,
                "enabled": True,
                "flags": list(flags if flags is not None else [True, True, False]),
                "v": verts,
                "i": faces,
                "mat": int(mat_idx),
                "layer": 0,
                "lod": np.zeros(2, dtype="<f4"),
                "center": bc.astype("<f4"),
                "radius": br,
                "cast": bool(cast),
                "children": [],
            }

        # Group by material for tone variation per stone (material variants).
        mat_groups = {}
        for svp, sip, mid in zip(big_v, big_i, big_mat_ids):
            mat_groups.setdefault(int(mid), []).append((svp, sip))
        mesh_counter = 0
        for mat_idx, parts in mat_groups.items():
            chunk_v = []
            chunk_i = []
            chunk_off = 0
            for svp, sip in parts:
                if chunk_off + svp.shape[0] >= 65535 and chunk_v:
                    cv = np.concatenate(chunk_v)
                    ci = np.concatenate(chunk_i).astype("<u2").reshape(-1)
                    name = f"1PIEDRA_GRANDE_VAR_{mesh_counter:02d}"
                    children.append(_emit_big_mesh(name, cv, ci, mat_idx, cast=True))
                    chunk_v, chunk_i, chunk_off = [], [], 0
                    mesh_counter += 1
                chunk_v.append(svp)
                chunk_i.append(sip.astype(np.uint32) + chunk_off)
                chunk_off += svp.shape[0]
            if chunk_v:
                cv = np.concatenate(chunk_v)
                ci = np.concatenate(chunk_i).astype("<u2").reshape(-1)
                name = "1PIEDRA_GRANDE_VAR" if mesh_counter == 0 else f"1PIEDRA_GRANDE_VAR_{mesh_counter:02d}"
                children.append(_emit_big_mesh(name, cv, ci, mat_idx, cast=True))
                mesh_counter += 1

        # Collision meshes (convex proxy per stone), separate non-cast meshes.
        if col_v:
            chunk_v, chunk_i, chunk_off, col_n = [], [], 0, 0
            for svp, sip in zip(col_v, col_i):
                if chunk_off + svp.shape[0] >= 65535 and chunk_v:
                    cv = np.concatenate(chunk_v)
                    ci = np.concatenate(chunk_i).astype("<u2").reshape(-1)
                    children.append(_emit_big_mesh(f"1PIEDRA_GRANDE_VAR__COL_{col_n:02d}", cv, ci, int(spec.get("big_stone_material", spec["stone_material"])), cast=False, flags=[False, False, False]))
                    chunk_v, chunk_i, chunk_off = [], [], 0
                    col_n += 1
                chunk_v.append(svp)
                chunk_i.append(sip.astype(np.uint32) + chunk_off)
                chunk_off += svp.shape[0]
            if chunk_v:
                cv = np.concatenate(chunk_v)
                ci = np.concatenate(chunk_i).astype("<u2").reshape(-1)
                name = "1PIEDRA_GRANDE_VAR__COL" if col_n == 0 else f"1PIEDRA_GRANDE_VAR__COL_{col_n:02d}"
                children.append(_emit_big_mesh(name, cv, ci, int(spec.get("big_stone_material", spec["stone_material"])), cast=False, flags=[False, False, False]))

        big_stone_summary = {
            "count": len(big_sizes),
            "target": n_big_target,
            "size_m": {
                "min": round(min(big_sizes), 6),
                "p50": round(float(np.median(big_sizes)), 6),
                "max": round(max(big_sizes), 6),
            },
            "height_m": {
                "min": round(min(big_heights), 6),
                "max": round(max(big_heights), 6),
            },
            "hw_ratio": {
                "min": round(min(big_hw_ratios), 6),
                "max": round(max(big_hw_ratios), 6),
            },
            "burial_ratio": {
                "min": round(min(big_burial), 6),
                "max": round(max(big_burial), 6),
            },
            "tri_per_stone": {
                "min": int(min(big_tris)),
                "max": int(max(big_tris)),
            },
            "abs_s_m": {
                "min": round(min(big_abs_s), 6),
                "max": round(max(big_abs_s), 6),
            },
            "clearance_to_calzada_m": {
                "min": round(min(big_clearances), 6),
                "max": round(max(big_clearances), 6),
            },
            "small_stones_around": len(small_around_v),
        }

    written = write_kn5(output, textures, materials, make_root(f"variable_v2_{seed}", children))
    check = validate_kn5(output, require_faces=True)
    if not check["ok"]:
        raise ValueError(f"validación KN5 v2 fallida: {check}")
    base_after = sha256_file(base_file)
    if base_after != base_before:
        raise ValueError("El hash del base.kn5 cambió durante la generación")

    # Cobertura real de los pozos sobre la nube de vértices únicos.
    hole_core_counts = []
    hole_radius_counts = []
    for hd, hs, hr, _depth, _rim in params["holes"]:
        dd = np.hypot(d_unique - hd, s_unique - hs)
        hole_core_counts.append(int((dd <= 0.62 * hr).sum()))
        hole_radius_counts.append(int((dd <= hr).sum()))

    # "core" = núcleo del surco (trough > 0,9); así se mide la depresión
    # real del valle, no las rampas de entrada/salida del borde.
    rut_core = comp["rut"][(comp["trough"] > 0.9) & (comp["rut"] < -1e-9)]
    summary = {
        "seed": int(seed),
        "output": str(output),
        "bytes": written["bytes"],
        "sha256": written["sha256"],
        "elapsed_s": round(time.perf_counter() - t0, 3),
        "base_sha256_before": base_before,
        "base_sha256_after": base_after,
        "base_intact": base_before == base_after == spec["base_sha256"],
        "base_bytes": int(os.path.getsize(base_file)),
        "meshes": len(children),
        "vertices": check["vertices"],
        "faces": check["faces"],
        "texture_count": check["textures"],
        "nan_vertices": check["nan_vertices"],
        "degenerate_faces": check["degenerate_faces"],
        "bad_indices": check["bad_indices"],
        "kn5_parse_complete": True,
        "road_vertices": total_road_vertices,
        "changed_road_vertices": changed_vertices,
        "delta_m": {
            "min": round(min_delta, 6),
            "max": round(max_delta, 6),
            "mean_abs": round(mean_abs_delta / max(1, total_road_vertices), 6),
        },
        "relief_components_m": {
            "rut_core_depression": {
                "trough_threshold": 0.9,
                "min_depth": round(float(-rut_core.max()), 6) if rut_core.size else 0.0,
                "max_depth": round(float(-rut_core.min()), 6) if rut_core.size else 0.0,
            },
            "rut_shoulder_max": round(float(comp["shoulder"].max()), 6),
            "pothole_depression": {
                "param_min": round(min(h[3] for h in params["holes"]), 6),
                "param_max": round(max(h[3] for h in params["holes"]), 6),
                "observed_max": round(float(-comp["hole"].min()), 6),
            },
            "pothole_rim_max": round(float(comp["rim"].max()), 6),
            "loose_ridge_height": {
                "param": round(params["ridge_height"], 6),
                "observed_max": round(float(comp["ridge"].max()), 6),
            },
        },
        "potholes": len(params["holes"]),
        "potholes_with_core_vertices": sum(1 for n in hole_core_counts if n > 0),
        "pothole_core_vertices_min": min(hole_core_counts),
        "pothole_core_vertices_max": max(hole_core_counts),
        "pothole_radius_vertices_min": min(hole_radius_counts),
        "grip_zones": len(params["zones"]),
        "zones_per_km": round(len(params["zones"]) / (total / 1000), 2),
        "zone_split": {
            key: sum(1 for z in params["zones"] if z[2] == key)
            for key in ("RIPIO_SUELTO", "RIPIO_FIRME")
        },
        "zone_overrides": zone_overrides,
        "mesh_by_surface": zone_counts,
        "stones": n_stones,
        "stone_height_m": {
            "min": round(min(stone_heights), 6),
            "max": round(max(stone_heights), 6),
        },
        "big_stones": big_stone_summary,
        "interface": {
            "grid_m": 1.0 / GRID_Q,
            "interface_vertices": int(iface_unique.sum()),
            "base_unique_xz_positions": int(interface_packed.size),
            "max_xz_deviation_m": round(max_xz_diff, 9),
            "max_y_delta_m": round(max_interface_dy, 9),
            "max_y_deviation_vs_base_m": round(max_interface_dy_ref, 9),
            "max_uv_delta": round(max_interface_du, 9),
            "max_normal_delta": round(max_interface_dn, 9),
            "max_tangent_delta": round(max_interface_dt, 9),
            "same_frame": True,
        },
    }
    validation_path = output.with_name(output.stem + ".validacion.json")
    dump_json(validation_path, summary)
    return summary


def _copy_aux(v1_dir: Path, dest: Path) -> None:
    aux = [
        "LICENCIAS_DATOS.txt",
        "MATERIALES.txt",
        "VALIDACION.txt",
        "VEGETACION.txt",
        "map.png",
        "ai/fast_lane.ai",
        "data/generador_pacenotes.rc-notes",
        "data/map.ini",
        "extension/ext_config.ini",
        "ui/outline.png",
        "ui/preview.png",
    ]
    for rel in aux:
        src = v1_dir / rel
        if not src.is_file():
            raise FileNotFoundError(f"Falta auxiliar del piloto v1: {src}")
        out = dest / rel
        out.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, out)


def _read_surface_values(path: Path) -> dict[str, dict[str, str]]:
    out: dict[str, dict[str, str]] = {}
    current: str | None = None
    for raw in path.read_text(encoding="latin-1").splitlines():
        line = raw.strip()
        if line.startswith("[SURFACE_") and line.endswith("]"):
            current = line
            out[current] = {}
        elif current and "=" in line and not line.startswith(";"):
            k, v = line.split("=", 1)
            out[current][k.strip()] = v.strip()
    return out


def verify_v2(track_dir: Path, spec: dict, summaries: list[dict]) -> dict:
    """Verificación independiente leyendo los KN5 ya escritos."""
    paths = {
        "base": track_dir / "base.kn5",
        "var_a": track_dir / "var_a" / "variable.kn5",
        "var_b": track_dir / "var_b" / "variable.kn5",
        "repeat": track_dir / "determinismo" / "seed1101_repeat.kn5",
    }
    validations = {name: validate_kn5(path, require_faces=True) for name, path in paths.items()}

    roots_identity = {}
    for name, path in paths.items():
        k = parse_kn5(path.read_bytes())
        roots_identity[name] = bool(
            np.allclose(k["root"].get("transform", IDENTITY), IDENTITY, atol=0.0)
        )

    # Recomparación de la interfaz leyendo directamente los KN5 generados.
    mesh_keys = [m["key"] for m in spec["road_meta"]]
    with np.load(track_dir / "spec_data.npz", allow_pickle=False) as zd:
        interface_packed = np.sort(zd["interface_packed"])
        interface_y = zd["interface_y"]
        order = np.argsort(interface_packed, kind="stable")
        interface_packed = interface_packed[order]
        interface_y = interface_y[order]
        original_v = {k: zd[f"{k}_v"].copy() for k in mesh_keys}
    interface_from_files: dict[str, dict] = {}
    for label in ("var_a", "var_b", "repeat"):
        k = parse_kn5(paths[label].read_bytes())
        meshes = list(iter_meshes(k["root"]))
        road_meshes = meshes[: len(mesh_keys)]
        max_xz = max_y = max_u = max_n = max_t = 0.0
        matched_keys: set[int] = set()
        occurrences = 0
        for meta, m in zip(spec["road_meta"], road_meshes):
            v0 = original_v[meta["key"]]
            v = m["v"]
            packed = pack_keys(v0[:, 0], v0[:, 2])
            iface = contains_sorted(interface_packed, packed)
            matched_keys.update(packed[iface].tolist())
            occurrences += int(iface.sum())
            if not iface.any():
                continue
            max_xz = max(
                max_xz,
                float(
                    np.max(
                        np.abs(
                            v[:, [0, 2]][iface] - v0[:, [0, 2]][iface]
                        )
                    )
                ),
            )
            max_y = max(max_y, float(np.max(np.abs(v[iface, 1] - v0[iface, 1]))))
            max_u = max(max_u, float(np.max(np.abs(v[iface, 6:8] - v0[iface, 6:8]))))
            max_n = max(max_n, float(np.max(np.abs(v[iface, 3:6] - v0[iface, 3:6]))))
            max_t = max(max_t, float(np.max(np.abs(v[iface, 8:11] - v0[iface, 8:11]))))
        interface_from_files[label] = {
            "interface_vertices": len(matched_keys),
            "interface_vertex_occurrences": occurrences,
            "max_xz_deviation_m": round(max_xz, 9),
            "max_y_delta_m": round(max_y, 9),
            "max_uv_delta": round(max_u, 9),
            "max_normal_delta": round(max_n, 9),
            "max_tangent_delta": round(max_t, 9),
            "matches_spec": len(matched_keys) == spec["interface_vertices"],
        }
    _ = interface_y  # referencia conservada para trazabilidad

    surface_values = _read_surface_values(track_dir / "data" / "surfaces.ini")
    expected = {f"[SURFACE_{23 + k}]": spec_block for k, spec_block in enumerate(
        [
            {"KEY": "RIPIO_FIRME", "FRICTION": "0.850", "DAMPING": "0.004"},
            {"KEY": "RIPIO_SUELTO", "FRICTION": "0.550", "DAMPING": "0.075"},
            {"KEY": "HUELLO", "FRICTION": "0.880", "DAMPING": "0.002"},
            {"KEY": "PIEDRA", "FRICTION": "0.500", "DAMPING": "0.030"},
        ]
    )}
    surfaces_ok = all(
        all(surface_values.get(section, {}).get(k) == v for k, v in fields.items())
        for section, fields in expected.items()
    )

    models_ok = all(
        "POSITION=0,0,0" in (track_dir / name).read_text(encoding="latin-1")
        and "ROTATION=0,0,0" in (track_dir / name).read_text(encoding="latin-1")
        for name in ("models.ini", "models_var_a.ini", "models_var_b.ini")
    )

    determinism = {
        "seed": summaries[0]["seed"],
        "var_a_sha256": summaries[0]["sha256"],
        "repeat_sha256": summaries[2]["sha256"],
        "identical": summaries[0]["sha256"] == summaries[2]["sha256"],
        "repeat_path": str(paths["repeat"]),
    }

    result = {
        "validations": validations,
        "all_kn5_parse_complete": all(v["sha256"] == sha256_file(p) for name, p in paths.items() for v in [validations[name]]),
        "roots_identity": roots_identity,
        "interface_from_files": interface_from_files,
        "surface_values": surface_values,
        "surfaces_exact": surfaces_ok,
        "models_same_frame": models_ok,
        "determinism": determinism,
    }
    result["all_checks_ok"] = (
        all(v["ok"] for v in validations.values())
        and all(roots_identity.values())
        and all(
            x["matches_spec"]
            and x["max_xz_deviation_m"] == 0.0
            and x["max_y_delta_m"] == 0.0
            and x["max_uv_delta"] == 0.0
            and x["max_normal_delta"] == 0.0
            and x["max_tangent_delta"] == 0.0
            for x in interface_from_files.values()
        )
        and surfaces_ok
        and models_ok
        and determinism["identical"]
    )
    return result


def init_v2(args: argparse.Namespace) -> dict:
    t0 = time.perf_counter()
    v1_dir = Path(args.spec_dir).resolve()
    dest = Path(args.track_dir).resolve()
    if dest.exists():
        raise FileExistsError(f"La carpeta destino ya existe; no se sobrescribe: {dest}")
    if not v1_dir.is_dir():
        raise FileNotFoundError(v1_dir)

    spec = load_json(v1_dir / "spec.json")
    source_zip = Path(spec["source_zip"]).resolve()
    if not source_zip.is_file():
        raise FileNotFoundError(source_zip)
    source_surface_member = (
        spec["source_kn5_member"].rsplit("/", 1)[0] + "/data/surfaces.ini"
    )
    surfaces_v2, surface_keys = _append_surfaces_v2(
        _read_source_surfaces(source_zip, source_surface_member)
    )

    dest.mkdir(parents=True)
    (dest / "var_a").mkdir()
    (dest / "var_b").mkdir()
    (dest / "determinismo").mkdir()
    (dest / "ui" / "var_a").mkdir(parents=True)
    (dest / "ui" / "var_b").mkdir(parents=True)

    shutil.copy2(v1_dir / "base.kn5", dest / "base.kn5")
    shutil.copy2(v1_dir / "spec_data.npz", dest / "spec_data.npz")
    shutil.copy2(v1_dir / "spec_assets.npz", dest / "spec_assets.npz")
    _copy_aux(v1_dir, dest)
    (dest / "data" / "surfaces.ini").write_bytes(surfaces_v2)

    new_spec = dict(spec)
    new_spec["spec_version"] = SPEC_VERSION
    new_spec["track_name"] = "rio_grande_varpilot_v2"
    new_spec["v2_source_spec"] = str(v1_dir / "spec.json")
    dump_json(dest / "spec.json", new_spec)

    total = float(spec["ai_total_m"])
    write_kn5(
        dest / "rio_grande_varpilot_v2.kn5",
        [],
        [],
        make_root("rio_grande_varpilot_v2", []),
    )
    (dest / "models.ini").write_text(_models_ini("var_a/variable.kn5"), encoding="latin-1")
    (dest / "models_var_a.ini").write_text(_models_ini("var_a/variable.kn5"), encoding="latin-1")
    (dest / "models_var_b.ini").write_text(_models_ini("var_b/variable.kn5"), encoding="latin-1")
    (dest / "ui" / "ui_track.json").write_bytes(
        _ui_track(
            "rio_grande_varpilot_v2",
            "Piloto v2: base comun + capa variable reforzada por semilla.",
            total,
        )
    )
    (dest / "ui" / "var_a" / "ui_track.json").write_bytes(
        _ui_track(
            "Rio Grande - var A v2",
            f"Piloto v2 · semilla {args.seed_a} · {int(total)} m.",
            total,
        )
    )
    (dest / "ui" / "var_b" / "ui_track.json").write_bytes(
        _ui_track(
            "Rio Grande - var B v2",
            f"Piloto v2 · semilla {args.seed_b} · {int(total)} m.",
            total,
        )
    )

    summaries = []
    for layout, seed in (("var_a", args.seed_a), ("var_b", args.seed_b)):
        summary = generate_v2(dest, seed, dest / layout / "variable.kn5")
        summary["layout"] = layout
        summaries.append(summary)
    repeat = generate_v2(
        dest,
        args.seed_a,
        dest / "determinismo" / f"seed{args.seed_a}_repeat.kn5",
    )
    summaries.append(repeat)

    verification = verify_v2(dest, new_spec, summaries)
    if not verification["all_checks_ok"]:
        raise ValueError(f"verificación v2 incompleta: {verification}")

    manifest = {
        "piloto": "H4/H5 v2 — base.kn5 + variable.kn5 (relieve reforzado)",
        "creado_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "spec_version": SPEC_VERSION,
        "v1_spec_dir": str(v1_dir),
        "source_zip": str(source_zip),
        "source_kn5_sha256": spec["source_kn5_sha256"],
        "base": {
            "path": str(dest / "base.kn5"),
            "bytes": int(os.path.getsize(dest / "base.kn5")),
            "sha256": spec["base_sha256"],
            "meshes": spec["base_mesh_count"],
            "vertices": spec["base_vertices"],
        },
        "interface": {
            "grid_m": 0.001,
            "road_vertices_matching_base_xz": spec["interface_vertices"],
            "frame": "X este, Y altura, Z=-norte; root identity; POSITION/ROTATION=0",
        },
        "surfaces": {
            "path": str(dest / "data" / "surfaces.ini"),
            "sha256": sha256_file(dest / "data" / "surfaces.ini"),
            "bytes": int(os.path.getsize(dest / "data" / "surfaces.ini")),
            "keys": surface_keys,
            "exact_values": verification["surface_values"],
        },
        "variants": summaries[:2],
        "determinism": verification["determinism"],
        "verification": verification,
        "total_elapsed_s": round(time.perf_counter() - t0, 3),
        "driving_test": "DIFERIDO: no se abrio Assetto Corsa",
    }
    dump_json(dest / "manifiesto.json", manifest)
    return manifest


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(
        prog="variador_v2.py",
        description="Piloto H4/H5 v2: relieve reforzado, generación <30 s y verificación completa.",
    )
    sub = p.add_subparsers(dest="cmd", required=True)
    pi = sub.add_parser("init-v2", help="Crea la carpeta v2 NUEVA a partir de la spec del piloto v1")
    pi.add_argument("--spec-dir", required=True, help="Carpeta del piloto v1 (solo lectura)")
    pi.add_argument("--track-dir", required=True, help="Carpeta NUEVA; debe no existir")
    pi.add_argument("--seed-a", type=int, default=1101)
    pi.add_argument("--seed-b", type=int, default=2202)

    pg = sub.add_parser("generate", help="Genera un variable.kn5 v2 en ruta nueva")
    pg.add_argument("--spec-dir", required=True)
    pg.add_argument("--seed", type=int, required=True)
    pg.add_argument("--output", required=True)

    args = p.parse_args(argv)
    try:
        if args.cmd == "init-v2":
            result = init_v2(args)
        else:
            result = generate_v2(Path(args.spec_dir), args.seed, Path(args.output))
    except Exception as e:
        print(
            json.dumps({"ok": False, "error": str(e)}, ensure_ascii=False),
            file=sys.stderr,
        )
        return 2
    print(json.dumps({"ok": True, **result}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
