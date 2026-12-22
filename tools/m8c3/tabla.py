# M8-C3: tabla antes/después (como tools/m8c/tabla.py) con la columna de la vista previa liviana (msVistaPrevia del driver).
# Uso: python3 tools/m8c/tabla.py antes.json despues.json
import json, sys
def carga(p):
    r = json.load(open(p)); out = {}
    for p_ in r['pasos']:
        v = p_.get('r') or p_; op = v.get('op') or p_.get('op'); c = (v.get('cuentas') or {}); e = (v.get('estado') or {})
        out[op] = dict(ms=v.get('ms'), vis=v.get('msPrimerCambioVisible'), pv=v.get('msVistaPrevia'), cam=c.get('cuentaCaminoMs'), bandas=v.get('bandasAnotadas'), tiras=v.get('tirasAnotadas'),
                       add=c.get('mallaAgregada', 0), rem=c.get('mallaQuitada', 0), obj=c.get('objetosRehechosMs'), heap=(v.get('memoria') or {}).get('heapUsadoMB'), lt=(v.get('longTasks') or {}).get('maxMs'), cam_igual=v.get('camaraIgual'))
    return r, out
A, a = carga(sys.argv[1]); B, b = carga(sys.argv[2])
f = lambda x: '—' if x is None else (f'{x/1000:.1f} s' if isinstance(x, (int, float)) and x >= 1000 else f'{x:.0f} ms' if isinstance(x, (int, float)) else str(x))
g = lambda R: (R.get('generar') or {}).get('msGenerar')
print(f"generar: {f(g(A))} → {f(g(B))} · heap al final: {(A.get('memoriaFinal') or {}).get('heapUsadoMB')} → {(B.get('memoriaFinal') or {}).get('heapUsadoMB')} MB")
print('| operación | total antes → después | vista previa después | 1.er cambio visible antes → después | cuenta del camino antes → después | bandas · tiras antes → después | mallas +/− antes → después | heap (MB) · long task máx (ms) |')
print('|---|---:|---:|---:|---:|---:|---:|---:|')
for op in a:
    if op not in b: continue
    x, y = a[op], b[op]
    print(f"| {op} | {f(x['ms'])} → **{f(y['ms'])}** | {f(y['pv'])} | {f(x['vis'])} → {f(y['vis'])} | {f(x['cam'])} → {f(y['cam'])} | {x['bandas']}·{x['tiras']} → {y['bandas']}·{y['tiras']} | +{x['add']}/−{x['rem']} → +{y['add']}/−{y['rem']} | {x['heap']} → {y['heap']} · {x['lt']} → {y['lt']} |")
