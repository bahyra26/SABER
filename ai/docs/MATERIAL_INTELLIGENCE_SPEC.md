# SisaJadi material intelligence

SisaJadi helps buyers and processors assess reusable production leftovers from MSMEs. The unit of review is a photo of one material or identifiable lot. When a photo shows mixed materials or the subject is unclear, route it to human review.

| Task | Question | Evidence and output |
|---|---|---|
| Material category | What broad material is shown? | One of textile, wood, plastic, organic, or an explicit unresolved value. |
| Material type | What specific form or composition can be established? | A visible form such as sawdust or film. A composition such as PET or cotton requires a visible marking or supplier documentation. |
| Visual condition | What is visible on the material in this photo? | Multiple independent observations and a visual defect severity. Obscured areas stay unassessed. |
| Suitability | Does this lot meet a buyer's requirements for a particular use? | A future decision based on the intended use, verified material properties, condition, dimensions, and other documented criteria. A buyer or reviewer handles missing evidence. |

Keep category, type, and visual condition as separate outputs. A visual quality label describes the extent of visible defects. It does not establish strength, chemical content, contamination, spoilage, or biological safety. Treat discoloration as an appearance observation. A suitability decision that requires lab, supplier, or regulatory evidence must wait for that evidence.

Before designing a suitability score, define use-specific acceptance and rejection rules, evidence sources, how unknowns affect outcomes, and a reviewer process for overrides. Validate rules on held-out producer lots against independent buyer or expert judgments and check failure cases for each use. No score is implemented in Phase 2.8.

The deployment target is local training and evaluation, then ONNX Runtime Web in Next.js, with Convex for records. Store predictions separately from human annotations and retain the model version and confidence with any future prediction. The Phase 2.8 smoke checkpoint covers two categories only. See the [annotation guide](ANNOTATION_GUIDE.md) and [data gaps](DATASET_GAPS.md).
