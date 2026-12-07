# SABER AI architecture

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
