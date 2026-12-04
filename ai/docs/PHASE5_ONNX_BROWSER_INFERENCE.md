# Phase 5 ONNX browser inference

This local prototype runs the frozen four-class YOLO26n classifier in the browser at [http://127.0.0.1:3000/ai-test](http://127.0.0.1:3000/ai-test). The browser fetches the runtime and model locally, decodes the selected photo, and runs inference on-device. The route does not need a Convex connection. Its output is a material category estimate. Review uncertain predictions by hand and assess safety, suitability, and listing approval independently.

## Checkpoint and ONNX contract

The source is [Phase 4 best.pt](../experiments/material-classifier-phase210-v1/train/weights/best.pt), SHA-256 `115e93e3a9eeb469aeffa4e068538f528bb6c2fa8618f480af88aa82f8b7b274`. The export script verifies that fingerprint, checks the classification task and labels, and runs real CPU inference before exporting a temporary copy. The ONNX graph is static FP32, batch 1, opset 17, and unsimplified. It is 6,152,782 bytes (5.87 MiB), SHA-256 `307b9070366924463712787f1e577848cd33de72ae6e2d8aa242b0968d4fb141`.

| Tensor | Name | Shape | Type |
|---|---|---|---|
| Input | `images` | `[1, 3, 224, 224]` | FP32 RGB NCHW |
| Output | `output0` | `[1, 4]` | FP32 class probabilities |

The checkpoint supplies the class indices `0 organic`, `1 plastic`, `2 textile`, and `3 wood`. The exported graph ends in Softmax. Use the scores directly.

Decode upright RGB, resize the short edge to 224 with aspect-preserving antialiased bilinear sampling, then center-crop to 224 × 224 with half-to-even rounding. Convert the three planes to FP32 and divide pixels by 255. The checkpoint's mean is zero and its standard deviation is one in every channel. The browser implements the resize and crop explicitly to match Pillow. JPEG decoding and embedded color profiles can still yield differences between the browser and OpenCV. The prototype accepts opaque images up to 24 megapixels and 8,192 pixels per side.

The browser tries WebGPU when it can obtain an adapter. A failed WebGPU session or inference falls back to a cached, single-threaded WASM session. The UI displays the provider configured for the successful session. ONNX Runtime can place unsupported WebGPU operators on CPU. The installed `onnxruntime-web/webgpu` bundle uses the matching Asyncify binaries for both paths. [ONNX Runtime Web](https://onnxruntime.ai/docs/get-started/with-javascript/web.html) · [WebGPU backend migration](https://github.com/microsoft/onnxruntime/blob/main/docs/design/onnxruntime_web_jsep_to_webgpu_ep_migration.md)

## Reproduce on Windows

From the repository root, use the existing Python environment. These commands use an unused output folder, so a repeat preserves the verified export. The current Python dependencies are already in `ai/requirements.txt`.

```powershell
pnpm install --frozen-lockfile
.\ai\.venv\Scripts\python.exe -m pip install -r ai/requirements.txt
$modelSource = 'ai/models/material-classifier-phase210-v1-repeat'
.\ai\.venv\Scripts\python.exe ai/scripts/export_onnx.py --output $modelSource
.\ai\.venv\Scripts\python.exe ai/scripts/validate_onnx.py --model-dir $modelSource
```

On a checkout with no staged browser assets, copy the validated artifact and its matching ONNX Runtime Web 1.31.1 files into the ignored AI workspace. The development asset route serves only the allowed files. The metadata served by that route contains the tensor contract and checksum. The archived metadata also records the checkpoint and Python dependencies.

```powershell
$browserAssets = 'ai/models/material-classifier-phase210-v1/browser-assets'
$validation = Get-Content "$modelSource/validation_report.json" -Raw | ConvertFrom-Json
if (!$validation.checks_passed -or (Get-FileHash "$modelSource/best.onnx").Hash -ne $validation.model_sha256) { throw 'ONNX parity gate failed' }
if (Test-Path $browserAssets) { throw 'Browser assets already exist' }
New-Item -ItemType Directory -Path "$browserAssets/ort" -Force | Out-Null
Copy-Item "$modelSource/best.onnx","$modelSource/labels.json" -Destination $browserAssets
Get-Content "$modelSource/model_metadata.json" -Raw | ConvertFrom-Json |
    Select-Object version,input,output,preprocessing,file |
    ConvertTo-Json -Depth 8 | Set-Content "$browserAssets/model_metadata.json" -Encoding ascii
Copy-Item 'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.mjs','node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm' -Destination "$browserAssets/ort"
pnpm exec next dev --hostname 127.0.0.1 --port 3000
```

Open `/ai-test`, select a photo, and click **Run Classification**. For browser parity, keep the dev server running and use another PowerShell terminal. The browser check uses installed Microsoft Edge and optional Playwright. Pass the directory that supplied the staged model and a new `--output` path on subsequent runs.

```powershell
.\ai\.venv\Scripts\python.exe -m pip install playwright
.\ai\.venv\Scripts\python.exe ai/scripts/validate_browser.py --model-dir ai/models/material-classifier-phase210-v1-repeat
pnpm typecheck
pnpm lint
pnpm build
```

## Validation and limits

With identical tensors, PyTorch and Python ONNX Runtime agreed on all 233 held-out images. Both got 224/233 correct against dataset labels, or 96.14%. Maximum absolute probability difference was 1.61 × 10⁻⁶. Median single-threaded CPU forward times were 11.70 ms for PyTorch and 8.90 ms for ONNX Runtime. File decoding and warm-up are outside those times. See the [Python report](../models/material-classifier-phase210-v1/validation_report.json) and [browser parity report](../models/material-classifier-phase210-v1/BROWSER_PARITY_REPORT.md).

Edge agreed with both Python runtimes on all 14 browser reference images on WebGPU and WASM. Warm browser inference medians were 12.50 ms on WebGPU and 47.90 ms on WASM. TypeScript, ESLint, and the Next.js production build passed.

The local model and runtime assets total 33.34 MiB. The asset handler returns 404 in production. Git and Vercel ignore the local asset directory. The production build refuses to run if the experimental model directory is present under `public/`.

Commercial deployment remains blocked by unresolved training-image rights, including noncommercial RealWaste terms and unresolved original-image rights for other sources. The pretrained and fine-tuned weights must also satisfy the applicable Ultralytics licensing terms. See [Phase 2.10 provenance](../datasets/PHASE210_REPORT.md) and [Ultralytics licensing](https://www.ultralytics.com/license).

Before marketplace integration in Phase 6, resolve model and dataset rights and evaluate a human-reviewed holdout of real production leftovers across the four classes. The Phase 4 archive holdout had only two production-waste images, both wood offcuts that the model classified as plastic. Use the new holdout to assess performance and define where the UI should request human review. See the [Phase 4 experiment report](../experiments/material-classifier-phase210-v1/EXPERIMENT_REPORT.md).
