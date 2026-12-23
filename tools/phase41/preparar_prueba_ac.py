"""PHASE41-B: arma la COPIA de la pista para la prueba automática en AC y la ruta que va a recorrer el auto. No abre AC.

  python tools/phase41/preparar_prueba_ac.py pista.zip --salida C:\\p41\\prueba [--nombre p41_control_val] [--sectores sectores.json]
  python tools/phase41/preparar_prueba_ac.py --instalar  C:\\p41\\prueba --tracks D:\\steam\\steamapps\\common\\assettocorsa\\content\\tracks
  python tools/phase41/preparar_prueba_ac.py --desinstalar C:\\p41\\prueba --tracks …

La copia tiene OTRO nombre de carpeta y sólo cambia tres textos (el KN5, las texturas y los agarres quedan iguales, con su SHA-256 en manifiesto.json):
  · data/surfaces.ini: WAV_PITCH=extended-0 en [SURFACE_0] y [_EXTRA_PERMISSIONS] ALLOW_CUSTOM_AI_MANIPULATION=1. Es lo que pide la wiki oficial de CSP
    («Other Things – Custom AI», «Tracks – Enabling extended physics») para manejar un auto desde un programa externo. AC SIN CSP no puede abrir esta copia.
  · extension/ext_config.ini: diagHz = 20 en la sección de charcos.lua (el script publica su estado 20 veces por segundo).
  · ai/fast_lane.ai.ruta: la misma línea corrida para pasar por los objetivos (para el modo «linea» de conducir_ac.py). La original queda.
Instalar nunca pisa una carpeta existente y desinstalar sólo borra archivos cuyo SHA-256 coincide con el manifiesto."""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import shutil
import struct
import sys
import zipfile
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from kn5_fisica import Suelo, charcos_de, clave_de, leer_kn5, leer_surfaces  # noqa: E402
from auditar_fisica import numeros_repetidos  # noqa: E402

MARCA = 'PHASE41_PRUEBA.json'
TROCHA = 0.75   # media distancia entre ruedas (m) para apuntar; conducir_ac.py mide la del auto real y la deja en el CSV
sha = lambda p: hashlib.sha256(Path(p).read_bytes()).hexdigest()


def leer_linea(b: bytes):
    """fast_lane.ai v7 → puntos (n×3, AC), distancia, lados izq./der. y bytes del resto"""
    ver, n = struct.unpack_from('<2i', b)
    if ver != 7:
        raise SystemExit(f'fast_lane.ai versión {ver}: se esperaba 7')
    P = np.frombuffer(b, np.dtype([('p', '<f4', 3), ('d', '<f4'), ('i', '<i4')]), n, 16)
    Q = np.frombuffer(b, '<f4', n * 18, 16 + n * 20 + 4).reshape(n, 18)
    return P['p'].astype(float), P['d'].astype(float), Q[:, 5].astype(float), Q[:, 6].astype(float)


def escribir_linea(b: bytes, p, v):
    """misma línea v7 con puntos y velocidades nuevos (los demás datos quedan)"""
    o = bytearray(b); n = len(p); d = 0.0
    for i in range(n):
        if i: d += float(np.linalg.norm(p[i] - p[i - 1]))
        struct.pack_into('<4f', o, 16 + 20 * i, *p[i], d)
        struct.pack_into('<f', o, 16 + n * 20 + 4 + 72 * i, v[i])
    return bytes(o)


