"""Prepare and benchmark a manifest-backed, local-research OOD experiment."""

import argparse
import csv
import hashlib
import json
import os
import random
import time
from collections import Counter, defaultdict
from pathlib import Path

os.environ["YOLO_AUTOINSTALL"] = "false"
from PIL import Image, ImageOps, ImageDraw

from storage_budget import AI_ROOT as AI, directory_size_bytes, sha256_file, write_json
from prepare_dataset import orientation_hashes
from build_benchmark_protection import ProtectedBenchmarkMatcher
from audit_and_build_manifests import _lsh_near_pairs

OUT = AI / "experiments/phase12-ood-v1"
MATERIAL = AI / "experiments/material-classifier-five-v2-finetune/train/weights/best.pt"
SCREEN = AI / "experiments/safety-screening-v1/train/weights/best.pt"
INITIAL = AI / "models/yolo26n-cls.pt"


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def counts(rows, key):
    return dict(sorted(Counter(str(r[key]) for r in rows).items()))


def object_group(row):
    label = row["provisional_label"]
    if row["objective"] == "material_classification":
        return label
    if "shoe" in label or "footwear" in label or row["original_label"] == "shoes":
        return "shoes"
    for text, group in [("electronics", "electronics"), ("ceramics", "ceramics"),
                        ("accessories", "accessories"), ("mixed", "mixed_materials"),
                        ("composite", "mixed_materials"), ("toys", "toys")]:
        if text in label:
            return group
    return "other_unsupported"


