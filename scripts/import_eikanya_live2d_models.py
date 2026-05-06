from __future__ import annotations

import argparse
import json
import shutil
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
LIVE2D_ROOT = ROOT / "models" / "live2d"
VENDOR_ROOT = ROOT / "vendor_downloads" / "Eikanya_Live2d-model"
REPO = "Eikanya/Live2d-model"
BRANCH = "master"
TREE_URL = f"https://api.github.com/repos/{REPO}/git/trees/{BRANCH}?recursive=1"
RAW_BASE = f"https://raw.githubusercontent.com/{REPO}/{BRANCH}/"
RELEASE_ZIP_URL = "https://github.com/Eikanya/Live2d-model/releases/download/v1.0.0/live2dv3_web.zip"
USER_AGENT = "LillyCompanion-Live2D-importer"

LIVE2D_EXTENSIONS = {
    ".moc3",
    ".json",
    ".png",
    ".jpg",
    ".jpeg",
    ".webp",
}


def slug(value: str) -> str:
    cleaned = "".join(ch.lower() if ch.isascii() and ch.isalnum() else "_" for ch in value).strip("_")
    while "__" in cleaned:
        cleaned = cleaned.replace("__", "_")
    return cleaned or "live2d_model"


def request_bytes(url: str, *, retries: int = 3) -> bytes:
    last_error: Exception | None = None
    for attempt in range(retries):
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(request, timeout=45) as response:
                return response.read()
        except (urllib.error.URLError, TimeoutError) as exc:
            last_error = exc
            if attempt + 1 < retries:
                time.sleep(0.8 * (attempt + 1))
    raise RuntimeError(f"download failed: {url}") from last_error


def request_json(url: str) -> dict[str, Any]:
    return json.loads(request_bytes(url).decode("utf-8"))


def raw_url(repo_path: str) -> str:
    return RAW_BASE + urllib.parse.quote(repo_path, safe="/")


def read_model3_refs(model3_path: str, payload: dict[str, Any]) -> set[str]:
    model_dir = str(Path(model3_path).parent).replace("\\", "/")
    refs = payload.get("FileReferences", {}) if isinstance(payload, dict) else {}
    paths: set[str] = {model3_path}

    def add_ref(value: Any) -> None:
        if not isinstance(value, str) or not value.strip():
            return
        paths.add(f"{model_dir}/{value}".replace("\\", "/"))

    for key in ("Moc", "Physics", "Pose", "UserData", "DisplayInfo"):
        add_ref(refs.get(key))

    textures = refs.get("Textures", [])
    if isinstance(textures, list):
        for item in textures:
            add_ref(item)

    expressions = refs.get("Expressions", [])
    if isinstance(expressions, list):
        for item in expressions:
            if isinstance(item, dict):
                add_ref(item.get("File"))

    motions = refs.get("Motions", {})
    if isinstance(motions, dict):
        for group in motions.values():
            if not isinstance(group, list):
                continue
            for item in group:
                if isinstance(item, dict):
                    add_ref(item.get("File"))

    return paths


def tree_entries() -> tuple[list[dict[str, Any]], bool]:
    payload = request_json(TREE_URL)
    entries = payload.get("tree", [])
    if not isinstance(entries, list):
        return [], bool(payload.get("truncated"))
    return [entry for entry in entries if isinstance(entry, dict)], bool(payload.get("truncated"))


def candidate_sidecars(model_dir: str, entries: list[dict[str, Any]]) -> set[str]:
    prefix = model_dir.rstrip("/") + "/"
    sidecars: set[str] = set()
    for entry in entries:
        if entry.get("type") != "blob":
            continue
        path = str(entry.get("path") or "")
        if not path.startswith(prefix):
            continue
        suffix = Path(path).suffix.lower()
        name = Path(path).name.lower()
        if suffix in LIVE2D_EXTENSIONS or name.endswith((".model3.json", ".motion3.json", ".exp3.json")):
            sidecars.add(path)
    return sidecars


def write_downloaded_file(repo_path: str, source_dir: str, target_dir: Path) -> bool:
    relative = Path(repo_path).relative_to(source_dir)
    destination = target_dir / relative
    destination.parent.mkdir(parents=True, exist_ok=True)
    try:
        destination.write_bytes(request_bytes(raw_url(repo_path)))
        return True
    except RuntimeError:
        return False


