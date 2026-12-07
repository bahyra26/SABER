# SABER AI local merge and validation report

Project: SABER (Sisa Bermanfaat). Date: 2026-12-07, Asia/Jakarta.

**Actual integration completed locally on dev-ai. No push, PR creation, merge into main, deployment or model activation occurred. Push/PR readiness remains BLOCKED by the unchanged security acceptance failures.** The current user request authorized the local commits and integration; it conditioned pushing on passing integration checks.

## Commit and recovery record

| Item | Ref / commit |
| --- | --- |
| Original dev-ai and origin/dev-ai | `563ed768d766c85739e280fda81230eb453ea01f` |
| AI handoff commit, 84 files | `f60f767313841003a806321498516365b601f904` |
| Recovery branch | `backup/dev-ai-pre-main-2026-12-07` |
| Recovery branch target | `f60f767313841003a806321498516365b601f904` |
| Main fetched and integrated | `1a43627bbfe88fae47011971cd20ae8a4bb3128c` |
| Local merge commit, two parents | `dbfc8e6e4f6818f5e88d6a66113e866435205896` |
| First parent | `f60f767313841003a806321498516365b601f904` |
| Second parent | `1a43627bbfe88fae47011971cd20ae8a4bb3128c` |
| Local main, unchanged | `88400588989676ab0c0b0da16f38064596034d03` |

AI commit: `feat(ai): finalize SABER AI MVP and integration handoff`.
Merge commit: `merge: integrate latest main into dev-ai preserving backend and AI tests`.
This report is a subsequent documentation-only commit. Its final hash is available through `git log -3 --oneline`.

Executed `git fetch origin`. At audit time dev-ai matched origin/dev-ai; local main was four commits behind origin/main. dev-ai and origin/main diverged by 9 and 3 commits before the new handoff commit. No reset, clean, force push, destructive checkout, stash, duplicate dataset copy, or history rewrite was used.

## Approved AI staging and asset handling

Reviewed all 83 proposed UTF-8 files against the previous handoff allowlist, candidate hashes, Python syntax, source diffs, and bounded credential markers. All preexisting candidate hashes matched that inspection before the explicit preparation edits. Every dirty path was classified. The 33 cleanup records were retained locally.

Committed exactly the 83 proposed files plus `ai/.gitignore`: 84 files. Added only `/cleanup/` to that ignore file. The previous handoff report now identifies its earlier pending-approval statements as historical and records the new integration authorization. Three Markdown trailing-space diagnostics across two inherited acquisition/license reports were removed before the initial commit; content and license conclusions remain intact.

No raw dataset, checkpoint, ONNX/WASM binary, experiment output, environment file, cache, credential, or unrelated dirty team file was staged in the AI commit. The new integration evidence is ignored under `ai/experiments/git-integration-2026-12-07/`. All local datasets and experimental assets remain in place. Recalculated all 29 PT/ONNX hashes against the inherited model registry: no mismatch.

Runtime asset availability remains as documented in the [Git handoff](SABER_AI_GIT_HANDOFF_REPORT.md) and [quickstart](SABER_AI_QUICKSTART.md). V2 ONNX, labels, metadata and ORT files remain local; no approved redistribution route exists. A fresh clone requires separately authorized provisioning. Existing development inference works on this provisioned workstation; production model and demo routes remain denied. No new export, training, candidate selection or model activation occurred.

## Actual conflict resolution

Git reported exactly one content conflict: `tests/saber-backend.test.ts`.

The conflicting dev-ai block added AI classification imports, evidence helpers and regression tests. Main expanded the security import for `constantTimeEqualHex`, `generateOtpCode` and `sha256Hex`, and added an OTP regression. Resolution combined the security imports and preserved the AI helper/tests. All remaining auto-merged content was retained.

- dev-ai version: 15 named tests.
- main version: 9 named tests.
- merged version: 16 named tests, with no duplicate test names.
- All test names from both parents remain present. No failing assertion was removed, inverted or weakened.
- The separate Phase 18 ownership, analysis/photo binding, replay/idempotency and blocked-listing recommendation acceptance tests remain unchanged in `ai/scripts/test_phase18_security.ts` and were executed against the integrated handlers.

