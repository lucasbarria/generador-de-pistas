"""Lectura de baja latencia del shared memory de Assetto Corsa (AC vanilla).

Fuente: ``Local\\acpmf_physics`` / ``Local\\acpmf_graphic``. Es la misma
interfaz documentada por Kunos; se lee como proceso externo, sin plugin dentro
del juego. El struct de física expone ``isAIControlled``, lo que permite
declarar honestamente si el auto 0 está realmente conducido por IA (modo
benchmark) en lugar de por el jugador.

No interpola ni sintetiza muestras: cada fila corresponde a una lectura real
del bloque de memoria.
"""
from __future__ import annotations

import ctypes
from ctypes import wintypes
from typing import Any

IS_WINDOWS = __import__('os').name == 'nt'
FILE_MAP_READ = 4


class SPageFilePhysics(ctypes.Structure):
    _pack_ = 4
    _fields_ = [
        ('packetId', ctypes.c_int),
        ('gas', ctypes.c_float),
        ('brake', ctypes.c_float),
        ('fuel', ctypes.c_float),
        ('gear', ctypes.c_int),
        ('rpms', ctypes.c_int),
        ('steerAngle', ctypes.c_float),
        ('speedKmh', ctypes.c_float),
        ('velocity', ctypes.c_float * 3),
        ('accG', ctypes.c_float * 3),
        ('wheelSlip', ctypes.c_float * 4),
        ('wheelLoad', ctypes.c_float * 4),
        ('wheelsPressure', ctypes.c_float * 4),
        ('wheelAngularSpeed', ctypes.c_float * 4),
        ('tyreWear', ctypes.c_float * 4),
        ('tyreDirtyLevel', ctypes.c_float * 4),
        ('tyreCoreTemperature', ctypes.c_float * 4),
        ('camberRAD', ctypes.c_float * 4),
        ('suspensionTravel', ctypes.c_float * 4),
        ('drs', ctypes.c_float),
        ('tc', ctypes.c_float),
        ('heading', ctypes.c_float),
        ('pitch', ctypes.c_float),
        ('roll', ctypes.c_float),
        ('cgHeight', ctypes.c_float),
        ('carDamage', ctypes.c_float * 5),
        ('numberOfTyresOut', ctypes.c_int),
        ('pitLimiterOn', ctypes.c_int),
        ('abs', ctypes.c_float),
        ('kersCharge', ctypes.c_float),
        ('kersInput', ctypes.c_float),
        ('autoShifterOn', ctypes.c_int),
        ('rideHeight', ctypes.c_float * 2),
        ('turboBoost', ctypes.c_float),
        ('ballast', ctypes.c_float),
        ('airDensity', ctypes.c_float),
        ('airTemp', ctypes.c_float),
        ('roadTemp', ctypes.c_float),
        ('localAngularVel', ctypes.c_float * 3),
        ('finalFF', ctypes.c_float),
        ('performanceMeter', ctypes.c_float),
        ('engineBrake', ctypes.c_int),
        ('ersRecoveryLevel', ctypes.c_int),
        ('ersPowerLevel', ctypes.c_int),
        ('ersHeatCharging', ctypes.c_int),
        ('ersIsCharging', ctypes.c_int),
        ('kersCurrentKJ', ctypes.c_float),
        ('drsAvailable', ctypes.c_int),
        ('waterTemp', ctypes.c_float),
        ('brakeTemp', ctypes.c_float * 4),
        ('clutch', ctypes.c_float),
        ('tyreTempI', ctypes.c_float * 4),
        ('tyreTempM', ctypes.c_float * 4),
        ('tyreTempO', ctypes.c_float * 4),
        ('isAIControlled', ctypes.c_int),
        ('tyreContactPoint', (ctypes.c_float * 3) * 4),
        ('tyreContactNormal', (ctypes.c_float * 3) * 4),
        ('tyreContactHeading', (ctypes.c_float * 3) * 4),
        ('brakeBias', ctypes.c_float),
        ('localVelocity', ctypes.c_float * 3),
    ]


