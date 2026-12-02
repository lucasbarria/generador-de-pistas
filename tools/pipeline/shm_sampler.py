"""Muestreador externo del shared memory de AC (física), sin interpolar.

Cada fila se escribe solo cuando cambia ``packetId``: así no se inventan
muestras repetidas si el proceso externo consulta más rápido que el juego.
Guarda también ``isAIControlled`` para declarar si el auto 0 está realmente
conducido por IA (modo benchmark).
"""
from __future__ import annotations

import csv
import json
import threading
import time
from pathlib import Path

from .ac_shared_memory import SharedMemory


class SharedMemorySampler(threading.Thread):
    def __init__(self, out_csv: Path, *, poll_hz: float = 200.0,
                 stop_after_s: float | None = None) -> None:
        super().__init__(daemon=True)
        self.out_csv = out_csv
        self.poll_hz = max(10.0, poll_hz)
        self.stop_after_s = stop_after_s
        self._stop_event = threading.Event()
        self.rows = 0
        self.error = ""
        self.packet_rate_hz: float | None = None
        self.is_ai_controlled: bool | None = None
        self._first_t: float | None = None
        self._last_t: float | None = None
        self._last_packet: int | None = None

    def stop(self) -> None:
        self._stop_event.set()

    def run(self) -> None:
        fields = ["t", "packet_id", "is_ai_controlled", "pos", "kmh", "gear", "rpm",
                  "gas", "brake", "steer", "x", "y", "z", "accx", "accy", "accz"]
        fields += [f"slip_{w}" for w in ("FL", "FR", "RL", "RR")]
        fields += [f"load_{w}" for w in ("FL", "FR", "RL", "RR")]
        fields += [f"susp_{w}" for w in ("FL", "FR", "RL", "RR")]
        fields += [f"{axis}_{w}" for axis in ("cx", "cy", "cz")
                   for w in ("FL", "FR", "RL", "RR")]
        try:
            self.out_csv.parent.mkdir(parents=True, exist_ok=True)
            with self.out_csv.open("w", newline="", encoding="utf-8") as f, SharedMemory() as shm:
                writer = csv.DictWriter(f, fieldnames=fields)
                writer.writeheader()
                deadline = None if self.stop_after_s is None else time.monotonic() + self.stop_after_s
                interval = 1.0 / self.poll_hz
                while not self._stop_event.is_set():
                    if deadline is not None and time.monotonic() > deadline:
                        break
                    if not shm.ready():
                        time.sleep(interval)
                        continue
                    p = shm.physics()
                    g = shm.graphic()
                    pid = int(p.packetId)
                    if pid == self._last_packet:
                        time.sleep(interval)
                        continue
                    self._last_packet = pid
                    now = time.time()
                    if self._first_t is None:
                        self._first_t = now
                    self._last_t = now
                    self.is_ai_controlled = bool(int(p.isAIControlled))
                    row = {
                        "t": "%.6f" % now,
                        "packet_id": pid,
                        "is_ai_controlled": int(self.is_ai_controlled),
                        "pos": "%.6f" % float(g.normalizedCarPosition),
                        "kmh": "%.4f" % float(p.speedKmh),
                        "gear": int(p.gear),
                        "rpm": int(p.rpms),
                        "gas": "%.4f" % float(p.gas),
                        "brake": "%.4f" % float(p.brake),
                        "steer": "%.4f" % float(p.steerAngle),
                        "x": "%.4f" % float(g.carCoordinates[0]),
                        "y": "%.4f" % float(g.carCoordinates[1]),
                        "z": "%.4f" % float(g.carCoordinates[2]),
                        "accx": "%.5f" % float(p.accG[0]),
                        "accy": "%.5f" % float(p.accG[1]),
                        "accz": "%.5f" % float(p.accG[2]),
                    }
                    for i, w in enumerate(("FL", "FR", "RL", "RR")):
                        row[f"slip_{w}"] = "%.5f" % float(p.wheelSlip[i])
                        row[f"load_{w}"] = "%.5f" % float(p.wheelLoad[i])
                        row[f"susp_{w}"] = "%.5f" % float(p.suspensionTravel[i])
                        for j, axis in enumerate(("cx", "cy", "cz")):
                            row[f"{axis}_{w}"] = "%.5f" % float(p.tyreContactPoint[i][j])
                    writer.writerow(row)
                    self.rows += 1
                    if self.rows % 200 == 0:
                        f.flush()
                    time.sleep(interval)
                if self._first_t is not None and self._last_t is not None and self.rows > 1:
                    self.packet_rate_hz = (self.rows - 1) / (self._last_t - self._first_t)
        except Exception as e:  # pragma: no cover - depende del entorno AC
            self.error = repr(e)

    def sidecar(self, path: Path) -> dict:
        data = {
            "source": "AC shared memory acpmf_physics/acpmf_graphic (packetId dedup)",
            "poll_hz": self.poll_hz,
            "rows_written": self.rows,
            "unique_packet_rate_hz": self.packet_rate_hz,
            "is_ai_controlled_observed": self.is_ai_controlled,
            "error": self.error,
        }
        path.write_text(json.dumps(data, indent=2, sort_keys=True), encoding="utf-8")
        return data
