# Five-class material classification

The active development model is now **`material-classifier-five-v2`**, trained with additions to all categories. See the [3,133-image expansion and paired results](MATERIAL_DATA_EXPANSION_V2.md). The dataset and benchmark results below document the initial v1 model; its files remain available for comparison.

The category contract is `textile` (Kain & Tekstil), `wood` (Kayu & Mebel), `plastic` (Plastik), `paper` (Kardus & Kertas), and `organic` (Organik). The all-category filter is not a model class. Paper and cardboard share one output; the model does not distinguish their subtypes or establish the composition of laminated packaging.

See [classification and safety fallbacks](AI_FALLBACKS.md) for handling similar scores, uncertain predictions, objects outside the categories, and hazard declarations. These safeguards do not add visual B3 or unknown-object detection to the model.

Uploading a primary photo starts browser inference in development. A `completed` result fills the category unless the seller changed it while inference was running. Sellers can correct it. Results below the existing experimental 0.7 threshold require confirmation; confidence is not an accuracy guarantee. Replacing a photo cancels its pending result. Moderator-locked categories stay locked. Production inference remains disabled under the existing local research policy.

Stored predictions from both `material-classifier-five-v1` and `material-classifier-phase210-v1` remain readable. Backend validation uses the version registry: five score categories for v1/v2 and four for the original model. Old predictions retain their original version.

## Dataset

The initial snapshot, `ai/datasets/materials-five-reviewed-v1`, extends the immutable Phase 2.10 data with 800 source-labeled images: 400 paper and 400 cardboard. A 64-image agent sample review found two ambiguous labels; [their hashes and reasons](paper-label-exclusions.json) are excluded before deterministic sampling, with replacements drawn. This sample check is not a complete review or human validation.

| Class | Train | Validation | Test | Total |
|---|---:|---:|---:|---:|
| Organic | 222 | 48 | 47 | 317 |
| Paper/cardboard | 560 | 120 | 120 | 800 |
| Plastic | 273 | 59 | 58 | 390 |
| Textile | 433 | 93 | 93 | 619 |
| Wood | 166 | 35 | 35 | 236 |
| Total | 1,654 | 355 | 353 | 2,362 |

Exact hashes are unique. Orientation-aware near-image groups, recorded capture groups and inherited related-image groups stay within one split. Cross-category visual conflicts are excluded. The RealWaste collection stays together in training. Other archive sources occur across splits: this is an internal benchmark, not a producer-held-out field evaluation. Classes are imbalanced, images include finished products and household packaging, source labels may contain further errors, and commercial image rights remain uncleared. The new holdout is not a paired comparison with the original four-class score.

## Reproduce

Run from the repository root with the existing AI environment. Use unused output directories.

```powershell
$python = '.\ai\.venv\Scripts\python.exe'
& $python ai/scripts/build_five_class_dataset.py --output ai/datasets/materials-five-repeat
$env:OMP_NUM_THREADS = '1'
$env:MKL_NUM_THREADS = '1'
& $python -u ai/scripts/train_classifier.py --output ai/experiments/material-classifier-five-repeat --dataset ai/datasets/materials-five-repeat --classes organic paper plastic textile wood --epochs 80 --imgsz 224 --batch 64 --workers 2 --device 0 --seed 42 --patience 15 --optimizer auto
& $python ai/scripts/evaluate_classifier.py --run ai/experiments/material-classifier-five-repeat --device 0 --skip-samples
& $python ai/scripts/export_onnx.py --run ai/experiments/material-classifier-five-repeat --model-version material-classifier-five-repeat --output ai/models/material-classifier-five-repeat/export
& $python ai/scripts/validate_onnx.py --run ai/experiments/material-classifier-five-repeat --model-dir ai/models/material-classifier-five-repeat/export
```

Checkpoint selection and early stopping use validation. Test images are not copied into the trainer's directory and are evaluated after training. The four-class defaults remain usable. Training records the class list; evaluation and export use it instead of assuming four outputs. Export verifies hashes, preprocessing, shapes and probabilities, then strips ONNX custom metadata.

## Local browser

The current browser assets belong in `ai/models/material-classifier-five-v2/browser-assets/`: `best.onnx`, `labels.json`, stripped `model_metadata.json`, and matching runtime files under `ort/`. Keep only `version`, `input`, `output`, `preprocessing`, and `file` in browser metadata. Preserve full metadata in `ai/models/material-classifier-five-v2/export`. Runtime files must match the installed `onnxruntime-web`; follow the [Phase 6 setup](PHASE6_SELLER_UPLOAD_INTEGRATION.md).

`/models/[version]/[...asset]` serves allowlisted versions and files only on loopback development requests, returning 404 in production. Experimental assets in `public/` fail the production build guard. Weights and training data remain local ignored artifacts.

With `pnpm dev` running:

```powershell
& $python ai/scripts/validate_browser.py --model-dir ai/models/material-classifier-five-v2/export --dataset ai/datasets/materials-five-expanded-v2
& $python ai/scripts/test_five_class_browser.py --model-version material-classifier-five-v2 --dataset ai/datasets/materials-five-expanded-v2
& $python ai/scripts/test_five_class_browser.py --real --model-version material-classifier-five-v2 --dataset ai/datasets/materials-five-expanded-v2
```

