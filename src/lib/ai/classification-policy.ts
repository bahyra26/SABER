import {
  experimentalConfidenceThreshold,
  materialModelCategories,
  type MaterialCategory,
  type MaterialModelVersion,
} from "../materials";

// Provisional review thresholds; these are not an out-of-distribution detector.
export const minimumCategoryMargin = 0.2;

export type ClassificationEvidence = {
  modelVersion: string;
  status?: "completed" | "needs_review" | "error";
  predictedCategory?: MaterialCategory;
  confidence?: number;
  scores?: readonly { category: MaterialCategory; confidence: number }[];
};

export function assessClassification(input: ClassificationEvidence) {
  const review = (reason: "model_error" | "unsupported_model" | "missing_scores" |
    "invalid_scores" | "similar_scores" | "low_confidence" | "manual_review") =>
    ({ status: "needs_review" as const, reason });
  if (input.status === "error") return review("model_error");
  if (!Object.hasOwn(materialModelCategories, input.modelVersion)) return review("unsupported_model");
  const expected: readonly MaterialCategory[] = materialModelCategories[input.modelVersion as MaterialModelVersion];
  if (!input.scores) return review("missing_scores");
  const scores = [...input.scores].sort((a, b) => b.confidence - a.confidence);
  if (scores.length !== expected.length || new Set(scores.map((score) => score.category)).size !== expected.length ||
      scores.some((score) => !expected.includes(score.category) || !Number.isFinite(score.confidence) ||
        score.confidence < 0 || score.confidence > 1) ||
      Math.abs(scores.reduce((sum, score) => sum + score.confidence, 0) - 1) > 1e-4 ||
      scores[0]?.category !== input.predictedCategory || typeof input.confidence !== "number" || !Number.isFinite(input.confidence) ||
      Math.abs(scores[0].confidence - input.confidence) > 1e-6) return review("invalid_scores");
  if (scores[0].confidence - scores[1].confidence < minimumCategoryMargin) return review("similar_scores");
  if (scores[0].confidence < experimentalConfidenceThreshold) return review("low_confidence");
  if (input.status === "needs_review") return review("manual_review");
  return { status: "completed" as const, reason: null };
}
