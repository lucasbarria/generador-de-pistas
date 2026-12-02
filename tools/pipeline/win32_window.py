"""Captura y comprobación de la ventana de ``acs.exe`` usando Win32 puro.

No usa ``pywin32``, ni captura de pantalla, ni envía teclas. La captura es
``PrintWindow(hwnd, hdc, PW_RENDERFULLCONTENT)`` sobre el HWND cuya ventana
pertenece al proceso ``acs.exe``. Antes de capturar, :func:`inspect` informa
si AC está en primer plano y si alguna ventana visible está por encima.
"""
from __future__ import annotations

import ctypes
import os
import sys
import time
from contextlib import contextmanager
from ctypes import wintypes
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Iterable

IS_WINDOWS = os.name == 'nt'

DWMWA_EXTENDED_FRAME_BOUNDS = 9
DWMWA_CLOAKED = 14
PW_RENDERFULLCONTENT = 0x00000002
DIB_RGB_COLORS = 0
PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
HWND_TOPMOST = ctypes.c_void_p(-1)
HWND_NOTOPMOST = ctypes.c_void_p(-2)
SWP_NOMOVE = 0x0002
SWP_NOSIZE = 0x0001
SWP_SHOWWINDOW = 0x0040
SW_RESTORE = 9
ASFW_ANY = -1
VK_MENU = 0x12
KEYEVENTF_KEYUP = 0x0002

# Clases del shell que no tapan contenido aunque intersecten el rectángulo.
SHELL_CLASSES = frozenset({
    'progman', 'workerw', 'shell_traywnd', 'shell_secondarytraywnd',
    'cabinetwclass-proxy', 'windows.ui.core.corewindow',
})


@dataclass(frozen=True)
class Rect:
    left: int
    top: int
    right: int
    bottom: int

    @property
    def width(self) -> int:
        return self.right - self.left

    @property
    def height(self) -> int:
        return self.bottom - self.top

    def intersection(self, other: 'Rect') -> 'Rect':
        return Rect(max(self.left, other.left), max(self.top, other.top),
                    min(self.right, other.right), min(self.bottom, other.bottom))

    def area(self) -> int:
        return max(0, self.width) * max(0, self.height)

    def as_dict(self) -> dict:
        return {'left': self.left, 'top': self.top, 'right': self.right, 'bottom': self.bottom,
                'width': self.width, 'height': self.height}


@dataclass(frozen=True)
class WindowInfo:
    hwnd: int
    pid: int
    title: str
    class_name: str
    rect: Rect
    visible: bool
    cloaked: bool
    process_path: str = ''

    def as_dict(self) -> dict:
        return {'hwnd': self.hwnd, 'pid': self.pid, 'title': self.title,
                'class_name': self.class_name, 'rect': self.rect.as_dict(),
                'visible': self.visible, 'cloaked': self.cloaked,
                'process_path': self.process_path}


class CaptureError(RuntimeError):
    pass


def _set_dpi_awareness() -> None:
    if not IS_WINDOWS:
        return
    try:
        ctypes.windll.user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
        return
    except Exception:
        pass
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)
    except Exception:
        pass


_set_dpi_awareness()


def _enum_windows() -> list[int]:
    if not IS_WINDOWS:
        return []
    user32 = ctypes.windll.user32
    out: list[int] = []
    cb_type = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

    def cb(hwnd, _lparam):
        out.append(int(hwnd))
        return True

    cb_inst = cb_type(cb)
    if not user32.EnumWindows(cb_inst, 0):
        raise CaptureError('EnumWindows falló')
    return out


def _rect(hwnd: int) -> Rect:
    user32 = ctypes.windll.user32
    r = wintypes.RECT()
    got = False
    try:
        res = ctypes.windll.dwmapi.DwmGetWindowAttribute(
            wintypes.HWND(hwnd), wintypes.DWORD(DWMWA_EXTENDED_FRAME_BOUNDS),
            ctypes.byref(r), ctypes.sizeof(r))
        got = res == 0
    except Exception:
        got = False
    if not got:
        if not user32.GetWindowRect(wintypes.HWND(hwnd), ctypes.byref(r)):
            raise CaptureError(f'GetWindowRect falló para hwnd={hwnd}')
    return Rect(int(r.left), int(r.top), int(r.right), int(r.bottom))


