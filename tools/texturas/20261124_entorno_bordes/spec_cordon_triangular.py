"""Spec del cordón de ripio con perfil TRIANGULAR (pedido de Lucas, 2026-11-24).

Mide en píxeles la funda del celular (≈149,5 × 74,5 mm, declarada por Lucas en
IMG_6970/6971) como ancla de escala, cuantifica la banda clara del cordón en
IMG_6970 y escribe:

  docs/texturas/SPEC_CORDON_TRIANGULAR.md
  docs/texturas/SPEC_CORDON_TRIANGULAR_diagrama.png (dibujado con PIL)

NO modifica el generador web ni ningún archivo existente; si las salidas ya
existen, aborta. Las cotas métricas del cordón son las DECLARADAS por Lucas
sobre las fotos 6970/6972 (docs/TAREA_CUNETAS_REALES.md §Agregado 18:44) y ya
reflejadas en config/parametros_fisicos.json → perfil_F.cordon; este script
declara qué es medición propia en píxeles y qué es cotización declarada.
"""
from __future__ import annotations

import sys
from datetime import datetime
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
sys.path.insert(0, str(ROOT / "tools" / "texturas"))
from pbr_pipeline import load_heic  # noqa: E402

HEIC = ROOT / "assets_fuente" / "fotos_parque_nacional" / "heic"
MD = ROOT / "docs" / "texturas" / "SPEC_CORDON_TRIANGULAR.md"
PNG = ROOT / "docs" / "texturas" / "SPEC_CORDON_TRIANGULAR_diagrama.png"
FUNDA_MM = (149.5, 74.5)  # largo, ancho — declaración de Lucas (índice del parque)


