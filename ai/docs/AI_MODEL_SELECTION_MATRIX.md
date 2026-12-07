# SABER AI model selection matrix — Phase 16

RETAIN_ACTIVE means preserve existing implementation and local development scope; it is not a new production activation. All learned screening/condition/hazard candidates remain inactive.

| Component | Version | Selection | Activation / integration limit |
| --- | --- | --- | --- |
| Material classifier | material-classifier-five-v2 | RETAIN_ACTIVE | Local development enabled; production disabled; Retain current local development only; existing ONNX/browser parity, no new production approval |
| Historical material models | v1/phase210/earlier and interrupted V2 | DISABLED_INSUFFICIENT_EVIDENCE | Inactive historical artifacts; Not integration candidates; preserve for reproducibility |
| OOD screening | phase12-ood-v1 | EXPERIMENTAL_CANDIDATE | Inactive; Private evaluation only; no OOD ONNX/browser parity or integration adapter |
| Previous safety screening | safety-screening-v1 | DISABLED_INSUFFICIENT_EVIDENCE | Inactive; ONNX exists but not activated or exposed as safety verification |
| Battery detector | phase13-hazard-v1 | DISABLED_FAILED_GENERALIZATION | Inactive; Do not integrate current weights |
| Condition multi-head | condition-classifier-phase72-weak-v1 | DISABLED_INSUFFICIENT_EVIDENCE | Inactive; No supported condition inference or ONNX integration |
| Condition damage recovery | condition-classifier-phase73-damage-v1 | DISABLED_INSUFFICIENT_EVIDENCE | Inactive; Do not expose as verified damage evidence |
| Organic deterioration research | phase14-organic-deterioration-v1 | HUMAN_VALIDATION_REQUIRED | Inactive; no candidate model; Resolve grouping and labels first |
| Safety policy engines | sisa-safety-v1 / saber-policy-v1 | RETAIN_ACTIVE | Existing application code retained; live deployment not checked; Keep existing rules; authenticated end-to-end deployment not verified |
| Suitability engine | sisa-suitability-v1 | RETAIN_ACTIVE | Existing deterministic code retained; Preserve existing supported profiles and null/unknown behavior |
| Upcycling engine | sisa-upcycling-v1 / sisa-upcycling-kb-v1 | RETAIN_ACTIVE | Existing deterministic code retained; Retain existing scope; human validation of recipes remains needed |
| Economic estimator | unversioned module within current upcycling code | RETAIN_ACTIVE | Existing deterministic code retained; Use only explicit assumptions; no fabricated financial coverage |
| Integration entrypoints/browser inference | Current src/lib/ai, Convex and V2 browser assets | HUMAN_VALIDATION_REQUIRED | Existing code retained; no new wiring; Separate reviewed integration work required; no behavior change here |
| Uncertainty-aware decision policy | phase16-policy-v1-experimental | EXPERIMENTAL_CANDIDATE | Research-only inactive; Candidate logic only; not deployment-ready |
| New confidence calibration | Phase16 readiness decision | DISABLED_INSUFFICIENT_EVIDENCE | Not fitted/inactive; Acquire separate development labels before fitting |

Selection compares evidence scope, source independence, acceptance/review costs, confidence calibration, size, ONNX/browser support, image/weight licensing and human validation. High archive accuracy alone does not permit promotion.

### Material classifier

Version: material-classifier-five-v2. Purpose: Suggest one of five broad materials. Input: EXIF RGB224 center-crop FP32 NCHW /255. Output: [organic,paper,plastic,textile,wood] probabilities. Model bytes: 6157906. Evidence: 341/353 internal correct, macro F1 0.961635; production-tagged test 0/1; SorTex source proxy16/90. Activation: Local development enabled; production disabled. Limits: Not OOD, subtype, contamination or safety recognition; source/capture independence unverified. License: Mixed/unverified source image rights; YOLO/Ultralytics AGPL-3.0 or appropriate alternative per inherited audit. Readiness: Retain current local development only; existing ONNX/browser parity, no new production approval.

### Historical material models

