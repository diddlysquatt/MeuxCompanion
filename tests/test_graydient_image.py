import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from PIL import Image

from backend.services import graydient_image


class GraydientImageTests(unittest.TestCase):
    def test_draft_pirate_image_prompt_uses_llm_and_sanitizes_output(self):
        character = {
            "id": "jane",
            "name": "Jane",
            "visual_notes": "brunette with natural smile, athletic build",
            "private_creator_notes": "DO NOT LEAK",
            "adult_confirmed": True,
        }
        with patch.object(graydient_image, "load_character", return_value=character), patch.object(
            graydient_image,
            "llm_chat",
            return_value="Prompt: /render <sdxl> Jane laughing in the neon kitchen, waist-up, same face, C:/Users/timse/secret.txt",
        ) as llm_chat:
            result = graydient_image.draft_pirate_image_prompt(
                character_id="jane",
                user_request="make a picture of this moment",
                nsfw=True,
                style_label="SDXL Character / SDXL Base",
                concept_tokens=["<sdxl>"],
                lora_tokens=["<hyperrealistic-detail-xl:0.25>"],
                framing_prompt="waist-up framing",
                recent_messages=[
                    {"role": "user", "text": "we are joking in the kitchen"},
                    {"role": "assistant", "text": "<<happy>> I am laughing with you."},
                ],
            )

        self.assertEqual(result["source"], "llm")
        self.assertIn("<sdxl>", result["prompt"])
        self.assertIn("<hyperrealistic-detail-xl:0.25>", result["prompt"])
        self.assertIn("Jane laughing", result["prompt"])
        self.assertNotIn("/render", result["prompt"])
        self.assertNotIn("C:/Users", result["prompt"])
        self.assertNotIn("DO NOT LEAK", result["prompt"])
        self.assertIn("kitchen", llm_chat.call_args.args[0][1]["content"])

    def test_draft_pirate_image_prompt_falls_back_without_private_notes(self):
        character = {
            "id": "jane",
            "name": "Jane",
            "visual_notes": "brunette companion",
            "private_creator_notes": "DO NOT LEAK",
            "adult_confirmed": True,
        }
        with patch.object(graydient_image, "load_character", return_value=character), patch.object(
            graydient_image, "llm_chat", side_effect=RuntimeError("provider offline")
        ):
            result = graydient_image.draft_pirate_image_prompt(
                character_id="jane",
                user_request="current scene",
                nsfw=False,
                concept_tokens=["<sdxl>"],
                recent_messages=[{"role": "assistant", "text": "private-ish mood but no raw secrets"}],
            )

        self.assertEqual(result["source"], "fallback")
        self.assertIn("Jane", result["prompt"])
        self.assertIn("<sdxl>", result["prompt"])
        self.assertNotIn("DO NOT LEAK", result["prompt"])
        self.assertNotIn("provider offline", result["prompt"])

    def test_pirate_prompt_excludes_private_notes_and_builds_command(self):
        character = {
            "id": "jane",
            "name": "Jane",
            "short_summary": "realistic brunette companion raw memory should stay private",
            "visual_notes": "19 year old brunette, half-body portrait, warm eyes",
            "private_creator_notes": "DO NOT LEAK",
            "adult_confirmed": True,
            "tags": ["realistic", "brunette"],
        }
        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                append_identity=True,
                character_id="jane",
                request="wearing a black evening dress, confident smile C:/Users/timse/secret.txt",
                nsfw=True,
            )

        self.assertEqual(prompt["provider"], "graydient")
        self.assertIn("/render", prompt["telegram_command"])
        self.assertNotIn("/project:", prompt["telegram_command"])
        self.assertNotIn("/project:", prompt["api_prompt"])
        self.assertIn("/images:1", prompt["telegram_command"])
        self.assertIn("Jane", prompt["api_prompt"])
        self.assertIn("confirmed adult brunette", prompt["api_prompt"])
        # Lean output: a short shot hint replaces the old composition paragraph,
        # and the single-subject phrase pile is gone. "multiple people" survives
        # only as the lean negative guard.
        self.assertIn("medium shot", prompt["api_prompt"])
        self.assertIn("multiple people", prompt["api_prompt"])
        self.assertNotIn("medium-shot composition", prompt["api_prompt"])
        self.assertNotIn("single complete subject per image", prompt["api_prompt"])
        self.assertNotIn("not a face-only crop", prompt["api_prompt"])
        self.assertNotIn("character sheet", prompt["api_prompt"])
        self.assertNotIn("raw memory", str(prompt).lower())
        self.assertNotIn("DO NOT LEAK", str(prompt))
        self.assertNotIn("C:/Users", str(prompt))
        self.assertIn("missing_provider_key", prompt["warnings"])

    def test_submit_without_token_persists_command_ready_job(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(
                graydient_image,
                "load_config",
                return_value={
                    "graydient": {
                        "api_key": "",
                        "result_dir": tmpdir,
                        "mode": "api",
                    }
                },
            ), patch.object(graydient_image, "load_character", return_value={"id": "jane", "name": "Jane"}):
                result = graydient_image.submit_pirate_render(
                    prompt="portrait in a rainy neon street",
                    character_id="jane",
                    tags=["pirate"],
                    postprocess_command="/download",
                )

            self.assertEqual(result["status"], "COMMAND_READY")
            self.assertTrue(Path(result["record_path"]).exists())
            self.assertIn("telegram_command", result["request"])
            self.assertEqual(result["request"]["postprocess_command"], "/download")
            self.assertNotIn("api_key", str(result).lower())

    def test_raw_command_submit_preserves_user_negative_block_but_strips_secrets(self):
        raw_command = (
            "/render /lpw <realvis5-xl> Jane in a neon room "
            "[[low quality, watermark]] /size:1024x1024 /steps:30 /sampler:dpm2m "
            "sk_1234567890abcdef1234567890abcdef"
        )
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(
                graydient_image,
                "load_config",
                return_value={
                    "graydient": {
                        "api_key": "",
                        "result_dir": tmpdir,
                        "mode": "api",
                    }
                },
            ), patch.object(graydient_image, "load_character", return_value={"id": "jane", "name": "Jane"}):
                result = graydient_image.submit_pirate_render(
                    prompt="ignored natural prompt",
                    character_id="jane",
                    raw_command=raw_command,
                    images=2,
                    auto_send=False,
                )

        command = result["request"]["telegram_command"]
        self.assertIn("[[low quality, watermark]]", command)
        self.assertIn("/sampler:dpm2m", command)
        self.assertIn("/size:1024x1024", command)
        self.assertNotIn("sk_123456", command)
        self.assertIn("[secret omitted]", command)
        self.assertTrue(result["raw"])
        self.assertEqual(result["request"]["images"], 2)

    def test_sfw_pirate_prompt_softens_adult_visual_notes(self):
        character = {
            "id": "jane",
            "name": "Jane",
            "visual_notes": "A sexy confirmed adult brunette with a big ass",
            "adult_confirmed": True,
        }
        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                append_identity=True,
                character_id="jane",
                request="non-explicit studio portrait",
                nsfw=False,
                route="skill",
            )

        command = prompt["telegram_command"].lower()
        self.assertIn("an attractive confirmed adult brunette", command)
        self.assertIn("curvy figure", command)
        self.assertNotIn("a attractive", command)
        self.assertNotIn("big ass", command)
        self.assertNotIn("sexy", command)

    def test_visual_identity_softens_braces_and_blocks_exaggerated_teeth(self):
        character = {
            "id": "jane",
            "name": "Jane",
            "visual_notes": "brunette with braces, natural face",
            "adult_confirmed": True,
        }
        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                append_identity=True,
                character_id="jane",
                request="medium-shot studio portrait, relaxed expression",
                nsfw=False,
            )

        command = prompt["telegram_command"].lower()
        # Brace softening in the positive identity is preserved.
        self.assertIn("natural mouth shape", command)
        self.assertNotIn("with braces", command)
        self.assertNotIn("orthodontic", command)
        # The teeth/braces negative pile is gone with the lean negative prompt.
        self.assertNotIn("visible braces", command)
        self.assertNotIn("oversized teeth", command)
        self.assertNotIn("exaggerated grin", command)

    def test_explicit_anime_defaults_override_backend_profile(self):
        character = {
            "id": "jane",
            "name": "Jane",
            "visual_notes": "brunette, expressive eyes",
            "adult_confirmed": True,
        }
        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                append_identity=True,
                character_id="jane",
                request="<noobai135v3-xl> medium-shot anime portrait",
                sampler="k_euler_a",
                steps=30,
                guidance=5.5,
                karras=False,
                clipskip=2,
            )

        command = prompt["telegram_command"]
        self.assertIn("/sampler:k_euler_a", command)
        self.assertIn("/steps:30", command)
        self.assertIn("/guidance:5.5", command)
        self.assertIn("/clipskip:2", command)
        self.assertNotIn("/karras", command)
        self.assertEqual(prompt["render_profile"]["sampler"], "k_euler_a")
        self.assertFalse(prompt["render_profile"]["karras"])

    def test_western_cartoon2_explicit_defaults_flow_through(self):
        # Western Cartoon 2.0 (<western-cartoon2-xl>, Event Horizon Cartoon,
        # Illustrious) ships frontend render defaults of Euler A / 28 steps /
        # CFG 4 / clipskip 2 (creator range: Euler a, 20-30 steps, CFG 3-5).
        # The backend has no marker for this token, so the explicit args from
        # the frontend catalog must win over any inferred profile.
        character = {
            "id": "jane",
            "name": "Jane",
            "visual_notes": "brunette, expressive eyes",
            "adult_confirmed": True,
        }
        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                append_identity=True,
                character_id="jane",
                request="<western-cartoon2-xl> expressive cartoon portrait, bold lineart",
                sampler="k_euler_a",
                steps=28,
                guidance=4,
                karras=False,
                clipskip=2,
            )

        command = prompt["telegram_command"]
        self.assertIn("<western-cartoon2-xl>", command)
        self.assertIn("/sampler:k_euler_a", command)
        self.assertIn("/steps:28", command)
        self.assertIn("/guidance:4", command)
        self.assertIn("/clipskip:2", command)
        self.assertNotIn("/karras", command)
        self.assertEqual(prompt["render_profile"]["sampler"], "k_euler_a")
        self.assertFalse(prompt["render_profile"]["karras"])

    def test_anime_concepts_default_to_euler_and_strip_photo_conflicts(self):
        character = {
            "id": "jane",
            "name": "Jane",
            "visual_notes": "brunette, expressive eyes",
            "adult_confirmed": True,
        }
        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                append_identity=True,
                character_id="jane",
                request="photorealistic SDXL single-subject image, <illustrious-guided-xl>, realistic skin texture, medium-shot portrait",
            )

        command = prompt["telegram_command"].lower()
        positive = command.split("[[", 1)[0]
        self.assertIn("/sampler:k_euler_a", command)
        self.assertIn("/steps:28", command)
        self.assertIn("/guidance:5", command)
        self.assertIn("/clipskip:2", command)
        self.assertIn("/nofix", command)
        self.assertNotIn("/karras", command)
        self.assertNotIn("photorealistic", positive)
        self.assertNotIn("realistic skin texture", positive)
        self.assertIn("high quality anime single-character art", positive)

    def test_pony_hybrid_prompt_uses_anime_grammar_and_stays_compact(self):
        character = {
            "id": "jane",
            "name": "Jane",
            "visual_notes": "brunette, expressive eyes",
            "adult_confirmed": True,
        }
        noisy_request = (
            "<duelpony-animix-xl>, full body visible, head to toe, one person only, "
            "anime girl named Jane, same person across images, consistent face, one person only, "
            "realistic skin texture, realistic hands"
        )
        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(character_id="jane", request=noisy_request, nsfw=True)

        command = prompt["telegram_command"].lower()
        positive = command.split("[[", 1)[0]
        self.assertEqual(prompt["render_profile"]["style"], "anime")
        self.assertIn("/sampler:k_euler_a", command)
        self.assertIn("/clipskip:2", command)
        self.assertIn("score_9, score_8_up, score_7_up", positive)
        self.assertIn("<duelpony-animix-xl>", positive)
        self.assertNotIn("high quality realistic single-subject", positive)
        self.assertNotIn("natural skin texture", positive)
        self.assertNotIn("realistic hands", positive)
        self.assertNotIn("viewpoint pulled far back", positive)
        self.assertEqual(positive.count("one person only"), 1)

    def test_sdxl_token_uses_clipskip_even_without_ui_defaults(self):
        character = {
            "id": "jane",
            "name": "Jane",
            "visual_notes": "brunette, expressive eyes",
            "adult_confirmed": True,
        }
        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                append_identity=True,
                character_id="jane",
                request="<sdxl> medium-shot portrait",
            )

        self.assertIn("/sampler:dpm2m", prompt["telegram_command"])
        self.assertIn("/karras", prompt["telegram_command"])
        # Realistic SDXL no longer emits /nofix.
        self.assertNotIn("/nofix", prompt["telegram_command"])
        self.assertIn("/clipskip:2", prompt["telegram_command"])
        self.assertEqual(prompt["render_profile"]["clipskip"], 2)

    def test_light_realistic_concepts_use_fast_low_guidance_profile(self):
        character = {
            "id": "jane",
            "name": "Jane",
            "visual_notes": "brunette, expressive eyes",
            "adult_confirmed": True,
        }
        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                append_identity=True,
                character_id="jane",
                request="<realvis4light-xl> candid studio photo, three-quarter body",
                route="render",
            )

        command = prompt["telegram_command"]
        self.assertIn("/sampler:dpm2m", command)
        self.assertIn("/steps:10", command)
        self.assertIn("/guidance:2", command)
        self.assertIn("/karras", command)
        self.assertNotIn("/nofix", command)
        self.assertEqual(prompt["render_profile"]["steps"], 10)

    def test_pie_route_uses_working_pony_command_shape(self):
        character = {
            "id": "jane",
            "name": "Jane",
            "visual_notes": "brunette, expressive eyes",
            "adult_confirmed": True,
        }
        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                append_identity=True,
                character_id="jane",
                request="fantasy forest character portrait",
                nsfw=False,
                route="pie",
            )

        command = prompt["telegram_command"]
        self.assertTrue(command.startswith("/render /size:"))
        self.assertIn("/sampler:k_euler_a", command)
        self.assertIn("/guidance:4.0", command)
        self.assertIn("/parser:new", command)
        self.assertIn("/clipskip:2", command)
        self.assertIn("<psytrip3-xl>", command)
        self.assertIn("<conceptpony-background-xl:1.0>", command)

    def test_prompt_unknown_slash_styles_are_plain_text_not_commands(self):
        character = {
            "id": "jane",
            "name": "Jane",
            "visual_notes": "brunette, expressive eyes",
            "adult_confirmed": True,
        }
        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                append_identity=True,
                character_id="jane",
                request="PIE/Pony /semi-real /Pony /Honeycomb portrait with soft light /size:1024x1024 /karras",
                nsfw=False,
                route="render",
            )

        command = prompt["telegram_command"]
        self.assertNotIn("/semi-real", command)
        self.assertNotIn("/Pony", command)
        self.assertNotIn("/Honeycomb", command)
        self.assertNotIn("/project:", command)
        self.assertNotIn("PIE/Pony", command)
        self.assertIn("PIE <pony>", command)
        self.assertIn("semi real <pony> <honeycomb> portrait", command)
        self.assertIn("/size:1024x1024", command)
        # User-typed render flags are stripped from the positive lane; the model
        # profile owns Karras. Pony/anime defaults intentionally keep it off.
        self.assertNotIn("/karras", command)

    def test_pirate_prompt_strips_user_negative_block_and_render_flags_from_positive(self):
        character = {
            "id": "jane",
            "name": "Jane",
            "avatar_prompt": "confirmed adult brunette, natural expression",
            "adult_confirmed": True,
        }
        noisy_request = (
            "/render /lpw <realvis5-xl>, full body, garden courtyard, soft daylight "
            "[[different person, wrong gender, face-only closeup, watermark]] "
            "/size:512x512 /steps:100 /guidance:13 /sampler:k_euler_a /images:12 /nofix /parser:new /karras"
        )
        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                append_identity=True,
                character_id="jane",
                request=noisy_request,
                route="render",
                sampler="dpm2m",
                steps=30,
                guidance=4.5,
                karras=True,
                images=4,
            )

        command = prompt["telegram_command"]
        positive = command.split("[[", 1)[0]
        negative_tail = command.split("[[", 1)[1]
        self.assertEqual(command.count("[["), 1)
        self.assertNotIn("/lpw <realvis5-xl>, /size", command)
        self.assertNotIn("/steps:100", positive)
        self.assertNotIn("/guidance:13", positive)
        self.assertNotIn("/sampler:k_euler_a", positive)
        self.assertNotIn("/images:12", positive)
        self.assertNotIn("/parser:new", positive)
        self.assertNotIn("different person", positive)
        self.assertNotIn("wrong gender", positive)
        self.assertIn("<realvis5-xl>", positive)
        self.assertIn("garden courtyard", positive)
        self.assertIn("/sampler:dpm2m", command)
        self.assertIn("/steps:30", command)
        self.assertIn("/guidance:4.5", command)
        self.assertIn("/images:4", command)
        self.assertIn("bad anatomy", negative_tail.lower())

    def test_pirate_prompt_supports_up_to_eight_images(self):
        character = {"id": "jane", "name": "Jane", "avatar_prompt": "confirmed adult brunette"}

        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                append_identity=True,
                character_id="jane",
                request="studio character sheet <animagine4-xl> <hyperrealistic-detail-xl:0.25>",
                nsfw=False,
                route="render",
                images=12,
            )

        self.assertEqual(prompt["images"], 8)
        self.assertIn("/images:8", prompt["telegram_command"])
        self.assertIn("<animagine4-xl>", prompt["telegram_command"])
        self.assertIn("<hyperrealistic-detail-xl:0.25>", prompt["telegram_command"])
        self.assertNotIn("/images:12", prompt["telegram_command"])

    def test_anime_concepts_use_anime_render_defaults(self):
        character = {"id": "jane", "name": "Jane", "avatar_prompt": "confirmed adult brunette"}

        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                append_identity=True,
                character_id="jane",
                request="<illustrious-guided-xl> studio character reference",
                nsfw=False,
                route="render",
            )

        command = prompt["telegram_command"]
        # Illustrious takes masterpiece/booru quality tags; score_9 prefills are
        # a Pony-only convention (2026-06 research).
        self.assertIn("masterpiece, best quality, amazing quality", command)
        self.assertNotIn("score_9", command)
        self.assertIn("/sampler:k_euler_a", command)
        self.assertIn("/steps:28", command)
        self.assertIn("/guidance:5", command)
        self.assertIn("/nofix", command)
        self.assertNotIn("/karras", command)
        self.assertIn("/clipskip:2", command)
        self.assertIn("<illustrious-guided-xl>", command)
        # Subject count tag + single-subject phrases are no longer auto-injected.
        self.assertNotIn("1girl, solo", command)
        self.assertNotIn("one person only", command)
        self.assertEqual(prompt["render_profile"]["style"], "anime")

    def test_vpred_noobai_uses_plain_euler_no_karras(self):
        # NoobAI v-pred (e.g. <noobai135v3-xl>) must use PLAIN Euler (not
        # ancestral), NO Karras, and a lower CFG (~4). Ancestral sampling, Karras,
        # and high CFG all push v-pred checkpoints into oversaturated, uncanny
        # "haunted" output.
        character = {"id": "jane", "name": "Jane", "avatar_prompt": "confirmed adult brunette", "adult_confirmed": True}

        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                character_id="jane",
                request="<noobai135v3-xl> studio character portrait",
                nsfw=True,
                route="render",
            )

        command = prompt["telegram_command"]
        self.assertIn("/sampler:k_euler ", command)  # trailing space => not k_euler_a
        self.assertNotIn("/sampler:k_euler_a", command)
        self.assertNotIn("/karras", command)
        self.assertIn("/guidance:4 ", command)
        self.assertIn("/clipskip:2", command)
        self.assertIn("/nofix", command)
        self.assertEqual(prompt["render_profile"]["style"], "anime")
        self.assertEqual(prompt["render_profile"]["sampler"], "k_euler")
        self.assertFalse(prompt["render_profile"]["karras"])

    def test_nova3dcg9_uses_bright_vae_and_known_good_defaults(self):
        character = {"id": "jane", "name": "Jane", "avatar_prompt": "confirmed adult brunette", "adult_confirmed": True}

        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                character_id="jane",
                request="<nova3dcg9-xl> adult arcade character, three-quarter pose",
                nsfw=True,
                route="render",
                images=6,
            )

        command = prompt["telegram_command"]
        self.assertIn("<nova3dcg9-xl>", command)
        self.assertIn("/vae:GraydientPlatformAPI__bright-vae-xl", command)
        self.assertIn("/sampler:k_euler_a", command)
        self.assertIn("/steps:50", command)
        self.assertIn("/guidance:2", command)
        # Karras is only honored by dpm2m/upms/k_euler/heun; with k_euler_a it
        # is a silent no-op, so the junk flag is no longer emitted.
        self.assertNotIn("/karras", command)
        self.assertIn("/nofix", command)
        self.assertIn("/clipskip:2", command)
        self.assertIn("/images:6", command)
        self.assertEqual(prompt["render_profile"]["style"], "semi_real")
        self.assertEqual(prompt["render_profile"]["vae"], "GraydientPlatformAPI__bright-vae-xl")

    def test_current_wai_hassaku_prefect_tokens_use_confirmed_anime_profile(self):
        character = {"id": "jane", "name": "Jane", "avatar_prompt": "confirmed adult brunette", "adult_confirmed": True}

        for token in ("<wai-nsfw12-ill-xl>", "<hassaku-ill12-xl>", "<prefect5-xl>"):
            with self.subTest(token=token), patch.object(
                graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}
            ), patch.object(graydient_image, "load_character", return_value=character):
                prompt = graydient_image.build_pirate_prompt(
                    character_id="jane",
                    request=f"{token} studio character portrait",
                    nsfw=True,
                    route="render",
                )

            command = prompt["telegram_command"]
            self.assertIn(token, command)
            if token == "<prefect5-xl>":
                # Prefect Pony keeps the Pony score-tag prefill.
                self.assertIn("score_9, score_8_up, score_7_up", command)
            else:
                # WAI/Hassaku are Illustrious: masterpiece tags, no score tags.
                self.assertIn("masterpiece, best quality, amazing quality", command)
                self.assertNotIn("score_9", command)
            self.assertIn("/sampler:k_euler_a", command)
            self.assertIn("/steps:30", command)
            self.assertIn("/guidance:6", command)
            self.assertIn("/clipskip:2", command)
            self.assertIn("/nofix", command)
            self.assertNotIn("/karras", command)
            self.assertEqual(prompt["render_profile"]["style"], "anime")

    def test_ponyrealism_uses_dpm2m_karras_not_generic_pony_defaults(self):
        character = {"id": "jane", "name": "Jane", "avatar_prompt": "confirmed adult brunette", "adult_confirmed": True}

        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                character_id="jane",
                request="<ponyrealism23ultra-xl> studio character portrait",
                nsfw=True,
                route="render",
            )

        command = prompt["telegram_command"]
        self.assertIn("<ponyrealism23ultra-xl>", command)
        self.assertIn("score_9, score_8_up, score_7_up", command)
        self.assertIn("/sampler:dpm2m", command)
        self.assertIn("/steps:30", command)
        self.assertIn("/guidance:6", command)
        self.assertIn("/karras", command)
        self.assertIn("/clipskip:2", command)
        self.assertNotIn("/sampler:k_euler_a", command)
        self.assertNotIn("/nofix", command)

    def test_cyberrealistic_pony_uses_photoreal_pony_profile(self):
        # <cyberrealpony18-xl> (live-verified 2026-06-10) is a photoreal Pony
        # like PonyRealism: score tags + DPM2M Karras, documented at CFG 5.
        character = {"id": "jane", "name": "Jane", "avatar_prompt": "confirmed adult brunette", "adult_confirmed": True}

        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                character_id="jane",
                request="<cyberrealpony18-xl> studio character portrait",
                nsfw=True,
                route="render",
            )

        command = prompt["telegram_command"]
        self.assertIn("<cyberrealpony18-xl>", command)
        self.assertIn("score_9, score_8_up, score_7_up", command)
        self.assertIn("/sampler:dpm2m", command)
        self.assertIn("/guidance:5", command)
        self.assertIn("/karras", command)
        self.assertIn("/clipskip:2", command)
        self.assertEqual(prompt["render_profile"]["style"], "anime")

    def test_euler_ancestral_profiles_never_emit_karras_junk_flag(self):
        # Karras is only honored by dpm2m/upms/k_euler/heun. Every profile that
        # picks k_euler_a must therefore keep karras off (the bot would silently
        # ignore the flag; we just stop emitting it).
        character = {"id": "jane", "name": "Jane", "avatar_prompt": "confirmed adult brunette", "adult_confirmed": True}

        for token in ("<nova3dcg9-xl>", "<nova3dcg-illus-xl>", "<photop0rn3-xl>", "<wai-nsfw15-xl>"):
            with self.subTest(token=token), patch.object(
                graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}
            ), patch.object(graydient_image, "load_character", return_value=character):
                prompt = graydient_image.build_pirate_prompt(
                    character_id="jane",
                    request=f"{token} studio character portrait",
                    nsfw=True,
                    route="render",
                )

            self.assertIn("/sampler:k_euler_a", prompt["telegram_command"])
            self.assertNotIn("/karras", prompt["telegram_command"])
            self.assertFalse(prompt["render_profile"]["karras"])

    def test_waist_up_framing_does_not_flip_realistic_prompt_to_anime(self):
        # Regression: the old bare "wai" anime marker substring-matched "waist",
        # so any waist-up framed realistic prompt landed in the anime lane.
        character = {"id": "jane", "name": "Jane", "avatar_prompt": "confirmed adult brunette", "adult_confirmed": True}

        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                character_id="jane",
                request="<realvis5-xl> candid photo, waist-up framing, natural light",
                nsfw=False,
                route="render",
            )

        self.assertEqual(prompt["render_profile"]["style"], "realistic")
        self.assertIn("/sampler:dpm2m", prompt["telegram_command"])
        self.assertNotIn("masterpiece", prompt["telegram_command"].lower())

    def test_invalid_vae_override_is_not_sent(self):
        character = {"id": "jane", "name": "Jane", "avatar_prompt": "confirmed adult brunette", "adult_confirmed": True}

        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                character_id="jane",
                request="<realvis5-xl> studio portrait",
                nsfw=True,
                route="render",
                vae="bad value /seed:123",
            )

        self.assertNotIn("/vae:", prompt["telegram_command"])
        self.assertIsNone(prompt["render_profile"]["vae"])

    def test_anime_full_body_prompt_avoids_realistic_and_body_part_conflicts(self):
        character = {
            "id": "jane",
            "name": "Jane",
            "visual_notes": "A sexy confirmed adult Brunette with natural mouth shape, skinny with a big ass",
            "adult_confirmed": True,
        }

        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                append_identity=True,
                character_id="jane",
                request=(
                    "high quality anime single-character art, one person only, balanced character composition, "
                    "<noobai-epsilonpred1-xl>, full body visible, head to toe, clear pose"
                ),
                nsfw=True,
                route="render",
                images=4,
            )

        command = prompt["telegram_command"].lower()
        # NoobAI eps is Illustrious-family: masterpiece quality tags lead, no
        # Pony score prefill (score tags are Pony-only per 2026-06 research).
        self.assertTrue(command.startswith("/render /lpw masterpiece, best quality, amazing quality"))
        self.assertNotIn("score_9", command)
        # Lean composition hint; the long full-body paragraph + body-part pile are gone.
        self.assertIn("full body", command)
        self.assertIn("head to toe", command)
        self.assertNotIn("clean anime anatomy", command)  # anatomy boilerplate removed (lean prompt)
        self.assertIn("curvy hips", command)
        self.assertIn("an attractive", command)
        self.assertNotIn("a attractive", command)
        self.assertNotIn("a curvy hips", command)
        self.assertNotIn("big ass", command)
        # Realistic-only flavor must not appear in an anime prompt.
        self.assertNotIn("natural skin texture", command)
        self.assertNotIn("realistic hands", command)
        # Regression guards: removed bloat stays gone.
        self.assertNotIn("full body, standing, looking at viewer", command)
        self.assertNotIn("arms visible, hands visible, legs visible, feet visible", command)
        self.assertNotIn("1girl, solo", command)
        self.assertNotIn("missing head", command)
        self.assertNotIn("disembodied legs", command)
        self.assertNotIn("extra legs", command)
        self.assertNotIn("floating legs", command)
        self.assertNotIn("butt closeup", command)
        self.assertNotIn("one complete character visible from head to toe", command)
        self.assertNotIn("viewpoint pulled far back", command)
        self.assertNotIn("upper torso visible", command)
        self.assertIn("/size:832x1216", command)
        self.assertIn("/steps:28", command)
        self.assertIn("/guidance:5", command)

    def test_full_body_prompt_removes_conflicting_medium_and_cowboy_terms(self):
        character = {
            "id": "jane",
            "name": "Jane",
            "visual_notes": "brunette, expressive eyes",
            "adult_confirmed": True,
        }

        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                append_identity=True,
                character_id="jane",
                request=(
                    "<noobai135v3-xl>, medium-shot composition, shoulders and upper torso visible, "
                    "waist-up, cowboy-shot, full body character portrait, head to toe, clear pose"
                ),
                nsfw=False,
                route="render",
            )

        positive = prompt["positive_prompt"].lower()
        command = prompt["telegram_command"].lower()
        # NoobAI v-pred is not a Pony model: masterpiece quality tags, no score_9.
        self.assertTrue(command.startswith("/render /lpw masterpiece, best quality, amazing quality"))
        self.assertNotIn("score_9", command)
        # Lean composition hint; auto count tag + the long full-body paragraph are gone.
        self.assertIn("full body", command)
        self.assertNotIn("1girl, solo", command)
        self.assertNotIn("full body, standing, looking at viewer", command)
        self.assertNotIn("arms visible, hands visible, legs visible, feet visible", command)
        # The full-body composition harmonizer still strips conflicting framing terms.
        self.assertNotIn("one complete character visible from head to toe", positive)
        self.assertNotIn("viewpoint pulled far back", positive)
        self.assertNotIn("medium-shot composition", positive)
        self.assertNotIn("upper torso visible", positive)
        self.assertNotIn("waist-up", positive)
        self.assertNotIn("cowboy-shot", positive)
        self.assertIn("character image", positive)
        self.assertNotIn("character portrait", positive)
        self.assertEqual(prompt["size"], "832x1216")

    def test_full_body_command_starts_with_composition_before_identity(self):
        character = {"id": "jane", "name": "Jane", "avatar_prompt": "confirmed adult brunette"}

        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                append_identity=True,
                character_id="jane",
                request="<sdxl>, full body character image, standing pose",
                route="render",
            )

        command = prompt["telegram_command"].lower()
        self.assertTrue(command.startswith("/render "))
        # The lean shot hint still leads the descriptive block, before the named
        # identity; the old full-length composition paragraph is gone.
        self.assertIn("full body", command)
        self.assertLess(command.index("full body"), command.index("one fictional adult character"))
        self.assertNotIn("full body shot", command)
        self.assertNotIn("full-length portrait of one complete character from head to toe", command)

    def test_gender_anchor_is_not_auto_injected_into_positive_or_negative(self):
        # Gender anchors and opposite-gender negatives are intentionally gone:
        # they repeated across every prompt and pushed SDXL toward uncanny output.
        # The model/LLM writes the count tag; we only carry the user's request.
        character = {
            "id": "jane",
            "name": "Jane",
            "avatar_prompt": "confirmed adult brunette",
            "short_summary": "Adult woman with a warm confident presence.",
            "adult_confirmed": True,
        }

        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                append_identity=True,
                character_id="jane",
                request="<noobai135v3-xl>, full body character image, standing pose",
                route="render",
            )

        command = prompt["telegram_command"].lower()
        negative = prompt["negative_prompt"].lower()
        # Identity still flows through when append_identity is set.
        self.assertIn("one fictional adult character named jane", command)
        self.assertIn("confirmed adult brunette", command)
        # No auto gender anchor / single-subject phrase pile / count tag.
        self.assertNotIn("female subject", command)
        self.assertNotIn("feminine presentation", command)
        self.assertNotIn("solo single subject", command)
        self.assertNotIn("1girl, solo", command)
        # Opposite-gender + body-horror negatives are gone.
        self.assertNotIn("masculine face", negative)
        self.assertNotIn("holding camera", negative)
        self.assertNotIn("extra legs", negative)
        self.assertNotIn("floating body parts", negative)

    def test_gender_is_not_auto_injected_from_request(self):
        # With no dossier gender and no auto-anchor, the request passes through
        # verbatim and the gender anchor text is never added.
        character = {"id": "lilly", "name": "Lilly"}  # empty visual dossier

        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                append_identity=True,
                character_id="lilly",
                request="a woman standing in a kitchen, full body",
                route="render",
            )

        command = prompt["telegram_command"].lower()
        self.assertIn("a woman standing in a kitchen", command)
        self.assertNotIn("female subject", command)
        self.assertNotIn("adult woman, female subject", command)

    def test_sfw_request_without_clothing_defaults_to_clothed(self):
        character = {"id": "lilly", "name": "Lilly"}

        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                append_identity=True,
                character_id="lilly",
                request="a woman in a kitchen",
                nsfw=False,
                route="render",
            )

        command = prompt["telegram_command"].lower()
        negative = prompt["negative_prompt"].lower()
        self.assertIn("fully clothed", command)
        self.assertIn("nude", negative)
        self.assertIn("naked", negative)

    def test_nsfw_request_does_not_force_clothing(self):
        character = {"id": "jane", "name": "Jane", "avatar_prompt": "confirmed adult brunette", "adult_confirmed": True}

        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                append_identity=True,
                character_id="jane",
                request="a woman in a kitchen",
                nsfw=True,
                route="render",
            )

        self.assertNotIn("fully clothed", prompt["telegram_command"].lower())

    def test_full_body_composition_keeps_subject_large_not_distant(self):
        character = {"id": "jane", "name": "Jane", "avatar_prompt": "confirmed adult brunette"}

        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                append_identity=True,
                character_id="jane",
                request="full body, standing in a kitchen",
                route="render",
            )

        command = prompt["telegram_command"].lower()
        # Lean full-body hint; no distance/silhouette language that pushes the
        # subject far from the camera.
        self.assertIn("full body", command)
        self.assertNotIn("fills most of the frame", command)
        self.assertNotIn("pulled far back", command)
        self.assertNotIn("clear silhouette", command)

    def test_character_identity_lora_is_injected_when_configured(self):
        for raw, expected in [
            ("jane-likeness-xl", "<jane-likeness-xl:0.8>"),
            ("<jane-likeness-xl:0.9>", "<jane-likeness-xl:0.9>"),
            ({"name": "jane-likeness-xl", "weight": 0.65}, "<jane-likeness-xl:0.65>"),
        ]:
            character = {"id": "jane", "name": "Jane", "avatar_prompt": "confirmed adult brunette", "identity_lora": raw}
            with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
                graydient_image, "load_character", return_value=character
            ):
                prompt = graydient_image.build_pirate_prompt(character_id="jane", request="in a kitchen", route="render", append_identity=True)
            self.assertIn(expected, prompt["telegram_command"], f"raw={raw!r}")

    def test_character_identity_lora_absent_by_default(self):
        character = {"id": "jane", "name": "Jane", "avatar_prompt": "confirmed adult brunette"}
        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(character_id="jane", request="in a kitchen", route="render")
        self.assertNotIn("<jane", prompt["telegram_command"])

    def test_full_body_command_avoids_camera_object_language(self):
        character = {
            "id": "jane",
            "name": "Jane",
            "avatar_prompt": "confirmed adult brunette",
            "short_summary": "Adult woman with a warm confident presence.",
            "adult_confirmed": True,
        }

        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                append_identity=True,
                character_id="jane",
                request="<noobai135v3-xl>, full body character image, standing pose",
                route="render",
            )

        command = prompt["telegram_command"].lower()
        # Lean full-body hint replaces the verbose pose/limb pile; no camera-object
        # language leaks in.
        self.assertIn("full body", command)
        self.assertNotIn("full body, standing, looking at viewer", command)
        self.assertNotIn("arms visible, hands visible, legs visible, feet visible", command)
        self.assertNotIn("camera pulled far back", command)
        self.assertNotIn("holding camera", command)

    def test_full_body_negative_prompt_is_lean(self):
        # The old body-horror crop pile (headshot, disembodied legs, missing head,
        # ...) pushed SDXL toward uncanny faces and is intentionally gone. The
        # negative is now a short, standard set.
        character = {"id": "jane", "name": "Jane", "avatar_prompt": "confirmed adult brunette"}

        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                append_identity=True,
                character_id="jane",
                request="<sdxl>, full body character image, standing pose",
                route="render",
            )

        negative = prompt["negative_prompt"].lower()
        # Lean keepers.
        self.assertIn("bad anatomy", negative)
        self.assertIn("extra limbs", negative)
        self.assertIn("multiple people", negative)
        self.assertIn("duplicate", negative)
        # Removed body-horror terms must stay gone.
        self.assertNotIn("headshot", negative)
        self.assertNotIn("bust shot", negative)
        self.assertNotIn("cropped legs", negative)
        self.assertNotIn("missing feet", negative)
        self.assertNotIn("missing head", negative)
        self.assertNotIn("disembodied legs", negative)
        self.assertNotIn("extra legs", negative)
        self.assertNotIn("floating body parts", negative)

    def test_explicit_square_size_is_preserved_for_full_body_request(self):
        character = {"id": "jane", "name": "Jane", "avatar_prompt": "confirmed adult brunette"}

        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                append_identity=True,
                character_id="jane",
                request="<sdxl>, full body visible, head to toe",
                route="render",
                size="1024x1024",
            )

        self.assertEqual(prompt["size"], "1024x1024")
        self.assertIn("/size:1024x1024", prompt["telegram_command"])

    def test_submit_with_token_posts_to_render_without_exposing_token(self):
        response = Mock()
        response.status_code = 200
        response.json.return_value = {"id": "job_123", "status": "queued"}
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(
                graydient_image,
                "load_config",
                return_value={
                    "graydient": {
                        "api_key": "gray_secret",
                        "base_url": "https://app.graydient.ai/api/v3",
                        "result_dir": tmpdir,
                    }
                },
            ), patch.object(graydient_image, "load_character", return_value={"id": "jane", "name": "Jane"}), patch.object(
                graydient_image.requests, "post", return_value=response
            ) as post:
                result = graydient_image.submit_pirate_render(prompt="studio portrait", character_id="jane")

        self.assertEqual(post.call_args.args[0], "https://app.graydient.ai/api/v3/render")
        self.assertEqual(post.call_args.kwargs["headers"]["Authorization"], "Bearer gray_secret")
        self.assertEqual(result["id"], "job_123")
        self.assertNotIn("gray_secret", str(result))

    def test_submit_job_records_model_route_summary_for_chat_trust(self):
        character = {"id": "jane", "name": "Jane", "avatar_prompt": "consistent adult character"}
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(
                graydient_image,
                "load_config",
                return_value={
                    "graydient": {
                        "api_key": "",
                        "result_dir": tmpdir,
                        "telegram": {"enabled": False},
                    }
                },
            ), patch.object(graydient_image, "load_character", return_value=character):
                result = graydient_image.submit_pirate_render(
                    prompt="<nova3dcg9-xl> studio character portrait",
                    character_id="jane",
                    images=6,
                    auto_send=False,
                )

        request = result["request"]
        self.assertEqual(result["status"], "COMMAND_READY")
        self.assertEqual(request["route"], "render")
        self.assertEqual(request["style"], "semi_real")
        self.assertEqual(request["size"], "1024x1024")
        self.assertEqual(request["model_tokens"], ["<nova3dcg9-xl>"])
        self.assertEqual(request["render_profile"]["sampler"], "k_euler_a")
        self.assertEqual(request["render_profile"]["steps"], 50)
        self.assertEqual(request["render_profile"]["guidance"], 2.0)
        self.assertEqual(request["render_profile"]["vae"], graydient_image.GRAYDIENT_BRIGHT_SDXL_VAE)
        self.assertEqual(request["images"], 6)
        self.assertEqual(request["reference_mode"], "text_only")
        self.assertEqual(request["route_summary"]["model_tokens"], ["<nova3dcg9-xl>"])
        self.assertEqual(request["route_summary"]["vae"], graydient_image.GRAYDIENT_BRIGHT_SDXL_VAE)
        self.assertEqual(request["route_summary"]["images"], 6)

    def test_raw_command_records_model_tokens_for_visible_job_card(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(
                graydient_image,
                "load_config",
                return_value={
                    "graydient": {
                        "api_key": "",
                        "result_dir": tmpdir,
                        "telegram": {"enabled": False},
                    }
                },
            ), patch.object(graydient_image, "load_character", return_value={"id": "jane", "name": "Jane"}):
                result = graydient_image.submit_pirate_render(
                    prompt="ignored",
                    character_id="jane",
                    raw_command="/render /size:1024x1024 <photop0rn3-xl> studio character portrait /images:4",
                    auto_send=False,
                )

        request = result["request"]
        self.assertEqual(request["model_tokens"], ["<photop0rn3-xl>"])
        self.assertEqual(request["route_summary"]["model_tokens"], ["<photop0rn3-xl>"])
        self.assertIn("<photop0rn3-xl>", request["telegram_command"])

    def test_import_pirate_result_asset_copies_to_character_draft(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            source = Path(tmpdir) / "output.png"
            Image.new("RGB", (256, 384), color=(210, 180, 200)).save(source)
            record = {
                "id": "job_123",
                "request": {"prompt": "pirate prompt", "tags": ["pirate"], "slot": "fullbody", "kind": "base"},
                "assets": [{"path": str(source), "source": "graydient"}],
            }
            with patch.object(
                graydient_image,
                "_read_job_record",
                return_value=record,
            ), patch.object(graydient_image, "_write_job_record", side_effect=lambda value: value), patch.object(
                graydient_image,
                "_asset_root",
                return_value=Path(tmpdir) / "jane",
            ):
                asset = graydient_image.import_pirate_result_asset(job_id="job_123", character_id="jane")
                self.assertTrue(Path(asset["local_path"]).exists())

            self.assertEqual(asset["provider"], "graydient")
            self.assertEqual(asset["asset_role"], "draft_generation")
            self.assertFalse(asset["is_primary"])

    def test_import_pirate_result_asset_preserves_expression_slot_metadata(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            source = Path(tmpdir) / "expression.png"
            Image.new("RGB", (256, 384), color=(190, 140, 180)).save(source)
            record = {
                "id": "job_expr",
                "request": {"prompt": "soft smile talking", "tags": ["pirate", "expression"], "slot": "fullbody", "kind": "expression"},
                "assets": [{"path": str(source), "source": "graydient"}],
            }
            with patch.object(graydient_image, "_read_job_record", return_value=record), patch.object(
                graydient_image, "_write_job_record", side_effect=lambda value: value
            ), patch.object(graydient_image, "_asset_root", return_value=Path(tmpdir) / "jane"):
                asset = graydient_image.import_pirate_result_asset(
                    job_id="job_expr",
                    character_id="jane",
                    kind="expression",
                    expression_key="soft_smile",
                    expression_variant_of="jane_base_001",
                    talk_variant=True,
                )

        self.assertEqual(asset["kind"], "expression")
        self.assertEqual(asset["expression_key"], "soft_smile")
        self.assertEqual(asset["expression_variant_of"], "jane_base_001")
        self.assertTrue(asset["talk_variant"])

    def test_import_pirate_result_prefers_usable_download_over_preview(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            preview = Path(tmpdir) / "preview.jpg"
            download = Path(tmpdir) / "download.jpg"
            Image.new("RGB", (512, 384), color=(40, 30, 20)).save(preview, quality=50)
            Image.effect_noise((1024, 768), 80).convert("RGB").save(download, quality=95)
            record = {
                "id": "job_123",
                "request": {"prompt": "pirate prompt", "tags": ["pirate"], "slot": "fullbody", "kind": "base"},
                "assets": [
                    {
                        "path": str(preview),
                        "source": "telegram",
                        "quality_status": "preview",
                        "bytes": preview.stat().st_size,
                    },
                    {
                        "path": str(download),
                        "source": "telegram_postprocess",
                        "postprocess_command": "/download",
                        "quality_status": "usable",
                        "bytes": download.stat().st_size,
                    },
                ],
            }
            with patch.object(graydient_image, "_read_job_record", return_value=record), patch.object(
                graydient_image, "_write_job_record", side_effect=lambda value: value
            ), patch.object(graydient_image, "_asset_root", return_value=Path(tmpdir) / "jane"):
                asset = graydient_image.import_pirate_result_asset(job_id="job_123", character_id="jane")

        self.assertEqual(asset["width"], 1024)
        self.assertEqual(asset["height"], 768)

    def test_import_pirate_result_exact_index_can_select_visible_download(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            preview = Path(tmpdir) / "preview.jpg"
            download = Path(tmpdir) / "download.jpg"
            Image.new("RGB", (512, 384), color=(40, 30, 20)).save(preview, quality=50)
            Image.effect_noise((1024, 768), 80).convert("RGB").save(download, quality=95)
            record = {
                "id": "job_123",
                "request": {"prompt": "pirate prompt", "tags": ["pirate"], "slot": "fullbody", "kind": "base"},
                "assets": [
                    {
                        "path": str(preview),
                        "source": "telegram",
                        "quality_status": "preview",
                        "bytes": preview.stat().st_size,
                    },
                    {
                        "path": str(download),
                        "source": "telegram_postprocess",
                        "postprocess_command": "/download",
                        "quality_status": "usable",
                        "bytes": download.stat().st_size,
                    },
                ],
            }
            with patch.object(graydient_image, "_read_job_record", return_value=record), patch.object(
                graydient_image, "_write_job_record", side_effect=lambda value: value
            ), patch.object(graydient_image, "_asset_root", return_value=Path(tmpdir) / "jane"):
                asset = graydient_image.import_pirate_result_asset(
                    job_id="job_123",
                    character_id="jane",
                    asset_index=1,
                    prefer_best=False,
                )

        self.assertEqual(asset["width"], 1024)
        self.assertEqual(asset["height"], 768)

    def test_import_pirate_result_blocks_preview_selection_by_default(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            preview = Path(tmpdir) / "preview.jpg"
            download = Path(tmpdir) / "download.jpg"
            Image.new("RGB", (512, 384), color=(40, 30, 20)).save(preview, quality=50)
            Image.effect_noise((1024, 768), 80).convert("RGB").save(download, quality=95)
            record = {
                "id": "job_123",
                "request": {"prompt": "pirate prompt", "tags": ["pirate"], "slot": "fullbody", "kind": "base"},
                "assets": [
                    {"path": str(preview), "source": "telegram", "quality_status": "preview", "bytes": preview.stat().st_size},
                    {"path": str(download), "source": "telegram_postprocess", "quality_status": "usable", "bytes": download.stat().st_size},
                ],
            }
            with patch.object(graydient_image, "_read_job_record", return_value=record), patch.object(
                graydient_image, "_write_job_record", side_effect=lambda value: value
            ), patch.object(graydient_image, "_asset_root", return_value=Path(tmpdir) / "jane"):
                with self.assertRaisesRegex(RuntimeError, "preview quality"):
                    graydient_image.import_pirate_result_asset(
                        job_id="job_123",
                        character_id="jane",
                        asset_index=0,
                        prefer_best=False,
                    )

    def test_import_pirate_result_infers_legacy_telegram_preview_by_source(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            preview = Path(tmpdir) / "legacy_preview.jpg"
            Image.effect_noise((1024, 1024), 40).convert("RGB").save(preview, quality=70)
            record = {
                "id": "job_legacy",
                "request": {"prompt": "pirate prompt", "tags": ["pirate"], "slot": "fullbody", "kind": "base"},
                "assets": [
                    {"path": str(preview), "source": "telegram", "bytes": preview.stat().st_size},
                ],
            }
            with patch.object(graydient_image, "_read_job_record", return_value=record), patch.object(
                graydient_image, "_write_job_record", side_effect=lambda value: value
            ), patch.object(graydient_image, "_asset_root", return_value=Path(tmpdir) / "jane"):
                with self.assertRaisesRegex(RuntimeError, "preview quality"):
                    graydient_image.import_pirate_result_asset(
                        job_id="job_legacy",
                        character_id="jane",
                        asset_index=0,
                        prefer_best=False,
                    )

    def test_import_pirate_result_can_allow_preview_selection_explicitly(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            preview = Path(tmpdir) / "preview.jpg"
            Image.new("RGB", (512, 384), color=(40, 30, 20)).save(preview, quality=50)
            record = {
                "id": "job_123",
                "request": {"prompt": "pirate prompt", "tags": ["pirate"], "slot": "fullbody", "kind": "base"},
                "assets": [
                    {"path": str(preview), "source": "telegram", "quality_status": "preview", "bytes": preview.stat().st_size},
                ],
            }
            with patch.object(graydient_image, "_read_job_record", return_value=record), patch.object(
                graydient_image, "_write_job_record", side_effect=lambda value: value
            ), patch.object(graydient_image, "_asset_root", return_value=Path(tmpdir) / "jane"):
                asset = graydient_image.import_pirate_result_asset(
                    job_id="job_123",
                    character_id="jane",
                    asset_index=0,
                    prefer_best=False,
                    allow_preview=True,
                )

        self.assertEqual(asset["width"], 512)
        self.assertEqual(asset["height"], 384)

    def test_list_pirate_jobs_filters_by_character_and_caps_display_assets(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            jobs = Path(tmpdir) / "jobs"
            jobs.mkdir()
            (Path(tmpdir) / "assets").mkdir()
            jane_record = {
                "id": "pirate_jane",
                "updated_at": "2026-05-28T00:00:00+00:00",
                "request": {
                    "character_id": "jane",
                    "telegram_command": "/render Jane /images:2",
                },
                "assets": [
                    {"path": str(Path(tmpdir) / "a.jpg"), "local_url": "/generated/pirate/a.jpg"},
                    {"path": str(Path(tmpdir) / "b.jpg"), "local_url": "/generated/pirate/b.jpg"},
                    {"path": str(Path(tmpdir) / "c.jpg"), "local_url": "/generated/pirate/c.jpg"},
                ],
            }
            girl_record = {
                "id": "pirate_girl",
                "updated_at": "2026-05-28T00:00:01+00:00",
                "request": {"character_id": "girl", "telegram_command": "/render girl /images:1"},
                "assets": [{"path": str(Path(tmpdir) / "girl.jpg"), "local_url": "/generated/pirate/girl.jpg"}],
            }
            (jobs / "pirate_jane.json").write_text(json.dumps(jane_record), encoding="utf-8")
            (jobs / "pirate_girl.json").write_text(json.dumps(girl_record), encoding="utf-8")

            with patch.object(graydient_image, "load_config", return_value={"graydient": {"result_dir": tmpdir}}):
                records = graydient_image.list_pirate_jobs(limit=12, character_id="jane")

        self.assertEqual([record["id"] for record in records], ["pirate_jane"])
        self.assertEqual(len(records[0]["local_record"]["assets"]), 2)

    def test_list_pirate_jobs_prioritizes_active_jobs_before_recent_history(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            jobs = Path(tmpdir) / "jobs"
            jobs.mkdir()
            (Path(tmpdir) / "assets").mkdir()
            records = [
                {
                    "id": "pirate_done_recent",
                    "status": "TELEGRAM_COMPLETE",
                    "updated_at": "2026-05-28T00:00:03+00:00",
                    "request": {"character_id": "jane", "telegram_command": "/render done recent"},
                    "assets": [{"path": str(Path(tmpdir) / "done.jpg"), "local_url": "/generated/pirate/done.jpg"}],
                },
                {
                    "id": "pirate_done_mid",
                    "status": "TELEGRAM_COMPLETE",
                    "updated_at": "2026-05-28T00:00:02+00:00",
                    "request": {"character_id": "jane", "telegram_command": "/render done mid"},
                },
                {
                    "id": "pirate_active_old",
                    "status": "TELEGRAM_WAITING",
                    "updated_at": "2026-05-28T00:00:01+00:00",
                    "request": {"character_id": "jane", "telegram_command": "/render active old"},
                },
            ]
            for record in records:
                (jobs / f"{record['id']}.json").write_text(json.dumps(record), encoding="utf-8")

            with patch.object(graydient_image, "load_config", return_value={"graydient": {"result_dir": tmpdir}}):
                listed = graydient_image.list_pirate_jobs(limit=2, character_id="jane")

        self.assertEqual([record["id"] for record in listed], ["pirate_active_old", "pirate_done_recent"])

    def test_list_pirate_jobs_infers_legacy_telegram_preview_quality(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            jobs = Path(tmpdir) / "jobs"
            jobs.mkdir()
            legacy_image = Path(tmpdir) / "legacy.jpg"
            Image.effect_noise((1024, 1024), 40).convert("RGB").save(legacy_image, quality=70)
            record = {
                "id": "pirate_legacy",
                "updated_at": "2026-05-28T00:00:00+00:00",
                "request": {"character_id": "jane", "telegram_command": "/render Jane /images:1"},
                "assets": [{"path": str(legacy_image), "local_url": "/generated/pirate/legacy.jpg", "source": "telegram"}],
            }
            (jobs / "pirate_legacy.json").write_text(json.dumps(record), encoding="utf-8")

            with patch.object(graydient_image, "load_config", return_value={"graydient": {"result_dir": tmpdir}}):
                records = graydient_image.list_pirate_jobs(limit=12, character_id="jane")

        asset = records[0]["local_record"]["assets"][0]
        self.assertEqual(asset["quality_status"], "preview")
        self.assertIn("compressed preview", " ".join(asset["quality_warnings"]))
        self.assertEqual(asset["width"], 1024)
        self.assertEqual(asset["height"], 1024)

    def test_reference_asset_adds_upload_name_and_initimage_for_edit_jobs(self):
        character = {"id": "jane", "name": "Jane", "avatar_prompt": "confirmed adult brunette"}
        with tempfile.TemporaryDirectory() as tmpdir:
            reference_path = Path(tmpdir) / "reference.jpg"
            Image.new("RGB", (1024, 768), color=(20, 30, 40)).save(reference_path)
            reference = {
                "id": "base_001",
                "character_id": "jane",
                "category": "canonical",
                "image_status": "ok",
                "image_usable": True,
                "local_path": str(reference_path),
            }
            with patch.object(
                graydient_image,
                "load_config",
                return_value={
                    "graydient": {
                        "api_key": "",
                        "result_dir": tmpdir,
                        "telegram": {"enabled": False},
                    }
                },
            ), patch.object(graydient_image, "load_character", return_value=character), patch.object(
                graydient_image, "get_avatar_asset", return_value=reference
            ):
                result = graydient_image.submit_pirate_render(
                    prompt="preserve the same face, change outfit",
                    character_id="jane",
                    kind="edit",
                    reference_asset_id="base_001",
                )

        command = result["request"]["telegram_command"]
        self.assertTrue(command.startswith("/edit "))
        self.assertIn("/size:1024x1024", command)
        self.assertIn("/initimage:lcjanebase001", command)
        self.assertNotIn("/sampler:", command)
        self.assertNotIn("/steps:", command)
        self.assertNotIn("[[", command)
        self.assertEqual(result["request"]["reference_workflow"], "edit-initimage")
        self.assertEqual(result["request"]["reference_size"], "1024x768")
        self.assertEqual(result["request"]["reference_upload_name"], "lcjanebase001")
        self.assertEqual(result["reference_mode"], "telegram_upload_initimage")

    def test_prompt_preview_matches_reference_send_command_shape(self):
        character = {"id": "jane", "name": "Jane", "avatar_prompt": "confirmed adult brunette"}
        with tempfile.TemporaryDirectory() as tmpdir:
            reference_path = Path(tmpdir) / "reference.jpg"
            Image.new("RGB", (768, 1024), color=(20, 30, 40)).save(reference_path)
            reference = {
                "id": "base_001",
                "character_id": "jane",
                "category": "canonical",
                "image_status": "ok",
                "image_usable": True,
                "local_path": str(reference_path),
            }
            with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
                graydient_image, "load_character", return_value=character
            ), patch.object(graydient_image, "get_avatar_asset", return_value=reference):
                prompt = graydient_image.build_pirate_prompt(
                    append_identity=True,
                    character_id="jane",
                    request="medium shot, black top",
                    reference_asset_id="base_001",
                )

        command = prompt["telegram_command"]
        self.assertTrue(command.startswith("/edit "))
        self.assertIn("/initimage:lcjanebase001", command)
        self.assertNotIn("/sampler:", command)
        self.assertNotIn("[[", command)
        self.assertEqual(prompt["reference_mode"], "telegram_upload_initimage")

    def test_any2real_workflow_uses_photo_command_shape(self):
        character = {
            "id": "jane",
            "name": "Jane",
            "avatar_prompt": "confirmed adult brunette with natural expression",
            "adult_confirmed": True,
        }
        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                append_identity=True,
                character_id="jane",
                request="photorealistic editorial photograph, full body visible, garden courtyard, soft daylight",
                route="workflow:any2real",
                nsfw=True,
                images=4,
            )

        command = prompt["telegram_command"]
        self.assertTrue(command.startswith("/workflow /run:any2real "))
        self.assertIn("/size:864x1280", command)
        self.assertIn("/images:4", command)
        # Identity is now expressed as a lean consistency hint.
        self.assertIn("consistent face, consistent hair", command)
        self.assertNotIn("same person across images", command)
        self.assertIn("full body", command.lower())
        self.assertNotIn("/sampler:", command)
        self.assertNotIn("[[", command)
        self.assertEqual(prompt["route"], "workflow:any2real")
        self.assertEqual(prompt["size"], "864x1280")

    def test_zimage_workflow_uses_tall_fast_scene_shape(self):
        character = {
            "id": "jane",
            "name": "Jane",
            "avatar_prompt": "confirmed adult brunette with natural expression",
            "adult_confirmed": True,
        }
        with patch.object(graydient_image, "load_config", return_value={"graydient": {"api_key": ""}}), patch.object(
            graydient_image, "load_character", return_value=character
        ):
            prompt = graydient_image.build_pirate_prompt(
                append_identity=True,
                character_id="jane",
                request="casual candid realistic photo, full body, backyard garden, looking at viewer",
                route="workflow:zimage-turbo",
                nsfw=False,
                images=12,
            )

        command = prompt["telegram_command"]
        self.assertTrue(command.startswith("/workflow /run:zimage-turbo "))
        self.assertIn("/size:832x1216", command)
        self.assertIn("/images:8", command)
        # Identity is now expressed as a lean consistency hint.
        self.assertIn("consistent face, consistent hair", command)
        self.assertNotIn("same person across images", command)
        self.assertNotIn("/sampler:", command)
        self.assertNotIn("[[", command)
        self.assertEqual(prompt["route"], "workflow:zimage-turbo")
        self.assertEqual(prompt["images"], 8)


if __name__ == "__main__":
    unittest.main()
