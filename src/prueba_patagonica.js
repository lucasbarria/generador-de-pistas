// Identidad patagónica: descarga pública de las tres pistas de prueba para Assetto Corsa (28/12/2026).
// Son archivos YA exportados y probados: no usa ni cambia el proyecto abierto, la generación ni los exportadores.
// GitHub no admite archivos de más de 100 MB: cada ZIP está en trozos en la rama `descargas-identidad-patagonica` (fijada por commit).
// Se comprueba el SHA-256 de cada trozo y se unen en orden: el ZIP que se guarda es idéntico al original o no se guarda.
// La página liviana identidad-patagonica/index.html usa una copia de este archivo (tests/prueba_patagonica.test.js exige que sean iguales).
'use strict';
(function (G) {
  const COMMIT = 'fe640496b94e91f967b5c69c0228c890bc6d8fa4';
  const BASE = 'https://raw.githubusercontent.com/lucasbarria/generador-de-pistas/' + COMMIT + '/';
  const PAGINA = 'https://lucasbarria.github.io/generador-de-pistas/identidad-patagonica/';
  const TODAS = 'identidad_patagonica_tres_pistas.zip';
  const PISTAS = [
    {"letra": "A", "nombre": "Camino rural de Tierra del Fuego", "id": "zz_pat_a", "piso": "Tierra y ripio", "desc": "Huella entre estancias en el centro de la isla: lomas suaves, coirón, alambrado y montañas al fondo.", "largo": "1,39 km", "archivo": "A_camino_rural_AC.zip", "bytes": 136352848, "sha256": "2727aaf564d866578baf8ca95837aef8b0367a840b1926fe98c85b5c990b4436", "crc32": 4053414697, "partes": [["A/parte_1.bin", 47185920, "b43d7c92d758def80a9d71b61f4376751dc90b7f763dfe1c7266fb840a71e289"], ["A/parte_2.bin", 47185920, "8386df826753414004d80f1a720e5179413f07f8e82f33a36860106ddec7d941"], ["A/parte_3.bin", 41981008, "f49f7f851f75c1c2a6a213dd600d75e76751cecffe9b7dda072a233545551ce7"]]},
    {"letra": "B", "nombre": "Barro — RP107", "id": "zz_pat_b", "piso": "Barro con huellas y agua", "desc": "Vega entre cerros junto a la ruta provincial 107: barro oscuro, huellas hondas y charcos.", "largo": "1,39 km", "archivo": "B_barro_AC.zip", "bytes": 169501994, "sha256": "089dedee1c89def07a0655980915b63e10f38082155bebe5c8fb0bf311dde97c", "crc32": 3797239982, "partes": [["B/parte_1.bin", 47185920, "0ec6a8567d8363bb8a8b5f91621469fc898a9f64ba2a7cfe58a6748e2a75dd9d"], ["B/parte_2.bin", 47185920, "b1bd24e8d4855df05f1edd625046358a9fd46cc1e6b8cfc497f4cbfc936cf607"], ["B/parte_3.bin", 47185920, "f5d4e4db361fa74fd9178f42d0548b2bc9cdc9ddbf8e1ad66294cfffde759fb2"], ["B/parte_4.bin", 27944234, "c14046dcd3d09d7ea835e8bb1e269123a11588efdc57473b037957a1433ecbec"]]},
    {"letra": "C", "nombre": "Ripio — Río Grande", "id": "zz_pat_c", "piso": "Ripio", "desc": "Estepa abierta cerca de Río Grande: canto rodado firme al medio y suelto en los bordes.", "largo": "1,39 km", "archivo": "C_ripio_AC.zip", "bytes": 134686896, "sha256": "743f3568e713251f7e8d6412c180bc20e8396c9e2e00a9ab1f33bb19b851b60c", "crc32": 601384301, "partes": [["C/parte_1.bin", 47185920, "dabd971e02c1d33cdf9657fca985af598f853d40be633ad941e1b6cb0e206765"], ["C/parte_2.bin", 47185920, "7c4f44418c3acabe75d9f261f8090adb4c17fe1172ad6309c7b2e80c3a70d11d"], ["C/parte_3.bin", 40315056, "d02ddf91ad21a7d5bd41c9964d8918345fd921f9ea0b41c2360a256539ec37e2"]]},
  ];
  const mb = n => Math.round(n / 1e6) + ' MB';
  const hex = b => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');
  const espera = ms => new Promise(r => setTimeout(r, ms));

  // un trozo: hasta 3 intentos; devuelve el Blob sólo si el tamaño y el SHA-256 coinciden
  async function trozo([ruta, bytes, sha], avance, senal, traer) {
    let ultimo = null;
    for (let k = 0; k < 3; k++) {
      if (k) await espera(1500 * k);
      try {
        const r = await traer(BASE + ruta, { signal: senal, cache: 'no-store' }); if (!r.ok) throw new Error('el servidor respondió ' + r.status);
        const T = []; let n = 0; const L = r.body.getReader();
        for (;;) { const { done, value } = await L.read(); if (done) break; T.push(value); n += value.length; avance(n); }
        const b = new Blob(T); if (b.size !== bytes) throw new Error('llegó incompleto');
        if (hex(await G.crypto.subtle.digest('SHA-256', await b.arrayBuffer())) !== sha) throw new Error('no coincide con el original');
        return b;
      } catch (e) { if (senal && senal.aborted) throw e; ultimo = e; avance(0); }
    }
    throw ultimo;
  }
  async function bajar(p, avance, senal, traer) {
    const B = []; let hecho = 0;
    for (const t of p.partes) { B.push(await trozo(t, n => avance(hecho + n), senal, traer || ((u, o) => G.fetch(u, o)))); hecho += t[1]; }
    return new Blob(B, { type: 'application/zip' });
  }
  // ZIP sin comprimir con los tres ZIP originales adentro, sin tocarlos
  function juntar(ent) {
    const te = new TextEncoder(), P = [], C = []; let pos = 0;
    for (const { nombre, blob, crc32 } of ent) { const nm = te.encode(nombre);
      const cab = (firma, extra) => { const h = new DataView(new ArrayBuffer(extra ? 46 : 30)); let o = 0; const u2 = v => { h.setUint16(o, v, true); o += 2; }, u4 = v => { h.setUint32(o, v, true); o += 4; };
        u4(firma); if (extra) u2(20); u2(20); u2(0x800); u2(0); u2(0); u2(0x5D9C); u4(crc32); u4(blob.size); u4(blob.size); u2(nm.length); u2(0); if (extra) { u2(0); u2(0); u2(0); u4(0); u4(pos); } return h.buffer; };
      const l = cab(0x04034b50, false); C.push(cab(0x02014b50, true), nm); P.push(l, nm, blob); pos += 30 + nm.length + blob.size; }
    const tam = C.reduce((s, x) => s + x.byteLength, 0), f = new DataView(new ArrayBuffer(22)); f.setUint32(0, 0x06054b50, true); f.setUint16(8, ent.length, true); f.setUint16(10, ent.length, true); f.setUint32(12, tam, true); f.setUint32(16, pos, true);
    return new Blob([...P, ...C, f.buffer], { type: 'application/zip' });
  }
  const API = { COMMIT, BASE, PAGINA, TODAS, PISTAS, mb, bajar, juntar };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
  G.PRUEBA_PATAGONICA = API;
  if (typeof document === 'undefined') return;

  const CSS = `#m9 #m9pat{margin-top:8px;padding-top:6px;padding-bottom:8px}#m9 #m9pat>summary{color:#ffd200;font-weight:600}#m9 #m9pat #patSeccion{padding:0;border:0}#m9 #m9pat #patSeccion>h2{display:none}
#m9 .m9top{position:relative}#m9patIr{position:absolute;top:8px;right:14px;height:26px;padding:0 9px;border:1px solid #ffd200;border-radius:6px;background:none;color:#ffd200;font:600 12.5px system-ui,sans-serif;cursor:pointer}@media(max-width:800px){#m9 #m9patIr{position:static;width:100%;height:auto;min-height:44px;margin:0 0 8px}}body.m9-3d #m9 #m9patIr{display:none}
.patT{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(230px,100%),1fr));gap:12px;margin:10px 0}
.patC{border:1px solid rgba(140,150,160,.35);border-radius:8px;overflow:hidden;display:flex;flex-direction:column}
.patC img{width:100%;height:auto;aspect-ratio:16/9;object-fit:cover;display:block;background:#8d8567}
.patC>div{padding:10px 12px;display:flex;flex-direction:column;gap:6px;flex:1}.patC h3{margin:0;font-size:15px}.patC p{margin:0;font-size:13px;line-height:1.4;flex:1}
.patD{font-size:12.5px;opacity:.85}.patC button,.patJ button{width:100%;min-height:42px;cursor:pointer}
.patE{font-size:12.5px;min-height:1.3em;overflow-wrap:anywhere}.patE[data-e=mal]{color:#ff8a8a;font-weight:600}`;
  function guardar(blob, nombre) { const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = nombre; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 120000); }
  let ocupado = false;
  function montar(caja, imagenes) {
    if (!caja || caja.dataset.listo) return; caja.dataset.listo = '1';
    if (!document.getElementById('patCss')) { const s = document.createElement('style'); s.id = 'patCss'; s.textContent = CSS; document.head.appendChild(s); }
    const total = PISTAS.reduce((s, p) => s + p.bytes, 0);
    caja.innerHTML = '<div class="patT">' + PISTAS.map(p => `<article class="patC"><img src="${imagenes}${p.letra}.webp" alt="${p.nombre}, captura en Assetto Corsa" loading="lazy" width="960" height="525"><div><h3>${p.nombre}</h3><p>${p.desc}</p><div class="patD">${p.largo} · ${p.piso} · ${mb(p.bytes)}</div><button type="button" class="b" data-pat="${p.letra}">Descargar ZIP</button><div class="patE" role="status" data-est="${p.letra}"></div></div></article>`).join('') +
      `</div><div class="patJ"><button type="button" class="b" data-pat="todas">Descargar las tres juntas (${mb(total)})</button><div class="patE" role="status" data-est="todas"></div></div>`;
    caja.addEventListener('click', async ev => {
      const b = ev.target.closest('button[data-pat]'); if (!b) return; const id = b.dataset.pat, E = caja.querySelector(`[data-est="${id}"]`), di = (t, e) => { E.textContent = t; E.dataset.e = e || ''; };
      if (ocupado) return di('Esperá a que termine la descarga en curso.');
      if (!(G.crypto && G.crypto.subtle)) return di('Este navegador no puede comprobar el archivo. Abrí ' + PAGINA + ' en Chrome, Edge o Firefox actualizado.', 'mal');
      ocupado = true; b.disabled = true; const L = id === 'todas' ? PISTAS : PISTAS.filter(p => p.letra === id), tot = L.reduce((s, p) => s + p.bytes, 0);
      try { const R = []; let hecho = 0;
        for (const p of L) { R.push(await bajar(p, n => di(`Descargando… ${Math.floor((hecho + n) / tot * 100)} % de ${mb(tot)}. No cierres esta página.`))); hecho += p.bytes; }
        if (id === 'todas') guardar(juntar(L.map((p, i) => ({ nombre: p.archivo, blob: R[i], crc32: p.crc32 }))), TODAS); else guardar(R[0], L[0].archivo);
        di('Descarga completa y comprobada: ' + (id === 'todas' ? 'trae los tres ZIP originales adentro.' : 'es idéntica al original.'), 'ok');
      } catch (e) { console.warn('prueba patagónica', e); di('No se pudo descargar (' + (e && e.message || 'sin conexión') + '). No se guardó nada: probá de nuevo.', 'mal'); }
      ocupado = false; b.disabled = false;
    });
  }
  API.montar = montar;
  const iniciar = () => { const c = document.getElementById('patTarjetas'); if (c) montar(c, c.dataset.imagenes == null ? PAGINA : c.dataset.imagenes);
    const ir = document.getElementById('m9patIr'), d = document.getElementById('m9pat'); if (ir && d) ir.addEventListener('click', () => { d.open = true; d.scrollIntoView({ block: 'start' }); }); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})(typeof window !== 'undefined' ? window : globalThis);
