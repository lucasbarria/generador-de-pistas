// UX-05/UX-06/UX-09: ejecuta los módulos reales DIAG y AUTOGUARDADO de src/app.js (extraídos del fuente, sin DOM:
// el almacén, el reloj y la ventana se inyectan). Prueba comportamiento: ranuras rotativas, recuperación protegida,
// dos pestañas, cuota del navegador, y el buffer de diagnóstico con el manejador global de errores.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const app = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
const bloque = (inicio) => { const i = app.indexOf(inicio); if (i < 0) throw new Error('no encuentro ' + inicio); const j = app.indexOf('\n})();', i); return app.slice(i, j + 6); };
const cargar = () => new Function(`${bloque('const DIAG = (function () {')}\n${bloque('const AUTOGUARDADO = (function () {')}\nreturn { DIAG, AUTOGUARDADO };`)();

// localStorage de mentira, con cuota en caracteres (como el navegador: setItem tira QuotaExceededError y no cambia nada)
class Almacen {
  constructor(cuota = Infinity) { this.m = new Map(); this.cuota = cuota; }
  usado(sin) { let n = 0; for (const [k, v] of this.m) if (k !== sin) n += k.length + v.length; return n; }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { v = String(v); if (this.usado(k) + k.length + v.length > this.cuota) { const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; throw e; } this.m.set(k, v); }
  removeItem(k) { this.m.delete(k); }
}
const proyecto = (nombre, extra = '') => JSON.stringify({ app: 'generador-de-pistas', saved: new Date(0).toISOString(), inputs: { tname: nombre }, x: extra });

test('UX-05: cada sesión toma su ranura; se guardan las últimas 4 sesiones y se rota la más vieja', () => {
  const { AUTOGUARDADO } = cargar(); const A = new Almacen(); let t = 1000;
  for (let k = 1; k <= 6; k++) {
    const ag = AUTOGUARDADO.crear({ almacen: A, ahora: () => t, tab: 'tab' + k, inst: 'i' + k });
    for (let r = 0; r < 3; r++) { const res = ag.guardar(proyecto('sesion' + k, r), { nombre: 'sesion' + k }); assert.ok(res.ok); t += 4000; } // 3 guardados = 1 ranura
    t += 60000; // la pestaña se cerró hace rato (sin latido)
  }
  const lector = AUTOGUARDADO.crear({ almacen: A, ahora: () => t, tab: 'otra', inst: 'z' });
  const nombres = lector.ofrecibles().map(o => o.nombre);
  assert.deepEqual(nombres, ['sesion6', 'sesion5', 'sesion4', 'sesion3']); // lo más nuevo primero; la 1 y la 2 rotaron
  assert.equal(JSON.parse(A.getItem('generador-pistas-auto:0')).x !== undefined, true);
});

test('UX-05: el trabajo que se ofrece recuperar no se pisa aunque el usuario siga trabajando sin tocar la barra', () => {
  const { AUTOGUARDADO } = cargar(); const A = new Almacen(); let t = 0;
  const viejo = AUTOGUARDADO.crear({ almacen: A, ahora: () => t, tab: 'T', inst: 'antes' });
  viejo.guardar(proyecto('trabajo importante'), { nombre: 'trabajo importante' });
  t += 2000; // recarga de la MISMA pestaña (mismo id de pestaña, latido fresco): igual se ofrece
  const nuevo = AUTOGUARDADO.crear({ almacen: A, ahora: () => t, tab: 'T', inst: 'despues' });
  const ofr = nuevo.ofrecibles(); assert.equal(ofr.length, 1); assert.equal(ofr[0].nombre, 'trabajo importante');
  nuevo.proteger(ofr[0].slot);
  for (let k = 0; k < 10; k++) { t += 4000; const r = nuevo.guardar(proyecto('trazado nuevo', k), {}); assert.ok(r.ok); assert.notEqual(r.slot, ofr[0].slot); }
  assert.equal(nuevo.leer(ofr[0].slot).inputs.tname, 'trabajo importante');
  // Recuperar: se sigue sobre esa ranura y lo trazado mientras tanto queda en la otra
  const propia = nuevo.ranura(); nuevo.adoptar(ofr[0].slot); t += 4000;
  const r = nuevo.guardar(proyecto('trabajo importante + cambios'), {}); assert.equal(r.slot, ofr[0].slot);
  assert.equal(nuevo.leer(propia).inputs.tname, 'trazado nuevo');
});