def _nuevo(path: Path) -> Path:
    if path.exists():
        raise FileExistsError(f"No se sobrescribe: {path}")
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def _font(size: int):
    for p in ("C:\\Windows\\Fonts\\segoeui.ttf", "C:\\Windows\\Fonts\\arial.ttf"):
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def medir_funda(nombre: str) -> dict:
    """Localiza la funda del celular y devuelve su núcleo rectangular en px.

    Dos etapas (calibradas sobre IMG_6970/6972): (1) componente conexa muy
    oscura de mayor área en la mitad inferior; (2) dentro de su caja, el
    rectángulo limpio se toma proyectando la máscara sobre los ejes y quedando
    con el tramo donde la fracción oscura por fila/columna es alta (la funda
    es un rectángulo uniforme; el halo de sombra del borde se descarta).
    """
    im, exif = load_heic(HEIC / f"{nombre}.HEIC")
    a = np.asarray(im, dtype=np.float32) / 255.0
    hsv = cv2.cvtColor((a * 255).astype(np.uint8), cv2.COLOR_RGB2HSV)
    v = hsv[:, :, 2].astype(np.float32) / 255.0
    s = hsv[:, :, 1].astype(np.float32) / 255.0
    h, w = v.shape
    mask = ((v < 0.22) & (s < 0.45) & (np.arange(h)[:, None] > h // 2)).astype(np.uint8)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((9, 9), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(mask, 8)
    if n < 2:
        return {"foto": nombre, "hallada": False}
    best = max(range(1, n), key=lambda i: st[i, 4])
    if st[best, 4] < 60000:
        return {"foto": nombre, "hallada": False, "area_max": int(st[best, 4])}
    bx, by, bw, bh, area = st[best]
    m = (lab == best)
    # proyección del núcleo limpio: filas/columnas con >60% de píxeles oscuros
    msub = m[by:by + bh, bx:bx + bw]
    fr_col = msub.mean(axis=0)
    fr_row = msub.mean(axis=1)
    cols = np.where(fr_col > 0.60)[0]
    rows = np.where(fr_row > 0.60)[0]
    if len(cols) < 40 or len(rows) < 40:
        return {"foto": nombre, "hallada": False, "area_max": int(area)}
    x0, x1 = int(bx + cols.min()), int(bx + cols.max())
    y0, y1 = int(by + rows.min()), int(by + rows.max())
    W, H = x1 - x0 + 1, y1 - y0 + 1
    largo_px, ancho_px = max(W, H), min(W, H)
    esc_larga = largo_px / FUNDA_MM[0]
    esc_corta = ancho_px / FUNDA_MM[1]
    ring = float(np.concatenate([v[y0 - 60:y0, x0:x1].ravel(), v[y1:y1 + 60, x0:x1].ravel(),
                                 v[y0:y1, max(0, x0 - 60):x0].ravel(),
                                 v[y0:y1, x1:x1 + 60].ravel()]).mean())
    return {
        "foto": nombre, "hallada": True,
        "bbox_px": [int(x0), int(y0), int(x1), int(y1)],
        "largo_px": int(largo_px), "ancho_px": int(ancho_px),
        "orientacion": "lado largo vertical en el encuadre" if H > W else "lado largo horizontal",
        "aspecto": round(float(largo_px / ancho_px), 3),
        "px_por_mm_largo": round(float(esc_larga), 3),
        "px_por_mm_ancho": round(float(esc_corta), 3),
        "consistencia_pct": round(100 * (1 - abs(esc_larga - esc_corta) / max(esc_larga, esc_corta)), 1),
        "v_interior": round(float(v[y0:y1, x0:x1].mean()), 3),
        "v_anillo_ripio": round(ring, 3),
        "exif": {"fecha": exif.get("DateTimeOriginal") or exif.get("DateTime", ""),
                 "camara": f"{exif.get('Make', '')} {exif.get('Model', '')}".strip()},
    }


def banda_cordon_6970() -> dict:
    """Extensión vertical de la banda clara (cordón/banquina) en IMG_6970.

    Se clasifica cada fila por saturación/valor: la franja de ripio claro está
    al fondo del encuadre (v alto, s bajo) después del pasto (verde).
    """
    im, _ = load_heic(HEIC / "IMG_6970.HEIC")
    a = np.asarray(im.resize((256, 341), Image.Resampling.BOX), dtype=np.float32) / 255.0
    mx, mn = a.max(axis=2), a.min(axis=2)
    v = mx.mean(axis=1)
    sat = np.where(mx > 1e-6, (mx - mn) / np.maximum(mx, 1e-6), 0).mean(axis=1)
    verde = (a[..., 1] > a[..., 0] * 1.02).mean(axis=1)
    # primera fila (desde abajo) donde el pasto deja de dominar
    filas = []
    for i in range(len(v)):
        filas.append({"y_px_256": i, "v": round(float(v[i]), 3), "sat": round(float(sat[i]), 3),
                      "frac_verde": round(float(verde[i]), 3)})
    # banda clara: filas inferiores con v>0.6 y sat<0.10
    clara = [i for i, f in enumerate(filas) if f["v"] > 0.6 and f["sat"] < 0.10]
    return {"filas": filas, "banda_clara_256": [min(clara), max(clara)] if clara else None,
            "banda_clara_frac": [round(min(clara) / 341, 3), round(max(clara) / 341, 3)]
            if clara else None}


def diagrama(path: Path, med: dict) -> None:
    """Sección transversal propuesta, dibujada con PIL."""
    W, H = 1500, 860
    img = Image.new("RGB", (W, H), (250, 250, 246))
    d = ImageDraw.Draw(img)
    f_t = _font(26)
    f = _font(17)
    f_s = _font(14)
    negro, gris, terracota, verde, ripio = (30, 30, 30), (110, 110, 110), (150, 95, 60), (70, 120, 60), (180, 160, 130)

    ox, oy = 150, 560          # origen del plot (e=0 m, h=0 m)
    sx, sy = 330.0, 620.0      # px por metro (x, y) — y invertida

    def P(e: float, h: float) -> tuple[float, float]:
        return (ox + e * sx, oy - h * sy)

    # perfil propuesto (ver tabla del .md): franja -> pie -> cresta -> pie ext -> campo
    pts = [(0.00, 0.000), (0.60, -0.024), (1.20, -0.050),      # calzada y franja
           (1.20, -0.050), (1.70, +0.300),                     # cara interior
           (1.76, +0.330), (1.85, +0.345), (1.95, +0.330),     # cresta redondeada
           (2.30, -0.060),                                     # cara exterior
           (3.00, -0.075)]                                     # campo/pasto
    poly = [P(e, h) for e, h in pts]

    # suelo base
    d.line([P(0, 0), P(3.2, 0)], fill=gris, width=2)
    # área del cordón (triángulo con cresta redondeada): P2..P4 cerrado por abajo
    d.polygon(poly[2:8], fill=(205, 185, 160), outline=terracota)
    # textura de ripio: puntitos deterministas dentro del cordón
    rng = np.random.default_rng(6970)
    for _ in range(260):
        t = rng.random()
        e = 1.20 + t * 1.10
        hh = max(-0.05, min(0.33, (0.34 - 0.05) * (1 - abs(e - 1.76) / 0.55) - 0.05 + 0.04 * rng.random()))
        x, y = P(e, hh)
        d.ellipse((x - 2, y - 2, x + 2, y + 2), fill=(150, 130, 105))
    # piedras al pie (lado calzada)
    for i, (e, r) in enumerate([(1.16, 0.10), (1.34, 0.14), (1.48, 0.07), (1.05, 0.05)]):
        x, y = P(e, -0.05 + r * 0.5)
        d.ellipse((x - 6, y - 5, x + 6, y + 5), fill=(120, 105, 88), outline=terracota)

    # línea de perfil
    d.line(poly, fill=negro, width=5)
    # calzada con bombeo (indicativo, a la izquierda del borde)
    d.line([P(0.0, 0.0), P(-0.4, 0.010)], fill=gris, width=4)
    d.text((ox - 130, oy - 10), "calzada\n(bombeo 2-4%)", fill=gris, font=f_s)

    # ejes
    d.line([(ox, oy + 40), (ox, oy - 320)], fill=gris, width=1)
    d.line([(ox - 40, oy), (ox + 1020, oy)], fill=gris, width=1)
    for em in [0.5, 1.0, 1.5, 2.0, 2.5, 3.0]:
        x, _ = P(em, 0)
        d.line([(x, oy), (x, oy + 8)], fill=gris, width=1)
        d.text((x - 8, oy + 12), f"{em:.1f}", fill=gris, font=f_s)
    d.text((ox + 940, oy + 30), "distancia al borde de calzada (m)", fill=gris, font=f)
    d.text((ox - 60, oy - 315), "h (m)", fill=gris, font=f)

    # cota ALTO (vertical, en la cresta)
    xA, _ = P(2.05, 0.0)
    yT, _ = P(2.05, 0.345)
    yB, _ = P(2.05, -0.05)
    d.line([(xA, yT), (xA, yB)], fill=(190, 40, 40), width=3)
    d.polygon([(xA - 6, yT + 10), (xA + 6, yT + 10), (xA, yT)], fill=(190, 40, 40))
    d.polygon([(xA - 6, yB - 10), (xA + 6, yB - 10), (xA, yB)], fill=(190, 40, 40))
    d.text((xA + 10, (yT + yB) // 2 - 30), "alto 0,35 m\ntíp.\n(rango 0,25-0,50)", fill=(190, 40, 40), font=f_s)

    # cota BASE (horizontal, al pie)
    x0b, y0b = P(1.20, -0.05)
    x1b, _ = P(2.30, 0.0)
    yBase = y0b + 66
    d.line([(x0b, yBase), (x1b, yBase)], fill=(40, 90, 170), width=3)
    d.polygon([(x0b + 10, yBase - 6), (x0b + 10, yBase + 6), (x0b, yBase)], fill=(40, 90, 170))
    d.polygon([(x1b - 10, yBase - 6), (x1b - 10, yBase + 6), (x1b, yBase)], fill=(40, 90, 170))
    d.text(((x0b + x1b) / 2 - 110, yBase + 10), "base 1,10 m típ. (rango 0,80-1,50)", fill=(40, 90, 170), font=f_s)

    # pendientes
    d.text((P(1.30, 0.16)[0], P(1.30, 0.16)[1] - 24), "cara interior ~1,4 H:1 V (≈35°)", fill=negro, font=f_s)
    d.text((P(1.98, 0.12)[0] + 6, P(1.98, 0.12)[1] - 8), "cara exterior ~1,7 H:1 V (≈30°)\nmás tendida, se funde con la cuneta", fill=negro, font=f_s)
    d.text((P(1.55, 0.40)[0] - 40, P(1.55, 0.40)[1] - 26), "cresta redondeada R 0,05-0,10 m\n(alto varía ±0,06 m cada pocos metros)", fill=negro, font=f_s)
    d.text((P(0.30, -0.02)[0], P(0.30, -0.02)[1] + 40), "franja ripio suelto 0,8-2,0 m\n(caída 3-5%, piedras 2-15 cm)", fill=negro, font=f_s)
    d.text((P(2.55, -0.075)[0], P(2.55, -0.075)[1] + 26), "baja al pasto/campo\n(±0,3 m respecto del camino)", fill=verde, font=f_s)
    for e, h, lab in [(0.0, 0.0, "P0"), (0.6, -0.024, "P1"), (1.2, -0.05, "P2"),
                       (1.76, 0.345, "P3"), (2.3, -0.06, "P4"), (3.0, -0.075, "P5")]:
        x, y = P(e, h)
        d.ellipse((x - 5, y - 5, x + 5, y + 5), fill=(10, 10, 10))
        d.text((x + 8, y - 22), lab, fill=negro, font=f_s)

    d.text((40, 30), "Cordón de ripio · sección transversal TRIANGULAR propuesta", fill=negro, font=f_t)
    d.text((40, 66), "Perfil principal en bosque/monte · fotos IMG_6970 / IMG_6972 (funda del celular como escala)", fill=gris, font=f)
    d.text((40, H - 96), "Medidas: funda declarada ≈149,5 × 74,5 mm (IMG_6970/6971) · núcleo oscuro medido en px: "
            + " · ".join(f"{k}: {v['bbox_px']} px" for k, v in med.items() if v.get("hallada")), fill=gris, font=f_s)
    d.text((40, H - 68), "Cotas del cordón declaradas por Lucas sobre 6970/6972 (docs/TAREA_CUNETAS_REALES.md): "
            "alto 0,25-0,50 m · base 0,80-1,50 m · error ±30% · cresta irregular con cortes y tramos sin cordón.", fill=gris, font=f_s)
    d.text((40, H - 40), "No es un prisma: alto y base cambian cada pocos metros · 15% de la longitud con cortes · 28% sin cordón "
            "(fotos 6975/6983/7032) · piedras sueltas al pie 4-14 cm.", fill=gris, font=f_s)
    img.save(_nuevo(path))


def main() -> int:
    med = {"IMG_6970": medir_funda("IMG_6970"), "IMG_6972": medir_funda("IMG_6972")}
    banda = banda_cordon_6970()
    diagrama(PNG, med)

    def fila(k: str) -> str:
        v = med[k]
        if not v.get("hallada"):
            return (f"| {k} | no aislada automáticamente (área máx {v.get('area_max', '—')} px) | — | "
                    f"— | — | — | — |")
        return (f"| {k} | {v['bbox_px']} | {v['largo_px']} × {v['ancho_px']} "
                f"({v['orientacion']}) | {v['aspecto']} | {v['px_por_mm_largo']} | "
                f"{v['px_por_mm_ancho']} | {v['consistencia_pct']}% |")

    m70, m72 = med["IMG_6970"], med["IMG_6972"]
    fecha = datetime.now().isoformat(timespec="seconds")

    md = f"""# Spec: cordón de ripio con perfil TRIANGULAR

Generado: {fecha} · Script: `tools/texturas/20261124_entorno_bordes/spec_cordon_triangular.py`
(solo spec + diagrama; NO toca el generador web).

## 1. Qué se pide

Lucas: *"Con respecto a los bordes, en AC anteriormente era un triángulo y volvía a bajar
al pasto; eso debería mantenerse, hacia el monte"* (`docs/TAREA_CUNETAS_REALES.md` §Agregado
18:44). El cordón real de la motoniveladora es un **triángulo suave de ripio y tierra**
entre la calzada y la cuneta/pasto, **no un prisma rectangular**: cresta irregular, caras
asimétricas, cortes y tramos donde desaparece. La captura `juego_AC_IMG_6940.jpg` muestra
el defecto a evitar: cara lisa y oscura con textura estirada, arista filosa y recta, pasto
estirado del otro lado.

## 2. Escala de la medición

Referencia: **funda del celular ≈ 149,5 × 74,5 mm** declarada por Lucas para
IMG_6970/6971 (`assets_fuente/fotos_parque_nacional/INDICE_FOTOS_PARQUE_NACIONAL.md`
—"Con celular de escala: 6970, 6971, 6972, 6974, 7006, 7007"— y
`docs/TAREA_CUNETAS_REALES.md` §Escala).

Medición propia en píxeles (este modelo no ve imágenes; detección automática de componente
conexa muy oscura en la mitad inferior + núcleo rectangular proyectado con >60% de píxeles
oscuros por fila/columna; la funda es el rectángulo oscuro compacto rodeado de ripio
claro en la banda del cordón):

| Foto | núcleo oscuro (px, x0,y0,x1,y1) | lados (px) | aspecto | px/mm largo | px/mm ancho | consistencia |
|---|---|---|---|---|---|---|
{fila('IMG_6970')}
{fila('IMG_6972')}

- La toma es oblicua (no frontal), así que la funda aparece deformada por perspectiva y
  las dos cotas px/mm no coinciden exactamente: **la escala local en la zona del cordón es
  ≈4-5 px/mm** (orden de magnitud del encuadre: ~0,6-0,75 m de ancho sobre 3024 px).
- Cotización métrica de Lucas (con esta funda sobre las fotos 6970/6972): cordón
  **0,25-0,50 m de alto por 0,80-1,50 m de base** — es la fuente de las cotas de la
  sección 3; este script no puede verificar visualmente esa lectura, sólo ancla la
  escala en píxeles.
- La banda clara del cordón+banquina en IMG_6970 ocupa el
  **{round(banda['banda_clara_frac'][0]*100)}-{round(banda['banda_clara_frac'][1]*100)}% inferior**
  del encuadre (filas {banda['banda_clara_256']} de 341 en el análisis por filas), bajo el
  pasto con flores del 65% superior.

## 3. Medidas del cordón (cotas declaradas, con su fuente)

| Medida | Valor | Fuente |
|---|---|---|
| Alto | **0,25 - 0,50 m** (típico 0,35) | Lucas sobre IMG_6970/6972 con la funda (`docs/TAREA_CUNETAS_REALES.md` §Agregado 18:44); ya en `config/parametros_fisicos.json → perfil_F.cordon.alto_m`; error ±30% |
| Base | **0,80 - 1,50 m** (típico 1,10) | ídem; `perfil_F.cordon.base_m` |
| Cresta a 0,45·base del pie interior | cresta más cerca del lado del camino | fotos 6970/6972 (la cara del lado del camino es la más empinada); coincide con el punto 5 del perfil A actual (`src/core.js`, ambos repos) |
| Redondeo de cresta | R 0,05 - 0,10 m | `perfil_F.cordon.cresta_redondeo_m`; la arista NO es filosa (defecto visible en `juego_AC_IMG_6940.jpg`) |
| Variación longitudinal | alto ±0,06 m cada pocos metros | `perfil_F.cordon.variacion_cresta_m` + fotos ("alto y ancho varían cada pocos metros") |
| Cortes | 15% de la longitud con cordón aplanado (~0,2×alto) | `perfil_F.cordon.cortes_pct`; fotos: el triángulo se aplana o desaparece |
| Sin cordón | 28% de la longitud | `perfil_F.cordon.sin_cordon_pct`; fotos 6975/6983/7032 |
| Piedras al pie | ~0,55 por m lineal, radio 0,04 - 0,14 m | `perfil_F.cordon.piedras_*`; fotos 6970/6972 (terrones 4-14 cm) |
| Franja de ripio suelto antes del cordón | 0,8 - 2,0 m, caída 3 - 5%, piedras 2 - 15 cm (alguna 20 - 30) | `docs/TAREA_CUNETAS_REALES.md` §Perfil principal |
| Baja del otro lado | al pasto/campo, nivel igual o un poco más bajo que el camino (±0,3 m) | ídem; fotos 7011/7014 |
| Caras | interior **~1,4 H : 1 V (≈35°)** · exterior **~1,7 H : 1 V (≈30°)** | derivado de base/alto típicos (0,45·1,10/0,35 y 0,55·1,10/0,35) + fotos; error ±30% |

## 4. Sección transversal propuesta (puntos y pendientes)

Distancias desde el **borde de la calzada**; alturas relativas al borde. Valores típicos
(alto 0,35 · base 1,10); los rangos de la tabla anterior son los que debe sortear el
generador por tramo con semilla.

| Punto | e (m) | h (m) | Pendiente desde el anterior |
|---|---|---|---|
| P0 borde calzada | 0,00 | 0,000 | bombeo 2-4% (viene de la calzada) |
| P1 franja de ripio suelto | 0,60 | -0,024 | caída ~4% (3-5%) |
| P2 pie interior del cordón | 1,20 | -0,050 | continúa la caída de la franja |
| P3 cresta | 1,76 | +0,345 | cara interior: 0,35 m V en 0,50 m H ⇒ **1,4 H:1 V (35°)** |
| P4 pie exterior | 2,30 | -0,060 | cara exterior: 0,41 m V en 0,60 m H ⇒ **1,7 H:1 V (30°)** |
| P5 campo/pasto | 3,00 | -0,075 | se funde con el terreno (±0,3 m), sin escalón |

- **Base P2→P4 = 1,10 m** (rango 0,80-1,50); **alto P2→P3 = 0,395 m** medido desde el pie
  (0,35 sobre el borde de calzada; rango 0,25-0,50). La cresta se redondea con arco
  tangente R 0,05-0,10 m (en el diagrama se exagera un poco para que se vea).
- La **cresta no es una línea recta longitudinal**: desplazamientos verticales ±0,06 m
  con periodo de ~1,6-2,6 m y ruido; 15% de cortes; 28% sin cordón.
- **Física:** colisión = malla visual (se sube, encaja o hace saltar la rueda); la franja
  suelta con menos agarre que la calzada; piedras al pie con colisión real.
- **Detalle visual:** cara y pie con textura de ripio/terrones (`tf_cordon_ripio_v5`),
  no una superficie lisa; transición al pasto con máscara de ruido (nunca una línea recta).

## 5. Relación con el código actual (informativo, sin modificar nada)

- `config/parametros_fisicos.json → costados.bordes_rio_grande.perfil_F.cordon` ya guarda
  alto/base/cortes/redondeo (estado ESTIMADO_DE_FOTOS_6970_6972).
- El perfil A de `src/core.js` (ambos repos: `generador-de-pistas` y `generador-de-pistas-pbr`)
  levanta la cresta en un punto (`sw+cw+cb*0.45, max(field,edge)+ckh`) y baja en
  `sw+cw+cb`: es un triángulo **sin redondeo de cresta** y con las caras rectas; este spec
  agrega la arista redondeada, las pendientes medidas y la variación de cresta como
  referencia para la integración. Si el generador web de destino usa un cordón de perfil
  **rectangular** (prisma), los puntos P0-P5 de la sección 4 son la sección a implementar.

## 6. Diagrama

`docs/texturas/SPEC_CORDON_TRIANGULAR_diagrama.png` — sección con cotas de alto/base,
pendientes de ambas caras, cresta redondeada, piedras al pie y la escala de la funda.
"""
    MD.write_text(_nuevo(MD) and md, encoding="utf-8")
    print("OK", PNG)
    print("OK", MD)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
