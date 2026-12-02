"""Piloto H4/H5: separar la pista en base.kn5 + capa variable por semilla.

Uso rápido (siempre sin AC):
    python tools/variador/variador.py init \
      --source-zip _tmp_e2e/v9f_export/rio_grande_visual_v9.zip \
      --track-dir _tmp_e2e/rio_grande_varpilot

    python tools/variador/variador.py generate \
      --spec-dir _tmp_e2e/rio_grande_varpilot \
      --seed 3303 --output _tmp_e2e/rio_grande_varpilot/var_c/variable.kn5

`generate` NO recrea base.kn5: valida su hash y escribe solo el variable.kn5
nuevo (más un JSON de validación al lado). El init es único y parte de un ZIP
ya exportado; no necesita UI, DEM, OSM ni src/.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import random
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
    subset_assets,
    tangents_from_normals,
    validate_kn5,
    write_kn5,
)

SPEC_VERSION = 1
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


def dump_json(path: Path, obj: Any) -> None:
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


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


def is_stone_mesh(name: str) -> bool:
    return name.startswith("STONES_")


def pack_keys(x: np.ndarray, z: np.ndarray, q: int = GRID_Q) -> np.ndarray:
    ix = np.rint(np.asarray(x, dtype=np.float64) * q).astype(np.int64)
    iz = np.rint(np.asarray(z, dtype=np.float64) * q).astype(np.int64)
    return (
        (iz.astype(np.uint64) & np.uint64(0xFFFFFFFF)) << np.uint64(32)
    ) | (ix.astype(np.uint64) & np.uint64(0xFFFFFFFF))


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
    """fast_lane.ai v7: (x, y, z, dist, id) por punto."""
    import struct

    ver, n, a, b = struct.unpack_from("<iiii", data, 0)
    if ver != 7 or n <= 1 or len(data) < 16 + n * 20 + 4 + n * 72 + 4:
        raise ValueError(f"fast_lane.ai inválido (versión {ver}, n={n})")
    out = np.empty((n, 5), dtype=np.float64)
    o = 16
    for i in range(n):
        x, y, z, d = struct.unpack_from("<ffff", data, o)
        idx = struct.unpack_from("<i", data, o + 16)[0]
        out[i] = (x, y, z, d, idx)
        o += 20
    if not np.isfinite(out).all() or np.any(np.diff(out[:, 3]) < 0):
        raise ValueError("fast_lane.ai con distancias no monótonas o NaN")
    return out


def nearest_ai(xy: np.ndarray, ai: np.ndarray, chunk: int = 2048) -> tuple[np.ndarray, np.ndarray]:
    """Distancia recorrida y desplazamiento lateral respecto de la línea de IA.

    xy es (n,2) en coordenadas KN5 (X este, Z = -norte). Se calcula por chunks
    para no materializar una matriz n×1338 de distancias.
    """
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


def delta_for(
    d: np.ndarray,
    s: np.ndarray,
    seed: int,
    phases: tuple[float, float, float, float],
    holes: list[tuple[float, float, float, float]],
) -> np.ndarray:
    """Depresiones/surcos 1–3 cm. Determinista por semilla y posición física."""
    p0, p1, p2, p3 = phases
    d = np.asarray(d, dtype=np.float64)
    s = np.asarray(s, dtype=np.float64)
    wave = (
        0.50 * np.sin(d * 0.21 + p0)
        + 0.30 * np.sin(d * 0.073 + p1) * np.sin(s * 1.1 + p2)
        + 0.20 * np.cos(s * 2.3 + p3)
    )
    rut = np.exp(-(((np.abs(s) - 0.75) / 0.22) ** 2))
    delta = 0.004 * wave - 0.012 * rut * (0.6 + 0.4 * (wave + 1) / 2)
    for hd, hs, hr, depth in holes:
        dd = np.hypot(d - hd, s - hs)
        w = np.clip(1 - dd / hr, 0, 1) ** 2
        delta = delta - depth * w
    return np.clip(delta, -0.030, 0.010)


def make_params(seed: int, total: float) -> dict:
    rng = random.Random(seed)
    phases = tuple(rng.uniform(0, 2 * math.pi) for _ in range(4))
    n_holes = max(20, int(round(total / 100)))  # ≈10 pozos/km
    holes = []
    for _ in range(n_holes):
        holes.append(
            (
                rng.uniform(40, max(41, total - 40)),
                rng.uniform(-1.9, 1.9),
                rng.uniform(0.30, 0.75),
                rng.uniform(0.012, 0.030),
            )
        )
    n_zones = max(8, int(round(total / 250)))  # ≥3,7 zonas/km
    zones = []
    for k in range(n_zones):
        centre = (k + 0.5) * total / n_zones + rng.uniform(-35, 35)
        half = rng.uniform(30, 58)
        zones.append((centre - half, centre + half))
    return {"phases": phases, "holes": holes, "zones": zones}


def _append_surfaces(source: bytes) -> tuple[bytes, list[str]]:
    text = source.decode("latin-1")
    idx = []
    for line in text.splitlines():
        if line.strip().startswith("[SURFACE_"):
            try:
                idx.append(int(line.strip()[9:-1]))
            except ValueError:
                pass
    first = max(idx, default=-1) + 1
    specs = [
        ("RIPIO_FIRME", "0.810", "0.006", "0.008", "0.55", "0.15", "0.006"),
        ("RIPIO_SUELTO", "0.660", "0.045", "0.014", "0.32", "0.65", "0.018"),
        ("HUELLO", "0.870", "0.002", "0.004", "0.80", "0.10", "0.004"),
        ("PIEDRA", "0.550", "0.020", "0.006", "0.25", "0.20", "0.010"),
    ]
    blocks = []
    for k, (key, fr, damp, sh, sl, dirt, vib) in enumerate(specs):
        blocks.append(
            f"\r\n; Piloto de variantes: same track, distinto agarre por zona (H4/H5).\r\n"
            f"[SURFACE_{first + k}]\r\nKEY={key}\r\nFRICTION={fr}\r\nDAMPING={damp}\r\n"
            f"WAV=\r\nWAV_PITCH=0\r\nFF_EFFECT=NULL\r\nDIRT_ADDITIVE={dirt}\r\n"
            f"IS_VALID_TRACK=1\r\nBLACK_FLAG_TIME=0\r\nBLACK_FLAG=0\r\n"
            f"SIN_HEIGHT={sh}\r\nSIN_LENGTH={sl}\r\nIS_PITLANE=0\r\n"
            f"VIBRATION_GAIN={vib}\r\nVIBRATION_LENGTH=0.5\r\n"
        )
    return source + b"\r\n" + "".join(blocks).encode("latin-1"), [s[0] for s in specs]


def _models_ini(layout: str, variable_rel: str) -> str:
    return (
        f"; Capa estática compartida + capa variable de la semilla de {layout}.\r\n"
        f"; POSITION/ROTATION en 0: mismo marco de coordenadas, sin transformaciones.\r\n"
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


def _read_source(source_zip: Path) -> tuple[dict, dict]:
    if not source_zip.is_file():
        raise FileNotFoundError(source_zip)
    with zipfile.ZipFile(source_zip) as z:
        kn5_names = [
            n for n in z.namelist() if n.lower().endswith(".kn5") and "/content/tracks/" in ("/" + n)
        ]
        if not kn5_names:
            raise ValueError(f"No hay KN5 de pista en {source_zip}")
        kn5_name = max(kn5_names, key=lambda n: z.getinfo(n).file_size)
        prefix = kn5_name.rsplit("/", 1)[0] + "/"
        data = z.read(kn5_name)
        aux = {}
        for n in z.namelist():
            if not n.startswith(prefix) or n.endswith("/"):
                continue
            rel = n[len(prefix) :]
            if rel.endswith(".kn5"):
                continue
            aux[rel] = z.read(n)
    k = parse_kn5(data)
    return {
        "data": data,
        "sha256": sha256_bytes(data),
        "name": kn5_name,
        "prefix": prefix,
        "surfaces": aux.pop("data/surfaces.ini", b""),
        "aux": aux,
    }, k


def init_pilot(args: argparse.Namespace) -> dict:
    t0 = time.perf_counter()
    track_dir = Path(args.track_dir).resolve()
    if track_dir.exists():
        raise FileExistsError(f"La carpeta destino ya existe; no se sobrescribe nada: {track_dir}")
    source, kn5 = _read_source(Path(args.source_zip).resolve())
    meshes = list(iter_meshes(kn5["root"]))
    road = [m for m in meshes if surface_of_mesh(m["name"]) is not None]
    stones = [m for m in meshes if is_stone_mesh(m["name"])]
    base = [m for m in meshes if m not in road and m not in stones]
    if not road or not base:
        raise ValueError("El KN5 de origen no tiene mallas de calzada/base reconocibles")

    ai = parse_ai(source["aux"]["ai/fast_lane.ai"])
    total = float(ai[-1, 3])

    # ---------- base.kn5: estático, sin calzada variable ni piedras ----------
    base_mats, base_tex, base_matmap = subset_assets(kn5, base)
    base_children = []
    for m in base:
        c = dict(m)
        c["mat"] = base_matmap[int(m["mat"])]
        c["children"] = []
        base_children.append(c)
    track_dir.mkdir(parents=True)
    (track_dir / "var_a").mkdir()
    (track_dir / "var_b").mkdir()
    (track_dir / "ui" / "var_a").mkdir(parents=True)
    (track_dir / "ui" / "var_b").mkdir(parents=True)
    base_file = track_dir / "base.kn5"
    base_info = write_kn5(base_file, base_tex, base_mats, make_root("rio_grande_varpilot_base", base_children))

    # ---------- spec: ONLY lo necesario para regenerar la capa variable ----------
    var_mats, var_tex, var_matmap = subset_assets(kn5, road + stones)
    mat_name_to_local = {
        mat["name"]: k for k, mat in enumerate(var_mats)
    }
    if "stone" not in mat_name_to_local:
        raise ValueError("Falta el material 'stone' en el KN5 de origen")

    road_meta = []
    arrays: dict[str, np.ndarray] = {}
    all_packed = []
    base_packed = []
    for m in base:
        base_packed.append(pack_keys(m["v"][:, 0], m["v"][:, 2]))
    interface_packed = np.unique(np.concatenate(base_packed))
    for k, m in enumerate(road):
        key = f"m{k:04d}"
        v = np.ascontiguousarray(m["v"], dtype="<f4")
        i = np.ascontiguousarray(m["i"], dtype="<u2")
        arrays[f"{key}_v"] = v
        arrays[f"{key}_i"] = i
        all_packed.append(pack_keys(v[:, 0], v[:, 2]))
        road_meta.append(
            {
                "key": key,
                "name": m["name"],
                "mat": mat_name_to_local[kn5["materials"][int(m["mat"])]["name"]],
                "flags": [bool(x) for x in m["flags"]],
                "layer": int(m["layer"]),
                "lod": [float(x) for x in m["lod"]],
                "center": [float(x) for x in m["center"]],
                "radius": float(m["radius"]),
                "cast": bool(m["cast"]),
                "vertices": int(v.shape[0]),
                "faces": int(i.size // 3),
            }
        )
    packed_all = np.concatenate(all_packed)
    _, first = np.unique(packed_all, return_index=True)
    first_sorted = np.sort(first)
    unique_packed = np.unique(packed_all)
    unique_x = np.concatenate([m["v"][:, 0] for m in road])
    unique_z = np.concatenate([m["v"][:, 2] for m in road])
    unique_xy = np.column_stack(
        (unique_x[first_sorted], unique_z[first_sorted])
    ).astype(np.float64)
    # interface_y: referencia original para comparar la interfaz base/variable
    interface_mask = np.isin(unique_packed, interface_packed)
    interface_set = set(interface_packed.tolist())
    y_by_key: dict[int, float] = {}
    all_v = np.concatenate([m["v"] for m in road])
    for key, y in zip(packed_all.tolist(), all_v[:, 1].tolist()):
        if key in interface_set and key not in y_by_key:
            y_by_key[key] = y
    interface_y = np.array(
        [[k, y_by_key.get(k, 0.0)] for k in interface_packed.tolist()],
        dtype=np.float64,
    )

    arrays["ai_points"] = ai
    arrays["interface_packed"] = interface_packed
    arrays["interface_y"] = interface_y
    arrays["unique_packed"] = unique_packed
    arrays["unique_xy"] = unique_xy
    spec_dir = track_dir
    np.savez_compressed(spec_dir / "spec_data.npz", **arrays)
    asset_arrays = {
        f"tex_{k}": np.frombuffer(t["data"], dtype=np.uint8)
        for k, t in enumerate(var_tex)
    }
    np.savez_compressed(spec_dir / "spec_assets.npz", **asset_arrays)

    spec = {
        "spec_version": SPEC_VERSION,
        "source_zip": str(Path(args.source_zip).resolve()),
        "source_kn5_member": source["name"],
        "source_kn5_sha256": source["sha256"],
        "track_name": "rio_grande_varpilot",
        "base_file": "base.kn5",
        "base_sha256": base_info["sha256"],
        "base_bytes": base_info["bytes"],
        "ai_total_m": total,
        "mesh_count": len(road),
        "road_vertices": int(sum(m["v"].shape[0] for m in road)),
        "road_faces": int(sum(m["i"].size // 3 for m in road)),
        "base_mesh_count": len(base),
        "base_vertices": int(sum(m["v"].shape[0] for m in base)),
        "interface_vertices": int(interface_mask.sum()),
        "road_meta": road_meta,
        "materials": var_mats,
        "textures": [{"name": t["name"], "length": len(t["data"])} for t in var_tex],
        "stone_material": mat_name_to_local["stone"],
    }
    dump_json(spec_dir / "spec.json", spec)

    # ---------- paquete AC (auxiliares intactos + surfaces con 4 claves nuevas) ----------
    for rel, blob in source["aux"].items():
        out = track_dir / rel
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_bytes(blob)
    new_surfaces, new_keys = _append_surfaces(source["surfaces"])
    (track_dir / "data" / "surfaces.ini").write_bytes(new_surfaces)
    write_kn5(
        track_dir / "rio_grande_varpilot.kn5",
        [],
        [],
        make_root("rio_grande_varpilot", []),
    )
    (track_dir / "models.ini").write_text(_models_ini("var_a", "var_a/variable.kn5"), encoding="latin-1")
    (track_dir / "models_var_a.ini").write_text(_models_ini("var_a", "var_a/variable.kn5"), encoding="latin-1")
    (track_dir / "models_var_b.ini").write_text(_models_ini("var_b", "var_b/variable.kn5"), encoding="latin-1")
    (track_dir / "ui" / "ui_track.json").write_bytes(
        _ui_track("rio_grande_varpilot", "Piloto H4/H5: base común + capa variable por semilla.", total)
    )
    (track_dir / "ui" / "var_a" / "ui_track.json").write_bytes(
        _ui_track(
            "Río Grande — var A",
            f"Piloto H4/H5 · capa variable semilla {args.seed_a} · {int(total)} m.",
            total,
        )
    )
    (track_dir / "ui" / "var_b" / "ui_track.json").write_bytes(
        _ui_track(
            "Río Grande — var B",
            f"Piloto H4/H5 · capa variable semilla {args.seed_b} · {int(total)} m.",
            total,
        )
    )

    variants = []
    for layout, seed in (("var_a", args.seed_a), ("var_b", args.seed_b)):
        out = track_dir / layout / "variable.kn5"
        summary = generate_variant(spec_dir, seed, out)
        summary["layout"] = layout
        variants.append(summary)

    manifest = {
        "piloto": "H4/H5 base.kn5 + variable.kn5",
        "creado_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "source_zip": spec["source_zip"],
        "source_kn5_sha256": source["sha256"],
        "base": {
            "path": str(base_file),
            "bytes": base_info["bytes"],
            "sha256": base_info["sha256"],
            "meshes": len(base),
            "vertices": spec["base_vertices"],
        },
        "interface": {
            "grid_m": 1.0 / GRID_Q,
            "road_vertices_matching_base_xz": spec["interface_vertices"],
            "frame": "X este, Y altura, Z=-norte; root identity; POSITION/ROTATION=0",
        },
        "surfaces_added": new_keys,
        "variants": variants,
        "init_total_s": round(time.perf_counter() - t0, 3),
    }
    dump_json(track_dir / "manifiesto.json", manifest)
    return manifest


def generate_variant(spec_dir: Path, seed: int, output: Path) -> dict:
    """Regenera SOLO variable.kn5. No escribe base.kn5 ni toca surfaces.ini."""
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

    with np.load(spec_dir / "spec_data.npz", allow_pickle=False) as zd:
        ai = zd["ai_points"]
        interface_packed = zd["interface_packed"]
        interface_y = zd["interface_y"]
        unique_packed = zd["unique_packed"]
        unique_xy = zd["unique_xy"]
        mesh_keys = [m["key"] for m in spec["road_meta"]]
        road_arrays = {k: (zd[f"{k}_v"].copy(), zd[f"{k}_i"].copy()) for k in mesh_keys}
    with np.load(spec_dir / "spec_assets.npz", allow_pickle=False) as za:
        textures = [
            {"name": t["name"], "type": 1, "data": za[f"tex_{k}"].tobytes()}
            for k, t in enumerate(spec["textures"])
        ]

    total = float(spec["ai_total_m"])
    params = make_params(seed, total)
    d_unique, s_unique = nearest_ai(unique_xy, ai)
    delta_unique = delta_for(d_unique, s_unique, seed, params["phases"], params["holes"])
    delta_unique[np.isin(unique_packed, interface_packed)] = 0.0
    delta_by_key = dict(zip(unique_packed.tolist(), delta_unique.tolist()))

    children = []
    zone_counts = {"HUELLO": 0, "RIPIO_FIRME": 0, "RIPIO_SUELTO": 0}
    max_interface_dy = 0.0
    max_interface_du = 0.0
    max_interface_dn = 0.0
    max_xz_diff = 0.0
    min_delta = 0.0
    max_delta = 0.0
    mean_abs_delta = 0.0
    changed_vertices = 0
    total_road_vertices = 0

    for n, meta in enumerate(spec["road_meta"]):
        v0, idx = road_arrays[meta["key"]]
        v = v0.copy()
        packed = pack_keys(v[:, 0], v[:, 2])
        keys_list = packed.tolist()
        dv = np.fromiter(
            (delta_by_key.get(k, 0.0) for k in keys_list), dtype=np.float64, count=len(keys_list)
        )
        v[:, 1] = (v[:, 1].astype(np.float64) + dv).astype("<f4")
        nrm = compute_normals(v, idx, v0[:, 3:6])
        tan = tangents_from_normals(nrm)
        iface = np.isin(packed, interface_packed)
        nrm[iface] = v0[iface, 3:6]
        tan[iface] = v0[iface, 8:11]
        v[:, 3:6] = nrm
        v[:, 8:11] = tan

        # comparación numérica de la interfaz con la geometría original/base
        if iface.any():
            max_interface_dy = max(max_interface_dy, float(np.max(np.abs(v[iface, 1] - v0[iface, 1]))))
            max_interface_du = max(max_interface_du, float(np.max(np.abs(v[iface, 6:8] - v0[iface, 6:8]))))
            max_interface_dn = max(max_interface_dn, float(np.max(np.abs(v[iface, 3:6] - v0[iface, 3:6]))))
        max_xz_diff = max(max_xz_diff, float(np.max(np.abs(v[:, [0, 2]] - v0[:, [0, 2]]))))
        min_delta = min(min_delta, float(dv.min()))
        max_delta = max(max_delta, float(dv.max()))
        mean_abs_delta += float(np.abs(dv).sum())
        total_road_vertices += len(dv)
        changed_vertices += int((np.abs(dv) > 1e-6).sum())

        # superficie de distinto agarre por zona (semilla) + key original por defecto
        centre = v0[:, :3].mean(axis=0)
        dm, _ = nearest_ai(np.array([[centre[0], centre[2]]]), ai)
        key = surface_of_mesh(meta["name"])
        if any(a <= dm[0] <= b for a, b in params["zones"]):
            key = "RIPIO_SUELTO"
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

    # ---------- piedras sueltas grandes, visibles y con colisión ----------
    rstone = random.Random(seed + 4242)
    stone_v: list[np.ndarray] = []
    stone_i: list[np.ndarray] = []
    stone_uv: list[np.ndarray] = []
    n_stones = 420
    for k in range(n_stones):
        d = (k + rstone.random()) * total / n_stones
        s = rstone.uniform(-2.6, 2.6)
        p = point_at_distance(ai, d)
        pdelta = float(delta_for(np.array([d]), np.array([s]), seed, params["phases"], params["holes"])[0])
        cx, cy, cz = float(p[0]), float(p[1] + pdelta), float(p[2])
        radius = rstone.uniform(0.09, 0.26)
        height = rstone.uniform(0.05, 0.13)
        rot = rstone.uniform(0, 2 * math.pi)
        bottom, top = [], []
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
        si = []
        si += [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7]
        for q in range(4):
            j = (q + 1) % 4
            si += [q, j, 4 + j, q, 4 + j, 4 + q]
        sn = compute_normals(sv, np.array(si, dtype="<u2"), sv[:, 3:6])
        st = tangents_from_normals(sn)
        sv[:, 3:6] = sn
        sv[:, 8:11] = st
        stone_v.append(sv)
        stone_i.append(np.array(si, dtype="<u2"))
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

    written = write_kn5(output, textures, spec["materials"], make_root(f"variable_{seed}", children))
    check = validate_kn5(output, require_faces=True)
    if not check["ok"]:
        raise ValueError(f"validación KN5 fallida: {check}")
    base_after = sha256_file(base_file)
    if base_after != base_before:
        raise ValueError("El hash del base.kn5 cambió durante la generación")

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
            "min": round(min_delta, 5),
            "max": round(max_delta, 5),
            "mean_abs": round(mean_abs_delta / max(1, total_road_vertices), 5),
        },
        "potholes": len(params["holes"]),
        "grip_zones": len(params["zones"]),
        "zones_per_km": round(len(params["zones"]) / (total / 1000), 2),
        "mesh_by_surface": zone_counts,
        "stones": n_stones,
        "interface": {
            "grid_m": 1.0 / GRID_Q,
            "interface_vertices": int(np.isin(unique_packed, interface_packed).sum()),
            "base_unique_xz_positions": int(interface_packed.size),
            "max_xz_deviation_m": round(max_xz_diff, 9),
            "max_y_delta_m": round(max_interface_dy, 9),
            "max_uv_delta": round(max_interface_du, 9),
            "max_normal_delta": round(max_interface_dn, 9),
            "same_frame": True,
        },
    }
    validation_path = output.with_name(output.stem + ".validacion.json")
    dump_json(validation_path, summary)
    return summary


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(
        prog="variador.py",
        description="Piloto H4/H5: base.kn5 compartido + variable.kn5 determinista por semilla (sin AC).",
    )
    sub = p.add_subparsers(dest="cmd", required=True)

    pi = sub.add_parser("init", help="Único: parte un ZIP exportado en base.kn5 + spec y arma 2 layouts")
    pi.add_argument("--source-zip", required=True, help="ZIP exportado ya existente (solo lectura)")
    pi.add_argument("--track-dir", required=True, help="Carpeta NUEVA; debe no existir")
    pi.add_argument("--seed-a", type=int, default=1101)
    pi.add_argument("--seed-b", type=int, default=2202)

    pg = sub.add_parser("generate", help="Regenera SOLO variable.kn5 con una semilla nueva")
    pg.add_argument("--spec-dir", required=True, help="Carpeta creada por init (contiene spec.json/base.kn5)")
    pg.add_argument("--seed", type=int, required=True)
    pg.add_argument("--output", required=True, help="Ruta NUEVA del variable.kn5")

    args = p.parse_args(argv)
    try:
        result = init_pilot(args) if args.cmd == "init" else generate_variant(
            Path(args.spec_dir), args.seed, Path(args.output)
        )
    except Exception as e:  # CLI clara: error y salida no cero
        print(json.dumps({"ok": False, "error": str(e)}, ensure_ascii=False), file=sys.stderr)
        return 2
    print(json.dumps({"ok": True, **result}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