def _text(hwnd: int, kind: str) -> str:
    user32 = ctypes.windll.user32
    buf = ctypes.create_unicode_buffer(1024)
    if kind == 'title':
        user32.GetWindowTextW(wintypes.HWND(hwnd), buf, len(buf))
    else:
        user32.GetClassNameW(wintypes.HWND(hwnd), buf, len(buf))
    return buf.value


def _pid_of(hwnd: int) -> int:
    pid = wintypes.DWORD()
    ctypes.windll.user32.GetWindowThreadProcessId(wintypes.HWND(hwnd), ctypes.byref(pid))
    return int(pid.value)


def _process_path(pid: int) -> str:
    if not pid:
        return ''
    k32 = ctypes.windll.kernel32
    h = k32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
    if not h:
        return ''
    try:
        buf = ctypes.create_unicode_buffer(4096)
        size = wintypes.DWORD(len(buf))
        if k32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(size)):
            return buf.value
        return ''
    finally:
        k32.CloseHandle(h)


def _cloaked(hwnd: int) -> bool:
    val = wintypes.DWORD(0)
    try:
        res = ctypes.windll.dwmapi.DwmGetWindowAttribute(
            wintypes.HWND(hwnd), wintypes.DWORD(DWMWA_CLOAKED),
            ctypes.byref(val), ctypes.sizeof(val))
        return res == 0 and int(val.value) != 0
    except Exception:
        return False


def inspect_window(hwnd: int) -> WindowInfo:
    user32 = ctypes.windll.user32
    return WindowInfo(
        hwnd=int(hwnd), pid=_pid_of(hwnd), title=_text(hwnd, 'title'),
        class_name=_text(hwnd, 'class'), rect=_rect(hwnd),
        visible=bool(user32.IsWindowVisible(wintypes.HWND(hwnd))),
        cloaked=_cloaked(hwnd), process_path=_process_path(_pid_of(hwnd)),
    )


def foreground_hwnd() -> int:
    if not IS_WINDOWS:
        return 0
    u = ctypes.windll.user32
    u.GetForegroundWindow.argtypes = []
    u.GetForegroundWindow.restype = wintypes.HWND
    return int(u.GetForegroundWindow() or 0)


def find_ac_windows(process_names: Iterable[str] = ('acs.exe',)) -> list[WindowInfo]:
    names = {n.lower() for n in process_names}
    out: list[WindowInfo] = []
    for hwnd in _enum_windows():
        info = inspect_window(hwnd)
        if not info.visible or info.cloaked or info.rect.area() <= 0:
            continue
        if Path(info.process_path).name.lower() in names:
            out.append(info)
    return out


def overlapping_windows(target: WindowInfo, *, min_area_ratio: float = 0.001,
                        allow_classes: Iterable[str] = SHELL_CLASSES) -> list[WindowInfo]:
    """Ventanas visibles por encima de ``target`` que tapan parte de ella.

    ``EnumWindows`` devuelve Orden Z (de arriba hacia abajo), por lo que basta
    con quedarse con las que aparecen antes que ``target``.
    """
    allowed = {c.lower() for c in allow_classes}
    found: list[WindowInfo] = []
    target_seen = False
    min_area = int(target.rect.area() * min_area_ratio)
    for hwnd in _enum_windows():
        if hwnd == target.hwnd:
            target_seen = True
            continue
        if not target_seen:
            info = inspect_window(hwnd)
            if not info.visible or info.cloaked or info.class_name.lower() in allowed:
                continue
            if info.rect.intersection(target.rect).area() >= min_area:
                found.append(info)
    return found


def is_foreground(target: WindowInfo) -> bool:
    fg = foreground_hwnd()
    if fg == target.hwnd:
        return True
    # Ventana hija del proceso AC (por ejemplo, un diálogo interno).
    if fg and _pid_of(fg) == target.pid and _process_path(_pid_of(fg)).lower().endswith('acs.exe'):
        return True
    return False


