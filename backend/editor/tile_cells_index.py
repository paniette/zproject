"""Grilles rue/bâtiment/muraille (`cells`, lettres s, b, w) des tuiles, stockées dans frontend/public/packs-index.json."""
from __future__ import annotations

import json
import re
from pathlib import Path

import app_config

TILE_CATEGORY = "01.tiles"
INDEX_PATH = Path(app_config.BASE_DIR) / "frontend" / "public" / "packs-index.json"
_ROW = re.compile(r"^[sbw]{3}$")


def is_valid_cells(cells) -> bool:
    return isinstance(cells, list) and len(cells) == 3 and all(isinstance(r, str) and _ROW.match(r) for r in cells)


def _load_index() -> dict:
    if not INDEX_PATH.exists():
        return {"packs": []}
    with open(INDEX_PATH, encoding="utf-8") as f:
        return json.load(f)


def load_cells_by_path(pack_id: str) -> dict[str, list[str]]:
    pack = next((p for p in _load_index().get("packs", []) if p.get("id") == pack_id), None)
    if not pack:
        return {}
    return {
        asset["path"]: asset["cells"]
        for asset in pack.get("assets", {}).get(TILE_CATEGORY, [])
        if asset.get("cells")
    }


def save_tile_cells(pack_id: str, path: str, cells: list[str] | None) -> None:
    """Pose (ou retire si `cells` est None) la grille d'une tuile. Lève LookupError si la tuile est inconnue."""
    index = _load_index()
    pack = next((p for p in index.get("packs", []) if p.get("id") == pack_id), None)
    asset = next(
        (a for a in (pack or {}).get("assets", {}).get(TILE_CATEGORY, []) if a.get("path") == path),
        None,
    )
    if asset is None:
        raise LookupError(f"Tile not found in packs-index.json: {path}")

    if cells is None:
        asset.pop("cells", None)
    else:
        asset["cells"] = cells

    with open(INDEX_PATH, "w", encoding="utf-8") as f:
        json.dump(index, f, indent=2, ensure_ascii=False)
