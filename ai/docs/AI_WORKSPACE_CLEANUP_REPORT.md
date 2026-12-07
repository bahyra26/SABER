# AI workspace cleanup audit

## Cleanup completed after user approval

User approval: `gas apus`; user chose to wait for the parallel acquisition to finish. Cleanup executed only after acquisition and its Python verification processes stopped and new references were reviewed. The approved identity-list SHA-256 stayed unchanged; no new deletion target was added.

**15,359 files were removed: 7,246,455,177 logical bytes (7.246 GB).** Observed volume free-space increase during apply was 7,265,705,984 bytes; this includes allocation effects and concurrent system activity.

Immediately before apply ai/ measured **24,113,898,041 bytes (24.114 GB)**. After cleanup and verification it measured **16,880,743,770 bytes (16.881 GB)**, with **60,504,375,296 bytes (60.504 GB)** free. Net workspace reduction is 7,233,154,271 bytes; audit/action/test logs account for the difference from deleted file lengths. Newly acquired data from the parallel workflow explains why this final size is higher than the original pre-acquisition prediction.

Validation passed: 80 application tests, 19 Python tests (condition 6, expansion 1, screening 2, cleanup guards 2, compact acquisition 8), typecheck, eight browser fallback scenarios and ten real five-category upload/manual-correction cases in automatic and WASM modes. All required torch/torchvision/ultralytics/onnx/onnxruntime imports passed. Hashes for 139 protected model/checkpoint/annotation files match their pre-cleanup identities; 13,158 material and 693 condition image references remain valid. All 15,359 approved targets were verified absent. Required served ONNX, label, metadata and runtime assets exist for all three registered development versions. No broken reference was found in these checks; the missing historical archives listed below were already absent before cleanup.

All backup-required/review-required entries remain. All best/last checkpoints, raw source data, validation/test memberships, annotations, failure examples, source/license records and the existing environment are preserved. Historical training resume requires restoring removed working images from each manifest `retained_original` mapping.

[Machine-readable completed results](../cleanup/post_cleanup_results.json) ? [Integrity results](../cleanup/post_cleanup_integrity.json) ? [Actual deletion log](../cleanup/actions.jsonl) ? [Dependency review after acquisition](../cleanup/pre_apply_dependency_review.json). Test output is retained in `ai/cleanup/` (`pnpm_test.log`, `typecheck.log`, Python test logs, `browser_fallback.log`, `browser_real.log`). No model was retrained or downloaded by this cleanup.

### Storage budget handoff

The parallel acquisition's original `.baseline_storage_snapshot.json`, ledger and reports were left untouched as evidence. Its original baseline is now higher than the remaining workspace because approved cleanup removed 7.246 GB. Consequently its current size-minus-old-baseline calculation must not be used to authorize further downloads: it would undercount additional storage. A [new measured reference baseline](../cleanup/post_cleanup_budget_baseline.json) is recorded for the next acquisition; rebase the acquisition workflow before downloading again, retaining the prior evidence and the strict 5,000,000,000-byte peak cap. This cleanup does not reset acquisition counters or broaden that cap.

## Preserved pre-cleanup audit

Initial audit date: 6 December 2026 (Asia/Jakarta). At that pre-cleanup cutoff, approval was pending and no files had been deleted. The completed outcome is recorded above. This cleanup work performed no retraining, dataset download, deployment, package removal, or frontend/backend/schema change. Concurrent workspace changes are described below.

## Storage measurements

Initial recursive inventory: **23,585,436,424 bytes (23.585 GB; 21.966 GiB)**, 167,617 regular files. The scan included hidden files, the Python environment, raw sources and all experiments. No reparse points were found or followed.

A subsequent filesystem measurement after creating the inventory and proposed manifest: **23,662,642,807 bytes (23.663 GB)**; disk free **54,196,592,640 bytes (54.197 GB)**. Audit outputs and dry-run logs add a small amount after this timestamp; final measurements are recorded below when the dry-run completes.

Sizes are logical file lengths, not NTFS allocated clusters. No hardlinked target is approved. The safe saving is a sum of individually measured eligible files, not the theoretical duplicate total. Volume free-space changes also include the running development server and other processes.

