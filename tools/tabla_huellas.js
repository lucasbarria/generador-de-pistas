// HUE-11: cuadro de perfiles de huella generado desde RODADAS.PERFIL (src/rodadas.js), para que la documentación no quede
// vieja. Uso: node tools/tabla_huellas.js  → imprime la tabla en Markdown. tests/hue11_tabla_huellas.test.js comprueba que
// docs/auditorias/realismo_2026_12/02_RODADAS_Y_MATERIALES.md tenga exactamente esta tabla entre sus marcas.
const { PERFIL } = require('../src/rodadas.js');
const num = v => (v || 0) === 0 ? '0' : String(+v.toFixed(3)).replace('.', ',');
function tabla() {
  const filas = ['| Perfil | Hundimiento visual (m) | Hundimiento físico (m) | Labio visual (m) | Labio físico (m) | Principal extra vis./fís. (× hund.) | Secundarias (× hund.) | Calco | ¿Cambia la malla física? |',
    '|---|---|---|---|---|---|---|---|---|'];
  for (const [k, P] of Object.entries(PERFIL)) {
    if (k === 'ninguno') continue;
    const pf = P.fis ? (P.profFis ?? P.prof) : 0, lf = P.fis ? (P.labioFis ?? P.labio) : 0;
    filas.push(`| \`${k}\` | ${num(P.prof)} | ${num(pf)} | ${num(P.labio)} | ${num(lf)} | ${num(P.prin)} / ${num(P.prinFis)} | ${num(P.secK || 1)} | ${P.mat || '—'} | ${P.fis ? 'Sí' : 'No'} |`);
  }
  return filas.join('\n');
}
module.exports = { tabla };
if (require.main === module) console.log(tabla());