def focus_window(hwnd: int) -> dict:
    """Trae la ventana de AC al primer plano sin comandos de juego.

    AC no arranca la cuenta de largada mientras otra ventana tiene el foco
    (``Starting light should show. TTS: inf``). ``SetForegroundWindow`` está
    restringido a procesos que ya tienen el foco; por eso se combinan las
    técnicas estándar: crear cola de mensajes, ``AttachThreadInput`` con el hilo
    en primer plano, un toque neutro de ALT (no llega a AC como comando) y
    ``SwitchToThisWindow`` como fallback. Solo se llama tras el aviso de 3 min y
    con el lock de AC tomado.
    """
    if not IS_WINDOWS:
        return {'ok': False, 'reason': 'win32 no disponible'}
    user32 = ctypes.windll.user32
    target_tid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(wintypes.HWND(hwnd), ctypes.byref(target_tid))
    fg_hwnd = foreground_hwnd()
    foreground_before = fg_hwnd
    fg_tid = wintypes.DWORD()
    if fg_hwnd:
        user32.GetWindowThreadProcessId(wintypes.HWND(fg_hwnd), ctypes.byref(fg_tid))
    kernel32 = ctypes.windll.kernel32
    kernel32.GetCurrentThreadId.argtypes = []
    kernel32.GetCurrentThreadId.restype = wintypes.DWORD
    current_tid = wintypes.DWORD(kernel32.GetCurrentThreadId())
    attached = False
    requested_ok = False
    switched = False
    try:
        # AttachThreadInput falla si el hilo llamante no tiene cola de mensajes.
        msg = wintypes.MSG()
        user32.PeekMessageW(ctypes.byref(msg), None, 0, 0, 0x0001)  # PM_NOREMOVE
        try:
            user32.AllowSetForegroundWindow(wintypes.DWORD(ASFW_ANY))
        except Exception:
            pass
        if fg_tid.value and fg_tid.value != current_tid.value:
            attached = bool(user32.AttachThreadInput(current_tid, fg_tid, True))
        try:
            user32.ShowWindow(wintypes.HWND(hwnd), SW_RESTORE)
        except Exception:
            pass
        try:
            user32.BringWindowToTop(wintypes.HWND(hwnd))
        except Exception:
            pass
        # Toque neutro de ALT: desbloquea SetForegroundWindow sin enviar
        # comandos de juego (ni F5, ni escape, ni flechas).
        try:
            user32.keybd_event(VK_MENU, 0, 0, 0)
            user32.keybd_event(VK_MENU, 0, KEYEVENTF_KEYUP, 0)
        except Exception:
            pass
        requested_ok = bool(user32.SetForegroundWindow(wintypes.HWND(hwnd)))
        if not requested_ok:
            try:
                switched = bool(user32.SwitchToThisWindow(wintypes.HWND(hwnd), True))
            except Exception:
                switched = False
        final = foreground_hwnd()
        for _ in range(10):
            if final == hwnd:
                break
            time.sleep(0.05)
            final = foreground_hwnd()
        return {'ok': final == hwnd, 'requested_ok': requested_ok,
                'switched': switched, 'foreground_before': foreground_before,
                'foreground': final, 'attached': attached,
                'target_tid': int(target_tid.value),
                'foreground_tid': int(fg_tid.value)}
    finally:
        if attached:
            try:
                user32.AttachThreadInput(current_tid, fg_tid, False)
            except Exception:
                pass


class BITMAPINFOHEADER(ctypes.Structure):
    _fields_ = [('biSize', wintypes.DWORD), ('biWidth', wintypes.LONG),
                ('biHeight', wintypes.LONG), ('biPlanes', wintypes.WORD),
                ('biBitCount', wintypes.WORD), ('biCompression', wintypes.DWORD),
                ('biSizeImage', wintypes.DWORD), ('biXPelsPerMeter', wintypes.LONG),
                ('biYPelsPerMeter', wintypes.LONG), ('biClrUsed', wintypes.DWORD),
                ('biClrImportant', wintypes.DWORD)]


class BITMAPINFO(ctypes.Structure):
    _fields_ = [('bmiHeader', BITMAPINFOHEADER), ('bmiColors', wintypes.DWORD * 3)]


class POINT(ctypes.Structure):
    _fields_ = [('x', wintypes.LONG), ('y', wintypes.LONG)]


def _window_rect_win32(hwnd: int) -> Rect:
    """GetWindowRect (no DWM): es el marco que PrintWindow really captura."""
    r = wintypes.RECT()
    if not ctypes.windll.user32.GetWindowRect(wintypes.HWND(hwnd), ctypes.byref(r)):
        raise CaptureError(f'GetWindowRect falló para hwnd={hwnd}')
    return Rect(int(r.left), int(r.top), int(r.right), int(r.bottom))


