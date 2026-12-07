# SABER AI Git handoff report

Integration authorization update (2026-12-07): the subsequent SAFE DEV-AI TO MAIN MERGE request authorizes committing the 83-file proposal plus the one-line `ai/.gitignore` cleanup protection (84 files), creating a recovery branch, and integrating origin/main into dev-ai. The report below preserves the pre-integration audit snapshot and proposed commands. Its statements about pending approval describe that earlier snapshot. Actual integration outcomes and current gates are recorded separately in `SABER_AI_MERGE_REPORT.md`; main must not be merged automatically.

Project: SABER (Sisa Bermanfaat). Inspection date: 2026-12-07, Asia/Jakarta.

**Prepared for review. Nothing is staged, committed, pushed, merged, deleted, deployed, or activated.** This handoff adds only this report. The exact proposal is 83 text files from the accumulated AI work through Phase 18. Model and dataset distribution is excluded. This is source integration preparation, not release approval.

## Git state and team integration

- Current branch: `dev-ai`; HEAD `563ed768d766c85739e280fda81230eb453ea01f`.
- Upstream: `origin/dev-ai`, confirmed by live `git ls-remote` at the same HEAD. Ahead/behind: 0/0. Index empty.
- Fetch and push remote: `https://github.com/bahyra26/sisajadi.git`. Authenticated read-only repository metadata reports private; default branch `main`. Privacy does not establish model redistribution rights.
- Executed `git fetch origin main` to refresh inspection metadata. This changed the remote-tracking ref and FETCH_HEAD only; working files, local main and dev-ai were not merged/rebased.
- Current `origin/main`: `1a43627bbfe88fae47011971cd20ae8a4bb3128c`. `dev-ai` has 9 unique commits; current remote main has 3 unique commits (`69b5a99`, `c0c290b`, `1a43627`). Cached origin/main was stale before inspection.
- Incoming work includes backend auth/email/security/schema/generated API, Bruno collections, documentation and skills. No incoming files were checked out, modified, or proposed for staging here.
- The current 83-file proposal has no path overlap with those incoming changes. The already-committed dev-ai history and incoming main both touch `tests/saber-backend.test.ts`. This is an integration-review warning, not a demonstrated merge conflict.
- A dev-ai-to-main PR includes the 9 existing dev-ai commits as well as any later approved commit. Those existing commits already include backend integration, seller form, API adapter, fixtures and tests. An exact new staging list cannot remove that inherited PR scope. Backend/frontend owners must review that cumulative delta before integration. No claim that the whole eventual PR is AI-library-only.

All 8 preexisting modified tracked files are accounted for below: `ai/README.md`, `ai/scripts/validate_browser.py`, 3 `/ai-test` files, and 3 existing `src/lib/ai` files. Two additional untracked AI library modules complete the source proposal. Source hashes for all 8 candidate `src/` files exactly match the Phase 18 freeze, which preserves the Phase 17 implementation. No dirty `convex/`, seller flow, shared adapter, package, lockfile, Next configuration, general frontend, or team-owned test changes were found. Path/history/freeze evidence establishes scope; Git cannot prove authorship of uncommitted files.

## Change classification and staging decision

| Category | Proposed files | Current bytes excluding this new report |
| --- | ---: | ---: |
| Documentation | 28 | 301,752 |
| Research and audit tooling | 30 | 624,367 |
| Tests and validation | 17 | 91,103 |
| AI local demo | 3 | 14,952 |
| AI library | 5 | 19,267 |

The 82 existing proposed files total **1,051,441 bytes**. The report is file 83; final combined size is given in the validation section. Documentation includes inherited research reports and license limitations. Tooling includes acquisition/training/audit programs as source code, not their data or outputs. Committing these programs neither runs them nor authorizes another research phase. Test/validation classification includes browser validators and test runners; other experiment drivers remain research tooling.

