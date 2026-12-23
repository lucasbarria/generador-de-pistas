"""PHASE41-B: mide los WAV sintéticos del agua (o cualquier carpeta de WAV): nivel, pico, centro espectral, bandas, salto en la vuelta del loop y
repetición interna. Sirve para comparar versiones; NO reemplaza escucharlos en AC.   python3 tools/phase41/analizar_wav.py carpeta"""
import struct
import sys
from pathlib import Path

import numpy as np


def leer(p):
    """mono en −1..1 y frecuencia. PCM 16/24/32 y float 32 (también WAVE_FORMAT_EXTENSIBLE, lo que da WASAPI: el módulo wave no lo abre)"""
    d = Path(p).read_bytes(); i, f, x = 12, None, None
    if d[:4] != b'RIFF' or d[8:12] != b'WAVE': raise ValueError(f'{p}: no es WAV')
    while i + 8 <= len(d):
        k, n = d[i:i + 4], struct.unpack_from('<I', d, i + 4)[0]; q = d[i + 8:i + 8 + n]
        if k == b'fmt ': f = list(struct.unpack_from('<HHIIHH', q)); f[0] = struct.unpack_from('<H', q, 24)[0] if f[0] == 0xFFFE else f[0]
        if k == b'data':
            t, ch, sr, _, bl, bits = f; q = q[:len(q) // bl * bl]
            if t == 3: x = np.frombuffer(q, '<f4').astype(np.float32)
            elif bits == 16: x = np.frombuffer(q, '<i2') / np.float32(32768)
            elif bits == 32: x = (np.frombuffer(q, '<i4') / 2147483648.0).astype(np.float32)
            else: b = np.frombuffer(q, 'u1').reshape(-1, 3); x = (((b[:, 0].astype(np.int32) << 8 | b[:, 1].astype(np.int32) << 16 | b[:, 2].astype(np.int32) << 24) >> 8) / 8388608.0).astype(np.float32)
            return x.reshape(-1, ch).mean(1), sr
        i += 8 + n + (n & 1)
    raise ValueError(f'{p}: sin datos')


def medidas(x, sr, loop=False):
    X = np.abs(np.fft.rfft(x * np.hanning(len(x)))) ** 2; f = np.fft.rfftfreq(len(x), 1 / sr); E = X.sum() or 1
    b = lambda a, c: round(float(100 * X[(f >= a) & (f < c)].sum() / E), 1)
    r = {'s': round(len(x) / sr, 2), 'rms_db': round(float(20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9)), 1), 'pico': round(float(np.abs(x).max()), 2), 'centro_hz': round(float((f * X).sum() / E)),
         '<200': b(0, 200), '200-1k': b(200, 1000), '1-4k': b(1000, 4000), '>4k': b(4000, 1e9)}
    m = int(.02 * sr); env = np.sqrt((x[:len(x) // m * m].reshape(-1, m) ** 2).mean(1)); r['variacion_env_%'] = round(100 * float(env.std() / (env.mean() or 1)))
    if loop:
        e = env - env.mean(); c = np.fft.irfft(np.abs(np.fft.rfft(e)) ** 2); c = c / (c[0] or 1); L = len(c) // 2
        r['repeticion_interna'] = round(float(c[5:L].max()), 2) if L > 6 else None   # 1 = el loop se repite adentro suyo
        r['salto_loop'] = round(float(abs(x[0] - x[-1]) / (np.abs(np.diff(x)).mean() or 1)), 1)   # en saltos medios entre muestras
    return r


if __name__ == '__main__':
    fs = [q for a in sys.argv[1:] for q in ([Path(a)] if a.endswith('.wav') else sorted(Path(a).glob('*.wav')))]
    for p in fs:
        x, sr = leer(p); print(f'{p.name:22}', sr, medidas(x, sr, any(k in p.name for k in ('siseo', 'fina', 'honda'))))
