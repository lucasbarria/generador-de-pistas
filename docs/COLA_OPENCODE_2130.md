# Cola de tareas OpenCode — Claude 24/11 21:35 (pedido de Lucas: trabajar en paralelo)

Reglas: NO exportar ni instalar pistas nuevas hasta que Lucas autorice. Sin commits, sin cambiar de rama, sin tocar 7006/7007, PBR ni Parque Nacional, sin sobrescribir archivos existentes (versiones nuevas). AC solo con AC_EN_USO.lock libre y sin tocar race.ini/controls.ini personales. Usá subagentes en paralelo (uno por frente) y anotá cada cierre en INFORME_AGENTE_PRINCIPAL.md con horas reales.

Frente 1 — Clima `8_rio_grande_nublado_v2`: capturas sobre `rio_grande_bosque_03` (ya instalada) + panel vs 6872/6891. Criterios: sombra/sol en el camino ≥ 0,75; ningún píxel del camino > 235; cielo medio 170–215 con B−R +10/+30.

Frente 2 — Cuneta real en el generador (`docs/cuneta/TAREA_CUNETA_GENERADOR.md` + `CUNETA_ESPEC_v1.md`, maqueta aprobada por Lucas): cambiar el perfil en core.js (autoD hoy cava 0,38–0,60 m) por el bajo suave + cordón de la espec, variación a lo largo, fondo de ripio claro. Verificar en el visor 3D del generador y con sonda headless (pendientes máx., profundidades) SIN exportar. Capturas de visor vs 7013/7016/7040/7042.

Frente 3 — Lenga v5 en la biblioteca: `docs/arboles/claude_v1/L_REN_v5_10variantes.obj` (copas más abiertas) reemplaza a v4 en el catálogo como versión nueva (copiar a assets/biblioteca/, actualizar catalogo.json con v5 y dejar v4). Sonda: instanciasAMallas con v5, faltantes vacío.

Frente 4 — Piso S3: pasar G2 (costuras) sin bajar umbrales; revisión visual obligatoria (sin objetos extraños).

Frente 5 — Piso por zonas y huellas: distribución S1–S6 a lo largo del tramo (zonas de 80–400 m, transiciones mezcladas de 5–15 m), huellas lisas en las rodadas. Visor + sonda, sin export.

Pendiente de baja prioridad (NO empezar): `docs/TAREA_VELOCIDAD_GOL.md`.
