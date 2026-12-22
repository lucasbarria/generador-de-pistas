# M8-C4 (misión B): resumen de la generación de un json de bench_editor.js: etapas (mensajes del registro y del progreso, con cuánto
# duró cada una hasta el mensaje siguiente), RSS/heap máximos, CPU media del hilo de la página y lo generado (mallas, triángulos).
# Uso: python tools/estabilidad/linea_generar.py res.json [--top 25]
import json, sys, re
# M8-C5: en Windows la consola es cp1252 y los mensajes traen '≈', '·', '→'…: salida en UTF-8 (sin reventar con UnicodeEncodeError)
for _f in (sys.stdout, sys.stderr):
    try: _f.reconfigure(encoding='utf-8', errors='replace')
    except (AttributeError, ValueError): pass
d = json.load(open(sys.argv[1], encoding='utf8')); top = int(sys.argv[sys.argv.index('--top') + 1]) if '--top' in sys.argv else 25
E = d.get('etapasGenerar') or []; L = d.get('lineaGenerar') or []; g = next((p for p in d.get('pasos', []) if p.get('op') == 'cargarGenerar'), {})
print(f"{d.get('km')} km · {d.get('modoGPU', 'swiftshader')} · generar ok={g.get('ok')} colgado={g.get('colgado')} {round((g.get('ms') or 0) / 1000)} s")
dur = []
for i, (t, m) in enumerate(E):
    t1 = E[i + 1][0] if i + 1 < len(E) else (g.get('ms') or t)
    dur.append((t1 - t, t, m))
# agrupar por tipo de etapa (sin números de tramo)
grp = {}
for dt, t, m in dur:
    k = re.sub(r'\d+([.,]\d+)?', '#', m)[:90]; a = grp.setdefault(k, [0, 0]); a[0] += dt; a[1] += 1
print('\netapas (agrupadas, s · veces):')
for k, (ms, n) in sorted(grp.items(), key=lambda x: -x[1][0])[:top]: print(f'  {ms / 1000:8.1f} s · {n:4d} × {k}')
if L:
    rss = [q['rssMB'] for q in L if q.get('rssMB')]; hp = [q['heapMB'] for q in L if q.get('heapMB')]; cpu = [q['cpuHiloPct'] for q in L if q.get('cpuHiloPct') is not None]
    print(f"\nRSS máx {max(rss) if rss else '-'} MB · heap máx {max(hp) if hp else '-'} MB · CPU del hilo media {round(sum(cpu) / len(cpu)) if cpu else '-'} % ({len(L)} muestras cada 15 s)")
st = g.get('estado') or {}
print(f"mallas {st.get('meshesModelo')} · triángulos {st.get('triangulos')} · heap al final {st.get('heapMB')} MB")
