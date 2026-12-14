# Changelog sesión nocturna
- 00:20 src/agua.js nuevo (charcos cuneta/huellas/pozos, textura puddle procedural); build.py lo incluye; app.js lo llama después de los objetos; template: bloque «Agua y humedad»; ac.json: puddle→wet. Tests: sin fallas nuevas.
- 00:45 test155: 7 vistas OK (menú AC tapa parte; el talud lejano sigue bajo). test156: agua en cunetas visible pero continua y negra → agua.js: menos y más cortos, menos hondos, textura más clara. app.js: dxtWet (suelo mojado según clima).
- 01:00 test157 OK (sin charcos en cámara: pocos; suelo más oscuro con lluvia). entorno.js: [RAIN_FX] en ext_config (dinámico con el clima de CSP). agua.js: probabilidad de charco en cuneta 0,3→0,45.
- 01:10 test158 OK. agua.js: orilla de barro (ditchbot, mojado) alrededor de cada charco de cuneta. Tarea 10 ya existía (rgmask FL + HUM). Tarea 11 pospuesta (riesgo).
- 01:30 test159/160 OK (export, instalación, capturas). En test160 los objetos NAT no se distinguen claramente en las vistas (mezclados con matas); los charcos puestos a mano se ven como manchas oscuras en la calzada. Verificación de objetos: por KN5 (test148).
