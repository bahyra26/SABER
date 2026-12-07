# Phase 17: AI integration and handoff

Date: 2026-12-07 (Asia/Jakarta). Phase 17 is complete as an AI-only integration and release-readiness audit. **Public integration remains blocked.** No model training, calibration fitting, model export, dataset acquisition, public deployment, production activation change, backend change or protected asset deletion occurred.

## Result and component inventory

The existing five-category material V2 remains available only in local development. Fifteen logical components and 29 existing PT/ONNX files are retained. The [model registry](SABER_AI_MODEL_REGISTRY.md) enumerates them and preserves the [Phase 16 selection decisions](AI_MODEL_SELECTION_MATRIX.md). OOD, battery/hazard, condition, previous safety screening and Phase 16 decision/calibration candidates remain inactive. No runtime option or fallback selects those models.

Historical evidence was checked against stored experiments: material341/353 internal correct; OOD547/575, AUROC0.990075, unsupported16/272 and supported deferrals12/303; battery176/182 internal image recall and0/93 legacy+0/2 TACO external. These are historical source-proxy results, not new production performance. Phase14 deferred training, Phase15 retained V2, and Phase16 completed99 tests with3435 unique pending review photos. No human labels or real-world generalization claims were added.

## Implementation changes

- `src/lib/ai/material-model.ts` pins V2 bytes/SHA and exact class/tensor metadata. Browser loading validates bytes before creating a session. A corrupt asset cannot become a substitute model.
- `material-classifier.ts` reuses its shared initialization promise and serialized inference queue. Failed initialization can retry. WebGPU falls back only to WASM with the **same verified V2 bytes**. Existing `MaterialAnalysis` wire fields remain unchanged. An optional fourth callback reports model wait, preprocessing and total latency.
- `material-preprocessing.ts` rejects unsupported MIME/signature pairs, empty/over5MiB files, corrupt images, images over24MP or8192px per side, and nonopaque pixels. EXIF, RGB, antialiased224 resize and half-even crop remain unchanged. Dimension limits are checked after browser decoding; decoder peak memory is not bounded by these checks alone.
- `analysis-contract.ts` provides the opt-in `saber-ai-analysis-v1` envelope and a field-whitelisted SABER `clientOnnxAnalysis` adapter. It preserves original prediction and seller/reviewer provenance, rule outputs, evidence gaps and null/unavailable values. It cannot grant publication.
- Existing `/ai-test` adds paper's unavailable coverage and an expandable complete payload. Synthetic evidence remains explicitly synthetic. It does not persist a listing. No main application redesign occurred.

## ONNX integrity and parity

V2 SHA-256 `d4541be285bbabbda3e46a31b57f6df5c3e99abadad2a00aaac86e1400244413`; 6,157,906 bytes. ONNX checker passed. Input `images`, float32 `[1,3,224,224]`; output `output0`, float32 `[1,5]` probabilities. Class order organic,paper,plastic,textile,wood. No extra softmax. RGB EXIF,224 short edge, bilinear antialias, half-even center crop, /255; no ImageNet normalization.

Fresh Python-checkpoint/ONNX comparison used five protected examples, one per category. All five top-1 outputs agree; maximum score difference 3.49245965481e-09. Browser comparisons pass for all five under each provider with the predeclared0.01 score tolerance. Five examples verify compatibility, not accuracy/generalization. Existing full353 parity remains historical evidence. No asset was replaced or re-exported. Staged local runtime files match installed ONNX Runtime Web1.31.1 hashes.

The existing standalone browser parity regression also passed on16 protected references per provider, 32 score-vector comparisons in total. Both WebGPU and WASM agree with original Python/ONNX top1 on every reference; JPEG and same-pixels PNG tensor max error is zero for these selected fixtures. Original thresholds, reference vectors and images were unchanged. Full evidence: [existing browser parity](../experiments/phase17-integration-v1/existing_full_browser_parity.json). This is compatibility evidence, not a new accuracy or independence claim.

## Browser measurements

Microsoft Edge 158.0.4370.61, headless, local loopback, batch1, current machine, five photos/provider. Automatic mode actually selected WebGPU; forced fallback selected WASM. No flags enabling experimental models were used.

| Provider | Cold model wait ms | Cold total ms | Warm run median ms | Warm preprocessing median ms | Warm total median ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| webgpu (automatic) | 4141.00 | 5037.70 | 16.85 | 24.75 | 42.90 |
| wasm (wasm) | 3470.60 | 3669.30 | 54.55 | 19.50 | 75.90 |

Cold model wait includes dynamic runtime import, local asset/metadata fetch, SHA verification and session initialization. It excludes page navigation/browser launch. Warm medians use only four subsequent photos/provider. Total includes queue wait and preprocessing; run time excludes preprocessing. These are small local measurements, not device-wide performance guarantees. Raw samples and JS heap snapshots are in [browser results](../experiments/phase17-integration-v1/browser_results.json). Heap snapshots exclude GPU buffers, WASM linear memory and total process RSS; no total browser-memory claim is made. Other browsers/mobile hardware remain untested.

