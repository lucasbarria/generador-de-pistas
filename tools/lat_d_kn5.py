"""LAT-D (16/12/2026) · mallas, física y LOD de un KN5 de pista. Solo lectura.

Uso:
  python3 tools/lat_d_kn5.py fisica a.kn5 b.kn5            # ¿misma colisión? triángulos de cada clave de superficie (<n><CLAVE>)
  python3 tools/lat_d_kn5.py camaras pista.kn5 [--json x]   # draw calls estimados por cámara y coherencia de LOD de los laterales
  python3 tools/lat_d_kn5.py resumen pista.kn5              # mallas, materiales, triángulos y MB por familia
  python3 tools/lat_d_kn5.py huella a.kn5 [b.kn5…] --json x  # colisión resumida por clave (triángulos + sha256) para comparar después

fisica: lee los triángulos de TODAS las mallas físicas (nombre <número><CLAVE>, la convención de AC) agrupados por CLAVE y los compara
ordenados (posiciones float32 exactas, cada triángulo rotado a su vértice menor sin cambiar el sentido). Iguales = la misma colisión y
las mismas superficies de surfaces.ini aunque cambien cuántas mallas son o cómo se llaman. Sale con código 1 si difieren.

camaras: cámaras cada --paso m sobre la calzada (rs_* / ROAD), a --altura m, mirando a lo largo del camino (los dos sentidos).
Una malla se dibuja si es visible, si pasa el LOD de AC (lodIn ≤ distancia al CENTRO de su esfera < lodOut; lodOut 0 = siempre) y si
su esfera toca el tronco de visión (FOV vertical --fov 56°, 16:9). Es una ESTIMACIÓN de draw calls (una por malla visible; las pasadas
de sombra: mallas con sombra a menos de --sombra m), no una medición en AC.
Coherencia de LOD («flotantes»): una muestra de una familia apoyada (calcos fade_mata, matas tuft, gravilla STONES_, hojas del cordón
SIDEVIS_CORDON) cuyo soporte es la malla fina del talud (SIDEVIS_TALUD, la más cercana a ≤ 0,6 m en planta) cuenta si desde una cámara
la apoyada se dibuja y su soporte no: entonces queda sobre la cinta de abajo. Se da cuánto queda POR ENCIMA de esa cinta (plano por los
vértices de suelo más cercanos que no son del talud fino; en las matas, el pie de cada tarjeta) y cuántos píxeles mide a esa distancia
(1080 líneas, FOV 56°).
"""
import argparse, collections, json, math, mmap, re, struct, sys

import numpy as np

FISICA_RE = re.compile(r'^\d+([A-Z][A-Z_]*?)(?:_\d+)?$')
PX_RAD = 1080 / (2 * math.tan(math.radians(28)))