Version: v1/phase210/earlier and interrupted V2. Purpose: Preserved historical baselines. Input: Historical 224px inputs. Output: Version-specific class probabilities. Model bytes: not applicable / see historical asset inventory. Evidence: All historical weights/exports retained in model_asset_inventory.json; not substituted for current V2. Activation: Inactive historical artifacts. Limits: Different class sets and datasets; interrupted V2 is not selected. License: Mixed/unverified source image rights; YOLO/Ultralytics AGPL-3.0 or appropriate alternative per inherited audit. Readiness: Not integration candidates; preserve for reproducibility.

### OOD screening

Version: phase12-ood-v1. Purpose: Object-scope review proxy. Input: RGB224 tensor. Output: Supported/unsupported logits and probabilities. Model bytes: 6244497. Evidence: n575 accuracy 0.951304, AUROC 0.990075, FAR16/272, FRR12/303; baby boot missed. Activation: Inactive. Limits: Six valid plastic rejections; mixed/object-presence ambiguity, unknown field calibration. License: Mixed/unverified source image rights; YOLO/Ultralytics AGPL-3.0 or appropriate alternative per inherited audit. Readiness: Private evaluation only; no OOD ONNX/browser parity or integration adapter.

### Previous safety screening

Version: safety-screening-v1. Purpose: Four visual object-family review classes. Input: RGB224 tensor. Output: battery_review/material_candidate/medical_review/unsupported_review probabilities. Model bytes: 6152782. Evidence: Own internal archive top1 647/675; different sources/target from OOD; B2 comparison uses common575. Activation: Inactive. Limits: Object families do not establish chemical/biological hazard; source sensitivity and missed shoes. License: Mixed/unverified source image rights; YOLO/Ultralytics AGPL-3.0 or appropriate alternative per inherited audit. Readiness: ONNX exists but not activated or exposed as safety verification.

### Battery detector

Version: phase13-hazard-v1. Purpose: Visible battery localization. Input: RGB640 letterbox. Output: Boxes/classes/scores. Model bytes: 5435141. Evidence: Internal176/182 image recall; external0/93 legacy+0/2 TACO; Phase13.1 background6/6 to0/6. Activation: Inactive. Limits: Failed cross-domain generalization; chemical/biological status unsupported; no recovery annotations. License: Mixed/unverified source image rights; YOLO/Ultralytics AGPL-3.0 or appropriate alternative per inherited audit. Readiness: Do not integrate current weights.

### Condition multi-head

Version: condition-classifier-phase72-weak-v1. Purpose: Agent-defined visual condition research. Input: RGB224 aspect-fit normalized tensor. Output: Four sigmoid observations. Model bytes: 6211113. Evidence: Historical44-image macro F1 .500 versus material-only .514; intact-looking fruit mold false positives. Activation: Inactive. Limits: Agent labels, rare conditions and material shortcuts; no expert ground truth. License: TorchVision/ImageNet provenance plus mixed image rights; separate weight distribution terms not cleared. Readiness: No supported condition inference or ONNX integration.

### Condition damage recovery

Version: condition-classifier-phase73-damage-v1. Purpose: Plastic/wood damage research. Input: RGB224 aspect-fit normalized tensor. Output: Damage sigmoid. Model bytes: 6198761. Evidence: Own11-image F1 0.333333; recall1/5. Activation: Inactive. Limits: Failed small internal recovery; no textile/organic damage coverage. License: Mixed research images; deployment rights unresolved. Readiness: Do not expose as verified damage evidence.

### Organic deterioration research

Version: phase14-organic-deterioration-v1. Purpose: Dataset readiness and source-label audit. Input: 1,038 photo candidates. Output: Audit/review queue; no new prediction head. Model bytes: not applicable / see historical asset inventory. Evidence: No training; suspected physical-fruit overlap; 640 source fruit+398 legacy; zero human verification. Activation: Inactive; no candidate model. Limits: No independent organic deterioration, mold, wetness or contamination model. License: Fruit source CC-BY flag; legacy mixed rights and unverified annotations. Readiness: Resolve grouping and labels first.

### Safety policy engines

