// M3-ALT: readGeoTIFF de f58a8e5 (src/app.js), copiado tal cual para el test de PixelIsPoint (tests/altimetria_m3.test.js). No se ejecuta en la app.
function lzwDecode(src, outLen) {
  const out = new Uint8Array(outLen); let op = 0, bitPos = 0, codeLen = 9; let dict = [], prev = null;
  const reset = () => { dict = []; for (let i = 0; i < 256; i++) dict.push([i]); dict.push(null, null); codeLen = 9; };
  const read = () => { let v = 0; for (let i = 0; i < codeLen; i++) { const byte = src[(bitPos + i) >> 3]; v = (v << 1) | ((byte >> (7 - ((bitPos + i) & 7))) & 1); } bitPos += codeLen; return v; };
  reset();
  while ((bitPos + codeLen) <= src.length * 8 && op < outLen) {
    const code = read(); if (code === 257) break;
    if (code === 256) { reset(); prev = null; continue; }
    let entry = code < dict.length && dict[code] ? dict[code] : prev ? prev.concat([prev[0]]) : null; if (!entry) break;
    for (const b of entry) { if (op < outLen) out[op++] = b; }
    if (prev) dict.push(prev.concat([entry[0]]));
    prev = entry;
    if (dict.length + 1 >= (1 << codeLen) && codeLen < 12) codeLen++;
  }
  return out;
}
function tmInverse(E, N, lon0, k0, FE, FN) {
  const a = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f), ep2 = e2 / (1 - e2), x = (E - FE) / k0, y = (N - FN) / k0;
  const M = y, mu = M / (a * (1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 ** 3 / 256)), e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 * e1 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu) + (151 * e1 ** 3 / 96) * Math.sin(6 * mu);
  const C1 = ep2 * Math.cos(p1) ** 2, T1 = Math.tan(p1) ** 2, N1 = a / Math.sqrt(1 - e2 * Math.sin(p1) ** 2), R1 = a * (1 - e2) / (1 - e2 * Math.sin(p1) ** 2) ** 1.5, D = x / N1;
  const lat = p1 - (N1 * Math.tan(p1) / R1) * (D * D / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * D ** 4 / 24 + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * D ** 6 / 720);
  const lon = lon0 * D2R + (D - (1 + 2 * T1 + C1) * D ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * D ** 5 / 120) / Math.cos(p1);
  return [lat / D2R, lon / D2R];
}
function tmForward(lat, lon, lon0, k0, FE, FN) { // por iteración sobre la inversa (suficiente para muestrear)
  let E = FE + (lon - lon0) * 111320 * Math.cos(lat * D2R) * k0, Nn = FN + lat * 110574 * k0;
  for (let it = 0; it < 6; it++) { const [la, lo] = tmInverse(E, Nn, lon0, k0, FE, FN); E += (lon - lo) * 111320 * Math.cos(lat * D2R) * k0; Nn += (lat - la) * 110574 * k0; }
  return [E, Nn];
}
function crsFromEPSG(code) {
  if (!code || code === 4326 || code === 4258 || code === 5340 || code === 4190 || code === 4694 || code === 4269) return { geo: true, name: 'geográficas (lat/lon)' };
  if (code >= 5343 && code <= 5349) { const f = code - 5342; return { tm: [-72 + 3 * (f - 1), 1, f * 1e6 + 500000, 0], name: `POSGAR 2007 / Argentina faja ${f}` }; }
  if (code >= 22181 && code <= 22187) { const f = code - 22180; return { tm: [-72 + 3 * (f - 1), 1, f * 1e6 + 500000, 0], name: `POSGAR 94 / Argentina faja ${f}` }; }
  if (code >= 22171 && code <= 22177) { const f = code - 22170; return { tm: [-72 + 3 * (f - 1), 1, f * 1e6 + 500000, 0], name: `POSGAR 98 / Argentina faja ${f}` }; }
  if (code >= 32701 && code <= 32760) { const z = code - 32700; return { tm: [-183 + 6 * z, 0.9996, 500000, 10000000], name: `UTM ${z}S` }; }
  if (code >= 32601 && code <= 32660) { const z = code - 32600; return { tm: [-183 + 6 * z, 0.9996, 500000, 0], name: `UTM ${z}N` }; }
  return null;
}
async function readGeoTIFF(buf, name) {
  const v = new DataView(buf), le = v.getUint16(0) === 0x4949, u16 = o => v.getUint16(o, le), u32 = o => v.getUint32(o, le);
  if (u16(2) !== 42) throw new Error('no es un TIFF clásico (BigTIFF no soportado)');
  const ifd = u32(4), n = u16(ifd), tags = {};
  const TS = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 16: 8 };
  for (let i = 0; i < n; i++) {
    const e = ifd + 2 + i * 12, tag = u16(e), type = u16(e + 2), cnt = u32(e + 4), sz = (TS[type] || 1) * cnt, off = sz <= 4 ? e + 8 : u32(e + 8), vals = [];
    for (let k = 0; k < cnt; k++) { const o = off + k * (TS[type] || 1);
      vals.push(type === 3 ? u16(o) : type === 4 ? u32(o) : type === 12 ? v.getFloat64(o, le) : type === 11 ? v.getFloat32(o, le) : type === 2 || type === 1 || type === 7 ? v.getUint8(o) : type === 8 ? v.getInt16(o, le) : type === 9 ? v.getInt32(o, le) : type === 16 ? Number(v.getBigUint64(o, le)) : u32(o)); }
    tags[tag] = type === 2 ? String.fromCharCode(...vals).replace(/\0+$/, '') : vals;
  }
  const W = tags[256][0], H = tags[257][0], bps = (tags[258] || [8])[0], comp = (tags[259] || [1])[0], pred = (tags[317] || [1])[0], fmt = (tags[339] || [1])[0], spp = (tags[277] || [1])[0];
  const rgbMode = spp >= 3 && bps === 8; if (spp !== 1 && !rgbMode) throw new Error('el GeoTIFF tiene varias bandas: se espera una (altura) o una imagen RGB de 8 bits (ortofoto)');
  if (comp === 7) throw new Error('compresión JPEG no soportada: exportalo desde QGIS con compresión DEFLATE o LZW');
  if (![1, 5, 8, 32946].includes(comp)) throw new Error(`compresión ${comp} no soportada (usá sin compresión, LZW o Deflate)`);
  const scale = tags[33550], tie = tags[33922]; if (!scale || !tie) throw new Error('el archivo no tiene georreferencia (ModelPixelScale/ModelTiepoint)');
  const gk = tags[34735] || [], keys = {}; for (let i = 4; i + 3 < gk.length; i += 4) keys[gk[i]] = gk[i + 3];
  const epsg = keys[3072] || keys[2048] || (keys[1024] === 2 ? 4326 : 0), crs = crsFromEPSG(epsg) || (keys[1024] === 2 ? { geo: true, name: 'geográficas' } : null);
  if (!crs) throw new Error(`sistema de coordenadas EPSG ${epsg || '?'} no soportado (usá geográficas, POSGAR fajas o UTM)`);
  const nodata = tags[42113] != null ? parseFloat(tags[42113]) : -32768;
  const bpsB = bps / 8 * (rgbMode ? spp : 1), grid = rgbMode ? null : new Float32Array(W * H).fill(NaN), rgba = rgbMode ? new Uint8ClampedArray(W * H * 4) : null;
  const tiled = !!tags[322], tw = tiled ? tags[322][0] : W, th = tiled ? tags[323][0] : (tags[278] || [H])[0];
  const offs = tiled ? tags[324] : tags[273], cnts = tiled ? tags[325] : tags[279], across = Math.ceil(W / tw);
  for (let b = 0; b < offs.length; b++) {
    let raw = new Uint8Array(buf, offs[b], cnts[b]);
    const rows = tiled ? th : Math.min(th, H - b * th), need = tw * rows * bpsB;
    if (comp === 5) raw = lzwDecode(raw, need); else if (comp === 8 || comp === 32946) raw = await inflateZ(raw);
    let dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    if (pred === 3) { // predictor de punto flotante: bytes reordenados + diferencias
      const bytes = new Uint8Array(raw); for (let r = 0; r < rows; r++) { const o = r * tw * bpsB; for (let i = 1; i < tw * bpsB; i++) bytes[o + i] = (bytes[o + i] + bytes[o + i - 1]) & 255;
        const tmp = bytes.slice(o, o + tw * bpsB); for (let i = 0; i < tw; i++) for (let k = 0; k < bpsB; k++) bytes[o + i * bpsB + k] = tmp[k * tw + i]; } // queda en orden big-endian
      dv = new DataView(bytes.buffer); }
    const x0 = tiled ? (b % across) * tw : 0, y0 = tiled ? Math.floor(b / across) * th : b * th;
    if (rgbMode) { const u8 = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
      for (let r = 0; r < rows; r++) { const acc = [0, 0, 0, 0];
        for (let c = 0; c < tw; c++) { const X = x0 + c, Y = y0 + r;
          for (let s2 = 0; s2 < Math.min(spp, 4); s2++) { let val = u8[(r * tw + c) * spp + s2]; if (pred === 2) { acc[s2] = c ? (acc[s2] + val) & 255 : val; val = acc[s2]; } if (X < W && Y < H) rgba[(Y * W + X) * 4 + s2] = val; }
          if (spp === 3 && X < W && Y < H) rgba[(Y * W + X) * 4 + 3] = 255; } }
      continue; }
    for (let r = 0; r < rows; r++) { let acc = 0;
      for (let c = 0; c < tw; c++) {
        const o = (r * tw + c) * bpsB; if (o + bpsB > dv.byteLength) break;
        const lit = pred === 3 ? false : le;
        let val = fmt === 3 ? (bpsB === 4 ? dv.getFloat32(o, lit) : dv.getFloat64(o, lit)) : fmt === 2 ? (bpsB === 2 ? dv.getInt16(o, le) : bpsB === 4 ? dv.getInt32(o, le) : dv.getInt8(o)) : (bpsB === 2 ? dv.getUint16(o, le) : bpsB === 4 ? dv.getUint32(o, le) : dv.getUint8(o));
        if (pred === 2) { acc = c ? acc + val : val; if (fmt === 2 && bpsB === 2) acc = (acc << 16) >> 16; val = acc; }
        const X = x0 + c, Y = y0 + r; if (X < W && Y < H) grid[Y * W + X] = val === nodata || val < -1000 || val > 9000 ? NaN : val;
      } }
  }
  const sx = scale[0], sy = scale[1], ox = tie[3] - tie[0] * sx, oy = tie[4] + tie[1] * sy;
  const R = { name, W, H, grid, crs, epsg, sx, sy, ox, oy, rgbMode };
  if (rgbMode) { R.rgb = (lat, lon) => { const [fx, fy] = R.toPix(lat, lon), i = Math.floor(fx), j = Math.floor(fy); if (i < 0 || j < 0 || i >= W - 1 || j >= H - 1) return null; const k = (j * W + i) * 4; if (rgba[k + 3] < 128 || (rgba[k] + rgba[k + 1] + rgba[k + 2] === 0)) return null;
    const a = fx - i, b2 = fy - j, o = [0, 0, 0]; for (let c = 0; c < 3; c++) o[c] = rgba[k + c] * (1 - a) * (1 - b2) + rgba[k + 4 + c] * a * (1 - b2) + rgba[k + W * 4 + c] * (1 - a) * b2 + rgba[k + W * 4 + 4 + c] * a * b2; return o; }; }
  R.toPix = (lat, lon) => { let X, Y; if (crs.geo) { X = lon; Y = lat; } else { [X, Y] = tmForward(lat, lon, ...crs.tm); } return [(X - ox) / sx - 0.5, (oy - Y) / sy - 0.5]; };
  if (!rgbMode) R.sample = (lat, lon) => { const [fx, fy] = R.toPix(lat, lon), i = Math.floor(fx), j = Math.floor(fy); if (i < 0 || j < 0 || i >= W - 1 || j >= H - 1) return NaN; const a = fx - i, b = fy - j, g = grid;
    return g[j * W + i] * (1 - a) * (1 - b) + g[j * W + i + 1] * a * (1 - b) + g[(j + 1) * W + i] * (1 - a) * b + g[(j + 1) * W + i + 1] * a * b; };
  R.resM = crs.geo ? sx * 111320 * Math.cos((oy - H * sy / 2) * D2R) : sx;
  let mn = Infinity, mx = -Infinity, ok = 0; if (rgbMode) { R.valid = 1; return R; } for (let i = 0; i < grid.length; i += 7) if (!isNaN(grid[i])) { mn = Math.min(mn, grid[i]); mx = Math.max(mx, grid[i]); ok++; }
  R.min = mn; R.max = mx; R.valid = ok / Math.ceil(grid.length / 7);
  return R;
}
