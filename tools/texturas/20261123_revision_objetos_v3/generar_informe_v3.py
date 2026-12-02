"""Revisión v3 de objetos — informe corto con rutas y hashes.

Escribe SOLO en docs/texturas/20261123_revision_objetos_v3/INFORME_REVISION_v3.md.
No sobrescribe nada. Los hashes individuales de fotos/texturas quedan en los
manifiestos JSON; aquí se resumen y se listan hojas, scripts y metadatos.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path("C:/Users/Lucas/generador-de-pistas")
AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "tools" / "texturas"))
from pbr_pipeline import sha256_file  # noqa: E402

DOCS = ROOT / "docs" / "texturas" / "20261123_revision_objetos_v3"
SHEETS = ROOT / "docs" / "texturas" / "contact_sheets" / "revision_objetos_v3"
INFORME = DOCS / "INFORME_REVISION_v3.md"

FOTOS = json.loads((AQUI / "fotos_convertidas_v3.json").read_text(encoding="utf-8"))
TEX = json.loads((AQUI / "frag_texturas_v3b.json").read_text(encoding="utf-8"))
FRAG = json.loads((AQUI / "frag_v3.json").read_text(encoding="utf-8"))


def cuenta(ruta: Path, patron: str) -> int:
    return len(list(ruta.glob(patron))) if ruta.exists() else 0


def fila_hash(p: Path) -> str:
    return f"| `{p.relative_to(ROOT).as_posix()}` | `{sha256_file(p)}` |"


def main() -> None:
    if INFORME.exists():
        raise FileExistsError(f"No se sobrescribe: {INFORME}")
    DOCS.mkdir(parents=True, exist_ok=True)

    SEP = "-" * 78
    out = [
        "# Informe — revisión v3 de objetos (para revisión de Claude)", "",
        f"Fecha: 2026-11-23. Estado: **PARA REVISIÓN VISUAL DE CLAUDE — NO APROBADO**.", "",
        "Este agente **no puede ver imágenes**. Ninguna forma, color ni símbolo se declara",
        "correcto: todo lo producido acá es una propuesta para que Claude lo revise.",
        "No se abrió AC ni Chrome; no se tocó `-pbr`, `src/`, `config/`, `tests/`,",
        "`index.html`, `build.py`, `presets/`, `docs/evidence/`, RS_* ni ningún lote anterior.", "",
        "## 1. Cambios entregados", "",
        "- **Alcantarillas (3):** rehechas como cabezal de hormigón con boca circular",
        "  (aro texturizado, interior con textura de `IMG_6973`, caño corrugado corto,",
        "  aletas y talud semienterrado). Se eliminó el bloque blanco/negro anterior.",
        "- **Cartel:** rehecho con placa amarilla `IMG_6997` fijada al poste, borde negro",
        "  detrás de la cara y símbolo de curva/contracurva aproximado. El símbolo es un",
        "  trazado vectorial *descrito*, no un calco: Claude debe compararlo con la foto.",
        "- **Texturas:** 13 materiales v3b con parche fotográfico propio + desgaste/AO",
        "  determinista (albedo/normal/ORM en PNG y DXT1/BGRA). Se corrige el albedo casi",
        "  plano del lote anterior; el color se normalizó al muestreo de fotos propias.",
        "- **Resto de objetos:** formas aceptables de v2 conservadas, con desgaste/AO y",
        "  textura fotográfica aplicada; mojón, tranquera, poste, guardaganado y galpón",
        "  quedan marcados como mejorados pendientes de revisión.",
        "- **Funda del celular:** NO se rehace ni se toca; corrección `objetos_final_v2` intacta.",
        "- **Contexto:** ripio v4 sin funda (heredado), sin exposición especial.", "",
        "## 2. Estado por objeto", "",
        "| Objeto | Estado | Fotos propias |", "|---|---|---|",
    ]
    for nombre, d in FRAG["objetos"].items():
        ids = ", ".join(d.get("fotos") or []) or "NINGUNA"
        out.append(f"| `{nombre}` | {d.get('estado_revision', 'PENDIENTE_REVISION')} | {ids} |")
    out += ["", "**Pendientes explícitos de aprobación de Lucas/Claude:** `puente_bailey`,",
            "`puente_madera`. No se los declara aprobados bajo ningún concepto.", "",
            "## 3. Bloqueos y límites", "",
            "- Sin revisión visual de Claude no hay aprobación posible; este modelo solo",
            "  seleccionó recortes por densidad de color y reconstruyó formas por descripción.",
            "- `puente_madera` sigue **sin foto propia**: se reutilizó la paleta de tablones",
            "  de Bailey. Si Claude lo rechaza, hace falta una foto concreta del puente de madera.",
            "- Alcantarilla y cartel usan `IMG_6973` / `IMG_6997`; ambas existían en HEIC.",
            "  `IMG_6997` fue convertida recién en este lote (el informe anterior decía lo contrario).",
            "- La franja negra del borde del set sigue siendo artefacto conocido del render;",
            "  no es bloqueante para esta revisión, pero sigue pendiente del set.", "",
            "## 4. Rutas principales", "",
            f"- Hojas: `{SHEETS}` (`_INDICE.md` + 12 PNG).",
            f"- Texturas v3b: `{AQUI / 'frag_texturas_v3b.json'}`.",
            f"- Fotos PNG: `{AQUI / 'fotos_convertidas_v3.json'}`.",
            f"- Modelos FBX: `{ROOT / 'assets_fuente' / 'texturas_fotos' / '20261123_revision_objetos_v3' / 'modelos_v3'}`.",
            f"- Renders: `{AQUI / '_renders_v3'}`.",
            f"- Metadatos de render: `{AQUI / 'frag_v3.json'}`.",
            f"- Log de render: `{AQUI / '_render_v3.log'}`.", "",
            "## 5. Hashes", "",
            f"{SEP}", "",
            "### Manifiestos (hash de cada foto y textura dentro del JSON)", "",
            "| Archivo | SHA256 |", "|---|---|",
            fila_hash(AQUI / "fotos_convertidas_v3.json"),
            fila_hash(AQUI / "frag_texturas_v3b.json"),
            fila_hash(AQUI / "frag_v3.json"), "",
            "### Hojas de contacto", "",
            "| Archivo | SHA256 |", "|---|---|",
    ]
    for p in sorted(SHEETS.glob("*.png")):
        out.append(fila_hash(p))
    out += ["", "### Scripts nuevos", "", "| Archivo | SHA256 |", "|---|---|"]
    for p in sorted(AQUI.glob("*.py")):
        out.append(fila_hash(p))
    out += ["", "### Conteos", "",
            f"- Fotos PNG propias convertidas: {len(FOTOS['fotos'])} "
            f"(+ montaje `{FOTOS['montaje']['archivo']}`).",
            f"- Materiales v3b: {len(TEX['texturas'])} × 3 mapas × 2 formatos = "
            f"{len(TEX['texturas']) * 6} archivos.",
            f"- Objetos: {len(FRAG['objetos'])} × 3 LOD FBX + 2 renders LOD0 = "
            f"{len(FRAG['objetos']) * 5} archivos.",
            f"- Hojas: {cuenta(SHEETS, '*.png')}.", "",
            "Los hashes individuales de texturas/fotos/modelos/renders están en los tres",
            "manifiestos JSON listados arriba y en `frag_v3.json` (FBX y renders).", "",
            f"{SEP}", "",
            "**Veredicto de este agente: ninguno. Solicitud: revisión visual de Claude**",
            "**sobre las 12 hojas nuevas y, en particular, alcantarillas, cartel, Bailey**",
            "**y puente de madera.**"]
    INFORME.write_text("\n".join(out) + "\n", encoding="utf-8")
    print(f"[informe_v3] {INFORME}")


if __name__ == "__main__":
    main()
