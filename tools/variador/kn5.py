"""Lector/escritor mínimo de KN5 v5 para el piloto de variantes.

No depende de la app, no abre AC y no modify ningún archivo existente.
Formato según el escritor de src/app.js (BinW) y el lector usado en
_tmp_e2e/v5_kn5_audit/audit.py: magic 'sc6969', versión 5, texturas DDS,
materiales, un nodo raíz y nodos malla con 11 floats por vértice.
"""

from __future__ import annotations

import hashlib
import struct
from pathlib import Path
from typing import Any

import numpy as np

MAGIC = b"sc6969"
IDENTITY = np.array(
    [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], dtype="<f4"
)


def sha256_file(path: str | Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


class _Reader:
    def __init__(self, data: bytes):
        self.d = data
        self.p = 0

    def raw(self, fmt: str) -> Any:
        size = struct.calcsize("<" + fmt)
        v = struct.unpack_from("<" + fmt, self.d, self.p)
        self.p += size
        return v if len(v) > 1 else v[0]

    def i32(self) -> int:
        return int(self.raw("i"))

    def u32(self) -> int:
        return int(self.raw("I"))

    def u16(self) -> int:
        return int(self.raw("H"))

    def u8(self) -> int:
        return int(self.raw("B"))

    def boolean(self) -> bool:
        return bool(self.raw("?"))

    def f32(self) -> float:
        return float(self.raw("f"))

    def string(self) -> str:
        n = self.i32()
        if n < 0 or self.p + n > len(self.d):
            raise ValueError(f"string KN5 inválida en offset {self.p}")
        s = self.d[self.p : self.p + n].decode("utf-8", "replace")
        self.p += n
        return s

    def floats(self, n: int) -> np.ndarray:
        arr = np.frombuffer(self.d, dtype="<f4", count=n, offset=self.p)
        self.p += 4 * n
        return arr.copy()


class _Writer:
    def __init__(self) -> None:
        self.parts: list[bytes] = []

    def raw(self, fmt: str, *values: Any) -> None:
        self.parts.append(struct.pack("<" + fmt, *values))

    def i32(self, v: int) -> None:
        self.raw("i", int(v))

    def u32(self, v: int) -> None:
        self.raw("I", int(v))

    def u16(self, v: int) -> None:
        self.raw("H", int(v))

    def u8(self, v: int) -> None:
        self.raw("B", 1 if v else 0)

    def boolean(self, v: bool) -> None:
        self.raw("?", bool(v))

    def f32(self, v: float) -> None:
        self.raw("f", float(v))

    def string(self, s: str) -> None:
        b = str(s).encode("utf-8")
        self.i32(len(b))
        self.parts.append(b)

    def array(self, arr: np.ndarray) -> None:
        self.parts.append(np.ascontiguousarray(arr).tobytes())

    def bytes(self, b: bytes) -> None:
        self.parts.append(b)

    def result(self) -> bytes:
        return b"".join(self.parts)


def parse_kn5(data: bytes) -> dict[str, Any]:
    """Parsea un KN5 v5. Falla si la lectura no consume exactamente el archivo."""
    r = _Reader(data)
    if data[:6] != MAGIC:
        raise ValueError("No es un KN5 (falta magic sc6969)")
    r.p = len(MAGIC)
    version = r.i32()
    if version > 5:
        r.i32()  # extensión usada por algunas versiones posteriores

    textures = []
    for _ in range(r.i32()):
        typ = r.i32()
        name = r.string()
        n = r.u32()
        blob = data[r.p : r.p + n]
        if len(blob) != n:
            raise ValueError(f"Textura truncada: {name}")
        r.p += n
        textures.append({"type": typ, "name": name, "data": blob})

    materials = []
    for _ in range(r.i32()):
        name, shader = r.string(), r.string()
        flag1, transparent, flag3 = r.u8(), r.boolean(), r.i32()
        props = {}
        for _ in range(r.i32()):
            k, v = r.string(), r.f32()
            r.floats(9)
            props[k] = v
        maps = []
        for _ in range(r.i32()):
            slot, idx, filename = r.string(), r.i32(), r.string()
            maps.append([slot, idx, filename])
        materials.append(
            {
                "name": name,
                "shader": shader,
                "flag1": flag1,
                "transparent": transparent,
                "flag3": flag3,
                "props": props,
                "maps": maps,
            }
        )

    def node() -> dict[str, Any]:
        cls = r.i32()
        name = r.string()
        nch = r.i32()
        enabled = r.boolean()
        out: dict[str, Any] = {
            "class": cls,
            "name": name,
            "nch": nch,
            "enabled": enabled,
            "children": [],
        }
        if cls == 1:
            out["transform"] = r.floats(16)
        elif cls in (2, 3):
            out["flags"] = [r.boolean(), r.boolean(), r.boolean()]
            nv = r.u32()
            if nv * 44 + r.p > len(data):
                raise ValueError(f"Vértices truncados en {name}")
            out["v"] = np.frombuffer(
                data, dtype="<f4", count=nv * 11, offset=r.p
            ).reshape(nv, 11).copy()
            r.p += nv * 44
            ni = r.u32()
            if ni * 2 + r.p > len(data):
                raise ValueError(f"Índices truncados en {name}")
            out["i"] = np.frombuffer(
                data, dtype="<u2", count=ni, offset=r.p
            ).copy()
            r.p += ni * 2
            out["mat"] = r.u32()
            out["layer"] = r.u32()
            out["lod"] = r.floats(2)
            out["center"] = r.floats(3)
            out["radius"] = r.f32()
            out["cast"] = r.boolean()
        else:
            raise ValueError(f"Clase de nodo KN5 desconocida: {cls} ({name})")
        out["children"] = [node() for _ in range(nch)]
        return out

    root = node()
    if r.p != len(data):
        raise ValueError(f"KN5 con {len(data) - r.p} bytes sobrantes")
    return {
        "version": version,
        "textures": textures,
        "materials": materials,
        "root": root,
    }


def _write_node(w: _Writer, node: dict[str, Any]) -> None:
    children = node.get("children", [])
    w.i32(node["class"])
    w.string(node["name"])
    w.i32(len(children))
    w.boolean(node.get("enabled", True))
    if node["class"] == 1:
        t = np.asarray(node.get("transform", IDENTITY), dtype="<f4")
        if t.shape != (16,):
            raise ValueError("Transformada de raíz inválida")
        w.array(t)
    elif node["class"] in (2, 3):
        flags = node.get("flags", [True, True, False])
        for v in flags[:3]:
            w.boolean(v)
        v = np.ascontiguousarray(node["v"], dtype="<f4")
        i = np.ascontiguousarray(node["i"], dtype="<u2")
        if v.ndim != 2 or v.shape[1] != 11:
            raise ValueError(f"Vértices inválidos en {node['name']}: {v.shape}")
        w.u32(v.shape[0])
        w.array(v)
        w.u32(i.shape[0])
        w.array(i)
        w.u32(node["mat"])
        w.u32(node.get("layer", 0))
        w.array(np.asarray(node.get("lod", [0, 0]), dtype="<f4"))
        w.array(np.asarray(node.get("center", [0, 0, 0]), dtype="<f4"))
        w.f32(node.get("radius", 0))
        w.boolean(node.get("cast", True))
    else:
        raise ValueError(f"Clase de nodo no escribible: {node['class']}")
    for child in children:
        _write_node(w, child)


def serialize_kn5(textures: list[dict], materials: list[dict], root: dict) -> bytes:
    w = _Writer()
    w.bytes(MAGIC)
    w.i32(5)
    w.i32(len(textures))
    for tex in textures:
        w.i32(tex.get("type", 1))
        w.string(tex["name"])
        data = tex["data"]
        w.u32(len(data))
        w.bytes(data)
    w.i32(len(materials))
    for mat in materials:
        w.string(mat["name"])
        w.string(mat["shader"])
        w.u8(mat.get("flag1", 0))
        w.boolean(mat.get("transparent", False))
        w.i32(mat.get("flag3", 0))
        props = mat.get("props", {})
        w.i32(len(props))
        for k, v in props.items():
            w.string(k)
            w.f32(v)
            w.array(np.zeros(9, dtype="<f4"))
        maps = mat.get("maps", [])
        w.i32(len(maps))
        for slot, idx, filename in maps:
            w.string(slot)
            w.i32(idx)
            w.string(filename)
    _write_node(w, root)
    return w.result()


def write_kn5(path: str | Path, textures: list[dict], materials: list[dict], root: dict) -> dict:
    data = serialize_kn5(textures, materials, root)
    Path(path).write_bytes(data)
    return {"bytes": len(data), "sha256": sha256_bytes(data)}


def iter_meshes(root: dict):
    """Recorre todos los nodos malla del árbol (devuelve dicts mutables)."""
    if root.get("class") in (2, 3):
        yield root
    for child in root.get("children", []):
        yield from iter_meshes(child)


def subset_assets(kn5: dict, meshes: list[dict]) -> tuple[list[dict], list[dict], dict[int, int]]:
    """Materiales/texturas usados por `meshes`, con índices de material remapeados.

    IMPORTANTE (KN5 v5): el entero de cada entrada de `maps` es un SLOT LOCAL
    del material (txDiffuse=0, txMask=1, ...), NO un índice global de textura.
    Las texturas se resuelven por nombre de archivo. Por eso se seleccionan por
    `filename` y los pares (slot, filename) se conservan sin cambios.

    Devuelve (materiales, texturas, mapa de índice de material original→nuevo).
    """
    used = sorted({int(m["mat"]) for m in meshes})
    old_to_new = {old: k for k, old in enumerate(used)}
    by_name: dict[str, dict] = {}
    for tex in kn5["textures"]:
        by_name.setdefault(tex["name"], tex)
    needed: set[str] = set()
    for old in used:
        if old >= len(kn5["materials"]):
            raise ValueError(f"Índice de material {old} fuera de rango")
        for _slot, _tidx, filename in kn5["materials"][old].get("maps", []):
            needed.add(filename)
    missing = needed - set(by_name)
    if missing:
        raise ValueError(f"Texturas referenciadas y no embebidas: {sorted(missing)[:8]}")
    textures = [t for t in kn5["textures"] if t["name"] in needed]
    materials = []
    for old in used:
        mat = dict(kn5["materials"][old])
        mat["props"] = dict(mat.get("props", {}))
        mat["maps"] = [list(x) for x in mat.get("maps", [])]
        materials.append(mat)
    return materials, textures, old_to_new


def validate_kn5(path: str | Path, require_faces: bool = True) -> dict:
    """Validación básica: parseo completo, sin NaN, índices y caras válidas."""
    data = Path(path).read_bytes()
    k = parse_kn5(data)
    meshes = list(iter_meshes(k["root"]))
    nan_vertices = 0
    degenerate_faces = 0
    bad_indices = 0
    vertices = 0
    faces = 0
    for m in meshes:
        v = m["v"]
        i = m["i"]
        vertices += int(v.shape[0])
        faces += int(i.size // 3)
        if not np.isfinite(v).all():
            nan_vertices += int((~np.isfinite(v)).any(axis=1).sum())
        if i.size:
            if i.min() < 0 or i.max() >= v.shape[0]:
                bad_indices += 1
            tri = i.reshape(-1, 3)
            if require_faces and tri.size:
                a = v[tri[:, 0], :3]
                b = v[tri[:, 1], :3]
                c = v[tri[:, 2], :3]
                area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
                degenerate_faces += int((area < 1e-10).sum())
    ok = nan_vertices == 0 and degenerate_faces == 0 and bad_indices == 0
    return {
        "ok": ok,
        "bytes": len(data),
        "sha256": sha256_bytes(data),
        "version": k["version"],
        "textures": len(k["textures"]),
        "materials": len(k["materials"]),
        "meshes": len(meshes),
        "vertices": vertices,
        "faces": faces,
        "nan_vertices": nan_vertices,
        "degenerate_faces": degenerate_faces,
        "bad_indices": bad_indices,
    }


def compute_normals(v: np.ndarray, idx: np.ndarray, fallback: np.ndarray) -> np.ndarray:
    """Normales por cara con acumulación por vértice; conserva `fallback` si colapsa."""
    pos = np.asarray(v[:, :3], dtype=np.float64)
    tri = np.asarray(idx, dtype=np.int64).reshape(-1, 3)
    n = np.zeros_like(pos)
    if tri.size:
        a, b, c = pos[tri[:, 0]], pos[tri[:, 1]], pos[tri[:, 2]]
        cr = np.cross(b - a, c - a)
        np.add.at(n, tri[:, 0], cr)
        np.add.at(n, tri[:, 1], cr)
        np.add.at(n, tri[:, 2], cr)
    length = np.linalg.norm(n, axis=1)
    out = np.asarray(fallback, dtype="<f4").copy()
    good = length > 1e-8
    out[good] = (n[good] / length[good, None]).astype("<f4")
    return out


def tangents_from_normals(normals: np.ndarray) -> np.ndarray:
    """Misma regla que src/app.js: tx = nz, ty = 0, tz = -nx."""
    tx = np.asarray(normals[:, 2], dtype=np.float64)
    tz = -np.asarray(normals[:, 0], dtype=np.float64)
    length = np.hypot(tx, tz)
    out = np.zeros((normals.shape[0], 3), dtype="<f4")
    out[:, 0] = 1.0
    good = length > 1e-4
    out[good, 0] = (tx[good] / length[good]).astype("<f4")
    out[good, 2] = (tz[good] / length[good]).astype("<f4")
    return out
