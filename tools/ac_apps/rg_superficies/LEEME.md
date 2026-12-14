# RG Superficies (app Lua de CSP) — telemetría de superficies por rueda

Solo lectura: no toca la física del auto ni de la pista. Requiere CSP con apps Lua.

Instalar: copiar esta carpeta a `assettocorsa\apps\lua\rg_superficies\`. En AC, abrir la app «RG Superficies» desde la barra de apps.
Cada sesión graba `apps\lua\rg_superficies\logs\rg_superficies_<fecha>.csv` a 20 muestras por segundo: tiempo, distancia, posición en el tramo,
km/h, pedales, volante y, por rueda (FL, FR, RL, RR): tipo y sector de superficie que AC detecta, agarre de la superficie (`surfaceGrip`),
suciedad de la cubierta, patinamiento longitudinal y angular, `ndSlip` y velocidad angular.

Estado: IMPLEMENTADO, NO PROBADO EN AC. Los campos que la versión de CSP no tenga quedan vacíos (no se inventan).
Análisis: `python -m tools.pipeline.analizar_rg_superficies <csv>` (agarre medio por superficie y tramo).