| Major directory/file | Bytes before audit artifacts | Size |
| --- | ---: | ---: |
| `datasets` | 11,173,364,929 | 11.173 GB |
| `experiments` | 8,408,666,318 | 8.409 GB |
| `.venv` | 3,826,065,003 | 3.826 GB |
| `models` | 136,502,953 | 0.137 GB |
| `annotations` | 39,895,447 | 0.040 GB |
| `scripts` | 745,933 | 0.001 GB |
| `docs` | 183,869 | 0.000 GB |
| `README.md` | 11,326 | 0.000 GB |
| `.gitignore` | 593 | 0.000 GB |
| `requirements.txt` | 53 | 0.000 GB |

Actual top-level directories: `.venv`, `annotations`, `datasets`, `docs`, `experiments`, `models`, `scripts`; `cleanup` was created for this audit. No top-level `checkpoints`, `runs` or temporary directory was present.

## Largest 30 files

| Path relative to ai/ | Bytes | Size |
| --- | ---: | ---: |
| `datasets/raw/realwaste.zip` | 688,545,323 | 0.689 GB |
| `.venv/Lib/site-packages/torch/lib/cublasLt64_13.dll` | 477,896,816 | 0.478 GB |
| `.venv/Lib/site-packages/torch/lib/torch_cuda.dll` | 422,664,192 | 0.423 GB |
| `.venv/Lib/site-packages/torch/lib/torch_cpu.dll` | 306,006,528 | 0.306 GB |
| `.venv/Lib/site-packages/torch/lib/cufft64_12.dll` | 284,331,040 | 0.284 GB |
| `datasets/raw/recybat24.tar.gz` | 262,839,713 | 0.263 GB |
| `.venv/Lib/site-packages/torch/lib/cudnn_engines_precompiled64_9.dll` | 221,832,304 | 0.222 GB |
| `.venv/Lib/site-packages/_polars_runtime_32/_polars_runtime.pyd` | 163,447,808 | 0.163 GB |
| `.venv/Lib/site-packages/torch/lib/cusparse64_12.dll` | 150,326,304 | 0.150 GB |
| `.venv/Lib/site-packages/torch/lib/cusolver64_12.dll` | 126,421,024 | 0.126 GB |
| `.venv/Lib/site-packages/torch/lib/cudnn_graph64_9.dll` | 110,908,016 | 0.111 GB |
| `.venv/Lib/site-packages/torch/lib/cudnn_adv64_9.dll` | 106,547,312 | 0.107 GB |
| `.venv/Lib/site-packages/playwright/driver/node.exe` | 99,791,176 | 0.100 GB |
| `.venv/Lib/site-packages/torch/lib/cusolverMg64_12.dll` | 95,365,152 | 0.095 GB |
| `.venv/Lib/site-packages/torch/lib/nvrtc64_130_0.alt.dll` | 91,028,512 | 0.091 GB |
| `.venv/Lib/site-packages/torch/lib/nvrtc64_130_0.dll` | 90,961,440 | 0.091 GB |
| `.venv/Lib/site-packages/cv2/cv2.pyd` | 90,479,616 | 0.090 GB |
| `.venv/Lib/site-packages/torch/lib/nvJitLink_130_0.dll` | 88,218,656 | 0.088 GB |
| `.venv/Lib/site-packages/torch/lib/curand64_10.dll` | 58,863,672 | 0.059 GB |
| `.venv/Lib/site-packages/torch/lib/cudnn_heuristic64_9.dll` | 58,741,360 | 0.059 GB |
| `.venv/Lib/site-packages/torch/lib/cublas64_13.dll` | 50,288,240 | 0.050 GB |
| `.venv/Lib/site-packages/cv2/opencv_videoio_ffmpeg510_64.dll` | 41,171,968 | 0.041 GB |
| `.venv/Lib/site-packages/torch/lib/cudnn_ops64_9.dll` | 36,770,416 | 0.037 GB |
| `.venv/Lib/site-packages/torch/lib/cudnn_engines_runtime_compiled64_9.dll` | 31,745,136 | 0.032 GB |
| `.venv/Lib/site-packages/torch/lib/torch_cpu.lib` | 29,325,638 | 0.029 GB |
| `models/material-classifier-five-v1/browser-assets/ort/ort-wasm-simd-threaded.asyncify.wasm` | 28,747,738 | 0.029 GB |
| `models/material-classifier-five-v2/browser-assets/ort/ort-wasm-simd-threaded.asyncify.wasm` | 28,747,738 | 0.029 GB |
| `models/material-classifier-phase210-v1/browser-assets/ort/ort-wasm-simd-threaded.asyncify.wasm` | 28,747,738 | 0.029 GB |
| `annotations/phase7-v1/candidates.jsonl` | 27,885,390 | 0.028 GB |
| `.venv/Lib/site-packages/torch/lib/nvperf_host.dll` | 27,764,256 | 0.028 GB |

