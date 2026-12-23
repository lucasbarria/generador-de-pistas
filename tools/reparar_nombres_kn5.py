"""Repara pistas exportadas entre el 20 y el 23/12/2026 que cierran Assetto Corsa al cargar (número de malla física > 2147483647).

Uso:  python tools/reparar_nombres_kn5.py "D:\\...\\assettocorsa\\content\\tracks\\mi_pista"   (o un .kn5 suelto)  [--ver]
Cambia solo esos números, en su lugar y con la misma cantidad de letras (rellena con ceros). Guarda antes el original como <archivo>.kn5.original.
"""
import re, shutil, struct, sys
from pathlib import Path

MAX = 2147483647


def nombres(b):
    """Posición y texto de los nombres de las mallas (clase 2 y 3) de un KN5."""
    p = 6
    def i32():
        nonlocal p
        v = struct.unpack_from('<i', b, p)[0]; p += 4; return v
    def cad():
        nonlocal p
        n = i32(); s = (p, bytes(b[p:p + n])); p += n; return s
    if b[:6] != b'sc6969': raise ValueError('no es un KN5')
    v = i32()
    if v > 5: i32()
    for _ in range(i32()): i32(); cad(); n = i32(); p += n
    for _ in range(i32()):
        cad(); cad(); p += 2
        if v > 4: i32()
        for _ in range(i32()): cad(); p += 40
        for _ in range(i32()): cad(); i32(); cad()
    out, pend = [], 1
    while pend:
        pend -= 1; c = i32(); s = cad(); pend += i32(); p += 1
        if c == 1: p += 64; continue
        p += 3
        if c == 3:
            for _ in range(i32()): cad(); p += 64
            n = i32(); p += n * 76; n = i32(); p += n * 2 + 4 + 4 + 4
        elif c == 2: n = i32(); p += n * 44; n = i32(); p += n * 2 + 4 + 4 + 4 + 4 + 16 + 1
        else: raise ValueError(f'nodo de clase {c}')
        out.append(s)
    if p != len(b): raise ValueError(f'sobran {len(b) - p} bytes: no se toca')
    return out


def nuevo(d):
    """7 cifras (1000000 + 10000·bloque + j) + 4 (tira) → 1e9 + bloque·1e6 + j·1e4 + tira, con ceros adelante."""
    n, k = int(d[:7]) - 1000000, int(d[7:]); b, j = divmod(n, 10000)
    if len(d) != 11 or n < 0 or b > 1100 or j > 99: raise ValueError(f'número no previsto: {d}')
    return str(1000000000 + b * 1000000 + j * 10000 + k).zfill(len(d))


def reparar(f, ver=False):
    b = bytearray(Path(f).read_bytes()); N = nombres(b); usados = {s for _, s in N}; malos = []
    for pos, s in N:
        m = re.match(rb'\d+', s)
        if m and int(m[0]) > MAX: malos.append((pos, s, nuevo(m[0].decode()).encode() + s[m.end():]))
    ns = [x for _, _, x in malos]
    if len(set(ns)) != len(ns) or usados & set(ns): raise ValueError('nombres repetidos: no se toca')
    if malos and not ver:
        o = Path(str(f) + '.original')
        if not o.exists(): shutil.copy2(f, o)
        for pos, s, x in malos: assert len(s) == len(x); b[pos:pos + len(x)] = x
        Path(f).write_bytes(b)
    return len(malos)


if __name__ == '__main__':
    a = [x for x in sys.argv[1:] if x != '--ver']; ver = '--ver' in sys.argv
    if not a: sys.exit(__doc__)
    for r in a:
        r = Path(r)
        for f in (sorted(r.rglob('*.kn5')) if r.is_dir() else [r]):
            try: n = reparar(f, ver); print(f'{f.name}: ' + (f'{n} nombres ' + ('para reparar' if ver else 'reparados') if n else 'sin problemas'))
            except (ValueError, struct.error) as e: print(f'{f.name}: NO SE TOCÓ ({e})')
