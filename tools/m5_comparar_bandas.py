"""M5-I6 · Comparación de píxeles de una banda de costado (sb_*) entre dos perfiles de peso, como se ve desde el auto.

Uso: python3 tools/m5_comparar_bandas.py <zip_ref> <zip_otro> [<zip_otro2> ...] --banda sb_L_8.dds --salida <dir> [--chrome /usr/bin/google-chrome]

1) Saca la misma banda (mismo nombre = mismo tramo de 100 m y costado) de cada ZIP y la decodifica (DXT1, nivel 0) a PNG.
2) Abre UNA página de Chrome headless con three.js r128 (assets_ui/three-r128.min.js, el mismo del generador): plano de 6,4 m × 102,4 m
   con la banda, mipmaps y filtrado anisótropo al máximo que dé el navegador (en AC: el del usuario, hasta 16×), cámaras a la altura
   de los ojos del piloto (1,1 m) desde el camino: mirando adelante (como manejando), mirando la cuneta en diagonal y de arriba a 2,5 m.
3) Compara cada render con el de la referencia (solo los píxeles de la banda): diferencia media (0–255), PSNR y % de píxeles con
   diferencia > 8. Escribe resultado.json y un JPG lado a lado por cámara (recorte chico).
Es una prueba del navegador (WebGL por software en la nube), no de AC: sirve para comparar perfiles entre sí con la misma cámara.
"""
import argparse, base64, http.server, io, json, os, socketserver, subprocess, sys, tempfile, threading, time, urllib.request, zipfile

import numpy as np
from PIL import Image


