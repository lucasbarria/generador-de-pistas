// ---------- M6-F: exportación por injerto y verificación ----------
// Módulo puro (navegador: window.M6EXPORTAR; Node: require). Usa KN5LECTOR, KN5ESCRITOR, M6PROYECTO y M6EDICION.
//
// exportar(proy, modelo, opts) → { archivos: [{ ruta, bytes }], informe }
//   - El KN5 nuevo se arma sobre el modelo leído del original SIN modificarlo (nodos clonados por prototipo):
//     objetos sin cambios → bytes originales (KN5ESCRITOR copia vértices e índices tal cual);
//     objetos editados → solo esos se recodifican (geometría recalculada, material o nombre nuevo).
//   - Nombre de pista NUEVO: nunca el del original (se rechaza). Nada se escribe a disco acá: el llamador decide dónde.
//   - surfaces.ini: se reescribe sobre el TEXTO original (las líneas no editadas quedan iguales) + KEY nuevas al final.
//   - models.ini: el original con FILE= apuntando al KN5 nuevo, o uno mínimo.
//   - ext_config.ini y Lua: NO se incluyen salvo opts.incluirExtConfig / opts.incluirScripts (quedan desactivados).
//   - verificar(): relee el KN5 exportado y controla referencias de textura, materiales, KEY físicas contra surfaces.ini,
//     objetos no tocados idénticos en bytes, materiales no tocados iguales y puntos AC. La compuerta Python
//     (tools/kn5_preflight.py) se corre en los tests sobre el mismo resultado.
(function (G) {
  'use strict';
  const req = n => (typeof require === 'function' ? require(n) : null);
  const L = G.KN5LECTOR || req('./kn5_lector.js'), E = G.KN5ESCRITOR || req('./kn5_escritor.js');
  const P = G.M6PROYECTO || req('./m6_proyecto.js'), ED = G.M6EDICION || req('./m6_edicion.js');
  const enc = new TextEncoder(), dec = new TextDecoder('utf-8');

  class ExportError extends Error { constructor(codigo, msg) { super(msg); this.name = 'ExportError'; this.codigo = codigo; } }

  function nombreValido(nombre, proy) {
    const n = String(nombre || '').trim();
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(n)) throw new ExportError('NOMBRE', 'El nombre de la pista nueva tiene que tener de 1 a 64 letras, números, _ o - (sin espacios).');
    const orig = [proy.origen.nombrePista].concat((proy.origen.kn5 || []).map(k => String(k.ruta).split('/').pop().replace(/\.kn5$/i, ''))).filter(Boolean).map(s => s.toLowerCase());
    if (orig.includes(n.toLowerCase())) throw new ExportError('NOMBRE', `«${n}» es el nombre de la pista original: elegí otro para no sobrescribirla.`);
    return n;
  }

  // ---------- armado del modelo exportado ----------
  function construirModelo(proy, modelo, opts) {
    const o = opts || {}, porId = new Map(proy.objetos.map(ob => [ob.id, ob]));
    const almacen = P.almacen(proy), avisos = [];
    const texturas = modelo.texturas.slice(), materiales = modelo.materiales.slice();
    const idxMat = new Map(materiales.map((m, i) => [m.nombre, i]));
    const texNombres = new Set(texturas.map(t => t.nombre));
    const usarRecurso = nombre => {
      if (texNombres.has(nombre)) return;
      const r = proy.recursos.find(x => x.tipo === 'textura' && x.nombre === nombre); if (!r) return;
      const datos = almacen.get(r.sha256); if (!datos) throw new ExportError('RECURSO', `Falta el archivo de la textura agregada «${nombre}» (sha256 ${r.sha256.slice(0, 12)}…)`);
      texturas.push({ nombre, activa: 1, datos }); texNombres.add(nombre);
    };
    // materiales derivados (solo los que se usan), al final: los índices de los originales no cambian
    const usados = new Set(proy.objetos.filter(ob => !ob.overrides.eliminado && ob.overrides.material).map(ob => ob.overrides.material));
    for (const d of proy.materialesNuevos) {
      if (!usados.has(d.nombre)) continue;
      const b = modelo.materiales.find(m => m.nombre === d.base); if (!b) throw new ExportError('MATERIAL', `El material base «${d.base}» no está en el KN5`);
      const maps = b.maps.map(mp => d.mapas[mp.nombre] ? { nombre: mp.nombre, slot: mp.slot, textura: d.mapas[mp.nombre] } : mp);
      for (const [k, t] of Object.entries(d.mapas)) if (!maps.some(mp => mp.nombre === k)) maps.push({ nombre: k, slot: Math.max(-1, ...b.maps.map(mp => mp.slot)) + 1, textura: t });
      for (const mp of maps) usarRecurso(mp.textura);
      idxMat.set(d.nombre, materiales.length); materiales.push({ nombre: d.nombre, shader: b.shader, blend: b.blend, alphaTest: b.alphaTest, depth: b.depth, props: b.props, maps });
    }
    const editados = [];
    const clonar = n => {
      const c = Object.create(n);
      if (n.clase === 1) { c.hijos = []; for (const h of n.hijos) { const x = clonar(h); if (x) c.hijos.push(x); } return c; }
      const ob = porId.get(n.id); if (!ob) return c;
      const v = ob.overrides; if (v.eliminado) { editados.push({ id: ob.id, cambio: 'eliminado' }); return null; }
      const cambios = [];
      if (v.material != null) { const i = idxMat.get(v.material); if (i == null) throw new ExportError('MATERIAL', `«${ob.nombre}»: material «${v.material}» inexistente`); if (i !== n.material) { c.material = i; cambios.push('material'); } }
      if (v.nombre != null && v.nombre !== n.nombre) { c.nombre = v.nombre; cambios.push('nombre'); }
      if (v.geometria && v.geometria.length) { const g = ED.geometriaEditada(proy, modelo, ob); c.geometria = { pos: g.pos, nor: g.nor, uv: g.uv, tan: g.tan, idx: g.idx, pesos: g.pesos, huesos: g.huesos }; cambios.push('geometria'); }
      if (cambios.length) editados.push({ id: ob.id, cambio: cambios.join('+') });
      return c;
    };
    const raiz = clonar(modelo.raiz);
    const M2 = Object.create(modelo); M2.texturas = texturas; M2.materiales = materiales; M2.raiz = raiz;
    return { M2, editados, avisos };
  }

  // ---------- surfaces.ini ----------
  function surfacesIni(proy) {
    const S = proy.superficies, lista = S.lista || [];
    if (!S.texto && !lista.length) return null;
    const porKey = new Map(lista.map(s => [s.key, s]));
    let out = [];
    if (S.texto) {
      const lineas = S.texto.split(/\r?\n/), eol = /\r\n/.test(S.texto) ? '\r\n' : '\n';
      let sec = null, vistas = new Set();
      const cerrar = () => { if (sec && sec.editado) for (const [k, v] of Object.entries(sec.claves)) if (!vistas.has(k)) out.push(`${k}=${v}`); };
      for (const l of lineas) {
        const m = /^\s*\[([^\]]+)\]\s*$/.exec(l);
        if (m) { cerrar(); const s = lista.find(x => x.seccion.toUpperCase() === m[1].trim().toUpperCase() && !x.nuevo); sec = s && s.editado ? s : null; vistas = new Set(); out.push(l); continue; }
        const kv = /^(\s*)([^=;]+?)(\s*=\s*)([^;]*?)(\s*(;.*)?)$/.exec(l);
        if (sec && kv) { const K = kv[2].trim().toUpperCase(); vistas.add(K); if (K in sec.claves && K !== 'KEY') { out.push(`${kv[1]}${kv[2]}${kv[3]}${sec.claves[K]}${kv[5] || ''}`); continue; } }
        out.push(l);
      }
      cerrar();
      const nuevas = lista.filter(s => s.nuevo);
      if (nuevas.length) { while (out.length && out[out.length - 1] === '') out.pop(); for (const s of nuevas) out.push('', `; M6: copia de ${s.desde || '?'} con cambios`, `[${s.seccion}]`, `KEY=${s.key}`, ...Object.entries(s.claves).filter(([k]) => k !== 'KEY').map(([k, v]) => `${k}=${v}`)); out.push(''); }
      return out.join(eol);
    }
    for (const s of lista) out.push(`[${s.seccion}]`, `KEY=${s.key}`, ...Object.entries(s.claves).filter(([k]) => k !== 'KEY').map(([k, v]) => `${k}=${v}`), '');
    return out.join('\n');
  }
  // texto de la carpeta original (lo que el importador leyó) por ruta
  function archivoCarpeta(carpetaArchivos, ruta) { const e = (carpetaArchivos || []).find(a => L.rutaSegura(a.ruta) === ruta); return e || null; }
  const bytesDe = e => e.bytes || enc.encode(e.texto || '');

  // ---------- exportación ----------
  // opts: { nombre (obligatorio), carpeta: [{ ruta, bytes|texto }] (archivos originales: para models.ini, texturas externas,
  //         ai, ext_config…), incluirExtConfig, incluirScripts, embeberTexturasExternas, prefijo (carpeta del ZIP; def. nombre) }
  function exportar(proy, modelo, opts) {
    const o = opts || {}, nombre = nombreValido(o.nombre, proy), base = o.prefijo === '' ? '' : (o.prefijo || nombre) + '/';
    if (!modelo || !modelo.fuente) throw new ExportError('KN5', 'Falta el KN5 original cargado (el proyecto lo referencia por sha256)');
    if (proy.origen.kn5[0] && proy.origen.kn5[0].sha256 && proy.origen.kn5[0].sha256 !== P.sha256(modelo.fuente)) throw new ExportError('KN5', 'El KN5 cargado no es el mismo que el del proyecto (sha256 distinto)');
    const t0 = Date.now(), avisos = [], archivos = [];
    const { M2, editados } = construirModelo(proy, modelo, o);
    // texturas externas usadas: copiar o embeber
    const carpetaProy = proy.origen.carpeta, ext = [];
    for (const m of M2.materiales) for (const mp of m.maps) if (!M2.texturas.some(t => t.nombre === mp.textura) && !ext.some(x => x.nombre === mp.textura)) {
      const t = proy.texturas.find(x => x.nombre === mp.textura && x.estado === 'externa');
      const e = t && t.ruta ? archivoCarpeta(o.carpeta, t.ruta) : null;
      ext.push({ nombre: mp.textura, ruta: t && t.ruta, archivo: e });
    }
    for (const x of ext) {
      if (!x.archivo) { avisos.push(`Textura «${x.nombre}» faltante: el KN5 exportado tiene una referencia rota`); continue; }
      if (o.embeberTexturasExternas) M2.texturas.push({ nombre: x.nombre, activa: 1, datos: bytesDe(x.archivo) });
      else { archivos.push({ ruta: base + x.ruta, bytes: bytesDe(x.archivo) }); avisos.push(`Textura externa «${x.nombre}» copiada junto al KN5 (que AC la cargue desde la carpeta no está verificado; usá embeberTexturasExternas)`); }
    }
    const kn5 = E.escribir(M2, { signal: o.signal });
    archivos.unshift({ ruta: `${base}${nombre}.kn5`, bytes: kn5 });
    // surfaces.ini
    const sIni = surfacesIni(proy);
    if (sIni != null) archivos.push({ ruta: `${base}data/surfaces.ini`, bytes: enc.encode(sIni) });
    else if (proy.objetos.some(ob => ob.superficie)) avisos.push('Hay mallas físicas pero no hay surfaces.ini: AC usará las superficies que tenga por defecto (no verificado)');
    // models.ini
    const kn5Orig = String(proy.origen.kn5[0].ruta).split('/').pop();
    const mods = carpetaProy ? carpetaProy.models : [];
    if (mods.length) for (const m of mods) {
      const e = archivoCarpeta(o.carpeta, m.ruta); if (!e) { avisos.push(`${m.ruta}: no está entre los archivos aportados; no se copia`); continue; }
      const t = e.texto != null ? e.texto : dec.decode(e.bytes);
      const re = new RegExp(`^(\\s*FILE\\s*=\\s*)(.*?)${kn5Orig.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s*)$`, 'gmi');
      archivos.push({ ruta: base + m.ruta, bytes: enc.encode(t.replace(re, `$1$2${nombre}.kn5$3`)) });
    } else archivos.push({ ruta: `${base}models.ini`, bytes: enc.encode(`[MODEL_0]\nFILE=${nombre}.kn5\nPOSITION=0,0,0\nROTATION=0,0,0\n`) });
    // ext_config, Lua, IA, otros datos
    if (carpetaProy) {
      for (const x of carpetaProy.extConfig) { if (o.incluirExtConfig) { const e = archivoCarpeta(o.carpeta, x.ruta); if (e) archivos.push({ ruta: base + x.ruta, bytes: bytesDe(e) }); } else avisos.push(`${x.ruta}: no incluido (configuración CSP desactivada hasta que la actives)`); }
      for (const x of carpetaProy.lua) { if (o.incluirScripts) { const e = archivoCarpeta(o.carpeta, x.ruta); if (e) archivos.push({ ruta: base + x.ruta, bytes: bytesDe(e) }); } else avisos.push(`${x.ruta}: script Lua no incluido (desactivado)`); }
      for (const x of carpetaProy.ai) { const e = archivoCarpeta(o.carpeta, x.ruta); if (e) archivos.push({ ruta: base + x.ruta, bytes: bytesDe(e) }); }
    }
    const verificacion = verificar(kn5, { modelo, proy, surfacesTexto: sIni, archivos, base });
    const informe = { nombre, kn5: `${base}${nombre}.kn5`, bytes: kn5.length, editados, avisos, verificacion, ok: verificacion.ok, ms: Date.now() - t0 };
    return { archivos, informe };
  }

  // ---------- verificación estática (equivalente JS de lo esencial del preflight + comparación antes/después) ----------
  function verificar(kn5, ctx) {
    const c = ctx || {}, bloq = [], av = [];
    let M; try { M = L.leer(kn5); } catch (e) { return { ok: false, bloqueantes: [`El KN5 exportado no se puede leer: ${e.message}`], avisos: [] }; }
    // un problema que YA tenía el KN5 original (pista de terceros: ej. mallas de más de 65 535 vértices en un mod) no
    // bloquea: se informa como aviso. Solo bloquea lo que la edición o la exportación introdujeron.
    const previos = new Set(((c.modelo && c.modelo.avisos) || []).map(a => `${a.tipo}: ${a.detalle}`));
    for (const a of M.avisos) { const t = `${a.tipo}: ${a.detalle}`; if (/faltante|índice fuera|material inválido|NaN|no múltiplo|> 65535/.test(a.tipo) && !previos.has(t)) bloq.push(t); else av.push(previos.has(t) && /faltante|índice fuera|material inválido|NaN|no múltiplo|> 65535/.test(a.tipo) ? `${t} (ya estaba en el KN5 original)` : t); }
    // texturas externas exportadas cuentan como resueltas, con aviso
    const exportadas = new Set((c.archivos || []).map(a => a.ruta.split('/').pop().toLowerCase()));
    for (let i = bloq.length - 1; i >= 0; i--) { const m = /^textura faltante: .* → (.*)$/.exec(bloq[i]); if (m && exportadas.has(m[1].split(/[\\/]/).pop().toLowerCase())) { av.push(bloq[i] + ' (archivo externo junto al KN5)'); bloq.splice(i, 1); } }
    // KEY físicas contra surfaces.ini
    if (c.surfacesTexto) {
      const keys = L.leerSurfaces(c.surfacesTexto).map(s => s.key);
      const nombresOrig = new Set(((c.modelo && c.modelo.mallas) || []).map(n => n.nombre));
      for (const n of M.mallas) { const r = L.superficieDeNombre(n.nombre, keys); if (r && !r.key && /^\d+[A-Z]/.test(n.nombre)) (nombresOrig.has(n.nombre) ? av : bloq).push(`malla física «${n.nombre}» sin KEY en surfaces.ini${nombresOrig.has(n.nombre) ? ' (ya estaba así en el KN5 original)' : ''}`); }
    }
    // comparación con el original
    let identicos = 0; const modificados = [], perdidos = [];
    if (c.modelo && c.proy) {
      const O = c.modelo, porId = new Map(M.mallas.map(n => [n.id, n])), porIdProy = new Map(c.proy.objetos.map(o => [o.id, o]));
      const crudo = (X, n) => X.fuente.subarray(n.vOff, n.iOff + n.ni * 2);
      for (const n of O.mallas) {
        const ob = porIdProy.get(n.id), est = ob ? P.estado(ob) : 'original';
        let id = n.id; if (ob && ob.overrides.nombre) id = n.id.replace(/[^/]*$/, ob.overrides.nombre);
        const z = porId.get(id);
        if (!z) { if (est !== 'eliminado') perdidos.push(n.id); continue; }
        const mismaGeo = bytesIguales(crudo(O, n), crudo(M, z)), mismoMat = (O.materiales[n.material] || {}).nombre === (M.materiales[z.material] || {}).nombre;
        if (est === 'original') { if (mismaGeo && mismoMat && z.nombre === n.nombre) identicos++; else bloq.push(`«${n.id}» no se editó pero cambió en el KN5 exportado`); }
        else modificados.push({ id: n.id, geometria: !mismaGeo, material: !mismoMat, nombre: z.nombre !== n.nombre ? z.nombre : null });
      }
      if (perdidos.length) bloq.push(`${perdidos.length} malla(s) del original no están en el exportado: ${perdidos.slice(0, 5).join(', ')}`);
      // materiales originales intactos
      const sig = m => JSON.stringify([m.nombre, m.shader, m.blend, m.alphaTest, m.depth, m.props.map(p => [p.nombre, p.a, p.b, p.c, p.d]), m.maps.map(x => [x.nombre, x.slot, x.textura])]);
      for (const m of O.materiales) { const z = M.materiales.find(x => x.nombre === m.nombre); if (!z) bloq.push(`material «${m.nombre}» perdido`); else if (sig(z) !== sig(m)) bloq.push(`material «${m.nombre}» cambió`); }
      // texturas originales idénticas
      for (const t of O.texturas) { const z = M.texturas.find(x => x.nombre === t.nombre); if (!z || !bytesIguales(L.textura(O, t), L.textura(M, z))) bloq.push(`textura «${t.nombre}» cambió o falta`); }
      // puntos AC
      const ac = X => X.nodos.filter(n => /^AC_/.test(n.nombre)).map(n => n.nombre + ':' + (n.mundo || []).slice(12, 15).map(v => v.toFixed(3)).join(',')).sort().join('|');
      if (ac(O) !== ac(M)) bloq.push('los puntos AC_* cambiaron');
    }
    return { ok: !bloq.length, bloqueantes: bloq, avisos: av, mallas: M.mallas.length, identicos, modificados };
  }
  function bytesIguales(a, b) { if (!a || !b || a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; }

  const API = { ExportError, exportar, verificar, surfacesIni, construirModelo, nombreValido };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.M6EXPORTAR = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
