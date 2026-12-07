# SABER AI: Phase 18 final validation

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

Current loader integrity and `saber-ai-analysis-v1` envelope are Phase17 source additions, retained unchanged in Phase18. No model has been newly promoted. The root AI README now uses SABER and points to this handoff; historical names, directory names, package identifiers and imports remain compatible.

## Functional and browser validation

The current ONNX model is6,157,906bytes with SHA256 `d4541be285bbabbda3e46a31b57f6df5c3e99abadad2a00aaac86e1400244413`. ONNX checker, float32 `images` `[1,3,224,224]`, float32 `output0` `[1,5]`, exact labels organic,paper,plastic,textile,wood and probability interpretation were rechecked. RGB EXIF/224 short-edge bilinear-antialias/half-even center crop/NCHW /255 is unchanged; no extra softmax is applied. All29 historical model assets retain their hashes.

Fresh five-example protected Python/ONNX parity and current browser regression validate compatibility, not accuracy or independent generalization. Browser inference passed37checks in Edge158.0.4370.61, including all five classes, WebGPU, forced WASM, same-model fallback after GPU initialization/runtime failures, single-load caching, repeat/concurrent inference, abort during delayed in-flight execution, stale-result prevention, EXIF, JPEG/PNG/WebP, corrupt/empty/unsupported/MIME-mismatched/oversized images, missing/corrupt assets, wrong label ordering, retry and inactive model URL denial. Failure injection is explicitly synthetic around real sessions.

Local demo/production denial passed28checks. Manual correction preserves original prediction; unknown category permits no invented recipe; condition inference stays unavailable. Paper suitability and upcycling remain unavailable/null/empty. Evidence and economics controls are synthetic and do not save a listing. Twelve built-server denial paths return404. Browser compatibility is established only on this local headless Edge machine; Safari, Firefox, physical mobile devices and total GPU/WASM/process memory remain NOT_TESTED.

Raw confidence remains uncalibrated. A high material score cannot prove that a consumer object is eligible production waste or free of B3/chemical/infectious contamination. The shared rule engine independently handles missing declarations, conflicts, prohibited materials, unknown condition, admin rejection, no economic inputs and unsupported uses. It suppresses actionable blocked-material guidance. The newer backend action fails to enforce those rules, as described below.

## Exact test results

| Final unique suite/check instances | PASS | FAIL |
| --- | ---: | ---: |
| pnpm test | 80 | 0 |
| Python AI unittest | 46 | 0 |
| AI output contract | 9 | 0 |
| Safety/business scenarios | 18 | 0 |
| Browser inference regressions | 37 | 0 |
| Local demo / production denial | 28 | 0 |
| Mock security regressions | 3 | 14 |

Totals: **221 PASS, 14 FAIL, 0 SKIPPED, 2 NOT_TESTED and 1 BLOCKED**. Executed cases: 235; tracked unexecuted items: two RPC scenarios plus one complete authenticated integration chain. These counts describe software checks, not a model-quality sample size. Build, lint, typecheck and compile commands are reported separately and are not added to test totals. Repeated executions, SHA checks,3435 photo references and earlier-phase test counts are not added again.

`pnpm test` passed80 cases across five suites (25,25,9,6,15); six belong to the existing frontend skeleton suite. Python unittest passed46; existing contract tests passed9 with their two fixture outputs redirected into Phase18; business scenarios passed18. `pnpm typecheck`, `pnpm lint` and `pnpm build` passed. The security regression command deliberately exits1 because its acceptance assertions remain red; no known failure was relabeled as a passing expectation. See [test summary](../experiments/phase18-final-validation-v1/test_summary.json) and [command ledger](../experiments/phase18-final-validation-v1/command_results.json).

Initial harness setup had two corrected implementation errors: external src paths needed relative-path handling in the new snapshot script, and the new mock index builder needed an explicit recursive TypeScript type. Neither ran a production mutation or changed source policies. A7 was strengthened to first store the original result and then replace the photograph; only the final result for that case is counted. Prior Phase17 files, metrics and reference data were not overwritten.

## Security findings: evidence levels

Current source still routes caller-supplied listingId from `convex/ai.ts:analyzeMaterial` to `aiInternal.saveAiResultOnListing` without binding the target to the authenticated user's ID. The action authenticates/rate-limits through the actual session resolver, but a quota check does not establish ownership. The save path does not bind analysis to a stored photo/revision and silently ignores missing targets. Duplicate/replay behavior has no idempotency identity.

`convex/ai.ts:generateUpcycling` obtains a listing without a required session/visibility check, returns stale cached recommendations before safety validation, and can generate/write generic ideas for blocked, rejected, pending, expired, withdrawn or out-of-stock listings. The real `evaluateListingSafety` function would return diblokir for the hazardous-checklist fixture; the action does not apply it. A client cannot be allowed to replace that server decision.

**These are current-source and mock-confirmed boundary findings, not authenticated deployment exploits.** The Phase18 test invokes current action/internal/auth/rule implementations with an in-memory database, dummy sessions and denied fetch. It does not replace the target ownership/safety checks with proposed fixes. No real account, token, database row or deployed API was used. The14 failures are acceptance scenarios around the two existing boundary issue families, not14 independently established production vulnerabilities.