| Local category | Git decision | Protection / reason |
| --- | --- | --- |
| Required V2 ONNX, labels, metadata and ORT files | Keep local, do not stage | `ai/.gitignore` ignores `/models/*`; distribution rights unresolved |
| All 29 PT/ONNX model assets | Keep local, do not stage | Existing model and experiment ignores; no model activation |
| Raw/processed datasets, manifests, annotation queues, review photos | Keep local, do not stage | Existing `/datasets/**` and `/annotations/`; existing report/placeholder exceptions retained |
| Experiment JSON/CSV/logs/screenshots/compiled test output | Keep local, do not stage | Existing `/experiments/*`; local evidence remains available on this workstation |
| Virtual environment, Python caches, node_modules, Next output | Keep local, do not stage | Existing `/.venv/`, `__pycache__/`, `*.py[cod]`, root dependency/build ignores |
| Credentials and environment files | Do not stage | Root `.env*`, `*.pem`, `.convex/`; `.env.example` remains intentional tracked example |
| Cleanup inventory, logs, authorization receipts | Keep local, do not stage | 33 untracked files, 119,417,910 bytes; missing ignore rule proposed below |
| Other team work | Do not stage | No current dirty paths outside the AI allowlist and cleanup; cumulative PR requires owner review |

No files were deleted or moved. Local model hashes were recalculated for all 29 PT/ONNX assets and match the inherited Phase 16 registry. Keeping assets local is preservation, not a backup strategy; no new backup or upload was performed.

## Minimal gitignore proposal

Root `.gitignore` already protects dependencies, Next build files, environment files, Convex local state and three experimental public model directories. `ai/.gitignore` already protects model/training/data artifacts. Do not unignore ONNX or copy models into `public/`.

Propose exactly one line in `ai/.gitignore`, adjacent to `/experiments/*`:

```diff
 /experiments/*
 !/experiments/.gitkeep
+/cleanup/
```

**This correction is proposed, not applied.** Therefore `ai/.gitignore` is not in the 83-file staging list. If approved separately, apply this line, verify `git check-ignore -v -- ai/cleanup/storage_inventory.json`, review `git diff -- ai/.gitignore`, and add `git add -- ai/.gitignore` to the proposal. That would make 84 files. Avoid broad `*.json`, `*.csv`, `*.log`, or global image ignores that could hide required source fixtures. No LFS configuration is needed for the proposed text-only commit.

Live ignore probes passed for dataset images, V2 ONNX, experiment checkpoints, `ai/.venv`, Python cache, `.env.local`, node cache and `.next`. The cleanup inventory is currently not ignored. An exact allowlist prevents its accidental staging while this correction awaits approval. `.gitignore` does not protect against `git add -f` or files already tracked.

## Runtime asset preservation and availability

Current development loader requests `/models/material-classifier-five-v2/`. Existing tracked route `src/app/models/[version]/[...asset]/route.ts` reads the ignored `ai/models/<version>/browser-assets/` directory. It permits only the five declared files and loopback development requests. Current production gates remain: model routes and `/ai-test` return 404, browser classifier requires development, and Next configuration refuses experimental model directories under public.

The following files exist, were read and hashed during this inspection, and remain unchanged:

| Relative to V2 browser-assets | Bytes | SHA256 |
| --- | ---: | --- |
| `best.onnx` | 6,157,906 | `d4541be285bbabbda3e46a31b57f6df5c3e99abadad2a00aaac86e1400244413` |
| `labels.json` | 70 | `b84b1cb83df0205ff59c78a7d755e12e1baf12ea2b4bf85f3a02cfbc950ea87f` |
| `model_metadata.json` | 697 | `40eccb354347acac7bf0d7356c8de5362e4cbe082053071113592f559eaede58` |
| `ort/ort-wasm-simd-threaded.asyncify.mjs` | 53,457 | `59cf781530e1a16df2a291d78798e3ec1152467edaec402d6f9599d85047c302` |
| `ort/ort-wasm-simd-threaded.asyncify.wasm` | 28,747,738 | `ca319e9539cd0f1e291cf56074760121eaf39650f5dbf84b6e52c07f4b2944ec` |

Browser asset total: **34,959,868 bytes**. V2 export ONNX matches browser ONNX. Both runtime files match the installed `onnxruntime-web` distribution. Installed runtime version: 1.31.1, package license MIT. Labels remain `organic,paper,plastic,textile,wood`; model source independently pins ONNX size/hash, tensor contract and class order.

**Same workstation after integration:** these ignored files remain accessible provided paths and the development route remain intact. No operation proposed here removes them.

