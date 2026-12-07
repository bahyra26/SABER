# SABER (Sisa Bermanfaat) AI workspace

Current handoff: [Phase 18 final validation](docs/PHASE18_FINAL_VALIDATION_REPORT.md),
[team handoff](docs/SABER_AI_FINAL_HANDOFF.md), and [local quickstart](docs/SABER_AI_QUICKSTART.md).
The existing SISAJADI directory, package identifiers and historical reports remain unchanged for compatibility.
Local model testing is separate from public release, which remains blocked by backend, rights and human-validation requirements.

Use this workspace to run local material classification experiments. The current application taxonomy has five classes: textile, wood, plastic, paper/cardboard, and organic. The active development model is v2, with [771 additions across all categories and paired evaluation](docs/MATERIAL_DATA_EXPANSION_V2.md). See the [five-class local integration](docs/FIVE_CLASS_CLASSIFIER.md). Earlier phases below document the original four-class experiments.

Phase 7 prepares a separate human-review workflow and training pipeline for visual conditions. See the [condition taxonomy, pilot and readiness audit](docs/PHASE7_VISUAL_CONDITION_CLASSIFIER.md).

A separate visual review model has been trained on 2,819 screening images and audited for battery, medical-item and unsupported-object examples. It remains **unpromoted** and does not detect chemical contamination. See the [6 December 2026 audit and results](docs/AI_AUDIT_2026-12-06.md) and [reproducible protocol](docs/SAFETY_SCREENING_PROTOCOL.md).

Phase 7.1 expands agent review and provides a prioritized human queue and grouped local benchmark configuration. [Dataset expansion and review workflow](docs/PHASE71_CONDITION_DATASET_EXPANSION.md)

Phase 7.2 records the weakly supervised condition benchmark and provides the first two independent review sheets. [Benchmark results and import workflow](docs/PHASE72_CONDITION_BENCHMARK.md)

Phase 7.3 recovers damage examples and defines the condition assessment contract for use without a model. [Recovery dataset and experiment](docs/PHASE73_CONDITION_MODEL_RECOVERY.md)

Phase 8 adds use-specific scoring and policy guardrails that run without condition inference. [Rules, tests and Convex handoff](docs/PHASE8_SUITABILITY_SAFETY_ENGINE.md)

Phase 9 adds 25 upcycling and recycling options, structured consultation and assumption-based batch economics. [Recommendation rules and integration handoff](docs/PHASE9_UPCYCLING_RECOMMENDATION.md)

Phase 10 adds the shared integration entry point, server-side publication guard, and expanded local demo. [Developer guide](docs/AI_INTEGRATION_GUIDE.md) · [Final report](docs/PHASE10_FINAL_INTEGRATION_REPORT.md) · [Techcomfest demo](docs/TECHCOMFEST_AI_DEMO_GUIDE.md)

## Windows setup

From the repository root in PowerShell, use Python 3.11. For a fresh setup, install PyTorch into the local virtual environment first:

```powershell
Set-Location ai
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pip check
```

Reuse `.venv` if it already exists. The commands use its Python directly, so PowerShell activation is optional. Keep local sample images in `datasets/samples/`, checkpoints in `models/`, and experiment output in `experiments/`.

## Verify Python and CUDA

Run from `ai/`:

```powershell
nvidia-smi --query-gpu=name,driver_version,memory.total,memory.free --format=csv
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -c "import sys, torch, ultralytics; print('Python:', sys.version.split()[0]); print('Ultralytics:', ultralytics.__version__); print('PyTorch:', torch.__version__); print('Built with CUDA:', torch.version.cuda); print('CUDA available:', torch.cuda.is_available()); print('CUDA device:', torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'none'); print('CUDA memory (free, total MiB):', tuple(n // 2**20 for n in torch.cuda.mem_get_info()) if torch.cuda.is_available() else 'n/a')"
```

`nvidia-smi` reports what the driver sees. The CUDA version in its header is the maximum CUDA version supported by the driver. `torch.version.cuda` reports the runtime used to build PyTorch. If it prints `None`, the venv has a CPU build.

