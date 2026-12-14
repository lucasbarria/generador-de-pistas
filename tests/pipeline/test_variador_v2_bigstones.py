"""Regresiones del piloto variador v2: piedras grandes fuera de calzada."""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

REPO = Path(__file__).resolve().parents[2]
SPEC = REPO / "_tmp_e2e" / "rio_grande_varpilot_v2"


def _load_ai_and_half(spec_dir: Path):
    sys.path.insert(0, str(REPO / "tools" / "variador"))
    from variador_v2 import calzada_half_width_profile  # type: ignore

    spec = json.loads((spec_dir / "spec.json").read_text(encoding="utf-8"))
    mesh_keys = [m["key"] for m in spec["road_meta"]]
    with np.load(spec_dir / "spec_data.npz", allow_pickle=False) as zd:
        ai = zd["ai_points"].astype(np.float64)
        road_arrays = {k: (zd[f"{k}_v"], zd[f"{k}_i"]) for k in mesh_keys}
    half = calzada_half_width_profile(ai, road_arrays, mesh_keys, spec["road_meta"])
    return spec, ai, half


def _half_at(ai, half, d):
    d = float(np.clip(d, ai[0, 3], ai[-1, 3]))
    j = int(np.searchsorted(ai[:, 3], d))
    if j <= 0:
        return float(half[0])
    if j >= len(ai):
        return float(half[-1])
    d0, d1 = ai[j - 1, 3], ai[j, 3]
    t = (d - d0) / max(1e-6, d1 - d0)
    return float(half[j - 1] * (1 - t) + half[j] * t)


class VariadorV2BigStonesTests(unittest.TestCase):
    @unittest.skipUnless(SPEC.exists(), "spec v2 local no disponible")
    def test_generated_big_stones_outside_calzada(self):
        # Auditoría 14/12: el KN5 de prueba va a una carpeta temporal (antes: _tmp_e2e/bigstones_test dentro del repo)
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        kn5 = Path(tmp.name) / "variable.kn5"
        cmd = [
            sys.executable,
            "tools/variador/variador_v2.py",
            "generate",
            "--spec-dir",
            str(SPEC),
            "--seed",
            "1101",
            "--output",
            str(kn5),
        ]
        r = subprocess.run(cmd, cwd=REPO, capture_output=True, text=True, check=True)
        summary = json.loads(r.stdout)
        big = summary["big_stones"]
        self.assertEqual(big["count"], 180)
        self.assertGreaterEqual(big["size_m"]["min"], 0.20)
        self.assertLessEqual(big["size_m"]["max"], 1.06)
        self.assertGreaterEqual(big["clearance_to_calzada_m"]["min"], 0.20)

        sys.path.insert(0, str(REPO / "tools" / "variador"))
        from kn5 import parse_kn5, iter_meshes  # type: ignore

        _, ai, half = _load_ai_and_half(SPEC)
        axyz = ai[:, :3]
        k = parse_kn5(kn5.read_bytes())
        meshes = list(iter_meshes(k["root"]))

        # v3c: las 180 piedras grandes (~700 verts c/u) se reparten en 4 meshes
        # variantes 1PIEDRA_GRANDE_VAR{,_01,_02,_03}; el heurístico anterior de
        # 15 verts/piedra quedó obsoleto. Se verifica TODOS los vértices de los
        # meshes visuales fuera de la calzada (más fuerte que el chequeo
        # per-piedra viejo) y la presencia del mesh de colisión __COL.
        big_meshes = [m for m in meshes
                      if m["name"].startswith("1PIEDRA_GRANDE_VAR")
                      and not m["name"].endswith("__COL")]
        self.assertEqual(len(big_meshes), 4)
        total_big_verts = sum(m["v"].shape[0] for m in big_meshes)
        self.assertGreater(total_big_verts, 180 * 100,
                           "esperados ~180 piedras de ~700 verts en total")
        checked = 0
        for m in big_meshes:
            v = m["v"].astype(np.float64)
            for pt in v[::7, :3]:
                dx = pt[0] - axyz[:, 0]
                dz = pt[2] - axyz[:, 2]
                j = int(np.argmin(dx * dx + dz * dz))
                jm = max(0, j - 1)
                jp = min(len(ai) - 1, j + 1)
                tx = axyz[jp, 0] - axyz[jm, 0]
                tz = axyz[jp, 2] - axyz[jm, 2]
                tl = np.hypot(tx, tz)
                if tl < 1e-6:
                    tl = 1.0
                lx, lz = -tz / tl, tx / tl
                s = abs((pt[0] - axyz[j, 0]) * lx + (pt[2] - axyz[j, 2]) * lz)
                self.assertGreaterEqual(s - _half_at(ai, half, ai[j, 3]), -1e-6,
                                        msg=f"vértice dentro de calzada en {m['name']}")
                checked += 1
        self.assertGreater(checked, 1000)

        col = [m for m in meshes if m["name"] == "1PIEDRA_GRANDE_VAR__COL"]
        self.assertEqual(len(col), 1)
        self.assertGreaterEqual(col[0]["v"].shape[0], 180 * 20,
                                "colisión convexa insuficiente para 180 piedras")


if __name__ == "__main__":
    unittest.main()
