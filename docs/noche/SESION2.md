# Sesión 2 (07/12) — checkpoint
| Ítem | Estado | Evidencia |
|---|---|---|
| Paisaje regional (estepa Río Grande / ecotono Tolhuin): lomas, montículos, cañadones, vegas; arranca después del talud y llega al 100 % a 45 m; mismo relieve en el terreno lejano | IMPLEMENTADO Y PROBADO EN EXPORT (KN5 test162: terreno 45–150 m cambia; test163: los bajos ×0,4 para no dejar el camino en terraplén). Visualmente sutil en la largada | test161–163 |
| Charcos "invisibles" — causa | ENCONTRADA: estaban exportados (cuneta a 3,7 m del auto, normales arriba, 5 cm sobre el fondo); el material 'wet' los confundía con tierra mojada → clase 'agua' especular; nivel 5–13 cm | KN5 test162, test163 |
| Charcos en cámara | PARCIAL: la vista 'charcos' no los muestra todavía (matas de la cuneta los tapan / encuadre) | test164/165 |
| Huellas: física | YA EXISTÍA: franjas físicas huella firme (GRAVEL μ0,85) / normal (GRAVELN 0,79) / suelta (LOOSE 0,78) | core.js FAM/BKEY |
| Huellas: aspecto | IMPLEMENTADO: calco más claro (+12 %) con variación de tono y alfa más suave | test162+ |
| RainFX con lluvia | NO COMPROBADO: con clima tipo 7 + __CM_RAIN_AMOUNT/WETNESS/WATER 0,7 el cielo cambia pero el suelo no se moja en esta instalación (CSP sin RainFX activo o controlador de clima 'base') | test164/165 |
| Pendientes | difuminado con máscara 2D (splat), perfil adaptativo, cámara de objetos, quitar menú AC, PBR normal/roughness | — |
