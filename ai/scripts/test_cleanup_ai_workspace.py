import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import cleanup_ai_workspace as cleanup


class CleanupGuards(unittest.TestCase):
    def test_scope_identity_and_retained_original(self):
        with tempfile.TemporaryDirectory() as directory:
            ai = Path(directory)
            relative = "experiments/run/data/train/paper/image.jpg"
            target = ai / relative
            target.parent.mkdir(parents=True)
            target.write_bytes(b"original")
            original = ai / "datasets/frozen/train/paper/image.jpg"
            original.parent.mkdir(parents=True)
            original.write_bytes(target.read_bytes())
            entry = {"path": relative, "kind": "training_copy", "action": "SAFE_DELETE", "bytes": 8,
                     "sha256": cleanup.digest(target), "retained_original": original.relative_to(ai).as_posix()}
            with patch.object(cleanup, "AI", ai), patch.object(cleanup.checked_path, "__defaults__", (ai,)):
                self.assertEqual(cleanup.verify_entry(entry), target)
                for path in ("../outside", str(target.resolve()), "datasets/frozen/train/paper/image.jpg"):
                    with self.assertRaises((ValueError, FileNotFoundError)):
                        cleanup.verify_entry({**entry, "path": path})
                for path in ("models/active/best.onnx", ".venv/python.exe", "annotations/human.csv"):
                    protected = ai / path
                    protected.parent.mkdir(parents=True, exist_ok=True)
                    protected.write_bytes(b"original")
                    with self.assertRaises(ValueError):
                        cleanup.verify_entry({**entry, "path": path})
                original.write_bytes(b"modified")
                with self.assertRaises(ValueError):
                    cleanup.verify_entry(entry)
                original.write_bytes(b"original")
                target.write_bytes(b"modified")
                with self.assertRaises(ValueError):
                    cleanup.verify_entry(entry)

    def test_no_confirmation_or_dependency_change_refuses_before_unlink(self):
        with tempfile.TemporaryDirectory() as directory:
            ai = Path(directory)
            (ai / "cleanup").mkdir()
            manifest = ai / "cleanup/cleanup_manifest.json"
            manifest.write_text(json.dumps({"entries": [], "dependency_snapshot": {}}))
            with patch.object(cleanup, "AI", ai), patch.object(cleanup.checked_path, "__defaults__", (ai,)), patch.object(Path, "unlink") as unlink:
                with patch("sys.argv", ["cleanup", "--manifest", str(manifest), "--apply"]):
                    with self.assertRaises(ValueError):
                        cleanup.main()
                with patch("sys.argv", ["cleanup", "--manifest", str(manifest)]), patch.object(cleanup, "dependencies", return_value={"changed": "hash"}):
                    with self.assertRaises(ValueError):
                        cleanup.main()
                unlink.assert_not_called()


if __name__ == "__main__":
    unittest.main()
