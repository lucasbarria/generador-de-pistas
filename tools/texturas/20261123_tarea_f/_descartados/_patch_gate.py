from pathlib import Path
p=Path(r'C:\Users\Lucas\generador-de-pistas\tools\texturas\20261123_tarea_f\regenerar_tarea_f_v2.py')
t=p.read_text(encoding='utf-8')
old='''    candidate, meta = build_candidate(spec)
    base_tmp = OUT / f'_{spec.key}_candidate.png'
    save_png(candidate, base_tmp)
    pre = gate_report(candidate, base_tmp, seed=101 + abs(hash(spec.key)) % 1000)
    tile, tile_meta = tile_final(candidate, lado=LADO)
    post_path = OUT / f'{spec.key}_1k.png'
    post = gate_report(tile, post_path, seed=501 + abs(hash(spec.key)) % 1000)
    base_tmp.unlink(missing_ok=True)
    tries = [{'tile_meta': tile_meta, 'post': post, 'arr': tile}]'''
new='''    best = None
    tries = []
    post_path = OUT / f'{spec.key}_1k.png'
    for seed in range(5):
        candidate, meta = build_candidate(spec, seed=seed)
        pre = gate_report(candidate, OUT / f'_{spec.key}_candidate.png', seed=101 + seed)
        tile, tile_meta = tile_final(candidate, lado=LADO)
        post = gate_report(tile, post_path, seed=501 + seed)
        tries.append({'seed': seed, 'tile_meta': tile_meta, 'post': post, 'arr': tile, 'pre': pre, 'meta': meta, 'candidate': candidate})
        sc = sum([post['G0_repeticion']['pass'], post['G1_objetos']['pass'], post['G2_costuras']['pass']])
        sc += - (0.0 if post['G0_repeticion']['pass'] else post['G0_repeticion']['parches']['mae'])
        if best is None or sc > best['score']:
            best = {'score': sc, 'seed': seed, 'candidate': candidate, 'meta': meta, 'pre': pre, 'tile': tile, 'tile_meta': tile_meta, 'post': post}
        if post['pasa']:
            break
    candidate, meta, pre, tile, tile_meta, post = best['candidate'], best['meta'], best['pre'], best['tile'], best['tile_meta'], best['post']
    (OUT / f'_{spec.key}_candidate.png').unlink(missing_ok=True)
    # write chosen
    gate_report(tile, post_path, seed=501 + best['seed'])'''
if old not in t:
    print('not found')
else:
    p.write_text(t.replace(old,new), encoding='utf-8')
    print('ok')
