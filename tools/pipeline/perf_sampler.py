"""Medición real de FPS de AC desde su memoria compartida (acpmf_graphics).

El pipeline no inventa FPS: lee el contador de paquetes gráficos que AC
actualiza en cada frame y calcula la tasa media y la peor ventana de 1 s.
No envía teclas, no cambia el foco y no escribe fuera del directorio de corrida.
"""
from __future__ import annotations

import ctypes
import threading
import time
from pathlib import Path

from .common import write_json

_MAP_NAME = 'Local\\acpmf_graphics'
_K32 = None
_FILE_MAP_READ = 0x04


def _kernel32():
    global _K32
    if _K32 is None:
        _K32 = ctypes.WinDLL('kernel32', use_last_error=True)
        _K32.OpenFileMappingW.restype = ctypes.c_void_p
        _K32.MapViewOfFile.restype = ctypes.c_void_p
    return _K32


def read_packet_id() -> int | None:
    """Devuelve el packetId actual de acpmf_graphics o None si AC no está en sesión."""
    k32 = _kernel32()
    handle = k32.OpenFileMappingW(_FILE_MAP_READ, False, _MAP_NAME)
    if not handle:
        return None
    try:
        ptr = k32.MapViewOfFile(handle, _FILE_MAP_READ, 0, 0, 4)
        if not ptr:
            return None
        try:
            return int(ctypes.cast(ptr, ctypes.POINTER(ctypes.c_int32)).contents.value)
        finally:
            k32.UnmapViewOfFile(ctypes.c_void_p(ptr))
    finally:
        k32.CloseHandle(ctypes.c_void_p(handle))


def summarize(samples: list[tuple[float, int]], *, window_s: float = 1.0) -> dict:
    """Convierte muestras ``(monotonic_s, packetId)`` en métricas de rendimiento."""
    usable = [(t, p) for t, p in samples if 0 <= p < 2_000_000_000]
    if len(usable) < 3:
        return {'ok': False, 'reason': 'muestras insuficientes de acpmf_graphics'}
    packets = usable[-1][1] - usable[0][1]
    seconds = usable[-1][0] - usable[0][0]
    if (packets < 0 or seconds <= 0
            or any(usable[i][1] < usable[i - 1][1] for i in range(1, len(usable)))):
        return {'ok': False, 'reason': 'contador de paquetes no monótono'}
    windows = []
    start_t, start_p = usable[0]
    for t, p in usable[1:]:
        if t - start_t >= window_s:
            if p > start_p:
                windows.append((p - start_p) / (t - start_t))
            start_t, start_p = t, p
    fps_mean = packets / seconds
    fps_min = min(windows) if windows else fps_mean
    return {'ok': True, 'fps_mean': round(fps_mean, 2), 'fps_min': round(fps_min, 2),
            'samples': len(usable), 'seconds': round(seconds, 2),
            'source': 'acpmf_graphics.packetId (contador real de frames de AC)'}


class FPSSampler:
    """Hilo que muestrea mientras el pipeline tiene abierta su sesión de AC."""

    def __init__(self, output: Path, *, interval_s: float = 0.1,
                 connect_timeout_s: float = 60.0):
        self.output = Path(output)
        self.interval_s = interval_s
        self.connect_timeout_s = connect_timeout_s
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        self.result: dict = {'ok': False, 'reason': 'muestreo no iniciado'}

    def start(self) -> None:
        if self._thread is not None:
            return
        self._thread = threading.Thread(target=self._run, daemon=True,
                                        name='ac-fps-sampler')
        self._thread.start()

    def stop(self) -> dict:
        self._stop.set()
        if self._thread is not None:
            self._thread.join(timeout=10)
        return self.result

    def _run(self) -> None:
        samples: list[tuple[float, int]] = []
        deadline = time.monotonic() + self.connect_timeout_s
        connected = False
        try:
            while not self._stop.is_set() and time.monotonic() < deadline:
                pid = read_packet_id()
                if pid is not None:
                    samples.append((time.monotonic(), pid))
                    connected = True
                    break
                time.sleep(0.1)
            if connected:
                while not self._stop.is_set():
                    pid = read_packet_id()
                    if pid is not None:
                        samples.append((time.monotonic(), pid))
                    time.sleep(self.interval_s)
                self.result = summarize(samples)
            else:
                self.result = {'ok': False, 'reason': 'AC no expuso acpmf_graphics a tiempo'}
        except Exception as e:  # noqa: BLE001 - frontera de hilo
            self.result = {'ok': False, 'reason': f'fallo al muestrear FPS: {e}'}
        self.result['source'] = self.result.get('source', 'acpmf_graphics.packetId')
        write_json(self.output, self.result)


__all__ = ['FPSSampler', 'read_packet_id', 'summarize']
