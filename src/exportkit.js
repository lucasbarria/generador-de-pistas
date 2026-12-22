// ---------- Kit de exportación: ZIP streaming (con ZIP64) y huella del resultado ----------
// Módulo puro (sin DOM): build.py lo incrusta antes de app.js; los tests lo cargan con require().
// Formato: para archivos < 4 GB el ZIP es idéntico byte a byte al escritor anterior (versión 20,
// sin campos extra). Solo si un tamaño u offset no entra en 32 bits se agregan los registros ZIP64
// (APPNOTE 4.5.3 / 4.3.14-15), que leen 7-Zip, el Explorador de Windows y Python.
const EXPORTKIT = (() => {
  const U32 = 0xffffffff, U16 = 0xffff;
  const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c >>> 0; } return t; })();
  // crc en estado "abierto" (sin invertir), para poder ir acumulando por trozos
  function crcUpdate(crc, u8) { let c = crc >>> 0; for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xff] ^ (c >>> 8); return c >>> 0; }
  function crc32(u8) { return (crcUpdate(U32, u8) ^ U32) >>> 0; }
  // SHA-256 incremental (FIPS 180-4) por trozos. crypto.subtle.digest pide el archivo ENTERO en un ArrayBuffer: con el KN5
  // de un tramo largo (475–732 MB a 3–5 km) eso era otra copia completa en la memoria de la pestaña. Mismo resultado.
  const SHA_K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  function createSha256() {
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const W = new Uint32Array(64), blk = new Uint8Array(64); let bl = 0, total = 0;
    const block = (b, o) => {
      for (let i = 0; i < 16; i++) { const j = o + 4 * i; W[i] = (b[j] << 24) | (b[j + 1] << 16) | (b[j + 2] << 8) | b[j + 3]; }
      for (let i = 16; i < 64; i++) { const x = W[i - 15], y = W[i - 2]; W[i] = (((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)) + W[i - 16] + (((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10)) + W[i - 7]; }
      let a = H[0], bb = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + SHA_K[i] + W[i]) | 0;
        const t2 = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & bb) ^ (a & c) ^ (bb & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
      }
      H[0] += a; H[1] += bb; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    };
    return {
      update(u8) {
        let i = 0; const n = u8.length; total += n;
        if (bl) { while (bl < 64 && i < n) blk[bl++] = u8[i++]; if (bl < 64) return this; block(blk, 0); bl = 0; }
        for (; i + 64 <= n; i += 64) block(u8, i);
        while (i < n) blk[bl++] = u8[i++];
        return this;
      },
      hex() {
        const bits = total * 8, pad = new Uint8Array(((bl < 56) ? 56 - bl : 120 - bl) + 8); pad[0] = 0x80;
        const dv = new DataView(pad.buffer); dv.setUint32(pad.length - 8, Math.floor(bits / 4294967296)); dv.setUint32(pad.length - 4, bits >>> 0);
        this.update(pad);
        return [...H].map(x => x.toString(16).padStart(8, '0')).join('');
      },
    };
  }
  // Blob → SHA-256 en hex leyendo de a `slice` bytes (nunca el archivo entero en memoria).
  async function sha256Blob(blob, slice) {
    const S = slice || 8 * 1024 * 1024, h = createSha256();
    for (let i = 0; i < blob.size; i += S) h.update(new Uint8Array(await blob.slice(i, Math.min(blob.size, i + S)).arrayBuffer()));
    return h.hex();
  }
  const isBlob = (x) => typeof Blob !== 'undefined' && x instanceof Blob;
  const SLICE = 8 * 1024 * 1024, SPILL = 32 * 1024 * 1024;

  class ZipStreamWriter {
    // opts.zip64Threshold: solo para tests (forzar ZIP64 con archivos chicos). Por defecto 0xFFFFFFFF.
    constructor(opts) {
      this.entries = []; this.offset = 0; this.closed = false; this.writer = null; this.handle = null; this.streamed = false; this.parts = [];
      // Sin guardado a disco el ZIP se arma en memoria: cada `spillBytes` lo escrito pasa a un Blob (el navegador lo guarda fuera de
      // la memoria de JS y lo puede llevar a disco) y se sueltan los trozos. Mismo contenido, solo cambia dónde vive.
      this.spilled = []; this.partsBytes = 0; this.spillBytes = (opts && opts.spillBytes) || SPILL; this.result = null;
      this.initialized = false; this.onProgress = null; this.zip64 = false;
      this.limit = (opts && opts.zip64Threshold) || U32;
      this.checkAbort = (opts && opts.checkAbort) || ZipStreamWriter.defaultAbortCheck || null;
      this.crcTable = CRC_TABLE;
      this.clock = (opts && opts.clock) || null; // reloj por etapa (createStageClock): solo mide
    }
    tick(k, t0) { if (this.clock) this.clock.since(k, t0); }
    now() { return this.clock ? this.clock.now() : 0; }
    static crcTable() { return CRC_TABLE; }
    crc32(u8, crc) { return crc === undefined ? crc32(u8) : ((crcUpdate(crc, u8) ^ U32) >>> 0); }
    abortIfNeeded() { const r = this.checkAbort ? this.checkAbort() : null; if (r) throw new Error(typeof r === 'string' ? r : 'Exportación cancelada'); }
    async init(fileHandle) {
      if (this.initialized) return;
      this.handle = fileHandle || null;
      if (this.handle && this.handle.createWritable) { this.writer = await this.handle.createWritable(); this.streamed = true; }
      else { this.writer = null; this.streamed = false; this.parts = []; this.spilled = []; this.partsBytes = 0; }
      this.initialized = true;
    }
    async write(u8) {
      if (this.closed) throw new Error('ZIP ya cerrado');
      const t0 = this.now();
      const chunk = u8 instanceof Uint8Array ? u8 : new Uint8Array(u8);
      if (this.streamed) await this.writer.write(chunk);
      else { this.parts.push(chunk); this.partsBytes += chunk.length; if (this.partsBytes >= this.spillBytes) this.spill(); }
      this.offset += chunk.length;
      if (this.clock) this.clock.since('[func] ZIP escritura (disco/memoria)', t0, 0);
    }
    spill() { if (this.parts.length && typeof Blob !== 'undefined') { this.spilled.push(new Blob(this.parts)); this.parts = []; this.partsBytes = 0; } }
    dosDateTime(d = new Date()) {
      const year = Math.max(1980, d.getFullYear());
      const dosTime = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((Math.floor(d.getSeconds() / 2)) & 31);
      const dosDate = (((year - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
      return { dosTime, dosDate };
    }
    u16(v) { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, v & U16, true); return b; }
    u32(v) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v >>> 0, true); return b; }
    big(n) { return n >= this.limit; }
    async writeEntry(name, data, opts) {
      this.abortIfNeeded();
      const enc = new TextEncoder();
      const nameBytes = enc.encode(name.replace(/\\/g, '/'));
      const { dosTime, dosDate } = this.dosDateTime(opts && opts.mtime);
      const wantDeflate = !(opts && opts.compression === 'STORE');
      let src = data, crc, uncompressed, method = 0, comp = null, blobStore = null, compChunks = null;
      if (typeof src === 'string') src = enc.encode(src);
      const tE = this.now(), kind = wantDeflate ? 'DEFLATE' : 'STORE';
      const blobCrc = async (b) => { let c = U32; for (let i = 0; i < b.size; i += SLICE) { this.abortIfNeeded(); c = crcUpdate(c, new Uint8Array(await b.slice(i, Math.min(b.size, i + SLICE)).arrayBuffer())); } return (c ^ U32) >>> 0; };
      if (isBlob(src) && wantDeflate && src.size > 0 && typeof CompressionStream !== 'undefined' && typeof TransformStream !== 'undefined' && src.stream) {
        // Blob grande comprimido (OBJ fuente): CRC y deflate en streaming; solo se retiene la salida comprimida.
        // La salida comprimida se guarda hasta saber su tamaño (va en el encabezado, antes de los datos): cada `spillBytes`
        // pasa a un Blob (fuera de la memoria de JS) en vez de quedar entera en trozos sueltos (el KN5: ~la mitad de su tamaño).
        uncompressed = src.size; let c = U32, clen = 0, reader = null, cur = [], pend = 0; const out = [];
        try {
          const tap = new TransformStream({ transform(chunk, ctl) { c = crcUpdate(c, chunk); ctl.enqueue(chunk); } });
          reader = src.stream().pipeThrough(tap).pipeThrough(new CompressionStream('deflate-raw')).getReader();
          for (;;) { const r = await reader.read(); if (r.done) break; cur.push(r.value); clen += r.value.length; pend += r.value.length; if (pend >= this.spillBytes && typeof Blob !== 'undefined') { out.push(new Blob(cur)); cur = []; pend = 0; } if (this.checkAbort && this.checkAbort()) { try { await reader.cancel(); } catch (_) { } this.abortIfNeeded(); } }
          crc = (c ^ U32) >>> 0; for (const x of cur) out.push(x); cur = null;
          if (clen < uncompressed) { compChunks = out; method = 8; } else blobStore = src;
        } catch (e) {
          if (this.checkAbort && this.checkAbort()) throw e;
          blobStore = src; method = 0; crc = await blobCrc(src);
        }
        if (compChunks) comp = { length: clen };
      } else if (isBlob(src) && !wantDeflate) {
        // Blob guardado sin comprimir (el .kn5): CRC en una pasada por trozos y copia en otra;
        // nunca se materializa el archivo completo en un único ArrayBuffer.
        const tC = this.now(); blobStore = src; uncompressed = src.size; crc = await blobCrc(src); if (this.clock) this.clock.since('[func] ZIP crc32 (Blob STORE, p. ej. el KN5)', tC);
      } else {
        if (isBlob(src)) src = new Uint8Array(await src.arrayBuffer());
        if (src instanceof ArrayBuffer) src = new Uint8Array(src);
        if (!(src instanceof Uint8Array)) src = new Uint8Array(src);
        const tC = this.now(); crc = crc32(src); uncompressed = src.length; comp = src; if (this.clock) this.clock.since('[func] ZIP crc32 (en memoria)', tC);
        if (wantDeflate && uncompressed > 0 && typeof CompressionStream !== 'undefined') {
          const tD = this.now();
          try {
            const cs = new CompressionStream('deflate-raw');
            const ab = await new Response(new Blob([src]).stream().pipeThrough(cs)).arrayBuffer();
            const deflated = new Uint8Array(ab);
            if (deflated.length < src.length) { comp = deflated; method = 8; }
          } catch (_) { comp = src; method = 0; }
          if (this.clock) this.clock.since('[func] ZIP deflate (en memoria)', tD);
        }
      }
      const compressed = blobStore ? uncompressed : comp.length;
      const localOffset = this.offset;
      const flags = 0x0800; // UTF-8
      const z64 = this.big(uncompressed) || this.big(compressed);
      const extraLen = z64 ? 20 : 0;
      const hdr = new Uint8Array(30 + nameBytes.length + extraLen);
      const dv = new DataView(hdr.buffer);
      dv.setUint32(0, 0x04034b50, true); dv.setUint16(4, z64 ? 45 : 20, true); dv.setUint16(6, flags, true); dv.setUint16(8, method, true);
      dv.setUint16(10, dosTime, true); dv.setUint16(12, dosDate, true); dv.setUint32(14, crc >>> 0, true);
      dv.setUint32(18, z64 ? U32 : compressed >>> 0, true); dv.setUint32(22, z64 ? U32 : uncompressed >>> 0, true);
      dv.setUint16(26, nameBytes.length, true); dv.setUint16(28, extraLen, true);
      hdr.set(nameBytes, 30);
      if (z64) { const p = 30 + nameBytes.length; dv.setUint16(p, 0x0001, true); dv.setUint16(p + 2, 16, true); dv.setBigUint64(p + 4, BigInt(uncompressed), true); dv.setBigUint64(p + 12, BigInt(compressed), true); this.zip64 = true; }
      await this.write(hdr);
      const CH = 4 * 1024 * 1024;
      const total = compressed;
      const progress = (end) => { if (this.onProgress) try { this.onProgress({ name, bytes: end, total, entries: this.entries.length + 1 }); } catch (_) { } };
      if (compChunks) {
        let done = 0;
        for (let k = 0; k < compChunks.length; k++) {
          const x = compChunks[k]; compChunks[k] = null;
          if (isBlob(x)) { for (let i = 0; i < x.size; i += CH) { this.abortIfNeeded(); await this.write(new Uint8Array(await x.slice(i, Math.min(x.size, i + CH)).arrayBuffer())); } done += x.size; }
          else { this.abortIfNeeded(); await this.write(x); done += x.length; }
          progress(done);
        }
      } else {
        for (let i = 0; i < total; i += CH) {
          this.abortIfNeeded();
          const end = Math.min(total, i + CH);
          await this.write(blobStore ? new Uint8Array(await blobStore.slice(i, end).arrayBuffer()) : comp.subarray(i, end));
          progress(end);
        }
      }
      this.entries.push({ nameBytes, crc, compressed, uncompressed, method, dosTime, dosDate, flags, localOffset });
      if (this.clock) this.clock.since(`[func] ZIP entrada ${kind} (crc+comprimir+escribir)`, tE);
      if (this.onProgress) try { this.onProgress({ name, bytes: total, total, entries: this.entries.length, done: true }); } catch (_) { }
      src = null; comp = null; blobStore = null; compChunks = null;
    }
    async close() {
      if (this.closed) return this.finalizeResult();
      const centralStart = this.offset;
      for (const e of this.entries) {
        const xs = []; // campos ZIP64 en el orden de la norma: sin comprimir, comprimido, offset
        if (this.big(e.uncompressed)) xs.push(e.uncompressed);
        if (this.big(e.compressed)) xs.push(e.compressed);
        if (this.big(e.localOffset)) xs.push(e.localOffset);
        const extraLen = xs.length ? 4 + 8 * xs.length : 0;
        const hdr = new Uint8Array(46 + e.nameBytes.length + extraLen);
        const dv = new DataView(hdr.buffer);
        const ver = xs.length ? 45 : 20;
        dv.setUint32(0, 0x02014b50, true); dv.setUint16(4, ver, true); dv.setUint16(6, ver, true); dv.setUint16(8, e.flags, true);
        dv.setUint16(10, e.method, true); dv.setUint16(12, e.dosTime, true); dv.setUint16(14, e.dosDate, true);
        dv.setUint32(16, e.crc >>> 0, true);
        dv.setUint32(20, this.big(e.compressed) ? U32 : e.compressed >>> 0, true); dv.setUint32(24, this.big(e.uncompressed) ? U32 : e.uncompressed >>> 0, true);
        dv.setUint16(28, e.nameBytes.length, true); dv.setUint16(30, extraLen, true); dv.setUint16(32, 0, true);
        dv.setUint16(34, 0, true); dv.setUint16(36, 0, true); dv.setUint32(38, 0, true); dv.setUint32(42, this.big(e.localOffset) ? U32 : e.localOffset >>> 0, true);
        hdr.set(e.nameBytes, 46);
        if (xs.length) { const p = 46 + e.nameBytes.length; dv.setUint16(p, 0x0001, true); dv.setUint16(p + 2, 8 * xs.length, true); xs.forEach((v, k) => dv.setBigUint64(p + 4 + 8 * k, BigInt(v), true)); this.zip64 = true; }
        await this.write(hdr);
      }
      const centralSize = this.offset - centralStart, n = this.entries.length;
      const z64 = this.zip64 || n >= U16 || this.big(centralSize) || this.big(centralStart);
      if (z64) {
        const recOff = this.offset;
        const rec = new Uint8Array(56), rv = new DataView(rec.buffer);
        rv.setUint32(0, 0x06064b50, true); rv.setBigUint64(4, 44n, true); rv.setUint16(12, 45, true); rv.setUint16(14, 45, true);
        rv.setUint32(16, 0, true); rv.setUint32(20, 0, true); rv.setBigUint64(24, BigInt(n), true); rv.setBigUint64(32, BigInt(n), true);
        rv.setBigUint64(40, BigInt(centralSize), true); rv.setBigUint64(48, BigInt(centralStart), true);
        await this.write(rec);
        const loc = new Uint8Array(20), lv = new DataView(loc.buffer);
        lv.setUint32(0, 0x07064b50, true); lv.setUint32(4, 0, true); lv.setBigUint64(8, BigInt(recOff), true); lv.setUint32(16, 1, true);
        await this.write(loc);
        this.zip64 = true;
      }
      const eocd = new Uint8Array(22);
      const dv = new DataView(eocd.buffer);
      dv.setUint32(0, 0x06054b50, true); dv.setUint16(4, 0, true); dv.setUint16(6, 0, true);
      dv.setUint16(8, z64 && n >= U16 ? U16 : n, true); dv.setUint16(10, z64 && n >= U16 ? U16 : n, true);
      dv.setUint32(12, z64 && this.big(centralSize) ? U32 : centralSize >>> 0, true); dv.setUint32(16, z64 && this.big(centralStart) ? U32 : centralStart >>> 0, true); dv.setUint16(20, 0, true);
      await this.write(eocd);
      if (this.streamed && this.writer) { await this.writer.close(); this.writer = null; }
      this.closed = true;
      return this.finalizeResult();
    }
    async abort() {
      if (this.closed) return;
      try { if (this.streamed && this.writer && this.writer.abort) await this.writer.abort(); } catch (_) { }
      try { if (this.streamed && this.writer && this.writer.close) await this.writer.close(); } catch (_) { }
      this.writer = null; this.parts = []; this.spilled = []; this.partsBytes = 0; this.closed = true;
    }
    finalizeResult() {
      if (this.streamed) return { streamed: true, size: this.offset, handle: this.handle, zip64: this.zip64 };
      if (this.result) return this.result;
      const blob = new Blob(this.spilled.concat(this.parts), { type: 'application/zip' });
      this.parts = []; this.spilled = []; this.partsBytes = 0; // el Blob ya tiene todo: no retener una segunda copia (EXPORT.last guarda el writer)
      this.result = { streamed: false, size: blob.size, blob, zip64: this.zip64 };
      return this.result;
    }
  }

  // Huella estructural barata de las mallas exportables. Sirve para saber si un checkpoint KN5
  // corresponde todavía al resultado actual: el editor agrega/quita mallas (objetos, ganado,
  // caminos laterales) sin regenerar, así que no alcanza con comparar el nombre de la pista.
  // Recorre TODO lo que buildKN5 escribe por malla: nombre, material, flags (lod, physOnly), cada
  // vértice (0,1 mm), cada UV, cada índice de cara; más los puntos de salida y una clave externa
  // (texturas/materiales, la arma app.js). Dos hashes FNV-1a independientes de 32 bits.
  // Costo lineal: ~1 s para 12 M vértices; se calcula solo al crear y al reutilizar un checkpoint.
  function meshSignature(meshes, extra) {
    let h = 0x811c9dc5 >>> 0, g = 0x9e3779b9 >>> 0, nv = 0, nf = 0;
    const mix = (x) => { x >>>= 0; h = Math.imul(h ^ x, 0x01000193) >>> 0; g = Math.imul(g ^ x, 0x85ebca6b) >>> 0; g ^= g >>> 13; };
    const mixStr = (s) => { s = String(s == null ? '' : s); for (let i = 0; i < s.length; i++) mix(s.charCodeAt(i)); mix(0); };
    // sin `| 0`: con q = 1e4 un entero de 32 bits desbordaría desde ~214 km del origen
    const mixNum = (x, q) => { const r = Math.round((+x || 0) * q); mix(r % 4294967296); mix(Math.floor(r / 4294967296)); };
    for (const m of meshes || []) {
      const v = m.v || [], f = m.f || [], uv = m.uv || [];
      mixStr(m.name); mixStr(m.mat); mix(v.length); mix(f.length); mix(uv.length); nv += v.length; nf += f.length;
      mix(m.physOnly ? 1 : 0); mixNum(m.lod ? m.lod[0] : 0, 100); mixNum(m.lod ? m.lod[1] : 0, 100);
      for (let i = 0; i < v.length; i++) { const p = v[i]; mixNum(p[0], 1e4); mixNum(p[1], 1e4); mixNum(p[2], 1e4); }
      for (let i = 0; i < uv.length; i++) { const t = uv[i]; if (t) { mixNum(t[0], 1e5); mixNum(t[1], 1e5); } else mix(0xffffffff); }
      for (let i = 0; i < f.length; i++) { const t = f[i]; mix(t[0]); mix(t[1]); mix(t[2]); }
    }
    if (extra && extra.spawnList) for (const s of extra.spawnList) { mixStr(s[0]); for (const k of [1, 2]) for (const x of (s[k] || [])) mixNum(x, 1e4); }
    if (extra && extra.key != null) mixStr(extra.key);
    return { meshes: (meshes || []).length, vertices: nv, faces: nf, hash: h.toString(16).padStart(8, '0') + g.toString(16).padStart(8, '0') };
  }
  const sameSignature = (a, b) => !!a && !!b && a.meshes === b.meshes && a.vertices === b.vertices && a.faces === b.faces && a.hash === b.hash;

  // Reloj por etapa de la exportación (solo mide: no cambia el resultado). add() acumula ms y cantidad por clave;
  // las claves con «/» son sub-etapas (su tiempo ya está incluido en la etapa padre). report() ordena por tiempo.
  function createStageClock(now) {
    const clk = now || (() => (typeof performance !== 'undefined' ? performance : Date).now());
    const t0 = clk(), st = new Map();
    return {
      now: clk,
      add(k, ms, n) { const e = st.get(k) || { ms: 0, n: 0 }; e.ms += ms; e.n += (n == null ? 1 : n); st.set(k, e); },
      since(k, t, n) { this.add(k, clk() - t, n); },
      report() { const total = clk() - t0; return { totalMs: Math.round(total), stages: [...st].map(([k, e]) => ({ etapa: k, ms: Math.round(e.ms), n: e.n, pct: total > 0 ? Math.round(1000 * e.ms / total) / 10 : 0 })).sort((a, b) => b.ms - a.ms) }; },
      text() { const r = this.report(); return [`Tiempos de exportación por etapa (total ${(r.totalMs / 1000).toFixed(1)} s; las sub-etapas «a/b» ya están dentro de «a»):`].concat(r.stages.map(s => `  ${s.etapa.padEnd(30)} ${(s.ms / 1000).toFixed(2).padStart(8)} s ${String(s.pct).padStart(5)} %  ×${s.n}`)).join('\n'); },
    };
  }

  // Memoria de GENERAR (REN-05, 14/12/2026; docs/auditorias/FASE3_RENDIMIENTO_ESCALABILIDAD.md §6). La pestaña tiene un tope
  // de memoria de JS (performance.memory.jsHeapSizeLimit, solo Chrome; ~4 GB en una PC de 64 bits). Estimación del pico de JS de
  // generar + exportar según el largo: base + MB por km. Medido en la nube (Chrome, tope 4 308 MB): 1 km → pico 1 821 MB al
  // exportar (296 MB quedan después de generar); 5 km → 1 245 MB después de generar y 2 466 MB de pico al generar; la exportación
  // de 5 km no se pudo medir (la máquina de 8 GB se quedó sin RAM): ~3 000 MB es una ESTIMACIÓN. Con eso:
  //  · antes de generar: 'aviso' si el pico estimado pasa el 80 % del tope (se avisa en el log, no se baja nada);
  //  · entre etapas: 'corte' si lo usado pasa el 92 % del tope (se corta con un mensaje claro en vez de colgar la pestaña).
  // 15/12 (PC, zverif09–11): performance.memory.usedJSHeapSize INCLUYE los ArrayBuffer y puede pasar el «tope»: la de 8 km llegó al
  // 104 % del tope y terminó bien; la de 20 km se colgó recién arriba de ~120 %. Con 92 %/97 % se cortaba la de 8 km (zverif11):
  // el corte pasa a 115 % sostenido 3 s (o 125 % enseguida). El aviso previo sigue en 80 % del tope.
  const MEM_GEN = { baseMB: 1500, mbPorKm: 300, aviso: 0.8, corte: 1.15 };
  function memoriaGenerar(o = {}) {
    const km = Math.max(0, +o.km || 0), lim = +o.limiteMB, us = o.usadoMB == null ? null : +o.usadoMB;
    const estimadoMB = Math.round(MEM_GEN.baseMB + MEM_GEN.mbPorKm * km);
    if (!(lim > 0)) return { nivel: 'sin_dato', estimadoMB, kmMax: null, texto: '' };
    const kmMax = Math.max(0, Math.floor((MEM_GEN.aviso * lim - MEM_GEN.baseMB) / MEM_GEN.mbPorKm * 10) / 10);
    const gb = mb => (mb / 1024).toFixed(1).replace('.', ',');
    if (us != null && isFinite(us) && us > MEM_GEN.corte * lim)
      return { nivel: 'corte', estimadoMB, kmMax, texto: o.fase === 'exportar'
        ? `La pestaña se está quedando sin memoria (${gb(us)} de ${gb(lim)} GB): se cortó la exportación para que no se cuelgue. Con este navegador entran unos ${String(kmMax).replace('.', ',')} km por tramo: dividilo en dos, generá y exportá cada parte (o cerrá otras pestañas y recargá la página antes de generar).`
        : `La pestaña se está quedando sin memoria (${gb(us)} de ${gb(lim)} GB): se cortó la generación para que no se cuelgue. Con este navegador entran unos ${String(kmMax).replace('.', ',')} km por tramo: acortalo o dividilo en dos y volvé a generar.` };
    if (estimadoMB > MEM_GEN.aviso * lim)
      return { nivel: 'aviso', estimadoMB, kmMax, texto: `Tramo de ${String(Math.round(km * 10) / 10).replace('.', ',')} km: generar y exportar necesitan unos ${gb(estimadoMB)} GB de memoria y esta pestaña tiene ${gb(lim)} GB. Puede quedarse sin memoria; con este navegador entran unos ${String(kmMax).replace('.', ',')} km. Si se corta, dividilo en dos tramos.` };
    return { nivel: 'ok', estimadoMB, kmMax, texto: '' };
  }

  // FASE3 §9: el corte, listo para tirar. null = sigue; si no, un Error con el texto de memoriaGenerar, la etapa en la que se cortó
  // y memCorte = true (generar lo deja pasar por los try/catch de las etapas opcionales: horizonte, objetos, agua…).
  function cortePorMemoria(o, etapa) {
    const r = memoriaGenerar(o); if (r.nivel !== 'corte') return null;
    const e = new Error(r.texto + (etapa ? ` (etapa: ${etapa})` : '')); e.memCorte = true; e.etapa = etapa || ''; return e;
  }

  // Dentro de una etapa se mira muy seguido y lo «usado» incluye basura que el próximo GC libera: una pasada sola arriba del 92 %
  // no alcanza para cortar. vigiaMemoria() corta si sigue arriba del corte durante `ms` (1,5 s, varias pasadas: lo vivo de verdad
  // no baja) o enseguida si pasa `duro` (97 %: ya no hay margen para esperar). Devuelve una función (m, etapa, ahoraMs) → Error | null.
  function vigiaMemoria(o = {}) {
    const ms = o.ms != null ? +o.ms : 3000, duro = o.duro != null ? +o.duro : 1.25; let desde = null;
    return (m, etapa, ahora) => {
      const e = cortePorMemoria(m, etapa); if (!e) { desde = null; return null; }
      if (+m.usadoMB > duro * +m.limiteMB) return e;
      if (desde == null) { desde = ahora; return null; }
      return ahora - desde >= ms ? e : null;
    };
  }

  // REABRIR-40KM (22/12/2026): el ahogo. V8 no deja pasar el heap de su tope: con lo vivo pegado al tope, «usado» (heap + ArrayBuffer) puede
  // quedar DEBAJO del corte de arriba (pocos ArrayBuffer) mientras cada pedido de memoria cuesta una recolección entera (segundos): la
  // pestaña no se cae ni avanza. vigiaAhogo() pide un bloque de 8 MB como prueba (normal: unos ms), como mucho cada 5 s y solo con lo usado
  // arriba del 85 % del tope; si `veces` pruebas seguidas tardan más de `lentaMs`, corta. Una sola lenta (una recolección que tocó
  // justo) no corta. No reemplaza ni sube los cortes de vigiaMemoria. sonda: la prueba (para los tests); devuelve los ms.
  const SONDA_AHOGO = () => { const t = performance.now(), b = new Array(1e6).fill(0.5); return b[7] ? performance.now() - t : 0; };
  function vigiaAhogo(o = {}) {
    const lentaMs = o.lentaMs != null ? +o.lentaMs : 700, veces = o.veces || 4, desde = o.desde != null ? +o.desde : 0.85, sonda = o.sonda || SONDA_AHOGO; let ult = -Infinity, seguidas = 0;
    return (m, etapa, ahora) => {
      if (!(+m.limiteMB > 0) || !(+m.usadoMB > desde * +m.limiteMB)) { seguidas = 0; return null; }
      if (ahora - ult < (seguidas ? 250 : 5000)) return null; ult = ahora;
      const ms = sonda(); if (!(ms > lentaMs)) { seguidas = 0; return null; } ult += ms;
      if (++seguidas < veces) return null;
      const gb = mb => (mb / 1024).toFixed(1).replace('.', ','), e = new Error(`La pestaña se quedó sin memoria libre (${gb(m.usadoMB)} de ${gb(m.limiteMB)} GB) y casi no avanza: se cortó la generación para que no se cuelgue. Guardá el proyecto, recargá la página y volvé a generar; si se repite, acortá el tramo o dividilo en dos.` + (etapa ? ` (etapa: ${etapa})` : ''));
      e.memCorte = true; e.ahogo = true; e.etapa = etapa || ''; return e; };
  }

  // FASE3 §10 (15/12/2026): memoria de EXPORTAR. En la PC (Chrome, tope 4 396 MB) la exportación de 20 km llegó a 5,3 GB y la
  // pestaña quedó colgada con el recolector de basura al límite; la de 8 km llegó a 4,3–4,6 GB. Antes de exportar se estima el
  // pico como lo que ya está usado (la geometría generada sigue viva) más lo que agrega exportar: MEM_EXP = lo que sube lo VIVO
  // (GC forzado) durante la exportación de perf3_2km en la nube (+310–325 MB sobre 790 MB: paquete RBR y checkpoint del KN5),
  // repartido en base + MB por km (extrapolación lineal, ESTIMACIÓN; ver la sección §10 del documento). Se avisa si el pico
  // estimado pasa el corte (92 %). Durante la exportación el corte es el mismo de generar (vigiaMemoria con fase 'exportar':
  // 92 % sostenido 1,5 s o 97 % enseguida), con la etapa en el mensaje. performance.memory incluye los ArrayBuffer (texturas,
  // Blobs leídos): el control es conservador.
  const MEM_EXP = { baseMB: 150, mbPorKm: 160, aviso: 1.05 };
  function memoriaExportar(o = {}) {
    const km = Math.max(0, +o.km || 0), lim = +o.limiteMB, us = +o.usadoMB;
    const extraMB = Math.round(MEM_EXP.baseMB + MEM_EXP.mbPorKm * km);
    if (!(lim > 0) || !isFinite(us)) return { nivel: 'sin_dato', estimadoMB: null, extraMB, texto: '' };
    const estimadoMB = Math.round(us + extraMB), gb = mb => (mb / 1024).toFixed(1).replace('.', ',');
    if (estimadoMB > MEM_EXP.aviso * lim)
      return { nivel: 'aviso', estimadoMB, extraMB, texto: `Exportar este tramo (${String(Math.round(km * 10) / 10).replace('.', ',')} km) necesitaría unos ${gb(estimadoMB)} GB de memoria (ya hay ${gb(us)} GB en uso con lo generado) y esta pestaña tiene ${gb(lim)} GB: puede quedarse sin memoria. Si se corta, dividí el tramo en dos y exportá cada parte.` };
    return { nivel: 'ok', estimadoMB, extraMB, texto: '' };
  }

  return { ZipStreamWriter, crc32, meshSignature, sameSignature, createStageClock, createSha256, sha256Blob, memoriaGenerar, cortePorMemoria, vigiaMemoria, vigiaAhogo, MEM_GEN, memoriaExportar, MEM_EXP };
})();
const ZipStreamWriter = EXPORTKIT.ZipStreamWriter;
if (typeof module !== 'undefined') module.exports = EXPORTKIT;
