"""Train a gated MobileNetV3-Small multilabel experiment."""

import argparse
import os
import random
from pathlib import Path

import torch
from PIL import Image, ImageOps
from torch import nn
from torch.utils.data import DataLoader, Dataset
from torchvision.models import MobileNet_V3_Small_Weights, mobilenet_v3_small
from torchvision.transforms import Compose, Normalize, RandomHorizontalFlip, ToTensor

from prepare_condition_dataset import AI, CONDITIONS, read, sha256, write

MEAN = (.485, .456, .406)
STD = (.229, .224, .225)
SIZE = 224
TARGET = {"present": 1, "absent": 0}


WEAK_ORIGIN = "agent-proposed weak supervision"


def checked_manifest(path):
    manifest = read(path)
    if manifest.get("label_origin") == WEAK_ORIGIN:
        raise ValueError("The human-gated trainer requires a human-reviewed condition manifest.")
    rows, labels = manifest["images"], manifest["supported_labels"]
    if not manifest["training_ready"] or not rows or not labels:
        raise ValueError("Training gate closed: build a human-reviewed manifest with supported labels first.")
    validate_splits(rows, labels)
    return manifest


def validate_splits(rows, labels):
    if len(labels) != len(set(labels)) or set(labels) - set(CONDITIONS):
        raise ValueError("Invalid supported label order.")
    groups = {}
    ids = set()
    for row in rows:
        split = row["split"]
        if split not in {"train", "val", "test"} or row["image_id"] in ids:
            raise ValueError("Invalid split or duplicate image ID.")
        ids.add(row["image_id"])
        for key in ("split_group", "duplicate_group", "prior_duplicate_group", "prior_split_group",
                    "capture_group", "related_group"):
            if row.get(key) and groups.setdefault((key, row[key]), split) != split:
                raise ValueError("Related image group crosses splits.")
    for split in ("train", "val", "test"):
        subset = [row for row in rows if row["split"] == split]
        if any(not {"present", "absent"} <= {row[label] for row in subset} for label in labels):
            raise ValueError(f"Missing positive or negative observations in {split}.")


class ConditionImages(Dataset):
    def __init__(self, manifest, split, augment=False):
        self.labels = manifest["supported_labels"]
        self.rows = [r for r in manifest["images"] if r["split"] == split and
                     any(r[label] in TARGET for label in self.labels)]
        self.paths = []
        for row in self.rows:
            path = (AI / row["image_path"]).resolve()
            if not path.is_relative_to(AI / "datasets") or sha256(path) != row["image_id"]:
                raise ValueError(f"Invalid or changed image: {row['image_path']}")
            self.paths.append(path)
        transforms = [RandomHorizontalFlip()] if augment and split == "train" else []
        self.transform = Compose([*transforms, ToTensor(), Normalize(MEAN, STD)])

    def __len__(self):
        return len(self.rows)

    def __getitem__(self, index):
        with Image.open(self.paths[index]) as source:
            rgb = ImageOps.exif_transpose(source).convert("RGB")
            padded = ImageOps.pad(rgb, (SIZE, SIZE), method=Image.Resampling.BILINEAR,
                                  color=tuple(round(value * 255) for value in MEAN))
            tensor = self.transform(padded)
        targets = torch.tensor([TARGET.get(self.rows[index][label], -1) for label in self.labels], dtype=torch.float32)
        return tensor, targets


def model_for(labels, pretrained=False):
    weights = MobileNet_V3_Small_Weights.DEFAULT if pretrained else None
    model = mobilenet_v3_small(weights=weights)
    previous = model.classifier[-1]
    model.classifier[-1] = nn.Linear(previous.in_features, len(labels))
    return model


def masked_loss(logits, targets, weights=None):
    mask = targets >= 0
    values = nn.functional.binary_cross_entropy_with_logits(
        logits[mask], targets[mask], pos_weight=weights.expand_as(targets)[mask] if weights is not None else None,
        reduction="sum",
    )
    return values, mask.sum()


