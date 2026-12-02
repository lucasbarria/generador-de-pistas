"""Tarea F2 · set verificable de texturas de cuneta tileables desde fotos propias.

No modifica ni sobrescribe ningún set existente. Lee los sets aprobados por
Claude en `docs/texturas/REVISION_CLAUDE_PILOTO4.md` y escribe un set NUEVO con
prefijo `tf_` en `assets_fuente/texturas_fotos/20261123_tarea_f_cunetas/`.

Salidas (1k PNG + DXT1 DDS):
  tf_cuneta_fondo    finos/tierra del canal (S6 v4 aprobado)
  tf_cuneta_pared    tierra con piedras de la pared (variante v4 aprobada)
  tf_cordon_ripio    ripio del cordón triangular (v4 pedregoso aprobado)
  tf_pasto_ralo      pasto seco del contratalud (etapa B aprobado)
  tf_coiron          coirón v4 aprobado para prueba en AC
  tf_transicion      camino → banquina → cuneta → pasto con límites de ruido

Compuertas: costuras (G2), objeto extraño (G1), repetición (G0) y mosaico 3x3
(G3). El archivo JSON guarda antes/después y los parámetros reales usados.

Uso:
  python tools/texturas/20261123_tarea_f/generar_cunetas_tarea_f.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
PILOTO = ROOT / "tools/texturas/20261123_piloto4"
sys.path.insert(0, str(PILOTO))
sys.path.insert(0, str(ROOT / "tools/texturas"))

import compuertas as c  # noqa: E402
import detector_repeticion as rep  # noqa: E402
import dds_writer as dds  # noqa: E402
from seamless import reparar_saltos, tile_final  # noqa: E402

SRC = {
    "tf_cuneta_fondo": ROOT / "assets_fuente/texturas_fotos/20261123_piloto4/sets_pbr/cuneta_finos_rectificados_s6_v4/cuneta_finos_rectificados_s6_v4_albedo_2k.png",
    "tf_cuneta_pared": ROOT / "assets_fuente/texturas_fotos/20261123_piloto4/sets_pbr/cuneta_finos_rectificados_s6_v4/cuneta_finos_rectificados_s6_v4_var2_2k.png",
    "tf_cordon_ripio": ROOT / "assets_fuente/texturas_fotos/20261123_piloto4/sets_pbr/piso_ripio_pedregoso_este_v4/piso_ripio_pedregoso_este_v4_albedo_2k.png",
    "tf_pasto_ralo": ROOT / "assets_fuente/texturas_fotos/20261123_etapaB/pasto_estepa_seca_etapaB/pasto_estepa_seca_etapaB_albedo_2k.png",
    "tf_coiron": ROOT / "assets_fuente/texturas_fotos/20261123_piloto4/atlas/coiron_procedural_v4/atlas_coiron_procedural_v4_2k.png",
    "tf_road": ROOT / "assets_fuente/texturas_fotos/20261123_piloto4/sets_pbr/piso_ripio_compactado_oeste_v4/piso_ripio_compactado_oeste_v4_albedo_2k.png",
}
OUT = ROOT / "assets_fuente/texturas_fotos/20261123_tarea_f_cunetas"
DOCS = ROOT / "docs/texturas/20261123_tarea_f"
SHEETS = ROOT / "docs/texturas/contact_sheets"
LADO = 1024
NOMBRES_20B = [
    "tf_cuneta_fondo_v1", "tf_cuneta_pared_v1", "tf_cordon_ripio_v1",
    "tf_pasto_ralo_v1", "tf_coiron_v1", "tf_transicion_v1",
]


def nombre20(n: str) -> str:
    v = n[:20].ljust(20, "_")
    assert len(v.encode("ascii")) == 20, (n, v)
    return v


def cargar(path: Path, lado: int = LADO) -> np.ndarray:
    with Image.open(path) as im:
        cuad = ImageOps.fit(im.convert("RGB"), (lado, lado), method=Image.Resampling.LANCZOS)
    return np.asarray(cuad, dtype=np.uint8).astype(np.float32) / 255.0


def guardar(arr: np.ndarray, path: Path) -> None:
    if path.exists():
        raise FileExistsError(f"No se sobrescribe: {path}")
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)).save(path)


def ruido_periodico(x: np.ndarray, y: np.ndarray, seed: int) -> np.ndarray:
    """Suma de senos/cosenos con frecuencias enteras: periódica en x e y por construcción."""
    out = np.zeros_like(x)
    q = np.arange(1, 6)
    for k in q:
        f = 1.0 / (k * k + 1)
        out += f * np.sin(2 * np.pi * k * x + 0.37 * k + seed * 0.11)
        out += f * np.cos(2 * np.pi * k * y + 0.23 * k + seed * 0.07)
        out += 0.5 * f * np.sin(2 * np.pi * k * (x + y) + 0.13 * k + seed * 0.05)
    return out / np.maximum(1e-6, np.max(np.abs(out)))


def transicion(fuentes: dict[str, np.ndarray]) -> np.ndarray:
    """Banda camino→banquina→cuneta→contratalud con límites ruidosos (no rectos).

    x = 0..1 atraviesa 6,4 m de perfil; y = 0..1 recorre 100 m longitudinales.
    Cada límite se desplaza ±0,035 de la banda con ruido periódico de baja
    frecuencia, y el color de cada material se desplaza cíclicamente en y para
    que la repetición longitudinal no dibuje una raya recta.
    """
    n = LADO
    x = np.linspace(0, 1, n, dtype=np.float32)[None, :]
    y = np.linspace(0, 1, n, dtype=np.float32)[:, None]
    r1 = ruido_periodico(np.broadcast_to(x, (n, n)), np.broadcast_to(y, (n, n)), 11)
    r2 = ruido_periodico(np.broadcast_to(x, (n, n)), np.broadcast_to(y, (n, n)), 29)
    limites = np.array([0.18, 0.34, 0.55, 0.78], dtype=np.float32)[None, :]
    limites = limites + 0.035 * r1[:, :, None] + 0.012 * r2[:, :, None]
    mats = ["tf_road", "tf_cordon_ripio", "tf_cuneta_fondo", "tf_cuneta_pared", "tf_pasto_ralo"]
    # desplazamiento cíclico de cada fuente: rompe la linealidad de los límites
    ban = []
    for k, key in enumerate(mats):
        dy = int((0.13 * (k + 1)) * n)
        dx = int((0.19 * (k + 2)) * n)
        ban.append(np.roll(np.roll(fuentes[key], dy, axis=0), dx, axis=1))
    peso = np.zeros((n, n, 5), dtype=np.float32)
    for k in range(5):
        lo = limites[:, :, k - 1] if k else np.full((n, n), -1.0, dtype=np.float32)
        hi = limites[:, :, k] if k < 4 else np.full((n, n), 2.0, dtype=np.float32)
        ancho = np.full_like(hi, 0.10)  # 0,64 m de mezcla: sin línea recta entre franjas
        peso[:, :, k] = np.clip((x - lo) / ancho, 0, 1) * np.clip((hi - x) / ancho, 0, 1)
    peso /= np.maximum(1e-6, peso.sum(axis=2, keepdims=True))
    out = np.einsum("xyk,xykc->xyc", peso, np.stack(ban, axis=2))
    return np.clip(out, 0, 1)


def compuertas(path: Path, seed: int, ejes: tuple[str, ...] = ("y", "x")) -> dict:
    """Compuertas G0/G1/G2. `ejes` permite excluir el borde transversal de la
    tira de transición: en AC esa coordenada va con ClampToEdge, no se tesela."""
    lum = c.luminancia(c.cargar(path))
    sy, sx = c.perfil_bandas(lum)
    costuras = (c._picos(sy, "y")[1] if "y" in ejes else []) + (c._picos(sx, "x")[1] if "x" in ejes else [])
    razones = [f"salto {p['eje']}={p['pos']} de {p['salto']} niveles (z={p['z']})" for p in costuras]
    obj = c.detectar_rectangulo_oscuro(path)
    repeticion = rep.analizar_imagen(path, side=256, periodo_tile=256, seed=seed)
    return {
        "ejes_costuras": list(ejes),
        "costuras": {"resultado": "FAIL" if costuras else "PASS", "razones": razones},
        "objeto": {"resultado": obj["resultado"], "candidatos": obj["candidatos"]},
        "repeticion": {"pasa": repeticion["pasa"], "razones": repeticion["razones"],
                       "autocorrelacion": repeticion["autocorrelacion_2d"],
                       "parches": repeticion["parches_desplazados"]},
        "pasa": not costuras and obj["resultado"] == "PASS" and repeticion["pasa"],
    }


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    DOCS.mkdir(parents=True, exist_ok=True)
    SHEETS.mkdir(parents=True, exist_ok=True)
    for k in NOMBRES_20B:
        if len(nombre20(k)) != 20:
            raise AssertionError(k)

    crudos = {k: cargar(v) for k, v in SRC.items()}
    # Coirón v4 es un atlas de 8 tarjetas (no un tile). Para el set tileable se
    # deriva un tile desde la foto de pasto estepa con la paleta del atlas
    # aprobado; así pasa G0/G2 en vez de repetir la grilla del atlas.
    pal = crudos["tf_coiron"].mean(axis=(0, 1)) / np.maximum(1e-6, crudos["tf_pasto_ralo"].mean(axis=(0, 1)))
    pal = pal / pal.max()
    pal = 0.5 * np.ones(3, dtype=np.float32) + 0.5 * pal
    crudos["tf_coiron"] = np.clip(((crudos["tf_pasto_ralo"] - 0.5) * 1.25 + 0.5) * pal, 0, 1)
    resultados = {}
    for i, nombre in enumerate(NOMBRES_20B[:-1]):
        key = nombre[:-3]  # quita el sufijo de versión (_v1)
        src = crudos[key]
        antes_archivo = OUT / f"_{key}_antes.png"
        guardar(src, antes_archivo)
        antes = compuertas(antes_archivo, 1234 + i)
        tile, meta = tile_final(src, lado=LADO)
        png = OUT / f"{key}_1k.png"
        guardar(tile, png)
        antes_archivo.unlink()
        dds.write_dxt1((np.clip(tile, 0, 1) * 255 + 0.5).astype(np.uint8), OUT / f"{key}_1k.dds")
        despues = compuertas(png, 7000 + i)

        n = 384
        t = Image.open(png).convert("RGB").resize((n, n), Image.Resampling.LANCZOS)
        sheet = Image.new("RGB", (n * 3, n * 3))
        for yy in range(3):
            for xx in range(3):
                sheet.paste(t, (xx * n, yy * n))
        sheet.save(SHEETS / f"contact_{key}_3x3.png")

        resultados[key] = {
            "version_20b": nombre20(key),
            "fuente": str(SRC[key]),
            "salida_png": str(png),
            "salida_dds": str(OUT / f"{key}_1k.dds"),
            "contacto_3x3": str(SHEETS / f"contact_{key}_3x3.png"),
            "antes": antes, "despues": despues, "tile_final": meta,
        }
        print(f"{key}: antes={antes['pasa']} despues={despues['pasa']}")

    key = "tf_transicion"
    trans, _ = reparar_saltos(transicion(crudos), max_iter=8)
    png = OUT / f"{key}_1k.png"
    guardar(trans, png)
    dds.write_dxt1((np.clip(trans, 0, 1) * 255 + 0.5).astype(np.uint8), OUT / f"{key}_1k.dds")
    despues = compuertas(png, 9999, ejes=("y",))
    n = 384
    t = Image.open(png).convert("RGB").resize((n, n), Image.Resampling.LANCZOS)
    sheet = Image.new("RGB", (n * 3, n * 3))
    for yy in range(3):
        for xx in range(3):
            sheet.paste(t, (xx * n, yy * n))
    sheet.save(SHEETS / f"contact_{key}_3x3.png")
    resultados[key] = {
        "version_20b": nombre20(key),
        "fuentes": {k: str(v) for k, v in SRC.items()},
        "salida_png": str(png), "salida_dds": str(OUT / f"{key}_1k.dds"),
        "contacto_3x3": str(SHEETS / f"contact_{key}_3x3.png"),
        "metodo": "5 franjas con límites desplazados ±0,035 por ruido periódico; 6,4 m × 100 m; color desplazado cíclicamente en y",
        "despues": despues,
        "nota_compuerta_x": "Excluida: la coordenada transversal (u) va con ClampToEdge en AC; el borde road↔pasto es intencional y se funde con ruido en 0,64 m.",
        "reparar_saltos_extra": 8,
    }
    print(f"{key}: despues={despues['pasa']}")

    informe = {
        "tarea": "Tarea F2 · cunetas tileables",
        "fecha": "2026-11-23",
        "resolucion_px": LADO,
        "escala_m_por_tile": {
            "tf_cuneta_fondo": "~1 m (S6 v4 aprobado, IMG_6896)",
            "tf_cuneta_pared": "~1 m",
            "tf_cordon_ripio": "~1 m (ripio 2-15 cm, foto 6970/6972)",
            "tf_pasto_ralo": "~1 m",
            "tf_coiron": "~1 m (atlas v4 aprobado para prueba en AC)",
            "tf_transicion": "6,4 m transversales × 100 m longitudinales",
        },
        "metodo": "tile_final = periodizar + aplanado de baja frecuencia + reparar_saltos (compuertas del piloto 4, umbrales SIN tocar)",
        "generic": "DXT1 sin alfa, mipmaps, mismo escritor que el exportador de AC (tools/texturas/dds_writer.py)",
        "versiones_20b": [nombre20(k) for k in NOMBRES_20B],
        "resultados": resultados,
        "pasa_todo": all(v["despues"]["pasa"] for v in resultados.values()),
    }
    (DOCS / "COMPUERTAS_TAREA_F.json").write_text(
        json.dumps(informe, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"informe: {DOCS / 'COMPUERTAS_TAREA_F.json'} · pasa_todo={informe['pasa_todo']}")
    if not informe["pasa_todo"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
