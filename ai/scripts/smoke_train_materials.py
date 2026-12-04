import argparse
import hashlib
import json
import os
import shutil
from collections import Counter
from pathlib import Path

from PIL import Image

AI = Path(__file__).resolve().parents[1]
LABELS = {"organic", "plastic"}
SPLITS = ("train", "val", "test")


def sha256(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def verified_images(dataset, labels=LABELS):
    manifest = json.loads((dataset / "manifest.json").read_text(encoding="utf-8"))
    images = []
    seen = set()
    counts = {split: Counter() for split in SPLITS}
    for row in manifest.values():
        if row["status"] != "kept":
            continue
        relative = Path(row["output"])
        if relative.anchor or len(relative.parts) != 3 or ".." in relative.parts:
            raise ValueError(f"Invalid manifest path: {relative}")
        split, label, _ = relative.parts
        if split not in counts or label not in labels or label != row["label"]:
            raise ValueError(f"Unexpected label or split in {relative}")
        source = (dataset / relative).resolve()
        if not source.is_relative_to(dataset):
            raise ValueError(f"Image is outside dataset: {relative}")
        digest = sha256(source)
        if digest != row["sha256"] or digest in seen:
            raise ValueError(f"Changed or duplicate image: {relative}")
        with Image.open(source) as image:
            image.load()
        seen.add(digest)
        counts[split][label] += 1
        images.append((source, relative))
    if any(set(counts[split]) != labels for split in SPLITS):
        raise ValueError(f"All three splits must contain {', '.join(sorted(labels))}.")
    return images, counts


def main():
    parser = argparse.ArgumentParser(description="Run an isolated two-class classification smoke test.")
    parser.add_argument("--output", type=Path, required=True, help="New experiment directory")
    parser.add_argument("--device", choices=("cuda", "cpu"), default="cuda")
    args = parser.parse_args()
    out = args.output.resolve()
    dataset = AI / "datasets" / "materials-phase27"
    weights = AI / "models" / "yolo26n-cls.pt"
    if not out.is_relative_to(AI / "experiments") or out.exists():
        parser.error("Use a new directory inside ai/experiments.")
    if not weights.is_file():
        parser.error("The local yolo26n-cls.pt checkpoint is required.")

    os.environ["YOLO_AUTOINSTALL"] = "false"
    import torch
    import ultralytics
    from ultralytics import YOLO

    if args.device == "cuda" and not torch.cuda.is_available():
        parser.error("CUDA is unavailable. Select --device cpu to use CPU.")
    device = 0 if args.device == "cuda" else "cpu"
    images, counts = verified_images(dataset)
    print(f"Verified {len(images)} input images. Class counts: {counts}", flush=True)
    model = YOLO(str(weights))
    if model.task != "classify":
        parser.error("The checkpoint must be a classification model.")

    out.mkdir(parents=True, exist_ok=False)
    data = out / "data"
    for source, relative in images:
        destination = data / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, destination)

    params = dict(epochs=3, batch=8, imgsz=224, seed=42, deterministic=True, workers=0,
                  amp=False, cache=False, plots=False, device=device)
    model.train(data=str(data), project=str(out), name="train", **params)
    best = out / "train" / "weights" / "best.pt"
    trained = YOLO(str(best))
    metrics = trained.val(data=str(data), split="test", project=str(out), name="test",
                          imgsz=224, batch=8, workers=0, device=device, plots=True)
    labels = [trained.names[i] for i in range(len(trained.names))]
    matrix = metrics.confusion_matrix.matrix.astype(int).tolist()
    if [sum(column) for column in zip(*matrix)] != [counts["test"][label] for label in labels]:
        raise RuntimeError("Evaluation confusion counts do not match the held-out split.")
    result = {
        "purpose": "Pipeline smoke test only",
        "ultralytics": ultralytics.__version__,
        "torch": torch.__version__,
        "device": torch.cuda.get_device_name(0) if args.device == "cuda" else "CPU",
        "dataset_manifest_sha256": sha256(dataset / "manifest.json"),
        "pretrained_weights_sha256": sha256(weights),
        "params": params,
        "counts": counts,
        "test_top1": float(metrics.top1),
        "confusion_axes": "rows: predicted, columns: actual",
        "class_order": labels,
        "test_confusion_matrix": matrix,
    }
    (out / "smoke_results.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result, indent=2), flush=True)


if __name__ == "__main__":
    main()
