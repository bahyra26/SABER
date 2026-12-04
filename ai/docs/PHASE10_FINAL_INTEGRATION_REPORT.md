# Phase 10 final integration report

## Local AI MVP

The local MVP connects category suggestions, attributable material reports, server-side publication guardrails, use-specific suitability and upcycling recommendations. The Next.js seller form preserves the original category prediction when the seller confirms or corrects it. The new Convex inputs accept structured reports with server-stamped provenance. The developer-only demo combines real browser classification with synthetic evidence and assumptions. Production operation still requires authentication, policy sign-off, real material studies and rights clearance.

## Architecture and module inventory

| Module | Role |
|---|---|
| `src/lib/ai/index.ts` | Browser and server compatible entry point for the deterministic engine and AI types |
| `src/lib/ai/browser.ts`, `material-classifier.ts`, `material-preprocessing.ts` | Browser entry point, WebGPU with WASM fallback, and image-to-tensor conversion |
| `material-condition.ts` | Condition labels, observations, provenance and inactive model result types |
| `material-intelligence.ts` | Capability registry, report-to-evidence mapping, safety and use-specific assessment |
| `material-safety.ts`, `material-suitability.ts` | Phase 8 guardrail and suitability rules |
| `upcycling/types.ts`, `knowledge-base.ts`, `recommendation-engine.ts` | Recipe contracts, versioned entries, per-use filters and ranking |
| `upcycling/economic-estimator.ts`, `consultation.ts`, `index.ts` | Assumption ranges, supported consultation topics, and recipe module exports |
| `convex/materialIntelligence.ts`, `materials.ts`, `schema.ts` | Validated report inputs, current evidence assessment, moderated publication, and safe buyer query |
| `src/app/ai-test/` | Local-only photo classification and interactive synthetic scenarios |

The audit found separate browser inference and listing metadata contracts with distinct purposes. The public entry point now exports the advisory listing type while the Convex shape continues to validate it at runtime. The old condition inference type remains for offline experiment compatibility without a runtime adapter. Phase 5's former staging path under `public/` is superseded by the ignored local asset directory. Existing model, dataset, and experiment artifacts are preserved.

## Historical model benchmarks and dataset provenance

YOLO26n-cls Phase 4 used 1,562 unique archive images, with 1,094 train, 235 validation, and 233 test. The test result was **224/233 correct (96.14%)**, with **95.44% macro F1**. Both production-waste test images were faced wood offcuts predicted as plastic. All textile test images were finished products. The curated labels have zero independent human verification. Source counts were 545 Garbage Classification (12 classes), 420 Garbage Classification V2, 300 RealWaste, 271 FWNet, and 26 Waste Classification data. These archive distributions cannot establish performance across real MSME suppliers. [Dataset and license ledger](../datasets/PHASE210_REPORT.md) · [Frozen benchmark](../experiments/material-classifier-phase210-v1/EXPERIMENT_REPORT.md)

The historical Phase 5 comparison found exact top-1 agreement between PyTorch and ONNX on all 233 holdout tensors and agreement on 14 browser reference images for both WebGPU and WASM. The artifact is static FP32 `images [1,3,224,224]` to `output0 [1,4]`, with organic, plastic, textile and wood in model index order. These parity results are historical. Current browser regression is reported below. [ONNX contract and parity](PHASE5_ONNX_BROWSER_INFERENCE.md)

Phase 7.2 weak-label MobileNetV3-Small had macro F1 0.500 on its agent-labeled holdout against 0.514 from a material-category baseline. Phase 7.3 damage recovery had F1 0.333 on 11 new test images versus 0.571 for frozen Phase 7.2 and 0.625 for the material-only and prevalence baselines. Independent reviewer pairs remain incomplete. The condition capability reports `unavailable`, and the application uses seller and reviewer evidence. [Weak-label benchmark](PHASE72_CONDITION_BENCHMARK.md) · [Recovery results](PHASE73_CONDITION_MODEL_RECOVERY.md)

## Rules and marketplace integration

Phase 8 weighs compatibility, condition, moisture/storage, and processing at 40/25/20/15. Suitability scores apply to a specific use. Critical gaps and conflicting evidence withhold scores. Safety evaluates declared indicators and relevant chemical or previous-use history. A reported high-severity risk survives a conflicting denial. A clear result records the available evidence and policy evaluation, without establishing material safety.

Convex evaluates submitted reports before storage, retains the original analysis and submission guardrail version, and checks fresh stored evidence at approval and public read. A pending listing can be reviewed or rejected. Only an allowlisted authenticated moderator can approve or revoke. Without a matching server policy activation value, public queries withhold listings. Older approved rows without current policy metadata remain withheld. No path takes a client score or publication status as authoritative. The current reviewer workflow supports one immutable report per listing. [Seller, buyer and moderator contracts](AI_INTEGRATION_GUIDE.md)

Phase 9 includes 25 provisional entries, with eight textile, seven wood, six plastic and four organic. It uses category, subtype, quantity, condition, stock evidence, tools, skill, time and budget as gates. Eligible options rank by use suitability, stock readiness, tool burden, skill and budget headroom. The estimate sums five entered batch cost categories, multiplies saleable yield by per-unit price, then calculates gross surplus and margin ranges. Missing values propagate to dependent figures. The live buyer query uses only stored lot evidence and submitted preferences, so production recipe checks and economics remain conditional or absent until trusted inputs are collected. [Recipe inventory, weights and formulas](PHASE9_UPCYCLING_RECOMMENDATION.md)

## Deployment and security

