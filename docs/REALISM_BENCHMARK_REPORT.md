# Informe de benchmark de realismo visual — Fase 2.2

Fecha de creación: 2026-11-22. Estado: **en curso — inventario técnico completado; comparativa visual pendiente de las 15 imágenes en local**.

## 0. Uso de este documento

Las 15 imágenes de la carpeta Drive son la **referencia técnica de realismo**, no fuente de
archivos. No se copian modelos, texturas, materiales ni elementos de terceros. El objetivo es
identificar qué características técnicas producen esa calidad y conseguir un nivel equivalente
con recursos, código y procedimientos propios.

Las conclusiones se integran al roadmap general (`PHASE_2_2_DELIVERY_PLAN.md`, sección 7) y se
actualizan a medida que avanza el desarrollo.

## 1. Estado de la referencia

| Campo | Valor |
|---|---|
| Referencia proporcionada | **15 imágenes JPG** (confirmado por el usuario: «Solo son las 15 imágenes») |
| URL Drive | `https://drive.google.com/drive/folders/14PdUJuUPgxjsty7JXTDWGO_QypN9gaH9?usp=drive_link` |
| Nombre de la carpeta | `Texturas` |
| Contenido real verificado | **15 archivos `.jpg`** (UUID como nombre), sin carpetas ni archivos de pista |
| Ruta local de las imágenes | **PENDIENTE** (ver sección 10) |
| SHA-256 de las imágenes | — |
| Versión de AC / CSP | Sin verificar para la referencia |

### Acceso a Drive (2026-11-22)

1. `webfetch` a la carpeta → redirige a sign-in; `embeddedfolderview` → **HTTP 401**.
2. El usuario eligió iniciar sesión en la pestaña abierta y **lo hizo**: la carpeta `Texturas` es
   ahora legible en el navegador (`title: "Texturas - Google Drive"`, `signedIn: true`).
3. Listado completo (con desplazamiento, sin filtros aplicados): **exactamente 15 JPG**. No hay
   `.zip`, `.rar`, carpeta NI archivo de pista de Assetto Corsa.
4. El usuario aclaró que **sólo las 15 imágenes** constituyen la referencia. No se sustituyó por
   otra pista (regla explícita).
5. La transferencia al entorno local falló por `fetch` directo (CORS) y por navegación a
   `drive.google.com/uc?export=download` (`ERR_FAILED`). El usuario indicó que **no se insista con
   ese mecanismo**. Queda preparado el procedimiento local (sección 10).

> No se realizará ninguna comparativa directa hasta tener las imágenes como archivos locales. El
> inventario técnico de capacidades propias (`REALISM_CAPABILITY_INVENTORY.md`) sí está completo.

## 2. Inventario de capacidades actuales

**Completado por el especialista en realismo:** `docs/REALISM_CAPABILITY_INVENTORY.md` (10
dimensiones × 6 categorías, con evidencia `archivo:línea` por característica).

| Dimensión | Conclusión dominante |
|---|---|
| Geometría de carretera | Cat. 2/3: peralte, cunetas y relieve PROVISIONALES; sin conducción validada. |
| Terreno y transiciones | Cat. 2/3/5: DEM ~30 m (externo), fusión implementada, sin medición de continuidad. |
| Superficies / PBR | Cat. 2/3/4/5: convención AO/rugosidad inferida; **no hay contrato PBR verificado**. Única cat. 1 = diagnóstico medido de píxeles (no promueve a PBR). |
| Vegetación | Cat. 2/3: LOD y semilla implementados; morfología estimada; sin captura revisada. |
| Objetos ambientales | Cat. 2/3/5: mallas propias simples; Overpass externo; sin modelos de alta fidelidad. |
| Iluminación / atmósfera | Cat. 2/3/5: visor con sombras PCF; HDRI externo; **clima lo impone AC/CSP**. |
| Detalles visuales | Cat. 2/3: huellas, baches y nidificación implementados con valores PROVISIONALES. |
| LOD / rendimiento | Cat. 2/4: mecanismos presentes; **sin perfil de FPS ni pops publicado**. |
| Exportación KN5 / AC / CSP | Cat. 2/3/5: escritor y ZIP implementados; **sin V1/V2**. |
| Trazabilidad | **Cat. 1** en taxonomía cerrada, SHA-256, esquema de evidencia y ancla geográfica. |

