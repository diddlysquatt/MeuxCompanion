from __future__ import annotations

import json
import shutil
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
LIVE2D_ROOT = ROOT / "models" / "live2d"
INCOMING = LIVE2D_ROOT / "_incoming"


def _slug(value: str) -> str:
    cleaned = "".join(ch.lower() if ch.isalnum() else "_" for ch in value).strip("_")
    while "__" in cleaned:
        cleaned = cleaned.replace("__", "_")
    return cleaned or "live2d_model"


def _read_json(path: Path) -> dict:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def _referenced_files(model3_path: Path) -> set[Path]:
    model_dir = model3_path.parent
    data = _read_json(model3_path)
    refs = data.get("FileReferences", {}) if isinstance(data, dict) else {}
    files: set[Path] = {model3_path}

    for key in ("Moc", "Physics", "Pose", "UserData", "DisplayInfo"):
        value = refs.get(key)
        if isinstance(value, str):
            files.add(model_dir / value)

    textures = refs.get("Textures", [])
    if isinstance(textures, list):
        files.update(model_dir / str(item) for item in textures if str(item).strip())

    expressions = refs.get("Expressions", [])
    if isinstance(expressions, list):
        for item in expressions:
            if isinstance(item, dict) and item.get("File"):
                files.add(model_dir / str(item["File"]))

    motions = refs.get("Motions", {})
    if isinstance(motions, dict):
        for group in motions.values():
            if not isinstance(group, list):
                continue
            for item in group:
                if isinstance(item, dict) and item.get("File"):
                    files.add(model_dir / str(item["File"]))

    # Keep common sidecar folders together even when a model3 file omits references.
    for pattern in ("*.moc3", "*.cdi3.json", "*.physics3.json", "*.pose3.json", "*.userdata3.json"):
        files.update(model_dir.glob(pattern))
    for folder_name in ("textures", "texture", "motions", "motion", "expressions", "expression"):
        folder = model_dir / folder_name
        if folder.exists():
            files.update(path for path in folder.rglob("*") if path.is_file())

    return {path for path in files if path.exists()}


def import_incoming() -> list[tuple[Path, Path]]:
    INCOMING.mkdir(parents=True, exist_ok=True)
    moved: list[tuple[Path, Path]] = []
    for model3_path in sorted(INCOMING.rglob("*.model3.json")):
        target_name = _slug(model3_path.name.replace(".model3.json", ""))
        target_dir = LIVE2D_ROOT / target_name
        counter = 2
        while target_dir.exists():
            target_dir = LIVE2D_ROOT / f"{target_name}_{counter}"
            counter += 1
        target_dir.mkdir(parents=True, exist_ok=False)

        source_root = model3_path.parent
        for source in sorted(_referenced_files(model3_path)):
            relative = source.relative_to(source_root)
            destination = target_dir / relative
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(str(source), str(destination))
            moved.append((source, destination))

    return moved


if __name__ == "__main__":
    moved_files = import_incoming()
    print(f"Imported {len(moved_files)} Live2D files into {LIVE2D_ROOT}")