**Fresh clone / teammate machine:** Git alone will not provide browser inference. Required ONNX/runtime files, local Python environment, datasets and experiment evidence are intentionally absent. Source/build integration is possible; inference and research-dependent tests require separate authorized provisioning. Do not silently download, substitute weights, export, or enable public serving. The [quickstart](SABER_AI_QUICKSTART.md) records the current local paths and setup requirements. No approved artifact download location or redistribution permission has been established, so portable model provisioning remains blocked. Runtime assets may only be transferred after the appropriate rights review.

Research reports intentionally link ignored local evidence, dataset manifests and cleanup records. These links resolve on the provisioned workstation but many will not resolve in GitHub or a fresh clone. Their absence is disclosed, not repaired by uploading restricted data or large audit outputs. Treat committed reports as summaries; they do not make the ignored evaluation evidence independently reproducible from Git alone. Do not rerun historical report generators or completed Phase 18 scripts merely to populate missing evidence.

## Licensing and distribution decision

**V2 ONNX distribution eligibility: NOT CLEARED. Do not add it to Git, Git LFS, releases or public hosting.** The inherited training lineage includes mixed/unverified material images and RealWaste noncommercial restrictions. Pretrained-weight lineage and applicable Ultralytics software/model obligations remain unresolved. ONNX conversion and private repository status do not clear those obligations. Local demo success is not a legal clearance for internal, public, or commercial distribution.