The developer-only routes are loopback in the normal development command, and the model route also checks the hostname. It serves an explicit set of names with stripped metadata. Production fails to build if the experimental public asset directory is present. The current `public/` contains no model, datasets, or experiment logs. `.vercelignore` excludes the AI workspace, local Convex state and local environment files. The root and AI Git ignore rules cover local environment files, datasets, weights, and experiments. This checkout has no Git metadata, so tracked files and repository history could not be audited. Convex photo URLs behave as bearer links once disclosed. Before deploying, review private photo access and retention, upload security and abuse controls. No deployed environment was tested.

Dataset rights remain unresolved at the image level. RealWaste's bundled terms are noncommercial pending clarification of the public listing conflict. Review pretrained and fine-tuned YOLO rights for the intended distribution separately. Neither local runtime checks nor the existence of an export confer deployment rights. Next.js and Convex have no Python inference requirement. [Dataset provenance](../datasets/PHASE210_REPORT.md) · [Ultralytics licensing](https://www.ultralytics.com/license)

## Verification and scenarios

The integration fixtures cover textile offcuts and missing economics, cracked wood with a nonstructural alternative, crushed PET with known or unknown history, and organic leftovers with known or missing storage. Additional fixtures cover medical and chemical block rules, conflicting reports, unknown origin, policy version gates and unauthorized approval attempts. These exercise software behavior. They use synthetic identities or evidence where applicable and do not validate recipe yield, economic outcomes or safety.

| Check | Actual result |
|---|---|
| `pnpm test` | 59 passed, 0 failed. This includes 25 Phase 8, 25 Phase 9, and 9 Phase 10 tests. |
| Python condition suite and pretrained baseline | 6 passed, 0 failed. A separate CPU smoke test on the existing local image returned five ImageNet classes. |
| `pnpm lint`, `pnpm typecheck`, `pnpm build` | All three passed. A standalone Node import loaded the shared entry point without loading the browser classifier or ONNX Runtime. |
| Convex code generation and health | `convex codegen --typecheck enable` passed, and local `health:check` returned `ok`. |
| Local Convex Phase 6 and Phase 10 integration | Both suites passed. Covered actual image storage, idempotency, ownership, preserved classification metadata, rejected inputs, authorized moderation, inactive and active rule version behavior, public and buyer visibility, and cleanup of the Phase 10 test configuration. Phase 6 created two pending synthetic fixtures. Phase 10 left five rejected synthetic fixtures and restored inactive policy and prior moderator configuration. |
| Edge Phase 6 regression | Four real predictions across organic and plastic on WebGPU and forced WASM passed. Confirmation, correction, stale results, retry and mobile layout checks passed. |
| Edge Phase 10 demo | One real WASM prediction followed by correction, all four lot scenarios, withheld guidance on a declared block, missing evidence and synthetic economics passed. |
| Loopback production HTTP | The seller form returned HTTP 200. All 13 restricted paths returned 404, including encoded routes, model and runtime assets, dataset and experiment paths, and `.env.local`. Error bodies did not contain the local repo path. The build contained no ONNX, PyTorch weights or archive ZIPs. |
| Artifact fingerprints | The Phase 2.10 manifest, Phase 4 PyTorch checkpoint, Phase 5 ONNX model, and Phase 7.3 condition checkpoint matched prior SHA-256 values. |

Initial checks caught an unsupported Convex record validator, a duplicate Playwright text match and two Convex CLI assertion mismatches. The validator and test harness were corrected and the corresponding checks passed on rerun. A one-shot attempt to start Convex found the existing local backend on port 3210. Code generation and the local tests ran against that existing backend.

The current evidence comes from automated checks on this checkout. Manual competition rehearsal, login-backed browser submission, cloud deployment testing, Git history inspection, and new independent labeling or real MSME validation were outside this run.

## Files changed

- Shared contracts and orchestration in `src/lib/ai/index.ts`, `browser.ts` and `material-intelligence.ts`.
- Convex integration in `convex/materialIntelligence.ts`, `materials.ts`, `schema.ts` and generated API types.
- Development demo in `src/app/ai-test/material-test.tsx`, `demo-evidence.tsx` and `demo-input.ts`. The existing seller form and its analysis card now import through the corresponding public AI boundaries.
- Verification in `tests/material-intelligence.test.ts`, `package.json` and `ai/scripts/validate_phase10.py`.
- Deployment exclusions in `.vercelignore`. Documentation in both READMEs, the corrected Phase 5 staging instructions, and the three Phase 10 guides.

## Handoff checklist

| Owner | Remaining work |
|---|---|
| AI developer | Maintain version IDs and benchmark records. Organize independently reviewed condition labels and an MSME holdout grouped by producer and physical lot. Resolve dataset and weight rights before distributing assets. |
| Frontend team | Connect real login to the existing seller form. Add structured reports and an authenticated moderator workflow. Build the buyer view around the typed results, visible missing evidence and explicit assumptions. |
| Backend team | Wire the real identity provider, provision moderators, and implement a legacy approval re-review path. Add trusted recipe stock evidence and batch assumptions with access controls. Verify authenticated browser submission and public-photo access in the target environment. |
| Product and domain reviewers | Approve a versioned prohibited-material policy before activation. Validate the weights and recipes, confirm processor acceptance and batch inputs, and review real MSME materials. |

The developer guide describes the current contracts. The competition guide describes a repeatable local presentation. [Developer guide](AI_INTEGRATION_GUIDE.md) · [Techcomfest demo](TECHCOMFEST_AI_DEMO_GUIDE.md)
