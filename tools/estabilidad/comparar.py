"""ESTABILIDAD-LARGOS: tabla de la misión §10 (antes / después) a partir de dos resultados de bench_editor.js.
Uso: python3 comparar.py antes.json despues.json"""
import json, sys
A, D = (json.load(open(f, encoding='utf-8')) for f in sys.argv[1:3])
EDIT = ['moverPunto', 'radio', 'ancho', 'peralte', 'deshacer', 'rehacer', 'superficie', 'cuneta']
def paso(r, op): return next((p for p in r['pasos'] if p['op'] == op), None)
def prev_cont(r, op):
    ps = r['pasos']; i = next((k for k, p in enumerate(ps) if p['op'] == op), None)
    if i is None or i == 0: return {}
    return (ps[i - 1].get('estado') or {}).get('cont') or {}
def incl(p, claves):
    if not p or not p.get('perfil') or not p['perfil'].get('inclusivo'): return None
    return sum(v for k, v in p['perfil']['inclusivo'] if any(c in k for c in claves))
def fila(nombre, f):
    a, d = f(A), f(D); print(f'| {nombre} | {a} | {d} |')
def curva(r, campo):
    p = paso(r, 'moverPunto');
    if not p or not p['ok']: return 'falló' if p else '—'
    c = (p.get('estado') or {}).get('cont') or {}; c0 = prev_cont(r, 'moverPunto')
    if campo == 'ms': return f"{p['ms']/1000:.1f} s"
    if campo == 'build': return f"{(c.get('buildRouteMs', 0) - c0.get('buildRouteMs', 0))/1000:.1f} s ({c.get('buildRoute', 0) - c0.get('buildRoute', 0)} cuentas)"
    if campo == 'mallas': return f"+{c.get('add', 0) - c0.get('add', 0)} / −{c.get('rem', 0) - c0.get('rem', 0)}"
    if campo == 'visor': v = incl(p, ['pvAdd', 'pvRemove', 'edReusar', 'pvSync', 'computeVertexNormals', 'stripsRefresh']); return f'{v/1000:.1f} s' if v is not None else '—'
    if campo == 'pintura': v = incl(p, ['paintG', 'paintSideBandsG', 'paint']); return f'{v/1000:.1f} s' if v is not None else '—'
    if campo == 'sectores': s = (p.get('estado') or {}).get('edStats'); return f"{s['sectores']} ({s['puntos']} puntos del eje, {s['mallasReusadas']} mallas reusadas)" if s else 'de la curva al final del tramo'
    if campo == 'lt': lt = p.get('longTasks') or {}; return f"{lt.get('maxMs')} ms"
def edits(r, campo):
    ps = [paso(r, op) for op in EDIT]; ok = [p for p in ps if p and p['ok']]
    if campo == 'ok':
        mal = [p['op'] + (' (caída)' if p.get('caidaPagina') or p.get('caida') else ' (colgado)' if p.get('colgado') else ' (error)') for p in ps if p and not p['ok']]
        return f"{len(ok)}/{len([p for p in ps if p])} OK" + (': ' + ', '.join(mal) if mal else '')
    if campo == 'ms': return f"{sum(p['ms'] for p in ok)/1000:.0f} s en {len(ok)} ediciones" if ok else '—'
    if campo == 'heap': hs = [(p.get('metricasDespues') or {}).get('heapUsedMB') for p in ok]; hs = [h for h in hs if h]; return f"{hs[0]} → {hs[-1]} MB (máx {max(hs)})" if hs else '—'
    if campo == 'ab': hs = [(p.get('metricasDespues') or {}).get('arrayBuffersMB') for p in ok]; hs = [h for h in hs if h]; return f"{hs[0]} → {hs[-1]} MB" if hs else '—'
    if campo == 'geo': g = [(p.get('estado') or {}).get('geomGPU') for p in ok]; return f"{g[0]} → {g[-1]}" if g else '—'
    if campo == 'rss': g = [p.get('picoRSSMB') for p in ps if p and p.get('picoRSSMB')]; return f"{max(g)} MB" if g else 'no medido'
    if campo == 'err': return f"{len(r.get('excepciones') or [])} excepciones de página" + (f", caída en {r['bloqueo']['op']}" if r.get('bloqueo') else '')
print(f"\n**{A['tipo']} {A['km']} km** — antes: `{sys.argv[1].split('/')[-1]}` · después: `{sys.argv[2].split('/')[-1]}`\n")
print('| métrica | antes | después |'); print('|---|---:|---:|')
fila('Tiempo de editar una curva (mover el punto, hasta terminar de pintar)', lambda r: curva(r, 'ms'))
fila('Recalcular el camino (Core.buildRouteAsync) en esa edición', lambda r: curva(r, 'build'))
fila('Actualizar el visor (pvAdd/pvRemove/reuso/normales, CPU inclusiva)', lambda r: curva(r, 'visor'))
fila('Repintar tiras y bandas (CPU inclusiva)', lambda r: curva(r, 'pintura'))
fila('Mallas del visor reconstruidas (curva)', lambda r: curva(r, 'mallas'))
fila('Sectores invalidados (curva)', lambda r: curva(r, 'sectores'))
fila('Long task máxima (curva)', lambda r: curva(r, 'lt'))
fila('Ediciones completadas', lambda r: edits(r, 'ok'))
fila('Tiempo total de las ediciones completadas', lambda r: edits(r, 'ms'))
fila('Heap vivo entre ediciones', lambda r: edits(r, 'heap'))
fila('ArrayBuffers', lambda r: edits(r, 'ab'))
fila('Geometrías activas (GPU, renderer.info)', lambda r: edits(r, 'geo'))
fila('Pico de RSS de Chrome (suma de procesos)', lambda r: edits(r, 'rss'))
fila('Errores', lambda r: edits(r, 'err'))