## Largest datasets and experiments

| Directory | Bytes | Size |
| --- | ---: | ---: |
| `datasets/raw` | 5,813,797,311 | 5.814 GB |
| `experiments/material-classifier-five-v2` | 1,142,956,366 | 1.143 GB |
| `datasets/materials-five-expanded-v2` | 1,135,271,705 | 1.135 GB |
| `experiments/material-classifier-five-v2-finetune` | 1,119,398,692 | 1.119 GB |
| `datasets/materials-five-v1` | 1,063,161,367 | 1.063 GB |
| `datasets/materials-five-reviewed-v1` | 1,058,603,828 | 1.059 GB |
| `experiments/material-classifier-five-v1-final` | 1,043,889,403 | 1.044 GB |
| `experiments/material-classifier-five-v1` | 1,037,244,352 | 1.037 GB |
| `experiments/material-classifier-five-v1-reviewed` | 1,035,970,066 | 1.036 GB |
| `datasets/materials-phase210` | 1,019,406,425 | 1.019 GB |
| `experiments/phase210-provisional` | 1,018,970,903 | 1.019 GB |
| `experiments/material-classifier-phase210-v1` | 993,790,591 | 0.994 GB |
| `datasets/safety-screening-v1` | 615,374,402 | 0.615 GB |
| `experiments/safety-screening-v1` | 546,438,815 | 0.546 GB |
| `datasets/materials-phase29` | 420,167,967 | 0.420 GB |
| `experiments/material-classifier-v1` | 368,813,887 | 0.369 GB |
| `experiments/wheels` | 33,575,472 | 0.034 GB |
| `experiments/phase210-audit-v2` | 23,817,205 | 0.024 GB |
| `experiments/phase28-two-class` | 13,732,747 | 0.014 GB |
| `datasets/materials-expansion-review-v2` | 13,054,293 | 0.013 GB |
| `datasets/safety-screening-review-v1` | 10,819,225 | 0.011 GB |
| `datasets/materials-review` | 6,801,392 | 0.007 GB |
| `datasets/materials-phase27` | 6,768,955 | 0.007 GB |
| `datasets/materials` | 6,742,616 | 0.007 GB |
| `experiments/condition-classifier-phase72-weak-v1` | 6,333,947 | 0.006 GB |
| `experiments/condition-classifier-phase73-damage-v1` | 6,225,759 | 0.006 GB |
| `experiments/phase210-review` | 4,877,138 | 0.005 GB |
| `experiments/phase27-review` | 3,508,245 | 0.004 GB |
| `experiments/phase29-review` | 2,570,539 | 0.003 GB |
| `experiments/phase26-review` | 2,555,563 | 0.003 GB |
| `datasets/samples` | 1,443,602 | 0.001 GB |
| `datasets/conditions-phase71-v1` | 1,230,640 | 0.001 GB |
| `datasets/conditions-phase73-v1` | 684,125 | 0.001 GB |
| `experiments/phase210-benchmark-audit` | 279,748 | 0.000 GB |
| `datasets/conditions-phase7-v1` | 12,827 | 0.000 GB |

## Archive and image findings