def client_area(hwnd: int) -> Rect:
    """Área cliente en coordenadas de pantalla (GetClientRect + ClientToScreen)."""
    if not IS_WINDOWS:
        raise CaptureError('GetClientRect solo está disponible en Windows')
    user32 = ctypes.windll.user32
    r = wintypes.RECT()
    p = POINT()
    if not user32.GetClientRect(wintypes.HWND(hwnd), ctypes.byref(r)):
        raise CaptureError('GetClientRect falló')
    if not user32.ClientToScreen(wintypes.HWND(hwnd), ctypes.byref(p)):
        raise CaptureError('ClientToScreen falló')
    return Rect(int(p.x), int(p.y), int(p.x) + int(r.right) - int(r.left),
                int(p.y) + int(r.bottom) - int(r.top))


def set_topmost(hwnd: int, enabled: bool) -> bool:
    """Pone/restaura el orden Z sin cerrar, minimizar ni robar foco."""
    if not IS_WINDOWS:
        raise CaptureError('SetWindowPos solo está disponible en Windows')
    user32 = ctypes.windll.user32
    user32.SetWindowPos.argtypes = [wintypes.HWND, wintypes.HWND, ctypes.c_int,
                                    ctypes.c_int, ctypes.c_int, ctypes.c_int, wintypes.UINT]
    user32.SetWindowPos.restype = wintypes.BOOL
    flags = SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW
    return bool(user32.SetWindowPos(wintypes.HWND(hwnd),
                                    HWND_TOPMOST if enabled else HWND_NOTOPMOST,
                                    0, 0, 0, 0, flags))


def move_cursor(x: int, y: int) -> dict:
    """Mueve el puntero a coordenadas de pantalla sin cambiar el foco ni enviar teclas."""
    if not IS_WINDOWS:
        return {'ok': False, 'reason': 'win32 no disponible', 'from': None, 'to': None}
    user32 = ctypes.windll.user32
    user32.GetCursorPos.argtypes = [ctypes.POINTER(wintypes.POINT)]
    user32.GetCursorPos.restype = wintypes.BOOL
    user32.SetCursorPos.argtypes = [ctypes.c_int, ctypes.c_int]
    user32.SetCursorPos.restype = wintypes.BOOL
    before, after = wintypes.POINT(), wintypes.POINT()
    user32.GetCursorPos(ctypes.byref(before))
    moved = bool(user32.SetCursorPos(x, y))
    user32.GetCursorPos(ctypes.byref(after))
    return {'ok': moved and after.x == x and after.y == y,
            'from': [before.x, before.y], 'to': [after.x, after.y]}


def park_cursor(x: int = 8, y: int = 8) -> dict:
    """Mueve el puntero fuera del área cliente antes de arrancar el replay."""
    return move_cursor(x, y)