The merged backend test retains five-class mapping, ONNX persistence, uncertainty abstention, B3 declarations, admin approval reasons, password hashing, category/TTL/shipping/state-machine checks, and the OTP check from main. These are unit/mocked-handler checks; they do not establish deployed ownership/photo binding protection.

All 138 other paths imported from main were checked against the origin/main Git blobs and match byte-for-byte. Incoming auth, email, schema, HTTP, seed, maintenance, security, generated API, Bruno documentation and skills were not manually edited. New AGENTS instructions were read after integration. No backend implementation was changed to mask security failures.

No unresolved conflicts or conflict markers remain. Package manifest and lockfile were unchanged by the merge; installed dependencies compiled and built successfully, so no dependency installation was necessary.

## Integration test results

All results below were produced against the integrated source, not copied from Phase 18. Reruns were not added to counts. Compile, typecheck, lint, build, asset hashes and file inventories are separate checks, not additional test cases.

| Suite / check instances | PASS | FAIL |
| --- | ---: | ---: |
| pnpm test (includes backend regressions and OTP) | 81 | 0 |
| Python AI unittest | 46 | 0 |
| AI output contract | 9 | 0 |
| Business/safety scenarios | 18 | 0 |
| Browser inference: WebGPU, WASM, failure and abort paths | 37 | 0 |
| Local demo and production denial | 28 | 0 |
| Mocked backend security acceptance | 3 | 14 |
| Total executed case/check instances | 222 | 14 |

**236 executed instances; 2 RPC cases NOT_TESTED; 1 authenticated-chain BLOCKED item; 0 SKIPPED.** The passing count increases from Phase 18's 221 to 222 because main contributes one OTP test. pnpm test increased from 80 to 81. All other case totals and all security case statuses exactly match the Phase 18 baseline.

Additional commands passed: strict AI TypeScript compilation, `pnpm typecheck`, `pnpm lint`, `pnpm build`. Every QA runner command returned 0 except the security acceptance process, which correctly returned 1. No green wrapper replaced that failure.

Browser: headless Edge 158.0.4370.61. Automatic mode obtained a WebGPU adapter; forced WASM and same-model fallback were exercised. The existing 37-check suite verified real model inference, fresh five-image Python/ONNX comparisons, assets/class order, missing/corrupt assets, initialization/runtime failure, concurrency, cancellation and inactive model routes. These comparisons are regression evidence, not independent field accuracy validation.

The 28 local demo/production checks verified the five material selections, explicit unavailable paper suitability/upcycling, synthetic payload/economics, blocked/conflicting evidence behavior, responsive payload display and 12 production 404 endpoints. This safe local demo behavior does not fix the distinct backend recommendation action failure. A temporary loopback production server on port 3018 was stopped after testing. The original development server on port 3000 was left running.

New functional regressions detected in executed suites: **0**. Untested authenticated backend behavior remains unresolved; this is not proof that every integration path works.

The merge diff's whitespace check reports 21 trailing-space diagnostics in the two incoming Bruno environment templates. These are inherited blank variable placeholders from origin/main, not failures introduced by the conflict resolution. They were left untouched to preserve teammate content. The AI preparation diff passed its staged whitespace check; the final report diff is checked separately. No claim that the entire imported diff passes `git diff --check`.

## Security and integration gate

The security suite again reports **3 PASS, 14 FAIL, 2 NOT_TESTED**, with exactly the same case IDs and statuses as Phase 18. It invokes actual integrated actions/internal/auth/policy handlers against a dummy in-memory database, with process-local `AI_MODE=off` and denied fetch. No real identities, paid API calls or deployed database writes occurred. These are two issue families, not 14 confirmed production vulnerabilities.

Remaining failures:

