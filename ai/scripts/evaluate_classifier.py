import argparse
import csv
import json
import os
from collections import defaultdict
from pathlib import Path
from statistics import mean

from PIL import Image, ImageOps

from prepare_dataset import CLASSES, orientation_hashes
from smoke_train_materials import AI, sha256, verified_images


def configure_strict_fp32():
    import torch
    torch.backends.cudnn.allow_tf32 = False
    torch.backends.cuda.matmul.allow_tf32 = False
    torch.set_float32_matmul_precision("highest")


def predict(model, paths, device, imgsz, batch):
    for start in range(0, len(paths), batch):
        chunk = paths[start : start + batch]
        results = model.predict([str(path) for path in chunk], device=device, imgsz=imgsz,
                                batch=batch, stream=True, verbose=False)
        for expected, result in zip(chunk, results, strict=True):
            if Path(result.path).resolve() != expected.resolve() or result.probs is None:
                raise ValueError(f"Unexpected prediction result for {expected}")
            yield scores(result)


def scores(result):
    ranked = [(result.names[index], float(result.probs.data[index])) for index in result.probs.top5]
    return {
        "predicted": ranked[0][0], "confidence": ranked[0][1], "margin": ranked[0][1] - ranked[1][1],
        "alternatives": dict(ranked[1:]), "inference_ms": result.speed.get("inference"),
    }


def metrics(rows, labels):
    cells = {(actual, predicted): 0 for actual in labels for predicted in labels}
    for row in rows:
        cells[row["actual"], row["predicted"]] += 1
    per_class = {}
    for label in labels:
        true_positives = cells[label, label]
        support = sum(cells[label, predicted] for predicted in labels)
        predicted = sum(cells[actual, label] for actual in labels)
        per_class[label] = {
            "support": support, "correct": true_positives, "predicted": predicted,
            "precision": true_positives / predicted if predicted else 0.0,
            "recall": true_positives / support if support else 0.0,
            "f1": 2 * true_positives / (support + predicted) if support + predicted else 0.0,
        }
    return {
        "images": len(rows), "correct": sum(row["correct"] for row in per_class.values()),
        "top1": mean(row["correct"] for row in rows), "per_class": per_class,
        "macro_f1": mean(row["f1"] for row in per_class.values()),
        "weighted_f1": sum(row["f1"] * row["support"] for row in per_class.values()) / len(rows),
        "class_order": labels,
        "confusion_actual_rows_predicted_columns": [[cells[a, p] for p in labels] for a in labels],
    }


def confidence_summary(rows):
    bins = defaultdict(list)
    for row in rows:
        bins[min(int(row["confidence"] * 5), 4)].append(row)
    stats = [{
        "lower": index / 5, "upper": (index + 1) / 5, "count": len(items),
        "accuracy": mean(item["correct"] for item in items),
        "mean_confidence": mean(item["confidence"] for item in items),
    } for index, items in sorted(bins.items())]
    return {
        "bins": stats,
        "ece_5_bins": sum(row["count"] * abs(row["accuracy"] - row["mean_confidence"]) for row in stats) / len(rows),
        "mean_confidence_correct": mean(row["confidence"] for row in rows if row["correct"]) if any(row["correct"] for row in rows) else None,
        "mean_confidence_incorrect": mean(row["confidence"] for row in rows if not row["correct"]) if not all(row["correct"] for row in rows) else None,
    }


