import base64
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from backend.services import avatar_assets, comfy_workflows, memory_store, realtime_voice, replicate_image, runpod_image, session_store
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
                result = runpod_image.submit_comfy_job(prompt="adult fictional companion portrait")
                self.assertTrue(Path(result["local_record"]["path"]).exists())

            self.assertEqual(result["id"], "job_123")
            self.assertEqual(post.call_args.args[0], "https://api.runpod.ai/v2/endpoint_123/run")
            self.assertEqual(post.call_args.kwargs["headers"]["Authorization"], "Bearer rpa_secret")
            self.assertIn("workflow", post.call_args.kwargs["json"]["input"])
            self.assertIn("local_record", result)

    def test_runpod_status_persists_completed_outputs(self):
        status_response = Mock()
        status_response.raise_for_status.return_value = None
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

            self.assertEqual(result["status"], "COMPLETED")
            assets = result["local_record"]["assets"]
        self.assertEqual(len(assets), 1)

    def test_replicate_status_masks_token(self):
        with patch.object(
            replicate_image,
            "load_config",
            return_value={
                "replicate": {
                    "enabled": True,
                    "api_token": "r8_secret_token_12345",
                    "base_url": "https://api.replicate.com/v1",
                    "default_model": "replicate:aisha-ai-official/nsfw-flux-dev",
                },
                "avatar": {},
            },
        ), patch.object(replicate_image, "_first_env_value", return_value=None):
            status = replicate_image.replicate_status()

        self.assertTrue(status["configured"])
        self.assertNotIn("r8_secret_token_12345", str(status))
        self.assertEqual(status["default_model"], "replicate:aisha-ai-official/nsfw-flux-dev")

    def test_replicate_status_enables_when_avatar_endpoint_uses_replicate(self):
        with patch.object(
            replicate_image,
            "load_config",
            return_value={
                "replicate": {
                    "enabled": False,
                    "api_token": "",
                    "base_url": "https://api.replicate.com/v1",
                    "default_model": "replicate:aisha-ai-official/nsfw-flux-dev",
                },
                "avatar": {
                    "provider": "fal",
                    "default_model": "fal-ai/ideogram/character",
                    "nsfw_default_model": "replicate:aisha-ai-official/nsfw-flux-dev",
                    "edit_model": "fal-ai/flux-pro/kontext",
                    "nsfw_edit_model": "replicate:aisha-ai-official/nsfw-flux-dev",
                },
            },
        ), patch.object(replicate_image, "_first_env_value", return_value=None):
            status = replicate_image.replicate_status()

        self.assertTrue(status["enabled"])
        self.assertFalse(status["configured"])

    def test_replicate_prediction_uses_generic_endpoint_without_exposing_token(self):
        response = Mock()
        response.status_code = 201
        response.json.return_value = {"id": "pred_123", "status": "starting", "urls": {"get": "https://api.replicate.com/v1/predictions/pred_123"}}
        with patch.object(
            replicate_image,
            "load_config",
            return_value={
                "replicate": {
                    "api_token": "r8_secret_token_12345",
                    "base_url": "https://api.replicate.com/v1",
                    "input_defaults": {"width": 768, "height": 1024},
                },
                "avatar": {},
            },
        ), patch.object(replicate_image, "_first_env_value", return_value=None), patch.object(
            replicate_image, "_schema_input_keys", return_value={"prompt", "width", "height", "negative_prompt"}
        ), patch.object(
            replicate_image, "_latest_version_ref", return_value="aisha-ai-official/nsfw-flux-dev:version_123"
        ), patch.object(replicate_image.requests, "post", return_value=response) as post:
            result = replicate_image.create_prediction(
                model_id="replicate:aisha-ai-official/nsfw-flux-dev",
                prompt="adult fictional portrait",
                negative_prompt="bad anatomy",
            )

        self.assertEqual(result["id"], "pred_123")
        self.assertEqual(
            post.call_args.args[0],
            "https://api.replicate.com/v1/predictions",
        )
        self.assertEqual(post.call_args.kwargs["headers"]["Authorization"], "Bearer r8_secret_token_12345")
        self.assertEqual(post.call_args.kwargs["json"]["version"], "aisha-ai-official/nsfw-flux-dev:version_123")
        self.assertEqual(post.call_args.kwargs["json"]["input"]["prompt"], "adult fictional portrait")
        self.assertNotIn("r8_secret_token_12345", str(result))

    def test_avatar_generation_routes_replicate_endpoint(self):
        prediction = {"id": "pred_123", "status": "starting"}
        completed = {"id": "pred_123", "status": "succeeded", "output": ["https://example.test/out.jpg"]}
        with tempfile.TemporaryDirectory() as tmpdir:
            asset_root = Path(tmpdir) / "avatar_assets"
            with patch.object(
                avatar_assets,
                "load_config",
                return_value={"avatar": {"provider": "fal"}},
            ), patch.object(avatar_assets, "_resolve_asset_base_dir", return_value=asset_root), patch.object(
                avatar_assets, "create_prediction", return_value=prediction
            ) as create, patch.object(
                avatar_assets, "wait_for_prediction", return_value=completed
            ), patch.object(
                avatar_assets, "_download_image", return_value=asset_root / "lilly" / "replicate.jpg"
            ), patch.object(
                avatar_assets, "_validate_asset_image", return_value={"image_usable": True, "image_status": "ok", "image_mean_luminance": 42.0}
            ):
                asset = avatar_assets.generate_base_avatar(
                    "adult fictional portrait",
                    character_id="lilly",
                    nsfw=True,
                    base_model="replicate:aisha-ai-official/nsfw-flux-dev",
                )

        self.assertEqual(asset["provider"], "replicate")
        self.assertEqual(asset["model"], "replicate:aisha-ai-official/nsfw-flux-dev")
        self.assertEqual(create.call_args.kwargs["model_id"], "aisha-ai-official/nsfw-flux-dev")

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
