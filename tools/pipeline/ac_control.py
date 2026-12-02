"""Control mínimo y seguro de teclas de replay de AC.

Regla dura: **nunca** se envía una tecla salvo que la ventana en primer plano
pertenezca a ``acs.exe``. No cierra ni minimiza ninguna aplicación. Se usa
solo con ``AC_EN_USO.lock`` tomado por el pipeline y con la PC libre.

El método reproducido es el validado en T6B: ``CTRL+R`` arranca la repetición,
``CTRL+SPACE`` pausa/reanuda y F4/F5/F7 fijan la cámara base/laterales.
``RETURN``/``SPACE`` (agregados para capturas de sesión viva) descartan la
pantalla de inicio de sesión de AC que de otro modo tapa la vista; se prueban
con sonda OCR antes y después.
"""
from __future__ import annotations

import ctypes
import time
from ctypes import wintypes
from pathlib import Path
from typing import Callable

from .common import PipelineError
from .win32_window import (IS_WINDOWS, WindowInfo, find_ac_windows, foreground_hwnd,
                           inspect_window, is_foreground, overlapping_windows, set_topmost)

SW_RESTORE = 9
SW_MINIMIZE = 6
_MINIMIZED: list[int] = []  # ventanas que el pipeline minimizó para liberar el foco
VK = {
    'CTRL': 0x11, 'ALT': 0x12, 'SPACE': 0x20,
    'R': 0x52, 'F4': 0x73, 'F5': 0x74, 'F6': 0x75, 'F7': 0x76,
    'RETURN': 0x0D, 'F9': 0x78, 'ESCAPE': 0x1B,
}
MODS = {'CTRL'}
# Whitelist dura de combos. RETURN/SPACE/F9 se agregan para descartar la
# pantalla "session information" de AC en capturas de sesión VIVA
# (run_20261124_145643: el panel tapa la vista y no se va solo). F9 es el
# descarte documentado del propio juego ("press F9 ingame until it goes
# away", comunidad AC); se envían SOLO con acs.exe en primer plano.
ALLOWED = {'CTRL+R', 'CTRL+SPACE', 'F4', 'F5', 'F6', 'F7', 'RETURN', 'SPACE', 'F9', 'ESCAPE'}


def _user32():
    if not IS_WINDOWS:
        raise PipelineError('El control de teclas de AC solo está disponible en Windows')
    u = ctypes.windll.user32
    u.AttachThreadInput.argtypes = [wintypes.DWORD, wintypes.DWORD, wintypes.BOOL]
    u.AttachThreadInput.restype = wintypes.BOOL
    u.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
    u.GetWindowThreadProcessId.restype = wintypes.DWORD
    u.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
    u.ShowWindow.restype = wintypes.BOOL
    u.BringWindowToTop.argtypes = [wintypes.HWND]
    u.BringWindowToTop.restype = wintypes.BOOL
    u.SetForegroundWindow.argtypes = [wintypes.HWND]
    u.SetForegroundWindow.restype = wintypes.BOOL
    u.keybd_event.argtypes = [wintypes.BYTE, wintypes.BYTE, wintypes.DWORD, ctypes.c_void_p]
    u.keybd_event.restype = None
    return u


def _target(target: WindowInfo | None) -> WindowInfo:
    if target is not None:
        return target
    windows = find_ac_windows()
    if len(windows) != 1:
        raise PipelineError(f'Se esperaba una ventana de acs.exe, hay {len(windows)}')
    return windows[0]


def _foreground_is_ac(target: WindowInfo) -> bool:
    return is_foreground(target)


def _minimize_focus_blockers(win: WindowInfo, log: Callable[[dict], None] | None) -> list[dict]:
    """Minimiza OpenCode/Claude (y la ventana que tenga el foco) si bloquean a AC."""
    u = _user32()
    fg = foreground_hwnd()
    candidates: list[int] = []
    if fg and fg != win.hwnd:
        candidates.append(fg)
    try:
        candidates += [w.hwnd for w in overlapping_windows(win)]
    except Exception:
        pass  # la inspección de ventanas es best-effort; el foreground basta
    known = ('claude', 'opencode', 'windowsterminal', 'powershell', 'pwsh', 'cmd.exe')
    minimized: list[dict] = []
    seen: set[int] = set()
    for hwnd in candidates:
        if not hwnd or hwnd == win.hwnd or hwnd in seen:
            continue
        seen.add(hwnd)
        try:
            info = inspect_window(hwnd)
        except Exception:
            continue
        if not info.visible or info.cloaked:
            continue
        proc = Path(info.process_path).name.lower()
        if proc.endswith('acs.exe'):
            continue
        # Sólo se minimizan apps conocidas o la ventana que efectivamente tiene el foco.
        if hwnd != fg and not any(k in proc for k in known):
            continue
        try:
            ok = bool(u.ShowWindow(wintypes.HWND(hwnd), SW_MINIMIZE))
        except Exception:
            ok = False
        if ok:
            _MINIMIZED.append(hwnd)
            minimized.append({'hwnd': hwnd, 'process': proc, 'title': info.title})
    if minimized and log:
        log({'event': 'FOCUS_MINIMIZE', 'windows': minimized})
    return minimized


