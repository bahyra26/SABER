import argparse
from pathlib import Path


def main() -> int:
    parser = argparse.ArgumentParser(description="Run pretrained ImageNet classification.")
    parser.add_argument("--image", type=Path, required=True, help="Path to a local image")
    parser.add_argument("--device", choices=("cpu", "cuda"), default="cpu", help="Inference device (default: cpu)")
    args = parser.parse_args()
    if not args.image.is_file():
        parser.error(f"Image file does not exist: {args.image}")

    weights = Path(__file__).resolve().parents[1] / "models" / "yolo26n-cls.pt"
    try:
        from PIL import Image, ImageOps

        with Image.open(args.image) as source:
            image = ImageOps.exif_transpose(source).convert("RGB")
    except Exception as error:
        parser.exit(1, f"Could not load image or Python dependencies: {error}\n")

    try:
        from ultralytics import YOLO

        if args.device == "cuda":
            from torch.cuda import is_available

            if not is_available():
                raise RuntimeError("PyTorch cannot access CUDA. Check the NVIDIA driver and PyTorch build, or use --device cpu.")
        model = YOLO(str(weights))
        result = model.predict(image, device=0 if args.device == "cuda" else "cpu", verbose=False)[0]
        probabilities = result.probs
        if probabilities is None:
            raise RuntimeError("Model returned no classification probabilities.")
    except Exception as error:
        parser.exit(1, f"Inference failed: {error}\n")

    print("Top 5 ImageNet predictions (general image classes):")
    for rank, (class_id, score) in enumerate(
        zip(probabilities.top5, probabilities.top5conf.tolist()), start=1
    ):
        print(f"{rank}. {result.names[class_id]}: {score:.2%}")
    duration_ms = result.speed.get("inference")
    if duration_ms is not None:
        print(f"{args.device.upper()} inference: {duration_ms:.2f} ms")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
