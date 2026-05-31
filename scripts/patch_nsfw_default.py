"""Deterministic, idempotent patch: make the image pipeline NSFW-first.

The app runs on adult content, so NSFW is the DEFAULT. SFW becomes an explicit
opt-in (caller must pass nsfw=False). With nsfw defaulting True, build_pirate_prompt
stops force-appending "fully clothed, ..." and stops adding the
"nude, naked, topless, exposed breasts, exposed genitals, nsfw" negative block.

Run from repo root: python scripts/patch_nsfw_default.py
Prints a per-file before/after count and verifies each file still compiles.
"""
from __future__ import annotations

import py_compile
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

TARGETS = {
    ROOT / "backend" / "services" / "graydient_image.py": 3,   # draft, build, submit
    ROOT / "backend" / "api" / "image_jobs.py": 3,             # request models
}

OLD = "nsfw: bool = False"
NEW = "nsfw: bool = True"


def main() -> int:
    total_changed = 0
    for path, expected in TARGETS.items():
        text = path.read_text(encoding="utf-8")
        before_false = text.count(OLD)
        before_true = text.count(NEW)
        if before_false == 0:
            print(f"{path.name}: already NSFW-default ({before_true} '{NEW}', 0 '{OLD}') — skipped")
        else:
            new_text = text.replace(OLD, NEW)
            path.write_text(new_text, encoding="utf-8")
            after_false = new_text.count(OLD)
            after_true = new_text.count(NEW)
            changed = before_false
            total_changed += changed
            print(f"{path.name}: flipped {changed} (expected ~{expected}); now {after_true} '{NEW}', {after_false} '{OLD}'")
        # Compile-check every target regardless.
        py_compile.compile(str(path), doraise=True)
        print(f"  {path.name}: compiles OK")

    print(f"DONE: flipped {total_changed} default(s) to NSFW-first.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
