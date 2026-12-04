"""Export the frozen Phase 4 classifier without altering the experiment."""

import argparse
import hashlib
import json
import shutil
from importlib.metadata import version
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import onnx
import onnxruntime as ort
from ultralytics import YOLO

ROOT = Path(__file__).resolve().parents[2]
MODEL_VERSION = "material-classifier-phase210-v1"
CHECKPOINT = ROOT / "ai" / "experiments" / MODEL_VERSION / "train/weights/best.pt"
CHECKPOINT_SHA = "115e93e3a9eeb469aeffa4e068538f528bb6c2fa8618f480af88aa82f8b7b274"
MODEL_DIR = ROOT / "ai" / "models" / MODEL_VERSION
DATASET = ROOT / "ai/datasets/materials-phase210"
SIZE = 224
CLASSES = {"organic", "plastic", "textile", "wood"}


def sha256(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def write_json(path, value):
    with path.open("x", encoding="utf-8") as output:
        json.dump(value, output, indent=2, allow_nan=False)
        output.write("\n")


def load_checkpoint():
    actual_hash = sha256(CHECKPOINT)
    if actual_hash != CHECKPOINT_SHA:
        raise ValueError(f"Checkpoint SHA-256 mismatch: {actual_hash}")
    model = YOLO(str(CHECKPOINT))
    if model.task != "classify" or set(model.names) != set(range(4)) or set(model.names.values()) != CLASSES:
        raise ValueError(f"Unexpected checkpoint task or labels: {model.task}, {model.names}")
    return model


def export(output):
    if output.exists():
        raise FileExistsError(f"Choose a new output directory: {output}")
    model = load_checkpoint()
    reference = next(iter(sorted((DATASET / "val").glob("*/*.jpg"))), None)
    if reference is None:
        raise ValueError("No real Phase 2.10 validation image is available for the checkpoint gate.")
    result = model.predict(reference, device="cpu", imgsz=SIZE, verbose=False)[0]
    transforms = model.predictor.transforms.transforms
    if (
        result.probs is None
        or result.probs.data.numel() != 4
        or not result.probs.data.isfinite().all()
        or not np.isclose(float(result.probs.data.sum()), 1)
        or [type(step).__name__ for step in transforms] != ["Resize", "CenterCrop", "ToTensor", "Normalize"]
        or transforms[0].size != SIZE
        or transforms[0].interpolation.value != "bilinear"
        or not transforms[0].antialias
        or tuple(transforms[1].size) != (SIZE, SIZE)
        or list(transforms[3].mean) != [0, 0, 0]
        or list(transforms[3].std) != [1, 1, 1]
    ):
        raise ValueError(f"Checkpoint inference or preprocessing gate failed: {transforms}")
    labels = [model.names[index] for index in range(4)]
    output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output.parent) as temporary:
        stage = Path(temporary) / "export"
        stage.mkdir()
        working_checkpoint = Path(temporary) / "best.pt"
        shutil.copy2(CHECKPOINT, working_checkpoint)
        exported = Path(YOLO(str(working_checkpoint)).export(
            format="onnx", imgsz=SIZE, batch=1, dynamic=False,
            device="cpu", opset=17, simplify=False,
        ))
        graph = onnx.load(exported)
        onnx.checker.check_model(graph, full_check=True)
        # Ultralytics includes machine-local training arguments in ONNX custom metadata.
        del graph.metadata_props[:]
        public_model = stage / "best.onnx"
        onnx.save(graph, public_model)
        session = ort.InferenceSession(str(public_model), providers=["CPUExecutionProvider"])
        [input_] = session.get_inputs()
        [output_] = session.get_outputs()
        if input_.shape != [1, 3, SIZE, SIZE] or output_.shape != [1, 4]:
            raise ValueError(f"Unexpected shapes: {input_.shape}, {output_.shape}")
        if input_.type != "tensor(float)" or output_.type != "tensor(float)":
            raise ValueError("Expected FP32 ONNX input and output.")
        producer = next(node for node in graph.graph.node if output_.name in node.output)
        if producer.op_type != "Softmax":
            raise ValueError(f"Unexpected output producer: {producer.op_type}")
        scores = session.run([output_.name], {input_.name: np.zeros(input_.shape, np.float32)})[0]
        if not np.isfinite(scores).all() or (scores < 0).any() or not np.isclose(scores.sum(), 1):
            raise ValueError("ONNX softmax output failed its probability check.")
        write_json(stage / "labels.json", labels)
        write_json(stage / "model_metadata.json", {
            "version": MODEL_VERSION,
            "checkpoint": {"path": CHECKPOINT.relative_to(ROOT).as_posix(), "sha256": CHECKPOINT_SHA},
            "input": {"name": input_.name, "shape": input_.shape, "dtype": "float32"},
            "output": {"name": output_.name, "shape": output_.shape, "dtype": "float32", "kind": "probabilities"},
            "class_indices": dict(enumerate(labels)),
            "file": {"name": public_model.name, "bytes": public_model.stat().st_size, "sha256": sha256(public_model)},
            "preprocessing": {
                "color": "RGB", "orientation": "EXIF", "layout": "NCHW",
                "short_edge": SIZE, "resize": "bilinear_antialias",
                "crop": "center_round_half_to_even", "scale": 255,
            },
            "export": {"opset": 17, "simplified": False},
            "dependencies": {name: version(name) for name in (
                "ultralytics", "torch", "torchvision", "Pillow", "onnx", "onnxruntime"
            )},
        })
        stage.rename(output)
    print(f"Exported {output} with labels {labels}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=MODEL_DIR)
    try:
        export(parser.parse_args().output.resolve())
    except Exception as error:
        raise SystemExit(f"Export failed: {error}") from error