- `datasets/raw/realwaste.zip`: 688,545,323 bytes. KEEP: used by `audit_phase210.py` and paper-source builders; its CRC and all payloads passed. The extraction is also required by builders and condition manifests.
- `datasets/raw/recybat24.tar.gz`: 262,839,713 bytes, 2,835 readable tar members. BACKUP_THEN_DELETE only: no current code reference found, but source/version/licensing and reliable recovery are not established. No external backup destination was supplied. Leave untouched.
- Five wheel archives total 33,575,472 bytes. Their CRC checks passed and all five exact versions are already installed. They are installer copies, not packages inside `.venv`.
- No `.tmp`, `.part`, `.crdownload` or incomplete download file was found outside the protected environment in the inventory. Both current dataset archives passed stream validation; none is classified as corrupt.
- Historical Phase 2.10 has 37,087 decoded-candidate records. Three rejected `.jpg` files were inspected again: `plastic_112.jpg`, `plastic_599.jpg`, and `nr_157.jpg` are readable two-frame MPO images, not demonstrated corrupt JPEGs. Their complete paths and current format checks are in `image_format_checks.json`. KEEP as source/exclusion evidence.
- This pass does not claim a new full pixel decode of all 108,008 original archive image entries. It validates kept-image hashes, archive payload integrity, the historical format exclusions and every proposed deletion identity. No raw image is proposed for deletion.

## Exact duplicates and intermediate datasets

The initial non-environment SHA-256 comparison found **36,618 duplicate groups** and **13.969 GB** of theoretically redundant logical copies. Every nonzero repeated-size group was compared by SHA-256; equal-sized unique files were not treated as duplicates. A separate complete duplicate audit extends comparison to the protected environment and is linked in the evidence list.

Duplicate presence alone is not permission to delete. Source aliases, manifest paths, frozen split membership and historical comparisons are preserved. No near-duplicate is proposed for deletion. In particular:

- All versioned dataset snapshots stay, including `materials-five-v1`, `materials-five-reviewed-v1`, `materials-five-expanded-v2` and `safety-screening-v1`.
- `experiments/phase210-provisional` is about 1.019 GB and appears to be a superseded intermediate dataset, but contains its own train/val/test membership and review queue. KEEP pending a dedicated migration; removing it would remove historical dataset evidence.
- Source standardized derivatives (`standardized_256`, `standardized_384`) total 640,853,116 bytes. REVIEW_REQUIRED: the original source archive is absent, exact byte reproduction is not established, and the old source audit requires a complete extraction.
- All raw source directories stay. `fwnet-wood` alone is about 2.086 GB; its original archive is already absent, so the extraction is essential.

## Dependency audit and protected assets

Read the model registry, browser classifier/preprocessor, ONNX route, Next build guard, Python training/evaluation/export/audit scripts, material and condition manifests, regression tools, package scripts, AI README/docs, Convex AI/listing/admin/rules modules, SABER contracts and real API adapter. The manifest freezes SHA-256 for **444 repository source/configuration/documentation/annotation files**, including ignored manifests and JSONL review records, so later dependency edits force a fresh audit.

| Asset / consumer | Status and decision |
| --- | --- |
| `src/lib/materials.ts`, browser classifier and ONNX route | Active development classifier is `material-classifier-five-v2`; all three allowlisted version asset trees stay. |
| `models/*`, screening export and all `.pt`/`.onnx` files | KEEP, including both older development versions, pretrained initialization, experimental condition/screening models, browser runtime copies and full metadata. Repeated ONNX or WASM bytes are not removed because route paths and historical parity tests use them. |
| Every `best.pt`, `last.pt`, epoch checkpoint and training configuration | KEEP, including interrupted runs. Continuation state and reported comparisons must remain available. |
| Material evaluators / ONNX parity | Read original configured dataset paths and best checkpoints, not training working-image copies. All such inputs remain. |
| Historical Ultralytics training / resume | `args.yaml` points to each run's working `data` folder. After cleanup, restore listed training copies from `retained_original` before resume. No claim that resume works with an empty working folder. |
| Safety-screening audit | Original screening dataset, baseline five-class checkpoint, promotion gate, strict/default evaluation evidence and failure sheets remain. |
| Condition training/evaluation/recovery | Read original image paths, frequently inside raw extraction. All raw images, condition manifests and review sheets remain. |
| Browser/regression tests | Use original versioned datasets, sample photos and served models; none is proposed for removal. |
| Safety/suitability/upcycling and SABER | Source modules, backend contracts and their tests remain unchanged. |
| Python environment | Entire `.venv`, including its internal bytecode/cache files and CUDA libraries, is protected. |
| Human review / MSME / source rights | All annotation, sample, review and provenance directories stay, irrespective of whether review was human or agent. No user/UMKM photo is a direct cleanup target. |

