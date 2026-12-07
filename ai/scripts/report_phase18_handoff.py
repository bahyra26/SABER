"""Generate the final SABER handoff without turning failed security checks green."""
import json
import re
from pathlib import Path

from phase18_validation import AI, ROOT, OUT, REQUIRED_DOCS, read, save, verify


def log(name):
    return (OUT/name).read_text(encoding='utf-8',errors='replace')


def doc(name, text):
    (AI/'docs'/name).write_text(text.strip()+'\n',encoding='utf-8')


def main():
    commands=read(OUT/'command_results.json')
    security=read(OUT/'security_regressions.json')
    browser=read(OUT/'browser_results.json')
    demo=read(OUT/'demo_production_results.json')
    business=read(OUT/'business_scenarios.json')
    environment=read(OUT/'environment_readiness.json')
    assets=read(OUT/'onnx_asset_audit.json')
    prior=read(AI/'experiments/phase17-integration-v1/completion_verification.json')
    node_suites=[int(n) for n in re.findall(r'\btests (\d+)',log('pnpm-test.log'))]
    python=int(re.search(r'Ran (\d+) tests',log('python-tests.log'))[1])
    contract=int(re.search(r'\btests (\d+)',log('contract-tests.log'))[1])
    assert 'OK' in log('python-tests.log')
    for row in commands:
        assert row['exit_code']==(1 if row['name']=='security-regressions' else 0), row
    groups=[{'name':'pnpm test','pass':sum(node_suites),'fail':0}, {'name':'Python AI unittest','pass':python,'fail':0},
        {'name':'AI output contract','pass':contract,'fail':0}, {'name':'Safety/business scenarios','pass':business['passed'],'fail':business['failed']},
        {'name':'Browser inference regressions','pass':browser['passed'],'fail':browser['failed']},
        {'name':'Local demo / production denial','pass':demo['passed'],'fail':demo['failed']},
        {'name':'Mock security regressions','pass':security['counts']['PASS'],'fail':security['counts']['FAIL']}]
    totals={'PASS':sum(r['pass'] for r in groups),'FAIL':sum(r['fail'] for r in groups),'SKIPPED':0,
        'NOT_TESTED':security['counts']['NOT_TESTED'],'BLOCKED':1}
    save('test_summary.json',{'groups':groups,'totals':totals,'executed_unique_cases':totals['PASS']+totals['FAIL'],
        'counting_rule':'Count each final case/suite instance once. Re-runs replace earlier results. Compile/lint/typecheck/build and per-file SHA checks are separate command/invariant evidence, not extra tests.',
        'backend_rpc_or_database_tests_executed':0,'protected_photo_count_is_not_a_test_count':3435})
    observed=browser['modes']['automatic']['samples'][1]['result']
    save('example_observed_material_analysis.json',observed)
    gate_rows=[('Local research','PASS','Existing local technical workflow only; no legal clearance, new training or model distribution implied.'),
        ('Authorized internal MVP demonstration','PASS','Same-workstation local advisory demo verified; synthetic evidence, no marketplace persistence or wider distribution approval.'),
        ('Frontend/backend integration','BLOCKED','14 failing mock acceptance cases across the two handler-boundary issues; real adapter/backend unavailable.'),
        ('Public MVP release','BLOCKED','Authorization, server recommendation policy, licensing, human and independent validation gates unresolved.'),
        ('Commercial deployment','BLOCKED','All public blockers plus unresolved dataset, pretrained-weight and software compliance obligations.')]
    save('release_readiness.json',{'stages':[{'stage':a,'status':b,'scope':c} for a,b,c in gate_rows],
        'statuses':{'AI_ENGINEERING_COMPLETE':'PASS','LOCAL_DEMO_VERIFIED':'PASS','BACKEND_INTEGRATION_BLOCKED':'BLOCKED',
                    'HUMAN_VALIDATION_PENDING':'BLOCKED','PUBLIC_RELEASE_BLOCKED':'BLOCKED'},
        'engineering_complete_scope':'Existing local AI module validation and handoff complete. Backend security remediation, deployment and independent model validation are not complete.'})
    table='\n'.join(f"| {r['name']} | {r['pass']} | {r['fail']} |" for r in groups)
    security_table='\n'.join(f"| {r['id']} | {r['name']} | {r['status']} |" for r in security['cases'])
    stages='\n'.join(f'| {a} | {b} | {c} |' for a,b,c in gate_rows)
    components=read(AI/'experiments/phase16-combined-evaluation-v1/component_inventory.json')
    inventory='\n'.join(f"| {r['component']} | {r['version']} | {r['selection']} | {r['activation']} |" for r in components)
    plastics=read(AI/'experiments/phase15-material-robustness-v1/six_plastic_failure_analysis.json')
    plastic_ids=', '.join('`'+r['image_id']+'`' for r in plastics)
    e='../experiments/phase18-final-validation-v1/'
    doc('PHASE18_FINAL_VALIDATION_REPORT.md',f'''# SABER AI: Phase 18 final validation

Project: SABER (Sisa Bermanfaat). Date: 2026-12-07, Asia/Jakarta. **AI engineering validation and handoff are complete within the existing local advisory scope. Public/backend integration remains blocked.** No training, experimental activation, dataset download, ONNX export, backend/app implementation change, public deployment, production configuration change, deletion, commit or push occurred.

## Final status

| Status label | Assessment | Exact scope |
| --- | --- | --- |
| AI_ENGINEERING_COMPLETE | PASS | Existing local AI module, regression preparation and engineering handoff; does not include backend remediation or independently validated model quality |
| LOCAL_DEMO_VERIFIED | PASS | Current real classifier and synthetic evidence controls on local Edge |
| BACKEND_INTEGRATION_BLOCKED | BLOCKED | Two existing boundary issues with14 failing mock acceptance cases; real adapter and listener unavailable |
| HUMAN_VALIDATION_PENDING | BLOCKED |3435 unique photos remain unverified; no human results invented |
| PUBLIC_RELEASE_BLOCKED | BLOCKED | Backend, rights, human and independent evaluation gates remain unresolved |

## Actual component inventory and frozen selection

The [final handoff](SABER_AI_FINAL_HANDOFF.md) records exact paths, contracts and team responsibilities. The [Phase17 registry](SABER_AI_MODEL_REGISTRY.md) and current source were cross-checked. Material V2 remains the sole local browser classifier; OOD, battery/hazard, condition, calibration and experimental decision policies remain inactive. The fifteen inherited selection entries below do not constitute new activation approvals.

| Component | Version | Selection | Current retained scope |
| --- | --- | --- | --- |
{inventory}

Current loader integrity and `saber-ai-analysis-v1` envelope are Phase17 source additions, retained unchanged in Phase18. No model has been newly promoted. The root AI README now uses SABER and points to this handoff; historical names, directory names, package identifiers and imports remain compatible.

## Functional and browser validation

The current ONNX model is{assets['bytes']:,}bytes with SHA256 `{assets['sha256']}`. ONNX checker, float32 `images` `[1,3,224,224]`, float32 `output0` `[1,5]`, exact labels organic,paper,plastic,textile,wood and probability interpretation were rechecked. RGB EXIF/224 short-edge bilinear-antialias/half-even center crop/NCHW /255 is unchanged; no extra softmax is applied. All29 historical model assets retain their hashes.

Fresh five-example protected Python/ONNX parity and current browser regression validate compatibility, not accuracy or independent generalization. Browser inference passed{browser['passed']}checks in Edge{browser['browser']}, including all five classes, WebGPU, forced WASM, same-model fallback after GPU initialization/runtime failures, single-load caching, repeat/concurrent inference, abort during delayed in-flight execution, stale-result prevention, EXIF, JPEG/PNG/WebP, corrupt/empty/unsupported/MIME-mismatched/oversized images, missing/corrupt assets, wrong label ordering, retry and inactive model URL denial. Failure injection is explicitly synthetic around real sessions.

Local demo/production denial passed{demo['passed']}checks. Manual correction preserves original prediction; unknown category permits no invented recipe; condition inference stays unavailable. Paper suitability and upcycling remain unavailable/null/empty. Evidence and economics controls are synthetic and do not save a listing. Twelve built-server denial paths return404. Browser compatibility is established only on this local headless Edge machine; Safari, Firefox, physical mobile devices and total GPU/WASM/process memory remain NOT_TESTED.

Raw confidence remains uncalibrated. A high material score cannot prove that a consumer object is eligible production waste or free of B3/chemical/infectious contamination. The shared rule engine independently handles missing declarations, conflicts, prohibited materials, unknown condition, admin rejection, no economic inputs and unsupported uses. It suppresses actionable blocked-material guidance. The newer backend action fails to enforce those rules, as described below.

## Exact test results

| Final unique suite/check instances | PASS | FAIL |
| --- | ---: | ---: |
{table}

Totals: **{totals['PASS']} PASS, {totals['FAIL']} FAIL, 0 SKIPPED, {totals['NOT_TESTED']} NOT_TESTED and 1 BLOCKED**. Executed cases: {totals['PASS']+totals['FAIL']}; tracked unexecuted items: two RPC scenarios plus one complete authenticated integration chain. These counts describe software checks, not a model-quality sample size. Build, lint, typecheck and compile commands are reported separately and are not added to test totals. Repeated executions, SHA checks,3435 photo references and earlier-phase test counts are not added again.

`pnpm test` passed80 cases across five suites (25,25,9,6,15); six belong to the existing frontend skeleton suite. Python unittest passed46; existing contract tests passed9 with their two fixture outputs redirected into Phase18; business scenarios passed18. `pnpm typecheck`, `pnpm lint` and `pnpm build` passed. The security regression command deliberately exits1 because its acceptance assertions remain red; no known failure was relabeled as a passing expectation. See [test summary]({e}test_summary.json) and [command ledger]({e}command_results.json).

Initial harness setup had two corrected implementation errors: external src paths needed relative-path handling in the new snapshot script, and the new mock index builder needed an explicit recursive TypeScript type. Neither ran a production mutation or changed source policies. A7 was strengthened to first store the original result and then replace the photograph; only the final result for that case is counted. Prior Phase17 files, metrics and reference data were not overwritten.

## Security findings: evidence levels

Current source still routes caller-supplied listingId from `convex/ai.ts:analyzeMaterial` to `aiInternal.saveAiResultOnListing` without binding the target to the authenticated user's ID. The action authenticates/rate-limits through the actual session resolver, but a quota check does not establish ownership. The save path does not bind analysis to a stored photo/revision and silently ignores missing targets. Duplicate/replay behavior has no idempotency identity.

`convex/ai.ts:generateUpcycling` obtains a listing without a required session/visibility check, returns stale cached recommendations before safety validation, and can generate/write generic ideas for blocked, rejected, pending, expired, withdrawn or out-of-stock listings. The real `evaluateListingSafety` function would return diblokir for the hazardous-checklist fixture; the action does not apply it. A client cannot be allowed to replace that server decision.

**These are current-source and mock-confirmed boundary findings, not authenticated deployment exploits.** The Phase18 test invokes current action/internal/auth/rule implementations with an in-memory database, dummy sessions and denied fetch. It does not replace the target ownership/safety checks with proposed fixes. No real account, token, database row or deployed API was used. The14 failures are acceptance scenarios around the two existing boundary issue families, not14 independently established production vulnerabilities.

| Case | Required behavior / scenario | Current result |
| --- | --- | --- |
{security_table}

Actual backend-confirmed findings in this phase:0; deployed backend security scenarios executed:0. A5/A9 are NOT_TESTED because direct `_handler` invocation bypasses Convex RPC argument/ID validation. Their expected rejection must be verified on a suitable authenticated test deployment; no forged owner/ID validation pass is claimed. The [backend remediation tickets](SABER_AI_BACKEND_REMEDIATION.md) specify implementation owners, remediation and acceptance criteria. No backend authorization/schema/business module was edited.

## Authenticated integration status

**BLOCKED.** Environment inspection emitted booleans only: local URL configured={environment['convex_loopback']}, anonymous deployment configured={environment['anonymous_local_deployment']}, listener available={environment['convex_listener_available']}. `src/lib/api/real-adapter.ts` still throws unauthenticated/unavailable for seller submission. This is not a suitable complete seller-login/photo/submission/database/admin/buyer workflow. No isolated account/listing was created, no production endpoint/data was touched and no authenticated database success is claimed. See [environment readiness]({e}environment_readiness.json).

## Handoff, human review, rights and storage

The [final handoff](SABER_AI_FINAL_HANDOFF.md) contains practical review criteria and a separate independent field-validation protocol. The3435-image consolidated queue and all original queues remain intact and unverified; no labels, boxes, expert identities or licensing permissions were fabricated. Paper knowledge-base expansion is future expert-reviewed work only.

Dataset, pretrained-weight and software rights remain distinct. Existing material data includes mixed/unverified and noncommercial source restrictions; Ultralytics-derived weight/export compliance is not cleared. Runtime MIT package evidence alone does not clear photo or model rights. Phase18 carried the protected [license register](DATASET_LICENSE_REPORT.md) and [model registry](SABER_AI_MODEL_REGISTRY.md); it did not obtain new grants or issue legal clearance. Public/commercial release remains BLOCKED.

Final storage and exact changed files are in [completion verification]({e}completion_verification.json) and [protection/hygiene ledger]({e}protection_hygiene_storage.json). The conservative prior-acquisition baseline is retained; no budget reset, dataset/model duplication or protected deletion occurred. Source/app/backend/previous-phase artifact hashes were checked. New text was checked for high-confidence credential markers; this is not a comprehensive secret audit. No files were staged, committed or pushed.

## Release readiness and remaining owners

| Stage | Status | Scope / blocker |
| --- | --- | --- |
{stages}

Frontend owns authenticated evidence collection, correction/request identity and adapter/UI wiring. Backend owns authorization, photo/revision binding, idempotency, visibility/safety guards and real database/admin tests. Domain reviewers own annotations, recipes/paper expansion and field truth. Data/release owners own rights/attribution, independent grouped development/test evidence and explicit future promotion decisions. AI engineering hands off tested local advisory code and reproducible red security regressions; it does not bypass the remaining gates.
''')
    doc('SABER_AI_FINAL_HANDOFF.md',f'''# SABER AI final engineering handoff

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
import {{ analyzeMaterial }} from "@/lib/ai/browser";
import {{ createAiAnalysis, toClientOnnxAnalysis, materialFromReports }} from "@/lib/ai";

// AbortError rejects; normal inference failures return a typed MaterialAnalysis error.
const prediction = await analyzeMaterial(file, onModelReady, signal, onTimings);
const payload = createAiAnalysis({{ analysisId, materialInput, intendedUse, classification: prediction }});
const clientOnnxAnalysis = toClientOnnxAnalysis(prediction);
```

Inputs are a real file, callbacks/signal, a caller correlation ID and validated structured UpcyclingInput. This example does not authenticate or save a listing. Shared `@/lib/ai` imports no ONNX runtime at execution; only the browser entrypoint runs images. Exact types/function signatures are in [SABER_AI_API_CONTRACT.md](SABER_AI_API_CONTRACT.md).

Actual generated examples: [current observed image result]({e}example_observed_material_analysis.json), [full versioned envelope]({e}example_analysis.json), [SABER wire projection]({e}example_client_onnx.json). The first is observed real model output on a protected reference photo. The latter two are actual function outputs on an explicitly synthetic fixture, not real seller/reviewer records or verified economic outcomes. No hand-written favorable result or human identity was invented.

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

Locked plastic IDs: {plastic_ids}. Open their original paths from the Phase15 analysis or consolidated references. They remain regression cases, never new calibration development. Current V2 classified these as plastic; the research OOD model produced the six deferrals and stays inactive.

**Review existing photographs of hazards only. Do not ask users to handle, open, move, clean or stage hazardous waste to obtain photos.** Appropriate qualified partners may supply already authorized imagery under their existing safe procedures. Images cannot establish absence of B3, infectious or invisible chemical contamination.

## Separate independent field-validation protocol

Plan new, rights-cleared ordinary production-lot photography from independent MSMEs; no collection happened in Phase18. Define the target population and subgroup error/review requirements before labels or scores are inspected. Include all five categories, hard valid plastics and safe existing unsupported/mixed-object imagery, with unknown/ambiguous cases retained explicitly. Do not manufacture dangerous material to fill a bucket.

Record producer, source, physical object/batch, capture session, device/environment and related-image identifiers. Check exact/near duplicates and suspected same-object families before splitting. Allocate entire related producer/lot/session families to development or untouched source-held-out test; no family may cross splits. Freeze the protocol, versions, hashes and operating thresholds before opening test outcomes. A separate fresh development set may support future calibration only after rights/labels/grouping pass; current protected evaluations and known failures never tune thresholds.

Use blind independent reviewers and adjudication. Determine sample sizes from predeclared tolerances, subgroup precision and confidence intervals rather than promising an arbitrary accuracy percentage. Report per-category/source subgroup denominators, acceptance/deferral, unknown false acceptance, supported review, selective category error, failed/unavailable analyses and missingness. Report latency/provider/device separately. For any later detector, report image/object recall and localization against reviewed boxes on unseen sources; do not reuse current battery failure photos as fresh validation.

Keep training, calibration development, regression and untouched field-test roles explicit. Report ambiguous exclusions and rights failures without silently dropping difficult photos. Promotion requires predefined criteria, documented human review, independent evidence and release-owner approval. This document is a protocol and pending work, not completed validation.
''')
    doc('SABER_AI_BACKEND_REMEDIATION.md',f'''# SABER AI backend remediation tickets

Status: OPEN, release blocking. Owner: backend team. AI engineering supplies source evidence and executable red regressions; no backend authorization/schema/business logic was changed. Current results:3 PASS,14 FAIL,2 NOT_TESTED in mock/RPC preparation. No authenticated deployment exploit or real database test is claimed.

## SABER-AI-18-A: bind AI writes to authenticated owner, listing and photo revision

Source: `convex/ai.ts:analyzeMaterial` around line275; `convex/aiInternal.ts:resolveUserAndRateLimit`, `getStorageUrls` and `saveAiResultOnListing`. Lower-trust input is a caller's listingId/photo inputs/client prediction; affected resource is a listing that may belong to another seller. Authentication returns a user ID but the save path does not bind it to the target. Quota15/hour is not authorization. Missing targets silently succeed; replay, old-photo results and duplicate submissions lack a server-bound association/idempotency key.

Backend implementation responsibilities:

1. Derive actor from the authenticated server session and verify role, target listing existence, owner and allowed listing state before processing. Reject unauthorized or missing targets consistently without disclosing another owner's private record.
2. Validate every storage/photo reference against the owned listing and current photo revision. Bind a server-issued analysis/request identity to that actor, listing and photo snapshot/revision; verify again atomically before writing. Arbitrary URLs or a client-provided owner/hash alone must not establish ownership or association.
3. Preserve immutable original prediction/version/scores separately from seller correction and trusted reviewer evidence. Client predictions remain advisory and may be forged even when a request is correctly associated; binding does not attest that browser inference truly ran. Recompute safety server-side and preserve admin gates.
4. Reject stale/replayed results for unrelated/replaced photos. Implement explicit idempotency semantics for duplicate request IDs: same authorized request has one logical write/quota effect, changed target/content conflicts are rejected. Address concurrency and retries in transactions.
5. Choose required persistence changes with schema owner as a separate authorized change. Phase18 added none. Do not create fake analysis/photo/owner fields only in a test to claim the live API already supports them.

Acceptance: A1 own listing succeeds and preserves manual category/raw prediction; A2 cross-owner write rejected with no target write; A3 invalid session rejected; A4 nonexistent target explicitly rejected; A5 forged owner field rejected at actual RPC while owner is derived server-side; A6 unrelated listing/photo replay rejected; A7 replacement invalidates prior result; A8 duplicate rejected or idempotent without extra write/quota effect; A9 malformed Convex ID rejected by deployed RPC validation. A5/A9 currently require actual authenticated RPC tests. Add owned/unowned photo and concurrent-update tests during remediation.

## SABER-AI-18-B: guard recommendations before cache, generation and persistence

Source: `convex/ai.ts:generateUpcycling` around line416, `consultUpcycling` including kardus branch, and `aiInternal.getListingForAi` / `saveUpcyclingCache`. Anonymous callers can request a listing's generated/cached ideas without a public visibility/safety gate. A stored favorable flag is not authoritative: the existing policy recomputes diblokir for the conflicting checklist fixture, but the action does not invoke that guard before guidance.

Backend implementation responsibilities:

1. Establish one current server visibility/authorization predicate. Public recommendations require the actual marketplace's approved/current `terbit`, positive stock and nonexpired policy; rejected, pending, withdrawn, expired and out-of-stock listings must not expose public actionable guidance. If private seller previews are supported, require ownership and return an explicitly restricted review result rather than public instructions.
2. Recompute safety from authoritative declarations, checklist, condition and admin evidence. Missing/conflicting evidence requires review. Blocked material receives no actionable recipe or process. Client flags, confidence, corrections and stored stale clear flags cannot relax the gate.
3. Apply the guard before returning an existing cache and before all rule/live-model/consultation paths, including special paper/kardus handling. Tie cache validity to listing/photo/evidence/policy revisions and invalidate on rejection, safety changes, expiration or stock changes. Recheck before cache persistence to handle concurrent changes.
4. Do not synthesize favorable chemical-treatment/history declarations from category defaults. Generic kardus ideas are not reviewed suitability coverage. Keep unsupported shared paper profile/recipe unavailable until separately approved.
5. Keep no-paid-service mode explicit for local testing. Existing AI_MODE defaults live and uses Gemini when a key is configured; do not call it or alter production configuration as part of this remediation test.

Acceptance: B1 blocked, B2 rejected, B3 pending, B4 missing declarations, B5 contradictory checklist/stale clear flag, B7 expired, B8 withdrawn, B9 out-of-stock and B10 blocked with old cache deny public actionable guidance and forbidden cache writes. B6 approved/current/complete inputs may return only policy-eligible provisional recommendations. Verify anonymous and unauthorized users, stale caches, force refresh, all provider branches and client override attempts against real backend policy.

## Regression commands and evidence

```powershell
node node_modules/typescript/bin/tsc --strict --skipLibCheck --target ES2023 --module commonjs --esModuleInterop --allowJs --outDir node_modules/.cache/phase18-security convex/_generated/api.js convex/_generated/server.js ai/scripts/test_phase18_security.ts
node node_modules/.cache/phase18-security/ai/scripts/test_phase18_security.js
```

Current expected command exit is1 because14 acceptance cases fail. After the real fixes, these acceptance expectations must pass; do not invert assertions or change failed cases into successful "gap detected" tests. Handler fixtures exercise current actual auth/rule/internal code with an in-memory DB; they bypass Convex RPC validators and do not prove deployment security. Use [case ledger]({e}security_regressions.json) and [Phase18 validation report](PHASE18_FINAL_VALIDATION_REPORT.md).

After implementing fixes, backend owner must run actual isolated seller/admin/buyer authentication, upload, photo association, persistence, revision/replay/concurrency, moderation, visibility and unauthorized recommendation scenarios. Record exact deployment/account ownership, source hashes, policy versions and sanitized results; do not touch production records, publish artifacts or enable production activation. The current backend listener is unavailable and the real frontend submission adapter is unimplemented, so the complete authenticated chain is BLOCKED.
''')
    doc('SABER_AI_RELEASE_CHECKLIST.md',f'''# SABER AI release checklist

Phase18 assessment: local technical workflow only. PASS never implies independent field validation, absence of hazards or legal permission to distribute data/weights. Criteria and future approval are separate from this completed engineering handoff.

| Stage | Status | Scope / blocker |
| --- | --- | --- |
{stages}

| Gate | Local evidence | Integration/public/commercial assessment |
| --- | --- | --- |
| AI functionality | PASS within existing five-class advisory scope | BLOCKED for unsupported scope detection and independently validated production quality |
| Model integrity | PASS: pinned V2 hash/shape/class order;29 model hashes preserved | PASS for artifact identity only; no model promotion |
| Browser compatibility | PASS: local Edge WebGPU and WASM | NOT_TESTED: Safari/Firefox/physical mobile/total memory; no universal compatibility claim |
| Dataset licensing | NOT_TESTED for blanket retention/use permission; existing registry retained | BLOCKED: mixed/unverified and noncommercial material sources |
| Pretrained weight licensing | NOT_TESTED for project-specific clearance | BLOCKED: derivative weights/export obligations unresolved |
| Software licensing | PASS for installed runtime MIT metadata evidence only | BLOCKED until applicable framework/project obligations and notices are reviewed |
| Authentication | PASS for invalid-session mock rejection only | BLOCKED: suitable listener and frontend adapter missing; real authentication NOT_TESTED |
| Listing ownership and binding | FAIL: mock cross-owner/replay/stale/duplicate cases | BLOCKED pending ticket A and authenticated RPC evidence |
| Server-side safety enforcement | PASS in shared pure rule tests; FAIL in newer recommendation action | BLOCKED pending ticket B; client output cannot clear safety |
| Moderation | Existing pure/mocked rules tested; real persistence NOT_TESTED | BLOCKED pending current policy/admin/buyer end-to-end validation |
| Recommendation authorization | FAIL for unsafe/nonpublic/stale-cache mock cases | BLOCKED; B6 favorable case is not blanket approval |
| Independent field validation | NOT_TESTED; no eligible fresh field cohort | BLOCKED for promotion/public quality claims |
| Human review | BLOCKED:3435 unique photos still pending | BLOCKED; no actual human/expert completion fabricated |

Production model/demo endpoints remain404. No experimental model may become active by public URL, client override, missing environment value or error fallback. Keep Phase12 OOD, Phase13 battery, earlier hazard/condition, unvalidated calibration and experimental decision policy inactive. No retraining, dataset download, export, deployment or activation was performed in Phase18.

To close release gates: backend resolves A/B with red regressions and actual authenticated tests; frontend wires approved adapter and preserves evidence; domain reviewers complete real annotations/recipe review; data owners establish rights and independent source/physical-group validation; release owner records a new explicit approval. Do not bypass gates with a demo badge, high confidence, favorable mock flag or old internal accuracy.

The existing legacy `materials` and newer SABER `listings` contracts are distinct. A successful old pure publication test does not secure the newer AI actions. The complete seller-login-to-authorized-buyer chain remains BLOCKED, not PASS.
''')
    doc('SABER_AI_KNOWN_LIMITATIONS.md',f'''# SABER AI known limitations and future work

## Current limitations

- V2 recognizes five broad materials only. Paper/cardboard share one output. It cannot verify polymer composition, laminated packaging, production-waste eligibility or all unknown/mixed/finished objects. High confidence can be wrong and is not calibrated correctness probability.
- Image recognition cannot prove absence of B3, infectious or invisible chemical contamination. Safety depends on authoritative declarations, observations and admin policy. Suitability is a provisional use-specific business score, never a safety/food/feed/structural certificate.
- OOD remains experimental/inactive; six nominally valid plastics were deferred by that research model. Battery detector failed external generalization; condition heads and organic deterioration research lack suitable independent ground truth. No new calibration or experimental policy is promoted.
- Shared paper suitability/upcycling coverage is absent. Explicit unavailable/null/empty is correct behavior. Generic newer-backend kardus ideas do not supply a reviewed shared profile or validated processing/economic evidence.
-25 existing recipes are provisional. Tools, processes, stock, skill, quantity/unit, time and budget constraints matter. Only eligible outputs have actionable steps. Missing prices/yield leave estimates null; ranges are assumptions for one batch, not verified market prices/profit.
- Two newer backend issue families remain unresolved, with14 failing mock acceptance cases. Owner/photo/revision/idempotency binding and cache/rule/live recommendation authorization require backend work. Direct handlers bypass RPC validation; forged-owner/malformed-ID RPC cases are NOT_TESTED.
- Local backend listener is not running and real adapter submission throws unauthenticated/unavailable. No real seller/admin/buyer-to-database roundtrip or deployed exploit is verified.
- Browser validation covers one local headless Edge machine. WebGPU/WASM success is not Safari/Firefox/mobile validation. Cached initialization is per module/tab; assets use no-store. Abort discards stale results but cannot terminate kernels or shared downloads. Image dimension bounds are checked after decoding and do not guarantee small peak memory.
- Mixed/unverified/noncommercial training-image rights and pretrained/export/software obligations block distribution/commercial readiness. Runtime MIT metadata alone does not clear these rights.
-3435 unique processed-SHA review photos are pending. Exact-hash dedup is not proof of physical-object independence. Related fruit/bunch/capture leakage, source-label ambiguity and lack of genuine independent MSME field evidence remain.

## Evidence scope

Phase18 test totals count final unique case instances, not retries, old-phase results, image references or individual SHA checks. Security FAIL means required current behavior was absent in a mock, not a separately established production exploit. Actual backend-confirmed findings/tests:0. Missing RPC/environment/device evidence remains NOT_TESTED or BLOCKED. Historical internal model metrics are not new field accuracy.

## Future backlog by owner

| Owner | Required work | Gate before claiming success |
| --- | --- | --- |
| Backend | Owner/photo/revision binding, replay/stale/idempotency, visibility/safety/cache guards, actual RPC/admin/buyer tests | Tickets A/B pass plus isolated authenticated persistence evidence |
| Frontend | Approved real adapter, attributable declarations/corrections, request identity and error/review/unavailable states | Complete authenticated chain; preserve raw prediction and provenance |
| Human/domain reviewers | Blind category/scope, plastic failures, battery boxes, fruit identities, condition ambiguity and recipe review | Real reviewer/adjudicator/expert records and quality acceptance |
| Paper knowledge-base reviewers | Define use profiles/recipes, constraints, processes/tools/stock and economic assumptions | Separate expert review/approval; no invented score/recipe to fill coverage |
| Data/research | Rights-cleared ordinary MSME captures, physical/source grouping, fresh development and untouched field test | Independent reviewed rights/labels/groups before any new fitting/promotion |
| Release/legal owners | Data/pretrained/export/software compliance, notices, deployment policy and explicit approval | All mandatory public/commercial gates closed |

No future model training, collection, paper expansion or backend fix was started here. The [final handoff](SABER_AI_FINAL_HANDOFF.md) includes the practical reviewer guide and separate field protocol. Users must not handle hazardous waste to obtain photographs.
''')
    doc('SABER_AI_QUICKSTART.md',fr'''# SABER AI local quickstart

Use the existing provisioned repository, Node.js, pinned pnpm12.11.2, installed node_modules and `ai/.venv`. Phase18 installed/upgraded no dependencies and downloaded no data. If approved local assets/dependencies are absent, obtain the authorized team provisioning first; do not substitute another model, export new weights or copy files into public.

## Local model and runtime assets

Existing directory `ai/models/material-classifier-five-v2/browser-assets/` must contain `best.onnx`, `labels.json`, `model_metadata.json`, and matching `ort/ort-wasm-simd-threaded.asyncify.mjs` and `.wasm`. The model is{assets['bytes']:,}bytes, SHA256 `{assets['sha256']}`. Export/reference metadata remains in `ai/models/material-classifier-five-v2/export/`; selected Python checkpoint is `ai/experiments/material-classifier-five-v2-finetune/train/weights/best.pt`. These remain ignored local artifacts and are not public-release assets.

Do not reorder labels: organic,paper,plastic,textile,wood. Browser loader independently pins model bytes/hash and checks metadata. Different/corrupt assets yield model_unavailable; they do not enable another candidate. ONNX output is already probabilities, so do not add softmax.

## Environment and demo

The existing `.env.local` contains `NEXT_PUBLIC_CONVEX_URL`; never paste/commit its secret values. The application provider requires that public URL to be configured. Use the team's approved local configuration, not a production target for testing. Browser AI demo can run independently of authenticated persistence; the complete marketplace chain still needs an implemented adapter and suitable running backend. Phase18 found the configured local backend listener unavailable and changed no configuration.

```powershell
pnpm dev
```

Open `http://127.0.0.1:3000/ai-test`. Upload an ordinary JPEG/PNG/WebP up to5MiB,24MP and8192px per side. Run Classification, inspect raw uncalibrated scores, change Confirmed category, adjust synthetic condition/risk inputs and expand Complete AI result payload. Choose paper to see explicit unavailable suitability/recipe coverage. Synthetic costs/yield are demonstration assumptions. Nothing on this test page saves a marketplace listing or verifies real human evidence.

Development inference is local browser WebGPU or same-model WASM. Production `/ai-test` and model routes return404. OOD/hazard/condition/calibration/experimental policy stay inactive. Do not publicly deploy the demo or publish model assets to bypass these gates.

Optional backend variables, owned by backend team: `AI_MODE` (explicit no-paid mode for an isolated test deployment), `GEMINI_API_KEY` (not required for browser inference), `GEMINI_MODEL`. Existing backend default mode is live if unset and can call Gemini if a key exists; this path was not invoked. Do not enable it for this handoff. Older publication policy variables `SISAJADI_ACTIVE_SAFETY_POLICY` and `SISAJADI_MODERATOR_TOKEN_IDS` belong to a separate legacy workflow and must not be changed to make tests pass. No production settings were changed.

## Checks and expected current result

```powershell
pnpm test
pnpm typecheck
pnpm lint
pnpm build
.\ai\.venv\Scripts\python.exe -m unittest discover -s ai/scripts -p 'test_*.py'
```

The [backend remediation](SABER_AI_BACKEND_REMEDIATION.md) gives the executable red security suite. It currently exits1 with14 failing acceptance cases,3 passes and2 RPC cases not tested; this is a release blocker. Do not invert it into a green "gap reproduced" check. The Phase18 runner `ai/scripts/run_phase18_checks.py` records each command independently and preserves failed status. Browser wrapper `ai/scripts/validate_phase18_browser.py inference` reuses current checks while routing artifacts into Phase18. Demo scope also expects a locally built server on port3018. Run such servers only on loopback and stop temporary verification servers afterward.

Do not rerun older scripts with default output paths that overwrite protected Phase17 experiment files. Phase18 wrappers redirect their output to `ai/experiments/phase18-final-validation-v1/`. Before a future independent refresh, use a new evidence run directory and preserve this completed handoff; never reset the conservative acquisition/storage ledger or reuse protected evaluation images for training/tuning.

Entrypoints/types/examples: [API contract](SABER_AI_API_CONTRACT.md) and [final handoff](SABER_AI_FINAL_HANDOFF.md). Team work and release status: [remediation](SABER_AI_BACKEND_REMEDIATION.md), [checklist](SABER_AI_RELEASE_CHECKLIST.md), [limitations](SABER_AI_KNOWN_LIMITATIONS.md). No authenticated seller-to-database success or public/commercial readiness is implied by a local demo.
''')
    save('handoff_document_manifest.json',{'required_documents':REQUIRED_DOCS,'date':'2026-12-07',
        'all_project_facing_new_titles':'SABER','historical_names_and_imports_preserved':True})


if __name__=='__main__':
    main()