The [dataset license register](DATASET_LICENSE_REPORT.md) and [model registry](SABER_AI_MODEL_REGISTRY.md) retain source-specific evidence and caveats. No alternative/Enterprise license or project-specific compliance determination was produced here. Ultralytics currently describes AGPL-3.0 and Enterprise options, including custom/fine-tuned models; the project must resolve the applicable terms before distribution. [Ultralytics license policy](https://www.ultralytics.com/license) checked 2026-12-07.

The installed ONNX Runtime package declares MIT. Its software license is separate from model/photo rights; retain applicable upstream copyright, license and third-party notices with any future approved binary distribution. Runtime files will continue to come from the installed pinned dependency for this local scope. [Microsoft ONNX Runtime Web metadata](https://github.com/microsoft/onnxruntime/blob/main/js/web/package.json) checked 2026-12-07. No license grants for third-party datasets or models are fabricated by this handoff.

## Repository size and secret checks

Current tracked checkout: 211 files, 1,778,076 bytes before this report. Git reports 697 loose objects using 23.71 MiB and no packs before the main fetch. Reachable HEAD blob payload was 2,742,890 bytes before that fetch; refreshing origin/main does not change HEAD. The largest blob reachable from HEAD is `pnpm-lock.yaml`, 157,420 bytes. Largest existing proposed file: `ai/scripts/acquire_compact_datasets.py`, 74,713 bytes. Proposed text files are all far below GitHub thresholds.

GitHub warns above 50 MiB and blocks regular-Git files above 100 MiB; browser uploads have a 25 MiB limit. GitHub recommends repositories ideally below 1 GB and strongly below 5 GB. [GitHub large-file documentation](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github) checked 2026-12-07. Proposed commit size is a working-file payload estimate, not an exact compressed push size.

Important local distinction: `git rev-list --objects --all` also finds cleanup blobs through existing Codex checkpoint/capture refs (`refs/codex/...`), including a 56,628,705-byte historical storage inventory. These objects are absent from HEAD history, the index and the proposed staging list. They account for local Git-object growth and are not evidence that cleanup data was committed to dev-ai. Do not push `--mirror`, `--all` refs indiscriminately, or explicitly push checkpoint refs. A future authorized push should name only dev-ai. No refs, loose objects or history were deleted/repacked here.

The existing tracked-file inventory contains no raw-data binaries, model weights, WASM, virtual environments, cache directories, private key files or non-example environment files. Candidate-text scanning found no high-confidence private-key blocks, GitHub tokens, Google API keys, AWS key IDs or direct sensitive environment assignments. Scanning reports locations only; no secret values were printed. This is a bounded candidate scan, not proof of every possible secret pattern or a full historical secret audit. Recheck the actual staged diff after approval and after any edits.

## Remaining release blockers

| Blocker | Required handoff action |
| --- | --- |
| Listing ownership and AI analysis binding | Backend owner must implement actor/owner checks, photo/revision/result binding, server-side request association and idempotency. Client confidence remains advisory and forgeable. Ticket `SABER-AI-18-A`. |
| Recommendation authorization for blocked listings | Backend owner must authorize visibility and recompute safety before cache/rule/live recommendations and writes; invalidate stale caches. Ticket `SABER-AI-18-B`. |
| Authenticated database integration | Implement/validate real adapter and isolated seller/admin/buyer RPC-to-database flow. Phase 18 did not test a deployed authenticated chain. Retest against incoming main; backend changes alone do not prove these gates pass. |
| Human validation | 3,435 unique review photos remain unverified. Independent reviewers, disagreement resolution and rights-cleared UMKM field evaluation are pending. |
| Dataset and model licensing | Resolve mixed/noncommercial training-data rights, pretrained lineage, software/model terms and notices; obtain documented clearance or separately approved replacement work. |
| Experimental activation restrictions | OOD, battery/hazard, condition models, calibration and experimental combined policy remain inactive. Material V2 stays local-development only. No model switch or public activation is authorized. |

Phase 18 evidence: **221 PASS, 14 FAIL, 0 SKIPPED, 2 NOT_TESTED, 1 BLOCKED**. The 14 failures are mocked acceptance cases across two backend issue families, not 14 confirmed production vulnerabilities. Authenticated database tests: 0. Typecheck, lint and build passed in Phase 18. Local engineering handoff completed; backend integration, human validation, public MVP and commercial release remain blocked. See [backend remediation](SABER_AI_BACKEND_REMEDIATION.md), [final handoff](SABER_AI_FINAL_HANDOFF.md) and [release checklist](SABER_AI_RELEASE_CHECKLIST.md).

## Exact proposed staging commands

**Proposal only. Execute after explicit approval, from the repository root in PowerShell.** The list is literal and contains 83 files. It excludes the optional ignore correction, all model/data/evidence directories, and team files. Stop if HEAD, branch, file content, index or team changes differ from this inspection. This command is for the current source snapshot, not a future moving workspace.

```powershell
Set-Location -LiteralPath 'C:\Users\Rayyan\Documents\projects\SISAJADI'
if ((git branch --show-current) -ne 'dev-ai') { throw 'Unexpected branch' }
if ((git rev-parse HEAD) -ne '563ed768d766c85739e280fda81230eb453ea01f') { throw 'HEAD changed; re-inspect' }
if (git diff --cached --name-only) { throw 'Index is not empty; review existing staged work' }
$aiHandoffFiles = @(
  'ai/README.md'
  'ai/docs/AI_DECISION_POLICY.md'
  'ai/docs/AI_HUMAN_VALIDATION_PLAN.md'
  'ai/docs/AI_MODEL_SELECTION_MATRIX.md'
  'ai/docs/AI_WORKSPACE_CLEANUP_REPORT.md'
  'ai/docs/COMPACT_DATASET_ACQUISITION_REPORT.md'
  'ai/docs/DATASET_LICENSE_REPORT.md'
  'ai/docs/DATASET_TRAINING_READINESS_REPORT.md'
  'ai/docs/PHASE12_OOD_SCREENING_REPORT.md'
  'ai/docs/PHASE131_HAZARD_RECOVERY_REPORT.md'
  'ai/docs/PHASE13_HAZARD_SCREENING_REPORT.md'
  'ai/docs/PHASE14_MATERIAL_CONDITION_REPORT.md'
  'ai/docs/PHASE15_MATERIAL_CLASSIFICATION_REPORT.md'
  'ai/docs/PHASE16_COMBINED_AI_EVALUATION_REPORT.md'
  'ai/docs/PHASE17_AI_INTEGRATION_REPORT.md'
  'ai/docs/PHASE18_FINAL_VALIDATION_REPORT.md'
  'ai/docs/SABER_AI_API_CONTRACT.md'
  'ai/docs/SABER_AI_ARCHITECTURE.md'
  'ai/docs/SABER_AI_BACKEND_HANDOFF.md'
  'ai/docs/SABER_AI_BACKEND_REMEDIATION.md'
  'ai/docs/SABER_AI_DEPLOYMENT_READINESS.md'
  'ai/docs/SABER_AI_FINAL_HANDOFF.md'
  'ai/docs/SABER_AI_FRONTEND_HANDOFF.md'
  'ai/docs/SABER_AI_GIT_HANDOFF_REPORT.md'
  'ai/docs/SABER_AI_KNOWN_LIMITATIONS.md'
  'ai/docs/SABER_AI_MODEL_REGISTRY.md'
  'ai/docs/SABER_AI_QUICKSTART.md'
  'ai/docs/SABER_AI_RELEASE_CHECKLIST.md'
  'ai/scripts/acquire_compact_datasets.py'
  'ai/scripts/audit_and_build_manifests.py'
  'ai/scripts/benchmark_phase12_architectures.py'
  'ai/scripts/build_benchmark_protection.py'
  'ai/scripts/cleanup_ai_workspace.py'
  'ai/scripts/evaluate_phase13_hazard.py'
  'ai/scripts/evaluate_phase15_material.py'
  'ai/scripts/evaluate_phase16_combined.py'
  'ai/scripts/phase12_ood.py'
  'ai/scripts/phase131_hazard.py'
  'ai/scripts/phase13_hazard.py'
  'ai/scripts/phase13_trainer.py'
  'ai/scripts/phase14_condition.py'
  'ai/scripts/phase15_material.py'
  'ai/scripts/phase16_combined.py'
  'ai/scripts/phase16_scenarios.ts'
  'ai/scripts/phase17_integration.py'
  'ai/scripts/phase18_validation.py'
  'ai/scripts/probe_phase131_hazard.py'
  'ai/scripts/probe_phase14_condition.py'
  'ai/scripts/probe_phase16_plastic.py'
  'ai/scripts/probe_phase17_backend.ts'
  'ai/scripts/report_phase12_ood.py'
  'ai/scripts/report_phase131_hazard.py'
  'ai/scripts/report_phase13_hazard.py'
  'ai/scripts/report_phase14_condition.py'
  'ai/scripts/report_phase15_material.py'
  'ai/scripts/report_phase16_combined.py'
  'ai/scripts/report_phase17_integration.py'
  'ai/scripts/report_phase18_handoff.py'
  'ai/scripts/run_phase18_checks.py'
  'ai/scripts/run_phase18_contract.mjs'
  'ai/scripts/storage_budget.py'
  'ai/scripts/test_cleanup_ai_workspace.py'
  'ai/scripts/test_compact_dataset_acquisition.py'
  'ai/scripts/test_phase12_ood.py'
  'ai/scripts/test_phase131_hazard.py'
  'ai/scripts/test_phase13_hazard.py'
  'ai/scripts/test_phase14_condition.py'
  'ai/scripts/test_phase15_material.py'
  'ai/scripts/test_phase16_combined.py'
  'ai/scripts/test_phase17_contract.ts'
  'ai/scripts/test_phase18_security.ts'
  'ai/scripts/validate_browser.py'
  'ai/scripts/validate_phase17_browser.py'
  'ai/scripts/validate_phase17_demo.py'
  'ai/scripts/validate_phase18_browser.py'
  'src/app/ai-test/demo-evidence.tsx'
  'src/app/ai-test/demo-input.ts'
  'src/app/ai-test/material-test.tsx'
  'src/lib/ai/analysis-contract.ts'
  'src/lib/ai/index.ts'
  'src/lib/ai/material-classifier.ts'
  'src/lib/ai/material-model.ts'
  'src/lib/ai/material-preprocessing.ts'
)
if ($aiHandoffFiles.Count -ne 83) { throw 'Unexpected staging list' }
foreach ($aiHandoffPath in $aiHandoffFiles) {
  if (-not (Test-Path -LiteralPath $aiHandoffPath -PathType Leaf)) { throw "Missing file: $aiHandoffPath" }
}
git diff --check
if ($LASTEXITCODE -ne 0) { throw 'Whitespace check failed' }
git add --dry-run -- $aiHandoffFiles
if ($LASTEXITCODE -ne 0) { throw 'Staging dry run failed' }
# Approval required before this index mutation:
git add -- $aiHandoffFiles
if ($LASTEXITCODE -ne 0) { throw 'Staging failed; inspect index' }
$aiActualStaged = @(git diff --cached --name-only)
if (Compare-Object ($aiHandoffFiles | Sort-Object) ($aiActualStaged | Sort-Object)) {
  throw 'Staged paths differ from approved list; stop without committing'
}
git diff --cached --check
git diff --cached --stat
git diff --cached --name-status
git diff --cached
```

Do not use `git add .`, `git add -A`, `git add ai`, directory wildcards, `git add -f`, or `git clean`. Review every staged hunk, confirm that no credential-bearing lines or binary assets appear, and stop if the allowlist changes. This report itself must be read before staging.

After separate commit authorization, the proposed commit is:

```powershell
git commit -m "feat(ai): finalize local browser validation and engineering handoff"
```

No push is performed or authorized by staging approval. If later explicitly approved after reviewing the committed delta:

```powershell
git push origin HEAD:refs/heads/dev-ai
```

Do not merge/rebase main as part of these commands. Incoming main must receive a separate integration review, including the overlapping backend test, changed auth/schema contracts, all earlier dev-ai commits, and repeat checks on the integrated code. No destructive conflict-resolution command is proposed.

## Proposed pull request

Title: `Finalize SABER local AI validation and engineering handoff`

Base: `main`. Head: `dev-ai`. This is proposed text only; no PR was created.

```markdown
SABER's local AI module now pins the V2 ONNX bytes and class order, validates image content, and exposes an advisory analysis envelope while preserving the existing client result format. The local demo includes paper/cardboard with explicit unavailable recommendation coverage. Same-model WebGPU/WASM fallback and production denial remain in place.

This branch also carries earlier AI/backend integration commits. Review the full cumulative diff against current main, especially the overlapping backend test and incoming authentication/schema changes. The new handoff commit contains AI source, research/validation tooling and documentation only. Model weights, datasets, cleanup logs, experiment outputs, credentials and environments remain local.

Validation: Phase 18 recorded 221 passing checks, 14 failing mocked backend acceptance cases, 2 RPC cases not tested and 1 blocked authenticated chain. Typecheck, lint and build passed on the pre-integration snapshot. These results do not validate the future merged backend. No new application tests were run for this documentation-only Git preparation.

Release remains blocked by listing ownership/result binding, unsafe-listing recommendation authorization, authenticated database integration, human validation and dataset/model licensing. Experimental models remain inactive. V2 inference is local-development only and requires separately provisioned, authorized local assets; a fresh Git clone does not include weights or evaluation data. This PR does not grant deployment, public model distribution or production activation approval.
```

## Validation performed for this handoff

- Inspected branch, index, tracking refs, live remote branch tips, private/default-branch metadata, dirty tracked diffs, every candidate path, tracked artifact paths and reachable Git object sizes.
- Fetched main metadata and checked current/inherited path overlaps; did not execute incoming code.
- Compared candidate application source with Phase 18 frozen SHA256 values; all matched.
- Rehashed all 29 PT/ONNX files; no mismatch against the inherited model inventory. Checked five required V2 browser files, export equivalence and installed runtime hashes.
- Verified existing ignore behavior; cleanup exception remains the explicit pending correction.
- Scanned candidate text for the credential markers described above; no findings. Reviewed report prose for unsupported release/rights claims.
- Ran `git diff --check`; passed. No staging-related configuration was modified, so no application tests were needed or rerun. Prior Phase 18 results remain historical evidence, not newly executed tests.
- Checked literal staging-list completeness against current status, excluding exactly the 33 local cleanup files. Final report checks verify file existence, duplicate-free paths, file-size limits and an empty index.

Final verification: 83 proposed files, 1,076,094 working-file bytes including this report (24,653 bytes). `git add --dry-run` accepted all 83 exact paths; index remained empty. Every preexisting candidate retains its inspected SHA256. No proposed file exceeds 50 MiB. Report links and code fences checked.

Approval requested: the exact 83-file proposal above. The optional one-line ignore correction needs an explicit decision before inclusion. This turn ends with the index empty.