def prepare():
    if OUT.exists():
        raise FileExistsError(OUT)
    baseline, _ = directory_size_bytes(AI)
    OUT.mkdir(parents=True)
    inventory = list(csv.DictReader((AI / "datasets/manifests/image_inventory.csv").open(encoding="utf-8")))
    protected = read(AI / "datasets/benchmarks/protected_benchmarks_manifest.json")
    failures = read(AI / "datasets/benchmarks/failure_cases_registry.json")["failure_cases"]
    failure_hashes = {r["sha256"] for r in failures}
    matcher = ProtectedBenchmarkMatcher(protected)
    protected_by_hash = {r["sha256"]: r for r in protected["records"]}
    capture = {}
    for path in (AI / "datasets/processed").rglob("records.json"):
        payload = read(path)
        for row in payload if isinstance(payload, list) else payload.get("records", []):
            capture[row.get("processed_sha256")] = row.get("capture_group", "")
    material_manifest = read(AI / "datasets/materials-five-expanded-v2/manifest.json")
    safety_manifest = read(AI / "datasets/safety-screening-v1/manifest.json")
    for row in [*material_manifest.values(), *safety_manifest.values()]:
        if row.get("sha256"):
            capture[row["sha256"]] = row.get("capture_group") or ""
    issues, selected, excluded, frozen = [], [], [], {}
    for n, row in enumerate(inventory):
        path = (AI / row["file_path"]).resolve()
        if not path.is_relative_to(AI) or not path.is_file():
            issues.append({"path": row["file_path"], "error": "missing_or_outside_ai"})
            continue
        digest = sha256_file(path)
        if digest != row["processed_sha256"]:
            issues.append({"path": row["file_path"], "error": "sha256_mismatch"})
        try:
            with Image.open(path) as image:
                image.load()
                fingerprints = [f"{v:032x}" for v in orientation_hashes(image)]
        except (OSError, ValueError) as error:
            issues.append({"path": row["file_path"], "error": str(error)})
            continue
        if row["objective"] not in {"material_classification", "unknown_object_screening"}:
            continue
        row = dict(row, y=int(row["objective"] == "unknown_object_screening"),
                   group=object_group(row), fingerprints=fingerprints,
                   capture_group=capture.get(digest, ""), original_split=row["split"])
        reason = None
        if row["ambiguous_flag"] == "true":
            reason = "ambiguous_source_annotation"
        elif row["dataset_id"] == "taco_ood":
            reason = "whole_scene_litter_label_may_include_supported_materials_and_unresolved_rights"
        elif digest in failure_hashes:
            row["split"] = "regression"
        elif row["split"] == "train":
            match = matcher.match(raw_sha256=row["raw_sha256"], processed_sha256=digest,
                                  fingerprints=fingerprints, capture_group=row["capture_group"])
            if match:
                reason = "training_overlaps_protected:" + match["reason"]
        if reason:
            excluded.append(dict(row, exclusion_reason=reason))
        else:
            selected.append(row)
        if n % 1000 == 0:
            print(f"Decoded and hashed {n + 1}/{len(inventory)} inventory images", flush=True)
    for row in protected["records"]:
        path = AI / row["path"]
        if not path.is_file() or sha256_file(path) != row["sha256"]:
            issues.append({"path": row["path"], "error": "protected_integrity"})
    # New labels never override frozen memberships; conflicting components are withheld.
    pairs, _ = _lsh_near_pairs(selected, 8)
    bad = set()
    for i, j, _ in pairs:
        if selected[i]["split"] != selected[j]["split"]:
            for k in (i, j):
                if selected[k]["split"] == "train":
                    bad.add(k)
    group_members = defaultdict(list)
    for i, row in enumerate(selected):
        for kind in ("capture_group", "near_dup_group", "split_group", "processed_sha256", "raw_sha256"):
            if row.get(kind):
                group_members[kind, row[kind]].append(i)
    for members in group_members.values():
        if len({selected[i]["split"] for i in members}) > 1:
            bad.update(i for i in members if selected[i]["split"] == "train")
    retained = []
    for i, row in enumerate(selected):
        if i in bad:
            excluded.append(dict(row, exclusion_reason="cross_split_near_or_capture_group"))
        else:
            retained.append(row)
    selected = retained
    for checkpoint in (MATERIAL, SCREEN, INITIAL):
        if not checkpoint.is_file():
            issues.append({"path": str(checkpoint), "error": "checkpoint_missing"})
        else:
            frozen[str(checkpoint.relative_to(AI))] = sha256_file(checkpoint)
    for path in (AI / "models").rglob("*.onnx"):
        frozen[path.relative_to(AI).as_posix()] = sha256_file(path)
    if len([p for p in frozen if p.endswith(".onnx")]) < 3:
        issues.append({"error": "expected_onnx_assets_missing"})
    for rel in ("datasets/manifests/image_inventory.csv", "datasets/manifests/dataset_registry.csv",
                "datasets/benchmarks/protected_benchmarks_manifest.json", "datasets/benchmarks/failure_cases_registry.json",
                "datasets/materials-five-expanded-v2/manifest.json", "datasets/safety-screening-v1/manifest.json"):
        frozen[rel] = sha256_file(AI / rel)
    for split in ("train", "val", "test"):
        subset = [r for r in selected if r["split"] == split]
        if set(r["y"] for r in subset) != {0, 1}:
            issues.append({"error": "missing_binary_class", "split": split})
    if len({r["dataset_id"] for r in selected if r["split"] == "train" and r["y"]}) < 2:
        issues.append({"error": "insufficient_ood_source_diversity"})
    rights = [r for r in selected if r["deployment_training_eligible"] == "true"]
    summary = {"issues": issues, "inventory_images": len(inventory), "inventory_objectives": counts(inventory, "objective"),
               "inventory_new": sum(r["reused_existing"] == "false" for r in inventory),
               "inventory_rights_flag": sum(r["deployment_training_eligible"] == "true" for r in inventory),
               "protected_images": len(protected["records"]), "protected_failure_cases": len(failures),
               "human_review_queue": sum(1 for _ in csv.DictReader((AI / "datasets/manifests/human_review_queue.csv").open())),
               "selected": len(selected), "excluded": len(excluded), "splits": {}, "research_training_ready": not issues,
               "rights_candidate_count": len(rights), "rights_supported_categories": sorted({r["group"] for r in rights if not r["y"]}),
               "deployment_training_ready": False, "human_verified_selected": sum(r["human_verified"] == "true" for r in selected),
               "licensing": "Local research only; archive/TACO image rights unresolved; YOLO weights and code AGPL-3.0 obligations separately apply.",
               "validation_policy": "Original val only, except known failures. Protected test and all failure cases excluded from tuning.",
               "frozen_sha256": frozen, "baseline_ai_bytes": baseline,
               "prior_acquisition_peak_bytes": read(AI / "datasets/manifests/storage_report.json")["peak_additional_bytes"],
               "additional_storage_cap_bytes": 5_000_000_000}
    for split in ("train", "val", "test", "regression"):
        subset = [r for r in selected if r["split"] == split]
        summary["splits"][split] = {"total": len(subset), "labels": counts(subset, "y"), "sources": counts(subset, "dataset_id"), "groups": counts(subset, "group")}
    write_json(OUT / "research_manifest.json", selected)
    write_json(OUT / "rights_candidates_manifest.json", rights)
    write_json(OUT / "excluded_review_manifest.json", excluded)
    write_json(OUT / "readiness.json", summary)
    gallery = sorted(excluded, key=lambda r: (r["group"] != "shoes", r["dataset_id"], r["image_id"]))
    with (OUT / "human_review_queue.csv").open("w", newline="", encoding="utf-8") as handle:
        fields = ["image_id", "file_path", "dataset_id", "original_label", "provisional_label", "exclusion_reason", "human_verified"]
        writer = csv.DictWriter(handle, fields, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(gallery)
    for start in range(0, len(gallery), 48):
        sheet = Image.new("RGB", (1200, 8 * 140), "white")
        draw = ImageDraw.Draw(sheet)
        for i, row in enumerate(gallery[start:start + 48]):
            with Image.open(AI / row["file_path"]) as image:
                thumb = ImageOps.contain(ImageOps.exif_transpose(image).convert("RGB"), (195, 110))
            x, y = (i % 6) * 200, (i // 6) * 140
            sheet.paste(thumb, (x, y))
            draw.text((x, y + 111), f"{start+i}: {row['group']}", fill="black")
            draw.text((x, y + 124), row["image_id"][:27], fill="black")
        sheet.save(OUT / f"review-{start//48+1:02}.jpg", quality=82)
    print(json.dumps({k: v for k, v in summary.items() if k not in {"frozen_sha256"}}, indent=2), flush=True)


def storage_check(reserve=0):
    summary = read(OUT / "readiness.json")
    current, _ = directory_size_bytes(AI)
    new = max(0, current - summary["baseline_ai_bytes"])
    # Preserve prior peak usage; cleanup savings do not increase the 5 GB allowance.
    charged = summary["prior_acquisition_peak_bytes"] + new + reserve
    if charged > summary["additional_storage_cap_bytes"]:
        raise RuntimeError(f"Storage budget exceeded: {charged}")
    return {"ai_bytes": current, "phase12_additional_bytes": new, "prior_peak_plus_phase12_bytes": charged}


def check_frozen():
    for rel, expected in read(OUT / "readiness.json")["frozen_sha256"].items():
        if sha256_file(AI / rel) != expected:
            raise ValueError(f"Frozen asset changed: {rel}")
    config = OUT / "training_config.json"
    if config.exists() and sha256_file(OUT / "research_manifest.json") != read(config)["manifest_sha256"]:
        raise ValueError("Research manifest changed after training started")
    summary = OUT / "training_summary.json"
    if summary.exists() and sha256_file(OUT / "best.pt") != read(summary)["best_sha256"]:
        raise ValueError("Candidate best checkpoint changed after training")


def validate_protocol(rows, failure_hashes):
    by_hash = defaultdict(set)
    for row in rows:
        by_hash[row["processed_sha256"]].add(row["split"])
        if row["split"] in {"train", "val"} and row["processed_sha256"] in failure_hashes:
            raise ValueError("Known failure entered training or tuning")
    if any(len(splits) > 1 for splits in by_hash.values()):
        raise ValueError("Exact image crosses splits")


def runtime():
    import torch
    torch.set_num_threads(4)
    torch.backends.cudnn.allow_tf32 = False
    torch.backends.cuda.matmul.allow_tf32 = False
    torch.backends.cudnn.benchmark = False
    torch.set_float32_matmul_precision("highest")
    if not torch.cuda.is_available():
        raise RuntimeError("CUDA unavailable; do not silently train on CPU")
    return torch


def loader(rows, training=False, batch=16):
    import torch
    from torchvision import transforms as T
    from ultralytics.data.augment import classify_transforms

    transform = (T.Compose([T.RandomResizedCrop(224, scale=(0.75, 1.0)), T.RandomHorizontalFlip(),
                            T.ColorJitter(0.15, 0.15, 0.15, 0.03), T.ToTensor()])
                 if training else classify_transforms(224))

    class Images(torch.utils.data.Dataset):
        def __len__(self):
            return len(rows)

        def __getitem__(self, index):
            row = rows[index]
            with Image.open(AI / row["file_path"]) as image:
                tensor = transform(ImageOps.exif_transpose(image).convert("RGB"))
            return tensor, row["y"]

    return torch.utils.data.DataLoader(Images(), batch_size=batch, shuffle=training,
                                     num_workers=0, pin_memory=True, generator=torch.Generator().manual_seed(42))


def logits(model, images):
    result = model(images)
    return result[1] if isinstance(result, tuple) else result


def infer(model, rows):
    import numpy as np
    import torch
    probabilities, batch_ms = [], []
    model.eval()
    with torch.inference_mode():
        for _ in range(3):
            logits(model, torch.zeros(1, 3, 224, 224, device="cuda"))
    torch.cuda.synchronize()
    started = time.perf_counter()
    with torch.inference_mode():
        for images, _ in loader(rows):
            images = images.cuda(non_blocking=True)
            torch.cuda.synchronize()
            before = time.perf_counter()
            scores = logits(model, images).softmax(1)
            torch.cuda.synchronize()
            batch_ms.append((time.perf_counter() - before) * 1000 / len(images))
            probabilities.extend(scores.cpu().numpy().tolist())
    return np.asarray(probabilities), {"end_to_end_ms_per_image": (time.perf_counter() - started) * 1000 / len(rows),
                                       "median_batch_amortized_gpu_ms": float(np.median(batch_ms)),
                                       "p95_batch_amortized_gpu_ms": float(np.percentile(batch_ms, 95)),
                                       "batch": 16, "precision": "FP32, TF32 disabled", "browser_latency_measured": False}


def binary_metrics(y, score, threshold):
    import numpy as np
    from audit_safety_screening import wilson
    y, score = np.asarray(y, dtype=int), np.asarray(score, dtype=float)
    if len(y) != len(score) or not len(y) or not np.isfinite(score).all() or not set(y).issubset({0, 1}):
        raise ValueError("Expected finite binary scores and aligned labels")
    predicted = score >= threshold
    tp = int(((y == 1) & predicted).sum())
    fn = int(((y == 1) & ~predicted).sum())
    fp = int(((y == 0) & predicted).sum())
    tn = int(((y == 0) & ~predicted).sum())
    n_pos, n_neg = tp + fn, tn + fp
    def ratio(a, b):
        return a / b if b else None
    f1_ood = 2 * tp / (2 * tp + fp + fn) if 2 * tp + fp + fn else 0
    f1_id = 2 * tn / (2 * tn + fp + fn) if 2 * tn + fp + fn else 0
    order = np.argsort(-score, kind="stable")
    sy, ss = y[order], score[order]
    ends = np.r_[np.flatnonzero(np.diff(ss)), len(ss) - 1]
    cumulative_tp, cumulative_fp = np.cumsum(sy)[ends], np.cumsum(1 - sy)[ends]
    recall = cumulative_tp / n_pos if n_pos else np.zeros(len(ends))
    precision = cumulative_tp / (cumulative_tp + cumulative_fp)
    auroc = float(np.trapezoid(np.r_[0, recall], np.r_[0, cumulative_fp / n_neg])) if n_pos and n_neg else None
    auprc = float(np.sum(np.diff(np.r_[0, recall]) * precision)) if n_pos else None
    confidence = np.maximum(score, 1 - score)
    default_correct = ((score >= 0.5) == y)
    bins, ece = [], 0.0
    for low in np.linspace(0, .9, 10):
        mask = (confidence >= low) & (confidence < low + .1 + (1e-10 if low >= .9 else 0))
        if mask.any():
            acc, conf = float(default_correct[mask].mean()), float(confidence[mask].mean())
            ece += float(mask.mean()) * abs(acc - conf)
            bins.append({"low": float(low), "count": int(mask.sum()), "accuracy": acc, "mean_confidence": conf})
    return {"n": len(y), "threshold_ood_ge": float(threshold), "accuracy": (tp + tn) / len(y),
            "precision_ood": ratio(tp, tp + fp), "recall_ood": ratio(tp, n_pos), "macro_f1": (f1_ood + f1_id) / 2,
            "auroc_ood_positive": auroc, "auprc_ood_positive": auprc,
            "unknown_false_acceptance_rate": ratio(fn, n_pos), "supported_false_rejection_rate": ratio(fp, n_neg),
            "supported_acceptance_rate": ratio(tn, n_neg), "unknown_rejection_rate": ratio(tp, n_pos),
            "far_wilson95": wilson(fn, n_pos), "frr_wilson95": wilson(fp, n_neg),
            "confusion_actual_rows_supported_unsupported": [[tn, fp], [fn, tp]],
            "brier_ood": float(np.mean((score - y) ** 2)), "ece10_default_half": ece, "calibration_bins": bins}


def choose_threshold(y, score):
    import numpy as np
    y, score = np.asarray(y), np.asarray(score)
    # Predeclared operating point: >=95% supported acceptance on development validation.
    thresholds = np.unique(np.r_[0., score, np.nextafter(float(score.max()), float("inf"))])
    eligible = []
    table = []
    for threshold in thresholds:
        pred = score >= threshold
        far = float((~pred[y == 1]).mean())
        frr = float(pred[y == 0].mean())
        record = {"threshold": float(threshold), "far": far, "frr": frr}
        table.append(record)
        if frr <= .05:
            eligible.append(record)
    best = min(eligible, key=lambda r: (r["far"], r["frr"], r["threshold"]))
    return best["threshold"], table


def train():
    import numpy as np
    from ultralytics import YOLO
    torch = runtime()
    if (OUT / "training_config.json").exists():
        raise FileExistsError("Training already started; preserve this experiment")
    storage_check(reserve=300_000_000)
    random.seed(42)
    np.random.seed(42)
    torch.manual_seed(42)
    torch.cuda.manual_seed_all(42)
    torch.use_deterministic_algorithms(True, warn_only=True)
    rows = read(OUT / "research_manifest.json")
    failures = read(AI / "datasets/benchmarks/failure_cases_registry.json")["failure_cases"]
    validate_protocol(rows, {r["sha256"] for r in failures})
    training = [r for r in rows if r["split"] == "train"]
    validation = [r for r in rows if r["split"] == "val"]
    model = YOLO(str(INITIAL)).model
    head = model.model[-1]
    head.linear = torch.nn.Linear(head.linear.in_features, 2)
    model.names = {0: "supported", 1: "unsupported"}
    model = model.cuda().requires_grad_(True)
    batch = 16
    model.eval()
    while True:
        try:
            with torch.autocast("cuda", dtype=torch.float16):
                probe = logits(model, torch.zeros(batch, 3, 224, 224, device="cuda")).sum()
            probe.backward()
            model.zero_grad(set_to_none=True)
            del probe
            break
        except torch.cuda.OutOfMemoryError:
            model.zero_grad(set_to_none=True)
            torch.cuda.empty_cache()
            batch //= 2
            if batch < 2:
                raise
    config_batch = batch
    optimizer = torch.optim.AdamW(model.parameters(), lr=0.0003, weight_decay=0.0001)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=30)
    scaler = torch.amp.GradScaler("cuda")
    sizes = Counter(r["y"] for r in training)
    criterion = torch.nn.CrossEntropyLoss(weight=torch.tensor([len(training) / (2 * sizes[i]) for i in range(2)], device="cuda"))
    config = {"architecture": "YOLO26n-cls binary head", "initial_sha256": sha256_file(INITIAL),
              "manifest_sha256": sha256_file(OUT / "research_manifest.json"), "seed": 42,
              "max_epochs": 30, "patience": 6, "imgsz": 224, "batch": config_batch, "optimizer": "AdamW",
              "lr": .0003, "weight_decay": .0001, "amp": True, "online_augmentation_only": True,
              "checkpoint_selection": "validation AUROC; lower validation CE breaks ties", "operating_point": "validation supported acceptance >=95%",
              "parameter_count": sum(p.numel() for p in model.parameters()), "gpu": torch.cuda.get_device_name(0),
              "torch": torch.__version__, "cuda": torch.version.cuda, "research_only": True,
              "architecture_reason": "Existing local pretrained YOLO fits measured GPU baseline and the established browser export path. MobileNet needs a separate OOD accuracy experiment; no architecture superiority is claimed.",
              "baseline_metrics_reference": "baseline_metrics.json", "dataset_manifest_reference": "research_manifest.json"}
    write_json(OUT / "training_config.json", config)
    best_key, stale, history = (-1., float("-inf")), 0, []
    started = time.perf_counter()
    torch.cuda.reset_peak_memory_stats()
    for epoch in range(1, 31):
        epoch_start = time.perf_counter()
        model.train()
        total_loss = 0.
        for images, labels in loader(training, True, batch):
            images, labels = images.cuda(), labels.cuda()
            optimizer.zero_grad(set_to_none=True)
            try:
                with torch.autocast("cuda", dtype=torch.float16):
                    loss = criterion(logits(model, images), labels)
                scaler.scale(loss).backward()
                scaler.unscale_(optimizer)
                torch.nn.utils.clip_grad_norm_(model.parameters(), 10)
                scaler.step(optimizer)
                scaler.update()
            except torch.cuda.OutOfMemoryError as error:
                # Restart in a new experiment with a smaller batch; never skip unseen batches.
                raise RuntimeError("GPU OOM: preserve failed run and rerun with smaller batch") from error
            total_loss += float(loss.detach()) * len(images)
        scheduler.step()
        probabilities, _ = infer(model, validation)
        y = np.asarray([r["y"] for r in validation])
        score = probabilities[:, 1]
        metrics = binary_metrics(y, score, .5)
        ce = float(-np.log(np.clip(probabilities[np.arange(len(y)), y], 1e-9, 1)).mean())
        key = (metrics["auroc_ood_positive"], -ce)
        record = {"epoch": epoch, "train_loss": total_loss / len(training), "val_ce": ce,
                  "val_auroc": key[0], "val_macro_f1": metrics["macro_f1"], "seconds": time.perf_counter() - epoch_start}
        history.append(record)
        payload = {"model_state": model.state_dict(), "epoch": epoch, "names": model.names,
                   "architecture": "yolo26n-cls", "optimizer": optimizer.state_dict(), "scaler": scaler.state_dict()}
        torch.save(payload, OUT / "last.pt")
        if key > best_key:
            torch.save({k: v for k, v in payload.items() if k not in {"optimizer", "scaler"}}, OUT / "best.pt")
            best_key, stale = key, 0
        else:
            stale += 1
        write_json(OUT / "training_history.json", history)
        write_json(OUT / "storage_usage.json", storage_check())
        print(json.dumps(record), flush=True)
        if stale >= 6:
            break
    write_json(OUT / "training_summary.json", {"epochs": len(history), "seconds": time.perf_counter() - started,
               "best_epoch": torch.load(OUT / "best.pt", weights_only=False, map_location="cpu")["epoch"],
               "peak_cuda_allocated_bytes": torch.cuda.max_memory_allocated(),
               "peak_cuda_reserved_bytes": torch.cuda.max_memory_reserved(), "gpu": config["gpu"],
               "best_bytes": (OUT / "best.pt").stat().st_size, "best_sha256": sha256_file(OUT / "best.pt"),
               "last_sha256": sha256_file(OUT / "last.pt"), "batch": batch})


def evaluate(candidate=False):
    import numpy as np
    from ultralytics import YOLO
    torch = runtime()
    prefix = "candidate" if candidate else "baseline"
    if (OUT / f"{prefix}_metrics.json").exists():
        raise FileExistsError(f"{prefix} evaluation already exists")
    rows = read(OUT / "research_manifest.json")
    models = [("candidate", None)] if candidate else [("material", MATERIAL), ("screening", SCREEN)]
    result, predictions = {}, []
    for name, path in models:
        model = YOLO(str(INITIAL if candidate else path)).model
        if candidate:
            model.model[-1].linear = torch.nn.Linear(model.model[-1].linear.in_features, 2)
            model.load_state_dict(torch.load(OUT / "best.pt", map_location="cpu", weights_only=False)["model_state"])
        model = model.cuda()
        score_sets = {}
        ordered = [r for split in ("val", "test", "regression") for r in rows if r["split"] == split]
        probabilities, latency = infer(model, ordered)
        if name == "material":
            ranked = np.sort(probabilities, axis=1)
            score_sets = {"material_confidence": 1 - ranked[:, -1], "material_margin": 1 - (ranked[:, -1] - ranked[:, -2])}
        elif name == "screening":
            index = next(i for i, label in model.names.items() if label == "material_candidate")
            score_sets = {name: 1 - probabilities[:, index]}
        else:
            score_sets = {name: probabilities[:, 1]}
        val_mask = np.asarray([r["split"] == "val" for r in ordered])
        y = np.asarray([r["y"] for r in ordered])
        for approach, scores in score_sets.items():
            threshold, table = choose_threshold(y[val_mask], scores[val_mask])
            write_json(OUT / f"{approach}_threshold_comparison.json", table)
            summary = {"threshold": threshold, "threshold_policy": "validation FRR <=5%, then minimum FAR; no test selection",
                       "latency": latency, "model_bytes": (OUT / "best.pt" if candidate else path).stat().st_size,
                       "parameters": sum(p.numel() for p in model.parameters()), "splits": {}}
            for split in ("val", "test", "regression"):
                mask = np.asarray([r["split"] == split for r in ordered])
                if not mask.any():
                    continue
                metrics = binary_metrics(y[mask], scores[mask], threshold)
                for key in ("group", "dataset_id"):
                    metrics["per_" + key] = {}
                    for value in sorted({r[key] for r in ordered if r["split"] == split}):
                        subgroup = mask & np.asarray([r[key] == value for r in ordered])
                        metrics["per_" + key][value] = binary_metrics(y[subgroup], scores[subgroup], threshold)
                summary["splits"][split] = metrics
            # Keep historical operating rules for direct policy comparisons.
            fixed = .3 if approach == "material_confidence" else .8 if approach == "material_margin" else .2 if approach == "screening" else .5
            mask = np.asarray([r["split"] == "test" for r in ordered])
            summary["test_historical_or_default_policy"] = binary_metrics(y[mask], scores[mask], fixed)
            for row, score in zip(ordered, scores):
                predictions.append({"image_id": row["image_id"], "path": row["file_path"], "sha256": row["processed_sha256"],
                                    "split": row["split"], "source": row["dataset_id"], "group": row["group"],
                                    "actual_ood": row["y"], "approach": approach, "ood_score": float(score),
                                    "threshold": threshold, "rejected": bool(score >= threshold)})
            result[approach] = summary
        del model
        torch.cuda.empty_cache()
    write_json(OUT / f"{prefix}_metrics.json", result)
    write_json(OUT / f"{prefix}_predictions.json", predictions)
    write_json(OUT / f"{prefix}_failures.json", [r for r in predictions if r["actual_ood"] != int(r["rejected"])])
    print(json.dumps({name: {"threshold": v["threshold"], "test": {k: value for k, value in v["splits"]["test"].items()
                             if k not in {"per_group", "per_dataset_id", "calibration_bins"}}} for name, v in result.items()}, indent=2), flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("stage", choices=["prepare", "baseline", "train", "evaluate"])
    args = parser.parse_args()
    if args.stage == "prepare":
        prepare()
    else:
        check_frozen()
        if not read(OUT / "readiness.json")["research_training_ready"]:
            raise RuntimeError("Readiness failed; see readiness.json")
        if args.stage == "train":
            train()
        else:
            evaluate(candidate=args.stage == "evaluate")


if __name__ == "__main__":
    main()