def select_device(requested):
    if requested == "cuda" and not torch.cuda.is_available():
        raise ValueError("CUDA unavailable. Use --device cpu or auto.")
    return torch.device(("cuda" if torch.cuda.is_available() else "cpu") if requested == "auto" else requested)


def train(args, *, weak_manifest=None):
    if args.epochs < 1 or args.patience < 1 or args.batch < 1 or args.lr <= 0:
        raise ValueError("Epochs, patience, batch and learning rate must be positive.")
    manifest = checked_manifest(args.manifest) if weak_manifest is None else weak_manifest
    if weak_manifest is None and not args.diversity_note.strip():
        raise ValueError("Record the human review of source, lot and visual diversity with --diversity-note.")
    if args.output.exists():
        raise FileExistsError(args.output)
    labels = manifest["supported_labels"]
    os.environ.setdefault("CUBLAS_WORKSPACE_CONFIG", ":4096:8")
    random.seed(args.seed)
    torch.manual_seed(args.seed)
    torch.use_deterministic_algorithms(True, warn_only=True)
    device = select_device(args.device)
    datasets = {split: ConditionImages(manifest, split, augment=weak_manifest is not None)
                for split in ("train", "val")}
    loaders = {split: DataLoader(data, batch_size=args.batch, shuffle=split == "train")
               for split, data in datasets.items()}
    weights = torch.tensor([
        sum(row[label] == "absent" for row in datasets["train"].rows) /
        sum(row[label] == "present" for row in datasets["train"].rows) for label in labels
    ], device=device)
    model = model_for(labels, pretrained=True).to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=args.lr)
    provenance = {
        "label_origin": WEAK_ORIGIN, "experimental_only": True, "human_verified": False,
    } if weak_manifest is not None else {}
    args.output.mkdir(parents=True)
    write(args.output / "config.json", {
        "architecture": "MobileNetV3-Small", "initial_weights": "IMAGENET1K_V1", "device": str(device),
        "optimizer": "AdamW", "checkpoint_selection": "minimum unweighted validation masked BCE",
        "augmentation": "train-only horizontal flip (p=0.5)" if weak_manifest is not None else "none",
        **provenance,
        "labels": labels, "torch": str(torch.__version__), "batch": args.batch, "lr": args.lr,
        "epochs": args.epochs, "patience": args.patience, "seed": args.seed,
        "diversity_review": args.diversity_note.strip(),
        "positive_weights": weights.cpu().tolist(), "manifest_sha256": sha256(args.manifest),
        "preprocessing": {"size": SIZE, "mean": MEAN, "std": STD, "geometry": "RGB bilinear aspect-fit with padding"},
    })
    best, stale = float("inf"), 0
    with (args.output / "loss.csv").open("x", encoding="utf-8") as log:
        log.write("epoch,train_masked_bce,val_masked_bce\n")
        for epoch in range(1, args.epochs + 1):
            losses = {}
            for split, loader in loaders.items():
                training = split == "train"
                model.train(training)
                total, count = 0.0, 0
                with torch.set_grad_enabled(training):
                    for images, targets in loader:
                        if training:
                            optimizer.zero_grad(set_to_none=True)
                        loss, known = masked_loss(model(images.to(device)), targets.to(device),
                                                  weights if training else None)
                        if training:
                            (loss / known).backward()
                            optimizer.step()
                        total += loss.item()
                        count += known.item()
                losses[split] = total / count
            line = f"{epoch},{losses['train']:.8f},{losses['val']:.8f}"
            print(line, flush=True)
            log.write(line + "\n")
            log.flush()
            if losses["val"] < best:
                best, stale = losses["val"], 0
                torch.save({"model": model.state_dict(), "labels": labels, "epoch": epoch, **provenance},
                           args.output / "best.pt")
            else:
                stale += 1
                if stale >= args.patience:
                    break


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--device", choices=["auto", "cpu", "cuda"], default="auto")
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--lr", type=float, default=3e-4)
    parser.add_argument("--epochs", type=int, default=30)
    parser.add_argument("--patience", type=int, default=5)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--diversity-note", default="")
    args = parser.parse_args()
    try:
        train(args)
    except (OSError, ValueError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()
