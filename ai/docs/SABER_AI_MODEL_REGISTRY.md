# SABER AI model registry

Phase17 retains Phase16 selections. RETAIN_ACTIVE refers to existing local development/rules only, never new production activation. Experimental models cannot be selected through browser parameters or provider fallback. Do not copy model files into public. Existing production URL and local-development checks remain unchanged.

The table preserves inherited Phase16 selection wording. Phase17 adds loader integrity checks and the local envelope demo described in architecture; it adds no production wiring or experimental activation.

| Component | Version | Selection | Activation |
| --- | --- | --- | --- |
| Material classifier | material-classifier-five-v2 | RETAIN_ACTIVE | Local development enabled; production disabled |
| Historical material models | v1/phase210/earlier and interrupted V2 | DISABLED_INSUFFICIENT_EVIDENCE | Inactive historical artifacts |
| OOD screening | phase12-ood-v1 | EXPERIMENTAL_CANDIDATE | Inactive |
| Previous safety screening | safety-screening-v1 | DISABLED_INSUFFICIENT_EVIDENCE | Inactive |
| Battery detector | phase13-hazard-v1 | DISABLED_FAILED_GENERALIZATION | Inactive |
| Condition multi-head | condition-classifier-phase72-weak-v1 | DISABLED_INSUFFICIENT_EVIDENCE | Inactive |
| Condition damage recovery | condition-classifier-phase73-damage-v1 | DISABLED_INSUFFICIENT_EVIDENCE | Inactive |
| Organic deterioration research | phase14-organic-deterioration-v1 | HUMAN_VALIDATION_REQUIRED | Inactive; no candidate model |
| Safety policy engines | sisa-safety-v1 / saber-policy-v1 | RETAIN_ACTIVE | Existing application code retained; live deployment not checked |
| Suitability engine | sisa-suitability-v1 | RETAIN_ACTIVE | Existing deterministic code retained |
| Upcycling engine | sisa-upcycling-v1 / sisa-upcycling-kb-v1 | RETAIN_ACTIVE | Existing deterministic code retained |
| Economic estimator | unversioned module within current upcycling code | RETAIN_ACTIVE | Existing deterministic code retained |
| Integration entrypoints/browser inference | Current src/lib/ai, Convex and V2 browser assets | HUMAN_VALIDATION_REQUIRED | Existing code retained; no new wiring |
| Uncertainty-aware decision policy | phase16-policy-v1-experimental | EXPERIMENTAL_CANDIDATE | Research-only inactive |
| New confidence calibration | Phase16 readiness decision | DISABLED_INSUFFICIENT_EVIDENCE | Not fitted/inactive |

## Current browser classifier

Asset `ai/models/material-classifier-five-v2/browser-assets/best.onnx` matches `export/best.onnx`.
SHA256 `d4541be285bbabbda3e46a31b57f6df5c3e99abadad2a00aaac86e1400244413`; 6,157,906bytes. Checkpoint `ai/experiments/material-classifier-five-v2-finetune/train/weights/best.pt`, inherited selected checksum `4781ddac3428d65751156eab2648ff012441b00fd0d4b4b0a892c0b151c952f3`. Five-class fine-tune initializes from `material-classifier-five-v1-final` checkpoint per original training_config; no new training.

Input/output, preprocessing and probabilities are specified in the [contract](SABER_AI_API_CONTRACT.md) and [asset audit](../experiments/phase17-integration-v1/onnx_asset_audit.json). Modelmetadata is not allowed to change the class order or input size. Source pins bytes/hash independently of downloaded metadata. Browser outputs are already probabilities; no second softmax is applied.

Historical models and last/interrupted weights are preserved; all29 existing PT/ONNX assets retain original hashes except no model exception is allowed. See original [Phase16 full asset inventory](../experiments/phase16-combined-evaluation-v1/model_asset_inventory.json) and Phase17 protection verification. The logical component list includes deterministic engines without weights and calibration without a fitted model.

## Rights and distribution

ONNX Runtime Web installed1.31.1 package declares MIT. Its staged runtime files match installed distribution hashes; preserve upstream notices and third-party notices when redistribution is approved. [Microsoft package metadata](https://github.com/microsoft/onnxruntime/blob/main/js/web/package.json) and [runtime browser documentation](https://onnxruntime.ai/docs/get-started/with-javascript/web.html) were checked as primary sources on2026-12-07.

Ultralytics' published policy covers its trained models and exported formats under AGPL-3.0 or an appropriate Enterprise alternative. A model exported to ONNX does not itself clear inherited licensing. Project-specific compliance, pretrained-weight lineage and distribution obligations remain unresolved; no purchased/alternative license was verified. See [Ultralytics licensing](https://www.ultralytics.com/license). This records vendor guidance, not a project legal clearance.

Current V2 training data remains mixed/unverified: RealWaste noncommercial restrictions plus unverified legacy archive/web sources. Model weights, framework/runtime license and photo rights are separate gates. The [dataset license register](DATASET_LICENSE_REPORT.md) retains per-source evidence and caveats: RecyBat/OpenImages/HAZMAT13/SorTex/fruit metadata grants, TACO Flickr gaps, FWNet mixed workshop/web rights and legacy material/safety/condition holds. A dataset-card grant is not human confirmation of physical independence or every image's rights. TorchVision/ImageNet lineage belongs to inactive condition models and remains separately unresolved.

Local research/internal MVP testing is the retained scope, not proof that every source grants all uses. Public demonstrations require photo, model and software distribution rights and validated claims. Commercial release remains blocked pending documented compliance/permissions or appropriate replacement and separate validation. No new asset is published here.