def save_split(output, rows, summary):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    with (output / "predictions.csv").open("w", encoding="utf-8", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(dict(row, alternatives=json.dumps(row["alternatives"])) for row in rows)
    (output / "metrics.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    labels = summary["class_order"]
    matrix = summary["confusion_actual_rows_predicted_columns"]
    figure, ax = plt.subplots(figsize=(6, 5), layout="constrained")
    picture = ax.imshow(matrix, cmap="Blues", vmin=0)
    figure.colorbar(picture, ax=ax)
    ax.set(xticks=range(len(labels)), xticklabels=labels, xlabel="Predicted",
           yticks=range(len(labels)), yticklabels=labels, ylabel="Actual",
           title=f"{output.name.capitalize()} confusion matrix")
    max_count = max(max(row) for row in matrix)
    for i, row in enumerate(matrix):
        for j, value in enumerate(row):
            ax.text(j, i, str(value), ha="center", va="center", color="white" if value > max_count / 2 else "black")
    figure.savefig(output / "confusion_matrix.png", dpi=150)
    plt.close(figure)


def sample_predictions(model, samples, images, device, imgsz):
    known_digests = {sha256(path) for path, _ in images}
    known_views = []
    for path, _ in images:
        with Image.open(path) as image:
            known_views.append(orientation_hashes(image)[0])
    rows = []
    for path in sorted(samples.glob("*")):
        if path.suffix.lower() not in {".jpg", ".jpeg", ".png", ".webp", ".bmp"}:
            continue
        try:
            with Image.open(path) as source:
                views = orientation_hashes(source)
                image = ImageOps.exif_transpose(source).convert("RGB")
            if sha256(path) in known_digests or min((a ^ b).bit_count() for a in views for b in known_views) <= 10:
                rows.append({"image": path.name, "skipped": "Exact or likely visual overlap with dataset"})
                continue
        except (OSError, ValueError, Image.DecompressionBombError) as error:
            rows.append({"image": path.name, "skipped": str(error)})
            continue
        result = model.predict(image, device=device, imgsz=imgsz, verbose=False)[0]
        rows.append({"image": path.name, **scores(result)})
    return rows


def main():
    parser = argparse.ArgumentParser(description="Evaluate a frozen material checkpoint on validation and test.")
    parser.add_argument("--run", type=Path, required=True)
    parser.add_argument("--device", choices=("auto", "0", "cpu"), default="auto")
    parser.add_argument("--samples", type=Path, default=AI / "datasets" / "samples")
    parser.add_argument("--skip-samples", action="store_true", help="Evaluate only the dataset splits")
    parser.add_argument("--output", type=Path, help="Unused evaluation directory inside the run; preserves earlier results")
    parser.add_argument("--strict-fp32", action="store_true", help="Disable TF32 for comparisons with CPU/ONNX")
    args = parser.parse_args()
    run = args.run.resolve()
    output = args.output.resolve() if args.output else run / "evaluation"
    if not output.is_relative_to(run):
        parser.error("Evaluation output must be inside the selected run.")
    if output.exists():
        parser.error("Evaluation already exists. Preserve it before starting a separate run.")
    config = json.loads((run / "training_config.json").read_text(encoding="utf-8"))
    training = json.loads((run / "training_summary.json").read_text(encoding="utf-8"))
    data = Path(config["dataset"]).resolve()
    weights = run / "train" / "weights" / "best.pt"
    if sha256(data / "manifest.json") != config["manifest_sha256"] or sha256(weights) != training["best_sha256"]:
        parser.error("Dataset manifest or selected checkpoint changed since training.")
    classes = set(config.get("classes", CLASSES))
    images, _ = verified_images(data, classes)
    manifest = json.loads((data / "manifest.json").read_text(encoding="utf-8"))
    metadata = {item["output"]: item for item in manifest.values() if item["status"] == "kept"}
    os.environ["YOLO_AUTOINSTALL"] = "false"
    import torch
    from ultralytics import YOLO
    if args.strict_fp32:
        configure_strict_fp32()

    has_cuda = torch.cuda.is_available()
    if args.device == "0" and not has_cuda:
        parser.error("CUDA unavailable. Use --device cpu.")
    device = 0 if args.device != "cpu" and has_cuda else "cpu"
    model = YOLO(str(weights))
    names = [model.names[i] for i in range(len(model.names))]
    if set(names) != classes:
        parser.error(f"Checkpoint labels do not match SisaJadi classes: {names}")
    imgsz, batch = (config["parameters"][key] for key in ("imgsz", "batch"))
    output.mkdir()
    (output / "evaluation_settings.json").write_text(json.dumps({
        "strict_fp32": args.strict_fp32, "device": str(device),
        "cudnn_allow_tf32": torch.backends.cudnn.allow_tf32,
        "cuda_matmul_allow_tf32": torch.backends.cuda.matmul.allow_tf32,
        "float32_matmul_precision": torch.get_float32_matmul_precision(),
    }, indent=2) + "\n", encoding="utf-8")
    for split in ("val", "test"):
        cases = [(path, relative) for path, relative in images if relative.parts[0] == split]
        results = predict(model, [path for path, _ in cases], device, imgsz, batch)
        rows = []
        for (_, relative), result in zip(cases, results, strict=True):
            actual = relative.parts[1]
            image_path = relative.as_posix()
            row = metadata[image_path]
            rows.append({"image": image_path, "actual": actual, **result,
                         "domain_type": row.get("domain_type", "unknown"),
                         "source_dataset": row.get("source_dataset", "unknown"),
                         "correct": result["predicted"] == actual})
        summary = metrics(rows, names)
        if split == "val":
            summary["confidence"] = confidence_summary(rows)
        elif any(row["domain_type"] != "unknown" for row in rows):
            summary["by_domain"] = {}
            for domain in ("production_waste", "finished_product", "generic_material", "unknown"):
                selected = [row for row in rows if row["domain_type"] == domain]
                if not selected:
                    summary["by_domain"][domain] = {"images": 0, "top1": None}
                    continue
                domain_metrics = metrics(selected, names)
                supported = [item["f1"] for item in domain_metrics["per_class"].values() if item["support"]]
                domain_metrics["macro_f1_supported_classes"] = mean(supported)
                summary["by_domain"][domain] = domain_metrics
        destination = output / split
        destination.mkdir()
        save_split(destination, rows, summary)
        print(f"{split}: {summary['correct']}/{summary['images']} top-1", flush=True)
    if not args.skip_samples:
        samples = sample_predictions(model, args.samples, images, device, imgsz)
        (output / "field_samples.json").write_text(json.dumps(samples, indent=2) + "\n", encoding="utf-8")
        for row in samples:
            print(json.dumps(row), flush=True)


if __name__ == "__main__":
    main()
