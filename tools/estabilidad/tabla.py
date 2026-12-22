"""ESTABILIDAD-LARGOS: tabla Markdown de un resultado de bench_editor.js (uno o varios .json). Uso: python3 tabla.py a.json [b.json…]"""
import json, sys
try: sys.stdout.reconfigure(encoding='utf-8')
except Exception: pass
for f in sys.argv[1:]:
    r = json.load(open(f, encoding='utf-8'))
    print(f"\n**{r['tipo']} {r['km']} km** ({r['puntos']} puntos del proyecto) — `{f.split('/')[-1]}`" + (f" — **bloqueo/caída en `{r['bloqueo']['op']}`**" if r.get('bloqueo') else ''))
    print('\n| operación | resultado | tiempo (s) | long task máx (ms) | long tasks total (s) | reconstrucciones | mallas +/− (visor) | heap vivo (MB) | ArrayBuffers (MB) | geometrías GPU |')
    print('|---|---|---:|---:|---:|---:|---:|---:|---:|---:|')
    prev = {}
    for p in r['pasos']:
        e = p.get('estado') or {}; c = e.get('cont') or {}; m = p.get('metricasDespues') or {}; lt = p.get('longTasks') or {}
        res = 'OK' if p['ok'] else ('COLGADO' if p.get('colgado') else ('CAÍDA (sin memoria)' if p.get('caidaPagina') or p.get('caida') else 'ERROR'))
        dB = c.get('buildRoute', 0) - prev.get('buildRoute', 0) if c else ''
        dA = f"+{c.get('add', 0) - prev.get('add', 0)} / −{c.get('rem', 0) - prev.get('rem', 0)}" if c else ''
        print(f"| {p['op']} | {res} | {p['ms']/1000:.1f} | {lt.get('maxMs', '')} | {(lt.get('totalMs') or 0)/1000:.1f} | {dB} | {dA} | {m.get('heapUsedMB', '')} | {m.get('arrayBuffersMB', '')} | {e.get('geomGPU', '')} |")
        if c: prev = c