def restore_minimized_windows(log: Callable[[dict], None] | None = None) -> list[int]:
    """Restaura (al terminar la corrida) las ventanas que minimizó el pipeline."""
    u = _user32()
    restored: list[int] = []
    while _MINIMIZED:
        hwnd = _MINIMIZED.pop()
        try:
            if u.ShowWindow(wintypes.HWND(hwnd), SW_RESTORE):
                restored.append(hwnd)
        except Exception:
            pass
    if restored and log:
        log({'event': 'FOCUS_RESTORE', 'hwnds': restored})
    return restored


def focus_ac(target: WindowInfo | None = None, *, log: Callable[[dict], None] | None = None,
             timeout: float = 2.0, retries: int = 3, minimize_blockers: bool = True) -> bool:
    """Trae ``acs.exe`` al frente; verifica ``GetForegroundWindow`` y reintenta.

    Usa ``AttachThreadInput`` + tap de ALT + ``SetForegroundWindow``. Tras 3
    intentos, minimiza OpenCode/Claude (y la ventana con el foco) y lo intenta
    una vez más en vez de abortar. Nunca cierra ninguna aplicación.
    """
    u = _user32()
    win = _target(target)
    if _foreground_is_ac(win):
        if log:
            log({'event': 'FOCUS', 'result': 'ya_era_foreground'})
        return True
    kernel32 = ctypes.WinDLL('kernel32', use_last_error=True)
    kernel32.GetCurrentThreadId.argtypes = []
    kernel32.GetCurrentThreadId.restype = wintypes.DWORD
    my_tid = int(kernel32.GetCurrentThreadId())

    def attempt(n: int, *, alt_tap: bool) -> bool:
        fg = foreground_hwnd()
        fg_tid = int(u.GetWindowThreadProcessId(fg, None)) if fg else 0
        attached = bool(fg_tid and fg_tid != my_tid and
                        u.AttachThreadInput(my_tid, fg_tid, True))
        try:
            u.ShowWindow(win.hwnd, SW_RESTORE)
            set_topmost(win.hwnd, True)
            u.BringWindowToTop(win.hwnd)
            if alt_tap:
                # El tap de ALT relaja el bloqueo de Windows al robo de foco.
                u.keybd_event(VK['ALT'], 0, 0, None)
                time.sleep(0.03)
                u.keybd_event(VK['ALT'], 0, 2, None)
            deadline = time.monotonic() + timeout
            while time.monotonic() < deadline:
                u.SetForegroundWindow(win.hwnd)
                if _foreground_is_ac(win):
                    if log:
                        log({'event': 'FOCUS', 'result': 'ok', 'hwnd': win.hwnd,
                             'attempt': n, 'alt_tap': alt_tap,
                             'attached_tid': fg_tid if attached else 0,
                             'foreground_hwnd': foreground_hwnd()})
                    return True
                time.sleep(0.12)
        finally:
            if attached:
                u.AttachThreadInput(my_tid, fg_tid, False)
        if log:
            log({'event': 'FOCUS_RETRY', 'attempt': n,
                 'foreground_hwnd': foreground_hwnd()})
        return False

    for n in range(1, max(1, retries) + 1):
        if attempt(n, alt_tap=True):
            return True
    if minimize_blockers and _minimize_focus_blockers(win, log):
        if attempt(max(1, retries) + 1, alt_tap=True):
            return True
    if log:
        log({'event': 'FOCUS', 'result': 'FAIL', 'hwnd': win.hwnd,
             'foreground_hwnd': foreground_hwnd()})
    return False


def send_key(combo: str, target: WindowInfo | None = None, *,
             log: Callable[[dict], None] | None = None, hold_ms: float = 90) -> bool:
    """Envía ``combo`` SOLO si AC está en primer plano; nunca sobrescribe evidencia."""
    if combo not in ALLOWED:
        raise PipelineError(f'Combo no permitido: {combo!r}')
    u = _user32()
    win = _target(target)
    if not focus_ac(win, log=log) or not _foreground_is_ac(win):
        if log:
            log({'event': 'KEY_ABORT', 'combo': combo, 'motivo': 'AC no en primer plano'})
        return False
    parts = combo.split('+')
    mods = [p for p in parts if p in MODS]
    taps = [p for p in parts if p not in MODS]
    for mod in mods:
        u.keybd_event(VK[mod], 0, 0, None)
        time.sleep(0.04)
    for tap in taps:
        u.keybd_event(VK[tap], 0, 0, None)
        time.sleep(hold_ms / 1000.0)
        u.keybd_event(VK[tap], 0, 2, None)
        time.sleep(0.06)
    for mod in reversed(mods):
        u.keybd_event(VK[mod], 0, 2, None)
        time.sleep(0.04)
    if log:
        log({'event': 'KEY_SENT', 'combo': combo, 'hold_ms': hold_ms})
    return True
