"""Compare a material checkpoint and its ONNX graph on the locked holdout."""

import argparse
import json
from pathlib import Path
from time import perf_counter

import cv2
import numpy as np
import onnxruntime as ort
import torch
from PIL import Image
from ultralytics.utils.patches import imread

from export_onnx import DATASET, MODEL_DIR, SIZE, load_checkpoint, sha256, write_json

MANIFEST_SHA = "da3870094ebc96bc07e55a511b01d9528503e1c6d38493935700938b01374187"


def validate(model_dir, run=None):
    dataset, manifest_sha, size = DATASET, MANIFEST_SHA, SIZE
    if run is not None:
        config = json.loads((run / "training_config.json").read_text(encoding="utf-8"))
        dataset, manifest_sha, size = Path(config["dataset"]), config["manifest_sha256"], config["parameters"]["imgsz"]
    report = model_dir / "validation_report.json"
    if report.exists():
        raise FileExistsError(report)
    metadata = json.loads((model_dir / "model_metadata.json").read_text())
    labels = json.loads((model_dir / "labels.json").read_text())
    onnx_path = model_dir / "best.onnx"
    manifest = dataset / "manifest.json"
    if sha256(onnx_path) != metadata["file"]["sha256"] or sha256(manifest) != manifest_sha:
        raise ValueError("Model or test manifest hash mismatch.")
    rows = sorted(
        (row for row in json.loads(manifest.read_text()).values()
         if row["split"] == "test" and row["status"] == "kept"),
        key=lambda row: row["output"],
    )
    actual_paths = {path.relative_to(dataset).as_posix() for path in (dataset / "test").glob("*/*") if path.is_file()}
    if not rows or (run is None and len(rows) != 233) or actual_paths != {row["output"] for row in rows}:
        raise ValueError("Held-out paths do not match the frozen manifest.")
    torch.set_num_threads(1)
    options = ort.SessionOptions()
    options.intra_op_num_threads = 1
    options.inter_op_num_threads = 1
    session = ort.InferenceSession(str(onnx_path), sess_options=options, providers=["CPUExecutionProvider"])
    [input_] = session.get_inputs()
    [output_] = session.get_outputs()
    model = (load_checkpoint(run / "train/weights/best.pt", metadata["checkpoint"]["sha256"], config["classes"])
             if run else load_checkpoint())
    if labels != [model.names[i] for i in range(len(labels))] or metadata["output"]["kind"] != "probabilities":
        raise ValueError("Label order or output interpretation mismatch.")
    model.predict(dataset / rows[0]["output"], device="cpu", imgsz=size, verbose=False)
    predictor = model.predictor
    warmup = np.zeros((1, 3, size, size), dtype=np.float32)
    predictions = []
    pt_times, ort_times, errors = [], [], []
    with torch.inference_mode():
        for _ in range(5):
            predictor.inference(torch.from_numpy(warmup))
            session.run([output_.name], {input_.name: warmup})
        for row in rows:
            path = dataset / row["output"]
            if sha256(path) != row["sha256"]:
                raise ValueError(f"Test image changed: {path}")
            bgr = imread(path)
            rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
            tensor = predictor.transforms(Image.fromarray(rgb)).unsqueeze(0)
            actual_input = predictor.preprocess(predictor.pre_transform([bgr]))
            if not torch.equal(tensor, actual_input):
                raise ValueError(f"Preprocessing differs from Ultralytics RGB input: {path}")
            if tensor.shape != (1, 3, size, size) or tensor.dtype != torch.float32 or not 0 <= tensor.min() <= tensor.max() <= 1:
                raise ValueError(f"Invalid input tensor: {path}")
            feed = {input_.name: tensor.numpy()}
            start = perf_counter()
            raw = predictor.inference(tensor)
            pt = (raw[0] if isinstance(raw, (list, tuple)) else raw).numpy()[0]
            pt_times.append((perf_counter() - start) * 1000)
            start = perf_counter()
            onnx_output = session.run([output_.name], feed)[0][0]
            ort_times.append((perf_counter() - start) * 1000)
            if any(not np.isfinite(x).all() or (x < 0).any() or not np.isclose(x.sum(), 1) for x in (pt, onnx_output)):
                raise ValueError(f"Invalid probability vector: {path}")
            errors.append(np.abs(pt - onnx_output))
            predictions.append({
                "image": row["output"], "domain": row["domain_type"], "target": row["target_class"],
                "pytorch_index": int(pt.argmax()), "onnx_index": int(onnx_output.argmax()),
                "pytorch_probabilities": pt.tolist(), "onnx_probabilities": onnx_output.tolist(),
                "pytorch_ms": pt_times[-1], "onnx_ms": ort_times[-1],
            })
    total = len(predictions)
    agreement = sum(row["pytorch_index"] == row["onnx_index"] for row in predictions)
    max_error = float(np.max(errors))
    summary = {
        "images": total,
        "top1_agreement": {"count": agreement, "fraction": agreement / total},
        "ground_truth_accuracy": {
            runtime: {"correct": count, "fraction": count / total}
            for runtime in ("pytorch", "onnx")
            for count in [sum(labels[row[f"{runtime}_index"]] == row["target"] for row in predictions)]
        },
        "raw_output_and_probability_absolute_error": {"max": max_error, "mean": float(np.mean(errors))},
        "inference_ms": {
            runtime: {"median": float(np.median(times)), "p95": float(np.percentile(times, 95))}
            for runtime, times in (("pytorch", pt_times), ("onnx", ort_times))
        },
        "method": "CPU, one thread per runtime, five warmups, model forward only, exact shared RGB NCHW FP32 tensor.",
        "manifest_sha256": manifest_sha,
        "model_sha256": metadata["file"]["sha256"],
        "class_order": labels,
        "checks_passed": agreement == total and max_error <= 1e-4,
    }
    write_json(report, {**summary, "predictions": predictions})
    print(json.dumps(summary, indent=2))
    if not summary["checks_passed"]:
        raise ValueError("Parity gate failed (requires full top-1 agreement and max absolute error ≤ 1e-4).")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model-dir", type=Path, default=MODEL_DIR)
    parser.add_argument("--run", type=Path)
    try:
        args = parser.parse_args()
        validate(args.model_dir.resolve(), args.run.resolve() if args.run else None)
    except Exception as error:
        raise SystemExit(f"Validation failed: {error}") from error
