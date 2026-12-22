// LAT-A T1 (16/12/2026): capturas Chrome de un .kn5 EXPORTADO (no de la vista previa del generador), con la misma cámara para comparar
// antes/después (p. ej. bandas sb_ «foto horneada» contra «multicapa»). Carga las mallas que están a menos de --radio m del punto de mira,
// decodifica sus DDS (DXT1/DXT5/BGRA32, con sus mipmaps) y las dibuja con three.js (assets_ui/three-r128.min.js) imitando los shaders de AC:
//   ksPerPixel*/AT/NM → txDiffuse (recorte al 0,5 en los AT, mezcla en los de blend); ksMultilayer_fresnel_nm → txDiffuse × Σ máscara·detalle
//   (UV × multR/G/B/A) × magicMult. Luz: sol fijo + ambiente con ksDiffuse/ksAmbient. Es una APROXIMACIÓN para comparar texturas entre dos
//   .kn5 iguales en todo lo demás; no reemplaza la captura en Assetto Corsa (sin sombras, sin CSP, sin niebla ni postproceso).
// Uso: node tools/texturas/visor_kn5_banda.js --kn5 a.kn5 --out a.png [--camara conduccion|baja|alta|lateral] [--pieza 0.5] [--lado 1]
//        [--radio 140] [--ancho 1280 --alto 720] [--chrome /usr/bin/google-chrome] [--ocultar '^(tuft|tree)$' (materiales que no se dibujan)]
//   La cámara sale del .kn5 (determinista): la malla de calzada rs_* cuyo centro está en la fracción --pieza del recorrido, su dirección
//   (PCA de sus vértices), y la banda del lado --lado (1 = izquierda del sentido, -1 = derecha). Dos .kn5 con la misma geometría dan la
//   misma cámara. Cámaras: conduccion, baja, lateral, alta, cerca (a ~1 m de la banda, mirando hacia abajo). --info: imprime la cámara y las mallas/materiales cargados.
'use strict';
const fs = require('fs'), path = require('path'), http = require('http'), net = require('net'), { spawn } = require('child_process');
const RAIZ = path.resolve(__dirname, '..', '..');
function args() { const o = {}, a = process.argv.slice(2); for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) o[a[i].slice(2)] = a[i + 1] != null && !a[i + 1].startsWith('--') ? a[++i] : true; return o; }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const libre = () => new Promise((res, rej) => { const s = net.createServer(); s.once('error', rej); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });

