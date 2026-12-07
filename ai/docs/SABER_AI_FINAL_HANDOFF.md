# SABER AI final engineering handoff

SABER means Sisa Bermanfaat. Phase18 is the final local AI engineering/QA handoff. Public integration is blocked. Existing SISAJADI paths, imports and historical reports are retained; the current AI README points to these documents.

## Implemented entrypoints

| Component | Version / actual implementation | Status and limit |
| --- | --- | --- |
| Five-material classifier | material-classifier-five-v2; src/lib/ai/material-classifier.ts | Local development only; forces five categories and cannot establish unknown scope or safety |
| Browser API | src/lib/ai/browser.ts: analyzeMaterial, classifyMaterial | Shared session/queue; WebGPU with same-model WASM fallback; abort discards results rather than killing kernels |
| Model validation | src/lib/ai/material-model.ts | Pinned bytes/SHA, exact model/class/tensor metadata |
| Preprocessing | src/lib/ai/material-preprocessing.ts | EXIF RGB224 NCHW /255; MIME/signature,5MiB,24MP,8192px and opacity checks; dimensions checked after decoding |
| Reports/orchestration | src/lib/ai/material-intelligence.ts: materialFromReports, assessMaterialIntelligence | Attributable seller/reviewer reports; model condition evidence unavailable/ignored as authoritative rule input |
| Output contract | saber-ai-analysis-v1; src/lib/ai/analysis-contract.ts | Opt-in advisory envelope, no persistence/publication authorization |
| Safety | sisa-safety-v1; src/lib/ai/material-safety.ts | Declaration/observation policy; no_known_policy_trigger is not certification |
| SABER marketplace policy | saber-policy-v1; convex/lib/rules.ts | Server pure rules exist, but newer recommendation action bypasses necessary gates |
| Suitability | sisa-suitability-v1; src/lib/ai/material-suitability.ts | Use-specific provisional score/null; no paper profile |
| Upcycling | sisa-upcycling-v1 / sisa-upcycling-kb-v1; src/lib/ai/upcycling |25 provisional recipes: textile8,wood7,plastic6,organic4,paper0 |
| Economics | src/lib/ai/upcycling/economic-estimator.ts | Deterministic batch assumptions, dependent values null when inputs missing |
| Demo | src/app/ai-test/page.tsx, material-test.tsx, demo-input.ts, demo-evidence.tsx | Development only; real photo inference plus explicitly synthetic evidence; no DB write |
| Model asset route | src/app/models/[version]/[...asset]/route.ts | Loopback development allowlist; production404 |

The [model registry](SABER_AI_MODEL_REGISTRY.md) enumerates historical and inactive models. Phase12 OOD, Phase13 battery, prior safety screening, both condition heads, Phase14 organic research, Phase16 calibration and experimental decision policy stay inactive. Browser parameters, missing env values or runtime errors do not select those candidates. Production activation settings are unchanged.

## Contracts and example outputs

```ts
import { analyzeMaterial } from "@/lib/ai/browser";
import { createAiAnalysis, toClientOnnxAnalysis, materialFromReports } from "@/lib/ai";

// AbortError rejects; normal inference failures return a typed MaterialAnalysis error.
const prediction = await analyzeMaterial(file, onModelReady, signal, onTimings);
const payload = createAiAnalysis({ analysisId, materialInput, intendedUse, classification: prediction });
const clientOnnxAnalysis = toClientOnnxAnalysis(prediction);
```

Inputs are a real file, callbacks/signal, a caller correlation ID and validated structured UpcyclingInput. This example does not authenticate or save a listing. Shared `@/lib/ai` imports no ONNX runtime at execution; only the browser entrypoint runs images. Exact types/function signatures are in [SABER_AI_API_CONTRACT.md](SABER_AI_API_CONTRACT.md).

Actual generated examples: [current observed image result](../experiments/phase18-final-validation-v1/example_observed_material_analysis.json), [full versioned envelope](../experiments/phase18-final-validation-v1/example_analysis.json), [SABER wire projection](../experiments/phase18-final-validation-v1/example_client_onnx.json). The first is observed real model output on a protected reference photo. The latter two are actual function outputs on an explicitly synthetic fixture, not real seller/reviewer records or verified economic outcomes. No hand-written favorable result or human identity was invented.

Raw prediction, seller-confirmed category and reviewer evidence remain separate. Envelope includes analysisId/schema/model/availability, activation policy, confidence/status, condition provenance, coverage, review actions, legacy safety/suitability, recommendations and nullable economics. All outputs retain autoPublish:false and mandatory admin review. Confidence is uncalibrated. Correcting a category cannot grant approval.

Two backend contracts coexist. Older `materials.analysis` accepts original MaterialAnalysis including error code. Newer SABER `clientOnnxAnalysis` rejects that extra error field; use the projection, not the full envelope. New envelope/schema metadata has no new Convex persistence schema in this phase. Backend must validate and decide persistence before frontend wiring. The newer AI action returns aiStatus/result/remainingQuota, not the shared envelope.

## Team responsibilities

Frontend: maintain photo/request identity and AbortController on replacement/unmount, preserve manual values and raw prediction, collect actual safety/condition/stock inputs with provenance, display missing/conflicting/unavailable states, hide actionable processing for ineligible results, and keep economics labeled as assumptions. Existing real adapter seller mutations are not implemented; do not simulate a successful database save. Never use demo's negative declarations, synthetic reviewer or prices as real form defaults.

