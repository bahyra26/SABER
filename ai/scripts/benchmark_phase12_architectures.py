"""Compare binary model footprints and GPU forward latency on identical validation tensors."""

import time
from pathlib import Path

from phase12_ood import INITIAL, OUT, loader, logits, read, runtime, sha256_file, write_json


def main():
    import numpy as np
    from torchvision.models import mobilenet_v3_small
    from ultralytics import YOLO
    torch = runtime()
    destination = OUT / "architecture_audit.json"
    if destination.exists():
        raise FileExistsError(destination)
    cached = Path(torch.hub.get_dir()) / "checkpoints/mobilenet_v3_small-047dcff4.pth"
    mobile = mobilenet_v3_small(weights=None)
    mobile.load_state_dict(torch.load(cached, map_location="cpu", weights_only=True))
    mobile.classifier[-1] = torch.nn.Linear(mobile.classifier[-1].in_features, 2)
    yolo = YOLO(str(INITIAL)).model
    yolo.model[-1].linear = torch.nn.Linear(yolo.model[-1].linear.in_features, 2)
    rows = [r for r in read(OUT / "research_manifest.json") if r['split'] == 'val'][:16]
    images, _ = next(iter(loader(rows)))
    images = images.cuda()
    result = {"correction": "MobileNetV3-Small pretrained weights were already cached. The initial training_config architecture note claiming no local alternative was incorrect. Training hyperparameters and candidate selection were not changed.",
              "scope": "Post-training footprint/latency feasibility audit only; randomly initialized binary heads, no MobileNet OOD accuracy claim or architecture superiority claim.",
              "mobile_cached_weights": str(cached), "mobile_cached_sha256": sha256_file(cached),
              "models": {}, "data": "Same 16 validation tensors; 224 input; FP32; no test data or threshold selection"}
    for name, model in [("yolo26n_binary", yolo), ("mobilenet_v3_small_binary", mobile)]:
        model = model.eval().cuda()
        times = []
        with torch.inference_mode():
            for _ in range(5):
                logits(model, images)
            torch.cuda.synchronize()
            for _ in range(30):
                started = time.perf_counter()
                logits(model, images)
                torch.cuda.synchronize()
                times.append((time.perf_counter() - started) * 1000 / len(images))
        result['models'][name] = {"parameters": sum(p.numel() for p in model.parameters()),
                                 "state_tensor_bytes": sum(p.numel() * p.element_size() for p in model.state_dict().values()),
                                 "median_gpu_ms_per_image_batch16": float(np.median(times)),
                                 "p95_gpu_ms_per_image_batch16": float(np.percentile(times, 95))}
        model.cpu()
        torch.cuda.empty_cache()
    write_json(destination, result)
    print(result)


if __name__ == "__main__":
    main()
