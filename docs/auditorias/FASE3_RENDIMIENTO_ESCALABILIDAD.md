# FASE 3 — RENDIMIENTO Y ESCALABILIDAD

Fecha: 13/12/2026. Distingue **mediciones reales** (PC de Lucas, por la cola) de **mediciones en la nube** (Chrome headless sin GPU) y de **estimaciones**.

## 1. Exportación completa en la PC (medido)
- **Pistas:** proyectos sintéticos `perf3_Nkm` en Tierra del Fuego: eje con curvas suaves, vegetación activada, densidad 1,8. Para 0,53 km se usó `superficies_barro23`.
- **Código:** misión hasta E6 (commit «Mision E6» en la PC).
- **Tiempo de exportación:** desde que arranca `chrome_export` hasta que el ZIP queda escrito (generación, texturas, KN5 y ZIP).

| Tramo | Exportación | ZIP | KN5 principal | Mallas | Materiales | Texturas (en uso) | FPS en AC durante la captura (mediana / p10) |
|---|---|---|---|---|---|---|---|
| 0,53 km (`superficies_barro23`, test374) | 13,4 min | ~320 MB* | ~236 MB | 623 | 60 | 91 (71) | no medido |
| 1 km (`fase3b`) | 22,8 min | 306 MB | 222 MB | 625 | 72 | 100 (64) | 316 / 196 |
| 3 km (`fase3c`) | 60,4 min | 655 MB | 475 MB | 1 459 | 158 | 210 (125) | 310 / 173 |
| 5 km (`fase3d`) | 93,6 min | 1 004 MB | 732 MB | 2 405 | 244 | 320 (189) | 292 / 164 |
| 8 km | no medido (ver §4) | | | | | | |

\* El ZIP de 0,53 km es de test371/372, que fallaron por disco; la misma pista exportada en la nube pesó 171 MB (auditor, `/tmp/aud3`), así que el tamaño depende de la versión del código y de los recursos.

**Notas sobre los FPS:**
- Se midieron con `_tmp_e2e\fps_muestra.py` (`acpmf_graphics.packetId`) durante la captura automática, con las cámaras fijas de `vistas_huellon`.
- En las pistas sintéticas esas cámaras miran en buena parte al pasto, así que **no son FPS manejando**.
- Las ventanas en 0 son la carga de AC y no cuentan como frames.
- Con esas reservas: mediana 316 → 310 → 292 y p10 196 → 173 → 164 de 1 a 3 a 5 km (−8 % y −16 %).

**Escala (hecho, de la tabla):**
- El tiempo de exportación crece casi lineal: ~19 min/km a partir de 1 km (22,8 → 60,4 → 93,6 min).
- El ZIP crece ~175 MB/km y el KN5 ~125 MB/km (1 → 5 km: 306 → 1 004 MB y 222 → 732 MB).
- **Estimación:** 10 km tardaría ~3,3 h y pesaría ~2 GB de ZIP. Eso explica, al menos en parte, por qué la exportación de 20 km nunca terminó (REN-05). No se subió `MAX_KM`.

## 2. Visor 3D (medido en la nube, SwiftShader)
Ver `MEDICIONES_VISOR_REN.md`:
- Texturas referenciadas a 2 km: 2 589 → 152 MB después de REN-01.
- A 5 km: 225 MB.
- Heap de JS a 5 km: 2,5 GB.
- 10 km no se puede medir en la nube (sin memoria). Falta la prueba en la PC con el `index.html` local (V-05).

## 3. Cuellos de botella (hipótesis con evidencia parcial)
- **Exportación (~20 min/km):** es lo más lento. El log de `chrome_export` no separa etapas, así que no se puede saber qué parte domina; a partir de los tamaños, lo más probable es la codificación DDS y el ZIP. Hace falta instrumentar por etapa (`tools/ui_perf/perfilar_etapas.js` existe pero no se corrió en la PC).
- **Texturas 512×8192:** 18–22 por exportación, ~56 MB de VRAM por km (estimado por el agente de consola). No bloquean.
- **Mallas:** ~600 objetos por km. KN5 no admite instancing, por eso se fusionan; LOD en el KN5 queda pendiente (AC-09).

## 4. No medido y por qué
- **8 km:** a ~20 min/km serían ~2,7 h. El runner de la cola corta a las 3 h y el riesgo de quedarse sin disco o tiempo es alto. Se puede hacer con el límite del runner más alto, o partido.
- **RAM de la PC y VRAM en AC:** no hay herramienta de muestreo en la cola, solo FPS.
- **Carga del visor en la PC:** pendiente (V-05).

## 5. Recomendaciones
1. Instrumentar `chrome_export` por etapa antes de optimizar.
2. Medir la VRAM en AC con 3 y 5 km.
3. Probar el visor con 10 km en la PC.
4. No subir `MAX_KM` hasta que una exportación de 10 km termine en menos de 2 h.
