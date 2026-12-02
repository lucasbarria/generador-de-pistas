// Tarea G - Perfiles de render por destino (AC / RBR).
// Los valores de luz/material viven EN config/render/<destino>.json y se incrustan en el bundle
// por build.py (placeholder /*RENDER_PROFILES*/null). Este modulo no contiene ningun valor de
// ganancia, contraste, exposicion ni ks*: solo lee el perfil y aplica la diferencia del usuario.
// No llama a funciones de app.js: se autoconstruye sobre window/document y tolera correr en Node.
(function (root) {
  'use strict';

  // build.py reemplaza este placeholder por {"ac":{...},"rbr":{...}}.
  var PROFILES = /*RENDER_PROFILES*/null;

  var CLASES = ['calzada', 'banquina', 'cordon', 'cuneta', 'talud', 'pasto',
    'campo_lejano', 'objeto_madera', 'objeto_metal', 'vegetation', 'wet'];
  // Semantica de overrides: multiplicativo para ganancias/factores, aditivo para contraste/tinte/ks.
  var MULT_KEYS = ['albedoGain', 'brightness', 'saturation', 'exposure', 'tileScale', 'detailIntensity'];
  var ADD_KEYS = ['contrast', 'warmth', 'ksAmbient', 'ksDiffuse', 'ksSpecular', 'ksSpecularEXP'];
  var GLOBAL_FIELDS = ['brightness', 'contrast', 'saturation', 'warmth'];
  var CLASS_FIELDS = ['brightness', 'contrast', 'tint'];

  var state = { profiles: PROFILES || {}, destino: 'ac', overrides: {}, ui: false };

  function clone(v) { return v === undefined || v === null ? v : JSON.parse(JSON.stringify(v)); }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function clamp(hi, lo, v) { return Math.min(hi, Math.max(lo, v)); }
  // Python round (mitad al par), para que la curva JS sea byte-identica a _tmp_e2e/audit_v9.py.
  function pyRound(x) {
    var f = Math.floor(x), r = x - f;
    if (r < 0.5) return f;
    if (r > 0.5) return f + 1;
    return (f % 2 === 0) ? f : f + 1;
  }

  function normalizeDestino(destino) {
    var d = String(destino == null ? state.destino : destino).toLowerCase();
    if (d === 'ac' || d === 'assetto' || d === 'assetto_corsa' || d === 'zip' || d === 'ac_zip') return 'ac';
    if (d === 'rbr' || d === 'rally' || d === 'rbr_package' || d === 'btb') return 'rbr';
    return null;
  }
  function setActive(destino) {
    var d = normalizeDestino(destino);
    if (!d) throw new Error('Destino de render desconocido: ' + destino);
    get(d); // bloquea si no hay perfil
    state.destino = d;
    return d;
  }
  function getActive() { return state.destino; }

  function showError(message, throwIt) {
    try {
      if (typeof document !== 'undefined' && document.getElementById) {
        var el = document.getElementById('rpError');
        if (!el) {
          var panel = document.getElementById('renderProfilesPanel');
          if (panel && document.createElement) {
            el = document.createElement('div');
            el.id = 'rpError'; el.className = 'mut';
            el.style.cssText = 'color:var(--err);font-weight:600;margin-top:8px';
            panel.appendChild(el);
          }
        }
        if (el) { el.textContent = message; el.style.display = 'block'; }
      }
    } catch (e) { /* headless: el error se propaga por throw */ }
    if (throwIt !== false) throw new Error(message);
    return message;
  }

  function get(destino) {
    var d = normalizeDestino(destino);
    var p = d && state.profiles[d];
    if (!p) showError('Falta el perfil de render ' + (d || destino) +
      ' en el bundle (config/render/' + (d || '?') + '.json). Exportacion bloqueada: no se aplica ningun valor por defecto silencioso.', true);
    return p;
  }

  function setProfiles(profiles) {
    if (!profiles || typeof profiles !== 'object') throw new Error('setProfiles espera {ac, rbr}');
    state.profiles = clone(profiles);
    return state.profiles;
  }

  function setOverrides(value) {
    if (typeof value === 'string') value = JSON.parse(value);
    state.overrides = (value && typeof value === 'object') ? clone(value) : {};
    return state.overrides;
  }
  function serializeOverrides() { return clone(state.overrides); }
  function getOverrides(destino) {
    var d = normalizeDestino(destino);
    return (state.overrides[d] && typeof state.overrides[d] === 'object') ? state.overrides[d] : {};
  }
  function setOverride(destino, scope, nombre, key, value) {
    var d = normalizeDestino(destino); get(d);
    if (!state.overrides[d] || typeof state.overrides[d] !== 'object') state.overrides[d] = {};
    var section = scope === 'global' ? 'global' : 'clases';
    var bucket = scope === 'tramos' ? 'tramos' : section;
    if (!state.overrides[d][bucket] || typeof state.overrides[d][bucket] !== 'object') state.overrides[d][bucket] = {};
    var target = state.overrides[d][bucket][nombre];
    if (!target || typeof target !== 'object') target = state.overrides[d][bucket][nombre] = {};
    target[key] = value;
    return target;
  }

  function normalizeClase(clase, destino) {
    var p = get(destino), name = String(clase == null ? '' : clase);
    if (p.clases && Object.prototype.hasOwnProperty.call(p.clases, name)) return name;
    if (name === 'default' || name === '') return 'default';
    var map = Array.isArray(p.materialMap) ? p.materialMap : [];
    for (var i = 0; i < map.length; i++) {
      var m = map[i];
      if (!m || !m.match) continue;
      try { if (new RegExp(m.match, 'i').test(name)) return m.clase || 'default'; }
      catch (e) { /* patron invalido: se ignora, nunca cae a un numero oculto */ }
    }
    // El default siempre viene del perfil, nunca de una constante en este archivo.
    return p.defaultClass || 'default';
  }

  // Perfil + diferencia del usuario. `overrides` puede venir del proyecto; si se omite se usa el estado.
  function resolve(clase, overrides, destino, opts) {
    var p = get(destino), d = normalizeDestino(destino);
    var ov = overrides === undefined ? state.overrides : (overrides || {});
    opts = opts || {};
    var cls = normalizeClase(clase, d), base = clone(p.default || {});
    Object.keys(p.clases && p.clases[cls] || {}).forEach(function (k) { base[k] = clone(p.clases[cls][k]); });
    var seccion = (ov[d] || ov); // acepta {ac:{...}} y tambien {global:{...},clases:{...}}
    function apply(diff) {
      if (!diff || typeof diff !== 'object') return;
      Object.keys(diff).forEach(function (k) {
        var v = diff[k];
        if (k === 'tint' && Array.isArray(base.tint)) {
          // El slider de tinte guarda un delta escalar: calienta R, enfria B (G intacto).
          var dt = Array.isArray(v) ? v : [v, 0, -v];
          base.tint = base.tint.map(function (x, i) { return (isNum(dt[i]) ? x + dt[i] : x); });
        } else if (MULT_KEYS.indexOf(k) >= 0 && isNum(base[k]) && isNum(v)) {
          base[k] = base[k] * v;
        } else if (ADD_KEYS.indexOf(k) >= 0 && isNum(base[k]) && isNum(v)) {
          base[k] = base[k] + v;
        } else if (isNum(v) || Array.isArray(v) || typeof v === 'string' || typeof v === 'boolean') {
          base[k] = clone(v); // claves nuevas del perfil/override, sin numeros inventados
        }
      });
    }
    if (seccion && seccion.global) apply(seccion.global);
    if (seccion && seccion.clases && seccion.clases[cls]) apply(seccion.clases[cls]);
    if (opts.tramo && seccion && seccion.tramos && seccion.tramos[opts.tramo]) apply(seccion.tramos[opts.tramo]);
    if (opts.tramo && seccion && seccion.tramos && seccion.tramos[opts.tramo] && seccion.tramos[opts.tramo].clases && seccion.tramos[opts.tramo].clases[cls]) apply(seccion.tramos[opts.tramo].clases[cls]);
    // brillo de clase es un factor multiplicativo sobre la ganancia del perfil.
    if (isNum(base.brightness) && isNum(base.albedoGain)) base.albedoGain = base.albedoGain * base.brightness;
    // El tinte por clase y la calidez global se componen sobre el tinte del perfil.
    var w = isNum(base.warmth) ? base.warmth : 0;
    if (w && Array.isArray(base.tint)) base.tint = base.tint.map(function (x, i) { return x + (i === 0 ? w : i === 2 ? -w : 0); });
    if (isNum(base.saturation) && Array.isArray(base.tint)) {
      base.tint = base.tint.map(function (x) { return 1 + (x - 1) * base.saturation; });
    }
    base.__clase = cls; base.__destino = d;
    return base;
  }
  function albedoGain(clase, destino, overrides, opts) { return resolve(clase, overrides, destino, opts).albedoGain; }
  function kn5Props(clase, destino, overrides, opts) {
    var r = resolve(clase, overrides, destino, opts);
    return { ksAmbient: r.ksAmbient, ksDiffuse: r.ksDiffuse, ksSpecular: r.ksSpecular, ksSpecularEXP: r.ksSpecularEXP };
  }
  function globalValues(destino, overrides) {
    var p = get(destino), d = normalizeDestino(destino), g = clone(p.global || {});
    var ov = overrides === undefined ? state.overrides : (overrides || {});
    var seccion = (ov[d] || ov);
    var diff = (seccion && seccion.global) || {};
    GLOBAL_FIELDS.forEach(function (k) {
      var v = diff[k];
      if (!isNum(v)) return;
      if (MULT_KEYS.indexOf(k) >= 0 && isNum(g[k])) g[k] = g[k] * v;
      else if (isNum(g[k])) g[k] = g[k] + v;
    });
    return g;
  }

  function gradeByte(v, classOrResolved, destino, overrides, opts) {
    var C = (classOrResolved && typeof classOrResolved === 'object') ? classOrResolved : resolve(classOrResolved, overrides, destino, opts);
    var gain = isNum(C.albedoGain) ? C.albedoGain : 1;
    var contrast = isNum(C.contrast) ? C.contrast : 1;
    var pivot = isNum(C.pivot) ? C.pivot : 0;
    return function (x, ch) {
      var tint = Array.isArray(C.tint) && isNum(C.tint[ch || 0]) ? C.tint[ch || 0] : 1;
      return clamp(255, 0, pyRound(gain * (pivot + (x - pivot) * contrast) * tint));
    };
  }
  function gradeChannelByte(x, ch, C) { return gradeByte(0, C)(x, ch); }

  function scale565(v, C) {
    var f = gradeByte(0, C);
    var q = function (x, ch) { return pyRound(f(x * 255, ch)); };
    var r = pyRound(q(((v >> 11) & 31) / 31, 0) * 31 / 255);
    var g = pyRound(q(((v >> 5) & 63) / 63, 1) * 63 / 255);
    var b = pyRound(q((v & 31) / 31, 2) * 31 / 255);
    return (r << 11) | (g << 5) | b;
  }
  function bytesOf(input) {
    if (input instanceof Uint8Array) return input;
    if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (Array.isArray(input)) return new Uint8Array(input);
    return null;
  }
  // Aplica la curva del perfil a bytes: Uint8Array RGB crudos o DDS DXT1/DXT5 (solo endpoints 565).
  function albedo(clase, bytes, destino, overrides, opts) {
    var C = resolve(clase, overrides, destino, opts);
    if (bytes === undefined || bytes === null) return C;
    var src = bytesOf(bytes);
    if (!src) throw new Error('albedo(): bytes deben ser Uint8Array/ArrayBuffer/Array');
    var out = new Uint8Array(src.length); out.set(src);
    var isDds = out.length > 128 && out[0] === 0x44 && out[1] === 0x44 && out[2] === 0x53 && out[3] === 0x20;
    var fourCC = isDds ? String.fromCharCode(out[84], out[85], out[86], out[87]) : '';
    if (isDds && (fourCC === 'DXT5' || fourCC === 'DXT1')) {
      var step = fourCC === 'DXT5' ? 16 : 8, off = fourCC === 'DXT5' ? 8 : 0;
      // v12 (30/11, revision AC de test02-05): la curva (pivot/contrast) CLAMPEA A 0 los
      // endpoints oscuros. En los mips chicos de una DDS, que son el PROMEDIO de la tile,
      // eso deja la cola de la cadena en NEGRO PURO y AC pinta la superficie NEGRO a media
      // distancia (banquinas/cuneta/campo con las tf_* de 11 mips; los close-up a <4 m
      // muestrean niveles grandes y se veian bien, y canvasToDDS corta en 4x4 por eso las
      // tc_* no fallaban). Se curvan SOLO los niveles de >=16 px: los chicos conservan su
      // promedio original (visible a lo lejos); el nivel 0 (el look aprobado) no cambia.
      var lim = out.length;
      if (out.length > 32) {
        var ddsH = out[12] | (out[13] << 8) | (out[14] << 16) | (out[15] << 24);
        var ddsW = out[16] | (out[17] << 8) | (out[18] << 16) | (out[19] << 24);
        var ddsM = out[28] | (out[29] << 8) | (out[30] << 16) | (out[31] << 24);
        if (ddsW > 0 && ddsH > 0 && ddsM > 1) {
          var lp = 128, lw = ddsW, lh = ddsH;
          for (var lvl = 0; lvl < ddsM; lvl++) {
            if (lw < 16 || lh < 16) { lim = lp; break; }
            lp += Math.max(1, (lw + 3) >> 2) * Math.max(1, (lh + 3) >> 2) * step;
            lw = (lw >> 1) || 1; lh = (lh >> 1) || 1;
            if (lp >= out.length) { lim = out.length; break; }
          }
        }
      }
      for (var p = 128; p + off + 4 <= lim; p += step) {
        var raw0 = out[p + off] | (out[p + off + 1] << 8);
        var raw1 = out[p + off + 2] | (out[p + off + 3] << 8);
        var c0 = scale565(raw0, C), c1 = scale565(raw1, C);
        if (raw0 >= raw1 && c0 < c1) c0 = Math.min(65535, c1 + 1);
        else if (raw0 < raw1 && c0 > c1) c0 = Math.max(0, c1 - 1);
        out[p + off] = c0 & 255; out[p + off + 1] = c0 >> 8;
        out[p + off + 2] = c1 & 255; out[p + off + 3] = c1 >> 8;
      }
      return out;
    }
    if (isDds) throw new Error('albedo(): formato DDS no soportado (' + fourCC + '); se requiere DXT1/DXT5');
    var f = gradeByte(0, C);
    for (var i = 0; i < out.length; i++) out[i] = f(out[i], i % 3);
    return out;
  }

  function sectionHeaders(text) {
    var found = {}, re = /^\s*\[([^\]]+)\]/gm, m;
    while ((m = re.exec(String(text || '')))) found[m[1].trim().toLowerCase()] = true;
    return found;
  }
  function materialList(p, cls) {
    return (Array.isArray(p.materialMap) ? p.materialMap : []).filter(function (m) { return m && m.clase === cls && m.match; })
      .map(function (m) { return m.match; }).join(', ') || cls;
  }
  // Devuelve SOLO el bloque adicional. `existing` permite no duplicar secciones al concatenar
  // con cspExtConfig(R): GRASS_FX / Material_DistantGeometry / LIGHTING quedan intactas.
  function extConfig(destino, existing, overrides) {
    var d = normalizeDestino(destino); get(d);
    var p = state.profiles[d];
    if (d === 'rbr' || !p.extConfig || p.extConfig.incluirGlobal === false && !p.clases) return '';
    var present = sectionHeaders(existing);
    var pre = (p.extConfig && p.extConfig.prefijo) || 'RENDER';
    var lines = ['; Tarea G: bloque adicional generado desde config/render/' + d + '.json.',
      '; NO duplicar secciones ya presentes en cspExtConfig(R).'];
    var g = globalValues(d, overrides);
    function add(header, body) {
      if (present[header.toLowerCase()]) { lines.push('; seccion ' + header + ' ya presente: se conserva la original'); return; }
      present[header.toLowerCase()] = true;
      lines.push('', '[' + header + ']');
      body.forEach(function (x) { lines.push(x); });
    }
    if (p.extConfig.incluirGlobal !== false) {
      add('MATERIAL_ADJUSTMENT_GLOBAL', [
        '; exposicion/PP del perfil aislado de capturas',
        'PP_EXPOSURE = ' + g.exposure,
        'PP_BRIGHTNESS = ' + g.brightness,
        'PP_CONTRAST = ' + g.contrast,
        'PP_SATURATION = ' + g.saturation,
        'PP_WARMTH = ' + g.warmth
      ].filter(function (x) { return !/^PP_[A-Z_]+ = (undefined|null)$/.test(x); }));
    }
    CLASES.forEach(function (cls) {
      if (!p.clases || !p.clases[cls]) return;
      var r = resolve(cls, overrides, d), tag = pre + '_' + cls.toUpperCase();
      add('SHADER_REPLACEMENT_' + tag, [
        'MATERIALS = ' + materialList(p, cls),
        r.shader ? 'SHADER = ' + r.shader : '; sin cambio de shader en este destino',
        'TILE_SCALE = ' + r.tileScale,
        'DETAIL_INTENSITY = ' + r.detailIntensity
      ]);
      add('MATERIAL_ADJUSTMENT_' + tag, [
        'MATERIALS = ' + materialList(p, cls),
        'DIFFUSE_MULT = ' + r.albedoGain,
        'LOCAL_CONTRAST = ' + r.contrast,
        'PIVOT = ' + r.pivot,
        'TINT = ' + (Array.isArray(r.tint) ? r.tint.join(', ') : ''),
        'AMBIENT = ' + r.ksAmbient,
        'DIFFUSE = ' + r.ksDiffuse,
        'SPECULAR = ' + r.ksSpecular,
        'SPECULAR_EXP = ' + r.ksSpecularEXP
      ]);
    });
    return lines.join('\r\n') + '\r\n';
  }

  function validate(destino) {
    var p = get(destino), errors = [], warnings = [], d = normalizeDestino(destino);
    var min = p.restricciones && p.restricciones.ksDiffuseMin;
    if (!p.default || typeof p.default !== 'object') errors.push('falta default documentado');
    else if (!isNum(p.default.albedoGain)) errors.push('default.albedoGain no numerico');
    CLASES.forEach(function (c) {
      if (!p.clases || !p.clases[c]) errors.push('falta la clase ' + c);
      if (isNum(min) && p.clases && p.clases[c] && isNum(p.clases[c].ksDiffuse) && p.clases[c].ksDiffuse < min) {
        errors.push('ksDiffuse de ' + c + ' por debajo del minimo del perfil');
      }
    });
    if (d === 'ac' && (!p.global || !isNum(p.global.exposure))) errors.push('falta global.exposure de AC');
    if (d === 'rbr' && p.default && isNum(p.default.albedoGain) && p.default.albedoGain !== 1) {
      warnings.push('RBR con ganancia distinta de 1: revisar que no se agregue luz al export aprobado');
    }
    return { ok: errors.length === 0, destino: d, errors: errors, warnings: warnings };
  }
  // Llamar al comenzar la exportacion. Sin perfil: error visible + excepcion que bloquea el ZIP.
  function guardExport(destino) {
    var d = normalizeDestino(destino), p = get(d), v = validate(d);
    if (!v.ok) showError('Perfil de render invalido (' + d + '): ' + v.errors.join('; ') + '. Exportacion bloqueada.', true);
    return { ok: true, destino: d, version: p.version, fecha: p.fecha, overrides: serializeOverrides() };
  }

  // ---- ZIP minimo (STORE, sin dependencias) para "Actualizar solo luz" ----
  var CRC_TABLE = null;
  function crc32(bytes) {
    if (!CRC_TABLE) {
      CRC_TABLE = new Uint32Array(256);
      for (var n = 0; n < 256; n++) {
        var c = n;
        for (var k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        CRC_TABLE[n] = c >>> 0;
      }
    }
    var crc = 0xffffffff;
    for (var i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }
  function u8(text) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text);
    var out = [], s = unescape(encodeURIComponent(text));
    for (var i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
    return new Uint8Array(out);
  }
  function concat(parts) {
    var n = 0; parts.forEach(function (p) { n += p.length; });
    var out = new Uint8Array(n), at = 0;
    parts.forEach(function (p) { out.set(p, at); at += p.length; });
    return out;
  }
  function le16(v) { return [v & 255, (v >> 8) & 255]; }
  function le32(v) { return [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255]; }
  function makeZipStore(files) {
    var locals = [], centrals = [], offset = 0;
    files.forEach(function (f) {
      var name = u8(f.name), data = bytesOf(f.data) || u8(String(f.data)), crc = crc32(data);
      var lh = concat([new Uint8Array([0x50, 0x4b, 0x03, 0x04]), new Uint8Array(le16(20)),
        new Uint8Array(le16(0x0800)), new Uint8Array(le16(0)), new Uint8Array(le16(0)), new Uint8Array(le16(0x21)),
        new Uint8Array(le32(crc)), new Uint8Array(le32(data.length)), new Uint8Array(le32(data.length)),
        new Uint8Array(le16(name.length)), new Uint8Array(le16(0)), name, data]);
      var ch = concat([new Uint8Array([0x50, 0x4b, 0x01, 0x02]), new Uint8Array(le16(20)), new Uint8Array(le16(20)),
        new Uint8Array(le16(0x0800)), new Uint8Array(le16(0)), new Uint8Array(le16(0)), new Uint8Array(le16(0x21)),
        new Uint8Array(le32(crc)), new Uint8Array(le32(data.length)), new Uint8Array(le32(data.length)),
        new Uint8Array(le16(name.length)), new Uint8Array(le16(0)), new Uint8Array(le16(0)), new Uint8Array(le16(0)),
        new Uint8Array(le16(0)), new Uint8Array(le32(0)), new Uint8Array(le32(offset)), name]);
      locals.push(lh); centrals.push(ch); offset += lh.length;
    });
    var cd = concat(centrals), cdOffset = offset;
    var end = concat([new Uint8Array([0x50, 0x4b, 0x05, 0x06]), new Uint8Array(le16(0)), new Uint8Array(le16(0)),
      new Uint8Array(le16(files.length)), new Uint8Array(le16(files.length)), new Uint8Array(le32(cd.length)),
      new Uint8Array(le32(cdOffset)), new Uint8Array(le16(0))]);
    return concat(locals.concat([cd, end]));
  }
  function slugOf(text) {
    return String(text || 'pista').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'pista';
  }
  // Genera UNICAMENTE extension/ext_config.ini dentro de un ZIP. No regenera KN5 NI texturas.
  function lightOnlyZip(slug, destino, overrides) {
    var d = normalizeDestino(destino || 'ac');
    if (d !== 'ac') return { ok: false, reason: 'Actualizar solo luz es exclusivo de AC', bytes: null };
    var p = get(d), name = slugOf(slug || (typeof window !== 'undefined' && window.__RENDER_PROFILES_SLUG__) ||
      (typeof document !== 'undefined' && document.getElementById && document.getElementById('tname') && document.getElementById('tname').value) || 'pista');
    var ini = ['; ext_config.ini - solo luz/color (Tarea G, perfil ' + (p.version || '') + ').',
      '; Reemplazar unicamente extension/ext_config.ini de la pista ya exportada. No reexportar KN5.',
      ''].join('\r\n') + extConfig('ac', '', overrides);
    var entry = 'content/tracks/' + name + '/extension/ext_config.ini';
    return { ok: true, entry: entry, ini: ini, bytes: makeZipStore([{ name: entry, data: u8(ini) }]) };
  }

  // ---- Panel liviano "Luz y color": sin vista realista, sin llamadas a app.js ----
  function q(doc, sel) { return doc && doc.querySelector ? doc.querySelector(sel) : null; }
  function setStatus(doc, text, isError) {
    var el = q(doc, '#rpEstado');
    if (el) { el.textContent = text; el.style.color = isError ? 'var(--err)' : ''; }
  }
  function valueOr(ov, key, neutral) { return isNum(ov && ov[key]) ? ov[key] : neutral; }
  function refreshPanel(doc) {
    if (!doc) return;
    var d = getActive(), sel = q(doc, '#rpDestino');
    if (sel) sel.value = d;
    var globalDiff = ((getOverrides(d).global) || {});
    GLOBAL_FIELDS.forEach(function (k) {
      var input = q(doc, '[data-rp-global="' + k + '"]');
      if (!input) return;
      var neutral = (MULT_KEYS.indexOf(k) >= 0) ? 1 : 0;
      var v = valueOr(globalDiff, k, neutral);
      input.value = String(v);
      var out = q(doc, '[data-rp-out="global.' + k + '"]');
      if (out) out.textContent = String(v);
    });
    var clsSel = q(doc, '#rpClase'), cls = clsSel ? clsSel.value : 'calzada';
    var classDiff = (getOverrides(d).clases && getOverrides(d).clases[cls]) || {};
    CLASS_FIELDS.forEach(function (k) {
      var input = q(doc, '[data-rp-class="' + k + '"]');
      if (!input) return;
      var neutral = k === 'brightness' ? 1 : 0;
      var v = valueOr(classDiff, k, neutral);
      input.value = String(v);
      var out = q(doc, '[data-rp-out="class.' + k + '"]');
      if (out) out.textContent = String(v);
    });
    var r = resolve(cls, undefined, d);
    var eff = q(doc, '#rpEfectivo');
    if (eff) eff.textContent = 'efectivo ' + cls + ': ganancia ' + r.albedoGain.toFixed(4) +
      ' · contraste ' + r.contrast.toFixed(3) + ' · ksDiffuse ' + r.ksDiffuse.toFixed(3);
    var btn = q(doc, '#rpUpdateLight');
    if (btn) btn.disabled = (d !== 'ac');
    setStatus(doc, 'perfil ' + d + ' · ' + (get(d).fecha || 'sin fecha'));
  }
  function download(bytes, filename) {
    var doc = typeof document !== 'undefined' ? document : null;
    if (!doc || !doc.createElement || typeof URL === 'undefined' || !URL.createObjectURL) return false;
    var blob = new Blob([bytes], { type: 'application/zip' }), a = doc.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = filename;
    doc.body.appendChild(a); a.click();
    if (a.remove) a.remove(); else doc.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 30000);
    return true;
  }
  function onClick(e) {
    var t = e.target, id = t && t.id;
    if (id === 'rpRestore') {
      setOverrides({}); refreshPanel(typeof document !== 'undefined' ? document : null);
      setStatus(typeof document !== 'undefined' ? document : null, 'overrides limpios: perfil restaurado'); return;
    }
    if (id === 'rpUpdateLight') {
      try {
        var z = lightOnlyZip();
        if (!z.ok) { setStatus(typeof document !== 'undefined' ? document : null, z.reason, true); return; }
        download(z.bytes, 'ext_config_solo_luz.zip');
        setStatus(typeof document !== 'undefined' ? document : null, 'ZIP listo: ' + z.entry, false);
      } catch (err) { setStatus(typeof document !== 'undefined' ? document : null, err.message, true); }
    }
  }
  function onChange(e) {
    var t = e.target; if (!t) return;
    var d = typeof document !== 'undefined' ? document : null;
    if (t.id === 'rpDestino') { try { setActive(t.value); } catch (err) { setStatus(d, err.message, true); return; } refreshPanel(d); return; }
    if (t.id === 'rpClase') { refreshPanel(d); return; }
    var g = t.getAttribute && t.getAttribute('data-rp-global');
    var c = t.getAttribute && t.getAttribute('data-rp-class');
    if (!g && !c) return;
    var v = parseFloat(t.value); if (!isFinite(v)) return;
    var active = getActive(), clsSel = q(d, '#rpClase'), cls = clsSel ? clsSel.value : 'calzada';
    try {
      if (g) setOverride(active, 'global', 'global', g, v);
      else setOverride(active, 'clases', cls, c, v);
      refreshPanel(d);
    } catch (err) { setStatus(d, err.message, true); }
  }
  function initUI(doc) {
    if (state.ui) return true;
    var d = doc || (typeof document !== 'undefined' ? document : null);
    if (!d || !d.addEventListener) return false; // headless: no panel, las APIs puras siguen funcionando
    d.addEventListener('input', onChange, true);
    d.addEventListener('change', onChange, true);
    d.addEventListener('click', onClick, true);
    state.ui = true;
    refreshPanel(d);
    return true;
  }

  var api = {
    CLASES: CLASES.slice(),
    get: get, setProfiles: setProfiles, setActive: setActive, getActive: getActive,
    setOverrides: setOverrides, serializeOverrides: serializeOverrides, getOverrides: getOverrides,
    setOverride: setOverride, resolve: resolve, normalizeClase: normalizeClase,
    albedoGain: albedoGain, kn5Props: kn5Props, globalValues: globalValues,
    albedo: albedo, gradeByte: gradeByte, extConfig: extConfig,
    validate: validate, guardExport: guardExport, lightOnlyZip: lightOnlyZip,
    makeZipStore: makeZipStore, initUI: initUI, refreshPanel: refreshPanel,
    _state: state
  };
  root.RenderProfiles = api;
  // Auto-init del panel: no requiere ninguna llamada desde app.js. initUI es idempotente.
  if (typeof document !== 'undefined' && document.addEventListener) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { api.initUI(document); }, { once: true });
    } else {
      api.initUI(document);
    }
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