test('UX-05: con todas las ranuras protegidas u ocupadas por otras pestañas, no pisa nada y avisa', () => {
  const { AUTOGUARDADO } = cargar(); const A = new Almacen(); const t = 0;
  for (let k = 0; k < 4; k++) AUTOGUARDADO.crear({ almacen: A, ahora: () => t, tab: 'p' + k, inst: 'p' + k }).guardar(proyecto('p' + k), {}); // 4 pestañas abiertas
  const quinta = AUTOGUARDADO.crear({ almacen: A, ahora: () => t, tab: 'q', inst: 'q' });
  assert.equal(quinta.ofrecibles().length, 0); // lo de pestañas abiertas no se ofrece
  const r = quinta.guardar(proyecto('q'), {});
  assert.equal(r.ok, false); assert.equal(r.error.tipo, 'sin-ranura');
  for (let k = 0; k < 4; k++) assert.equal(JSON.parse(A.getItem('generador-pistas-auto:' + k)).inputs.tname, 'p' + k);
});

test('UX-05: dos pestañas a la vez guardan cada una en su ranura (ya no gana la última que escribe)', () => {
  const { AUTOGUARDADO } = cargar(); const A = new Almacen(); let t = 0;
  const a = AUTOGUARDADO.crear({ almacen: A, ahora: () => t, tab: 'A', inst: 'a' }), b = AUTOGUARDADO.crear({ almacen: A, ahora: () => t, tab: 'B', inst: 'b' });
  for (let k = 0; k < 5; k++) { t += 2000; assert.ok(a.guardar(proyecto('A', k), {}).ok); t += 2000; assert.ok(b.guardar(proyecto('B', k), {}).ok); }
  assert.notEqual(a.ranura(), b.ranura());
  assert.equal(a.leer(a.ranura()).x, 4); assert.equal(a.leer(a.ranura()).inputs.tname, 'A');
  assert.equal(b.leer(b.ranura()).inputs.tname, 'B');
  // si otra pestaña le quita la ranura (aviso por BroadcastChannel o meta ajena), busca otra en vez de pisarla
  const sa = a.ranura(); A.setItem('generador-pistas-auto:' + sa + ':meta', JSON.stringify({ tab: 'C', inst: 'c', saved: t, vivo: t }));
  t += 1000; const r = a.guardar(proyecto('A', 9), {}); assert.ok(r.ok); assert.notEqual(r.slot, sa);
});

test('UX-06: si no entra, libera autoguardados viejos de otras sesiones; si igual no entra, avisa con el tamaño', () => {
  const { AUTOGUARDADO } = cargar(); const A = new Almacen(2600); let t = 0;
  for (let k = 0; k < 3; k++) { AUTOGUARDADO.crear({ almacen: A, ahora: () => t, tab: 'v' + k, inst: 'v' + k }).guardar(proyecto('v' + k, 'x'.repeat(500)), {}); t += 60000; }
  const ag = AUTOGUARDADO.crear({ almacen: A, ahora: () => t, tab: 'n', inst: 'n' });
  const r = ag.guardar(proyecto('grande', 'y'.repeat(1200)), {});
  assert.ok(r.ok, JSON.stringify(r)); assert.ok(r.liberadas.length >= 1);
  assert.equal(A.getItem('generador-pistas-auto:' + r.liberadas[0]), null); // se fue la más vieja (v0)
  const antes = [...A.m.entries()].sort().join('|');
  const enorme = ag.guardar(proyecto('enorme', 'z'.repeat(5000)), {});
  assert.equal([...A.m.entries()].sort().join('|'), antes); // no entró: no se borró nada en vano (lo liberado se devolvió)
  assert.deepEqual(enorme.liberadas, []);
  assert.equal(enorme.ok, false); assert.equal(enorme.error.tipo, 'cuota');
  assert.match(enorme.error.msg, /no entra en el almacenamiento del navegador/); assert.match(enorme.error.msg, /MB/); assert.match(enorme.error.msg, /Guardar proyecto/);
  assert.equal(ag.leer(r.slot).inputs.tname, 'grande'); // la última versión que entró sigue ahí
  const otro = new Error('disco roto'); const B = new Almacen(); B.setItem = () => { throw otro; };
  const r2 = AUTOGUARDADO.crear({ almacen: B, ahora: () => 0, tab: 'x', inst: 'x' }).guardar('{}', {});
  assert.equal(r2.ok, false); assert.equal(r2.error.tipo, 'error'); assert.match(r2.error.msg, /disco roto/);
});

