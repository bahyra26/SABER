import argparse
import csv
import json
import math
import os
import shutil
import sys
from importlib.metadata import version
from pathlib import Path
from time import perf_counter

from prepare_dataset import CLASSES
from smoke_train_materials import AI, sha256, verified_images

DEFAULT_DATASET = AI / "datasets" / "materials-phase29"


def verify_dataset_report(data, counts, image_count):
    grouped_report = data / "class_distribution.json"
    if grouped_report.is_file():
        report = json.loads(grouped_report.read_text(encoding="utf-8"))
        audit = json.loads((data / "duplicate_audit.json").read_text(encoding="utf-8"))
        if report["counts_by_split"] != counts or audit["accepted_distinct_hashes"] != image_count:
            raise ValueError("Manifest, duplicate audit, and split counts differ.")
        if audit.get("near_distance") is None:
            raise ValueError("A near-duplicate audit is required.")
        manifest = json.loads((data / "manifest.json").read_text(encoding="utf-8"))
        split_by_group = {}
        for row in manifest.values():
            if row["status"] != "kept":
                continue
            split, label, _ = Path(row["output"]).parts
            if row["split"] != split or row["target_class"] != label:
                raise ValueError(f"Inconsistent split or target class: {row['output']}")
            for kind in ("duplicate_group", "capture_group", "split_group"):
                group = row[kind]
                if group is None and kind == "capture_group":
                    continue
                if not group or split_by_group.setdefault((kind, group), split) != split:
                    raise ValueError(f"Missing or cross-split {kind}: {group}")
        return
    report = json.loads((data / "report.json").read_text(encoding="utf-8"))
    if report["near_duplicate_pairs"] or report["near_duplicate_distance"] is None:
        raise ValueError("The dataset needs a clean near-duplicate audit.")
    if any(report["counts"][label][split] != count for split, row in counts.items() for label, count in row.items()):
        raise ValueError("Manifest and dataset report counts differ.")


def main():
    parser = argparse.ArgumentParser(description="Fine-tune pretrained YOLO26n on a verified material snapshot.")
    parser.add_argument("--classes", nargs="+", default=list(CLASSES),
                        choices=(*CLASSES, "paper", "battery_review", "medical_review", "unsupported_review", "material_candidate"))
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--dataset", type=Path, default=DEFAULT_DATASET)
    parser.add_argument("--weights", type=Path, default=AI / "models" / "yolo26n-cls.pt")
    parser.add_argument("--device", choices=("auto", "0", "cpu"), default="auto")
    parser.add_argument("--epochs", type=int, default=50)
    parser.add_argument("--imgsz", type=int, default=224)
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--patience", type=int, default=10)
    parser.add_argument("--optimizer", default="auto")
    parser.add_argument("--lr0", type=float, help="Initial learning rate; use an explicit optimizer to apply it")
    parser.add_argument("--workers", type=int, default=0)
    args = parser.parse_args()
    out, data, weights = (path.resolve() for path in (args.output, args.dataset, args.weights))
    if out.exists() or not out.is_relative_to(AI / "experiments"):
        parser.error("Choose an unused directory under ai/experiments.")
    if not weights.is_file() or weights.suffix.lower() != ".pt":
        parser.error("A local pretrained .pt checkpoint is required.")
    if min(args.epochs, args.imgsz, args.batch, args.patience) < 1:
        parser.error("Epochs, image size, batch, and patience must be positive.")

    if args.workers < 0:
        parser.error("Workers must be non-negative.")
    if args.lr0 is not None and (not math.isfinite(args.lr0) or args.lr0 <= 0 or args.optimizer == "auto"):
        parser.error("--lr0 must be finite and positive, with an explicit --optimizer.")
    try:
        if len(args.classes) != len(set(args.classes)) or len(args.classes) < 2:
            raise ValueError("Provide at least two distinct classes.")
        images, counts = verified_images(data, set(args.classes))
        verify_dataset_report(data, counts, len(images))
    except (OSError, ValueError, KeyError) as error:
        parser.error(str(error))
    print(f"Verified {len(images)} readable, unique images: {counts}", flush=True)
    if any(sum(row[label] for row in counts.values()) < 30 for label in args.classes):
        print("Small class detected. Treat this run as a local benchmark only.", flush=True)

    os.environ["YOLO_AUTOINSTALL"] = "false"
    import torch
    import torchvision
    import ultralytics
    from ultralytics import YOLO

    has_cuda = torch.cuda.is_available()
    if args.device == "0" and not has_cuda:
        parser.error("CUDA unavailable. Use --device cpu.")
    device = 0 if args.device != "cpu" and has_cuda else "cpu"
    runtime = {"python": sys.version.split()[0], "torch": torch.__version__,
               "torchvision": torchvision.__version__, "ultralytics": ultralytics.__version__}
    if device == 0:
        free, total = torch.cuda.mem_get_info(0)
        runtime.update(cuda=torch.version.cuda, gpu=torch.cuda.get_device_name(0),
                       free_mib=free // 2**20, total_mib=total // 2**20)
    model = YOLO(str(weights))
    if model.task != "classify":
        parser.error("The checkpoint must be a classification model.")

    out.mkdir(parents=True, exist_ok=False)
    for source, relative in images:
        if relative.parts[0] == "test":
            continue
        destination = out / "data" / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, destination)
    params = dict(epochs=args.epochs, batch=args.batch, imgsz=args.imgsz, seed=args.seed,
                  patience=args.patience, optimizer=args.optimizer, device=device, workers=args.workers,
                  amp=False, deterministic=True, cache=False, plots=True)
    if args.lr0 is not None:
        params["lr0"] = args.lr0
        params["warmup_bias_lr"] = args.lr0
    record = {"dataset": str(data), "manifest_sha256": sha256(data / "manifest.json"),
              "initial_weights": str(weights), "initial_weights_sha256": sha256(weights),
              "counts": counts, "classes": args.classes, "runtime": runtime, "parameters": params}
    config = out / "training_config.json"
    config.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
    dependencies = {name: version(name) for name in
                    ("ultralytics", "torch", "torchvision", "Pillow", "numpy", "opencv-python", "matplotlib")}
    (out / "dependency_versions.json").write_text(json.dumps(dependencies, indent=2) + "\n", encoding="utf-8")
    started = perf_counter()
    model.train(data=str(out / "data"), project=str(out), name="train", **params)
    duration = perf_counter() - started
    with (out / "train" / "results.csv").open(encoding="utf-8", newline="") as file:
        epochs_completed = sum(1 for _ in csv.DictReader(file))
    summary = {"epochs_completed": epochs_completed, "training_seconds": round(duration, 3)}
    for name in ("best", "last"):
        checkpoint = out / "train" / "weights" / f"{name}.pt"
        summary[f"{name}_sha256"] = sha256(checkpoint)
    (out / "training_summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2), flush=True)


if __name__ == "__main__":
    main()
