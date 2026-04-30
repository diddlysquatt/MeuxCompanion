import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from backend.services import character as character_service


class Live2DModelCapabilityTests(unittest.TestCase):
    def test_list_all_models_reports_lipsync_and_motion_metadata(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            models_dir = Path(tmpdir) / "live2d"
            vrm_dir = Path(tmpdir) / "vrm"
            model_dir = models_dir / "mao"
            model_dir.mkdir(parents=True, exist_ok=True)
            vrm_dir.mkdir(parents=True, exist_ok=True)
            expression_mappings_dir = Path(tmpdir) / "expression_mappings"
            expression_mappings_dir.mkdir(parents=True, exist_ok=True)

            (model_dir / "Mao.model3.json").write_text(
                json.dumps(
                    {
                        "Version": 3,
                        "FileReferences": {
                            "Moc": "Mao.moc3",
                            "DisplayInfo": "Mao.cdi3.json",
                            "Physics": "Mao.physics3.json",
                            "Pose": "Mao.pose3.json",
                            "Expressions": [{"Name": "smile", "File": "exp/smile.exp3.json"}],
                            "Motions": {
                                "Idle": [{"File": "motions/idle.motion3.json"}],
                                "TapBody": [{"File": "motions/tap.motion3.json"}],
                            },
                        },
                        "Groups": [
                            {"Target": "Parameter", "Name": "EyeBlink", "Ids": ["ParamEyeLOpen", "ParamEyeROpen"]},
                            {"Target": "Parameter", "Name": "LipSync", "Ids": []},
                        ],
                    }
                ),
                encoding="utf-8",
            )
            (model_dir / "Mao.cdi3.json").write_text(
                json.dumps(
                    {
                        "Parameters": [
                            {"Id": "ParamMouthOpenY"},
                            {"Id": "ParamMouthForm"},
                        ]
                    }
                ),
                encoding="utf-8",
            )
            (expression_mappings_dir / "mao.json").write_text(
                json.dumps({"tender": "exp_tender", "teasing": "exp_teasing"}),
                encoding="utf-8",
            )

            with patch.object(character_service, "MODELS_DIR", models_dir), patch.object(
                character_service, "VRM_MODELS_DIR", vrm_dir
            ), patch("backend.services.expressions.MAPPINGS_DIR", expression_mappings_dir):
                models = character_service.list_all_models()

        mao = next(model for model in models if model["id"] == "mao")
        self.assertEqual(mao["type"], "live2d")
        self.assertTrue(mao["capabilities"]["has_lipsync"])
        self.assertIn("ParamMouthOpenY", mao["capabilities"]["lip_sync_params"])
        self.assertEqual(mao["capabilities"]["expression_count"], 1)
        self.assertEqual(mao["capabilities"]["motion_count"], 2)
        self.assertIn("Idle", mao["capabilities"]["motion_groups"])
        self.assertTrue(mao["capabilities"]["has_physics"])
        self.assertTrue(mao["capabilities"]["has_pose"])
        self.assertEqual(mao["expression_mapping"]["tender"], "exp_tender")
        self.assertEqual(mao["expression_mapping"]["teasing"], "exp_teasing")

    def test_live2d_mapping_autogeneration_does_not_mutate_imported_rig(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            models_dir = root / "live2d"
            vrm_dir = root / "vrm"
            sidecar_dir = root / "live2d_mappings"
            model_dir = models_dir / "loose"
            model_dir.mkdir(parents=True, exist_ok=True)
            vrm_dir.mkdir(parents=True, exist_ok=True)
            (model_dir / "smile.exp3.json").write_text("{}", encoding="utf-8")
            (model_dir / "Loose.cdi3.json").write_text(
                json.dumps({"Parameters": [{"Id": "ParamMouthOpenY"}]}),
                encoding="utf-8",
            )
            model3_payload = {
                "Version": 3,
                "FileReferences": {
                    "Moc": "Loose.moc3",
                    "DisplayInfo": "Loose.cdi3.json",
                    "Expressions": [],
                },
                "Groups": [{"Target": "Parameter", "Name": "LipSync", "Ids": []}],
            }
            model3_text = json.dumps(model3_payload, indent=2)
            model3_path = model_dir / "Loose.model3.json"
            model3_path.write_text(model3_text, encoding="utf-8")

            with patch.object(character_service, "MODELS_DIR", models_dir), patch.object(
                character_service, "VRM_MODELS_DIR", vrm_dir
            ), patch.object(character_service, "LIVE2D_MODEL_MAPPINGS_DIR", sidecar_dir):
                models = character_service.list_all_models()

            loose = next(model for model in models if model["id"] == "loose")
            self.assertEqual(model3_path.read_text(encoding="utf-8"), model3_text)
            self.assertFalse((model_dir / "mapping.json").exists())
            self.assertTrue((sidecar_dir / "loose.json").exists())
            self.assertEqual(loose["mapping"]["params"]["mouthOpen"], "ParamMouthOpenY")
            self.assertTrue(loose["capabilities"]["has_lipsync"])
            self.assertEqual(loose["capabilities"]["expression_count"], 0)
            self.assertEqual(loose["capabilities"]["loose_expression_count"], 1)
            self.assertEqual(loose["capabilities"]["loose_expression_files"], ["smile.exp3.json"])

    def test_legacy_in_rig_mapping_is_read_and_mirrored_to_sidecar(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            models_dir = root / "live2d"
            sidecar_dir = root / "live2d_mappings"
            model_dir = models_dir / "legacy"
            model_dir.mkdir(parents=True, exist_ok=True)
            (model_dir / "Legacy.model3.json").write_text(
                json.dumps({"Version": 3, "FileReferences": {}}),
                encoding="utf-8",
            )
            legacy_mapping = {
                "params": {
                    "mouthOpen": "CustomMouth",
                    "mouthForm": "CustomForm",
                    "eyeLeftOpen": "CustomEyeL",
                    "eyeRightOpen": "CustomEyeR",
                    "breath": "CustomBreath",
                    "bodyAngleX": "CustomBodyX",
                }
            }
            (model_dir / "mapping.json").write_text(json.dumps(legacy_mapping), encoding="utf-8")

            with patch.object(character_service, "MODELS_DIR", models_dir), patch.object(
                character_service, "LIVE2D_MODEL_MAPPINGS_DIR", sidecar_dir
            ):
                mapping = character_service.load_model_mapping("legacy")

            self.assertEqual(mapping["params"]["mouthOpen"], "CustomMouth")
            self.assertEqual(
                json.loads((sidecar_dir / "legacy.json").read_text(encoding="utf-8"))["params"]["mouthOpen"],
                "CustomMouth",
            )


if __name__ == "__main__":
    unittest.main()