test('UX-05: el autoguardado viejo (una sola clave) se ofrece y al recuperarlo pasa a una ranura; descartar no lo vuelve a ofrecer', () => {
  const { AUTOGUARDADO } = cargar(); const A = new Almacen(); let t = 5000;
  A.setItem('generador-pistas-auto', JSON.stringify({ app: 'generador-de-pistas', saved: new Date(4000).toISOString(), inputs: { tname: 'viejo' } }));
  const ag = AUTOGUARDADO.crear({ almacen: A, ahora: () => t, tab: 'T', inst: 'i' });
  const ofr = ag.ofrecibles(); assert.equal(ofr.length, 1); assert.equal(ofr[0].slot, 'legado'); assert.equal(ofr[0].nombre, 'viejo');
  const s = ag.adoptar('legado'); assert.equal(typeof s, 'number'); assert.equal(A.getItem('generador-pistas-auto'), null);
  assert.equal(ag.leer(s).inputs.tname, 'viejo');
  // descartar: lo más nuevo va a «descartado» (deshacer) y lo demás ofrecido se marca; al reabrir no se ofrece nada
  t += 60000; const otra = AUTOGUARDADO.crear({ almacen: A, ahora: () => t, tab: 'U', inst: 'u' });
  otra.guardar(proyecto('segunda'), { nombre: 'segunda' }); t += 60000;
  const tercera = AUTOGUARDADO.crear({ almacen: A, ahora: () => t, tab: 'V', inst: 'v' });
  const o3 = tercera.ofrecibles(); assert.deepEqual(o3.map(o => o.nombre), ['segunda', 'viejo']);
  tercera.descartar(o3.map(o => o.slot));
  assert.equal(JSON.parse(A.getItem(AUTOGUARDADO.DESCARTADO)).inputs.tname, 'segunda');
  assert.equal(AUTOGUARDADO.crear({ almacen: A, ahora: () => t, tab: 'W', inst: 'w' }).ofrecibles().length, 0);
});

test('UX-09: buffer de los últimos 50 errores con hora, contexto y repetidos agrupados', () => {
  const { DIAG } = cargar();
  for (let k = 0; k < 60; k++) DIAG.registrar(new Error('falla ' + k), 'prueba', 1000 + k);
  const L = DIAG.lista(); assert.equal(L.length, 50); assert.equal(L[0].msg, 'falla 10'); assert.equal(L[49].t, 1059); assert.equal(L[49].ctx, 'prueba');
  assert.match(L[49].pila, /Error: falla 59/);
  DIAG.registrar('igual', 'x', 1); DIAG.registrar('igual', 'x', 2); const u = DIAG.lista().pop(); assert.equal(u.n, 2); assert.equal(DIAG.lista().length, 50);
  DIAG.registrar({ raro: true }, 'obj'); assert.equal(DIAG.lista().pop().msg, '{"raro":true}');
});

test('UX-09: el manejador global registra errores sin atrapar y promesas rechazadas, y avisa una vez', () => {
  const { DIAG } = cargar(); const win = new EventTarget(), avisos = [];
  assert.equal(DIAG.instalar(win, m => avisos.push(m)), true); assert.equal(DIAG.instalar(win, () => {}), false); // una sola vez
  const ev = new Event('error'); Object.assign(ev, { error: new TypeError('x is undefined'), message: 'x is undefined', filename: 'https://h/index.html', lineno: 812 });
  win.dispatchEvent(ev); win.dispatchEvent(ev);
  const rj = new Event('unhandledrejection'); rj.reason = new Error('fetch falló'); win.dispatchEvent(rj);
  const recurso = new Event('error'); win.dispatchEvent(recurso); // carga de imagen: sin error ni mensaje → se ignora
  const L = DIAG.lista(); assert.equal(L.length, 2);
  assert.equal(L[0].msg, 'x is undefined'); assert.equal(L[0].ctx, 'error sin atrapar (index.html:812)'); assert.equal(L[0].n, 2);
  assert.equal(L[1].msg, 'fetch falló'); assert.equal(L[1].ctx, 'promesa sin catch');
  assert.equal(avisos.length, 2); assert.match(avisos[0], /Copiar diagnóstico/);
  // si avisar falla (p. ej. sin #log), no se pierde: queda registrado
  const { DIAG: D2 } = cargar(); const w2 = new EventTarget(); D2.instalar(w2, () => { throw new Error('sin log'); });
  const e2 = new Event('error'); e2.error = new Error('boom'); w2.dispatchEvent(e2);
  assert.deepEqual(D2.lista().map(e => e.msg), ['boom', 'sin log']);
});

test('UX-09: el informe trae versión, commit, navegador, extras y los errores, sin datos del proyecto', () => {
  const { DIAG } = cargar();
  assert.match(DIAG.informe({ ahora: 0 }), /sin datos de compilación[\s\S]*Commit: desconocido[\s\S]*\(ninguno\)/);
  DIAG.registrar(new Error('se rompió el slider'), 'log', Date.UTC(2026, 11, 13, 10, 0, 0));
  const t = DIAG.informe({ build: { version: '2026.12.13', id: 'abc123', date: '2026-12-13T09:00:00Z', commit: 'c7eab8a0123' }, navegador: 'Chrome/131', url: 'http://localhost/index.html?ui=v2', ahora: 0, extra: { Interfaz: 'V2' } });
  for (const s of ['Versión: 2026.12.13', 'build abc123', 'Commit: c7eab8a0123', 'Navegador: Chrome/131', 'Página: http://localhost/index.html?ui=v2', 'Interfaz: V2', '2026-12-13T10:00:00.000Z [log] se rompió el slider']) assert.ok(t.includes(s), s + '\n' + t);
  assert.match(DIAG.informe({ build: { base: 'deadbee', baseStatus: 'dirty' } }), /Commit: deadbee \(dirty\)/);
});
