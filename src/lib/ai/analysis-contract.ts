import { materialModelVersion } from "../materials";
import type { MaterialAnalysis } from "./material-classifier";
import { assessMaterialIntelligence } from "./material-intelligence";
import { knowledgeBase, recommendUpcycling, type UpcyclingInput } from "./upcycling";
import { suitabilityRules } from "./material-suitability";

export const aiSchemaVersion = "saber-ai-analysis-v1";

export function toClientOnnxAnalysis(analysis: MaterialAnalysis) {
  const common = { modelVersion: analysis.modelVersion, status: analysis.status, analyzedAt: analysis.analyzedAt };
  if (analysis.status === "error") return common;
  return { ...common, predictedCategory: analysis.predictedCategory, confidence: analysis.confidence,
    scores: analysis.scores, provider: analysis.provider, inferenceMs: analysis.inferenceMs };
}

export function createAiAnalysis(input: {
  analysisId: string;
  materialInput: UpcyclingInput;
  intendedUse?: string;
  classification?: MaterialAnalysis;
}) {
  if (!input.analysisId?.trim()) throw new TypeError("analysisId is required.");
  const legacy = assessMaterialIntelligence({ material: input.materialInput.material,
    quantity: input.materialInput.quantity, intendedUse: input.intendedUse, classification: input.classification });
  const upcycling = recommendUpcycling(input.materialInput);
  const category = legacy.confirmedCategory;
  const suitabilityAvailable = Object.values(suitabilityRules.profiles).some((profile) => profile.category === category);
  const upcyclingAvailable = knowledgeBase.some((recipe) => recipe.category === category);
  return {
    analysisId: input.analysisId,
    aiSchemaVersion,
    modelVersion: input.classification?.modelVersion ?? materialModelVersion,
    modelAvailability: !input.classification ? "not_requested" as const :
      input.classification.status === "error" ?
        input.classification.code === "model_unavailable" ? "unavailable" as const : "not_established" as const : "available" as const,
    activation: { materialClassifier: "local_development_only", experimentalModels: "inactive" } as const,
    predictionStatus: input.classification?.status ?? "not_requested",
    predictedCategory: input.classification && input.classification.status !== "error" ? input.classification.predictedCategory : null,
    rawModelConfidence: input.classification && input.classification.status !== "error" ? input.classification.confidence : null,
    sellerConfirmedCategory: category,
    categoryEvidence: input.materialInput.material.materialProvenance,
    conditionEvidence: { modelStatus: "unavailable", observations: input.materialInput.material.observations },
    coverage: { suitability: suitabilityAvailable ? "available" : "unavailable", upcycling: upcyclingAvailable ? "available" : "unavailable" },
    reviewActions: ["admin_review_required", ...(category === "unknown" ? ["confirm_material_category"] : []),
      ...(legacy.recommendationMode === "blocked" ? ["stop_processing"] : []),
      ...(!input.classification || input.classification.status !== "completed" ? ["manual_category_review"] : []),
      ...legacy.missingInformation.map(({ field }) => `supply:${field}`),
      ...legacy.conflicts.map((field) => `resolve:${field}`)],
    limitations: ["Raw confidence is uncalibrated; it is not a verified probability of correctness.",
      "Category prediction cannot establish absence of B3, chemical or infectious contamination.",
      "Seller and reviewer evidence requires server-side authentication and validation.",
      "This local advisory payload cannot approve or publish a listing.",
      ...(!suitabilityAvailable || !upcyclingAvailable ? ["No validated suitability profile or upcycling recipe for this category."] : [])],
    legacy,
    upcycling,
    publication: { autoPublish: false, adminReviewRequired: true } as const,
  };
}

export type AiAnalysis = ReturnType<typeof createAiAnalysis>;
