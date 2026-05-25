from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.services.runpod_model_catalog import build_runpod_storage_estimate  # noqa: E402
from backend.services.runpod_model_catalog import list_runpod_model_catalog  # noqa: E402
from backend.services.runpod_model_catalog import list_runpod_upscaler_catalog  # noqa: E402


def build_manifest(include_optional: bool = False) -> dict:
    estimate = build_runpod_storage_estimate()
    models = list_runpod_model_catalog()
    upscalers = list_runpod_upscaler_catalog()
    first_ids = set(estimate.get("public_first_download_ids") or estimate["recommended_first_download_ids"])
    items = []
    for item in [*models, *upscalers]:
        priority = str(item.get("download_priority") or "optional")
        selected = item.get("id") in first_ids or (include_optional and priority == "optional")
        items.append(
            {
                "id": item.get("id"),
                "label": item.get("label"),
                "repo": item.get("repo"),
                "storage_path": item.get("storage_path"),
                "estimated_size_gb": item.get("estimated_size_gb"),
                "download_priority": priority,
                "access": item.get("access"),
                "requires_hf_token": bool(item.get("requires_hf_token")),
                "selected_for_first_bootstrap": bool(selected),
                "license_note": item.get("license_note"),
                "notes": item.get("notes"),
            }
        )
    selected_items = [item for item in items if item["selected_for_first_bootstrap"]]
    return {
        "recommended_network_volume": {
            "plan_id": estimate["recommended_plan_id"],
            "size_gb": 200,
            "estimated_monthly_usd": 14.0,
            "mount_path": "/runpod-volume",
            "note": "Create in the same datacenter as the RunPod endpoint. Volumes can grow later; do not start oversized.",
        },
        "storage_estimate": estimate,
        "public_bootstrap_estimated_gb": round(
            sum(float(item.get("estimated_size_gb") or 0) for item in selected_items),
            1,
        ),
        "token_required_first_download_ids": estimate.get("token_required_first_download_ids", []),
        "items": items,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Print the conservative LillyCompanion RunPod model bootstrap manifest.")
    parser.add_argument("--include-optional", action="store_true", help="Include optional/deferred lanes in the selected set.")
    parser.add_argument("--pretty", action="store_true", help="Pretty-print JSON for review.")
    args = parser.parse_args()
    print(json.dumps(build_manifest(include_optional=args.include_optional), indent=2 if args.pretty else None))


if __name__ == "__main__":
    main()
