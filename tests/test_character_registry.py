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


if __name__ == "__main__":
    unittest.main()
