# Material dataset expansion, version 2

This cycle adds real-image examples to the training split of all five categories. It preserves every validation/test path and SHA-256 from `materials-five-reviewed-v1`. Additional data does not by itself establish higher accuracy; model replacement requires the regression checks below.

## Added examples

| Category | Previous training | Added | Expanded training | Expanded total |
|---|---:|---:|---:|---:|
| Organic | 222 | 155 | 377 | 472 |
| Paper/cardboard | 560 | 128 | 688 | 928 |
| Plastic | 273 | 184 | 457 | 574 |
| Textile | 433 | 160 | 593 | 779 |
| Wood | 166 | 144 | 310 | 380 |
| Total | 1,654 | 771 | 2,425 | 3,133 |

Validation remains 355 images and test remains 353. The largest/smallest training-class ratio decreases from 3.37 to 2.22. The expanded snapshot is `ai/datasets/materials-five-expanded-v2`; its `class_distribution.json` and `duplicate_audit.json` record counts and rejection reasons.

## Sources and review

The agent reviewed 1,024 candidate thumbnails across all five classes. Of these, 842 received an acceptance decision and 182 were excluded as ambiguous, mixed, blurred, too small, or inconsistent with the material boundary. Per-class caps selected 771 accepted additions. In particular, bare wood/bark candidates from the source vegetation class were excluded from organic, ambiguous glass/metal/paper containers were excluded from plastic, and mixed or occluded timber crops were excluded. This is agent visual review, not human ground truth or a label-agreement study.

Paper, plastic, textile and organic additions come from existing audited archives. Source labels and archive provenance remain in each record. Textile additions include used textiles and finished garments; they are not verified factory offcuts. The RealWaste collection stays in training as a single known site. Existing commercial-use restrictions remain unresolved.