1. Listing ownership and result binding: cross-owner attachment, missing listing behavior, result replay, stale photo/revision and duplicate-write/idempotency acceptance checks remain red. Add server-side actor/owner and owned-photo validation, request/result association and atomic revision rechecks. Correct binding does not attest client-generated confidence.
2. Recommendation authorization: blocked, rejected, pending, expired, withdrawn, out-of-stock, incomplete/conflicting declarations and stale-cache scenarios still allow actionable backend recommendations. Authorize visibility, recompute policy and invalidate/recheck caches before guidance and writes.

The real session resolver rejects invalid sessions in the mocked suite. That limited success does not establish full seller authorization. Ownership and binding cannot be reported as enforced on the failed paths.

Actual authenticated RPC/database tests: **0**. The configured backend is loopback and its listener was unavailable during the readiness probe. The real seller adapter remains incomplete. Real RPC malformed-ID/forged-field validation and the full authenticated seller/admin/buyer chain remain untested/blocked. Incoming email/auth work does not clear these separate gates.

Unchanged release blockers:

- `SABER-AI-18-A`: listing ownership, analysis/photo/revision binding and idempotency.
- `SABER-AI-18-B`: blocked/nonpublic listing recommendation authorization and stale cache handling.
- Authenticated database integration and real adapter completion.
- Independent human validation: 3,435 unique review photos remain unverified; no new labels or field accuracy claims.
- Dataset/model/pretrained lineage, licensing compliance and distribution permission. Mixed/unverified and noncommercial sources remain held. Private GitHub status and ONNX conversion provide no clearance.
- Activation restrictions: OOD, battery/hazard, condition, calibration and experimental combined policy remain inactive; V2 stays local-development only.

See [backend remediation](SABER_AI_BACKEND_REMEDIATION.md), [known limitations](SABER_AI_KNOWN_LIMITATIONS.md), [model registry](SABER_AI_MODEL_REGISTRY.md) and [release checklist](SABER_AI_RELEASE_CHECKLIST.md).

## Working tree, remote and next step

At completion the branch remains dev-ai with the AI commit, local merge and this documentation commit. Index and tracked working tree are clean after the documentation commit. Local datasets, model binaries, evidence and cleanup records remain ignored and present. No merge operation remains pending. Local main and both remote branch tips were not changed by this work; only fetch metadata was refreshed. dev-ai is ahead of origin/dev-ai locally.

**Ready for automatic push / PR creation: NO. Ready to merge into main: NO.** Conflict resolution and local functional integration are complete, but the required security gate remains red. No push or PR creation was attempted. The GitHub CLI is available/authenticated; the reason for withholding PR creation is the failed gate, not missing tooling. Final approval to merge main has not been given and would not itself fix these issues.

The next authorized engineering task would be backend remediation and authenticated integration validation under separately agreed scope. After those gates pass, re-fetch origin, review any new changes, rerun affected checks, and only then proceed with a normal dev-ai push and reviewed PR. Do not force-push or bypass assertions.

## Prepared PR text, not submitted

Title: `Integrate SABER local AI handoff with latest backend authentication changes`

Base: `main`; head: `dev-ai`.

```markdown
This branch integrates SABER's local AI handoff with main's email/authentication work. It pins V2 ONNX integrity/class order, validates image content, exposes the advisory AI envelope, and includes local paper/cardboard behavior with explicit unavailable recipe coverage. V2 remains local-development only; experimental models remain inactive.

Resolved the backend test conflict by combining main's security imports and OTP regression with dev-ai's classification, persistence, uncertainty and safety tests. No assertions were dropped. Incoming main files were preserved; restricted model/data artifacts remain local and require separately authorized provisioning on a fresh clone.

Integrated validation: 222 passing checks, 14 failing mocked backend security acceptance cases, 2 RPC cases not tested, 1 blocked authenticated chain. pnpm test (81), Python (46), contract (9), business (18), browser inference (37), demo/production (28), and 3 positive security cases passed. Typecheck, lint and build passed. No new regression was detected in those executed suites.

Do not merge for release: ownership/result-photo binding, blocked-listing recommendation authorization and real authenticated database integration remain unresolved. Human validation, dataset/model licensing and distribution clearance also remain pending. This branch is not approval for public deployment or model activation.
```

