import base64
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from backend.services import avatar_assets, comfy_workflows, memory_store, realtime_voice, runpod_image, session_store
from backend.services.session_store import load_session_history


class ProviderServiceTests(unittest.TestCase):
    def test_runpod_status_masks_key_and_reports_missing_endpoint(self):
        with patch.object(
            runpod_image,
            "load_config",
            return_value={
                "runpod": {
                    "enabled": True,
                    "api_key": "rpa_secret",
                    "endpoint_id": "",
                    "base_url": "https://api.runpod.ai/v2",
                    "default_workflow": "lilly_flux_lora_portrait",
                }
            },
        ):
            status = runpod_image.runpod_status()

        self.assertTrue(status["enabled"])
        self.assertTrue(status["has_api_key"])
        self.assertFalse(status["configured"])
        self.assertNotIn("rpa_secret", str(status))
        self.assertIn("lilly_flux_lora_portrait", status["workflows"])
        self.assertGreaterEqual(len(status["workflows"]), 8)
        self.assertTrue(status["lora_registry"])
        self.assertTrue(status["model_catalog"])
        self.assertTrue(status["upscaler_catalog"])
        self.assertIn("model_key", status["workflows"]["lilly_flux_lora_portrait"])

    def test_runpod_submit_uses_endpoint_without_exposing_key(self):
        response = Mock()
        response.raise_for_status.return_value = None
        response.json.return_value = {"id": "job_123", "status": "IN_QUEUE"}
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(
                runpod_image,
                "load_config",
                return_value={
                    "runpod": {
                        "api_key": "rpa_secret",
                        "endpoint_id": "endpoint_123",
                        "base_url": "https://api.runpod.ai/v2",
                        "default_workflow": "lilly_flux_lora_portrait",
                        "result_dir": tmpdir,
                    }
                },
            ), patch.object(runpod_image.requests, "post", return_value=response) as post:
                result = runpod_image.submit_comfy_job(
                    prompt="adult fictional companion portrait",
                    client_metadata={
                        "job_kind": "expression",
                        "character_id": "jane",
                        "expression_key": "blush",
                    },
                )
                self.assertTrue(Path(result["local_record"]["path"]).exists())

            self.assertEqual(result["id"], "job_123")
            self.assertEqual(post.call_args.args[0], "https://api.runpod.ai/v2/endpoint_123/run")
            self.assertEqual(post.call_args.kwargs["headers"]["Authorization"], "Bearer rpa_secret")
            self.assertIn("workflow", post.call_args.kwargs["json"]["input"])
            self.assertEqual(
                post.call_args.kwargs["json"]["input"]["metadata"]["client"]["expression_key"],
                "blush",
            )
            self.assertEqual(
                post.call_args.kwargs["json"]["input"]["metadata"]["client"]["character_id"],
                "jane",
            )
            self.assertIn("local_record", result)

    def test_runpod_submit_blocks_workflow_missing_endpoint_checkpoint(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(
                runpod_image,
                "load_config",
                return_value={
                    "runpod": {
                        "api_key": "rpa_secret",
                        "endpoint_id": "endpoint_123",
                        "base_url": "https://api.runpod.ai/v2",
                        "default_workflow": "lilly_sdxl_lora_portrait",
                        "result_dir": tmpdir,
                        "installed_checkpoints": ["sd_xl_base_1.0.safetensors"],
                    }
                },
            ), patch.object(runpod_image.requests, "post") as post:
                with self.assertRaisesRegex(ValueError, "realvisxl_v5_fp16.safetensors"):
                    runpod_image.submit_comfy_job(
                        prompt="portrait",
                        workflow_id="lilly_sdxl_realvisxl_private",
                    )

        post.assert_not_called()

    def test_runpod_status_persists_completed_outputs(self):
        status_response = Mock()
        status_response.raise_for_status.return_value = None
        status_response.status_code = 200
        status_response.json.return_value = {
            "id": "job_456",
            "status": "COMPLETED",
            "output": {"image_base64": base64.b64encode(b"fake-png" * 40).decode("ascii")},
        }
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(
                runpod_image,
                "load_config",
                return_value={
                    "runpod": {
                        "api_key": "rpa_secret",
                        "endpoint_id": "endpoint_123",
                        "base_url": "https://api.runpod.ai/v2",
                        "default_workflow": "lilly_flux_lora_portrait",
                        "result_dir": tmpdir,
                    }
                },
            ), patch.object(runpod_image.requests, "get", return_value=status_response):
                result = runpod_image.get_job_status("job_456")
                self.assertTrue(Path(result["local_record"]["assets"][0]["path"]).exists())
                saved_record = Path(result["local_record"]["path"]).read_text(encoding="utf-8")
                self.assertNotIn(status_response.json.return_value["output"]["image_base64"], saved_record)

        self.assertEqual(result["status"], "COMPLETED")
        assets = result["local_record"]["assets"]
        self.assertEqual(len(assets), 1)
        self.assertNotIn(status_response.json.return_value["output"]["image_base64"], str(result))
        self.assertIn("base64 image omitted", str(result))

    def test_runpod_missing_remote_job_is_persisted_as_expired(self):
        missing_response = Mock()
        missing_response.status_code = 404
        missing_response.json.return_value = {"error": "not found"}
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(
                runpod_image,
                "load_config",
                return_value={
                    "runpod": {
                        "api_key": "rpa_secret",
                        "endpoint_id": "endpoint_123",
                        "base_url": "https://api.runpod.ai/v2",
                        "default_workflow": "lilly_flux_lora_portrait",
                        "result_dir": tmpdir,
                    }
                },
            ), patch.object(runpod_image.requests, "get", return_value=missing_response):
                result = runpod_image.get_job_status("missing_job")
                refreshed = runpod_image.list_local_jobs()

        self.assertEqual(result["status"], "EXPIRED_OR_PURGED")
        self.assertIn("purged", result["error"])
        self.assertEqual(refreshed[0]["status"], "EXPIRED_OR_PURGED")
        self.assertNotIn("rpa_secret", str(result))

    def test_comfy_payload_substitutes_prompt_controls_and_loras(self):
        with patch.object(
            comfy_workflows,
            "load_config",
            return_value={
                "runpod": {
                    "default_workflow": "lilly_flux_lora_portrait",
                    "workflows": {
                        "lilly_flux_lora_portrait": {
                            "label": "Flux LoRA portrait",
                            "model_family": "flux",
                            "workflow_file": "workflows/comfyui/lilly_flux_lora_portrait.json",
                            "supports_loras": True,
                        }
                    },
                }
            },
        ):
            payload = comfy_workflows.build_runpod_comfy_payload(
                prompt="portrait prompt",
                negative_prompt="bad hands",
                workflow_id="lilly_flux_lora_portrait",
                seed=123,
                width=768,
                height=1024,
                steps=18,
                cfg=4.0,
                loras=[{"id": "realism", "label": "Realism", "path": "https://example.test/lora.safetensors", "scale": 0.8}],
            )

        workflow = payload["input"]["workflow"]
        self.assertEqual(workflow["6"]["inputs"]["text"], "portrait prompt")
        self.assertEqual(workflow["7"]["inputs"]["text"], "bad hands")
        self.assertEqual(workflow["31"]["inputs"]["seed"], 123)
        self.assertEqual(workflow["31"]["inputs"]["steps"], 18)
        self.assertEqual(workflow["31"]["inputs"]["cfg"], 4.0)
        self.assertEqual(workflow["40"]["inputs"]["width"], 768)
        self.assertEqual(workflow["40"]["inputs"]["height"], 1024)
        self.assertEqual(payload["input"]["lora_stack"][0]["model_family"], "flux")
        self.assertEqual(payload["input"]["metadata"]["workflow_id"], "lilly_flux_lora_portrait")
        self.assertIn("workflow_sha256", payload["input"]["metadata"])
        self.assertIn("workflow_version", payload["input"]["metadata"])

    def test_runpod_network_volume_listing_is_sanitized(self):
        response = Mock()
        response.raise_for_status.return_value = None
        response.json.return_value = [
            {
                "id": "vol_123",
                "name": "lilly-models",
                "size": 250,
                "dataCenterId": "US-KS-2",
                "internalPath": "/secret/path",
            }
        ]
        with patch.object(
            runpod_image,
            "load_config",
            return_value={"runpod": {"api_key": "rpa_secret", "endpoint_id": "endpoint_123"}},
        ), patch.object(runpod_image.requests, "get", return_value=response):
            volumes = runpod_image.list_network_volumes()

        self.assertEqual(volumes[0]["id"], "vol_123")
        self.assertNotIn("internalPath", volumes[0])
        self.assertNotIn("rpa_secret", str(volumes))

    def test_runpod_storage_estimate_has_budget_sane_plans(self):
        estimate = runpod_image.build_runpod_storage_estimate([])

        self.assertEqual(estimate["recommended_plan_id"], "balanced_200gb")
        plans = {plan["id"]: plan for plan in estimate["plans"]}
        self.assertEqual(plans["starter_100gb"]["estimated_monthly_usd"], 7.0)
        self.assertEqual(plans["core_150gb"]["estimated_monthly_usd"], 10.5)
        self.assertEqual(plans["balanced_200gb"]["estimated_monthly_usd"], 14.0)
        self.assertEqual(plans["full_250gb"]["estimated_monthly_usd"], 17.5)
        self.assertFalse(plans["balanced_200gb"]["can_shrink_later"])
        self.assertIn("qwen_image_edit_identity", estimate["recommended_first_download_ids"])
        self.assertIn("qwen_image_edit_identity", estimate["public_first_download_ids"])
        self.assertIn("flux1_kontext_dev_edit", estimate["token_required_first_download_ids"])
        self.assertNotIn("flux1_kontext_dev_edit", estimate["public_first_download_ids"])

    def test_comfy_profile_defaults_and_lora_validation(self):
        with patch.object(
            comfy_workflows,
            "load_config",
            return_value={
                "runpod": {
                    "default_workflow": "lilly_flux_fast_draft",
                    "workflows": {
                        "lilly_flux_fast_draft": {
                            "label": "Flux fast draft",
                            "model_family": "flux",
                            "workflow_file": "workflows/comfyui/lilly_flux_lora_portrait.json",
                            "supports_loras": True,
                            "generation_defaults": {"width": 640, "height": 896, "steps": 14, "cfg": 3.5},
                        }
                    },
                }
            },
        ):
            payload = comfy_workflows.build_runpod_comfy_payload(prompt="draft portrait")
            validation = comfy_workflows.validate_runpod_comfy_request(
                workflow_id="lilly_flux_fast_draft",
                loras=[{"label": "Wrong family", "path": "https://example.test/lora.safetensors", "modelFamily": "sdxl"}],
            )

        self.assertEqual(payload["input"]["width"], 640)
        self.assertEqual(payload["input"]["height"], 896)
        self.assertEqual(payload["input"]["steps"], 14)
        self.assertFalse(validation["ok"])
        self.assertIn("uses flux", validation["errors"][0])

    def test_local_lora_import_copies_file_and_preserves_metadata(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            source = root / "sample.safetensors"
            source.write_bytes(b"fake safetensors payload")
            config = {"avatar": {"lora_library": [], "lora_selection": []}}

            def apply_mutator(mutator):
                return mutator(config)

            with patch.object(avatar_assets, "ROOT_DIR", root), patch.object(
                avatar_assets, "load_config", return_value=config
            ), patch.object(avatar_assets, "mutate_config", side_effect=apply_mutator):
                result = avatar_assets.import_local_lora_file(
                    source_path=str(source),
                    label="Sample Local",
                    scale=0.7,
                    category="identity",
                    model_family="sdxl",
                )

            imported_path = Path(result["preset"]["path"])
            self.assertTrue(imported_path.exists())
            self.assertTrue(imported_path.name.endswith("_sample.safetensors"))
            self.assertEqual(result["preset"]["category"], "identity")
            self.assertEqual(result["preset"]["modelFamily"], "sdxl")
            self.assertTrue(result["preset"]["installed"])
            self.assertEqual(result["selection"][0]["hash"], result["preset"]["hash"])

    def test_fal_lora_nsfw_payload_uses_configured_safety_checker_flag(self):
        with patch.object(
            avatar_assets,
            "load_config",
            return_value={"avatar": {"nsfw_enable_safety_checker": False}},
        ):
            payload = avatar_assets._payload_for_model(
                "fal-ai/flux-lora",
                {"prompt": "adult fictional portrait", "negative_prompt": "bad anatomy"},
                loras=[{"path": "https://example.test/lora.safetensors", "scale": 0.8}],
            )
            non_lora_payload = avatar_assets._payload_for_model(
                "fal-ai/recraft-v3",
                {"prompt": "adult fictional portrait", "negative_prompt": "bad anatomy"},
                loras=[{"path": "https://example.test/lora.safetensors", "scale": 0.8}],
            )

        self.assertFalse(payload["enable_safety_checker"])
        self.assertEqual(payload["loras"][0]["path"], "https://example.test/lora.safetensors")
        self.assertNotIn("enable_safety_checker", non_lora_payload)
        self.assertNotIn("loras", non_lora_payload)

    def test_gpt_image_2_low_payload_uses_low_quality_and_reference_list(self):
        payload = avatar_assets._payload_for_model(
            "openai/gpt-image-2/edit",
            {
                "prompt": "same character, expression-only variant",
                "image_url": "https://example.test/reference.png",
                "negative_prompt": "bad anatomy",
            },
            loras=[{"path": "https://example.test/lora.safetensors", "scale": 0.8}],
        )

        self.assertEqual(payload["quality"], "low")
        self.assertEqual(payload["image_size"], "auto")
        self.assertEqual(payload["image_urls"], ["https://example.test/reference.png"])
        self.assertNotIn("image_url", payload)
        self.assertNotIn("negative_prompt", payload)
        self.assertNotIn("loras", payload)

    def test_xai_realtime_token_request_uses_server_key_only(self):
        response = Mock()
        response.raise_for_status.return_value = None
        response.json.return_value = {"value": "ephemeral_secret"}
        with patch.object(
            realtime_voice,
            "load_config",
            return_value={
                "voice_realtime": {
                    "enabled": True,
                    "provider": "xai",
                    "api_key": "xai_secret",
                    "model": "grok-voice-think-fast-1.0",
                    "voice": "eve",
                    "websocket_url": "wss://api.x.ai/v1/realtime",
                    "ephemeral_token_ttl_seconds": 300,
                }
            },
        ), patch.object(realtime_voice.requests, "post", return_value=response) as post:
            token = realtime_voice.create_xai_ephemeral_token()

        self.assertEqual(post.call_args.args[0], realtime_voice.XAI_CLIENT_SECRETS_URL)
        self.assertEqual(post.call_args.kwargs["headers"]["Authorization"], "Bearer xai_secret")
        self.assertEqual(token["client_secret"]["value"], "ephemeral_secret")
        self.assertEqual(token["browser_protocol_prefix"], "xai-client-secret.")
        self.assertNotIn("xai_secret", str(token))

    def test_xai_realtime_token_includes_requested_character_context(self):
        response = Mock()
        response.raise_for_status.return_value = None
        response.json.return_value = {"value": "ephemeral_secret"}
        with patch.object(
            realtime_voice,
            "load_config",
            return_value={
                "voice_realtime": {
                    "enabled": True,
                    "provider": "xai",
                    "api_key": "xai_secret",
                    "model": "grok-voice-think-fast-1.0",
                    "voice": "eve",
                    "websocket_url": "wss://api.x.ai/v1/realtime",
                    "ephemeral_token_ttl_seconds": 300,
                }
            },
        ), patch.object(
            realtime_voice,
            "load_character",
            return_value={"id": "jane", "name": "Jane", "system_prompt": "Jane is the active test companion."},
        ), patch.object(
            realtime_voice,
            "load_character_state",
            return_value={"trust": 0.2, "affection": 0.3, "energy": 0.7, "mood": "curious", "visual_state": {}},
        ), patch.object(
            realtime_voice,
            "build_shadow_memory_profile",
            return_value={"summary": "Jane remembers test-specific details.", "daily_notes": []},
        ), patch.object(
            realtime_voice,
            "load_session_history",
            return_value=[{"role": "user", "content": "this belongs to Jane"}],
        ), patch.object(realtime_voice.requests, "post", return_value=response):
            token = realtime_voice.create_xai_ephemeral_token(character_id="jane")

        self.assertEqual(token["character_id"], "jane")
        self.assertEqual(token["character_name"], "Jane")
        self.assertIn("Jane is the active test companion.", token["instructions"])
        self.assertIn("Jane remembers test-specific details.", token["instructions"])
        self.assertIn("this belongs to Jane", token["instructions"])

    def test_realtime_transcript_persists_to_chat_memory_and_mempalace(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            data_dir = Path(tmpdir) / "data"
            with patch.object(memory_store, "DATA_DIR", data_dir), patch.object(session_store, "DATA_DIR", data_dir):
                result = realtime_voice.persist_realtime_voice_transcript(
                    character_id="jane",
                    messages=[
                        {"role": "user", "text": "hey Jane, remember this live turn"},
                        {"role": "assistant", "text": "I remember this live voice turn."},
                    ],
                )
                history = load_session_history("jane")
                memories = memory_store.list_memories("jane", limit=10)

        self.assertTrue(result["ok"])
        self.assertEqual(result["saved_messages"], 2)
        self.assertEqual([item["role"] for item in history[-2:]], ["user", "assistant"])
        self.assertTrue(any("Live voice session captured" in item["summary"] for item in memories))
        self.assertTrue(result["mempalace"]["mempalace"]["export_exists"])


if __name__ == "__main__":
    unittest.main()
