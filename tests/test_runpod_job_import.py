from pathlib import Path

from PIL import Image

from backend.services import avatar_assets


def test_import_runpod_result_asset_copies_output_into_character_library(tmp_path, monkeypatch):
    monkeypatch.setattr(avatar_assets, "_resolve_asset_base_dir", lambda: tmp_path / "avatar_assets")
    source = tmp_path / "runpod-result.png"
    Image.new("RGB", (64, 96), (32, 24, 20)).save(source)

    asset = avatar_assets.import_runpod_result_asset(
        source_path=str(source),
        job_id="job-test-1",
        workflow_id="lilly_sdxl_realvisxl_private",
        prompt="same character, half-body portrait",
        tags=["canonical", "draft"],
        character_id="jane",
        slot="fullbody",
        kind="base",
    )

    assert asset["provider"] == "runpod"
    assert asset["model"] == "lilly_sdxl_realvisxl_private"
    assert asset["character_id"] == "jane"
    assert asset["asset_role"] == "draft_generation"
    assert asset["width"] == 64
    assert asset["height"] == 96
    assert Path(asset["local_path"]).exists()
    assert asset["source_url"].startswith("runpod://job-test-1/")


def test_import_runpod_expression_result_links_to_parent_slot(tmp_path, monkeypatch):
    monkeypatch.setattr(avatar_assets, "_resolve_asset_base_dir", lambda: tmp_path / "avatar_assets")
    source = tmp_path / "runpod-expression.png"
    Image.new("RGB", (64, 96), (40, 32, 28)).save(source)
    parent_image = tmp_path / "parent.png"
    Image.new("RGB", (64, 96), (25, 20, 18)).save(parent_image)
    parent = avatar_assets.import_runpod_result_asset(
        source_path=str(parent_image),
        job_id="job-parent",
        workflow_id="lilly_sdxl_realvisxl_private",
        prompt="parent",
        tags=["canonical"],
        character_id="jane",
        slot="fullbody",
        kind="base",
    )

    asset = avatar_assets.import_runpod_result_asset(
        source_path=str(source),
        job_id="job-expression",
        workflow_id="lilly_sdxl_realvisxl_private",
        prompt="blush expression",
        tags=["expression", "blush"],
        character_id="jane",
        slot="fullbody",
        kind="edit",
        parent_asset_id=parent["id"],
        expression_key="blush",
        talk_variant=True,
    )

    assert asset["provider"] == "runpod"
    assert asset["expression_key"] == "blush"
    assert asset["expression_variant_of"] == parent["id"]
    assert asset["talk_variant"] is True
    assert asset["parent_asset_id"] == parent["id"]