Current integrity checks: **13,158 kept material/screening image references** and **693 condition image references** exist and match their recorded SHA-256; empty human-gated condition manifests remain empty. **13 recorded checkpoint/export checks** match their expected hashes. These are pre-cleanup checks, not post-deletion claims.

Pre-existing reproducibility gaps: `datasets/raw/archive.zip`, `archive (1).zip`, `archive (2).zip`, `fwnet-wood.zip` and `construction-conveyor-17447590.zip` are absent, although historical audit/build scripts reference them. Their extraction/metadata/review evidence is preserved. A complete raw-source rebuild cannot currently be promised. This cleanup does not create or repair those missing archives.

## Proposed actions and approval gate

| Classification | Proposed logical savings | Automatic deletion allowed now? |
| --- | ---: | --- |
| SAFE_DELETE | 7,246,455,177 bytes (7.246 GB) | No |
| BACKUP_THEN_DELETE | 262,839,713 bytes (0.263 GB) | No |
| REVIEW_REQUIRED | 640,853,116 bytes (0.641 GB) | No |

SAFE_DELETE contains **15,359 files**: 15,309 SHA-256-identical training/validation working images, 18 rebuildable Ultralytics train/val caches, five installer wheels and 27 generated bytecode files outside `.venv`. The retained original for every image is recorded in the manifest. No test working image or test cache is included.

Exact parent directories containing proposed file deletions are below. This is a **file allowlist**, not permission to recursively delete these directories. Only listed individual files are proposed, and unlisted files remain.

| Directory relative to ai/ | Listed files | Proposed bytes |
| --- | ---: | ---: |
| `experiments/material-classifier-five-v1/data` | 2,011 | 1,036,813,437 |
| `experiments/material-classifier-five-v1-final/data` | 2,011 | 1,035,540,124 |
| `experiments/material-classifier-five-v1-reviewed/data` | 2,011 | 1,035,546,151 |
| `experiments/material-classifier-five-v2/data` | 2,782 | 1,111,272,447 |
| `experiments/material-classifier-five-v2-finetune/data` | 2,782 | 1,111,297,476 |
| `experiments/material-classifier-phase210-v1/data` | 1,331 | 984,831,928 |
| `experiments/material-classifier-v1/data` | 251 | 360,925,352 |
| `experiments/phase28-two-class/data` | 2 | 31,180 |
| `experiments/safety-screening-v1/data` | 2,146 | 536,129,658 |
| `experiments/wheels` | 5 | 33,575,472 |
| `scripts/__pycache__` | 27 | 491,952 |

Based on the most recent recursive measurement, expected remaining size after only SAFE_DELETE is **16,416,187,630 bytes (16.416 GB)**, plus subsequent audit/log output. BACKUP_THEN_DELETE and REVIEW_REQUIRED contribute **zero** to this approved-only scenario.

No backup copy was created. No external backup destination is available in the request. Approval must cover the concrete SAFE_DELETE manifest only; uncertain and backup-required entries stay untouched.

## Cleanup tool and verification

`scripts/cleanup_ai_workspace.py` defaults to dry-run. Apply requires both `--apply` and the SHA-256 of the explicitly approved manifest. It validates containment, rejects traversal, rooted/drive paths, reparse points and hardlinked deletion targets, and permits only the four audited artifact types. It freezes source/configuration dependencies, rechecks target hashes and retained image originals, refuses apply while another Python process is running, logs every action, and reports logical deleted bytes plus the observed volume free-space delta. It never recursively removes directories.

Two cleanup guard tests passed: path/protected-asset/changed-content/original-copy checks, and refusal before unlink when confirmation is missing or dependencies change. The initial full manifest dry-run passed for all 15,359 candidates and reported zero deleted bytes. After concurrent source additions, a refreshed dry-run correctly refused because repository dependencies changed again. Both outcomes are retained in `cleanup/actions.jsonl`; the latest refusal console is `cleanup/dry_run_refreshed_console.log`. The current proposed manifest is not execution-ready until dependencies are reviewed and frozen again; approval must not bypass this guard.

Process observation: no independent Python training or inference process was running before the audit. Audit Python processes are read-only with respect to existing assets. The Next development server is running and served models remain protected. The cleanup script also rechecks Python processes at apply time.

Commands (repository root):

