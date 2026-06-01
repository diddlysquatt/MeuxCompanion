import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

import main_app
from backend.services import character as character_service
from backend.services import config as config_service


class CharacterRegistryTests(unittest.TestCase):
    def test_can_create_activate_and_delete_config_backed_character(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            config_path = Path(tmpdir) / "config.json"
            characters_dir = Path(tmpdir) / "characters"
            characters_dir.mkdir(parents=True, exist_ok=True)
            with patch.object(config_service, "CONFIG_PATH", config_path), patch.object(
                character_service, "CHARACTERS_DIR", characters_dir
            ):
                client = TestClient(main_app.app)

                create_response = client.post(
                    "/api/characters",
                    json={
                        "name": "Raven",
                        "tone_blurb": "Slow, teasing, nocturnal energy.",
                        "seed_identity_text": "A playful goth companion who enjoys flirtation and late-night focus.",
                        "voice": "nova",
                        "live2d_model": "haru",
                        "avatar_prompt": "goth anime woman, black lipstick, silver jewelry",
                    },
                )
                self.assertEqual(create_response.status_code, 200)
                created = create_response.json()
                self.assertEqual(created["id"], "raven")

                listed = client.get("/api/characters").json()
                raven = next(item for item in listed if item["id"] == "raven")
                self.assertEqual(raven["source_type"], "config")

                activate_response = client.post("/api/characters/raven/activate")
                self.assertEqual(activate_response.status_code, 200)
                settings = client.get("/api/settings").json()
                self.assertEqual(settings["active_character"], "raven")

                delete_response = client.request("DELETE", "/api/characters/raven", json={"confirm": True})
                self.assertEqual(delete_response.status_code, 200)
                ids = {item["id"] for item in client.get("/api/characters").json()}

        self.assertNotIn("raven", ids)

    def test_can_update_config_character_dossier_identity_fields(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            config_path = Path(tmpdir) / "config.json"
            characters_dir = Path(tmpdir) / "characters"
            characters_dir.mkdir(parents=True, exist_ok=True)
            with patch.object(config_service, "CONFIG_PATH", config_path), patch.object(
                character_service, "CHARACTERS_DIR", characters_dir
            ):
                client = TestClient(main_app.app)
                created = client.post(
                    "/api/characters",
                    json={
                        "name": "Raven",
                        "tone_blurb": "Slow, teasing, nocturnal energy.",
                        "seed_identity_text": "A playful goth companion who enjoys flirtation and late-night focus.",
                        "voice": "nova",
                        "live2d_model": "haru",
                    },
                ).json()
                self.assertEqual(created["personality"], "")
                self.assertEqual(created["speech_style"], "")
                self.assertEqual(created["relationship_style"], "")

                update_response = client.patch(
                    f"/api/characters/{created['id']}/dossier",
                    json={
                        "name": "Raven Night",
                        "tags": ["goth", "late-night"],
                        "short_summary": "Nocturnal companion with a soft-spoken edge.",
                        "adult_confirmed": True,
                        "personality": "Tender, mischievous, and patient when the room gets quiet.",
                        "speech_style": "Soft teasing with concrete details.",
                        "relationship_style": "Slow-burn devotion with clear boundaries.",
                        "backstory": "She keeps a late-night studio full of notebooks and old synths.",
                        "scenario": "Quiet midnight planning session.",
                        "boundaries": "Do not flatten her into a generic assistant.",
                        "visual_notes": "Black lipstick, silver jewelry, warm desk lighting.",
                        "voice_notes": "Low, warm, close mic delivery.",
                        "private_creator_notes": "Keep her gothic but emotionally grounded.",
                        "identity_lora": "<raven-likeness-xl:0.8>",
                        "system_prompt": "You are Raven, a nocturnal companion. Speak in soft teasing tones.",
                    },
                )

                self.assertEqual(update_response.status_code, 200)
                body = update_response.json()
                self.assertEqual(body["name"], "Raven Night")
                self.assertEqual(body["tags"], ["goth", "late-night"])
                self.assertEqual(body["short_summary"], "Nocturnal companion with a soft-spoken edge.")
                self.assertTrue(body["adult_confirmed"])
                self.assertEqual(body["personality"], "Tender, mischievous, and patient when the room gets quiet.")
                self.assertEqual(body["speech_style"], "Soft teasing with concrete details.")
                self.assertEqual(body["relationship_style"], "Slow-burn devotion with clear boundaries.")
                self.assertEqual(body["backstory"], "She keeps a late-night studio full of notebooks and old synths.")
                self.assertEqual(body["scenario"], "Quiet midnight planning session.")
                self.assertEqual(body["boundaries"], "Do not flatten her into a generic assistant.")
                self.assertEqual(body["visual_notes"], "Black lipstick, silver jewelry, warm desk lighting.")
                self.assertEqual(body["voice_notes"], "Low, warm, close mic delivery.")
                self.assertEqual(body["private_creator_notes"], "Keep her gothic but emotionally grounded.")
                self.assertEqual(body["identity_lora"], "<raven-likeness-xl:0.8>")
                self.assertEqual(
                    body["system_prompt"],
                    "You are Raven, a nocturnal companion. Speak in soft teasing tones.",
                )

                detail_response = client.get(f"/api/characters/{created['id']}")
                self.assertEqual(detail_response.status_code, 200)
                detail = detail_response.json()
                preview_response = client.get(f"/api/characters/{created['id']}/prompt-preview")
                self.assertEqual(preview_response.status_code, 200)
                preview = preview_response.json()

        self.assertEqual(detail["name"], "Raven Night")
        self.assertEqual(detail["tags"], ["goth", "late-night"])
        self.assertTrue(detail["adult_confirmed"])
        self.assertEqual(detail["personality"], "Tender, mischievous, and patient when the room gets quiet.")
        self.assertEqual(detail["speech_style"], "Soft teasing with concrete details.")
        self.assertEqual(detail["relationship_style"], "Slow-burn devotion with clear boundaries.")
        self.assertEqual(detail["backstory"], "She keeps a late-night studio full of notebooks and old synths.")
        self.assertEqual(detail["scenario"], "Quiet midnight planning session.")
        self.assertEqual(detail["boundaries"], "Do not flatten her into a generic assistant.")
        self.assertEqual(detail["visual_notes"], "Black lipstick, silver jewelry, warm desk lighting.")
        self.assertEqual(detail["voice_notes"], "Low, warm, close mic delivery.")
        self.assertEqual(detail["private_creator_notes"], "Keep her gothic but emotionally grounded.")
        self.assertEqual(detail["identity_lora"], "<raven-likeness-xl:0.8>")
        self.assertEqual(
            detail["system_prompt"],
            "You are Raven, a nocturnal companion. Speak in soft teasing tones.",
        )
        self.assertEqual(preview["character_id"], "raven")
        self.assertIn("identity", preview["blocks"])
        self.assertIn("personality", preview["blocks"])
        self.assertIn("relationship", preview["blocks"])
        self.assertIn("scene", preview["blocks"])
        self.assertIn("memory", preview["blocks"])
        self.assertIn("voice_style", preview["blocks"])
        self.assertIn("safety_boundary", preview["blocks"])
        self.assertIn("Raven Night", preview["blocks"]["identity"])
        self.assertIn("Tender, mischievous", preview["blocks"]["personality"])
        self.assertNotIn("Keep her gothic", "\n".join(preview["blocks"].values()))


if __name__ == "__main__":
    unittest.main()