def import_model3_from_tree(model3_path: str, entries: list[dict[str, Any]], *, dry_run: bool = False) -> dict[str, Any]:
    source_dir = str(Path(model3_path).parent).replace("\\", "/")
    model_stem = Path(model3_path).name.replace(".model3.json", "")
    target_id = f"eikanya_{slug(source_dir + '_' + model_stem)}"
    target_dir = LIVE2D_ROOT / target_id

    try:
        model3_payload = request_json(raw_url(model3_path))
    except (RuntimeError, json.JSONDecodeError) as exc:
        return {
            "id": target_id,
            "source": model3_path,
            "files": 0,
            "missing": [],
            "skipped": True,
            "invalid_model3": str(exc),
        }
    refs = read_model3_refs(model3_path, model3_payload)
    refs.update(candidate_sidecars(source_dir, entries))

    if dry_run:
        return {
            "id": target_id,
            "source": model3_path,
            "files_planned": len(refs),
            "skipped": target_dir.exists(),
        }

    if target_dir.exists():
        return {"id": target_id, "source": model3_path, "files": 0, "missing": [], "skipped": True}

    target_dir.mkdir(parents=True, exist_ok=False)
    missing: list[str] = []
    written = 0
    for repo_path in sorted(refs):
        if write_downloaded_file(repo_path, source_dir, target_dir):
            written += 1
        else:
            missing.append(repo_path)

    (target_dir / "_eikanya_provenance.json").write_text(
        json.dumps(
            {
                "source_repo": f"https://github.com/{REPO}",
                "source_branch": BRANCH,
                "source_model3": model3_path,
                "source_dir": source_dir,
                "license_note": "Repository has no GitHub license metadata; README warns to check license and not use commercially without rights.",
                "files_downloaded": written,
                "missing_files": missing,
            },
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    return {"id": target_id, "source": model3_path, "files": written, "missing": missing, "skipped": False}


def import_release_zip(*, dry_run: bool = False) -> list[dict[str, Any]]:
    VENDOR_ROOT.mkdir(parents=True, exist_ok=True)
    zip_path = VENDOR_ROOT / "live2dv3_web.zip"
    extract_dir = VENDOR_ROOT / "live2dv3_web_extracted"
    if not zip_path.exists() and not dry_run:
        zip_path.write_bytes(request_bytes(RELEASE_ZIP_URL))
    if dry_run:
        return [{"source": RELEASE_ZIP_URL, "skipped": zip_path.exists(), "dry_run": True}]

    if extract_dir.exists():
        shutil.rmtree(extract_dir)
    with zipfile.ZipFile(zip_path) as archive:
        archive.extractall(extract_dir)

    imported: list[dict[str, Any]] = []
    for model3_path in sorted(extract_dir.rglob("*.model3.json")):
        model_dir = model3_path.parent
        target_id = f"eikanya_release_{slug(model_dir.name)}"
        target_dir = LIVE2D_ROOT / target_id
        if target_dir.exists():
            imported.append({"id": target_id, "source": str(model3_path), "files": 0, "missing": [], "skipped": True})
            continue
        shutil.copytree(model_dir, target_dir)
        files = sum(1 for path in target_dir.rglob("*") if path.is_file())
        (target_dir / "_eikanya_provenance.json").write_text(
            json.dumps(
                {
                    "source_repo": f"https://github.com/{REPO}",
                    "source_release": RELEASE_ZIP_URL,
                    "source_model3": str(model3_path.relative_to(extract_dir)).replace("\\", "/"),
                    "license_note": "Repository has no GitHub license metadata; README warns to check license and not use commercially without rights.",
                    "files_downloaded": files,
                    "missing_files": [],
                },
                indent=2,
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        imported.append({"id": target_id, "source": str(model3_path), "files": files, "missing": [], "skipped": False})
    return imported


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description="Import compatible Eikanya Live2D Cubism 3 models into Lilly.")
    parser.add_argument("--skip-tree", action="store_true", help="Only import the latest compatible release zip.")
    parser.add_argument("--dry-run", action="store_true", help="Plan downloads without writing model files.")
    args = parser.parse_args()

    LIVE2D_ROOT.mkdir(parents=True, exist_ok=True)
    release_results = import_release_zip(dry_run=args.dry_run)
    entries: list[dict[str, Any]] = []
    tree_truncated = False
    tree_results: list[dict[str, Any]] = []
    if not args.skip_tree:
        entries, tree_truncated = tree_entries()
        model3_paths = sorted(
            str(entry.get("path") or "")
            for entry in entries
            if entry.get("type") == "blob" and str(entry.get("path") or "").endswith(".model3.json")
        )
        for model3_path in model3_paths:
            tree_results.append(import_model3_from_tree(model3_path, entries, dry_run=args.dry_run))

    summary = {
        "release_imports": release_results,
        "tree_truncated": tree_truncated,
        "tree_model3_imports": tree_results,
        "imported_or_present": sum(1 for item in release_results + tree_results if item.get("skipped") is False or item.get("skipped") is True),
        "created": sum(1 for item in release_results + tree_results if item.get("skipped") is False),
        "skipped_existing": sum(1 for item in release_results + tree_results if item.get("skipped") is True),
        "missing_file_count": sum(len(item.get("missing", [])) for item in release_results + tree_results),
    }
    print(json.dumps(summary, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