```powershell
& ai/.venv/Scripts/python.exe -B ai/scripts/test_cleanup_ai_workspace.py
& ai/.venv/Scripts/python.exe -B ai/scripts/cleanup_ai_workspace.py
# Only after explicit approval of the manifest:
& ai/.venv/Scripts/python.exe -B ai/scripts/cleanup_ai_workspace.py --apply --confirm <approved-manifest-sha256>
```

Recovery of an image working copy uses exactly the manifest mapping: verify the retained original SHA-256, create the original target parent directory, copy the retained original to the listed path, and verify the copied SHA-256. Preserve label directories and split paths. Reconstruct all removed copies for a historical run before attempting resume; cache indexes regenerate. Audit logs and the manifest retain the reconstruction map.

After approved deletion, remeasure disk and ai/ sizes; revalidate model/ONNX identities, dataset and condition manifests; check torch/torchvision/ultralytics/onnx/onnxruntime imports; run `test_condition_pipeline.py`, `test_material_expansion.py`, `test_safety_screening.py`, `test_cleanup_ai_workspace.py`, `pnpm test` and `pnpm typecheck`; then exercise existing five-class browser regressions where practical. These post-cleanup checks are **pending approval and deletion**, not reported as passed.

## Upcoming storage budget

No new dataset has been acquired in this task. The next acquisition has a strict additional **5,000,000,000-byte peak budget**, counting archive download + simultaneous extraction + preprocessing outputs + temporary copies. It is an additional budget relative to the post-cleanup baseline, not permission to fill remaining disk. Check download size and expanded member totals before acquisition, stage one source at a time, account for original and processed copies together, and stop before the combined peak exceeds the budget. No model training is part of this cleanup.

## Evidence

- [Per-file proposed actions, identities, recovery mappings and dependency snapshot](../cleanup/cleanup_manifest.json)
- [Initial recursive inventory, largest files and non-environment exact groups](../cleanup/storage_inventory.json)
- [Complete exact-duplicate comparison including the protected environment](../cleanup/complete_duplicate_audit.json)
- [Dataset and condition reference checks](../cleanup/reference_audit.json)
- [Checkpoint and export hash checks](../cleanup/protected_model_checks.json)
- [Archive integrity checks](../cleanup/archive_audit.json)
- [Current MPO exclusion checks](../cleanup/image_format_checks.json)
- [Subsequent storage measurement](../cleanup/current_storage.json)
- [Per-file dry-run log](../cleanup/actions.jsonl)
- [Dry-run console output](../cleanup/dry_run_console.log)

## Final measured snapshot and concurrent changes

At **2026-12-06T03:34:38.538490+00:00**, the current ai/ directory measured **23,692,878,048 bytes (23.693 GB)** across 167,642 regular files, with **54,133,211,136 bytes (54.133 GB)** free on the volume. After only the proposed SAFE_DELETE files, expected remaining logical size is **16,446,422,871 bytes (16.446 GB)**, plus subsequent small audit/source output. No deletion or reclaimed-storage result is claimed. See [final_storage.json](../cleanup/final_storage.json).

The complete original-inventory SHA-256 comparison, including the protected environment, found **36,858 groups** and **13,972,300,387 theoretically redundant bytes**. An additional 25,586 files were hashed to extend the initial scan. These figures describe the original inventory, not files created later. None of the environment duplicates is a cleanup candidate.

While the audit ran, another workspace activity created `scripts/storage_budget.py`, `scripts/build_benchmark_protection.py`, `scripts/acquire_compact_datasets.py`, dataset benchmark/failure manifests, a storage baseline snapshot, and empty processed/quarantine directories. This cleanup did not create, run, modify or delete those scripts or their outputs. The new benchmark/failure manifests were checked and contain zero exact proposed deletion-path references. They are protected. The first reference drift is recorded in [dependency_drift.json](../cleanup/dependency_drift.json). After refreshing the dependency snapshot, further edits correctly triggered refusal on the next dry-run. Do not treat the earlier successful dry-run as authorization to apply against a changing source tree.

Before deletion, review the new or changed references, require stable dependencies, rerun the allowlist dry-run, and ensure no training/inference process is using the workspace. Keep the same reviewed file allowlist unless a new approval explicitly expands it. The concurrently created acquisition baseline predates cleanup: establish the post-cleanup budget baseline before any future acquisition, preserving any existing ledger/receipts. This report does not edit that external workflow or start acquisition.
