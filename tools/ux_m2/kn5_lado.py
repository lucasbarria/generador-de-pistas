# UX M2: compara dos KN5 exportados (antes / después de editar UN lado) y dice si el otro lado quedó idéntico bit a bit.
# Cada triángulo = clase (nombre de la malla sin números), material y los bytes float32 de sus tres vértices (posición, UV; con --normales también
# normal y tangente, salvo los vértices del eje: son de los dos lados y su normal promedia la cara editada). El lado sale del eje (eje.json).
# Uso: python3 tools/ux_m2/kn5_lado.py antes/ despues/ --editado R [--json salida.json]   (cada carpeta: *.kn5, eje.json, surfaces.ini)
import sys, os, re, json, struct, glob, hashlib, argparse
import numpy as np


def leer(d):
    p = 6; assert d[:6] == b'sc6969'
    def i4():
        nonlocal p
        v = struct.unpack_from('<i', d, p)[0]; p += 4; return v
    def s():
        nonlocal p
        n = i4(); v = d[p:p + n].decode('utf8', 'replace'); p += n; return v
    if i4() > 5: p += 4
    tex = {}
    for _ in range(i4()):
        i4(); nm = s(); n = struct.unpack_from('<I', d, p)[0]; p += 4; tex[nm] = hashlib.sha256(d[p:p + n]).hexdigest()[:16]; p += n
    mats = []
    for _ in range(i4()):
        nm = s(); s(); p += 6
        for _ in range(i4()): s(); p += 40
        for _ in range(i4()): s(); i4(); s()
        mats.append(nm)
    out = []
    def nodo():
        nonlocal p
        cls = i4(); nm = s(); nh = i4(); p += 1
        if cls == 1: p += 64
        else:
            p += 3; nv = i4(); vb = np.frombuffer(d, '<f4', nv * 11, p).reshape(nv, 11); p += nv * 44
            ni = i4(); ix = np.frombuffer(d, '<u2', ni, p).reshape(-1, 3); p += ni * 2; mid = i4(); p += 4 + 8 + 12 + 4 + 1; out.append((nm, mats[mid], vb, ix))
        for _ in range(nh): nodo()
    nodo(); assert p == len(d), 'lectura incompleta'; return tex, out


def lateral(E, X, Y):  # s (+ izquierda) y distancia al eje de cada punto; por bloques para no gastar memoria
    C = np.array(E['C']); T = np.array(E['T']); s = np.empty(len(X)); lej = np.empty(len(X))
    for a in range(0, len(X), 4000):
        x = X[a:a + 4000, None]; y = Y[a:a + 4000, None]; D = (x - C[:, 0]) ** 2 + (y - C[:, 1]) ** 2; k = D.argmin(1)
        s[a:a + 4000] = -(x[:, 0] - C[k, 0]) * T[k, 1] + (y[:, 0] - C[k, 1]) * T[k, 0]; lej[a:a + 4000] = np.sqrt(D[np.arange(len(k)), k])
    return s, lej


def partes(mallas, E, normales, dist=45, eje=0.02):
    R = {'L': [], 'R': [], 'eje': []}; fis = {'L': 0, 'R': 0}
    for nm, mat, vb, ix in mallas:
        if not len(ix): continue
        s, lej = lateral(E, vb[:, 0].astype(float), -vb[:, 2].astype(float)); S = s[ix]; cerca = (lej[ix] < dist).all(1)
        izq = (S >= -eje).all(1) & cerca; der = (S <= eje).all(1) & cerca & ~izq; cl = re.sub(r'[\d_]+', '#', nm) + '|' + re.sub(r'\d+', '#', mat) + '|'
        cols = [0, 1, 2, 6, 7]; A = vb[:, cols].copy(); B = vb[:, [3, 4, 5, 8, 9, 10]].copy(); B[np.abs(s) <= eje] = 0; V = np.concatenate([A, B], 1) if normales else A; V = V + 0.0
        for k, sel in (('L', izq), ('R', der), ('eje', cerca & ~izq & ~der)):
            t = ix[sel]
            if len(t): R[k].append((cl, V[t].reshape(len(t), -1)))
            if k != 'eje' and re.match(r'^\d+[A-Z]', nm): fis[k] += len(t)
    H = {}
    for k, L in R.items():
        c = []
        for cl, M in L:
            pre = cl.encode(); raw = np.ascontiguousarray(M.astype('<f4')); w = raw.shape[1] * 4; b = raw.tobytes(); c += [hashlib.blake2b(pre + b[i * w:(i + 1) * w], digest_size=12).digest() for i in range(len(raw))]
        H[k] = sorted(c)
    return H, fis


def comparar(a, b):
    from collections import Counter
    A, B = Counter(a), Counter(b); return {'antes': len(a), 'despues': len(b), 'menos': sum((A - B).values()), 'mas': sum((B - A).values())}


def superficies(b):  # surfaces.ini como {KEY: valores}: el orden de las secciones sale del orden de las mallas y cambia con cualquier edición en vivo
    r = {}
    for x in re.split(r'\[SURFACE_\d+\]', (b or b'').decode('utf8'))[1:]: q = dict(l.split('=', 1) for l in x.splitlines() if '=' in l and not l.startswith(';')); r[q['KEY']] = q
    return r


def carpeta(d):
    k = max(glob.glob(os.path.join(d, '*.kn5')), key=os.path.getsize); ini = os.path.join(d, 'surfaces.ini')
    return leer(open(k, 'rb').read()), json.load(open(os.path.join(d, 'eje.json'))), open(ini, 'rb').read() if os.path.exists(ini) else None


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('antes'); ap.add_argument('despues'); ap.add_argument('--editado', choices=['L', 'R'], required=True); ap.add_argument('--json'); a = ap.parse_args()
    (ta, ma), ea, ia = carpeta(a.antes); (tb, mb), eb, ib = carpeta(a.despues); otro = 'L' if a.editado == 'R' else 'R'; r = {'editado': a.editado, 'eje_igual': ea == eb, 'superficies': len(superficies(ia)), 'superficies_iguales': superficies(ia) == superficies(ib), 'surfaces_ini_mismo_orden': ia == ib, 'texturas': len(ta), # texturas repetidas: el exportador guarda una y deja un relleno en la otra; cuál es cuál depende del orden de las mallas (contenidos iguales)
         'texturas_mismos_contenidos': sorted(ta.values()) == sorted(tb.values()), 'texturas_distintas_por_nombre': sorted(k for k in set(ta) | set(tb) if ta.get(k) != tb.get(k))}
    for nm, nor in (('posicion_uv', False), ('con_normales', True)):
        (ha, fa), (hb, fb) = partes(ma, ea, nor), partes(mb, eb, nor); r[nm] = {'lado_contrario': comparar(ha[otro], hb[otro]), 'cruzan_el_eje': comparar(ha['eje'], hb['eje']), 'lado_editado': comparar(ha[a.editado], hb[a.editado])}; r['triangulos_fisicos_lado_contrario'] = [fa[otro], fb[otro]]
    c = [r[n]['lado_contrario'] for n in ('posicion_uv', 'con_normales')] + [r['posicion_uv']['cruzan_el_eje']]; r['ok'] = all(not q['menos'] and not q['mas'] for q in c) and r['eje_igual'] and r['superficies_iguales'] and r['texturas_mismos_contenidos'] and r['posicion_uv']['lado_editado']['mas'] > 0
    t = json.dumps(r, indent=1, ensure_ascii=False); print(t)
    if a.json: open(a.json, 'w', encoding='utf8').write(t)
    sys.exit(0 if r['ok'] else 1)


if __name__ == '__main__': main()
