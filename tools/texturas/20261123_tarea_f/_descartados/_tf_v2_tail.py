

def gate_report(arr: np.ndarray, png_path: Path, seed: int) -> dict:
    save_png(arr, png_path)
    g2 = c.analizar_costuras(png_path)
    g1 = c.detectar_rectangulo_oscuro(png_path)
    rep_r = rep.analizar_imagen(png_path, side=256, periodo_tile=None, seed=seed)
    a = np.asarray(Image.open(png_path).convert('RGB'), dtype=np.float32) / 255.0
    red = (a[..., 0] > 0.32) & (a[..., 0] > a[..., 1] * 1.35) & (a[..., 0] > a[..., 2] * 1.25)
    blue = (a[..., 2] > a[..., 0] * 1.18) & (a[..., 2] > a[..., 1] * 1.10) & (a[..., 2] > 0.35)
    artifact = {
        'red_frac': round(float(red.mean()), 6),
        'blue_frac': round(float(blue.mean()), 6),
        'pass': bool(red.mean() < 0.001 and blue.mean() < 0.03),
    }
    g1_pass = g1['resultado'] == 'PASS' and artifact['pass']
    return {
        'G2_costuras': {'pass': g2['resultado'] == 'PASS', 'razones': g2['razones'], 'metricas': seam_metrics(a)},
        'G1_objetos': {'pass': g1_pass, 'candidatos': g1['candidatos'], 'artifact': artifact},
        'G0_repeticion': {'pass': rep_r['pasa'], 'razones': rep_r['razones'], 'autocorrelacion': rep_r['autocorrelacion_2d'], 'parches': rep_r['parches_desplazados']},
        'color': color_stats(a),
        'pasa': bool(g2['resultado'] == 'PASS' and g1_pass and rep_r['pasa']),
    }


def contact_with_origin(key: str, arr: np.ndarray, origin_path: Path, out_path: Path) -> None:
    n = 384
    tile = Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)).resize((n, n), Image.Resampling.LANCZOS)
    mosaic = np.tile(np.clip(arr, 0, 1), (3, 3, 1))
    mosaic = Image.fromarray((mosaic * 255 + 0.5).astype(np.uint8)).resize((n, n), Image.Resampling.LANCZOS)
    origin = ImageOps.fit(Image.open(origin_path).convert('RGB'), (n, n), method=Image.Resampling.LANCZOS)
    sheet = Image.new('RGB', (n * 3, n + 34), (245, 245, 245))
    draw = ImageDraw.Draw(sheet)
    f = font(16)
    fs = font(13)
    labels = [f'{key} tileable', 'mosaico 3x3', f'origen: {origin_path.name}']
    for i, (pim, lab) in enumerate(zip([tile, mosaic, origin], labels)):
        sheet.paste(pim, (i * n, 34))
        draw.text((i * n + 8, 8), lab, fill=(10, 10, 10), font=f if i < 2 else fs)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path, quality=92)


def make_mask_assets() -> dict:
    n = LADO
    x = np.linspace(0, 1, n, dtype=np.float32)[None, :]
    y = np.linspace(0, 1, n, dtype=np.float32)[:, None]

    def pnoise(seed):
        out = np.zeros((n, n), dtype=np.float32)
        for k in range(1, 7):
            ph = seed * k * 0.17
            out += (1.0 / k) * np.sin(2 * np.pi * k * x + ph) * np.cos(2 * np.pi * (k * 0.73) * y - ph * 0.6)
            out += (0.7 / k) * np.sin(2 * np.pi * k * (x + y * 0.7) + ph * 1.3)
        out -= out.min()
        out /= max(out.max() - out.min(), 1e-6)
        return out

    n1, n2 = pnoise(11), pnoise(29)
    profiles = {
        'mask_camino_cordon': 0.18,
        'mask_cordon_cuneta': 0.34,
        'mask_cuneta_pasto': 0.72,
    }
    paths = {}
    for name, center in profiles.items():
        boundary = center + (n1 - 0.5) * 0.10 + (n2 - 0.5) * 0.04
        m = np.clip((x - boundary) / 0.10 + 0.5, 0, 1).astype(np.float32)
        pth = OUT / f'{name}_1k.png'
        save_png(np.repeat(m[..., None], 3, axis=2), pth)
        paths[name] = str(pth)
    return paths


def write_transition_doc(mask_paths: dict, road_ref_stats: dict) -> str:
    doc = DOCS / 'TRANSICION_MEZCLA_RUIDO.md'
    lines = [
        '# Transición cuneta/pasto — máscara de mezcla con ruido (v2)',
        '',
        '## Por qué no hay textura de corte',
        'La revisión Claude rechazó `tf_transicion` v1 por corte vertical duro ripio|pasto. La transición no debe ser una textura con borde recto; debe resolverse en el material como mezcla entre texturas tileables usando una máscara con ruido.',
        '',
        '## Assets de máscara generados',
    ]
    for k, v in mask_paths.items():
        lines.append(f'- `{k}`: `{v}` (1K, gris, bordes ruidosos; usar con U=ClampToEdge, V tileable)')
    lines += [
        '',
        '## Aplicación sugerida',
        '1. Usar `tf_cordon_ripio`, `tf_cuneta_fondo`, `tf_cuneta_pared`, `tf_pasto_ralo` como albedos base tileables.',
        '2. Mezclar por máscara: `mix(A,B,mask)` donde mask proviene de `mask_*.png` o ruido procedural equivalente.',
        '3. La coordenada U (transversal) en ClampToEdge; V (longitudinal) puede tilear; estirar máscara en V según largo.',
        '4. Añadir ruido de alta frecuencia sobre la máscara: `mask = saturate(mask + (noise-0.5)*0.18)`.',
        '5. No usar borde recto ni textura con franja pintada.',
        '',
        '## Calibración',
        f'- Referencia camino: `{ROAD_REF}`',
        f'- Stats referencia: `{json.dumps(road_ref_stats, ensure_ascii=False)}`',
        '- TF v2 calibradas por p50 de luminancia con topes por tipo; ver `COMPUERTAS_TAREA_F_v2.json`.',
        '',
        '## Estado',
        'No se entrega textura de transición con corte; se entrega procedimiento y máscaras de mezcla.',
    ]
    doc.write_text('\n'.join(lines), encoding='utf-8')
    return str(doc)
