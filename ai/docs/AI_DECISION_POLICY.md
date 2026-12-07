# SABER AI experimental decision policy — Phase 16

Version: phase16-policy-v1-experimental. **Research-only, inactive, not connected to application behavior.** Category decisions are separate from safety, suitability and publication. Every outcome continues declaration-based safety assessment and mandatory admin publication checks.

| State | Required evidence | Proposed response |
|---|---|---|
| supported | Valid available scores pass the frozen development-derived support tests | Suggest category; seller confirms/corrects; safety/admin checks continue |
| uncertain | Invalid/unavailable input, ambiguous photo, OOD review signal, or material scores fail support tests | Retain predictions and provenance; request category information/review; do not automatically reject listing |
| unsupported | Documented outside-scope confirmation from the seller/reviewer workflow | Do not force a category; request review; continue safety independently |

Frozen thresholds: material top-1 >=0.844404041767120; top-two margin >=0.717068448662758; OOD probability <0.498065501451492. The material thresholds are complements of the original Phase 12 validation-selected confidence/margin OOD operating points. They were not calibrated probabilities of category correctness, and their joint use has no fresh development validation. The OOD cutoff is the previously frozen Phase 12 validation cutoff. No protected image or known failure selected these values in Phase 16.

There is **no calibrated automatic unsupported cutoff**. High OOD confidence alone maps to uncertain. confirmed_outside_scope is an experimental trusted-workflow input; no application adapter/authentication or actual reviewer verification was added here. Dataset OOD labels were not injected into the decision function as confirmation. Consequently, photographic evaluation has zero automatic unsupported states. A future automatic interval would require fresh labeled development data; none is currently eligible.

Existing validation sets are protected prior evaluations, training images are not held-out calibration, and new candidate labels/physical groups are unverified. Temperature scaling and new support/rejection thresholds were therefore not fit. Raw confidence calibration is reported descriptively. Do not interpret raw softmax as real-world correctness probability.

No state grants safety clearance, chemical/B3/microbiological certification, resale eligibility or automatic publication. Unsupported is not hazardous. Missing/contradictory declarations and admin rejection remain independent triggers. Seller category correction cannot approve a listing. Inactive hazard/condition outputs are not authoritative evidence. Existing application rules and business profiles remain unchanged.

On the historical575 cohort, C accepts supported 290/303 (95.71%) versus D 286/303 (94.39%); unsupported acceptance changes 15/272 (5.51%) to 12/272 (4.41%). D increases manual review 270/575 (46.96%) to 277/575 (48.17%). This is a coverage/review tradeoff, not evidence for activation. Both C and D defer the six known plastic cases; no recovered acceptance or new hard-listing-rejection benefit is claimed. Source/code: ai/scripts/phase16_combined.py and the isolated experiment configuration.
