import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

import main_app
from backend.services import memory_store


class StateApiVisualStateTests(unittest.TestCase):
    def test_state_api_tracks_previous_visual_state_when_visual_changes(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with patch.object(memory_store, "DATA_DIR", Path(tmpdir) / "data"):
                client = TestClient(main_app.app)

                first = client.post(
                    "/api/state/lilly",
                    json={
                        "visual_state": {
                            "asset_id": "asset_office",
                            "category": "office",
                            "expression": "flirty",
                            "source": "probe_a",
                        }
                    },
                )
                second = client.post(
                    "/api/state/lilly",
                    json={
                        "visual_state": {
                            "asset_id": "asset_teasing",
                            "category": "teasing",
                            "expression": "sultry",
                            "source": "probe_b",
                        }
                    },
                )

        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 200)
        state = second.json()["state"]
        self.assertEqual(state["visual_state"]["asset_id"], "asset_teasing")
        self.assertEqual(state["previous_visual_state"]["asset_id"], "asset_office")
        self.assertEqual(state["previous_visual_state"]["category"], "office")
        self.assertEqual(state["previous_visual_state"]["expression"], "flirty")


if __name__ == "__main__":
    unittest.main()
