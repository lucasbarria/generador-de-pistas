from pathlib import Path
p=Path(r'C:\Users\Lucas\generador-de-pistas\tools\texturas\20261123_tarea_f\regenerar_tarea_f_v2.py')
p.write_text(p.read_text(encoding='utf-8') + r"""

def road_ref_stats() -> dict:
    im = Image.open(ROAD_REF).convert('RGB')
    arr = np.asarray(im, dtype=np.float32) / 255.0
    l = lum(arr)
    return {
        'path': str(ROAD_REF),
        'mean_rgb': [round(float(x), 2) for x in ImageStat.Stat(im).mean],
        'lum_mean': round(float(l.mean()) * 255, 2),
        'lum_p50': round(float(np.percentile(l, 50)) * 255, 2),
    }


def build_and_gate(spec: Spec, road_stats: dict) -> dict:
    candidate, meta = build_candidate(spec)
    base_tmp = OUT / f'_{spec.key}_candidate.png'
    save_png(candidate, base_tmp)
    pre = gate_report(candidate, base_tmp, seed=101 + abs(hash(spec.key)) % 1000)
    tile, tile_meta = tile_final(candidate, lado=LADO)
    post_path = OUT / f'{spec.key}_1k.png'
    post = gate_report(tile, post_path, seed=501 + abs(hash(spec.key)) % 1000)
    base_tmp.unlink(missing_ok=True)
    tries = [{'tile_meta': tile_meta, 'post': post, 'arr': tile}]
    if not post['pasa']:
        for attempt in range(2):
            alt = candidate.copy()
            rng = np.random.default_rng(900 + attempt)
            for _ in range(40):
                sz = int(rng.integers(LADO // 10, LADO // 5))
                y = int(rng.integers(0, LADO - sz)); x = int(rng.integers(0, LADO - sz))
                ys = int(rng.integers(0, LADO - sz)); xs = int(rng.integers(0, LADO - sz))
                alt[y:y+sz, x:x+sz] = 0.7 * alt[y:y+sz, x:x+sz] + 0.3 * alt[ys:ys+sz, xs:xs+sz]
            low = _wrap_gaussian(alt, LADO * 0.10)
            alt = np.clip(alt - 0.75 * (low - float(np.median(lum(alt)))), 0, 1)
            tile2, tm2 = tile_final(alt, lado=LADO)
            post2 = gate_report(tile2, post_path, seed=801 + attempt)
            tries.append({'attempt': attempt + 1, 'tile_meta': tm2, 'post': post2, 'arr': tile2})
            if post2['pasa']:
                tile, tile_meta, post = tile2, tm2, post2
                break
        else:
            def score(r):
                return sum([r['G0_repeticion']['pass'], r['G1_objetos']['pass'], r['G2_costuras']['pass']])
            best = max(tries, key=lambda t: score(t['post']))
            tile, tile_meta, post = best['arr'], best['tile_meta'], best['post']
            gate_report(tile, post_path, seed=999)

    dds_path = OUT / f'{spec.key}_1k.dds'
    if dds_path.exists():
        dds_path.unlink()
    dds_writer.write_dxt1((np.clip(tile, 0, 1) * 255 + 0.5).astype(np.uint8), dds_path)

    origin = FOTOS / spec.sources[0]
    contact = SHEETS / f'contact_{spec.key}_3x3.png'
    contact_with_origin(spec.key, tile, origin, contact)
    return {
        'key': spec.key,
        'sources': spec.sources,
        'origin_contact': str(origin),
        'notes': spec.notes,
        'target_lum_p50': spec.target_lum_p50,
        'road_ref': road_stats,
        'meta': meta,
        'pre_tile': pre,
        'post_tile': post,
        'tile_meta': tile_meta,
        'tries': [{'i': i, 'pasa': t['post']['pasa'], 'G0': t['post']['G0_repeticion']['pass'], 'G1': t['post']['G1_objetos']['pass'], 'G2': t['post']['G2_costuras']['pass']} for i, t in enumerate(tries)],
        'output_png': str(post_path),
        'output_dds': str(dds_path),
        'contact_sheet': str(contact),
        'approved_internal': post['pasa'],
    }


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    DOCS.mkdir(parents=True, exist_ok=True)
    SHEETS.mkdir(parents=True, exist_ok=True)
    road = road_ref_stats()
    results = []
    for spec in SPECS:
        print('GEN', spec.key)
        r = build_and_gate(spec, road)
        results.append(r)
        print(' ->', r['approved_internal'], r['post_tile']['G0_repeticion']['autocorrelacion']['pico'], r['post_tile']['G0_repeticion']['parches']['mae'])

    mask_paths = make_mask_assets()
    trans_doc = write_transition_doc(mask_paths, road)

    coiron = {
        'key': 'tf_coiron',
        'status': 'no_suelo_tileable',
        'approved_internal': False,
        'reason': 'Rechazado como textura de suelo repetida. Coirón debe ir como atlas de tarjetas para GrassFX; se referencia atlas v4 existente.',
        'grassfx_atlas': str(COIRON_V4),
        'grassfx_cards': sorted([str(p) for p in COIRON_V4.glob('coiron_v4_card_*.png')]),
        'atlas_dds': str(COIRON_V4 / 'atlas_coiron_procedural_v4_2k.dds'),
        'meta': str(COIRON_V4 / 'coiron_v4_card_blender_meta.json'),
    }
    trans = {
        'key': 'tf_transicion',
        'status': 'reemplazada_por_mascara_ruido',
        'approved_internal': False,
        'reason': 'Rechazada como textura con corte duro. Se entrega máscara/procedimiento de mezcla con ruido.',
        'doc': trans_doc,
        'mask_assets': mask_paths,
    }

    manifest = {
        'tarea': 'Tarea F · rehacer texturas cunetas/pasto v2',
        'fecha': '2026-11-23',
        'fuente_revision': str(ROOT / 'docs/texturas/REVISION_CLAUDE_TEXTURAS_TF.md'),
        'road_reference': road,
        'compuertas': {
            'G0': 'detector_repeticion.analyze_imagen side=256 periodo_tile=None; pasa si autocorr/grilla y parches bajo umbrales',
            'G1': 'compuertas.detectar_rectangulo_oscuro + heuristica rojo/azul; sin objetos extraños',
            'G2': 'compuertas.analizar_costuras; sin saltos de borde',
        },
        'resultados': results,
        'coiron': coiron,
        'transicion': trans,
        'notas': [
            'No se generan tf_coiron/tf_transicion como suelo tileable; archivos previos quedaron en _descartados/tf_v1_rechazado_claude_20261123.',
            'Brillo calibrado por luminancia p50 respecto a referencia de camino y topes de saturación por material.',
        ],
    }
    out_json = DOCS / 'COMPUERTAS_TAREA_F_v2.json'
    out_json.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
    print('WROTE', out_json)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
""", encoding='utf-8')
print('ok')