class SPageFileGraphic(ctypes.Structure):
    _pack_ = 4
    _fields_ = [
        ('packetId', ctypes.c_int),
        ('status', ctypes.c_int),
        ('session', ctypes.c_int),
        ('currentTime', ctypes.c_wchar * 15),
        ('lastTime', ctypes.c_wchar * 15),
        ('bestTime', ctypes.c_wchar * 15),
        ('split', ctypes.c_wchar * 15),
        ('completedLaps', ctypes.c_int),
        ('position', ctypes.c_int),
        ('iCurrentTime', ctypes.c_int),
        ('iLastTime', ctypes.c_int),
        ('iBestTime', ctypes.c_int),
        ('sessionTimeLeft', ctypes.c_float),
        ('distanceTraveled', ctypes.c_float),
        ('isInPit', ctypes.c_int),
        ('currentSectorIndex', ctypes.c_int),
        ('lastSectorTime', ctypes.c_int),
        ('numberOfLaps', ctypes.c_int),
        ('tyreCompound', ctypes.c_wchar * 33),
        ('replayTimeMultiplier', ctypes.c_float),
        ('normalizedCarPosition', ctypes.c_float),
        ('carCoordinates', ctypes.c_float * 3),
        ('penaltyTime', ctypes.c_float),
        ('flag', ctypes.c_int),
        ('idealLineOn', ctypes.c_int),
        ('isInPitLane', ctypes.c_int),
        ('surfaceGrip', ctypes.c_float),
        ('mandatoryPitDone', ctypes.c_int),
        ('windSpeed', ctypes.c_float),
        ('windDirection', ctypes.c_float),
    ]


class SPageFileStatic(ctypes.Structure):
    _pack_ = 4
    _fields_ = [
        ('smVersion', ctypes.c_wchar * 15),
        ('acVersion', ctypes.c_wchar * 15),
        ('numberOfSessions', ctypes.c_int),
        ('numCars', ctypes.c_int),
        ('carModel', ctypes.c_wchar * 33),
        ('track', ctypes.c_wchar * 33),
        ('playerName', ctypes.c_wchar * 33),
        ('playerSurname', ctypes.c_wchar * 33),
        ('playerNick', ctypes.c_wchar * 33),
        ('sectorCount', ctypes.c_int),
        ('maxTorque', ctypes.c_float),
        ('maxPower', ctypes.c_float),
        ('maxRpm', ctypes.c_int),
        ('maxFuel', ctypes.c_float),
        ('suspensionMaxTravel', ctypes.c_float * 4),
        ('tyreRadius', ctypes.c_float * 4),
        ('trackConfiguration', ctypes.c_wchar * 33),
    ]


class SharedMemory:
    """Abre y mantiene mapeadas las páginas compartidas de AC."""

    def __init__(self) -> None:
        if not IS_WINDOWS:
            raise RuntimeError('Shared memory de AC solo está disponible en Windows')
        self.k32 = ctypes.windll.kernel32
        self.k32.OpenFileMappingW.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.LPCWSTR]
        self.k32.OpenFileMappingW.restype = wintypes.HANDLE
        self.k32.MapViewOfFile.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.DWORD,
                                           wintypes.DWORD, ctypes.c_size_t]
        self.k32.MapViewOfFile.restype = ctypes.c_void_p
        self.k32.UnmapViewOfFile.argtypes = [ctypes.c_void_p]
        self.k32.CloseHandle.argtypes = [wintypes.HANDLE]
        self._handles: dict[str, Any] = {}
        self._views: dict[str, int] = {}

    def _open(self, key: str, struct: type[ctypes.Structure]) -> ctypes.Structure:
        if key not in self._views:
            handle = self.k32.OpenFileMappingW(FILE_MAP_READ, False, f'Local\\{key}')
            if not handle:
                raise FileNotFoundError(f'No se pudo abrir Local\\{key}')
            view = self.k32.MapViewOfFile(handle, FILE_MAP_READ, 0, 0, 0)
            if not view:
                self.k32.CloseHandle(handle)
                raise OSError(f'No se pudo mapear Local\\{key}')
            self._handles[key] = handle
            self._views[key] = int(view)
        return ctypes.cast(self._views[key], ctypes.POINTER(struct)).contents

    def physics(self) -> SPageFilePhysics:
        return self._open('acpmf_physics', SPageFilePhysics)

    def graphic(self) -> SPageFileGraphic:
        return self._open('acpmf_graphic', SPageFileGraphic)

    def static(self) -> SPageFileStatic:
        return self._open('acpmf_static', SPageFileStatic)

    def ready(self) -> bool:
        try:
            p = self.physics()
            g = self.graphic()
            return p.packetId > 0 and g.packetId > 0
        except Exception:
            return False

    def close(self) -> None:
        for key, view in list(self._views.items()):
            try:
                self.k32.UnmapViewOfFile(ctypes.c_void_p(view))
            except Exception:
                pass
            self._views.pop(key, None)
        for key, handle in list(self._handles.items()):
            try:
                self.k32.CloseHandle(handle)
            except Exception:
                pass
            self._handles.pop(key, None)

    def __enter__(self) -> 'SharedMemory':
        return self

    def __exit__(self, *_exc: object) -> None:
        self.close()