The37 browser checks cover real inference, shared caching, repeat/concurrent requests, abort/stale prevention including delayed in-flight execution, EXIF, PNG/WebP, MIME/signature mismatch, empty/corrupt/SVG/oversized inputs, missing/corrupt model, wrong label order, runtime failures, retry, WebGPU initialization and runtime fallback and inactive model URL denial. Failure injection is isolated test instrumentation around real sessions, not a new model. The existing real-upload regression passes10 category/provider cases. The existing Phase10 demo regression passes. The new demo/production suite passes28 checks, including twelve actual production404 checks. Production `/ai-test` and model assets remain unavailable.

## Safety, coverage and integration findings

Classifier confidence never supplies safety clearance. Unknown category, manual correction, missing declarations, contradictory evidence, unknown conditions, unavailable inference and admin rejection retain independent rule/admin handling. The shared engine suppresses actionable instructions for blocked material. There are25 provisional recipes: textile8,wood7,plastic6,organic4,paper0. Paper has no suitability profile or recipe; its envelope reports unavailable and score remains null. Budget, stock, tools, processing, skill and incomplete economic assumptions retain existing logic.

**Two existing backend gaps were reproduced using pure mocked handlers, without network/database writes:**

1. `AI17-B1`: `convex/ai.ts:analyzeMaterial` authenticates/rate-limits a caller but passes arbitrary listingId to `saveAiResultOnListing`; neither binds that target to the caller's ownership. Backend owner must add listing/photo authorization.
2. `AI17-B2`: `convex/ai.ts:generateUpcycling` returns three rule ideas for a synthetic blocked/rejected listing without a session/safety guard. Its cache and live-model paths also precede a safety check. Backend owner must gate cached/generated recommendations and cache writes using server visibility, safety and admin evidence.

The newer SABER AI actions therefore **do not yet satisfy the full safety/authentication integration requirement**. They are not approved handoff targets for public use. The older `materials` path has independent publication predicates, but it is a separate contract. Do not assume it secures newer `listings` actions. `src/lib/api/real-adapter.ts` currently rejects seller submission as unauthenticated/unavailable; an authenticated seller-to-database roundtrip was not tested or claimed. No Convex schema/business module was edited, as requested.

Existing backend AI mode defaults to live when unset and can call Gemini if an operator configured a key. Phase17 did not invoke that path, add a paid service, inspect secrets or change configuration. Integration must explicitly select an approved no-paid-service path and verify this before connecting UI. Local browser inference itself uses no external AI API.

## Tests and artifact preservation

pnpm test: 80 passed across suites[25, 25, 9, 6, 15]. Python discovery: 46 passed. New TS contract: 9 passed. Business scenarios: 18 passed. Browser:37 passed. Demo/production:28 passed. Existing real upload:10 cases passed. Existing demo:1 regression run passed. Existing standalone parity:32 vectors passed. Final assertion failures:0. Two backend gap probes reproduce unresolved release blockers; they are not proof of backend safety.

Initial browser harness failures were corrected: payload text caused an old broad selector collision, resolved by rendering payload only when disclosure opens; the new script used exact label matching against option text, corrected to normal label lookup. Initial logs are retained. Node `--test` could not discover the compiled node_modules path; directly running its node:test file succeeded. An initial mock harness missed generated API output; compiling the existing generated JS inputs resolved it. No application/backend fixes were hidden in test changes.

`pnpm typecheck`, `pnpm lint` and `pnpm build` results are recorded with logs; final status is captured in completion verification. Live Convex/authenticated persistence and actual Gemini calls were deliberately not run. The old synthetic-ONNX replacement harness is incompatible with the integrity pin and was not weakened or used; current score-policy unit tests, fault injection and existing real-model regression cover this scope.

8290 prior manifest entries checked. 4 prior frozen code entries intentionally changed under Phase17 authorization; original manifests remain intact. These are three AI module sources and the standalone browser parity harness, whose MIME/dependency setup was updated for the hardened preprocessing function. Benchmark images, reference scores and tolerances were not changed. Every other protected research/model/data/report/queue entry is unchanged. See [verification](../experiments/phase17-integration-v1/protection_storage_verification.json). Storage uses the conservative prior-acquisition ledger, not a reset budget. At this report generation: Phase17 growth2,648,010bytes; cumulative additional charge927,739,287bytes against5,000,000,000. Final completion JSON records the post-document measurement.

## Handoff and Phase18 remaining work

Read [architecture](SABER_AI_ARCHITECTURE.md), [API contract](SABER_AI_API_CONTRACT.md), [frontend handoff](SABER_AI_FRONTEND_HANDOFF.md), [backend handoff](SABER_AI_BACKEND_HANDOFF.md) and [release gates](SABER_AI_DEPLOYMENT_READINESS.md). Remaining work: backend owner fixes B1/B2, team implements authenticated adapter and verifies real seller/admin persistence, collects fresh rights-cleared independent human data, resolves licensing, validates paper recipes/profiles and tests more browsers/hardware. No Phase18 implementation was started.
