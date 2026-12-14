# Optimización de texturas — plan de implementación (10/12/2026)

**Estado: EXPERIMENTAL, apagado por defecto. Ningún perfil es el predeterminado.** La exportación de siempre sale byte a byte igual. Está probado: sin `texOpt`, `texOptApply`/`texDedupe` devuelven los mismos bytes.

## Cómo está hecho (ya en el código)
- `S.texOpt` es opcional y se guarda en el proyecto como `texOpt`. Proyectos viejos o sin el campo = `null` = texturas originales. Al cargar un proyecto nunca se agrega `texOpt`.
- Reglas por nombre de textura (`'rs_*'` admite prefijo):
  - `mip1`: quita el nivel superior. Ancho y alto a la mitad, usando el mip **ya codificado** del original, sin recodificar.
  - `w/2` / `h/2`: mitad de un eje. Decodifica la DXT1, promedia y recodifica con el **mismo** `dxt1Encode` del generador.
  - `dedupe: true`: si una textura es byte a byte igual a otra ya escrita, el material apunta a la primera (`texAlias`). En su lugar va un DDS de 4×4 sin uso, para no reescribir el contador de texturas del KN5.
- `S.texOptLog` registra cada cambio (antes y después). Lo guarda el script de variantes en `docs/evidence/texturas/*_log.json`.
- Las texturas originales no se tocan en disco. Todo ocurre al escribir el KN5: deshacer = sacar `texOpt` del proyecto.

## Perfiles propuestos
**No se implementan como opción visible hasta tener validación en AC.**

| Perfil | Reglas | Estado |
|---|---|---|
| Calidad original (default) | ninguna | vigente |
| Equilibrado | `dedupe` | candidato: no cambia ni un píxel (mismos bytes), solo deja de repetir copias |
| Compacto | `dedupe` + las reductoras que Lucas apruebe en la comparación (`TEXTURE_OPTIMIZATION_COMPARISON.md`) | pendiente de validación visual |

Cada perfil fija: resolución (por las reglas), compresión (se mantiene la del original: DXT1 o BGRA32), mipmaps (`mip1` conserva la cadena; `w/2`/`h/2` la regenera hasta 4 px) y recursos afectados (por nombre). Las hojas no cambian (ver opción C en la comparación).

## Pasos para activarlo (cuando Lucas autorice)
1. Selector «Peso del ZIP» en Exportación · Avanzado (V2) y en «Opciones de exportación» (clásica), que escribe `S.texOpt`. Default = Calidad original.
2. Mostrar el tamaño real medido del último ZIP y el ahorro.
3. Tests:
   - `tests/texopt.test.js` (helpers DDS, default sin cambios);
   - `tools/pipeline/check_texopt_zips.py` (sin referencias faltantes, sin materiales a placeholders, misma geometría, mismos materiales y texturas, mipmaps presentes);
   - una exportación por perfil en el pipeline de la PC.

## Hallazgo aparte (bug que ya existía): CORREGIDO 10/12
Exportar dos veces la misma pista cambiaba las normales de unos 7 vértices en 74 mallas de suelo.

**Causa:** el paso «normales promediadas en las uniones» guardaba el resultado en `m.n`. En la exportación siguiente, `Core.computeNormals(m)` devolvía ese `m.n` ya promediado y se volvía a promediar.

**Arreglo:** se guarda la normal propia original (`m.__nOrig`) y el promedio se calcula siempre desde ella.

**Verificado:** dos exportaciones seguidas dan la sección de nodos idéntica (`2dc6f24803`), la misma que antes daba la primera exportación.

**Aparte:** `ml_det_v6_firme*` y `ml_t_nm` varían entre generaciones distintas (no entre exportaciones). No es un problema de exportación; queda registrado.