**Hallazgo central:** ninguna característica de **apariencia visual** alcanza la categoría
«implementado y VALIDADO». La categoría 1 aparece sólo en trazabilidad, esquema de evidencia y
diagnóstico medido de píxeles. La existencia de código no prueba que funcione: cada celda del
inventario distingue código de validación (`tests/...`) de registro de ejecución.

**Regla:** todo «VALIDADO» debe apoyarse en un registro de ejecución (test ejecutado, captura o
medición documentada), no en la mera existencia de código.

## 3. Principales diferencias de calidad

PENDIENTE de la comparativa con la referencia.

## 4. Las cinco mejoras de mayor impacto

Criterio: **impacto visual verificable × viabilidad web × reutilización general**. Se excluyen
soluciones específicas de un parque o tramo. Orden preliminar del especialista (a reordenar tras
la comparativa con las 15 imágenes):

1. **Captura visual repetible y verificable del visor.** Fijar cámara, HDRI y semilla; capturas por
   versión con métrica de diferencia de píxeles. Convierte afirmaciones de apariencia en evidencia.
   *Verificación:* capturas con diff + registro de ejecución.
2. **Contrato PBR verificable de extremo a extremo.** Sustituir la convención inferida R/G/B por una
   declaración comprobada y extenderla a los slots exportados, reutilizando `ao_diagnostic.js`.
   *Verificación:* canal medido con `match=true`, no `unknown`.
3. **Continuidad medible carretera–terreno.** Control con desnivel máximo entre borde de calzada y
   terreno a 1, 5 y 15 m por sector. *Verificación:* CSV de continuidad en el ZIP.
4. **Vegetación con variedad y LOD auditables.** Exponer densidad, altura y mezcla por regla general
   y emitir contadores por nivel (`n3d`, `nSimple`, `nCard`, `nLogs`, `nShrub`).
   *Verificación:* conteo por celda y captura en tres distancias.
5. **Parámetros PROVISIONALES → trazables.** Cada valor lleva token de taxonomía, fuente y fecha, y
   `MATERIALES.txt` exporta esa procedencia. *Verificación:* sin `PROVISIONAL` sin origen.

Nota: son mejoras de **verificación y trazabilidad** principalmente. Su prioridad definitiva puede
cambiar cuando se compare con las 15 imágenes; ninguna se declara implementada.

## 5. Recursos y dependencias externas

- Texturas del preset «Ripio – Río Grande»: ~35 MB descargados de GitHub (REPO_MEDIA), caché local.
- DEM: Copernicus GLO-30 / Terrarium vía API de imagery (HOT), ~30 m; Mapzen tiles descargados
  para el piloto (8 tiles, `suitableForRoadDetail=false`).
- OSM / Overpass y Mapillary: calles, objetos y fotos; requieren red y token para Mapillary.
- Three.js r128, OrbitControls 0.128.0, Leaflet 1.9.4 y JSZip 3.10.1 por CDN (ver auditoría W).
- CSP 0.2.11 instalado en AC; extensión `ext_config.ini` generada por la app.

## 6. Propuesta de implementación por etapas

PENDIENTE de la comparativa. Principios ya fijados:
- Instrumentar y medir antes de optimizar (auditoría W).
- Ninguna optimización reduce resolución, materiales ni precisión del GPS.
- Toda mejora entra al motor general, nunca como caso especial de Parque Nacional.

## 7. Criterios de aceptación y validación