def dxt1_a_rgba(b):
    w, h = int.from_bytes(b[16:20], 'little'), int.from_bytes(b[12:16], 'little')
    assert b[84:88] == b'DXT1', 'solo DXT1'
    bw, bh = (w + 3) // 4, (h + 3) // 4
    blk = np.frombuffer(b, dtype='<u2', count=bw * bh * 4, offset=128).reshape(bh, bw, 4)
    c0, c1 = blk[..., 0].astype(np.int32), blk[..., 1].astype(np.int32)
    idx = (blk[..., 2].astype(np.uint32) | (blk[..., 3].astype(np.uint32) << 16))
    def rgb(c): return np.stack([((c >> 11) & 31) * 255 // 31, ((c >> 5) & 63) * 255 // 63, (c & 31) * 255 // 31], -1)
    p0, p1 = rgb(c0), rgb(c1)
    cuatro = (c0 > c1)[..., None]
    p2 = np.where(cuatro, (2 * p0 + p1) // 3, (p0 + p1) // 2); p3 = np.where(cuatro, (p0 + 2 * p1) // 3, 0)
    pal = np.stack([p0, p1, p2, p3], 2)  # bh, bw, 4, 3
    out = np.zeros((bh, 4, bw, 4, 3), np.uint8)
    for k in range(16):
        y, x = k // 4, k % 4
        sel = (idx >> (2 * k)) & 3
        out[:, y, :, x] = np.take_along_axis(pal, sel[..., None, None].astype(np.int64).repeat(3, -1), 2)[:, :, 0]
    return out.reshape(bh * 4, bw * 4, 3)[:h, :w]


def banda(zip_path, nombre):
    z = zipfile.ZipFile(zip_path); kn5 = [n for n in z.namelist() if n.endswith('.kn5')]
    import struct
    for n in sorted(kn5, key=lambda n: -z.getinfo(n).file_size):
        b = z.read(n); p = 6; ver = struct.unpack_from('<i', b, p)[0]; p += 4
        if ver > 5: p += 4
        nt = struct.unpack_from('<i', b, p)[0]; p += 4
        for _ in range(nt):
            p += 4; L = struct.unpack_from('<i', b, p)[0]; nm = b[p + 4:p + 4 + L].decode(); p += 4 + L; sz = struct.unpack_from('<i', b, p)[0]; p += 4
            if nm == nombre: return b[p:p + sz]
            p += sz
    raise SystemExit('no está %s en %s' % (nombre, zip_path))


PAGINA = r"""<!doctype html><html><body style="margin:0"><canvas id="c" width="1280" height="720"></canvas>
<script src="three-r128.min.js"></script><script>
window.correr = async (srcs) => {
  const W = 1280, H = 720, r = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: false, preserveDrawingBuffer: true });
  r.setSize(W, H, false); const an = r.capabilities.getMaxAnisotropy();
  const cams = { adelante: [[1.6, 1.1, 2], [-0.4, 0.2, 40]], diagonal: [[1.2, 1.1, 20], [-2.5, 0, 32]], arriba: [[-1.5, 2.5, 50], [-3.2, 0, 52]] };
  const out = {};
  for (const [nombre, src] of Object.entries(srcs)) {
    const img = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = src; });
    const t = new THREE.Texture(img); t.needsUpdate = true; t.anisotropy = an; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true;
    const sc = new THREE.Scene(); sc.background = new THREE.Color(0x000000);
    // banda: u = 0 junto al camino (x = 0) hacia afuera (x = -6,4), v a lo largo (z = 0..102,4)
    const g = new THREE.PlaneGeometry(6.4, 102.4); g.rotateX(-Math.PI / 2); g.translate(-3.2, 0, 51.2);
    const uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) { const x = g.attributes.position.getX(k), z = g.attributes.position.getZ(k); uv.setXY(k, -x / 6.4, z / 102.4); }
    sc.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t })));
    out[nombre] = {};
    for (const [cn, [p, q]] of Object.entries(cams)) { const c = new THREE.PerspectiveCamera(45, W / H, 0.05, 500); c.position.set(...p); c.lookAt(...q);
      r.render(sc, c); out[nombre][cn] = r.domElement.toDataURL('image/png'); }
    t.dispose();
  }
  return { anisotropia: an, out };
};
</script></body></html>"""


# CDP mínimo con el WebSocket de Node 22 (sin dependencias): abre la página, corre correr(srcs) y guarda el resultado.
CDP = r"""
const { spawn } = require('child_process'); const fs = require('fs');
const [chrome, perfil, url, srcs, salida] = process.argv.slice(2);
const ch = spawn(chrome, ['--headless=new', '--no-sandbox', '--remote-debugging-port=0', '--user-data-dir=' + perfil, '--use-angle=swiftshader', '--enable-unsafe-swiftshader', url], { stdio: ['ignore', 'ignore', 'pipe'] });
let buf = ''; ch.stderr.on('data', async d => { buf += d; const m = /DevTools listening on (ws:\S+)/.exec(buf); if (!m || ch._ok) return; ch._ok = true;
  const port = new URL(m[1]).port; await new Promise(r => setTimeout(r, 3000));
  const lista = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json(); const pg = lista.find(t => t.type === 'page');
  const ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
  ws.addEventListener('message', ev => { const r = JSON.parse(ev.data); if (r.id !== 1) return;
    if (!r.result || r.result.exceptionDetails) { console.error(JSON.stringify(r).slice(0, 2000)); ch.kill(); process.exit(1); }
    fs.writeFileSync(salida, JSON.stringify(r.result.result.value)); ch.kill(); process.exit(0); });
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: 'correr(' + srcs + ')', awaitPromise: true, returnByValue: true } })); });
setTimeout(() => { console.error('tiempo agotado'); ch.kill(); process.exit(2); }, 600000);
"""


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('ref'); ap.add_argument('otros', nargs='+'); ap.add_argument('--banda', default='sb_L_8.dds')
    ap.add_argument('--salida', required=True); ap.add_argument('--chrome', default='/usr/bin/google-chrome'); a = ap.parse_args()
    raiz = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.makedirs(a.salida, exist_ok=True)
    tmp = tempfile.mkdtemp(prefix='m5banda_'); srcs = {}; dims = {}
    for k, z in enumerate([a.ref] + a.otros):
        b = banda(z, a.banda); rgb = dxt1_a_rgba(b); dims[os.path.basename(z)] = list(rgb.shape[:2][::-1])
        fn = 'b%d.png' % k; Image.fromarray(rgb).save(os.path.join(tmp, fn)); srcs[os.path.basename(z)] = fn
    open(os.path.join(tmp, 'index.html'), 'w').write(PAGINA)
    import shutil; shutil.copy(os.path.join(raiz, 'assets_ui', 'three-r128.min.js'), tmp)
    class H(http.server.SimpleHTTPRequestHandler):
        def __init__(s, *x, **y): super().__init__(*x, directory=tmp, **y)
        def log_message(s, *x): pass
    srv = socketserver.TCPServer(('127.0.0.1', 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start(); port = srv.server_address[1]
    perfil = tempfile.mkdtemp(prefix='m5banda_chrome_')
    js = os.path.join(tmp, 'cdp.js'); open(js, 'w').write(CDP)
    try:
        r = subprocess.run(['node', js, a.chrome, perfil, 'http://127.0.0.1:%d/index.html' % port, json.dumps(srcs), os.path.join(tmp, 'out.json')], capture_output=True, text=True, timeout=900)
        if r.returncode: raise SystemExit('Chrome: ' + r.stderr[-2000:])
        val = json.load(open(os.path.join(tmp, 'out.json')))
    finally:
        srv.shutdown()
    imgs = {z: {cn: np.asarray(Image.open(io.BytesIO(base64.b64decode(u.split(',', 1)[1]))).convert('RGB')).astype(np.int16) for cn, u in d.items()} for z, d in val['out'].items()}
    ref = os.path.basename(a.ref); res = {'banda': a.banda, 'dimensiones': dims, 'anisotropia': val['anisotropia'], 'camaras': {}}
    for cn in imgs[ref]:
        R = imgs[ref][cn]; mask = R.sum(-1) > 0; res['camaras'][cn] = {'pixeles_banda': int(mask.sum())}
        tira = [R]
        for z in imgs:
            if z == ref: continue
            O = imgs[z][cn]; m = mask | (O.sum(-1) > 0); d = np.abs(O - R)[m].astype(np.float64)
            mse = (d ** 2).mean(); res['camaras'][cn][z] = {'dif_media': round(d.mean(), 2), 'psnr_db': round(10 * np.log10(255 ** 2 / mse), 1) if mse > 0 else None,
                                                             'pct_dif_mayor_8': round(100 * (d.max(-1) > 8).mean(), 1) if d.ndim > 1 else round(100 * (d > 8).mean(), 1)}
            tira.append(O)
        ys, xs = np.nonzero(mask); cy, cx = int(np.median(ys)), int(np.median(xs)); y0, x0 = max(0, min(R.shape[0] - 300, cy - 150)), max(0, min(R.shape[1] - 480, cx - 240))
        Image.fromarray(np.concatenate([t[y0:y0 + 300, x0:x0 + 480] for t in tira], 1).astype(np.uint8)).save(os.path.join(a.salida, 'banda_%s.jpg' % cn), quality=85)  # recorte de la zona con banda: referencia | otros
    json.dump(res, open(os.path.join(a.salida, 'resultado.json'), 'w'), indent=1, ensure_ascii=False)
    print(json.dumps(res, indent=1, ensure_ascii=False))


if __name__ == '__main__':
    main()
