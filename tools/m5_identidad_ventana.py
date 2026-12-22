"""M5-I5: compara los .kn5 de dos corridas del orquestador por sector (tools/pipeline/m5_orquestar_sectores.js):
la de siempre (cada proceso genera todo) y la de --ventana (cada proceso genera su sector + halo).

Uso: python3 tools/m5_identidad_ventana.py <carpeta_todo> <carpeta_ventana> [salida.json]
Para cada .kn5 que está en las dos: sha256 del archivo; si difiere, qué mallas (nombre, material, banderas, vértices, índices,
LOD, esfera) y qué texturas (bytes) cambian. Lee orquestador.json de cada carpeta (pico de memoria por proceso). Sale con 1 si
algún .kn5 no es idéntico byte a byte. Solo lectura.
"""
import glob, hashlib, json, os, struct, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import m5_comparar_sectores as M  # noqa: E402


def sha(p):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for b in iter(lambda: f.read(1 << 22), b''): h.update(b)
    return h.hexdigest()


def texturas(p):
    out = {}
    with open(p, 'rb') as f:
        f.read(6); v = struct.unpack('<i', f.read(4))[0]
        if v > 5: f.read(4)
        for _ in range(struct.unpack('<i', f.read(4))[0]):
            f.read(4); n = struct.unpack('<i', f.read(4))[0]; nm = f.read(n).decode('utf8', 'replace')
            sz = struct.unpack('<i', f.read(4))[0]; out[nm] = hashlib.sha256(f.read(sz)).hexdigest()
    return out


def comparar(a, b):
    filas, ok = [], True
    for pa in sorted(glob.glob(os.path.join(a, '*.kn5'))):
        pb = os.path.join(b, os.path.basename(pa))
        if not os.path.exists(pb): continue
        fila = {'kn5': os.path.basename(pa), 'bytes': os.path.getsize(pa), 'identico': sha(pa) == sha(pb)}
        if not fila['identico']:
            ok = False
            A, B = M.leer(pa)['mallas'], M.leer(pb)['mallas']
            fila['mallas_distintas'] = sorted(k for k in A if k in B and A[k]['h'] != B[k]['h'])[:50]
            fila['mallas_solo_todo'] = sorted(set(A) - set(B))[:50]
            fila['mallas_solo_ventana'] = sorted(set(B) - set(A))[:50]
            TA, TB = texturas(pa), texturas(pb)
            fila['texturas_distintas'] = sorted(k for k in TA if TB.get(k) != TA[k])[:50]
        filas.append(fila)
    def orq(c):
        p = os.path.join(c, 'orquestador.json')
        return [{'k': r['k'], 'generar_min': r.get('generar_min'), 'rss_pico_proceso_MB': r.get('rss_pico_proceso_MB'), 'rss_pico_total_MB': r.get('rss_pico_total_MB'),
                 'vertices': (r.get('r') or {}).get('vertices'), 'heapMB': (r.get('r') or {}).get('heapMB')} for r in json.load(open(p))] if os.path.exists(p) else None
    return {'ok': ok and bool(filas), 'kn5': filas, 'todo': orq(a), 'ventana': orq(b)}


if __name__ == '__main__':
    r = comparar(sys.argv[1], sys.argv[2])
    txt = json.dumps(r, indent=1, ensure_ascii=False)
    if len(sys.argv) > 3: open(sys.argv[3], 'w', encoding='utf8').write(txt)
    print(txt[:4000])
    sys.exit(0 if r['ok'] else 1)
