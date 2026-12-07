# SABER AI API contract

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
{
  "modelVersion": "material-classifier-five-v2",
  "status": "completed",
  "analyzedAt": 1796605200000,
  "predictedCategory": "textile",
  "confidence": 0.96,
  "scores": [
    {
      "category": "organic",
      "confidence": 0.01
    },
    {
      "category": "paper",
      "confidence": 0.01
    },
    {
      "category": "plastic",
      "confidence": 0.01
    },
    {
      "category": "textile",
      "confidence": 0.96
    },
    {
      "category": "wood",
      "confidence": 0.01
    }
  ],
  "provider": "wasm",
  "inferenceMs": 10
}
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
