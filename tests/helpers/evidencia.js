// SEG-06: evidencia y recursos que no siempre están en el checkout.
// Un test que depende de un archivo no versionado (docs/evidence/..., assets_fuente/...) o de un
// binario LFS sin bajar se SALTEA con un motivo que nombra el archivo, sólo cuando ese archivo falta.
// Donde el archivo existe, el test corre completo como antes.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const LFS_HEAD = 'version https://git-lfs.github.com/spec/v1';

// Devuelve { oid, size } si el archivo es un puntero Git LFS (no el binario real); si no, null.
function punteroLFS(file) {
  let st;
  try { st = fs.statSync(file); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  if (!st.isFile() || st.size > 1024) return null;
  const txt = fs.readFileSync(file, 'utf8');
  if (!txt.startsWith(LFS_HEAD)) return null;
  const oid = /^oid sha256:([0-9a-f]{64})$/m.exec(txt);
  const size = /^size (\d+)$/m.exec(txt);
  return oid && size ? { oid: oid[1], size: +size[1] } : null;
}

// Rutas (relativas a la raíz del repo) que faltan o que son sólo un puntero LFS.
function faltantes(rels) {
  return rels.filter(rel => {
    const abs = path.join(ROOT, rel);
    return !fs.existsSync(abs) || punteroLFS(abs) !== null;
  });
}

// Motivo de skip, o false si están todos (para usar en { skip: motivoSkip([...]) }).
function motivoSkip(rels) {
  const f = faltantes(rels);
  return f.length ? 'falta evidencia/recurso no versionado o LFS sin bajar: ' + f.join(', ') : false;
}

module.exports = { ROOT, punteroLFS, faltantes, motivoSkip };