| Case | Required behavior / scenario | Current result |
| --- | --- | --- |
| A1 | Authenticated user A attaches a result to their own listing without replacing confirmed category | PASS |
| A2 | Cross-owner AI result mutation must be rejected | FAIL |
| A3 | Invalid session must be rejected by the actual session resolver | PASS |
| A4 | Nonexistent target must produce an explicit rejection | FAIL |
| A5 | RPC rejects forged owner identifiers and derives owner from authenticated session | NOT_TESTED |
| A6 | Replayed result must not bind to an unrelated listing or photograph | FAIL |
| A7 | Image replacement invalidates the previous result | FAIL |
| A8 | Duplicate submission is rejected or idempotent without extra writes or quota consumption | FAIL |
| A9 | Malformed Convex listing ID is rejected at the RPC validator | NOT_TESTED |
| B1 | Blocked material | FAIL |
| B2 | Rejected listing | FAIL |
| B3 | Pending moderation | FAIL |
| B4 | Missing seller declaration | FAIL |
| B5 | Conflicting declaration/checklist with stale favorable safety flag | FAIL |
| B6 | Approved current listing with complete declarations | PASS |
| B7 | Expired listing | FAIL |
| B8 | Withdrawn listing | FAIL |
| B9 | Out-of-stock listing | FAIL |
| B10 | Blocked listing with stale actionable recommendation cache | FAIL |

Actual backend-confirmed findings in this phase:0; deployed backend security scenarios executed:0. A5/A9 are NOT_TESTED because direct `_handler` invocation bypasses Convex RPC argument/ID validation. Their expected rejection must be verified on a suitable authenticated test deployment; no forged owner/ID validation pass is claimed. The [backend remediation tickets](SABER_AI_BACKEND_REMEDIATION.md) specify implementation owners, remediation and acceptance criteria. No backend authorization/schema/business module was edited.

## Authenticated integration status

**BLOCKED.** Environment inspection emitted booleans only: local URL configured=True, anonymous deployment configured=True, listener available=False. `src/lib/api/real-adapter.ts` still throws unauthenticated/unavailable for seller submission. This is not a suitable complete seller-login/photo/submission/database/admin/buyer workflow. No isolated account/listing was created, no production endpoint/data was touched and no authenticated database success is claimed. See [environment readiness](../experiments/phase18-final-validation-v1/environment_readiness.json).

## Handoff, human review, rights and storage

The [final handoff](SABER_AI_FINAL_HANDOFF.md) contains practical review criteria and a separate independent field-validation protocol. The3435-image consolidated queue and all original queues remain intact and unverified; no labels, boxes, expert identities or licensing permissions were fabricated. Paper knowledge-base expansion is future expert-reviewed work only.

Dataset, pretrained-weight and software rights remain distinct. Existing material data includes mixed/unverified and noncommercial source restrictions; Ultralytics-derived weight/export compliance is not cleared. Runtime MIT package evidence alone does not clear photo or model rights. Phase18 carried the protected [license register](DATASET_LICENSE_REPORT.md) and [model registry](SABER_AI_MODEL_REGISTRY.md); it did not obtain new grants or issue legal clearance. Public/commercial release remains BLOCKED.

Final storage and exact changed files are in [completion verification](../experiments/phase18-final-validation-v1/completion_verification.json) and [protection/hygiene ledger](../experiments/phase18-final-validation-v1/protection_hygiene_storage.json). The conservative prior-acquisition baseline is retained; no budget reset, dataset/model duplication or protected deletion occurred. Source/app/backend/previous-phase artifact hashes were checked. New text was checked for high-confidence credential markers; this is not a comprehensive secret audit. No files were staged, committed or pushed.

## Release readiness and remaining owners

| Stage | Status | Scope / blocker |
| --- | --- | --- |
| Local research | PASS | Existing local technical workflow only; no legal clearance, new training or model distribution implied. |
| Authorized internal MVP demonstration | PASS | Same-workstation local advisory demo verified; synthetic evidence, no marketplace persistence or wider distribution approval. |
| Frontend/backend integration | BLOCKED | 14 failing mock acceptance cases across the two handler-boundary issues; real adapter/backend unavailable. |
| Public MVP release | BLOCKED | Authorization, server recommendation policy, licensing, human and independent validation gates unresolved. |
| Commercial deployment | BLOCKED | All public blockers plus unresolved dataset, pretrained-weight and software compliance obligations. |

Frontend owns authenticated evidence collection, correction/request identity and adapter/UI wiring. Backend owns authorization, photo/revision binding, idempotency, visibility/safety guards and real database/admin tests. Domain reviewers own annotations, recipes/paper expansion and field truth. Data/release owners own rights/attribution, independent grouped development/test evidence and explicit future promotion decisions. AI engineering hands off tested local advisory code and reproducible red security regressions; it does not bypass the remaining gates.