For the RTX 4050 laptop with driver 591.62, the compatible wheel pair is PyTorch 2.14.1 and TorchVision 0.29.1 for CUDA 13.0. Install this pair only if you need CUDA and the current environment lacks it. The wheels supply the runtime for this workflow. See [PyTorch wheel guidance](https://pytorch.org/get-started/previous-versions/) and [NVIDIA driver compatibility](https://docs.nvidia.com/deploy/cuda-compatibility/latest/minor-version-compatibility.html).

```powershell
.\.venv\Scripts\python.exe -m pip install "torch==2.14.1+cu130" "torchvision==0.29.1+cu130" --index-url https://download.pytorch.org/whl/cu130
.\.venv\Scripts\python.exe -m pip check
```

## Run pretrained inference

Place a photo in `datasets/samples/material.jpg`, or pass the path to any local image:

```powershell
.\.venv\Scripts\python.exe scripts\test_pretrained.py --image datasets\samples\material.jpg --device cpu
.\.venv\Scripts\python.exe scripts\test_pretrained.py --image datasets\samples\material.jpg --device cuda
```

On first use, Ultralytics downloads the official `yolo26n-cls.pt` checkpoint into `models/`. CPU is the default and still works with a CUDA build. Choose CUDA only when the diagnostic reports it is available. The script prints five ImageNet predictions with confidence scores and model inference time when available. These scores do not measure accuracy for SisaJadi's four material classes.

If you have no sample image, verify the checkpoint loads from `ai/`:

```powershell
.\.venv\Scripts\python.exe -c "from ultralytics import YOLO; m = YOLO('models/yolo26n-cls.pt'); print(m.task, len(m.names))"
```

## Prepare a material dataset

The destination contains `train/`, `val/`, and `test/`, each with `textile/`, `wood/`, `plastic/`, and `organic/`. YOLO classification uses the parent folder as the image label. See the [Ultralytics dataset format](https://docs.ultralytics.com/datasets/classify).

1. Open the Kaggle dataset page, check its license, and use **Download** to save the ZIP. From the repository root, extract it to a new source folder:

   ```powershell
   Set-Location ai
   Expand-Archive -LiteralPath 'C:\Users\Rayyan\Downloads\archive.zip' -DestinationPath '.\datasets\raw\kaggle-waste'
   Get-ChildItem .\datasets\raw\kaggle-waste -Directory -Recurse | Select-Object FullName
   ```

2. Review the images and copy only approved photos into folders under `datasets/raw/reviewed/`, such as `clothes-reviewed`, `wood-offcuts`, `plastic-reviewed`, and `biological-reviewed`. Adjust folder names and paths to match your files. Map only the reviewed folders. For example, keep fabric offcuts from `clothes`, production scrap from `plastic`, and food or plant leftovers from `biological` when they fit the SisaJadi definitions. Leave mixed, ambiguous, and irrelevant photos outside mapped folders. Keep alternate views of the same item or batch out of the split pool, or pick one representative image per group.

3. Create the mapping from PowerShell while in `ai/`. Its keys are folder paths relative to `datasets/raw/`. Include only folders that exist. Unmapped folders are ignored.

   ```powershell
   @'
   {
     "reviewed/clothes-reviewed": "textile",
     "reviewed/wood-offcuts": "wood",
     "reviewed/plastic-reviewed": "plastic",
     "reviewed/biological-reviewed": "organic"
   }
   '@ | Set-Content -LiteralPath .\datasets\raw\mapping.json -Encoding utf8

   .\.venv\Scripts\python.exe .\scripts\prepare_dataset.py --mapping .\datasets\raw\mapping.json
   Get-Content .\datasets\materials\report.json
   ```

The script checks JPEG, PNG, WebP, and BMP files and copies valid still images. It groups exact file matches by SHA-256 before splitting. Copies with the same label are kept once. Copies with conflicting labels are excluded and listed in the report. Re-encoded copies and similar photos need manual review.

For image-by-image curation, pass `--selection` with a JSON object mapping raw-relative **file** paths to target class names. The script writes `manifest.json` with each included or rejected candidate and its assigned label. The optional `--near-distance 10` rejects close 128-bit visual hash matches across all selected images, including 90-degree rotations. It is a heuristic and can miss crops or alternate views. Keep photos of the same item from entering different splits. See the [Phase 2.6 dataset report](datasets/DATASET_REPORT.md) for the reviewed archives and exact reproduction command.

The script splits each class 70% train, 15% validation, and 15% test with seed 42 and rounds to whole images. The report lists per-class counts, split totals, corrupt images, duplicates, and warnings. Treat fewer than 30 images in a class as a pipeline check. Small classes may have empty splits.

Use a new destination for a repeat run. Existing prepared data is preserved.

```powershell
.\.venv\Scripts\python.exe .\scripts\prepare_dataset.py --mapping .\datasets\raw\mapping.json --output .\datasets\materials-v2
```

## Model formats and next phase

A `.pt` file is a PyTorch checkpoint used here for local testing and later for fine-tuning. An `.onnx` file represents the exported model graph and weights. The planned browser deployment will run that artifact with ONNX Runtime Web. Python stays local for experiments, training, and export.

## Four-class local benchmark

Use the versioned `datasets/materials-phase29` snapshot and the local pretrained `models/yolo26n-cls.pt` checkpoint. The script verifies image hashes, readability, class counts, and the duplicate audit before training. It copies only train and validation images into the run. The evaluation script opens the original held-out split after the checkpoint has been selected using validation. See the [Phase 2.9 dataset report](datasets/PHASE29_REPORT.md) for source limitations and the licensing conflict around RealWaste. Use these weights for local research only pending clarification.

Run from `ai/` using a new run folder. The optional PowerShell transcript keeps a console log with the artifacts.

```powershell
$run = '.\experiments\material-classifier-repeat'
$log = "$run.console.log"
if ((Test-Path $run) -or (Test-Path $log)) { throw 'Choose an unused experiment name.' }
.\.venv\Scripts\python.exe -u .\scripts\train_classifier.py --output $run --epochs 50 --imgsz 224 --batch 16 --device 0 --seed 42 --patience 10 --optimizer auto 2>&1 | Tee-Object -FilePath $log
$trainingExit = $LASTEXITCODE
if (Test-Path $run) { Move-Item -LiteralPath $log -Destination "$run\training.log" }
if ($trainingExit -ne 0) { throw "Training exited with code $trainingExit." }
.\.venv\Scripts\python.exe .\scripts\evaluate_classifier.py --run $run --device 0
```

Use `--device auto` to select CUDA when available, or `--device cpu --batch 8` for CPU training. If CUDA runs out of memory, restart with `--batch 8` or `4` in a fresh run directory. The Phase 4 baseline uses full precision and a fixed seed. See [Ultralytics classification](https://docs.ultralytics.com/tasks/classify/).

`training_config.json` stores dataset and pretrained checkpoint hashes, package versions, and the run settings. Ultralytics saves resolved settings, curves, and checkpoints under `train/`. The evaluator saves per-image CSVs, JSON metrics, confusion plots, validation confidence bins, and a separate check of sample photos under `evaluation/`. Evaluation refuses to replace an existing output. Use a new run to compare settings and keep the test split for final measurement.
