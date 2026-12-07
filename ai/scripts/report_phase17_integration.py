"""Generate Phase 17 handoff documents from recorded verification evidence."""
import json
import re
import statistics
from phase17_integration import AI, ROOT, OUT, read, save
from storage_budget import sha256_file


def log(name):
    data = (OUT / name).read_bytes()
    return data.decode('utf-16' if data.startswith(b'\xff\xfe') else 'utf-8-sig', errors='replace')


def document(name, content):
    (AI / 'docs' / name).write_text(content.strip() + '\n', encoding='utf-8')


def main():
    browser = read(OUT / 'browser_results.json'); demo = read(OUT / 'demo_production_results.json')
    asset = read(OUT / 'onnx_asset_audit.json'); parity = read(OUT / 'fresh_python_onnx_parity.json')
    protection = read(OUT / 'protection_storage_verification.json')
    components = read(AI / 'experiments/phase16-combined-evaluation-v1/component_inventory.json')
    baseline_models = read(AI / 'experiments/phase16-combined-evaluation-v1/model_asset_inventory.json')
    runtime = []
    for file in (AI / 'models/material-classifier-five-v2/browser-assets/ort').glob('*'):
        installed = ROOT / 'node_modules/onnxruntime-web/dist' / file.name
        runtime.append({'file':file.name,'bytes':file.stat().st_size,'sha256':sha256_file(file),
                        'matches_installed_runtime':installed.is_file() and sha256_file(installed)==sha256_file(file)})
    assert runtime and all(r['matches_installed_runtime'] for r in runtime)
    save('runtime_asset_audit.json', runtime)
    timing = []
    for mode, run in browser['modes'].items():
        first = run['samples'][0]; warm = run['samples'][1:]
        timing.append({'mode':mode,'provider':first['result']['provider'],'cold_model_initialization_ms':first['timings']['modelWaitMs'],
            'cold_total_ms':first['timings']['totalMs'], 'warm_n':len(warm),
            'warm_model_run_median_ms':statistics.median(r['result']['inferenceMs'] for r in warm),
            'warm_preprocessing_median_ms':statistics.median(r['timings']['preprocessingMs'] for r in warm),
            'warm_end_to_end_median_ms':statistics.median(r['timings']['totalMs'] for r in warm),
            'js_heap_snapshot':run['memory']})
    save('browser_latency_summary.json', timing)
    suites = [int(n) for n in re.findall(r'\btests (\d+)', log('pnpm-test.log'))]
    python = int(re.search(r'Ran (\d+) tests', log('python-tests.log'))[1])
    contract = int(re.search(r'\btests (\d+)', log('contract-tests.log'))[1])
    scenarios = read(OUT / 'business_scenarios.json')
    full_parity = read(OUT / 'existing_full_browser_parity.json')
    assert all(run['agreement'] == full_parity['images'] for run in full_parity['runs'].values())
    counts = {'pnpm_test':sum(suites), 'pnpm_suites':suites,'python_unittest':python,'new_contract_tests':contract,
        'business_scenarios':scenarios['passed'], 'browser_checks':browser['passed'],'demo_production_checks':demo['passed'],
        'existing_real_upload_cases':10,'existing_demo_regression_runs':1,
        'existing_full_browser_parity_vectors':full_parity['images']*len(full_parity['runs']),
        'final_failed':browser['failed']+demo['failed']+scenarios['failed'],
        'backend_release_gaps_reproduced':2,
        'initial_browser_harness_failures_resolved':2,
        'note':'Counts have different granularity. Backend probes deliberately reproduce two unresolved gaps and are not safety passes.'}
    assert 'OK' in log('python-tests.log') and not counts['final_failed']
    save('test_summary.json', counts)
    table = '\n'.join(f"| {r['provider']} ({r['mode']}) | {r['cold_model_initialization_ms']:.2f} | {r['cold_total_ms']:.2f} | {r['warm_model_run_median_ms']:.2f} | {r['warm_preprocessing_median_ms']:.2f} | {r['warm_end_to_end_median_ms']:.2f} |" for r in timing)
    evidence = '../experiments/phase17-integration-v1/'
    document('PHASE17_AI_INTEGRATION_REPORT.md', f'''# Phase 17: AI integration and handoff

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

V2 SHA-256 `{asset['sha256']}`; {asset['bytes']:,} bytes. ONNX checker passed. Input `images`, float32 `[1,3,224,224]`; output `output0`, float32 `[1,5]` probabilities. Class order organic,paper,plastic,textile,wood. No extra softmax. RGB EXIF,224 short edge, bilinear antialias, half-even center crop, /255; no ImageNet normalization.

Fresh Python-checkpoint/ONNX comparison used five protected examples, one per category. All five top-1 outputs agree; maximum score difference {parity['max_probability_error']:.12g}. Browser comparisons pass for all five under each provider with the predeclared0.01 score tolerance. Five examples verify compatibility, not accuracy/generalization. Existing full353 parity remains historical evidence. No asset was replaced or re-exported. Staged local runtime files match installed ONNX Runtime Web1.31.1 hashes.

The existing standalone browser parity regression also passed on{full_parity['images']} protected references per provider, {full_parity['images']*len(full_parity['runs'])} score-vector comparisons in total. Both WebGPU and WASM agree with original Python/ONNX top1 on every reference; JPEG and same-pixels PNG tensor max error is zero for these selected fixtures. Original thresholds, reference vectors and images were unchanged. Full evidence: [existing browser parity]({evidence}existing_full_browser_parity.json). This is compatibility evidence, not a new accuracy or independence claim.

## Browser measurements

Microsoft Edge {browser['browser']}, headless, local loopback, batch1, current machine, five photos/provider. Automatic mode actually selected WebGPU; forced fallback selected WASM. No flags enabling experimental models were used.

| Provider | Cold model wait ms | Cold total ms | Warm run median ms | Warm preprocessing median ms | Warm total median ms |
| --- | ---: | ---: | ---: | ---: | ---: |
{table}

Cold model wait includes dynamic runtime import, local asset/metadata fetch, SHA verification and session initialization. It excludes page navigation/browser launch. Warm medians use only four subsequent photos/provider. Total includes queue wait and preprocessing; run time excludes preprocessing. These are small local measurements, not device-wide performance guarantees. Raw samples and JS heap snapshots are in [browser results]({evidence}browser_results.json). Heap snapshots exclude GPU buffers, WASM linear memory and total process RSS; no total browser-memory claim is made. Other browsers/mobile hardware remain untested.

The{browser['passed']} browser checks cover real inference, shared caching, repeat/concurrent requests, abort/stale prevention including delayed in-flight execution, EXIF, PNG/WebP, MIME/signature mismatch, empty/corrupt/SVG/oversized inputs, missing/corrupt model, wrong label order, runtime failures, retry, WebGPU initialization and runtime fallback and inactive model URL denial. Failure injection is isolated test instrumentation around real sessions, not a new model. The existing real-upload regression passes10 category/provider cases. The existing Phase10 demo regression passes. The new demo/production suite passes28 checks, including twelve actual production404 checks. Production `/ai-test` and model assets remain unavailable.

## Safety, coverage and integration findings

Classifier confidence never supplies safety clearance. Unknown category, manual correction, missing declarations, contradictory evidence, unknown conditions, unavailable inference and admin rejection retain independent rule/admin handling. The shared engine suppresses actionable instructions for blocked material. There are25 provisional recipes: textile8,wood7,plastic6,organic4,paper0. Paper has no suitability profile or recipe; its envelope reports unavailable and score remains null. Budget, stock, tools, processing, skill and incomplete economic assumptions retain existing logic.

**Two existing backend gaps were reproduced using pure mocked handlers, without network/database writes:**

1. `AI17-B1`: `convex/ai.ts:analyzeMaterial` authenticates/rate-limits a caller but passes arbitrary listingId to `saveAiResultOnListing`; neither binds that target to the caller's ownership. Backend owner must add listing/photo authorization.
2. `AI17-B2`: `convex/ai.ts:generateUpcycling` returns three rule ideas for a synthetic blocked/rejected listing without a session/safety guard. Its cache and live-model paths also precede a safety check. Backend owner must gate cached/generated recommendations and cache writes using server visibility, safety and admin evidence.

The newer SABER AI actions therefore **do not yet satisfy the full safety/authentication integration requirement**. They are not approved handoff targets for public use. The older `materials` path has independent publication predicates, but it is a separate contract. Do not assume it secures newer `listings` actions. `src/lib/api/real-adapter.ts` currently rejects seller submission as unauthenticated/unavailable; an authenticated seller-to-database roundtrip was not tested or claimed. No Convex schema/business module was edited, as requested.

Existing backend AI mode defaults to live when unset and can call Gemini if an operator configured a key. Phase17 did not invoke that path, add a paid service, inspect secrets or change configuration. Integration must explicitly select an approved no-paid-service path and verify this before connecting UI. Local browser inference itself uses no external AI API.

## Tests and artifact preservation

pnpm test: {sum(suites)} passed across suites{str(suites)}. Python discovery: {python} passed. New TS contract: {contract} passed. Business scenarios: {scenarios['passed']} passed. Browser:{browser['passed']} passed. Demo/production:{demo['passed']} passed. Existing real upload:10 cases passed. Existing demo:1 regression run passed. Existing standalone parity:{full_parity['images']*len(full_parity['runs'])} vectors passed. Final assertion failures:0. Two backend gap probes reproduce unresolved release blockers; they are not proof of backend safety.

Initial browser harness failures were corrected: payload text caused an old broad selector collision, resolved by rendering payload only when disclosure opens; the new script used exact label matching against option text, corrected to normal label lookup. Initial logs are retained. Node `--test` could not discover the compiled node_modules path; directly running its node:test file succeeded. An initial mock harness missed generated API output; compiling the existing generated JS inputs resolved it. No application/backend fixes were hidden in test changes.

`pnpm typecheck`, `pnpm lint` and `pnpm build` results are recorded with logs; final status is captured in completion verification. Live Convex/authenticated persistence and actual Gemini calls were deliberately not run. The old synthetic-ONNX replacement harness is incompatible with the integrity pin and was not weakened or used; current score-policy unit tests, fault injection and existing real-model regression cover this scope.

{protection['protected_files_checked']} prior manifest entries checked. {len(protection['authorized_ai_source_changes'])} prior frozen code entries intentionally changed under Phase17 authorization; original manifests remain intact. These are three AI module sources and the standalone browser parity harness, whose MIME/dependency setup was updated for the hardened preprocessing function. Benchmark images, reference scores and tolerances were not changed. Every other protected research/model/data/report/queue entry is unchanged. See [verification]({evidence}protection_storage_verification.json). Storage uses the conservative prior-acquisition ledger, not a reset budget. At this report generation: Phase17 growth{protection['phase17_growth_bytes']:,}bytes; cumulative additional charge{protection['cumulative_additional_charged_bytes']:,}bytes against5,000,000,000. Final completion JSON records the post-document measurement.

## Handoff and Phase18 remaining work

Read [architecture](SABER_AI_ARCHITECTURE.md), [API contract](SABER_AI_API_CONTRACT.md), [frontend handoff](SABER_AI_FRONTEND_HANDOFF.md), [backend handoff](SABER_AI_BACKEND_HANDOFF.md) and [release gates](SABER_AI_DEPLOYMENT_READINESS.md). Remaining work: backend owner fixes B1/B2, team implements authenticated adapter and verifies real seller/admin persistence, collects fresh rights-cleared independent human data, resolves licensing, validates paper recipes/profiles and tests more browsers/hardware. No Phase18 implementation was started.
''')
    document('SABER_AI_ARCHITECTURE.md', '''# SABER AI architecture

Status: local advisory MVP; public integration blocked. Phase17 is the current integration handoff. Existing Phase8/9 business specifications remain the rule definitions; Phase16 experimental decision policy remains inactive.

```text
Browser photo -> analyzeMaterial (browser-only) -> verified V2 ONNX -> WebGPU or same-model WASM
                       -> MaterialAnalysis (advisory raw scores / typed error)
Seller confirmation + attributed reports -> materialFromReports
                       -> safety rules -> use-specific suitability -> provisional recipe filtering/ranking
                       -> explicit batch economics when assumptions exist
                       -> createAiAnalysis versioned advisory envelope
Authenticated backend -> validates ownership, declarations, provenance and current rules -> admin review
```

The last line is a required trust boundary, not a claim of complete deployed wiring. `convex/ai.ts` newer actions have two release-blocking gaps documented in the Phase17 report. The older `convex/materials.ts` and `convex/materialIntelligence.ts` have a separate review/publication contract. Neither client results nor an envelope's publication metadata authorizes persistence/publication.

| Component | Actual path | Responsibility |
| --- | --- | --- |
| Category/model versions | src/lib/materials.ts | UI category names, model class mapping, upload constants |
| Browser entrypoint | src/lib/ai/browser.ts | Browser-only exports; shared index does not import runtime at execution |
| Inference lifecycle | src/lib/ai/material-classifier.ts | Shared promise, verified asset load, serialized queue, same-model provider fallback, abort checks, disposable tensors |
| Metadata/checksum | src/lib/ai/material-model.ts | Source-pinned size/SHA, exact V2 class/tensor contract |
| Pixel processing | src/lib/ai/material-preprocessing.ts | MIME/signature, decoding, EXIF, bounds, RGB resize/crop/NCHW |
| Local asset route | src/app/models/[version]/[...asset]/route.ts | Development and loopback hostname gate, version/file allowlist, no-store, nosniff; unchanged |
| Local demo gate | src/app/ai-test/page.tsx | 404 outside development; unchanged |
| Classification review | src/lib/ai/classification-policy.ts | Existing0.7confidence and0.2margin rules, malformed-score checks; not OOD |
| Reports/orchestration | src/lib/ai/material-intelligence.ts | Seller/reviewer evidence, separate raw prediction, safety/suitability gaps |
| Safety | src/lib/ai/material-safety.ts | Declaration/observation rules; no image-based hazard clearance |
| Condition | src/lib/ai/material-condition.ts | Evidence contracts only; learned visual inference unavailable |
| Suitability | src/lib/ai/material-suitability.ts | Use profiles, score/null, evidence completeness/conflicts |
| Upcycling | src/lib/ai/upcycling/recommendation-engine.ts and knowledge-base.ts | Provisional recipes and deterministic constraints/ranking |
| Economics | src/lib/ai/upcycling/economic-estimator.ts | Nullable range arithmetic and assumption provenance |
| Envelope/adapter | src/lib/ai/analysis-contract.ts | Opt-in versioned envelope and SABER client-result projection |
| Shared exports | src/lib/ai/index.ts | Pure rules/contracts, type-only inference exports |
| Local test controls | src/app/ai-test/material-test.tsx, demo-input.ts, demo-evidence.tsx | Photo inference, synthetic reports, corrections, coverage and payload disclosure |

Model files stay under ignored ai/models and ai/experiments; do not copy into public. Production build has the existing known-model public-directory guard. Production asset routes return404 independently of missing environment variables. No env/client parameter switches to OOD/hazard/condition/calibration. Historical material URLs allowed by the old local route do not change the classifier's pinned V2 selection.

Session caching is in-memory per JS module/tab. Local HTTP assets use no-store; no service-worker, IndexedDB or persistent offline model cache was added. One failed request does not poison the inference queue. Cancellation drops an aborted request's result; it does not preempt an in-flight GPU/WASM kernel or shared model download. A caller must maintain its own selection/request identity before applying UI state.
''')
    client = read(OUT/'example_client_onnx.json')
    document('SABER_AI_API_CONTRACT.md', '''# SABER AI API contract

Version: `saber-ai-analysis-v1`. Implemented opt-in TypeScript envelope, not a new HTTP endpoint or Convex schema. Existing `MaterialAnalysis`, `MaterialIntelligenceResult`, recommendation and economics fields remain unchanged. Full executable synthetic fixture: [example_analysis.json](../experiments/phase17-integration-v1/example_analysis.json). Its IDs, seller/reviewer records and prices are synthetic; no human verification is implied.

## Functions and compatibility

```ts
// Browser-only; abort rejects with AbortError. Ordinary failure returns status:error.
analyzeMaterial(file: File, onModelReady: () => void, signal: AbortSignal,
  onTimings?: (t: {modelWaitMs: number; preprocessingMs: number; totalMs: number}) => void
): Promise<MaterialAnalysis>

// Shared pure orchestration. Types are exported by @/lib/ai.
createAiAnalysis(input: {analysisId: string; materialInput: UpcyclingInput;
  intendedUse?: string; classification?: MaterialAnalysis}): AiAnalysis
toClientOnnxAnalysis(analysis: MaterialAnalysis) // exact SABER validator field projection
```

`analysisId` is a caller-assigned nonempty correlation ID, not proof of identity. Use a real unique ID in integration. Envelope construction may throw TypeError for malformed evidence/quantity/inputs. It does not run image inference, load an experimental model, authenticate provenance or save anything. `classifyMaterial(file,onModelReady?)` remains the lower-level rejecting browser API; use `analyzeMaterial` for typed errors and cancellation.

| Envelope field | Meaning/source |
| --- | --- |
| analysisId / aiSchemaVersion | Correlation and schema version |
| modelVersion | Original prediction version or configured V2 when not requested |
| modelAvailability | not_requested; unavailable for model_unavailable; not_established for other errors; available for successful inference |
| activation | Local-development policy for material; experimental models inactive. This is advisory metadata, not an activation switch or attestation. |
| predictionStatus | completed / needs_review / error / not_requested |
| predictedCategory / rawModelConfidence | Original advisory model result; null when absent/error. Confidence is uncalibrated. |
| sellerConfirmedCategory / categoryEvidence | Separately confirmed category and attributable source; unknown remains explicit. Source may be seller or reviewer and must be authenticated server-side. |
| conditionEvidence | Unavailable visual model; explicit observations and seller/human_review/model provenance. Model observations do not become authoritative rule evidence. |
| coverage | Category-level suitability/upcycling availability. Available does not promise that a chosen use, stock or buyer request is supported. Paper/unknown are unavailable. |
| reviewActions | Mandatory admin review plus category review, missing/conflicting fields or stop_processing for blocked material |
| legacy | Unmodified MaterialIntelligenceResult including classification, confirmedCategory, sellerCorrected, safety, optional suitability, missingInformation, conflicts and rule versions |
| upcycling | Existing RecommendationResult with nullable per-use scores, eligibility, rankings, processing restrictions, assumptions and nullable economics |
| limitations / publication | Explicit interpretation limits; autoPublish:false and adminReviewRequired:true on every result |

Safety statuses: no_known_policy_trigger / needs_review / blocked. The first is not a safety certificate. Suitability statuses: suitable_candidate / needs_review / not_recommended_for_intended_use / insufficient_information / blocked. Suitability is null without an intended use, and score remains null when unsupported or evidence is insufficient. Recommendation mode ordinary does not authorize publication. Blocked evidence yields no actionable recipes.

## Existing backend projection

The newer SABER action uses `clientOnnxAnalysis` from `convex/lib/validators.ts`. Do not send the envelope as that argument. Use `toClientOnnxAnalysis`; it strips the error `code` field that SABER's validator does not accept. The older `materials.analysis` contract accepts that error code and expects original `MaterialAnalysis`, not the SABER projection. Do not silently interchange these two schemas.

Actual generated synthetic success payload:

```json
''' + json.dumps(client,indent=2) + '''
```

Actual error projection:

```json
{"modelVersion":"material-classifier-five-v2","status":"error","analyzedAt":1796605200000}
```

The local original error still includes `code:invalid_image|model_unavailable|inference_failed`. Timing diagnostics use the callback and are not appended to the existing persistence object. SABER category mapping: organic=organik,textile=kain,wood=kayu,paper=kardus,plastic=plastik; unknown material becomes manual review, not a forced category. Raw model class order is organic,paper,plastic,textile,wood; display order differs.

`convex/ai.ts:analyzeMaterial` additionally requires sessionToken and accepts listingId/photoIds/photoUrls/sellerTitle/sellerDescription/sellerHintCategory. Its result is `{aiStatus,result,remainingQuota}` with Indonesian classifier fields, not AiAnalysis. This action is release-blocked by authorization gaps; the adapter is a preparation utility, not approval to invoke it publicly. No Convex persistence field for the new envelope or schema version was added.

## Recommendation and economic semantics

Recipe filtering checks confirmed category/subtype, unit-compatible minimum quantity, explicit recipe stock evidence, disqualifying condition evidence, tools, excluded processes, skill, available time and the full budget range. Only eligible recipes receive processing steps and rank. Eligible rank combines60% suitability,10 stock points,10/(1+tool count), up to10 skill points and up to10 budget-headroom points. Equal scores use stable recipe-ID order; conditional recipes have null rank. The current provisional knowledge base is not expert-validated.

Economic cost sums material, additional materials, processing, packaging and labor ranges. Revenue multiplies saleable yield by per-unit selling price at corresponding range bounds. Gross-surplus bounds are revenue.min-cost.max and revenue.max-cost.min. Margin bounds are100*(1-cost.max/revenue.min) and100*(1-cost.min/revenue.max), only when revenue.min>0. Missing cost/yield/price leaves dependent outputs null. Each supplied range requires finite nonnegative ordered bounds and attributable user/provisional or sourced basis; sourced entries require a reference. Piece yield must use safe integers. These are deterministic assumptions for one batch, not verified prices, profit or forecasts.
''')
    document('SABER_AI_FRONTEND_HANDOFF.md', '''# SABER AI frontend handoff

Use existing `@/lib/ai/browser` for image inference and `@/lib/ai` for shared rules and opt-in envelope. Keep all experimental models inactive. Production inference settings are unchanged. The public UI and authenticated backend adapter remain blocked; use `/ai-test` on local development for demonstrations.

```ts
import { analyzeMaterial } from "@/lib/ai/browser";
import { createAiAnalysis } from "@/lib/ai";

const controller = new AbortController();
const classification = await analyzeMaterial(file, () => setState("running"), controller.signal);
const payload = createAiAnalysis({ analysisId: crypto.randomUUID(), materialInput,
  intendedUse, classification });
```

The snippet assumes real structured materialInput, selected intendedUse and a state setter; it does not save a listing. Build materialInput from actual seller-confirmed category and attributed reports using `materialFromReports`. Preserve seller answers if inference fails. Never copy demo's negative risk answers, synthetic reviewer identity, stock evidence or prices into a real form.

State flow: idle; loading verified model; running pixels/inference; completed or needs_review; error with manual entry. Do not interpret completed as supported-object or safe-material approval. Current V2 forces all images into five classes; it cannot reliably reject shoes, electronics or mixed-object photos. Offer explicit unknown/outside-scope selection and manual category confirmation. Corrected category must remain separate from original scores; never overwrite original prediction history. Confidence is raw, uncalibrated, and must carry that label.

Maintain AbortController and selection/request identity. Abort old request on replacement/unmount; catch AbortError without an error banner. Before setting state, confirm signal is not aborted and request still belongs to current photo. An in-flight kernel/download may continue. Existing `/ai-test` disables photo replacement while running; shared API cancellation/concurrency tests exercise rapid replacement independently. Seller upload's existing real-model correction regression passes.

The loader shares one initialization promise/tab, serializes inference, disposes tensors, releases failed GPU sessions and retries failed initialization. Its only provider fallback is WebGPU to WASM using the same verified V2. Missing model, metadata mismatch or failed runtime must not enable another model. HTTP assets are no-store; no persistent offline cache exists. Restrict to JPEG/PNG/WebP up to5MiB,24MP and8192px per side. Corrupt/signature-mismatched/nonopaque files require a replacement. Limits after decoding do not guarantee low peak memory.

Display safety status/reasons and evidence gaps independently of confidence. Missing/conflicting declarations require review; declared prohibited materials stop actionable guidance. Condition model is unavailable. Show the provenance of seller/reviewer observations and explicit unknown/not_observable states. Paper category has no suitability profile or upcycling recipe; show unavailable with no numeric score or invented recipe.

For other categories, render recommendation eligibility and required tools/process/stock/skill/budget evidence. Show steps only for eligible recommendations. Economics are batch assumption ranges, not verified market prices/profit. Missing prices/yield remain null. A known category with no supported requested use is not a valid score.

Existing demo supports photo upload, raw scores, manual correction, synthetic condition/risk declarations, review reasons, use-specific fit, provisional recommendations, synthetic cost ranges and expandable payload. Paper scenario and payload disclosure were added; no main UI redesign. Mobile390px and desktop1280px checked with no overflow; screenshots live in the Phase17 experiment. The payload mounts only while disclosure is open to avoid unnecessary rendering and interference with existing text selectors.

Frontend team still owns authenticated report collection, original/confirmed category persistence, request correlation, adapter integration and reviewer UI. Real adapter seller methods currently return unauthenticated/unavailable; do not mask this with synthetic success. See backend handoff before connecting newer SABER AI actions. No seller-to-database success is claimed.
''')
    document('SABER_AI_BACKEND_HANDOFF.md', '''# SABER AI backend handoff

**Release blocked by two existing handler gaps.** No Convex schema, business logic, environment activation or another team's application module was changed in Phase17. Evidence: [mock boundary probes](../experiments/phase17-integration-v1/backend_boundary_probes.json). Probes call registered handlers with in-memory fixtures and AI_MODE=off only in the isolated Node process; no deployment/environment/database writes occur.

## Required fixes owned by backend team

1. `AI17-B1`, high: `ai.analyzeMaterial` authenticates and checks quota but does not verify target listing ownership. Returned userId is not bound to args.listingId; `aiInternal.saveAiResultOnListing` accepts that ID without an owner check. Authorize listing/photo ownership and allowed role before processing or writing; prevent cross-owner AI result/flag mutation. Quota15/hour is not authorization.
2. `AI17-B2`, high: `ai.generateUpcycling` has no session/visibility/safety gate before returning cache or generating/writing recommendations. A blocked/rejected synthetic listing yields three rule ideas. Enforce server current listing/declaration/condition/admin safety before cached, rule or live output, and before cache writes. Blocked results must suppress actionable guidance. Apply equivalent gates to consultation branches, including special kardus handling, before assuming five-category business safety.

The older `materials` review contract has independent `listingGuard`, `policyActive` and `canPublish` predicates with attributable reports. It does not automatically protect the newer `listings`/`ai` contract. Keep both contract families explicit until backend chooses a migration path. `convex/ai.ts` defaults missing AI_MODE to live and invokes Gemini when a key exists; this is existing behavior, not a Phase17 addition. No paid/API path was called. Team must choose an approved disabled/no-paid path during integration and separately test configuration; Phase17 did not change production settings.

## Input and persistence requirements

Client predictions, confidence, schemaVersion, activation, reviewActions, rule outputs and reviewer IDs are untrusted. Revalidate supported model version, exact score set/class mapping, distribution, finite values, top-score consistency, timestamps, allowed fields and typed error states. Recompute server classification/safety policy from authoritative stored declarations. Never accept a client field that sets approval, moderation actor, approved policy version, safety exemption or ownership.

`toClientOnnxAnalysis` projects the fields accepted by newer SABER validator. Success includes modelVersion,status,analyzedAt,predictedCategory,confidence,scores,provider,inferenceMs. Error projection omits code, as required by that validator. Older `materials.analysis` expects original MaterialAnalysis and error code; do not interchange them. New AiAnalysis is an opt-in advisory wrapper, not a schema migration. Do not pass it wholesale into Convex validators.

Required future persistence: server-generated/bound analysis ID, schema/model/policy versions, image identity/hash where appropriate, immutable original suggestion, seller-confirmed category/correction, attributed declarations/condition reports, trusted admin review actor/time/reason, missing/conflicting evidence and null/unavailable assessments. Existing schemas do not persist every new envelope field. Plan migration with backend owner; Phase17 adds none.

Require authenticated session and ownership for seller changes, authorized admin identity for review, valid transitions and fresh server policy evaluation for publication. Seller category correction cannot approve. Missing relevant declaration/history, unknown category, conflicts, expired organic freshness evidence and admin rejection must retain their independent gates. A visual classifier cannot verify absence of B3, chemical/infectious contamination or suitability for consumption/structure.

Use shared `assessMaterialSafety`, `assessMaterialSuitability`, `assessMaterialIntelligence` and `recommendUpcycling` only with attributable validated inputs. Existing shared engine blocks actionable recipes for prohibited/rejected materials; the newer action bypasses that protection and must be fixed. It must not synthesize negative chemical-treatment/history declarations from category defaults. Paper profile/recipe remains unavailable in shared engine despite separate generic kardus backend ideas. That backend shortcut is not validated suitability coverage.

Validate stock quantity/units, tools, process exclusions, skill, time and complete budget range. Economic estimates need explicit per-batch costs/yield/price sources; do not manufacture missing prices or treat listing price as total batch cost without a documented conversion. Preserve assumptions and unknown values.

## Verification still needed

Backend owner must add authorization/adversarial handler tests, guarded cached/live/rule recommendation tests and real authenticated seller/admin-to-database scenarios on an isolated deployment. Test cross-owner listing/photo IDs, unauthenticated calls, rejected/blocked listings, old cached guidance, reviewer spoofing, replayed results, unknown/model-error scores and missing/conflicting evidence. Do not enable live inference or publication as a side effect of these tests. Phase17 ran no authenticated Convex roundtrip and made no deployment changes. Frontend real adapter currently rejects seller submission; wiring remains team work.
''')
    modelrows = '\n'.join(f"| {c['component']} | {c['version']} | {c['selection']} | {c['activation']} |" for c in components)
    document('SABER_AI_MODEL_REGISTRY.md', f'''# SABER AI model registry

Phase17 retains Phase16 selections. RETAIN_ACTIVE refers to existing local development/rules only, never new production activation. Experimental models cannot be selected through browser parameters or provider fallback. Do not copy model files into public. Existing production URL and local-development checks remain unchanged.

The table preserves inherited Phase16 selection wording. Phase17 adds loader integrity checks and the local envelope demo described in architecture; it adds no production wiring or experimental activation.

| Component | Version | Selection | Activation |
| --- | --- | --- | --- |
{modelrows}

## Current browser classifier

Asset `ai/models/material-classifier-five-v2/browser-assets/best.onnx` matches `export/best.onnx`.
SHA256 `{asset['sha256']}`; {asset['bytes']:,}bytes. Checkpoint `ai/experiments/material-classifier-five-v2-finetune/train/weights/best.pt`, inherited selected checksum `4781ddac3428d65751156eab2648ff012441b00fd0d4b4b0a892c0b151c952f3`. Five-class fine-tune initializes from `material-classifier-five-v1-final` checkpoint per original training_config; no new training.

Input/output, preprocessing and probabilities are specified in the [contract](SABER_AI_API_CONTRACT.md) and [asset audit](../experiments/phase17-integration-v1/onnx_asset_audit.json). Modelmetadata is not allowed to change the class order or input size. Source pins bytes/hash independently of downloaded metadata. Browser outputs are already probabilities; no second softmax is applied.

Historical models and last/interrupted weights are preserved; all29 existing PT/ONNX assets retain original hashes except no model exception is allowed. See original [Phase16 full asset inventory](../experiments/phase16-combined-evaluation-v1/model_asset_inventory.json) and Phase17 protection verification. The logical component list includes deterministic engines without weights and calibration without a fitted model.

## Rights and distribution

ONNX Runtime Web installed1.31.1 package declares MIT. Its staged runtime files match installed distribution hashes; preserve upstream notices and third-party notices when redistribution is approved. [Microsoft package metadata](https://github.com/microsoft/onnxruntime/blob/main/js/web/package.json) and [runtime browser documentation](https://onnxruntime.ai/docs/get-started/with-javascript/web.html) were checked as primary sources on2026-12-07.

Ultralytics' published policy covers its trained models and exported formats under AGPL-3.0 or an appropriate Enterprise alternative. A model exported to ONNX does not itself clear inherited licensing. Project-specific compliance, pretrained-weight lineage and distribution obligations remain unresolved; no purchased/alternative license was verified. See [Ultralytics licensing](https://www.ultralytics.com/license). This records vendor guidance, not a project legal clearance.

Current V2 training data remains mixed/unverified: RealWaste noncommercial restrictions plus unverified legacy archive/web sources. Model weights, framework/runtime license and photo rights are separate gates. The [dataset license register](DATASET_LICENSE_REPORT.md) retains per-source evidence and caveats: RecyBat/OpenImages/HAZMAT13/SorTex/fruit metadata grants, TACO Flickr gaps, FWNet mixed workshop/web rights and legacy material/safety/condition holds. A dataset-card grant is not human confirmation of physical independence or every image's rights. TorchVision/ImageNet lineage belongs to inactive condition models and remains separately unresolved.

Local research/internal MVP testing is the retained scope, not proof that every source grants all uses. Public demonstrations require photo, model and software distribution rights and validated claims. Commercial release remains blocked pending documented compliance/permissions or appropriate replacement and separate validation. No new asset is published here.
''')
    document('SABER_AI_DEPLOYMENT_READINESS.md', '''# SABER AI deployment readiness

Decision: retain existing local advisory demonstration. **Public demonstration and commercial integration are blocked.** Browser compatibility success does not imply model validity, safety certification, authorization or commercial rights.

| Gate | Status | Evidence / owner |
| --- | --- | --- |
| Local V2 ONNX integrity and provider parity | PASS in measured scope | Source pin, ONNX checker, fresh five-image parity, Edge WebGPU/WASM |
| Conservative shared rules and nullable coverage | PASS in measured scope | Existing rule suites,18 business scenarios,9 new contract tests; no model safety clearance |
| Local AI demonstration | PASS | Existing demo regression and28 demo/production checks; synthetic reports, no persistence |
| Production AI asset/demo denial | PASS in measured scope | Twelve built-server404 paths; missing NODE_ENV activation cannot enable production inference |
| Newer SABER AI listing ownership | BLOCKED | AI17-B1; backend owner must bind target/photo to authenticated caller |
| Newer SABER blocked-material recommendations | BLOCKED | AI17-B2; guard cache/rule/live paths before actionable output |
| Authenticated UI-to-database/admin roundtrip | NOT VERIFIED | Real adapter returns unauthenticated/unavailable; no deployment changes or real writes |
| Paid-service-independent backend path | NOT VERIFIED | Existing backend AI_MODE defaults live if unset; Gemini key path not invoked or modified |
| Paper suitability and upcycling | UNAVAILABLE | No shared suitability profile or recipe; null/empty outputs retained |
| Unsupported/mixed object detection | UNAVAILABLE for active model | Five-class model forces top1; manual unknown/correction and admin review required |
| OOD, hazard, condition, calibration/policy promotion | BLOCKED | Phase12–16 evidence insufficient; all inactive |
| Independent field evaluation/calibration | BLOCKED | No fresh eligible development or source/capture-independent evaluation set |
| Human/expert validation | PENDING |3435 unique pending photos; no completed human/expert labels fabricated |
| Public/commercial licensing | BLOCKED | Mixed/unverified/N-C training data; pretrained/export obligations unresolved |
| Device/browser breadth and peak memory | LIMITED | One local headless Edge; no Safari/Firefox/mobile hardware, GPU/WASM/process-memory proof |

Human work: follow [AI_HUMAN_VALIDATION_PLAN.md](AI_HUMAN_VALIDATION_PLAN.md). Review categories/production status, unsupported scope, physical-object/capture grouping, hazard boxes and condition ambiguity independently; record real annotator/expert identities and adjudication. Keep protected old failures/tests locked. Acquire fresh rights-cleared representative development and untouched source-held-out tests before calibration, model selection or promotion. Phase17 did not acquire new data or train anything.

Phase18 preparation only: backend owner resolves two handler gaps with adversarial tests; frontend/backend implement authenticated evidence and adapter; subject experts validate recipes including paper if added; team resolves rights/notices and obtains independent evaluation. Only after those gates can an explicit new promotion/deployment decision be considered. No Phase18 implementation or production setting change is authorized by this report.
''')
    save('report_generation.json', {'required_documents':[
         'PHASE17_AI_INTEGRATION_REPORT.md','SABER_AI_ARCHITECTURE.md','SABER_AI_API_CONTRACT.md',
         'SABER_AI_FRONTEND_HANDOFF.md','SABER_AI_BACKEND_HANDOFF.md','SABER_AI_MODEL_REGISTRY.md','SABER_AI_DEPLOYMENT_READINESS.md'],
         'components':len(components),'prior_model_inventory_type':type(baseline_models).__name__,
         'date':'2026-12-07','public_integration_ready':False})


if __name__ == '__main__':
    main()
