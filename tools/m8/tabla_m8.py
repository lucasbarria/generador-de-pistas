#!/usr/bin/env python3
# M8-A (20/12/2026): resume uno o más JSON de tools/m8/bench_m8.js en tablas Markdown (generación, visor, operaciones).
# Uso: python3 tools/m8/tabla_m8.py /tmp/m8a/corto_3km.json [/tmp/m8a/largo_6km.json ...]
import json, sys


def f(v, nd=0):
    if v is None:
        return '—'
    if isinstance(v, bool):
        return 'sí' if v else 'no'
    if isinstance(v, (int, float)):
        return f'{v:,.{nd}f}'.replace(',', '\u202f')
    return str(v)


def resumen(path):
    d = json.load(open(path))
    print(f"### {d['tipo']} {d['km']} km — `{path.split('/')[-1]}` ({d['puntos']} puntos del proyecto, inicio {d['inicio'][:16]})\n")
    c, g = d.get('carga', {}), d.get('generar', {})
    print('| medida | valor |\n|---|---:|')
    print(f"| carga hasta poder abrir proyecto | {f(c.get('msHastaLoadProject'))} ms |")
    print(f"| index.html | {f(d.get('htmlBytes', 0) / 1e6, 1)} MB |")
    print(f"| generar (`generate()`) | {f((g.get('msGenerar') or 0) / 1000, 1)} s |")
    lt = g.get('longTasks') or {}
    print(f"| long tasks al generar | {f(lt.get('n'))} (máx {f(lt.get('maxMs'))} ms, total {f((lt.get('totalMs') or 0) / 1000, 1)} s) |")
    m = g.get('memoria') or {}
    print(f"| heap vivo tras generar / ArrayBuffers | {f(m.get('heapUsadoMB'))} MB / {f(m.get('arrayBuffersMB'))} MB |")
    print(f"| pico RSS de Chrome al generar | {f(g.get('picoRSSMB'))} MB |")
    for clave, nombre in (('visorDespuesDeGenerar', 'después de generar'), ('visorAlFinal', 'al final')):
        v = d.get(clave)
        if not v:
            continue
        fp = v.get('fpsGirando') or {}
        print(f"| visor {nombre}: mallas (visibles) / triángulos escena | {f(v.get('mallasEscena'))} ({f(v.get('mallasVisibles'))}) / {f(v.get('triangulosEscena'))} |")
        print(f"| visor {nombre}: draw calls / triángulos dibujados / materiales | {f(v.get('drawCalls'))} / {f(v.get('triangulosDibujados'))} / {f(v.get('materiales'))} |")
        print(f"| visor {nombre}: geometrías / texturas en GPU / instanciadas | {f(v.get('geomGPU'))} / {f(v.get('texGPU'))} / {f(v.get('instanciadas'))} |")
        sinc = 'msEnvioPrimero' in v
        print(f"| visor {nombre}: ms por cuadro {'(sincronizado)' if sinc else '(solo envío, sin sincronizar)'} mediana / máx | {f(v.get('msRenderMediana'), 1)} / {f(v.get('msRenderMax'), 1)} |")
        print(f"| visor {nombre}: FPS girando la cámara (cuadros dibujados/s; rAF/s; peor cuadro) | {f(fp.get('fps'), 1)}; {f(fp.get('rafPorSegundo'), 1)}; {f(fp.get('peorCuadroMs'))} ms |")
    print()
    print('| operación | total (ms) | 1.er cambio visible (ms) | última tira pintada (ms) | cuentas del camino (ms) | mallas +/− | bandas pintadas | tiras anotadas | parches terreno | pedidos de reconstrucción | long task máx (ms) | heap (MB) | cámara igual |')
    print('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|:-:|')
    for p in d.get('pasos', []):
        k = p.get('cuentas') or {}
        lt = p.get('longTasks') or {}
        est = 'ERROR ' + (p.get('error') or '')[:60] if not p.get('ok') else ''
        print(f"| {p['op']}{(' ' + est) if est else ''} | {f(p.get('ms'))} | {f(p.get('msPrimerCambioVisible'))} | {f(p.get('msUltimaTiraPintada'))} | {f(k.get('cuentaCamino', 0))} ({f(k.get('cuentaCaminoMs', 0))}) | +{f(k.get('mallaAgregada', 0))}/−{f(k.get('mallaQuitada', 0))} | {f(k.get('bandaPintada', 0))} | {f(p.get('tirasAnotadas'))} | {f(k.get('parcheTerreno', 0))} | {f(k.get('ev_liveRoute', 0))} | {f(lt.get('maxMs'))} | {f((p.get('memoria') or {}).get('heapUsadoMB'))} | {f(p.get('camaraIgual'))} |")
    print()


for a in sys.argv[1:]:
    resumen(a)