// ---------- página (corre en Chrome) ----------
const PAGINA = String.raw`<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#9fb3c8}</style>
<script src="/three.js"></script></head><body><script>
function rd(b) { let p = 0; const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), td = new TextDecoder();
  return { i32() { const v = dv.getInt32(p, true); p += 4; return v; }, u32() { const v = dv.getUint32(p, true); p += 4; return v; }, f32() { const v = dv.getFloat32(p, true); p += 4; return v; }, u8() { return b[p++]; },
    s() { const n = this.i32(), v = td.decode(b.subarray(p, p + n)); p += n; return v; }, sub(n) { const v = b.subarray(p, p + n); p += n; return v; }, skip(n) { p += n; }, get p() { return p; } }; }
function c565(c) { return [((c >> 11) & 31) * 255 / 31, ((c >> 5) & 63) * 255 / 63, (c & 31) * 255 / 31]; }
function decBloques(src, o, w, h, five) { const img = new Uint8Array(w * h * 4); const bw = Math.max(1, (w + 3) >> 2), bh = Math.max(1, (h + 3) >> 2);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) { let A = null, ab = 0, ab2 = 0;
    if (five) { const a0 = src[o], a1 = src[o + 1]; A = [a0, a1]; if (a0 > a1) for (let k = 1; k < 7; k++) A.push(((7 - k) * a0 + k * a1) / 7); else { for (let k = 1; k < 5; k++) A.push(((5 - k) * a0 + k * a1) / 5); A.push(0, 255); }
      ab = src[o + 2] | (src[o + 3] << 8) | (src[o + 4] << 16); ab2 = src[o + 5] | (src[o + 6] << 8) | (src[o + 7] << 16); o += 8; }
    const c0 = src[o] | (src[o + 1] << 8), c1 = src[o + 2] | (src[o + 3] << 8), C0 = c565(c0), C1 = c565(c1), tres = !five && c0 <= c1;
    const P = tres ? [C0, C1, C0.map((v, i) => (v + C1[i]) / 2), [0, 0, 0]] : [C0, C1, C0.map((v, i) => (2 * v + C1[i]) / 3), C0.map((v, i) => (v + 2 * C1[i]) / 3)];
    const ib = (src[o + 4] | (src[o + 5] << 8) | (src[o + 6] << 16) | (src[o + 7] << 24)) >>> 0; o += 8;
    for (let k = 0; k < 16; k++) { const x = bx * 4 + (k & 3), y = by * 4 + (k >> 2); if (x >= w || y >= h) continue; const s = (ib >>> (2 * k)) & 3, q = (y * w + x) * 4;
      img[q] = P[s][0]; img[q + 1] = P[s][1]; img[q + 2] = P[s][2]; img[q + 3] = five ? A[k < 8 ? (ab >> (3 * k)) & 7 : (ab2 >> (3 * (k - 8))) & 7] : (tres && s === 3 ? 0 : 255); } }
  return { img, o }; }
function dds(b) { const dv = new DataView(b.buffer, b.byteOffset, b.byteLength); if (dv.getUint32(0, true) !== 0x20534444) return null;
  const h = dv.getUint32(12, true), w = dv.getUint32(16, true), mips = Math.max(1, dv.getUint32(28, true)), fcc = String.fromCharCode(b[84], b[85], b[86], b[87]), bpp = dv.getUint32(88, true);
  const fmt = fcc === 'DXT1' || fcc === 'DXT5' ? fcc : bpp === 32 ? 'BGRA' : null; if (!fmt) return null; const lv = []; let o = 128, W = w, H = h;
  for (let k = 0; k < mips && o < b.length; k++) { if (fmt === 'BGRA') { const n = W * H * 4, img = new Uint8Array(n); for (let i = 0; i < n; i += 4) { img[i] = b[o + i + 2]; img[i + 1] = b[o + i + 1]; img[i + 2] = b[o + i]; img[i + 3] = b[o + i + 3]; } o += n; lv.push({ data: img, width: W, height: H }); }
    else { const r = decBloques(b, o, W, H, fmt === 'DXT5'); o = r.o; lv.push({ data: r.img, width: W, height: H }); }
    if (W === 1 && H === 1) break; W = Math.max(1, W >> 1); H = Math.max(1, H >> 1); }
  return { w, h, fmt, lv }; }
async function cargar(url, cam) {
  const b = new Uint8Array(await (await fetch(url)).arrayBuffer()), r = rd(b); r.skip(6); const ver = r.i32(); if (ver > 5) r.i32();
  const tex = new Map(); for (let n = r.i32(), i = 0; i < n; i++) { r.i32(); const nm = r.s(), len = r.i32(); tex.set(nm, r.sub(len)); }
  const mats = []; for (let n = r.i32(), i = 0; i < n; i++) { const m = { nombre: r.s(), shader: r.s(), blend: r.u8(), at: r.u8(), props: {}, tex: {} }; r.i32();
    for (let k = r.i32(), j = 0; j < k; j++) { const pn = r.s(); m.props[pn] = r.f32(); r.skip(36); } for (let k = r.i32(), j = 0; j < k; j++) { const sn = r.s(); r.i32(); m.tex[sn] = r.s(); } mats.push(m); }
  const mallas = [];
  (function nodo() { const t = r.i32(), nm = r.s(), nch = r.i32(); r.u8();
    if (t === 1) r.skip(64);
    else { const cast = r.u8(), vis = r.u8(), tr = r.u8(), nv = r.i32(), pv = r.p; r.skip(nv * 44); const ni = r.i32(), pi = r.p; r.skip(ni * 2); const mid = r.i32(); r.i32(); const lodIn = r.f32(), lodOut = r.f32(), cx = r.f32(), cy = r.f32(), cz = r.f32(), rad = r.f32(); r.u8();
      mallas.push({ nm, vis, nv, pv, ni, pi, mat: mats[mid], c: [cx, cy, cz], rad, lodOut }); }
    for (let k = 0; k < nch; k++) nodo(); })();
  return { b, tex, mats, mallas };
}
function camara(K, o) { // determinista desde la geometría: calzada rs_* en la fracción o.pieza del recorrido
  const rs = K.mallas.filter(m => /^rs_/.test(m.mat.nombre) && m.vis && m.nv > 30); if (!rs.length) throw new Error('sin calzada rs_*');
  // orden a lo largo: proyección de los centros sobre el eje principal
  const C = rs.map(m => m.c), mx = C.reduce((a, c) => [a[0] + c[0] / C.length, a[2] + c[2] / C.length], [0, 0]);
  let sxx = 0, sxz = 0, szz = 0; for (const c of C) { const x = c[0] - mx[0], z = c[2] - mx[1]; sxx += x * x; sxz += x * z; szz += z * z; }
  const ang = 0.5 * Math.atan2(2 * sxz, sxx - szz), ax = [Math.cos(ang), Math.sin(ang)], t = m => (m.c[0] - mx[0]) * ax[0] + (m.c[2] - mx[1]) * ax[1];
  rs.sort((a, b) => t(a) - t(b)); const m = rs[Math.min(rs.length - 1, Math.floor(o.pieza * rs.length))];
  const dv = new DataView(K.b.buffer), P = []; for (let i = 0; i < m.nv; i++) { const q = m.pv + i * 44; P.push([dv.getFloat32(q, true), dv.getFloat32(q + 4, true), dv.getFloat32(q + 8, true)]); }
  const c = P.reduce((a, p) => [a[0] + p[0] / P.length, a[1] + p[1] / P.length, a[2] + p[2] / P.length], [0, 0, 0]);
  let a = 0, bxz = 0, d = 0; for (const p of P) { const x = p[0] - c[0], z = p[2] - c[2]; a += x * x; bxz += x * z; d += z * z; }
  const g = 0.5 * Math.atan2(2 * bxz, a - d); let f = [Math.cos(g), 0, Math.sin(g)]; const der = [-f[2], 0, f[0]];
  // altura del suelo en el centro: el vértice de la calzada más cercano
  let y0 = c[1], best = 1e9; for (const p of P) { const e = Math.hypot(p[0] - c[0], p[2] - c[2]); if (e < best) { best = e; y0 = p[1]; } }
  const L = o.lado, V = { conduccion: { atras: 0, lat: 1.2, h: 1.15, mira: 22, mlat: 3.6, mh: 0.2 }, baja: { atras: 0, lat: 3.2, h: 0.55, mira: 9, mlat: 4.6, mh: 0.1 }, alta: { atras: 6, lat: 1.5, h: 6, mira: 14, mlat: 5, mh: -1 }, lateral: { atras: 0, lat: 0.5, h: 1.6, mira: 2.5, mlat: 6.5, mh: -0.3 }, cerca: { atras: 0, lat: 2.6, h: 0.9, mira: 1.2, mlat: 5.2, mh: -0.4 } }[o.camara] || null;
  if (!V) throw new Error('cámara desconocida ' + o.camara);
  const pos = [c[0] - f[0] * V.atras + der[0] * V.lat * L, y0 + V.h, c[2] - f[2] * V.atras + der[2] * V.lat * L], mira = [c[0] + f[0] * V.mira + der[0] * V.mlat * L, y0 + V.mh, c[2] + f[2] * V.mira + der[2] * V.mlat * L];
  return { pos, mira, centro: c, malla: m.nm };
}
const VS = 'varying vec2 vUv; varying vec3 vN; void main(){ vUv = uv; vN = normalize(normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }';
const FS_BASE = 'uniform sampler2D tD; uniform float kD, kA, aRef; uniform vec3 sol; varying vec2 vUv; varying vec3 vN;';
const FS_LUZ = 'vec3 luz(vec3 c){ float l = max(dot(normalize(vN), sol), 0.0); return c * (kA * vec3(0.62,0.66,0.72) + kD * l * vec3(1.0,0.97,0.9)); }';
function material(K, M, texDe) {
  const sol = new THREE.Vector3(0.35, 0.8, 0.45).normalize(), P = M.props, U = { tD: { value: texDe(M.tex.txDiffuse) }, kD: { value: P.ksDiffuse ?? 1 }, kA: { value: P.ksAmbient ?? 0.4 }, aRef: { value: M.at || M.shader.endsWith('AT') ? 0.5 : -1 }, sol: { value: sol } };
  let fs;
  if (/ksMultilayer/.test(M.shader)) { for (const c of ['R', 'G', 'B', 'A']) { U['t' + c] = { value: texDe(M.tex['txDetail' + c]) }; U['m' + c] = { value: P['mult' + c] ?? 1 }; } U.tM = { value: texDe(M.tex.txMask) }; U.mg = { value: P.magicMult ?? 1 };
    fs = FS_BASE + 'uniform sampler2D tM, tR, tG, tB, tA; uniform float mR, mG, mB, mA, mg;' + FS_LUZ + 'void main(){ vec4 d = texture2D(tD, vUv); vec4 m = texture2D(tM, vUv); vec4 det = texture2D(tR, vUv*mR)*m.r + texture2D(tG, vUv*mG)*m.g + texture2D(tB, vUv*mB)*m.b + texture2D(tA, vUv*mA)*m.a; gl_FragColor = vec4(luz(d.rgb * det.rgb * mg), 1.0); }'; }
  else fs = FS_BASE + FS_LUZ + 'void main(){ vec4 d = texture2D(tD, vUv); if (aRef > 0.0 && d.a < aRef) discard; gl_FragColor = vec4(luz(d.rgb), ' + (M.blend ? 'd.a' : '1.0') + '); }';
  return new THREE.ShaderMaterial({ uniforms: U, vertexShader: VS, fragmentShader: fs, transparent: !!M.blend, depthWrite: !M.blend, side: THREE.DoubleSide });
}
window.correr = async (o) => {
  const K = await cargar('/kn5', o), cam = camara(K, o), texCache = new Map(), info = { camara: cam, mallas: 0, materiales: new Set(), texturas: {} };
  const texDe = nm => { if (!nm) return null; if (texCache.has(nm)) return texCache.get(nm); const b = K.tex.get(nm), D = b && dds(b); let t;
    if (!D) { t = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, THREE.RGBAFormat); }
    else { t = new THREE.DataTexture(D.lv[0].data, D.w, D.h, THREE.RGBAFormat); if (D.lv.length > 1 && (D.lv[D.lv.length - 1].width === 1 || D.lv[D.lv.length - 1].height === 1)) { t.mipmaps = D.lv; t.minFilter = THREE.LinearMipmapLinearFilter; } else t.minFilter = THREE.LinearFilter; info.texturas[nm] = D.fmt + ' ' + D.w + 'x' + D.h; }
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.anisotropy = 8; t.flipY = false; t.needsUpdate = true; texCache.set(nm, t); return t; };
  const esc = new THREE.Scene(), dv = new DataView(K.b.buffer), matCache = new Map();
  const OC = o.ocultar ? new RegExp(o.ocultar) : null;
  for (const m of K.mallas) { if (!m.vis || !m.nv || (OC && OC.test(m.mat.nombre))) continue; const d = Math.hypot(m.c[0] - cam.pos[0], m.c[2] - cam.pos[2]) - m.rad; if (d > o.radio) continue;
    const pos = new Float32Array(m.nv * 3), nor = new Float32Array(m.nv * 3), uv = new Float32Array(m.nv * 2);
    for (let i = 0; i < m.nv; i++) { const q = m.pv + i * 44; for (let k = 0; k < 3; k++) { pos[i * 3 + k] = dv.getFloat32(q + 4 * k, true); nor[i * 3 + k] = dv.getFloat32(q + 12 + 4 * k, true); } uv[i * 2] = dv.getFloat32(q + 24, true); uv[i * 2 + 1] = dv.getFloat32(q + 28, true); }
    const idx = new Uint16Array(K.b.buffer.slice(m.pi, m.pi + m.ni * 2)), g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    let mt = matCache.get(m.mat.nombre); if (!mt) { mt = material(K, m.mat, texDe); matCache.set(m.mat.nombre, mt); }
    const me = new THREE.Mesh(g, mt); if (m.mat.blend) me.renderOrder = 1; esc.add(me); info.mallas++; info.materiales.add(m.mat.nombre + ' ' + m.mat.shader); }
  const R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); R.setSize(o.ancho, o.alto); R.setClearColor(0x9fb3c8); document.body.appendChild(R.domElement);
  const C = new THREE.PerspectiveCamera(o.fov, o.ancho / o.alto, 0.05, 2000); C.position.set(...cam.pos); C.lookAt(...cam.mira); R.render(esc, C);
  info.materiales = [...info.materiales].sort(); return info;
};
</script></body></html>`;