1. Parque Nacional reconstruido con datos reales y trazabilidad de fuentes.
2. Pista exportada e instalada en Assetto Corsa.
3. Prueba real de conducción en el simulador.
4. Comparación visual con el benchmark en distintas zonas y condiciones.
5. Principales diferencias de calidad identificadas y corregidas.
6. Flujo completo verificado en un segundo tramo geográfico independiente.

V0 (técnica sin simulador) es ejecutable aquí; V1 (carga en AC) y V2 (conducción/fidelidad)
permanecen pendientes hasta ejecutarse. No se declara ninguna sin evidencia.

## 8. Riesgos técnicos y de rendimiento

- Coste concentrado en hilo principal: horneado de terreno/camino, DDS y KN5 (auditoría W).
- Dependencia CDN (Three.js r128 sin vendorizar) y APIs modernas sin fallback.
- Object URLs no sistemáticamente liberados (riesgo de retención, no fuga probada).
- Límite real de 20 km por tramo (`MAX_KM`, `src/app.js:135`): el piloto mide 18,95 km, cerca del límite.
- DEM ~30 m insuficiente para detalle de calzada: no se usa para cunetas/roderas/peralte.

## 9. Seguimiento de etapas

| Fecha | Hito | Resultado |
|---|---|---|
| 2026-11-22 | Objetivo incorporado; documento creado | Plan actualizado; especialista en realismo asignado |
| 2026-11-22 | Intento de acceso a Drive | 401 / sign-in; luego sesión iniciada; carpeta = 15 JPG |
| 2026-11-22 | Aclaración del usuario | La referencia son **sólo** las 15 imágenes; no insistir con Drive |
| 2026-11-22 | Inventario del especialista | `REALISM_CAPABILITY_INVENTORY.md` completado; comparativa pendiente |

## 10. Procedimiento para incorporar las referencias locales

Preparado para ejecutarse **sin volver a intentar acceso a Drive**. Pasos:

1. **Copiar** las 15 JPG a `C:\Users\Lucas\generador-de-pistas\docs\evidence\benchmark_ref\`
   (directorio de trabajo, no fuente de assets copiados al generador). Nombres de archivo
   exactos verificados en Drive:
   `4c1d5928-…`, `6fed9b88-…`, `9b9b236c-…`, `9cb372b6-…`, `82b415b9-…`, `400e1f71-…`,
   `2837f2e3-…`, `7355b726-…`, `61698067-…`, `a948c403-…`, `c0e9222f-…`, `c595bf0b-…`,
   `cccc7b82-…`, `d66e9406-…`, `eec6dc13-…` (todos `.jpg`).
2. **Calcular** SHA-256 de cada archivo y registrar tamaño, dimensiones y hash en
   `docs/evidence/benchmark_ref/MANIFEST.md`. La referencia es `observed`: no se inventa escala,
   especie ni geometría a partir de ella.
3. **Verificar** licencia/permiso de uso indicado por el usuario antes de cualquier reproducción.
   Las imágenes son referencia técnica: **no se copian** texturas ni elementos a la pista.
4. **Clasificar** cada imagen por contenido observable (vista desde vehículo / exterior / primer
   plano de material / vegetación / transición de terreno / iluminación). Si no es determinable,
   marcar `unknown`; nunca inferir.
5. **Seleccionar** posiciones/ángulos/condiciones comparables con Parque Nacional. Si una imagen
   no tiene contrapartida, documentar la diferencia; no forzar parejas.
6. **Capturar** en el generador y en AC las mismas vistas, con cámara/HDRI/semilla fijos
   (mejora n.º 1). Registrar versión de bundle, navegador, GPU y resolución.
7. **Comparar** por dimensión con criterios verificables (sección 7.2 del plan); actualizar
   «Principales diferencias de calidad» (sección 3) y reordenar las cinco mejoras (sección 4).
8. **Repetir** el flujo en Río Grande antes de declarar reutilización.

**Estado:** pasos 1–8 pendientes. La comparativa permanece `unknown` hasta ejecutarlos.