Wood additions are 144 object crops from distinct source frame identifiers in [Samarasekara's construction and demolition waste collection](https://zenodo.org/records/17447590), which describes labeled timber on a controlled laboratory conveyor and lists CC BY 4.0. The downloaded 105,391,948-byte archive was verified against its published MD5 `cf1c010742bde7c6f05a65c3d3c3ebf9`. The bundled class order and license agree with the record. Only its publisher-designated training subset was used. The importer retains the largest timber annotation per selected frame and excludes repeat `.rf.` variants of a frame identifier. Crop coordinates, parent hashes, archive member and source URL are recorded.

These wood crops are correlated views from one collection, not 144 independent physical items or UMKM lots. Other materials can appear around the target. Visually ambiguous crops were rejected, but no new independent field test was established. Do not infer chemical treatment, contamination, strength, polymer, fiber type or suitability from these material labels.

Raw source metadata is `ai/datasets/raw/construction-conveyor-17447590-source.json`. Review sheets, candidates and explicit per-image decisions are under `ai/datasets/materials-expansion-review-v2/`. The original snapshots, model and photos are preserved.

## Leakage and integrity checks

The builder rejects exact duplicates, near-image groups touching held-out images, candidates from held-out capture groups and candidates bridging frozen splits. It preserves all original records and adds new records only to training. SHA-256 and image decoding are verified before training. Known near-image/capture/split groups cannot cross splits. Unknown producer and physical-item relationships remain a limitation.

`test_material_expansion.py` verifies this with temporary synthetic integrity fixtures: a rotated test image and an image assigned to a held-out capture are rejected, genuine new training images are accepted for all five classes, and every held-out image retains its hash and path. Synthetic fixtures are never added to the real training set.

## Training and replacement rule

The candidate starts from the frozen five-class v1 checkpoint and uses all 2,425 expanded training images. Settings are 25 epochs maximum, early-stopping patience seven, batch 96, 224 pixels, two workers, seed 42, full precision, AdamW and learning rate 0.0001. Explicit `--lr0` also sets `warmup_bias_lr` to the same value, avoiding the library's default 0.1 bias warmup during low-rate fine-tuning. The initial `material-classifier-five-v2` attempt was interrupted before test evaluation when that default was observed in its group learning-rate log. The corrected run is `material-classifier-five-v2-finetune`; its settings and weights remain separate. Validation selects the checkpoint; the 353-image test is evaluated after training.

Before candidate evaluation, `promotion-gate.json` records the baseline: at least 343 validation predictions correct, at least 339 test predictions correct, macro F1 at least 0.956861657, and no class losing more than two correct test examples. A candidate failing these checks must not replace the active model. The test is a regression gate, not a basis for retuning the model in this cycle. Paired results still concern an internal archive holdout, not field accuracy.

## Reproduce

Use unused output directories and retain the downloaded archive, source metadata and review decisions. From the repository root:

```powershell
$python = '.\ai\.venv\Scripts\python.exe'
& $python ai/scripts/test_material_expansion.py
& $python ai/scripts/expand_material_dataset.py prepare --review ai/datasets/materials-expansion-review-repeat
# Review the generated sheets and populate explicit decisions before building.
& $python ai/scripts/expand_material_dataset.py build --review ai/datasets/materials-expansion-review-v2 --output ai/datasets/materials-five-expanded-repeat
$env:OMP_NUM_THREADS = '1'
$env:MKL_NUM_THREADS = '1'
& $python -u ai/scripts/train_classifier.py --output ai/experiments/material-classifier-five-v2-repeat --dataset ai/datasets/materials-five-expanded-repeat --weights ai/experiments/material-classifier-five-v1-final/train/weights/best.pt --classes organic paper plastic textile wood --epochs 25 --imgsz 224 --batch 96 --workers 2 --device 0 --seed 42 --patience 7 --optimizer AdamW --lr0 0.0001
& $python ai/scripts/evaluate_classifier.py --run ai/experiments/material-classifier-five-v2-repeat --device 0 --skip-samples
```

## Results on the unchanged holdout

The corrected run completed eight epochs in 370.551 seconds and stopped after seven epochs without a strict improvement in validation fitness. The selected checkpoint reached **344/355 (96.90%)** on validation, compared with 343/355 previously. As in the original run, the trainer may save a later checkpoint tied on its best validation fitness.

On the same 353-image test set, correct predictions increased from **339 to 341**, or **96.03% to 96.60%**. Macro F1 increased from **95.69% to 96.16%**. This is two additional correct predictions on a small internal holdout, not proof of a field-level or statistically significant improvement.

| Category | Previous correct | New correct | Test photos | New recall |
|---|---:|---:|---:|---:|
| Organic | 46 | 44 | 47 | 93.62% |
| Paper/cardboard | 115 | 117 | 120 | 97.50% |
| Plastic | 52 | 54 | 58 | 93.10% |
| Textile | 93 | 93 | 93 | 100.00% |
| Wood | 33 | 33 | 35 | 94.29% |

The gains are not uniform: organic recall drops by two photos, while paper/cardboard and plastic each gain two. Organic F1 also decreases slightly, from 94.85% to 94.62%. Textile and wood correct counts are unchanged. The candidate passes all predeclared regression checks, including the two-photo per-class tolerance. No further model was trained using these test outcomes.

The single held-out production-waste image is still misclassified. Production inference remains disabled and human verification is still required. Additional real UMKM lots with independent producer/capture grouping are needed for field validation.

The frozen checkpoint SHA-256 is `4781ddac3428d65751156eab2648ff012441b00fd0d4b4b0a892c0b151c952f3`. See the local [training configuration](../experiments/material-classifier-five-v2-finetune/training_config.json), [summary](../experiments/material-classifier-five-v2-finetune/training_summary.json), [promotion checks](../experiments/material-classifier-five-v2-finetune/promotion_report.json), [test metrics](../experiments/material-classifier-five-v2-finetune/evaluation/test/metrics.json), and [per-image predictions](../experiments/material-classifier-five-v2-finetune/evaluation/test/predictions.csv).

## Activated development model and checks

The active model is `material-classifier-five-v2`. Browser assets are staged at `ai/models/material-classifier-five-v2/browser-assets/`, with full export and parity artifacts in its sibling `export/` directory. The version registry and Convex validator preserve both earlier versions. No backend or production deployment was performed.

- ONNX and Python agreed on every top-1 output across all 353 test tensors; both retained 341 correct. Maximum absolute probability error was 0.000002444. The [export parity report](../models/material-classifier-five-v2/export/validation_report.json) records the manifest hash and all predictions.
- The ONNX SHA-256 is `d4541be285bbabbda3e46a31b57f6df5c3e99abadad2a00aaac86e1400244413`. The staged file hash matches, and browser metadata contains only the stripped public fields.
- Edge 158 used WebGPU automatically and WASM when forced. Both agreed with Python/ONNX on all 16 browser reference images, with maximum probability error below 0.000000120 and exact preprocessing-tensor matches in these cases. Local warm forward medians were 14.1 ms and 38.4 ms respectively, excluding loading, decoding and preprocessing. [Browser output](../models/material-classifier-five-v2/export/browser_parity.json).
- Four synthetic UI-state scenarios passed. Real upload classification, automatic filling and manual correction passed for all five classes in both provider modes, with one model fetch per context and no mobile horizontal overflow.
- TypeScript, lint, production build and all 65 application tests passed. The separate expansion integrity test passed. Production smoke checks returned 200 for the seller form and 404 for `/ai-test` and each of the three model versions. Original v1 checkpoint bytes are unchanged.

For the current browser checks with `pnpm dev` running:

```powershell
& $python ai/scripts/validate_browser.py --model-dir ai/models/material-classifier-five-v2/export --dataset ai/datasets/materials-five-expanded-v2
& $python ai/scripts/test_five_class_browser.py --model-version material-classifier-five-v2 --dataset ai/datasets/materials-five-expanded-v2
& $python ai/scripts/test_five_class_browser.py --real --model-version material-classifier-five-v2 --dataset ai/datasets/materials-five-expanded-v2
```

Validation scripts preserve existing parity reports; choose an unused `--output` when rerunning `validate_browser.py`.

## SABER backend ONNX contract

The SABER `clientOnnxAnalysis` validator now derives its category enum from the same five-category registry as the browser classifier. This shared validator covers analysis requests, listing writes, and stored ONNX results. The backend fallback derives its input type from this validator.

| Browser prediction | SABER category |
| --- | --- |
| `organic` | `organik` |
| `paper` | `kardus` |
| `plastic` | `plastik` |
| `textile` | `kain` |
| `wood` | `kayu` |

Backend regression checks cover all five mappings, the registered request validators, and the analysis action forwarding each prediction and its original model/confidence to the listing persistence mutation. The action tests mock the session/quota and database mutation boundary; they do not test a deployed Convex instance. ONNX predictions leave condition and cleanliness unknown and do not approve listings.

Real browser uploads passed for each category with automatic WebGPU and forced WASM, including manual corrections. TypeScript, lint, and all 76 application tests passed. The test compiler also emits the generated Convex JavaScript modules so the backend action tests can execute in the compiled test directory.

This updates the backend contract locally. The existing seller UI still uses the previous frontend adapter; an authenticated upload-to-SABER round trip requires connecting SABER sessions and listing creation in that adapter. No backend deployment was performed. The cardboard upcycling fallback remains separate because the legacy upcycling rules do not support paper recipes.

The later [fallback update](AI_FALLBACKS.md) requires full category scores for confident ONNX handling, retains uncertain predictions for manual review, and adds hazard and admin-review checks. Earlier clients without scores remain readable but cannot obtain a confident automatic decision from the SABER fallback.