These future commands are withheld until the failed gate is resolved and the current remote state is reviewed:

```powershell
git push origin HEAD:refs/heads/dev-ai
gh pr create --base main --head dev-ai --title 'Integrate SABER local AI handoff with latest backend authentication changes' --body-file <reviewed-pr-body-file>
```

The body-file argument is a future placeholder; no PR body was sent. Main merge remains subject to the user's final approval.

## Evidence and exact file inventories

Ignored local evidence: `ai/experiments/git-integration-2026-12-07/` contains the initial candidate SHA/size review, exact staged list, recovery record, command ledger/logs, fresh browser/demo/security results, backend readiness booleans and final asset/import-preservation verification. Phase 17/18 fixture writes were redirected into this new directory. Existing evaluation artifacts were not reused as output destinations.

The QA wrappers are local test orchestration only. They preserve the actual assertions and security exit code. Reproduction commands are recorded verbatim in `command_results.json`; source tests remain committed. No new research phase was started.

### Exact files in the AI handoff commit (84)

- `ai/.gitignore`
- `ai/README.md`
- `ai/docs/AI_DECISION_POLICY.md`
- `ai/docs/AI_HUMAN_VALIDATION_PLAN.md`
- `ai/docs/AI_MODEL_SELECTION_MATRIX.md`
- `ai/docs/AI_WORKSPACE_CLEANUP_REPORT.md`
- `ai/docs/COMPACT_DATASET_ACQUISITION_REPORT.md`
- `ai/docs/DATASET_LICENSE_REPORT.md`
- `ai/docs/DATASET_TRAINING_READINESS_REPORT.md`
- `ai/docs/PHASE12_OOD_SCREENING_REPORT.md`
- `ai/docs/PHASE131_HAZARD_RECOVERY_REPORT.md`
- `ai/docs/PHASE13_HAZARD_SCREENING_REPORT.md`
- `ai/docs/PHASE14_MATERIAL_CONDITION_REPORT.md`
- `ai/docs/PHASE15_MATERIAL_CLASSIFICATION_REPORT.md`
- `ai/docs/PHASE16_COMBINED_AI_EVALUATION_REPORT.md`
- `ai/docs/PHASE17_AI_INTEGRATION_REPORT.md`
- `ai/docs/PHASE18_FINAL_VALIDATION_REPORT.md`
- `ai/docs/SABER_AI_API_CONTRACT.md`
- `ai/docs/SABER_AI_ARCHITECTURE.md`
- `ai/docs/SABER_AI_BACKEND_HANDOFF.md`
- `ai/docs/SABER_AI_BACKEND_REMEDIATION.md`
- `ai/docs/SABER_AI_DEPLOYMENT_READINESS.md`
- `ai/docs/SABER_AI_FINAL_HANDOFF.md`
- `ai/docs/SABER_AI_FRONTEND_HANDOFF.md`
- `ai/docs/SABER_AI_GIT_HANDOFF_REPORT.md`
- `ai/docs/SABER_AI_KNOWN_LIMITATIONS.md`
- `ai/docs/SABER_AI_MODEL_REGISTRY.md`
- `ai/docs/SABER_AI_QUICKSTART.md`
- `ai/docs/SABER_AI_RELEASE_CHECKLIST.md`
- `ai/scripts/acquire_compact_datasets.py`
- `ai/scripts/audit_and_build_manifests.py`
- `ai/scripts/benchmark_phase12_architectures.py`
- `ai/scripts/build_benchmark_protection.py`
- `ai/scripts/cleanup_ai_workspace.py`
- `ai/scripts/evaluate_phase13_hazard.py`
- `ai/scripts/evaluate_phase15_material.py`
- `ai/scripts/evaluate_phase16_combined.py`
- `ai/scripts/phase12_ood.py`
- `ai/scripts/phase131_hazard.py`
- `ai/scripts/phase13_hazard.py`
- `ai/scripts/phase13_trainer.py`
- `ai/scripts/phase14_condition.py`
- `ai/scripts/phase15_material.py`
- `ai/scripts/phase16_combined.py`
- `ai/scripts/phase16_scenarios.ts`
- `ai/scripts/phase17_integration.py`
- `ai/scripts/phase18_validation.py`
- `ai/scripts/probe_phase131_hazard.py`
- `ai/scripts/probe_phase14_condition.py`
- `ai/scripts/probe_phase16_plastic.py`
- `ai/scripts/probe_phase17_backend.ts`
- `ai/scripts/report_phase12_ood.py`
- `ai/scripts/report_phase131_hazard.py`
- `ai/scripts/report_phase13_hazard.py`
- `ai/scripts/report_phase14_condition.py`
- `ai/scripts/report_phase15_material.py`
- `ai/scripts/report_phase16_combined.py`
- `ai/scripts/report_phase17_integration.py`
- `ai/scripts/report_phase18_handoff.py`
- `ai/scripts/run_phase18_checks.py`
- `ai/scripts/run_phase18_contract.mjs`
- `ai/scripts/storage_budget.py`
- `ai/scripts/test_cleanup_ai_workspace.py`
- `ai/scripts/test_compact_dataset_acquisition.py`
- `ai/scripts/test_phase12_ood.py`
- `ai/scripts/test_phase131_hazard.py`
- `ai/scripts/test_phase13_hazard.py`
- `ai/scripts/test_phase14_condition.py`
- `ai/scripts/test_phase15_material.py`
- `ai/scripts/test_phase16_combined.py`
- `ai/scripts/test_phase17_contract.ts`
- `ai/scripts/test_phase18_security.ts`
- `ai/scripts/validate_browser.py`
- `ai/scripts/validate_phase17_browser.py`
- `ai/scripts/validate_phase17_demo.py`
- `ai/scripts/validate_phase18_browser.py`
- `src/app/ai-test/demo-evidence.tsx`
- `src/app/ai-test/demo-input.ts`
- `src/app/ai-test/material-test.tsx`
- `src/lib/ai/analysis-contract.ts`
- `src/lib/ai/index.ts`
- `src/lib/ai/material-classifier.ts`
- `src/lib/ai/material-model.ts`
- `src/lib/ai/material-preprocessing.ts`