async function main() {
  const o = args(); if (!o.kn5 || !o.out) throw new Error('uso: --kn5 x.kn5 --out x.png');
  const kn5 = path.resolve(String(o.kn5)), three = path.join(RAIZ, 'assets_ui', 'three-r128.min.js');
  const op = { ocultar: o.ocultar ? String(o.ocultar) : null, camara: o.camara || 'conduccion', pieza: o.pieza != null ? +o.pieza : 0.5, lado: o.lado != null ? +o.lado : 1, radio: +o.radio || 140, ancho: +o.ancho || 1280, alto: +o.alto || 720, fov: +o.fov || 60 };
  const srv = http.createServer((q, s) => { if (q.url === '/') { s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); s.end(PAGINA); }
    else if (q.url === '/three.js') { s.writeHead(200, { 'content-type': 'text/javascript' }); fs.createReadStream(three).pipe(s); }
    else if (q.url === '/kn5') { s.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': fs.statSync(kn5).size }); fs.createReadStream(kn5).pipe(s); }
    else { s.writeHead(404); s.end(); } });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const port = srv.address().port, cdp = await libre();
  const perfil = fs.mkdtempSync(path.join(require('os').tmpdir(), 'visor_kn5_'));
  const ch = spawn(o.chrome || process.env.CHROME_PATH || '/usr/bin/google-chrome', [`--remote-debugging-port=${cdp}`, `--user-data-dir=${perfil}`, '--headless=new', '--no-first-run', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--window-size=${op.ancho},${op.alto}`, ...(process.getuid && process.getuid() === 0 ? ['--no-sandbox'] : []), 'about:blank'], { stdio: 'ignore' });
  const fin = c => { try { ch.kill('SIGKILL'); } catch (e) { console.error('cerrar Chrome: ' + e.message); } srv.close(); fs.rmSync(perfil, { recursive: true, force: true }); process.exit(c); };
  try {
    let ver = null; for (let k = 0; k < 40 && !ver; k++) { await sleep(500); ver = await new Promise(r => http.get(`http://127.0.0.1:${cdp}/json/version`, x => { let d = ''; x.on('data', c => d += c); x.on('end', () => r(JSON.parse(d))); }).on('error', () => r(null))); }
    if (!ver) throw new Error('Chrome no abrió el puerto CDP');
    const ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; }); let id = 0; const pend = new Map();
    ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.j(new Error(JSON.stringify(m.error))) : p.r(m.result); } };
    const send = (method, params, sessionId) => new Promise((r, j) => { const i = ++id; pend.set(i, { r, j }); ws.send(JSON.stringify(Object.assign({ id: i, method, params: params || {} }, sessionId ? { sessionId } : {}))); });
    const { targetId } = await send('Target.createTarget', { url: `http://127.0.0.1:${port}/` }), { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const S = (m, p) => send(m, p, sessionId); await S('Runtime.enable');
    for (let k = 0; k < 60; k++) { const r = await S('Runtime.evaluate', { expression: 'typeof window.correr === "function" && typeof THREE !== "undefined"', returnByValue: true }); if (r.result.value) break; await sleep(500); }
    await S('Emulation.setDeviceMetricsOverride', { width: op.ancho, height: op.alto, deviceScaleFactor: 1, mobile: false });
    const r = await S('Runtime.evaluate', { expression: `window.correr(${JSON.stringify(op)})`, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception ? r.exceptionDetails.exception.description : r.exceptionDetails.text);
    const shot = await S('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: op.ancho, height: op.alto, scale: 1 } });
    fs.writeFileSync(path.resolve(String(o.out)), Buffer.from(shot.data, 'base64'));
    const inf = r.result.value; console.log(JSON.stringify(o.info ? inf : { camara: inf.camara, mallas: inf.mallas, materiales: inf.materiales.length }));
    fin(0);
  } catch (e) { console.error('ERROR ' + (e && e.stack || e)); fin(1); }
}
if (require.main === module) main();
