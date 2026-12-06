# Visual review screening protocol

This experiment trains a separate four-label screening model. It does not replace the five-category material model or establish chemical contamination, infection, or whether an item legally qualifies as B3. A screening result can request inspection; it cannot clear a material for sale.

## Labels and source data

| Label | Meaning | Train | Validation | Test |
| --- | --- | ---: | ---: | ---: |
| `battery_review` | Visually identifiable batteries and battery products requiring inspection | 440 | 94 | 95 |
| `medical_review` | Items from the Medical Waste 4.0 collection requiring inspection | 192 | 202 | 138 |
| `unsupported_review` | Selected glass, metal and footwear outside SABER's current material taxonomy | 410 | 90 | 90 |
| `material_candidate` | Examples of the five supported materials; safety remains undetermined | 598 | 118 | 352 |
| Total | | 1,640 | 504 | 675 |

The 2,819 retained images contain 1,751 new review examples and 1,068 examples reused from the frozen material snapshot. They form a separate screening dataset; they are not additions to the five-class model's 3,133-image training snapshot.

Sources:

- [Medical Waste 4.0 v1](https://zenodo.org/records/7709001), pinned Git tree `c9eaee7ab202c0db4f99b4c781c9476dd5c6b79e`. Only RGB files are used, with each downloaded file checked against its Git blob SHA-1. The publisher's [README](https://github.com/davidemoronicnr/Medical-Waste-4.0-Dataset/tree/Dataset) identifies collection B as acquired on different days for additional final testing. B remains test-only; entire acquisition days from A are assigned to training or validation. The Zenodo API reports `other-open`; the pinned tree has no explicit image license. Commercial rights remain unverified.
- [Garbage Classification by Mostafa Mohamed](https://www.kaggle.com/datasets/mostafaabla/garbage-classification), existing local archive. Its source description says most remaining images were collected from the web, with original photographers retaining ownership. These images are research-only and cannot be assumed cleared for redistribution or commercial deployment.
- The previous [five-class snapshot](MATERIAL_DATA_EXPANSION_V2.md), with its existing provenance, review limitations and rights restrictions retained.

All 1,807 new candidates were inspected on 23 contact sheets. Six were excluded for an empty acquisition frame, an ambiguous electronic product, an unidentified cover, uncertain bottle composition, an extreme graphic crop and a wireframe illustration. Near-image checking then removed 55 further candidates or duplicate views. The existing material samples inherit prior review. Review is by an agent, not a human hazardous-material specialist.

Known object/producer identities are unavailable for many web images. Rotation-aware perceptual grouping and exact hashes reduce leakage but cannot prove independence of every photographed object. Medical images remain collected in one controlled setup, so source/background shortcuts are a material risk even with day-disjoint testing. Contamination of ordinary paper, wood, fabric or plastic is not labeled in this dataset.

## Frozen experiment

- Initial weights: the existing ImageNet `yolo26n-cls.pt`, not the previously evaluated five-class checkpoint.
- Maximum 40 epochs, early stopping patience 8, seed 42, 224 pixels, batch 64, AdamW, learning rate and bias warmup rate 0.0003, full precision, CUDA, two data-loading workers.
- Training receives copies of train and validation only. The test images remain outside the training directory.
- Use the validation-selected checkpoint once for final testing. Do not choose another threshold or retrain using those test results.
- An export-parity investigation later found that default CuDNN TF32 inference changed one nearly tied top-1 result. The same frozen checkpoint was evaluated again with strict FP32; both result sets are retained. This was a numerical consistency check, with no retraining or threshold changes after test evaluation. Future cross-runtime comparisons should use `--strict-fp32`.
- Require review when `P(material_candidate) < 0.80`. This is a provisional veto rule, not an estimate of material safety.
- Internal checks: review recall at least 98% for battery and medical proxies, each with a 95% Wilson lower bound at least 90%; at least 90% review recall for the selected unsupported examples; at most 20% review of nominal material candidates. The latter is measured relative to proxy labels, not verified clean materials.
- Promotion also requires independent UMKM field validation and verified image rights. Neither is available in this run. Passing internal metrics alone cannot enable the model in the application.

The gate was recorded before training in the local dataset's `promotion-gate.json`, SHA-256 `15735e14b6b81153e0a6de407fa2e5d7aa715941c93faaaa52f22e4f6aceafae`.
The dataset manifest SHA-256 is `358a0c83ca768a516544b3e8cf5e061734e0626f895bb6af371900526924dffe`.
Candidate and full visual-review receipt SHA-256 values are `3cc1527a2ebdcdef75a21d95ea479e5974054aa40bf7bb1a95682cdbdcdea064` and `b4f913f0d43cc349544c5e72c8c1bbba8cfbef2662fb0be419ea569de80b92e4` respectively. Images, contact sheets, checkpoints and full manifests remain local and ignored by Git.

## Reproduction

Place the original archive extraction under `ai/datasets/raw/extracted/archive-1/garbage_classification`, retain the frozen material snapshot, and retrieve the pinned Git tree metadata from `https://api.github.com/repos/davidemoronicnr/Medical-Waste-4.0-Dataset/git/trees/c9eaee7ab202c0db4f99b4c781c9476dd5c6b79e?recursive=1` into `ai/datasets/raw/medical-waste-4-tree.json`.

```powershell
ai/.venv/Scripts/python.exe ai/scripts/prepare_safety_screening.py prepare
# Review the generated contact sheets and record decisions.json before building.
ai/.venv/Scripts/python.exe ai/scripts/prepare_safety_screening.py build
ai/.venv/Scripts/python.exe ai/scripts/test_safety_screening.py
$env:OMP_NUM_THREADS='1'
$env:MKL_NUM_THREADS='1'
ai/.venv/Scripts/python.exe ai/scripts/train_classifier.py --classes battery_review material_candidate medical_review unsupported_review --dataset ai/datasets/safety-screening-v1 --output ai/experiments/safety-screening-v1 --weights ai/models/yolo26n-cls.pt --device 0 --epochs 40 --patience 8 --batch 64 --workers 2 --optimizer AdamW --lr0 0.0003
ai/.venv/Scripts/python.exe ai/scripts/evaluate_classifier.py --run ai/experiments/safety-screening-v1 --skip-samples
ai/.venv/Scripts/python.exe ai/scripts/evaluate_classifier.py --run ai/experiments/safety-screening-v1 --skip-samples --strict-fp32 --output ai/experiments/safety-screening-v1/evaluation-strict
ai/.venv/Scripts/python.exe ai/scripts/audit_safety_screening.py --run ai/experiments/safety-screening-v1 --strict-fp32 --output ai/experiments/safety-screening-v1/safety_audit_strict.json
```

Keep existing outputs immutable. A changed dataset or new experiment must use a separate version and preserve earlier results.
