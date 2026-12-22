// M8-C4 (21/12/2026): bench_editor.js --gpu (PC de Lucas, GTX 1650): banderas de Chrome según el modo pedido.
// Sin --gpu: headless con SwiftShader (como siempre). --gpu: headless con aceleración por hardware (en Windows ANGLE sobre Direct3D 11),
// sin SwiftShader ni --disable-gpu. --gpu ventana: igual pero con ventana (sin --headless).
const test = require('node:test');
const assert = require('node:assert/strict');
const { banderasGPU } = require('../tools/estabilidad/cdp.js');

test('M8-C4 banderas de Chrome para medir con y sin placa de video', () => {
  const cpu = banderasGPU(null, 'linux');
  assert.ok(cpu.includes('--headless=new') && cpu.includes('--use-angle=swiftshader'), cpu.join(' '));
  for (const [modo, plat] of [['headless', 'win32'], ['ventana', 'win32'], ['headless', 'linux']]) {
    const b = banderasGPU(modo, plat), txt = b.join(' ');
    assert.ok(!/swiftshader|--disable-gpu/.test(txt), `${modo}/${plat}: ${txt}`);
    assert.ok(b.includes('--enable-gpu') && b.includes('--ignore-gpu-blocklist'), txt);
    assert.equal(b.includes('--headless=new'), modo === 'headless', txt);
    assert.equal(b.includes('--use-angle=d3d11'), plat === 'win32', txt);
  }
});
