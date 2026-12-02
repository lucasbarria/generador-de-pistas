"""Auditoría independiente de KN5 v5 para el piloto v2 (sin importar kn5.py).

Parser propio con `struct`, no reutiliza el lector del generador. Verifica
lectura completa, versión, NaN, índices fuera de rango y caras degeneradas.
No abre AC y no modifica los KN5 auditados.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import struct
import sys
from pathlib import Path
from typing import Any

import numpy as np


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def audit_kn5(data: bytes) -> dict[str, Any]:
    p = 0

    def rd(fmt: str) -> Any:
        nonlocal p
        v = struct.unpack_from("<" + fmt, data, p)
        p += struct.calcsize("<" + fmt)
        return v if len(v) > 1 else v[0]

    def s() -> str:
        nonlocal p
        n = rd("i")
        if n < 0 or p + n > len(data):
            raise ValueError("string KN5 fuera de rango")
        v = data[p : p + n].decode("utf-8", "replace")
        p += n
        return v

    if data[:6] != b"sc6969":
        raise ValueError("magic sc6969 ausente")
    p = 6
    version = int(rd("i"))
    if version > 5:
        rd("i")

    n_tex = int(rd("i"))
    for _ in range(n_tex):
        rd("i")
        s()
        n = int(rd("I"))
        p += n
        if p > len(data):
            raise ValueError("textura truncada")

    n_mats = int(rd("i"))
    for _ in range(n_mats):
        s(), s()
        rd("B"), rd("?"), rd("i")
        for _ in range(int(rd("i"))):
            s(), rd("f")
            rd("9f")
        for _ in range(int(rd("i"))):
            s(), rd("i"), s()

    meshes = 0
    vertices = 0
    faces = 0
    nan_vertices = 0
    degenerate_faces = 0
    bad_indices = 0
    bad_materials = 0

    def node() -> None:
        nonlocal p, meshes, vertices, faces, nan_vertices, degenerate_faces
        nonlocal bad_indices, bad_materials
        cls = int(rd("i"))
        s()
        nch = int(rd("i"))
        rd("?")
        if cls == 1:
            rd("16f")
        elif cls in (2, 3):
            rd("3?")
            nv = int(rd("I"))
            if nv * 44 + p > len(data):
                raise ValueError("vértices truncados")
            v = np.frombuffer(data, dtype="<f4", count=nv * 11, offset=p).reshape(nv, 11)
            p += nv * 44
            ni = int(rd("I"))
            if ni * 2 + p > len(data):
                raise ValueError("índices truncados")
            i = np.frombuffer(data, dtype="<u2", count=ni, offset=p)
            p += ni * 2
            mat = int(rd("I"))
            rd("I")  # layer
            rd("2f"), rd("3f"), rd("f"), rd("?")
            meshes += 1
            vertices += nv
            faces += ni // 3
            if nv and not np.isfinite(v).all():
                nan_vertices += int((~np.isfinite(v)).any(axis=1).sum())
            if mat >= n_mats:
                bad_materials += 1
            if ni:
                if i.min() < 0 or i.max() >= nv:
                    bad_indices += 1
                tri = i.reshape(-1, 3)
                a, b, c = v[tri[:, 0], :3], v[tri[:, 1], :3], v[tri[:, 2], :3]
                area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
                degenerate_faces += int((area < 1e-10).sum())
        else:
            raise ValueError(f"clase de nodo desconocida: {cls}")
        for _ in range(nch):
            node()

    node()
    return {
        "version": version,
        "textures": n_tex,
        "materials": n_mats,
        "meshes": meshes,
        "vertices": vertices,
        "faces": faces,
        "lectura_completa": p == len(data),
        "bytes_leidos": p,
        "bytes_archivo": len(data),
        "nan_vertices": nan_vertices,
        "degenerate_faces": degenerate_faces,
        "bad_indices": bad_indices,
        "bad_materials": bad_materials,
        "sha256": sha256_bytes(data),
    }


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("paths", nargs="+", help="KN5 a auditar")
    ap.add_argument("--output", required=True, help="JSON de salida (ruta nueva)")
    args = ap.parse_args()
    out = Path(args.output)
    if out.exists():
        raise FileExistsError(f"No se sobrescribe: {out}")
    result = {}
    for path in args.paths:
        result[path] = audit_kn5(Path(path).read_bytes())
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
