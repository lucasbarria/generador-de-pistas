# UX V2 — Entrega final (Etapa F, 10/12/2026)

## Cómo abrir
- Clásica: `index.html`.
- V2: `index.html?ui=v2`.
- Diagnóstico: `index.html?ui=v2&diag=1` (o el botón «Diagnóstico», visible en Avanzado).

## Estado por etapa
| Etapa | Estado |
|---|---|
| A · Fase 1 | **APROBADO** (funcional automático); visual/AC PENDIENTE |
| B · Fase 2 | **APROBADO** (funcional automático); revisión humana de accesibilidad PENDIENTE |
| C · Auditoría V2 | **COMPLETA** (271 controles, 32 sin handler investigados, DOM viable) |
| D · Implementación V2 | **IMPLEMENTADO**, validado por tester funcional (39/39) |
| E · Validación | **APROBADO** en lo automatizable; humana PENDIENTE |
| F · Publicación | **PREPARADA, NO PUBLICADA** (falta autorización de Lucas) |

## Matriz de controles (271)
| Clasificación | n |
|---|---|
| Funcional confirmado | 31 |
| Funcional por delegación | 27 |
| Funcional indirectamente | 3 |
| Conectado no validado | 191 |
| Experimental | 18 |
| Obsoleto | 1 (`bordeOtra`, reemplazado por Variante) |
| Sin conexión | 0 |
| Pendiente | 0 |

## Preparación de publicación (sin desplegar)
- **Build:** `python3 build.py` → `index.html` + `version.json` (versión visible en el encabezado).
- **Tests:** ver `UX_V2_VALIDATION_REPORT.md`.
- **Secretos:** se buscaron tokens y claves en todos los archivos versionados (MLY, `ghp_`, AKIA, `sk-`, `api_key`): ninguno. El token Mapillary nunca entra en proyectos ni en el ZIP.
- **Recursos:** las texturas de la biblioteca ahora se piden a `assets/biblioteca/` (versionado, mismos archivos y tamaños que `docs/arboles/claude_v1/`). Si faltan, caen a la carpeta local. Con esto se resuelven los 404 que habría en GitHub Pages. Los OBJ ya usaban esa ruta.
- **Íconos de Leaflet:** `assets_ui/images/*.png` (Leaflet 1.9.4, BSD-2, del paquete npm oficial).
- **Despliegue (cuando Lucas lo autorice):** GitHub Pages sirve la rama configurada en el repositorio. El paso es hacer merge/push del `index.html` validado a la rama de Pages. **No hecho.**

## Pendientes que requieren a Lucas
1. Manejar `rio_grande_ux254` (todos los pisos), `ux255` (mojada) y revisar la sombra en huellas y los charcos (`ux256` aprobado en captura).
2. Probar la V2 (`?ui=v2`) y decidir si reemplaza a la clásica.
3. Prueba A/B en AC de las optimizaciones de tamaño de texturas (ZIP de ~250 MB cada 0,4 km).
4. Autorizar la publicación en GitHub Pages.
5. RBR: validar o seguir como experimental.
6. Prueba con 2–3 personas nuevas, si hay disponibles.
7. Autos FWD (`content/cars`, informe `INFORME_FWD_FISICAS_2.md`) y RainFX (pago, lo tiene que comprar él).