Version: sisa-safety-v1 / saber-policy-v1. Purpose: Declaration and review-based safeguards. Input: Seller/admin evidence, risk checklist, moderation and validated classification status. Output: Blocked/review/no-known-trigger or SABER review decisions. Model bytes: not applicable / see historical asset inventory. Evidence: Existing rule regressions and Phase16 synthetic scenarios; model evidence cannot certify safety. Activation: Existing application code retained; live deployment not checked. Limits: No-known-trigger is not safe certification; publication needs admin policy gate. License: Repository deterministic code; no trained weights; separate project redistribution licensing not audited. Readiness: Keep existing rules; authenticated end-to-end deployment not verified.

### Suitability engine

Version: sisa-suitability-v1. Purpose: Use-specific provisional fit. Input: Confirmed material, observations and provenance, origin/storage/moisture/history. Output: Nullable score, reasons, missing/conflicting evidence. Model bytes: not applicable / see historical asset inventory. Evidence: Existing suitability tests; model-origin observations ignored; paper profile absent. Activation: Existing deterministic code retained. Limits: Scores are business rules, not probability or safety; no paper profile. License: Repository deterministic code; no trained weights; separate project redistribution licensing not audited. Readiness: Preserve existing supported profiles and null/unknown behavior.

### Upcycling engine

Version: sisa-upcycling-v1 / sisa-upcycling-kb-v1. Purpose: Provisional category/stock/process matching. Input: Confirmed category/evidence, quantity, tools, buyer goals. Output: Eligible/conditional/excluded recipes with requirements/provenance. Model bytes: not applicable / see historical asset inventory. Evidence: 25 provisional recipes: textile8 wood7 plastic6 organic4 paper0; scenario tests. Activation: Existing deterministic code retained. Limits: No paper coverage or verified market outcomes; blocked/unknown evidence suppresses actionable steps. License: Repository deterministic code; no trained weights; separate project redistribution licensing not audited. Readiness: Retain existing scope; human validation of recipes remains needed.

### Economic estimator

Version: unversioned module within current upcycling code. Purpose: Arithmetic over declared batch assumptions. Input: Cost/yield/price ranges with user/sourced/provisional provenance. Output: Nullable costs/revenue/gross-surplus/margin and missing fields. Model bytes: not applicable / see historical asset inventory. Evidence: Existing economics tests and explicit synthetic arithmetic scenario; no new market data. Activation: Existing deterministic code retained. Limits: Not learned forecasting or verified earnings; missing inputs remain null. License: Repository deterministic code; no trained weights; separate project redistribution licensing not audited. Readiness: Use only explicit assumptions; no fabricated financial coverage.

### Integration entrypoints/browser inference

Version: Current src/lib/ai, Convex and V2 browser assets. Purpose: Existing advisory orchestration and publication guards. Input: Photo inference plus confirmed seller/admin records. Output: Material suggestion, policy/suitability summaries, gate results. Model bytes: not applicable / see historical asset inventory. Evidence: Read-only audit, existing backend mocks/pure predicates; old V2 browser parity evidence. Activation: Existing code retained; no new wiring. Limits: Phase12 OOD and policy D are not connected to active app; no real authenticated photo-to-publication test this phase. License: Repository deterministic code; no trained weights; separate project redistribution licensing not audited. Readiness: Separate reviewed integration work required; no behavior change here.

### Uncertainty-aware decision policy

Version: phase16-policy-v1-experimental. Purpose: Separate category support, uncertainty and scope confirmation. Input: Five-class scores, OOD score, optional documented outside-scope confirmation. Output: supported/uncertain/unsupported; safety always required. Model bytes: not applicable / see historical asset inventory. Evidence: Frozen-threshold historical575+61 evaluation; no fresh joint calibration. Activation: Research-only inactive. Limits: More manual review and lower material acceptance; no automatic unsupported confidence threshold. License: Repository deterministic code; no trained weights; separate project redistribution licensing not audited. Readiness: Candidate logic only; not deployment-ready.

### New confidence calibration

Version: Phase16 readiness decision. Purpose: Potential future probability calibration. Input: Fresh reliable development labels required. Output: No fitted temperature or recalibrated probabilities. Model bytes: not applicable / see historical asset inventory. Evidence: Raw ECE/Brier evaluated; all old validations protected; eligible fresh development n0. Activation: Not fitted/inactive. Limits: Training data or old test outcomes cannot supply honest new calibration. License: Same data/weight rights constraints as relevant model. Readiness: Acquire separate development labels before fitting.
