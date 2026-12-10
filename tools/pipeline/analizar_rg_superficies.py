"""Resume un CSV de la app RG Superficies: por cada sector de superficie que AC detectó, agarre medio aplicado,
patinamiento y velocidad, y por tramo de la pista (posición 0–1). Solo lee el CSV; no estima nada que no esté medido.
Uso: python -m tools.pipeline.analizar_rg_superficies <csv> [largo_m]
"""
import csv, collections, sys


def resumen(path, largo_m=None):
    rows = list(csv.DictReader(open(path, encoding='utf8')))
    por = collections.defaultdict(lambda: collections.defaultdict(list))
    for r in rows:
        for w in ('FL', 'FR', 'RL', 'RR'):
            k = r.get(f'{w}_sector') or r.get(f'{w}_tipo') or '?'
            d = por[k]
            for c in ('agarre', 'nd_slip', 'slip_long', 'slip_ang', 'suciedad'):
                v = r.get(f'{w}_{c}')
                try: d[c].append(float(v))
                except (TypeError, ValueError): pass
            try: d['kmh'].append(float(r['kmh'])); d['pos'].append(float(r['pos']))
            except (TypeError, ValueError, KeyError): pass
    out = {}
    for k, d in por.items():
        m = lambda c: round(sum(d[c]) / len(d[c]), 4) if d[c] else None
        mx = lambda c: round(max(abs(x) for x in d[c]), 4) if d[c] else None
        pos = d['pos']
        out[k] = {'muestras_rueda': len(d['kmh']), 'agarre_medio': m('agarre'), 'nd_slip_max': mx('nd_slip'), 'slip_long_max': mx('slip_long'),
                  'suciedad_max': mx('suciedad'), 'kmh_medio': m('kmh'),
                  'tramo_m': [round(min(pos) * largo_m), round(max(pos) * largo_m)] if pos and largo_m else ([round(min(pos), 4), round(max(pos), 4)] if pos else None)}
    return {'archivo': path, 'filas': len(rows), 'por_sector': out}


if __name__ == '__main__':
    import json
    print(json.dumps(resumen(sys.argv[1], float(sys.argv[2]) if len(sys.argv) > 2 else None), ensure_ascii=False, indent=1))