The synthetic test checks automatic filling, manual edits during inference, uncertain-result confirmation and model failure. It does not measure accuracy. The `--real` run checks actual upload inference for all five classes, automatic filling, manual correction, model caching and mobile WASM. Its example photos are selected from correct holdout predictions and do not constitute a separate accuracy estimate. Marketplace regression coverage checks paper-only filtering and the all-category filter. Safety and suitability still use confirmed material and attributable evidence. Adding paper does not create paper upcycling recipes or condition detection.

## Initial v1 training and held-out results

The frozen run is `ai/experiments/material-classifier-five-v1-final`. YOLO26n-cls trained on the RTX 4050 for 51 epochs, stopping after 15 epochs without a strict improvement in validation fitness. Its limit was 80 epochs, seed 42, image size 224, batch 64, two workers, full precision and the automatic optimizer. Training took 2,079.3 seconds. The selected checkpoint reached 343/355 validation top-1 (96.62%). The trainer can replace `best.pt` on a tied best fitness; early stopping records strict improvements.

On the separate 353-image test, the selected checkpoint got **339 correct (96.03%)**, with **95.69% macro F1** and **96.02% weighted F1**. Results are measured against the snapshot labels.

| Class | Correct / test photos | Precision | Recall | F1 |
|---|---:|---:|---:|---:|
| Organic | 46 / 47 | 92.00% | 97.87% | 94.85% |
| Paper/cardboard | 115 / 120 | 95.83% | 95.83% | 95.83% |
| Plastic | 52 / 58 | 92.86% | 89.66% | 91.23% |
| Textile | 93 / 93 | 98.94% | 100.00% | 99.47% |
| Wood | 33 / 35 | 100.00% | 94.29% | 97.06% |

Eight of the 14 errors were paper/plastic confusions (four in each direction). The test contains just one image tagged as production waste, a wood offcut, and it was wrongly predicted as paper at 99.9998% confidence. This is a concrete high-confidence failure, not evidence of field readiness. Producer and physical-lot identities are incomplete; grouping checks cover recorded relationships and image similarity. Keep manual correction and moderator review. Collect independently human-reviewed UMKM lots before making field-accuracy claims or enabling production inference.

[Training configuration](../experiments/material-classifier-five-v1-final/training_config.json), [training summary](../experiments/material-classifier-five-v1-final/training_summary.json), [test metrics](../experiments/material-classifier-five-v1-final/evaluation/test/metrics.json), [per-image predictions](../experiments/material-classifier-five-v1-final/evaluation/test/predictions.csv), and [confusion matrix](../experiments/material-classifier-five-v1-final/evaluation/test/confusion_matrix.png) remain local artifacts. The checkpoint SHA-256 is `b3e6e762904dfc7e7985d907ce997be58cba276bbdddffd4c3b94c6e6072daeb`.

## Initial v1 export verification

The ONNX output has shape `[1, 5]`. On all 353 held-out tensors, Python and ONNX agreed on every top-1 class, with a maximum probability difference of 0.000002862. Both retained the same 339/353 accuracy. The ONNX SHA-256 is `208bd78441870e5cceec71a52b1274d73be19bac0c0db1cdd1fbae53a15e224c`. The [parity report](../models/material-classifier-five-v1/export/validation_report.json) includes exact hashes and per-image outputs. Verified browser assets are staged under the current version's development-only route.

## Initial v1 application verification

- `pnpm typecheck`, `pnpm lint`, `pnpm build`, and all 65 tests in `pnpm test` passed.
- All four synthetic UI-state scenarios passed, including a manual category edit while model loading was pending.
- Real seller uploads passed for all five classes in automatic-provider and forced-WASM contexts. Each context fetched the model once; manual corrections, photo removal and the mobile overflow check passed.
- Microsoft Edge 158 used WebGPU automatically and WASM when forced. Both agreed with Python/ONNX on all 16 browser reference photos. Maximum probability error was 0.000000120; JPEG and shared-PNG preprocessing tensors matched exactly for these cases. Warm forward inference medians were 15.2 ms on WebGPU and 45.3 ms on WASM, excluding model download, initialization, image decoding and preprocessing. These timings are local measurements, not field performance guarantees. [Browser parity output](../models/material-classifier-five-v1/export/browser_parity.json).
- Invalid images and missing-model retry passed in the browser parity script. Its assertions were updated to the application's existing friendly error messages.
- The paper marketplace filter and reset were exercised on desktop and 390-pixel mobile layouts. The existing undeclared cardboard draft now uses `paper` and stays a draft.
- A production build served the seller page with HTTP 200 and returned HTTP 404 for both model versions and `/ai-test`. No backend deployment was performed. Condition inference remains disabled.

Screenshots of the actual paper prediction, its automatically selected category, and desktop/mobile paper filters are under `node_modules/.cache/`. Browser metadata was checked for the stripped key set, and the staged ONNX hash matches the verified export.
