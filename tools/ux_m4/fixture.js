// UX M4: proyecto sintético con curvas cerradas (radios de ~35 a 100 m, con respiros casi rectos). Los otros tipos (sinuoso, mixto) no bajan de ~110 m de
// radio: ahí la app no pone serrucho de frenada y no habría ningún automático para probar. No es un camino real.
'use strict';
const F = require('../estabilidad/fixtures');
F.TIPOS.cerrado = { rumbo: d => 200 + 75 * Math.sin(d / 52) * (0.5 + 0.5 * Math.sin(d / 230)), terreno: { amp: 12, onda: 600 } };
module.exports = F;