def suave(x, m, paso):
    k = max(1, int(round(m / paso))) | 1
    w = np.hanning(k + 2)[1:-1]; w /= w.sum()
    return np.convolve(np.pad(x, k // 2, mode='edge'), w, 'valid')


def armar_ruta(mallas, S, lua, linea, sectores=None, paso=1.0, radio_min=12.0):
    P, D, li, ld = linea
    K = list(S)
    fis = [(m, clave_de(m[0], K)) for m in mallas]
    piso = Suelo([(k, m[2], m[3]) for m, k in fis if k and k not in ('WALL', 'PUDDLE', 'POOL') and m[1] != 'stone'])
    pied = Suelo([(k, m[2], m[3]) for m, k in fis if k and m[1] == 'stone'], 1.0)
    # eje: centro de la calzada (la línea de IA va corrida; los lados dicen cuánto). Izquierda = +
    s = np.arange(0, D[-1], paso); I = lambda a: np.interp(s, D, a)
    x, y, z = I(P[:, 0]), I(P[:, 1]), I(P[:, 2])
    # en AC (X este, Z −norte) la izquierda de la marcha (tx, tz) es (tz, −tx)
    tx, tz = np.gradient(suave(x, 4, paso)), np.gradient(suave(z, 4, paso)); L = np.hypot(tx, tz); tx, tz = tx / L, tz / L
    cen, hw = I((li - ld) / 2), I((li + ld) / 2) - 1
    cx, cz = x + tz * cen, z - tx * cen
    cx, cz = suave(cx, 6, paso), suave(cz, 6, paso)
    tx, tz = np.gradient(cx), np.gradient(cz); L = np.hypot(tx, tz); tx, tz = tx / L, tz / L
    rum = np.unwrap(np.arctan2(tz, tx)); kur = suave(np.gradient(rum) / paso, 8, paso)
    n = len(s); obj = []   # objetivos: (prioridad, i0, i1, lateral donde tiene que pasar UNA rueda, tipo, datos)
    # 1) charcos: grupos de descriptores contiguos
    C = charcos_de(lua)
    if len(C):
        i = np.array([int(np.argmin((cx - q[1]) ** 2 + (cz - q[3]) ** 2)) for q in C]); lat = (C[:, 1] - cx[i]) * tz[i] - (C[:, 3] - cz[i]) * tx[i]
        h = np.array([q[2] - next((g[0] for g in piso.golpes(q[1], q[3]) if g[0] < q[2] + .5), np.nan) for q in C])
        ok = np.isfinite(h) & (h > .004) & (np.abs(lat) < hw[i] - .15)
        G = {}
        for k in np.where(ok)[0]:
            for g in G.values():
                if abs(g['i'][-1] - i[k]) <= 3 and abs(np.mean(g['l']) - lat[k]) < .5 and g['t'] == C[k, 0]: g['i'].append(i[k]); g['l'].append(lat[k]); g['h'].append(h[k]); break
            else: G[len(G)] = {'i': [i[k]], 'l': [lat[k]], 'h': [h[k]], 't': C[k, 0]}
        for g in G.values():
            obj.append((3 + 40 * max(g['h']), min(g['i']), max(g['i']), float(np.mean(g['l'])), 'charco', {'hondura_m': round(float(max(g['h'])), 3), 'subtipo': int(g['t'])}))
    # 2) pozos y piedras: barrido de la malla física a lo largo de carriles
    for c in np.arange(-2.6, 2.61, .2):
        ss = np.arange(0, s[-1], .25); X, Z, HW = (np.interp(ss, s, a) for a in (cx + tz * c, cz - tx * c, hw))
        H = np.array([(piso.golpes(a, b) or [(np.nan,)])[0][0] if abs(c) < w - .2 else np.nan for a, b, w in zip(X, Z, HW)])
        if np.isfinite(H).sum() < 50: continue
        ok = np.isfinite(H); H = np.interp(ss, ss[ok], H[ok]); r = H - suave(H, 6, .25)
        for k in range(8, len(r) - 8):
            if ok[k] and r[k] < -.035 and r[k] == r[k - 8:k + 9].min(): obj.append((1 + 20 * -r[k], int(ss[k]), int(ss[k]) + 1, float(c), 'pozo', {'hondura_m': round(float(-r[k]), 3)}))
        if len(pied.T):
            for k in range(len(ss) * 5):
                u = k * .05
                if u >= s[-1] or abs(c) > np.interp(u, s, hw) - .2: continue
                a, b = np.interp(u, s, cx + tz * c), np.interp(u, s, cz - tx * c); g = pied.golpes(a, b)
                if g:
                    q = piso.golpes(a, b); e = g[0][0] - q[0][0] if q else 0
                    if e > .009: obj.append((30 + 100 * e, int(u), int(u) + 1, float(c), 'piedra', {'alto_m': round(float(e), 3)}))
    # 3) banquina: dos salidas de 25 m por lado con las ruedas de afuera 35 cm más allá del borde, en los tramos más rectos
    w = suave(np.abs(kur), 40, paso)
    for lado in (1, -1):
        for a, b in ((.1, .5), (.5, .9)):
            i0 = int(a * n + np.argmin(w[int(a * n):int(b * n)])); obj.append((99, i0, i0 + 25, None, 'banquina', {'lado': 'izq' if lado > 0 else 'der', 'sg': lado}))
    # elegir: el de más prioridad ocupa su tramo (y 14 m antes y después para acomodarse)
    off, ocup, ev = np.zeros(n), np.zeros(n, bool), []
    clave = np.full(n, np.nan)
    cupo = {'charco': 60, 'pozo': 60, 'piedra': 14, 'banquina': 4}
    for pr, i0, i1, l, tipo, dat in sorted(obj, key=lambda q: -q[0]):
        i0, i1 = max(0, i0), min(n - 1, i1)
        if cupo[tipo] <= 0 or i0 < 40 or i1 > n - 45: continue
        m = float(hw[i0:i1 + 1].min())
        if tipo == 'banquina': o = dat['sg'] * (m + .35 - TROCHA); rueda = dat['lado']
        else:
            c = [(abs(l - q * TROCHA), l - q * TROCHA, q) for q in (1, -1) if abs(l - q * TROCHA) < m - TROCHA + .25]
            if not c: continue
            _, o, q = min(c); rueda = 'izq' if q > 0 else 'der'
        a, b = max(0, i0 - 14), min(n, i1 + 15)
        j = [e for e in ev if e['i0'] - 14 <= b and e['i1'] + 14 >= a and abs(e['off'] - o) > .12]
        if j: continue
        cupo[tipo] -= 1; clave[i0:i1 + 1] = o
        ev.append({'tipo': tipo, 'i0': int(i0), 'i1': int(i1), 's0': round(float(s[i0]), 1), 's1': round(float(s[i1]), 1), 'off': round(o, 3), 'rueda': rueda, **{k: v for k, v in dat.items() if k != 'sg'}})
    k = np.where(np.isfinite(clave))[0]
    if len(k): off = suave(np.interp(np.arange(n), np.r_[0, k, n - 1], np.r_[0, clave[k], 0]), 7, paso)
    rx, rz = cx + tz * off, cz - tx * off
    ry = np.array([(piso.golpes(a, b) or [(c,)])[0][0] for a, b, c in zip(rx, rz, y)])
    R = 1 / np.maximum(np.abs(kur), 1e-4); vcur = np.sqrt(.42 * 9.81 * np.maximum(R, radio_min)) * 3.6   # la mitad del agarre: que no patine por apuro
    ev.sort(key=lambda e: e['s0'])
    for e in ev:
        for q in sectores or []:
            if q.get('d0', q.get('desde', 1e9)) <= e['s0'] <= q.get('d1', q.get('hasta', -1e9)): e['sector'] = q.get('nombre') or q.get('id')
    return {'paso_m': paso, 'largo_m': round(float(s[-1]), 1), 'trocha_media_m': TROCHA, 'x': rx.round(3).tolist(), 'y': ry.round(3).tolist(), 'z': rz.round(3).tolist(), 'off': off.round(3).tolist(),
            'media_calzada': hw.round(2).tolist(), 'vmax_curva_kmh': vcur.round(1).tolist(), 'eventos': ev, 'resumen': {t: sum(e['tipo'] == t for e in ev) for t in cupo}}


def preparar(origen, salida, nombre, sectores=None):
    salida = Path(salida)
    if salida.exists() and any(salida.iterdir()): raise SystemExit(f'{salida} no está vacía')
    with zipfile.ZipFile(origen) as z:
        t = [n for n in z.namelist() if re.search(r'content/tracks/[^/]+/data/surfaces\.ini$|content/tracks/[^/]+/ida/data/surfaces\.ini$', n)]
        if not t: raise SystemExit('el ZIP no trae content/tracks/<pista>/…/data/surfaces.ini')
        base = re.match(r'(.*content/tracks/[^/]+/)', t[0]).group(1); orig = base.rstrip('/').split('/')[-1]; dst = salida / nombre; lay = ''
        for n in z.namelist():
            if not n.startswith(base) or n.endswith('/'): continue
            rel = n[len(base):]
            if '..' in rel or rel.startswith('/'): raise SystemExit('ruta rara en el ZIP: ' + n)
            # AC busca el KN5 y models.ini por el nombre de la carpeta: se renombra el KN5 principal
            rel2 = re.sub(rf'^{re.escape(orig)}(?=[._])', nombre, rel); (dst / rel2).parent.mkdir(parents=True, exist_ok=True); (dst / rel2).write_bytes(z.read(n))
    for m in dst.glob('models*.ini'): m.write_text(re.sub(rf'(?m)^(FILE\s*=\s*){re.escape(orig)}(?=[._])', rf'\g<1>{nombre}', m.read_text(encoding='utf8')), encoding='utf8')
    if (dst / 'ida').is_dir(): lay = 'ida'
    D = dst / lay; ini = D / 'data' / 'surfaces.ini'; tx = ini.read_text(encoding='utf8'); S = leer_surfaces(tx)
    tx, k = re.subn(r'(?m)^WAV_PITCH=.*$', 'WAV_PITCH=extended-0', tx, count=1); assert k == 1
    ini.write_text(tx.rstrip() + '\n\n; PHASE41-B: SÓLO en esta copia de prueba (manejo automático, wiki de CSP «Custom AI»)\n[_EXTRA_PERMISSIONS]\nALLOW_CUSTOM_AI_MANIPULATION=1\n', encoding='utf8')
    ext = dst / 'extension' / 'ext_config.ini'; lua = None
    if (dst / 'extension' / 'charcos.lua').is_file():
        lua = (dst / 'extension' / 'charcos.lua').read_text(encoding='utf8'); e = ext.read_bytes().decode('utf8'); e, k = re.subn(r'(SCRIPT = charcos\.lua\r?\n)', r'\1diagHz = 20\r\n', e); assert k >= 1; ext.write_bytes(e.encode('utf8'))
    mallas = [m for f in sorted(dst.glob('*.kn5')) for m in leer_kn5(f.read_bytes())]
    mal = [m[0] for m in mallas if (q := re.match(r'\d+', m[0])) and int(q.group()) > 2147483647]
    if mal: raise SystemExit(f'{len(mal)} mallas físicas con número mayor a 2147483647 (p. ej. {mal[0]}): AC se cierra al cargar. Volver a exportar o pasar tools/reparar_nombres_kn5.py')
    rep, _ = numeros_repetidos([(m[0], k) for m in mallas if (k := clave_de(m[0], list(S)))])
    if rep: print(f'‼ NÚMEROS DE MALLA REPETIDOS (mismo número y superficie): {len(rep)}, p. ej. {list(rep.items())[:3]}')
    ai = D / 'ai' / 'fast_lane.ai'; b = ai.read_bytes(); linea = leer_linea(b); sec = json.loads(Path(sectores).read_text(encoding='utf8')) if sectores else None
    if isinstance(sec, dict): sec = sec.get('sectores', [])
    R = armar_ruta(mallas, S, lua, linea, sec)
    (D / 'ai' / 'fast_lane.ai.ruta').write_bytes(escribir_linea(b, np.c_[[np.interp(linea[1], np.arange(len(R['x'])) * R['paso_m'], R[k]) for k in 'xyz']].T + [0, .05, 0], np.interp(linea[1], np.arange(len(R['x'])) * R['paso_m'], np.minimum(R['vmax_curva_kmh'], 70)) / 3.6))
    R.update(pista=nombre, layout=lay, original=orig); (salida / 'ruta.json').write_text(json.dumps(R), encoding='utf8')
    fs = {str(p.relative_to(dst)).replace('\\', '/'): sha(p) for p in sorted(dst.rglob('*')) if p.is_file()}
    (salida / 'manifiesto.json').write_text(json.dumps({'pista': nombre, 'origen': str(origen), 'sha256_origen': sha(origen), 'archivos': fs}, indent=1), encoding='utf8')
    print(json.dumps({'pista': nombre, 'layout': lay, 'archivos': len(fs), 'largo_m': R['largo_m'], 'objetivos': R['resumen']}, ensure_ascii=False))
    return R


def instalar(prueba, tracks):
    M = json.loads((Path(prueba) / 'manifiesto.json').read_text(encoding='utf8')); d = Path(tracks) / M['pista']
    if not Path(tracks).is_dir(): raise SystemExit(f'no existe {tracks}')
    if d.exists(): raise SystemExit(f'{d} ya existe: no se pisa nada. Si es de una prueba anterior: --desinstalar')
    shutil.copytree(Path(prueba) / M['pista'], d); (d / MARCA).write_text(json.dumps({'manifiesto': sha(Path(prueba) / 'manifiesto.json')}), encoding='utf8')
    mal = [k for k, h in M['archivos'].items() if sha(d / k) != h]; print('instalada', d, len(M['archivos']), 'archivos', 'OK' if not mal else f'DISTINTOS: {mal}')


def desinstalar(prueba, tracks):
    M = json.loads((Path(prueba) / 'manifiesto.json').read_text(encoding='utf8')); d = Path(tracks) / M['pista']
    if not (d / MARCA).is_file(): raise SystemExit(f'{d} no tiene {MARCA}: no la instaló esta herramienta, no se toca')
    q = [k for k, h in M['archivos'].items() if (d / k).is_file() and sha(d / k) == h]
    for k in q: (d / k).unlink()
    (d / MARCA).unlink()
    for p in sorted((p for p in d.rglob('*') if p.is_dir()), key=lambda p: -len(p.parts)):
        if not any(p.iterdir()): p.rmdir()
    if not any(d.iterdir()): d.rmdir(); print('desinstalada', len(q), 'archivos')
    else: print('quedaron archivos que cambiaron o no son de la prueba en', d, [str(p.relative_to(d)) for p in d.rglob('*') if p.is_file()][:20])


if __name__ == '__main__':
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('zip', nargs='?'); a.add_argument('--salida'); a.add_argument('--nombre', default='p41_control_val'); a.add_argument('--sectores'); a.add_argument('--instalar'); a.add_argument('--desinstalar'); a.add_argument('--tracks')
    a = a.parse_args()
    if a.instalar: instalar(a.instalar, a.tracks)
    elif a.desinstalar: desinstalar(a.desinstalar, a.tracks)
    else: preparar(a.zip, a.salida, a.nombre, a.sectores)