### Exact files imported/changed by the merge relative to the recovery commit (139)

This list includes already-committed teammate work intentionally imported from main. Its presence in the merge is distinct from selecting uncommitted teammate work for the AI preparation commit.

- `.agents/skills/convex-advisor/SKILL.md`
- `.agents/skills/convex-agent/SKILL.md`
- `.agents/skills/convex-auth/SKILL.md`
- `.agents/skills/convex-authz/SKILL.md`
- `.agents/skills/convex-backup/SKILL.md`
- `.agents/skills/convex-billing/SKILL.md`
- `.agents/skills/convex-bundle-size/SKILL.md`
- `.agents/skills/convex-cost/SKILL.md`
- `.agents/skills/convex-create-component/SKILL.md`
- `.agents/skills/convex-create-component/agents/openai.yaml`
- `.agents/skills/convex-create-component/assets/icon.svg`
- `.agents/skills/convex-create-component/references/advanced-patterns.md`
- `.agents/skills/convex-create-component/references/hybrid-components.md`
- `.agents/skills/convex-create-component/references/local-components.md`
- `.agents/skills/convex-create-component/references/packaged-components.md`
- `.agents/skills/convex-crons/SKILL.md`
- `.agents/skills/convex-deploy-guard/SKILL.md`
- `.agents/skills/convex-design/SKILL.md`
- `.agents/skills/convex-docs/SKILL.md`
- `.agents/skills/convex-domains/SKILL.md`
- `.agents/skills/convex-env/SKILL.md`
- `.agents/skills/convex-expert/SKILL.md`
- `.agents/skills/convex-explain-app/SKILL.md`
- `.agents/skills/convex-insights/SKILL.md`
- `.agents/skills/convex-launch-readiness/SKILL.md`
- `.agents/skills/convex-migrate-rehearse/SKILL.md`
- `.agents/skills/convex-migrate/SKILL.md`
- `.agents/skills/convex-monitor/SKILL.md`
- `.agents/skills/convex-optimize/SKILL.md`
- `.agents/skills/convex-reviewer/SKILL.md`
- `.agents/skills/convex-seed/SKILL.md`
- `.agents/skills/convex-self-heal/SKILL.md`
- `.agents/skills/convex-sentinel/SKILL.md`
- `.agents/skills/convex-suggest/SKILL.md`
- `.agents/skills/convex-test/SKILL.md`
- `.agents/skills/convex-verify/SKILL.md`
- `.agents/skills/convex/SKILL.md`
- `.claude/skills/convex-advisor/SKILL.md`
- `.claude/skills/convex-agent/SKILL.md`
- `.claude/skills/convex-auth/SKILL.md`
- `.claude/skills/convex-authz/SKILL.md`
- `.claude/skills/convex-backup/SKILL.md`
- `.claude/skills/convex-billing/SKILL.md`
- `.claude/skills/convex-bundle-size/SKILL.md`
- `.claude/skills/convex-cost/SKILL.md`
- `.claude/skills/convex-create-component/SKILL.md`
- `.claude/skills/convex-create-component/agents/openai.yaml`
- `.claude/skills/convex-create-component/assets/icon.svg`
- `.claude/skills/convex-create-component/references/advanced-patterns.md`
- `.claude/skills/convex-create-component/references/hybrid-components.md`
- `.claude/skills/convex-create-component/references/local-components.md`
- `.claude/skills/convex-create-component/references/packaged-components.md`
- `.claude/skills/convex-crons/SKILL.md`
- `.claude/skills/convex-deploy-guard/SKILL.md`
- `.claude/skills/convex-design/SKILL.md`
- `.claude/skills/convex-docs/SKILL.md`
- `.claude/skills/convex-domains/SKILL.md`
- `.claude/skills/convex-env/SKILL.md`
- `.claude/skills/convex-expert/SKILL.md`
- `.claude/skills/convex-explain-app/SKILL.md`
- `.claude/skills/convex-insights/SKILL.md`
- `.claude/skills/convex-launch-readiness/SKILL.md`
- `.claude/skills/convex-migrate-rehearse/SKILL.md`
- `.claude/skills/convex-migrate/SKILL.md`
- `.claude/skills/convex-monitor/SKILL.md`
- `.claude/skills/convex-optimize/SKILL.md`
- `.claude/skills/convex-reviewer/SKILL.md`
- `.claude/skills/convex-seed/SKILL.md`
- `.claude/skills/convex-self-heal/SKILL.md`
- `.claude/skills/convex-sentinel/SKILL.md`
- `.claude/skills/convex-suggest/SKILL.md`
- `.claude/skills/convex-test/SKILL.md`
- `.claude/skills/convex-verify/SKILL.md`
- `.claude/skills/convex/SKILL.md`
- `.env.example`
- `AGENTS.md`
- `CLAUDE.md`
- `bruno/saber-api/01-System/01-Health-Check.bru`
- `bruno/saber-api/01-System/02-Platform-Rules.bru`
- `bruno/saber-api/01-System/03-Seed-Demo-Data.bru`
- `bruno/saber-api/01-System/04-Platform-Impact.bru`
- `bruno/saber-api/02-Auth-and-Email/01-List-Demo-Accounts.bru`
- `bruno/saber-api/02-Auth-and-Email/02-Register-User.bru`
- `bruno/saber-api/02-Auth-and-Email/03-Verification-Status.bru`
- `bruno/saber-api/02-Auth-and-Email/04-Verify-Email-OTP.bru`
- `bruno/saber-api/02-Auth-and-Email/05-Verify-Email-Token.bru`
- `bruno/saber-api/02-Auth-and-Email/06-Resend-Verification.bru`
- `bruno/saber-api/02-Auth-and-Email/07-Login-Email-Password.bru`
- `bruno/saber-api/02-Auth-and-Email/08-Login-Demo-Buyer.bru`
- `bruno/saber-api/02-Auth-and-Email/09-Login-Demo-Seller.bru`
- `bruno/saber-api/02-Auth-and-Email/10-Login-Demo-Admin.bru`
- `bruno/saber-api/02-Auth-and-Email/11-Me.bru`
- `bruno/saber-api/02-Auth-and-Email/12-Complete-Onboarding.bru`
- `bruno/saber-api/02-Auth-and-Email/13-Logout.bru`
- `bruno/saber-api/03-Catalog-and-Seller/01-List-Public-Listings.bru`
- `bruno/saber-api/03-Catalog-and-Seller/02-List-Expired-Listings.bru`
- `bruno/saber-api/03-Catalog-and-Seller/03-Get-Listing-Detail.bru`
- `bruno/saber-api/03-Catalog-and-Seller/04-Preview-Listing-Rules.bru`
- `bruno/saber-api/03-Catalog-and-Seller/05-Get-Upload-Url.bru`
- `bruno/saber-api/03-Catalog-and-Seller/06-Seller-Create-and-Submit.bru`
- `bruno/saber-api/03-Catalog-and-Seller/07-Seller-Save-Draft.bru`
- `bruno/saber-api/03-Catalog-and-Seller/08-Seller-My-Listings.bru`
- `bruno/saber-api/04-Orders-and-Checkout/01-Preview-Checkout.bru`
- `bruno/saber-api/04-Orders-and-Checkout/02-Create-Order.bru`
- `bruno/saber-api/04-Orders-and-Checkout/03-Simulate-Pay-Demo.bru`
- `bruno/saber-api/04-Orders-and-Checkout/04-List-Buyer-Orders.bru`
- `bruno/saber-api/04-Orders-and-Checkout/05-List-Seller-Orders.bru`
- `bruno/saber-api/04-Orders-and-Checkout/06-Seller-Mark-Preparing.bru`
- `bruno/saber-api/04-Orders-and-Checkout/07-Seller-Mark-Ready.bru`
- `bruno/saber-api/04-Orders-and-Checkout/08-Buyer-Confirm-Complete.bru`
- `bruno/saber-api/04-Orders-and-Checkout/09-Cancel-Order.bru`
- `bruno/saber-api/05-Admin-Moderation/01-Admin-Dashboard.bru`
- `bruno/saber-api/05-Admin-Moderation/02-Admin-Pending-Queue.bru`
- `bruno/saber-api/05-Admin-Moderation/03-Admin-Approve-Listing.bru`
- `bruno/saber-api/05-Admin-Moderation/04-Admin-Request-Revision.bru`
- `bruno/saber-api/05-Admin-Moderation/05-Admin-Reject-Listing.bru`
- `bruno/saber-api/05-Admin-Moderation/06-Admin-Audit-Logs.bru`
- `bruno/saber-api/06-Hybrid-AI/01-AI-Analyze-Material.bru`
- `bruno/saber-api/06-Hybrid-AI/02-AI-Generate-Upcycling.bru`
- `bruno/saber-api/07-Favorites-and-Reports/01-Toggle-Favorite.bru`
- `bruno/saber-api/07-Favorites-and-Reports/02-List-My-Favorites.bru`
- `bruno/saber-api/07-Favorites-and-Reports/03-Create-Report.bru`
- `bruno/saber-api/bruno.json`
- `bruno/saber-api/collection.bru`
- `bruno/saber-api/environments/Convex Cloud.bru`
- `bruno/saber-api/environments/Local.bru`
- `convex/_generated/ai/ai-files.state.json`
- `convex/_generated/ai/guidelines.md`
- `convex/_generated/api.d.ts`
- `convex/auth.ts`
- `convex/email.ts`
- `convex/http.ts`
- `convex/lib/security.ts`
- `convex/maintenance.ts`
- `convex/schema.ts`
- `convex/seed.ts`
- `docs/BACKEND_API_REFERENCE.md`
- `skills-lock.json`
- `tests/saber-backend.test.ts`