def hide_replay_bar(hwnd: int) -> dict:
    """Coloca el puntero arriba del área cliente para ocultar los controles de replay.

    AC muestra REWIND/PLAY/FAST/CAMERA/PHOTO/MODE cuando el puntero está abajo;
    al llevarlo a la parte superior del cliente la barra se oculta. No debilita
    el detector OCR: la imagen debe seguir sin ninguna palabra.
    """
    try:
        client = client_area(hwnd)
    except Exception as exc:  # pruebas unitarias / HWND ya cerrado
        return {'ok': False, 'reason': str(exc), 'to': None}
    return move_cursor(client.left + client.width // 2, client.top + 24)


@contextmanager
def topmost(hwnd: int):
    """HWND_TOPMOST temporal; siempre restaura HWND_NOTOPMOST."""
    if not set_topmost(hwnd, True):
        raise CaptureError('No se pudo poner AC por encima de otras ventanas')
    try:
        yield
    finally:
        set_topmost(hwnd, False)


def capture_client(hwnd: int) -> tuple[bytes, int, int, dict]:
    """Captura solo el área cliente de la ventana (sin barra de título).

    Devuelve ``(pixeles BGRA top-down, ancho, alto, metadata)``. La metadata
    incluye ``window_rect``, ``crop`` y ``size`` para la evidencia.
    """
    window = _window_rect_win32(hwnd)
    client = client_area(hwnd)
    crop = {'left': client.left - window.left, 'top': client.top - window.top,
            'width': client.width, 'height': client.height}
    if (crop['left'] < 0 or crop['top'] < 0 or crop['width'] <= 0 or crop['height'] <= 0
            or crop['left'] + crop['width'] > window.width
            or crop['top'] + crop['height'] > window.height):
        raise CaptureError(f'Área cliente fuera de la ventana: {crop} vs {window.as_dict()}')
    buf, w, h = capture_window(hwnd, rect=window)
    stride = w * 4
    left, top = crop['left'], crop['top']
    rows = []
    for y in range(top, top + crop['height']):
        start = y * stride + left * 4
        rows.append(buf[start:start + crop['width'] * 4])
    meta = {'window_rect': [window.left, window.top, window.right, window.bottom],
            'crop': crop, 'size': [crop['width'], crop['height']]}
    return b''.join(rows), crop['width'], crop['height'], meta


def capture_window(hwnd: int, *, rect: Rect | None = None) -> tuple[bytes, int, int]:
    """Devuelve ``(pixeles BGRA top-down, ancho, alto)`` de la ventana.

    ``rect`` permite usar exactamente el ``GetWindowRect`` que se empleó para
    calcular el recorte del área cliente; por defecto se usa el rect de DWM.
    """
    if not IS_WINDOWS:
        raise CaptureError('PrintWindow solo está disponible en Windows')
    user32, gdi32 = ctypes.windll.user32, ctypes.windll.gdi32
    area = rect if rect is not None else inspect_window(hwnd).rect
    w, h = area.width, area.height
    if w <= 0 or h <= 0:
        raise CaptureError(f'Rectángulo inválido: {area.as_dict()}')
    hdc = user32.GetDC(wintypes.HWND(hwnd))
    if not hdc:
        raise CaptureError('GetDC falló')
    mem = gdi32.CreateCompatibleDC(hdc)
    bmp = gdi32.CreateCompatibleBitmap(hdc, w, h)
    if not mem or not bmp:
        raise CaptureError('CreateCompatibleDC/Bitmap falló')
    old = gdi32.SelectObject(mem, bmp)
    try:
        if not user32.PrintWindow(wintypes.HWND(hwnd), mem, PW_RENDERFULLCONTENT):
            raise CaptureError('PrintWindow falló (¿ventana minimizada o protegida?)')
        bi = BITMAPINFO()
        bi.bmiHeader.biSize = ctypes.sizeof(BITMAPINFOHEADER)
        bi.bmiHeader.biWidth = w
        bi.bmiHeader.biHeight = -h  # top-down
        bi.bmiHeader.biPlanes = 1
        bi.bmiHeader.biBitCount = 32
        bi.bmiHeader.biCompression = 0
        stride = ((w * 32 + 31) // 32) * 4
        buf = ctypes.create_string_buffer(stride * h)
        got = gdi32.GetDIBits(mem, bmp, 0, h, buf, ctypes.byref(bi), DIB_RGB_COLORS)
        if got != h:
            raise CaptureError(f'GetDIBits devolvió {got}, esperaba {h}')
        return buf.raw[:stride * h], w, h
    finally:
        gdi32.SelectObject(mem, old)
        gdi32.DeleteObject(bmp)
        gdi32.DeleteDC(mem)
        user32.ReleaseDC(wintypes.HWND(hwnd), hdc)


def wait_for_focus(target: WindowInfo, *, timeout: float = 30.0,
                   sleep: Callable[[float], None] | None = None,
                   min_area_ratio: float = 0.001) -> dict:
    """Espera a que AC esté en primer plano y sin ventanas encima. No cierra nada."""
    import time as _time
    sleep = sleep or _time.sleep
    deadline = _time.monotonic() + timeout
    last: dict = {}
    while True:
        overlaps = overlapping_windows(target, min_area_ratio=min_area_ratio)
        last = {'foreground': is_foreground(target),
                'foreground_hwnd': foreground_hwnd(),
                'overlaps': [w.as_dict() for w in overlaps]}
        if last['foreground'] and not overlaps:
            last['ok'] = True
            return last
        if _time.monotonic() >= deadline:
            last['ok'] = False
            last['reason'] = ('AC no está en primer plano' if not last['foreground']
                              else 'Hay ventanas encima de AC')
            return last
        sleep(0.25)
