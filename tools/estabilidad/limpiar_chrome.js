// M8-C4 (21/12/2026, misión nocturna C): limpieza SEGURA de Chrome que quedó vivo de pruebas anteriores (bench_editor, bench_m8, tests).
// Solo toca procesos cuya línea de comandos lleva un perfil temporal de las pruebas (--user-data-dir=...<tmp>/estab_chrome_XXXX); el
// Chrome personal (perfil de usuario) nunca coincide. Sin --cerrar solo LISTA lo que encontró. Con --cerrar los cierra (árbol en
// Windows: taskkill /T /F por PID, nunca por nombre) y borra los perfiles temporales que quedaron libres. Registra qué cerró y por qué.
//   node tools\estabilidad\limpiar_chrome.js            (lista)
//   node tools\estabilidad\limpiar_chrome.js --cerrar   (cierra y borra; no toca perfiles cuyo harness sigue vivo)
//   --incluir-viejos: también perfiles sin .harness_pid (corridas anteriores a M8-C4), solo si ninguna prueba está corriendo
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { procesosConPerfil, cerrarProcesosDePerfil, PREFIJO_PERFIL } = require('./cdp');
const cerrar = process.argv.includes('--cerrar'), viejos = process.argv.includes('--incluir-viejos'), tmp = os.tmpdir();
const perfiles = fs.readdirSync(tmp).filter(n => n.startsWith(PREFIJO_PERFIL)).map(n => path.join(tmp, n));
const reg = { tmp, perfiles: [], cerrados: [], borrados: [], fecha: new Date().toISOString(), modo: cerrar ? 'cerrar' : 'listar' };
for (const pf of perfiles) {
  const procs = procesosConPerfil(path.basename(pf)); let duenio = null; try { duenio = +fs.readFileSync(path.join(pf, '.harness_pid'), 'utf8'); } catch (e) { duenio = null; }
  let vivo = false; if (duenio && duenio !== process.pid) { try { process.kill(duenio, 0); vivo = true; } catch (e) { vivo = e.code === 'EPERM'; } }
  reg.perfiles.push({ perfil: pf, procesos: procs, harness: duenio, enUso: vivo });
  if (!cerrar || vivo) continue; // una prueba que sigue corriendo es dueña de ese Chrome: no se toca
  if (!duenio && procs.length && !viejos) { reg.perfiles[reg.perfiles.length - 1].nota = 'sin .harness_pid (corrida anterior a M8-C4): se cierra solo con --incluir-viejos'; continue; }
  for (const q of cerrarProcesosDePerfil(pf, 'huérfano de una prueba anterior (perfil temporal ' + path.basename(pf) + ')')) reg.cerrados.push(q);
  try { fs.rmSync(pf, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); reg.borrados.push(pf); } catch (e) { reg.perfiles[reg.perfiles.length - 1].error = e.code; }
}
console.log(JSON.stringify(reg, null, 1));