Backend: implement both [remediation tickets](SABER_AI_BACKEND_REMEDIATION.md), derive identities server-side, verify listing/photo ownership and revisions, reject stale/replayed/duplicate unauthorized writes, recompute policy, and gate cached/rule/live recommendations and all public reads. Preserve prediction/correction/review history. Test isolated real seller/admin/buyer records after a suitable local environment exists. Keep no-paid-service configuration explicit and do not enable production policies as a test side effect.

Domain/data/release team: complete human and field validation below, validate recipes and any paper profiles before adding them, resolve data and pretrained/export/software rights, and make a separate recorded promotion/release decision. No new training or model promotion is included in this handoff.

## Practical human review guide

Start with `ai/experiments/phase16-combined-evaluation-v1/consolidated_review_references.json`, `consolidated_review_index.csv` and `review_gallery.md`. They index3435 unique processed-SHA photos and5075 original references; they are not3435 independent physical objects or completed annotations. Existing P0/P1 priorities are1434/2001. Keep all original queues and evaluation locks unchanged. Write each review into a separate new annotation version, referencing original hash, dimensions, source, task and reviewer ID/time.

Two independent reviewers inspect full images before seeing scores. Use unknown/not_observable/ambiguous when needed; never convert missing boxes, missing chemical history or lack of visible signs into an authoritative negative. Record disagreement, preserve both opinions and obtain an attributable adjudicator. Expert confirmation requires an actual qualified expert's ID and basis. A row is accepted only after required fields, provenance, grouping and agreement/adjudication are complete; license or physical-identity uncertainty keeps it on hold for training/promotion.

| Task | Review instructions | Acceptance criterion |
| --- | --- | --- |
| Material category | Choose organic,paper,plastic,textile,wood or unknown/mixed. Record production offcut vs finished/post-consumer/generic scope separately. Do not infer polymer/chemical composition from appearance. | Independent agreement or recorded adjudication; uncertain scope is preserved |
| Six plastic false reviews | Inspect original primary subject, transparency/reflection, framing, lids/disks/containers and mixed composition. Retain both raw material score and OOD result as separate prior evidence after blind review. | Record supported/outside-scope/ambiguous with reason; never relabel merely to favor a model |
| Unsupported objects | Distinguish a visible material from an eligible production-waste listing; shoes/electronics/toys may contain plastic/textile while outside platform scope. Record foreground vs background presence. | Explicit scope rationale; no forced category for unclear subjects |
| Battery boxes | Use Phase13.1 schema. Annotate every supported visible battery on the exact image/hash and coordinate dimensions; review occlusion/truncation/ambiguity. Missing annotation is not a negative. | Valid in-bounds boxes, class/scope checks and independent box review; no guessed model-derived truth |
| Fruit identities | Link suspected same fruit/bunch across rotations, views and sessions. Record physical object/lot/capture source; leave identities unknown when not defensible. | No unresolved related object crosses future splits; conservative grouping with review trail |
| Condition labels | Follow existing schemas for observed/not_observed/unknown/not_observable. Source fresh/rotten tags and agent proposals are not expert truth. Preserve mold/decay/stain/lighting ambiguity. | Attributable observations and disagreement resolution; no unsupported severity or contamination claims |
| Real MSME/UMKM waste | Obtain consent/rights and source/capture/lot IDs for ordinary nonhazardous production leftovers across five categories and varied settings. | Rights, material/scope labels and grouping reviewed independently before eligibility |

Locked plastic IDs: `m5v2-2a124e553e84`, `m5v2-4396b640336b`, `m5v2-588549281f63`, `m5v2-7cf1d210d2ec`, `m5v2-a16c43361916`, `m5v2-b1e886c0b87e`. Open their original paths from the Phase15 analysis or consolidated references. They remain regression cases, never new calibration development. Current V2 classified these as plastic; the research OOD model produced the six deferrals and stays inactive.

**Review existing photographs of hazards only. Do not ask users to handle, open, move, clean or stage hazardous waste to obtain photos.** Appropriate qualified partners may supply already authorized imagery under their existing safe procedures. Images cannot establish absence of B3, infectious or invisible chemical contamination.

## Separate independent field-validation protocol

Plan new, rights-cleared ordinary production-lot photography from independent MSMEs; no collection happened in Phase18. Define the target population and subgroup error/review requirements before labels or scores are inspected. Include all five categories, hard valid plastics and safe existing unsupported/mixed-object imagery, with unknown/ambiguous cases retained explicitly. Do not manufacture dangerous material to fill a bucket.

Record producer, source, physical object/batch, capture session, device/environment and related-image identifiers. Check exact/near duplicates and suspected same-object families before splitting. Allocate entire related producer/lot/session families to development or untouched source-held-out test; no family may cross splits. Freeze the protocol, versions, hashes and operating thresholds before opening test outcomes. A separate fresh development set may support future calibration only after rights/labels/grouping pass; current protected evaluations and known failures never tune thresholds.

Use blind independent reviewers and adjudication. Determine sample sizes from predeclared tolerances, subgroup precision and confidence intervals rather than promising an arbitrary accuracy percentage. Report per-category/source subgroup denominators, acceptance/deferral, unknown false acceptance, supported review, selective category error, failed/unavailable analyses and missingness. Report latency/provider/device separately. For any later detector, report image/object recall and localization against reviewed boxes on unseen sources; do not reuse current battery failure photos as fresh validation.

Keep training, calibration development, regression and untouched field-test roles explicit. Report ambiguous exclusions and rights failures without silently dropping difficult photos. Promotion requires predefined criteria, documented human review, independent evidence and release-owner approval. This document is a protocol and pending work, not completed validation.
