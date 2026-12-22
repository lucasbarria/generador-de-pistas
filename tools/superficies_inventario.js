#!/usr/bin/env node
// Post-M5 superficies (16/12/2026): inventario de superficies generado del CÓDIGO REAL (SURF/MATDEF de src/app.js + json + surfacesIni).
// Uso: node tools/superficies_inventario.js > tabla.md   (lo usa evidencias/post_m5_superficies/INVENTARIO.md, sección 2)
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const H = require('../tests/helpers/m3_superficies.js');
const Core = require('../src/core.js');
const JSONF = JSON.parse(fs.readFileSync(path.join(H.ROOT, 'config', 'parametros_fisicos.json'), 'utf8')).superficies;
const srcApp = fs.readFileSync(path.join(H.ROOT, 'src', 'app.js'), 'utf8');
// fallback = SURF tal cual está escrito en app.js (sin el json): se evalúa con un json vacío
const S0 = H.superficies({ json: { superficies: {} } }), S = H.superficies(), SW = H.superficies({ hum: 1 });
const lados = ['DITCH', 'SOFT', 'VERGE'];
const claves = [...new Set([...Object.keys(S.SURF), ...Object.keys(JSONF).filter(k => JSONF[k] && typeof JSONF[k] === 'object' && 'friction' in JSONF[k]), ...lados.map(l => l + 'GRAVEL')])];
const parse = ini => Object.fromEntries(ini.split('[SURFACE_').slice(1).map(sec => { const o = {}; for (const m of sec.matchAll(/^([A-Z_]+)=(.*)$/gm)) o[m[1]] = m[2]; return [o.KEY, o]; }));
const AK = S.acKeyMap(claves), P = parse(S.surfacesIni(claves, AK)), PW = parse(SW.surfacesIni(claves, SW.acKeyMap(claves)));
const fmt = x => x == null ? '—' : String(x);
const usado = k => new RegExp(`['"\`]${k}['"\`]|\\b${k}\\b`).test(fs.readFileSync(path.join(H.ROOT, 'src', 'core.js'), 'utf8')) || /^(DITCH|SOFT|VERGE)/.test(k);
const notas = [];
console.log('| clave (KEY AC) | nombre | material KN5 (Core.MAT) | json FRICTION/DAMPING/SIN | fallback SURF FRICTION/DAMPING/SIN | exportado FRICTION · DAMPING · SIN · DIRT | con lluvia FRICTION | CSP tipo/mod | ≈ g extra a 60 km/h (4 ruedas) |');
console.log('|---|---|---|---|---|---|---|---|---|');
for (const k of claves) {
  const j = JSONF[k] && typeof JSONF[k] === 'object' && 'friction' in JSONF[k] ? JSONF[k] : null, f = S0.surfDef(k), e = P[AK[k] || k], w = PW[S.acKeyMap(claves)[k] || k];
  if (!e) continue;
  const js = j ? `${j.friction} / ${j.damping} / ${j.sin_height}·${j.sin_length}` : '—', fs0 = f ? `${f.mu} / ${f.damp} / ${f.sin[0]}·${f.sin[1]}` : '—';
  const g60 = (4 * +e.DAMPING * (60 / 3.6) / 9.81).toFixed(2);
  console.log(`| ${k}${AK[k] && AK[k] !== k ? ' (' + AK[k] + ')' : ''} | ${(S.surfDef(k) || {}).name || '—'} | ${Core.MAT[k] || (lados.some(l => k.startsWith(l)) ? 'ditchside/verge/ditchmud' : '—')} | ${js} | ${fs0} | ${e.FRICTION} · ${e.DAMPING} · ${e.SIN_HEIGHT}·${e.SIN_LENGTH} · ${e.DIRT_ADDITIVE} | ${w ? w.FRICTION : '—'} | ${e._EXT_SURFACE_TYPE ? e._EXT_SURFACE_TYPE + '/' + e._EXT_SURFACE_TYPE_MODIFIER : '—'} | ${g60} |`);
  if (j && f && (Math.abs(j.friction - f.mu) > 1e-9 || Math.abs(j.damping - f.damp) > 1e-9)) notas.push(`${k}: fallback SURF ${f.mu}/${f.damp} ≠ json ${j.friction}/${j.damping} (el json manda; el fallback solo corre si falta PHYS)`);
  if (!usado(k) && !j) notas.push(`${k}: no aparece en core.js (sin malla con esa clave): definición sin efecto en el KN5`);
}
console.log('\nDiferencias fallback ↔ json y claves sin efecto (generado):\n');
for (const n of notas) console.log('- ' + n);
void srcApp;
