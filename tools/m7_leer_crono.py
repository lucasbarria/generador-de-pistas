"""m7_leer_crono.py - lector del diagnóstico de m7_crono.lua (M7-D) en vivo (Windows, Python 3 estándar, sin dependencias).

Con «diagnostico = 1» en la sección [SCRIPT_...] de m7_crono.lua (extension/ext_config.ini de la pista), el script publica cada
0,5 s en la memoria compartida
    Local\\AcTools.CSP.Limited.GenPistas.M7Crono   (char texto[4000], JSON terminado en NUL)
un estado corto: hash, fuente del reloj de física (timestamp / simtime / dt), auto enfocado, estado (PREVIO, CUENTA, EN_TRAMO,
LLEGADA, STOP), falsa largada, cantidad de pasadas registradas y la última línea del registro («auto|nombre|inicio_ms|tiempo_ms|
falsa|sin_cuenta|modo»). Este lector guarda los CAMBIOS de estado y cada pasada nueva en un JSON, para comparar con el tiempo
nativo de Assetto Corsa (PLAN_DE_TESTS §6, pruebas 1–3).

Uso (con AC abierto, en otra consola):  py -3 m7_leer_crono.py --salida crono.json --segundos 1800
Prueba sin Windows: M7_SIM_FILE=archivo.bin python3 m7_leer_crono.py ...  (el archivo hace de memoria compartida)
"""
import argparse
import ctypes
import json
import os
import sys
import time
from pathlib import Path

NOMBRE = 'AcTools.CSP.Limited.GenPistas.M7Crono'
CANDIDATOS = ['Local\\' + NOMBRE, NOMBRE]
CAP = 4000


class LectorWin:
    def __init__(self):
        import ctypes.wintypes as W
        k = ctypes.WinDLL('kernel32', use_last_error=True)
        k.OpenFileMappingW.restype = W.HANDLE
        k.OpenFileMappingW.argtypes = [W.DWORD, W.BOOL, W.LPCWSTR]
        k.MapViewOfFile.restype = ctypes.c_void_p
        k.MapViewOfFile.argtypes = [W.HANDLE, W.DWORD, W.DWORD, W.DWORD, ctypes.c_size_t]
        k.UnmapViewOfFile.argtypes = [ctypes.c_void_p]
        k.CloseHandle.argtypes = [W.HANDLE]
        self.k = k

    def leer(self):
        for n in CANDIDATOS:
            h = self.k.OpenFileMappingW(0x0004, False, n)
            if not h:
                continue
            try:
                p = self.k.MapViewOfFile(h, 0x0004, 0, 0, 0)
                if not p:
                    continue
                try:
                    return ctypes.string_at(p, CAP)
                finally:
                    self.k.UnmapViewOfFile(p)
            finally:
                self.k.CloseHandle(h)
        return None


class LectorSim:
    def __init__(self, ruta):
        self.ruta = Path(ruta)

    def leer(self):
        try:
            return self.ruta.read_bytes()[:CAP]
        except OSError:
            return None


def pasada(linea):
    """«auto|nombre|inicio_ms|tiempo_ms|falsa|sin_cuenta|modo» → dict (None si no tiene ese formato)"""
    p = (linea or '').split('|')
    if len(p) != 7:
        return None
    try:
        ms = int(p[3])
    except ValueError:
        return None
    return {'auto': p[0], 'nombre': p[1], 'inicio_ms': p[2], 'tiempo_ms': ms, 'tiempo': '%02d:%02d.%d' % (ms // 60000, ms // 1000 % 60, ms // 100 % 10),
            'falsa_largada': p[4] == '1', 'sin_cuenta': p[5] == '1', 'modo': p[6]}


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('--salida', default='crono_m7.json')
    ap.add_argument('--segundos', type=float, default=1800.0)
    ap.add_argument('--intervalo', type=float, default=0.25)
    a = ap.parse_args(argv)
    sim = os.environ.get('M7_SIM_FILE')
    if sim:
        lector = LectorSim(sim)
    elif sys.platform == 'win32':
        lector = LectorWin()
    else:
        print('Solo Windows (o M7_SIM_FILE para simular)', file=sys.stderr)
        return 2
    salida, t0 = Path(a.salida), time.time()
    R = {'memoria': NOMBRE, 'lecturas': 0, 'cambios': [], 'pasadas': [], 'ultimo': None}
    prev_est, prev_reg = None, None
    while time.time() - t0 <= a.segundos:
        raw = lector.leer()
        if raw is not None:
            texto = raw.split(b'\0', 1)[0].decode('utf-8', 'replace')
            try:
                d = json.loads(texto) if texto else None
            except ValueError:
                d = None  # lectura a medio escribir: se reintenta
            if d and 'hash' in d:
                R['lecturas'] += 1
                R['ultimo'] = d
                est = (d.get('foco'), d.get('estado'), d.get('falsa'))
                if est != prev_est:
                    R['cambios'].append({'t_s': round(time.time() - t0, 2), 'foco': est[0], 'estado': est[1], 'falsa': est[2], 'fuente': d.get('fuente')})
                    prev_est = est
                if d.get('ultimo') and d.get('ultimo') != prev_reg:
                    q = pasada(d['ultimo'])
                    if q:
                        R['pasadas'].append(q)
                        print('pasada:', q['auto'], q['nombre'], q['tiempo'], 'FALSA LARGADA' if q['falsa_largada'] else '')
                    prev_reg = d['ultimo']
                tmp = salida.with_suffix(salida.suffix + '.tmp')
                tmp.write_text(json.dumps(R, ensure_ascii=False, indent=1), encoding='utf-8')
                os.replace(tmp, salida)
        time.sleep(a.intervalo)
    return 0


if __name__ == '__main__':
    sys.exit(main())
