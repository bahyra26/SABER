# SisaJadi AI integration guide

For the current five-class model (including paper/cardboard), automatic category filling and its browser asset setup, use the [five-class integration guide](FIVE_CLASS_CLASSIFIER.md). Phase-specific commands below describe the original four-class artifacts.

## Local setup

Use Node.js, the repository's pinned pnpm version, and an installed browser with WASM. Edge or Chrome can also try WebGPU. From the project root in PowerShell:

```powershell
pnpm install --frozen-lockfile
pnpm dev:backend
```

Keep Convex running locally. Its CLI populates `NEXT_PUBLIC_CONVEX_URL` in `.env.local`. In a second terminal:

```powershell
pnpm dev
```

Open [the local AI demo](http://127.0.0.1:3000/ai-test) or [the existing seller form](http://127.0.0.1:3000/seller/materials/new). For inference, use the verified local Phase 5 model, labels, stripped metadata and matching ONNX Runtime assets. Stage them under `ai/models/material-classifier-phase210-v1/browser-assets/`. See the copying commands in the Phase 6 guide. Keep Python in the AI environment for offline work and test tooling. Next.js and Convex runtime dependencies come from `package.json`. [Local browser assets](PHASE6_SELLER_UPLOAD_INTEGRATION.md#local-verification)

## Public TypeScript entry points

| Function or contract | Runtime | Use |
|---|---|---|
| `classifyMaterial(file, onModelReady?)` | Browser, from `@/lib/ai/browser` | Raw provider, category probabilities and timing. Errors reject. |
| `analyzeMaterial(file, onModelReady, signal)` | Browser, from `@/lib/ai/browser` | `Promise<MaterialAnalysis>` with success, low-confidence review or a typed error. Aborted requests reject. |
| `materialFromReports(confirmed, reports)` | Browser, Next.js server, Convex, from `@/lib/ai` | Convert structured, attributable reports into Phase 8 evidence. |
| `assessMaterialSafety(input)`, `assessMaterialSuitability(input)` | All three, from `@/lib/ai` | Use the safety checklist alone or evaluate material fit for one intended use. |
| `assessMaterialIntelligence({ material, quantity, intendedUse?, classification? })` | All three, from `@/lib/ai` | Combine confirmed details, separate advisory prediction, safety, evidence gaps and optional per-use suitability. |
| `recommendUpcycling(input)`, `consultUpcycling(input, request)` | All three, from `@/lib/ai` | Filter and rank use-specific options or answer a structured consultation topic. |
| `estimateEconomics(inputs, yieldUnit)` | All three, from `@/lib/ai` | Compute batch cost, revenue, surplus and margin ranges from explicit assumptions. |
| `materialCapabilities`, `ConditionObservation`, `MaterialReport`, `Evidence<T>` | All three, from `@/lib/ai` | Keep unavailable capability, unknown observation, and declared absence distinct. |

The shared entry point loads no ONNX runtime. `MaterialAnalysis` and `MaterialClassificationResult` there are type exports. Avoid running image analysis on the server. `assessMaterialIntelligence` preserves the classification payload but bases all decisions on confirmed material and attributable evidence. For recommendation mode, call `recommendUpcycling` with the lot and buyer inputs. Its mode accounts for all candidate uses and recipe requirements. [Phase 8 rules](PHASE8_SUITABILITY_SAFETY_ENGINE.md) · [Phase 9 inputs and outputs](PHASE9_UPCYCLING_RECOMMENDATION.md)

```ts
import { analyzeMaterial } from "@/lib/ai/browser";
import { assessMaterialIntelligence, materialFromReports, type MaterialReport } from "@/lib/ai";

export async function previewLot(file: File, report: MaterialReport, signal: AbortSignal) {
  const classification = await analyzeMaterial(file, () => {}, signal);
  const provenance = { source: "seller", reportId: "local-preview", reportedAt: new Date().toISOString() } as const;
  const material = materialFromReports({
    materialCategory: "textile",
    materialName: "Fabric offcuts",
    materialProvenance: provenance,
  }, [{ report, provenance }]);
  return assessMaterialIntelligence({
    material, quantity: { value: 2, unit: "kg" }, intendedUse: "textile_craft", classification,
  });
}
```

Use the category selected by the seller in the real form. Create the report from declared answers. A field that was not answered can be omitted or `null` where supported. For conditions, use `unknown` or `not_observable`. A negative hazard declaration has to come from a real source. Treat a malformed input `TypeError` or a Convex validation error as a form error. Preserve the form values and support manual category entry when inference fails.

## Seller and moderator contract

1. Use `analyzeMaterial` for the optional photo suggestion. Keep `analysis` and the confirmed `category` in separate fields. The existing seller form handles confirmation, correction and manual fallback. `unknown` can enter the review queue.
2. Extend the existing submit form with optional structured `sellerReport` matching `MaterialReport`. Keep existing free-text `condition` as context. Call `api.materials.submit` with the existing listing payload and optional report. The server validates it and sets seller provenance from the authenticated request. It writes `pending_review` and records the submission policy version and status. None of the submitter's fields can set moderation, policy version or eligibility.
3. Authorized moderators inspect `listPending`, optionally attach one attributed report via `recordReview`, and use `moderate`. Once a reviewer report is recorded, an owner cannot change that listing's category. A disputed report can be resolved by rejecting and taking a new submission. The current schema preserves the original two reports and has no adjudication editor.
4. Approval requires the configured policy version and a fresh clear guardrail. Missing critical evidence, contradictory evidence, unknown category or origin, unknown relevant material history, and policy blocks prevent approval. Active approval persists the version. A moderator can revoke an approval by rejecting it. Public reads check the current policy version and recompute the guardrail. Previous rows without a current approval version require a new review workflow before public visibility.

`SISAJADI_MODERATOR_TOKEN_IDS` is server-side and holds an allowlist of real Convex token identifiers. `SISAJADI_ACTIVE_SAFETY_POLICY` is also server-side. Keep it unset until product and domain reviewers approve the exact version. A missing or mismatched value withholds publication. The local integration test temporarily enables the version on the anonymous loopback deployment and restores that deployment's policy and moderator configuration. An identity provider and signed-in UI still need to be wired. [Convex identities](https://docs.convex.dev/auth/functions-auth) · [Argument validation](https://docs.convex.dev/functions/validation)

## Buyer contract

Use the listing ID returned from a public, approved listing. Buyer preferences enter the query. It loads the category, identity, quantity, and condition reports from the server. The query returns `null` if the row is absent or unavailable for publication. The example uses an initialized Convex client and can live in `src/lib/`.

```ts
import type { ConvexReactClient } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";

export function getBuyerOptions(client: ConvexReactClient, id: Id<"materials">) {
  return client.query(api.materials.recommendForListing, {
    id, intendedUse: "textile_craft", tools: ["gunting kain"], skill: "beginner",
  });
}
```

Recipe-specific stock confirmations and budget inputs beyond the buyer's ceiling still need a trusted collection flow. The current buyer query does not pass listing price as batch cost, or expect client-generated stock confirmation, yield or safety status. Conditional results are expected until that evidence exists. Render the overall mode, any required information, and the reasons beside each option. Display processing steps only for eligible options. In a trusted integration, pass explicit `recipeEvidence` and `economics` to the shared engine and preserve the source of every assumption.

## Restrictions and verification

Keep model, dataset, and experiment assets in the ignored AI workspace. The demo and model asset routes return 404 outside development. The asset handler also checks the request hostname and serves only explicit filenames. The current collection and model rights require review before sharing artifacts or enabling inference in any public deployment. [Model rights and provenance](PHASE5_ONNX_BROWSER_INFERENCE.md#validation-and-limits)

```powershell
pnpm test
pnpm lint
pnpm typecheck
pnpm build
pnpm exec convex codegen --typecheck enable
pnpm exec convex run health:check
.\ai\.venv\Scripts\python.exe ai/scripts/test_condition_pipeline.py
.\ai\.venv\Scripts\python.exe ai/scripts/validate_phase6.py --scope all
.\ai\.venv\Scripts\python.exe ai/scripts/validate_phase10.py --scope browser
.\ai\.venv\Scripts\python.exe ai/scripts/validate_phase10.py --scope convex
```

Browser tests use Playwright with installed Edge. The Phase 10 Convex test requires an anonymous local deployment with no active safety policy. It writes synthetic test rows and leaves them rejected. For the production check, start `pnpm exec next start --hostname 127.0.0.1 --port 3018` after building, then run `validate_phase10.py --scope production`. See the final report for the checks actually run and the remaining work. [Phase 10 report](PHASE10_FINAL_INTEGRATION_REPORT.md)