def leer(path, indices=True):
    f = open(path, 'rb'); b = mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ); p = 0

    def i32():
        nonlocal p; v = struct.unpack_from('<i', b, p)[0]; p += 4; return v

    def s():
        nonlocal p; n = i32(); v = bytes(b[p:p + n]).decode('utf8', 'replace'); p += n; return v
    assert bytes(b[:6]) == b'sc6969'; p = 6
    if i32() > 5: i32()
    tex = []
    for _ in range(i32()):
        i32(); nm = s(); n = i32(); tex.append((nm, n)); p += n
    mats = []
    for _ in range(i32()):
        nm = s(); sh = s(); p += 2; i32()
        props = []
        for _ in range(i32()):
            props.append((s(), struct.unpack_from('<f', b, p)[0])); p += 40
        slots = []
        for _ in range(i32()):
            sn = s(); i32(); slots.append((sn, s()))
        mats.append({'nombre': nm, 'shader': sh, 'props': props, 'tex': slots})
    mallas = []

    def nodo():
        nonlocal p
        t = i32(); nm = s(); nch = i32(); p += 1
        if t == 1: p += 64
        elif t == 2:
            cast, vis, transp = b[p], b[p + 1], b[p + 2]; p += 3
            nv = i32(); vb = np.frombuffer(b, dtype='<f4', count=nv * 11, offset=p).reshape(nv, 11)[:, :3].copy(); p += nv * 44
            ni = i32(); idx = np.frombuffer(b, dtype='<u2', count=ni, offset=p).reshape(-1, 3).copy() if indices else None; p += ni * 2
            mid = i32(); i32(); lod = struct.unpack_from('<2f', b, p); p += 8; c = struct.unpack_from('<4f', b, p); p += 16; p += 1
            mallas.append({'nombre': nm, 'mat': mats[mid]['nombre'], 'cast': cast, 'vis': vis, 'transp': transp, 'lod': lod, 'centro': np.array(c[:3]), 'radio': c[3],
                           'v': vb, 'f': idx, 'nt': ni // 3})
        else: raise ValueError('nodo tipo %d' % t)
        for _ in range(nch): nodo()
    nodo()
    return {'bytes': len(b), 'tex': tex, 'mats': mats, 'mallas': mallas}


def triangulos_fisicos(k):
    """{CLAVE: arreglo (n, 9) float32 ordenado} de las mallas físicas; cada triángulo empieza en su vértice menor (mismo sentido)."""
    por = collections.defaultdict(list)
    for m in k['mallas']:
        mm = FISICA_RE.match(m['nombre'])
        if not mm or m['f'] is None or not len(m['f']): continue
        T = m['v'][m['f']]  # (n, 3, 3)
        # rotación al vértice menor (orden lexicográfico x, y, z) sin cambiar el sentido
        a = T.reshape(-1, 3); o = np.lexsort((a[:, 2], a[:, 1], a[:, 0])); rank = np.empty(len(a), np.int64); rank[o] = np.arange(len(a))
        rk = rank.reshape(-1, 3); r0 = np.argmin(rk, axis=1); sel = (np.arange(3)[None, :] + r0[:, None]) % 3
        T = np.take_along_axis(T, sel[:, :, None], axis=1)
        por[mm.group(1)].append(T.reshape(-1, 9))
    out = {}
    for c, L in por.items():
        A = np.ascontiguousarray(np.concatenate(L)); A = A[np.lexsort(A.T[::-1])]; out[c] = A
    return out


def fisica(a, b):
    A, B = triangulos_fisicos(leer(a)), triangulos_fisicos(leer(b))
    filas, igual = [], set(A) == set(B)
    for c in sorted(set(A) | set(B)):
        x, y = A.get(c), B.get(c); same = x is not None and y is not None and x.shape == y.shape and np.array_equal(x, y)
        igual &= same; filas.append({'clave': c, 'tri_a': 0 if x is None else len(x), 'tri_b': 0 if y is None else len(y), 'igual': bool(same)})
    ka, kb = leer(a, False), leer(b, False)
    fa = [m for m in ka['mallas'] if FISICA_RE.match(m['nombre'])]; fb = [m for m in kb['mallas'] if FISICA_RE.match(m['nombre'])]
    return {'igual': bool(igual), 'claves': filas, 'mallas_fisicas': [len(fa), len(fb)], 'invisibles': [sum(1 for m in fa if not m['vis']), sum(1 for m in fb if not m['vis'])]}


def huella(path):
    """{CLAVE: [triángulos, sha256 de los triángulos ordenados]}: para comparar la colisión de dos corridas sin tener los dos KN5 a la vez."""
    import hashlib
    return {c: [len(A), hashlib.sha256(A.tobytes()).hexdigest()[:16]] for c, A in sorted(triangulos_fisicos(leer(path)).items())}


def familia(m):
    n, mat = m['nombre'], m['mat']
    if FISICA_RE.match(n): return 'física invisible' if not m['vis'] else ('calzada' if mat.startswith('rs_') or mat in ('asphalt', 'mud', 'clay', 'snow', 'ice', 'wet', 'road') else 'física visible')
    for pre, f in (('SIDEVIS_TALUD', 'talud fino'), ('SIDEVIS_CORDON', 'hojas del cordón'), ('SIDEVIS_BLEND', 'fundidos'), ('SIDEVIS_', 'bandas'), ('STONES_G', 'gravilla ≥4 cm'), ('STONES_C', 'gravilla cordón'),
                   ('STONES_', 'gravilla <4 cm'), ('TREES_tufts_suelo', 'calcos de matas'), ('TREES_tufts', 'matas'), ('TREES_', 'árboles'), ('DECAL', 'calcos huellas'), ('ROCKS', 'rocas'), ('BIB', 'biblioteca'), ('far_', 'horizonte')):
        if n.startswith(pre): return f
    return 'otras'


def resumen(path):
    k = leer(path, False); F = collections.defaultdict(lambda: {'mallas': 0, 'tri': 0, 'vert': 0, 'lod': collections.Counter()})
    for m in k['mallas']:
        q = F[familia(m)]; q['mallas'] += 1; q['tri'] += m['nt']; q['vert'] += len(m['v'])
        if m['lod'][1] > 0: q['lod'][f"{m['lod'][0]:.0f}-{m['lod'][1]:.0f}"] += 1
    rs = [x for x in k['mats'] if x['nombre'].startswith('rs_')]
    firmas = {json.dumps([x['shader'], x['props'], x['tex']]) for x in rs}
    return {'bytes': k['bytes'], 'mallas': len(k['mallas']), 'materiales': len(k['mats']), 'materiales_rs': len(rs), 'firmas_rs_distintas': len(firmas),
            'triangulos': sum(m['nt'] for m in k['mallas']), 'texturas': len(k['tex']), 'texturas_MB': round(sum(n for _, n in k['tex']) / 1e6, 2),
            'geometria_MB': round(sum(len(m['v']) * 44 + m['nt'] * 6 for m in k['mallas']) / 1e6, 2),
            'familias': {f: {**q, 'lod': dict(q['lod'])} for f, q in sorted(F.items())}}


def camaras(path, paso=10.0, altura=1.2, fov=56.0, sombra=200.0, lejos=5000.0):
    from scipy.spatial import cKDTree
    k = leer(path); M = k['mallas']
    cal = [m['v'] for m in M if FISICA_RE.match(m['nombre']) and (m['mat'].startswith('rs_') or 'ROAD' in m['nombre'])]
    if not cal: raise SystemExit('sin calzada (rs_* / ROAD) en ' + path)
    P = np.concatenate(cal); XZ = P[:, [0, 2]]
    # cámaras: una por celda de paso×paso con calzada, en el punto medio; dirección = eje principal de la calzada a ≤ 15 m
    cel = collections.defaultdict(list)
    for i, q in enumerate(np.floor(XZ / paso).astype(np.int64)): cel[(q[0], q[1])].append(i)
    T = cKDTree(XZ); cams = []
    for idx in cel.values():
        if len(idx) < 3: continue
        c = P[idx].mean(0); vec = XZ[T.query_ball_point(c[[0, 2]], 15.0)]
        if len(vec) < 8: continue
        w, V = np.linalg.eigh(np.cov((vec - vec.mean(0)).T)); d = V[:, -1]
        for sg in (1, -1): cams.append((np.array([c[0], c[1] + altura, c[2]]), np.array([d[0] * sg, 0.0, d[1] * sg])))
    C = np.array([m['centro'] for m in M]); R = np.array([m['radio'] for m in M]); L0 = np.array([m['lod'][0] for m in M]); L1 = np.array([m['lod'][1] for m in M])
    vis = np.array([bool(m['vis']) for m in M]); cast = np.array([bool(m['cast']) for m in M]); nt = np.array([m['nt'] for m in M])
    tv = math.tan(math.radians(fov / 2)); th = tv * 16 / 9; cv, ch = 1 / math.sqrt(1 + tv * tv), 1 / math.sqrt(1 + th * th)
    fam = np.array([familia(m) for m in M])
    dc, tri, som, por = [], [], [], collections.Counter()
    for o, d in cams:
        D = C - o; dist = np.linalg.norm(D, axis=1)
        lod = (L1 <= 0) | ((dist >= L0) & (dist < L1))
        z = D @ d; up = np.array([0.0, 1.0, 0.0]); rt = np.cross(d, up); y = D @ up; x = D @ rt
        fr = (z > -R) & (z < lejos + R) & (np.abs(x) * ch - z * th * ch < R) & (np.abs(y) * cv - z * tv * cv < R)
        on = vis & lod & fr
        dc.append(int(on.sum())); tri.append(int(nt[on].sum())); som.append(int((cast & vis & lod & (dist < sombra + R)).sum()))
        for f in fam[on]: por[str(f)] += 1
    n = len(cams)
    out = {'camaras': n, 'draw_calls': {'media': round(float(np.mean(dc)), 1), 'p95': float(np.percentile(dc, 95)), 'max': int(max(dc))},
           'triangulos': {'media': int(np.mean(tri)), 'max': int(max(tri))}, 'sombra': {'media': round(float(np.mean(som)), 1), 'max': int(max(som))},
           'draw_calls_por_familia_media': {f: round(c / n, 2) for f, c in por.most_common()}}
    out['flotantes'] = coherencia(M, cams, cKDTree)
    return out


def suelo_altura(ms, celda=2.0):
    """altura(P) = la más alta de las caras de esas mallas que tienen debajo cada punto P (n, 3), NaN si ninguna (interpolación exacta)."""
    tris = [m['v'][m['f']] for m in ms if m['f'] is not None and len(m['f'])]
    if not tris: return lambda P: np.full(len(P), np.nan)
    T = np.concatenate(tris); A, B, C = T[:, 0], T[:, 1], T[:, 2]
    lo = np.floor(np.minimum(np.minimum(A, B), C)[:, [0, 2]] / celda).astype(np.int64); hi = np.floor(np.maximum(np.maximum(A, B), C)[:, [0, 2]] / celda).astype(np.int64)
    G = collections.defaultdict(list)
    for t in range(len(T)):
        for gx in range(lo[t, 0], hi[t, 0] + 1):
            for gz in range(lo[t, 1], hi[t, 1] + 1): G[(gx, gz)].append(t)
    def altura(P):
        out = np.full(len(P), np.nan)
        for q, p in enumerate(P):
            ts = G.get((int(math.floor(p[0] / celda)), int(math.floor(p[2] / celda))))
            if not ts: continue
            ts = np.array(ts); a, b, c = A[ts], B[ts], C[ts]
            v0, v1 = b[:, [0, 2]] - a[:, [0, 2]], c[:, [0, 2]] - a[:, [0, 2]]; v2 = p[[0, 2]] - a[:, [0, 2]]
            den = v0[:, 0] * v1[:, 1] - v1[:, 0] * v0[:, 1]; ok = np.abs(den) > 1e-12
            u = np.where(ok, (v2[:, 0] * v1[:, 1] - v1[:, 0] * v2[:, 1]) / np.where(ok, den, 1), -1); w = np.where(ok, (v0[:, 0] * v2[:, 1] - v2[:, 0] * v0[:, 1]) / np.where(ok, den, 1), -1)
            dentro = ok & (u >= -1e-6) & (w >= -1e-6) & (u + w <= 1 + 1e-6)
            if dentro.any(): out[q] = float(np.max((a[:, 1] + u * (b[:, 1] - a[:, 1]) + w * (c[:, 1] - a[:, 1]))[dentro]))
        return out
    return altura


def coherencia(M, cams, cKDTree, muestras=60):
    fino = [i for i, m in enumerate(M) if m['nombre'].startswith('SIDEVIS_TALUD') and len(m['v'])]
    if not fino: return {'nota': 'sin talud fino (SIDEVIS_TALUD) en este KN5'}
    FV = np.concatenate([M[i]['v'] for i in fino]); FI = np.concatenate([np.full(len(M[i]['v']), i) for i in fino]); TF = cKDTree(FV[:, [0, 2]])
    suelo = [i for i, m in enumerate(M) if not m['nombre'].startswith('SIDEVIS_TALUD') and (m['nombre'].startswith('SIDEVIS_') and not m['nombre'].startswith(('SIDEVIS_BLEND', 'SIDEVIS_CORDON')) or (FISICA_RE.match(m['nombre']) and m['vis'] and m['mat'] in ('grass',) or m['mat'].startswith(('tc_', 'side_', 'sb_'))))]
    altura = suelo_altura([M[i] for i in suelo])
    fams = {'calcos de matas': lambda m: m['mat'] == 'fade_mata', 'matas': lambda m: m['mat'] == 'tuft', 'gravilla': lambda m: m['nombre'].startswith('STONES_'), 'hojas del cordón': lambda m: m['nombre'].startswith('SIDEVIS_CORDON')}
    lod_ok = lambda m, dist: m['lod'][1] <= 0 or (m['lod'][0] <= dist < m['lod'][1])
    out = {}
    for nf, es in fams.items():
        ms = [m for m in M if es(m) and len(m['v'])]
        if not ms: continue
        n_ap = n_ev = 0; px = []; dist_fl = []
        for m in ms:
            base = m['v'][(np.arange(len(m['v'])) % 4) < 2] if nf == 'matas' else m['v']  # matas: tarjetas de 4 vértices, los 2 primeros son el pie
            V = base[np.linspace(0, len(base) - 1, min(muestras, len(base))).astype(int)]
            dd, ii = TF.query(V[:, [0, 2]], distance_upper_bound=0.6); ok = np.isfinite(dd)
            if not ok.any(): continue
            V = V[ok]; sop = FI[ii[ok]]; n_ap += len(V)
            gap = V[:, 1] - altura(V)  # NaN donde no hay cinta debajo
            gap = np.nan_to_num(gap, nan=0.0)
            for o, d in cams:
                dm = float(np.linalg.norm(m['centro'] - o))
                if not lod_ok(m, dm): continue
                for k in np.unique(sop):
                    S = M[k]; ds = float(np.linalg.norm(S['centro'] - o))
                    if lod_ok(S, ds): continue
                    sel = sop == k; dv = np.linalg.norm(V[sel] - o, axis=1); n_ev += int(sel.sum())
                    px.extend((np.maximum(gap[sel], 0) * PX_RAD / np.maximum(dv, 1)).tolist()); dist_fl.extend(dv.tolist())  # solo lo que queda POR ENCIMA de la cinta
        r = {'muestras_apoyadas': n_ap, 'casos_soporte_oculto': n_ev}
        if px: r.update(px_p50=round(float(np.percentile(px, 50)), 2), px_p95=round(float(np.percentile(px, 95)), 2), px_max=round(float(max(px)), 2), mas_de_1px=round(float(np.mean(np.array(px) > 1)), 4), dist_m_min=round(float(min(dist_fl)), 1), dist_m_p50=round(float(np.percentile(dist_fl, 50)), 1))
        out[nf] = r
    return out


def main(argv):
    ap = argparse.ArgumentParser(); sp = ap.add_subparsers(dest='cmd', required=True)
    a = sp.add_parser('fisica'); a.add_argument('a'); a.add_argument('b'); a.add_argument('--json')
    c = sp.add_parser('camaras'); c.add_argument('kn5'); c.add_argument('--paso', type=float, default=10.0); c.add_argument('--altura', type=float, default=1.2); c.add_argument('--json')
    r = sp.add_parser('resumen'); r.add_argument('kn5'); r.add_argument('--json')
    h = sp.add_parser('huella'); h.add_argument('kn5', nargs='+'); h.add_argument('--json')
    o = ap.parse_args(argv)
    res = fisica(o.a, o.b) if o.cmd == 'fisica' else camaras(o.kn5, o.paso, o.altura) if o.cmd == 'camaras' else {x.rsplit('/', 1)[-1]: huella(x) for x in o.kn5} if o.cmd == 'huella' else resumen(o.kn5)
    txt = json.dumps(res, ensure_ascii=False, indent=1)
    if o.json: open(o.json, 'w', encoding='utf8').write(txt)
    print(txt if o.cmd != 'fisica' else json.dumps({k: v for k, v in res.items() if k != 'claves'}, ensure_ascii=False) + '\n' + '\n'.join(f"  {f['clave']}: {f['tri_a']} / {f['tri_b']} {'igual' if f['igual'] else 'DISTINTA'}" for f in res['claves']))
    return 0 if o.cmd != 'fisica' or res['igual'] else 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
