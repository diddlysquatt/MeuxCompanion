import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from backend.services import avatar_assets


class ProviderServiceTests(unittest.TestCase):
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


if __name__ == "__main__":
    unittest.main()
