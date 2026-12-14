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
  const isBlob = (x) => typeof Blob !== 'undefined' && x instanceof Blob;
  const SLICE = 8 * 1024 * 1024;

  class ZipStreamWriter {
    // opts.zip64Threshold: solo para tests (forzar ZIP64 con archivos chicos). Por defecto 0xFFFFFFFF.
    constructor(opts) {
      this.entries = []; this.offset = 0; this.closed = false; this.writer = null; this.handle = null; this.streamed = false; this.parts = [];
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
      else { this.writer = null; this.streamed = false; this.parts = []; }
      this.initialized = true;
    }
    async write(u8) {
      if (this.closed) throw new Error('ZIP ya cerrado');
      const t0 = this.now();
      const chunk = u8 instanceof Uint8Array ? u8 : new Uint8Array(u8);
      if (this.streamed) await this.writer.write(chunk);
      else this.parts.push(chunk);
      this.offset += chunk.length;
      if (this.clock) this.clock.since('[func] ZIP escritura (disco/memoria)', t0, 0);
    }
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
        uncompressed = src.size; let c = U32, clen = 0, reader = null; const out = [];
        try {
          const tap = new TransformStream({ transform(chunk, ctl) { c = crcUpdate(c, chunk); ctl.enqueue(chunk); } });
          reader = src.stream().pipeThrough(tap).pipeThrough(new CompressionStream('deflate-raw')).getReader();
          for (;;) { const r = await reader.read(); if (r.done) break; out.push(r.value); clen += r.value.length; if (this.checkAbort && this.checkAbort()) { try { await reader.cancel(); } catch (_) { } this.abortIfNeeded(); } }
          crc = (c ^ U32) >>> 0;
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
        for (let k = 0; k < compChunks.length; k++) { this.abortIfNeeded(); await this.write(compChunks[k]); done += compChunks[k].length; compChunks[k] = null; progress(done); }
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
      this.writer = null; this.parts = []; this.closed = true;
    }
    finalizeResult() {
      if (this.streamed) return { streamed: true, size: this.offset, handle: this.handle, zip64: this.zip64 };
      const blob = new Blob(this.parts, { type: 'application/zip' });
      return { streamed: false, size: blob.size, blob, zip64: this.zip64 };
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

  return { ZipStreamWriter, crc32, meshSignature, sameSignature, createStageClock };
})();
const ZipStreamWriter = EXPORTKIT.ZipStreamWriter;
if (typeof module !== 'undefined') module.exports = EXPORTKIT;
