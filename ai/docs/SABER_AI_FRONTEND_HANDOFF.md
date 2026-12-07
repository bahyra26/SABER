# SABER AI frontend handoff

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
