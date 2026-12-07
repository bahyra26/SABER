import {
  experimentalConfidenceThreshold,
  materialModelCategories,
  materialModelVersion,
  type MaterialCategory,
  type MaterialModelVersion,
} from "../materials";

// Provisional review thresholds; these are not an out-of-distribution detector.
export const minimumCategoryMargin = 0.2;

export type VisualSafetyVerdict =
  | "safe_candidate"
  | "hazardous_b3"
  | "uncertain_or_unsupported";

export type VisualHazardKey =
  | "hazardous_chemical_b3"
  | "medical_waste"
  | "severe_decay_or_mold"
  | "unseparated_sharps_or_hazardous_metal"
  | "hazardous_packaging"
  | "illegal_goods";

export type VisualSafetySource = "onnx_safety_v1" | "gemini_vision";

export type PhotoVisualSafety = {
  verdict: VisualSafetyVerdict;
  hazardKeys: VisualHazardKey[];
  detectedObject?: string;
  reason: string;
  sources: VisualSafetySource[];
  suggestedCategory?: MaterialCategory | "unknown";
  confidence?: number;
};

export type VisualSafetySummary = {
  verdict: VisualSafetyVerdict;
  hazardKeys: VisualHazardKey[];
  hazardousPhotoIndices: number[];
  unsupportedPhotoIndices: number[];
  reasons: string[];
  sources: VisualSafetySource[];
};

export type MultiPhotoConsistency =
  | "consistent"
  | "inconsistent"
  | "uncertain_photo"
  | "hazardous_photo"
  | "partial_error";

export type PhotoAnalysisEntry = {
  photoIndex: number;
  photoLabel: string;
  visualSafety?: PhotoVisualSafety;
} & ({
  status: "completed" | "needs_review";
  predictedCategory: MaterialCategory;
  confidence: number;
  scores: { category: MaterialCategory; confidence: number }[];
  provider: "webgpu" | "wasm" | "gemini";
  inferenceMs: number;
} | {
  status: "error";
  code: "invalid_image" | "model_unavailable" | "inference_failed";
});

export type ClassificationEvidence = {
  modelVersion: string;
  status?: "completed" | "needs_review" | "error";
  predictedCategory?: MaterialCategory;
  confidence?: number;
  scores?: readonly { category: MaterialCategory; confidence: number }[];
  photoCount?: number;
  consistency?: MultiPhotoConsistency;
  disagreedCategories?: readonly MaterialCategory[];
  uncertainPhotoIndices?: readonly number[];
  visualSafetySummary?: VisualSafetySummary;
};

export function mergeVisualSafety(
  onnxSafety: PhotoVisualSafety | null | undefined,
  geminiSafety: PhotoVisualSafety | null | undefined,
): PhotoVisualSafety | undefined {
  if (!onnxSafety && !geminiSafety) return undefined;
  if (!onnxSafety) return geminiSafety ?? undefined;
  if (!geminiSafety) return onnxSafety;

  const sources = Array.from(new Set([...onnxSafety.sources, ...geminiSafety.sources]));
  const hazardKeys = Array.from(new Set([...onnxSafety.hazardKeys, ...geminiSafety.hazardKeys]));

  // Fail-closed: if EITHER ONNX safety-screening-v1 OR Gemini Vision flags a hazard, treat as hazardous_b3.
  if (
    onnxSafety.verdict === "hazardous_b3" ||
    geminiSafety.verdict === "hazardous_b3" ||
    hazardKeys.length > 0
  ) {
    const reasons = Array.from(
      new Set(
        [
          geminiSafety.verdict === "hazardous_b3" ? geminiSafety.reason : null,
          onnxSafety.verdict === "hazardous_b3" ? onnxSafety.reason : null,
        ].filter((v): v is string => Boolean(v)),
      ),
    );
    return {
      verdict: "hazardous_b3",
      hazardKeys,
      detectedObject: geminiSafety.detectedObject ?? onnxSafety.detectedObject,
      reason: reasons.join(" ") || "Terindikasi bahan berbahaya / B3 pada foto.",
      sources,
      suggestedCategory: "unknown",
      confidence: Math.max(geminiSafety.confidence ?? 0, onnxSafety.confidence ?? 0),
    };
  }

  // If Gemini explicitly marks uncertain/unsupported, force manual review.
  if (geminiSafety.verdict === "uncertain_or_unsupported") {
    return {
      verdict: "uncertain_or_unsupported",
      hazardKeys: [],
      detectedObject: geminiSafety.detectedObject ?? onnxSafety.detectedObject,
      reason: geminiSafety.reason,
      sources,
      suggestedCategory: "unknown",
      confidence: geminiSafety.confidence,
    };
  }

  // If Gemini confidently sees a safe candidate (>= 0.75) and ONNX only had a mild non-hazard unsupported flag,
  // prefer Gemini's higher-resolution assessment to prevent false yellows on clean materials.
  if (
    geminiSafety.verdict === "safe_candidate" &&
    (geminiSafety.confidence ?? 0) >= 0.75 &&
    onnxSafety.verdict === "uncertain_or_unsupported"
  ) {
    return {
      verdict: "safe_candidate",
      hazardKeys: [],
      detectedObject: geminiSafety.detectedObject,
      reason: geminiSafety.reason,
      sources,
      suggestedCategory: geminiSafety.suggestedCategory,
      confidence: geminiSafety.confidence,
    };
  }

  if (onnxSafety.verdict === "uncertain_or_unsupported") {
    return {
      verdict: "uncertain_or_unsupported",
      hazardKeys: [],
      detectedObject: geminiSafety.detectedObject ?? onnxSafety.detectedObject,
      reason: onnxSafety.reason,
      sources,
      suggestedCategory: geminiSafety.suggestedCategory ?? "unknown",
      confidence: onnxSafety.confidence,
    };
  }

  return {
    verdict: "safe_candidate",
    hazardKeys: [],
    detectedObject: geminiSafety.detectedObject ?? onnxSafety.detectedObject,
    reason: geminiSafety.reason || onnxSafety.reason,
    sources,
    suggestedCategory: geminiSafety.suggestedCategory ?? onnxSafety.suggestedCategory,
    confidence: geminiSafety.confidence ?? onnxSafety.confidence,
  };
}

function summarizeVisualSafety(
  entries: readonly PhotoAnalysisEntry[],
): VisualSafetySummary | undefined {
  const screened = entries.filter(
    (entry): entry is PhotoAnalysisEntry & { visualSafety: PhotoVisualSafety } =>
      Boolean(entry.visualSafety),
  );
  if (screened.length === 0) return undefined;

  const hazardousPhotoIndices: number[] = [];
  const unsupportedPhotoIndices: number[] = [];
  const hazardKeys = new Set<VisualHazardKey>();
  const reasons: string[] = [];
  const sources = new Set<VisualSafetySource>();

  for (const entry of screened) {
    const vs = entry.visualSafety;
    for (const s of vs.sources) sources.add(s);
    for (const k of vs.hazardKeys) hazardKeys.add(k);
    if (vs.verdict === "hazardous_b3") {
      hazardousPhotoIndices.push(entry.photoIndex);
      const objLabel = vs.detectedObject ? ` (${vs.detectedObject})` : "";
      reasons.push(`${entry.photoLabel}${objLabel}: ${vs.reason}`);
    } else if (vs.verdict === "uncertain_or_unsupported") {
      unsupportedPhotoIndices.push(entry.photoIndex);
      const objLabel = vs.detectedObject ? ` (${vs.detectedObject})` : "";
      reasons.push(`${entry.photoLabel}${objLabel}: ${vs.reason}`);
    }
  }

  const verdict: VisualSafetyVerdict =
    hazardousPhotoIndices.length > 0
      ? "hazardous_b3"
      : unsupportedPhotoIndices.length > 0
        ? "uncertain_or_unsupported"
        : "safe_candidate";

  return {
    verdict,
    hazardKeys: Array.from(hazardKeys),
    hazardousPhotoIndices,
    unsupportedPhotoIndices,
    reasons: Array.from(new Set(reasons)),
    sources: Array.from(sources),
  };
}

export function assessClassification(input: ClassificationEvidence) {
  const review = (
    reason:
      | "model_error"
      | "unsupported_model"
      | "missing_scores"
      | "invalid_scores"
      | "similar_scores"
      | "low_confidence"
      | "manual_review"
      | "inconsistent_photos"
      | "uncertain_photo"
      | "hazardous_photo"
      | "partial_photo_error",
  ) => ({ status: "needs_review" as const, reason });
  if (input.visualSafetySummary?.verdict === "hazardous_b3") return review("hazardous_photo");
  if (input.consistency === "hazardous_photo") return review("hazardous_photo");
  if (input.status === "error") return review("model_error");
  if (!Object.hasOwn(materialModelCategories, input.modelVersion)) return review("unsupported_model");
  const expected: readonly MaterialCategory[] =
    materialModelCategories[input.modelVersion as MaterialModelVersion];
  if (!input.scores) return review("missing_scores");
  const scores = [...input.scores].sort((a, b) => b.confidence - a.confidence);
  if (
    scores.length !== expected.length ||
    new Set(scores.map((score) => score.category)).size !== expected.length ||
    scores.some(
      (score) =>
        !expected.includes(score.category) ||
        !Number.isFinite(score.confidence) ||
        score.confidence < 0 ||
        score.confidence > 1,
    ) ||
    Math.abs(scores.reduce((sum, score) => sum + score.confidence, 0) - 1) > 1e-4 ||
    scores[0]?.category !== input.predictedCategory ||
    typeof input.confidence !== "number" ||
    !Number.isFinite(input.confidence) ||
    Math.abs(scores[0].confidence - input.confidence) > 1e-6
  )
    return review("invalid_scores");
  if (input.visualSafetySummary?.verdict === "uncertain_or_unsupported") {
    return review("uncertain_photo");
  }
  if (input.consistency === "inconsistent") return review("inconsistent_photos");
  if (input.consistency === "partial_error") return review("partial_photo_error");
  if (input.consistency === "uncertain_photo") return review("uncertain_photo");
  if (scores[0].confidence - scores[1].confidence < minimumCategoryMargin) {
    return review("similar_scores");
  }
  if (scores[0].confidence < experimentalConfidenceThreshold) return review("low_confidence");
  if (input.status === "needs_review") return review("manual_review");
  return { status: "completed" as const, reason: null };
}

export type AggregatedMaterialAnalysis = {
  modelVersion: MaterialModelVersion;
  analyzedAt: number;
  visualSafetySummary?: VisualSafetySummary;
} & ({
  status: "completed" | "needs_review";
  predictedCategory: MaterialCategory;
  confidence: number;
  scores: { category: MaterialCategory; confidence: number }[];
  provider: "webgpu" | "wasm" | "gemini";
  inferenceMs: number;
  photoCount?: number;
  photoAnalyses?: PhotoAnalysisEntry[];
  consistency?: MultiPhotoConsistency;
  disagreedCategories?: MaterialCategory[];
  uncertainPhotoIndices?: number[];
} | {
  status: "error";
  code: "invalid_image" | "model_unavailable" | "inference_failed";
  photoCount?: number;
  photoAnalyses?: PhotoAnalysisEntry[];
  consistency?: MultiPhotoConsistency;
});

export function buildGeminiFallbackScores(
  predictedCategory: MaterialCategory,
  rawConfidence?: number,
  modelVersion: MaterialModelVersion = materialModelVersion,
): { category: MaterialCategory; confidence: number }[] {
  const categories = materialModelCategories[modelVersion];
  const topConfidence = Number(
    Math.max(0.5, Math.min(0.98, Number.isFinite(rawConfidence) ? (rawConfidence as number) : 0.85)).toFixed(4),
  );
  const others = categories.filter((c) => c !== predictedCategory);
  const perOther = Number(((1 - topConfidence) / Math.max(1, others.length)).toFixed(4));
  const scores: { category: MaterialCategory; confidence: number }[] = [
    { category: predictedCategory, confidence: topConfidence },
  ];
  let running = topConfidence;
  others.forEach((category, idx) => {
    const val =
      idx === others.length - 1
        ? Number(Math.max(0, 1 - running).toFixed(4))
        : perOther;
    running += val;
    scores.push({ category, confidence: val });
  });
  return scores.sort((a, b) => b.confidence - a.confidence);
}

export function aggregatePhotoAnalyses(
  entries: readonly PhotoAnalysisEntry[],
  modelVersion: MaterialModelVersion = materialModelVersion,
  analyzedAt = Date.now(),
): AggregatedMaterialAnalysis {
  if (entries.length === 0) {
    return {
      status: "error",
      code: "invalid_image",
      modelVersion,
      analyzedAt,
      photoCount: 0,
      photoAnalyses: [],
    };
  }
  const photoAnalyses = [...entries];
  const visualSafetySummary = summarizeVisualSafety(photoAnalyses);
  const hasHazardousVisual = visualSafetySummary?.verdict === "hazardous_b3";
  const hasUnsupportedVisual = visualSafetySummary?.verdict === "uncertain_or_unsupported";

  if (photoAnalyses.length === 1) {
    const first = photoAnalyses[0];
    if (first.status === "error") {
      return {
        status: "error",
        code: first.code,
        modelVersion,
        analyzedAt,
        photoCount: 1,
        photoAnalyses,
        consistency: hasHazardousVisual ? "hazardous_photo" : "partial_error",
        ...(visualSafetySummary ? { visualSafetySummary } : {}),
      };
    }
    const singleStatus: "completed" | "needs_review" =
      hasHazardousVisual || hasUnsupportedVisual || first.status === "needs_review"
        ? "needs_review"
        : "completed";
    const singleConsistency: MultiPhotoConsistency = hasHazardousVisual
      ? "hazardous_photo"
      : singleStatus === "needs_review"
        ? "uncertain_photo"
        : "consistent";
    return {
      status: singleStatus,
      predictedCategory: first.predictedCategory,
      confidence: first.confidence,
      scores: first.scores,
      provider: first.provider,
      inferenceMs: first.inferenceMs,
      modelVersion,
      analyzedAt,
      photoCount: 1,
      photoAnalyses,
      consistency: singleConsistency,
      ...(singleConsistency === "uncertain_photo" ? { uncertainPhotoIndices: [first.photoIndex] } : {}),
      ...(visualSafetySummary ? { visualSafetySummary } : {}),
    };
  }

  const valid = photoAnalyses.filter(
    (entry): entry is Extract<PhotoAnalysisEntry, { status: "completed" | "needs_review" }> =>
      entry.status !== "error",
  );
  const errored = photoAnalyses.filter(
    (entry): entry is Extract<PhotoAnalysisEntry, { status: "error" }> => entry.status === "error",
  );
  if (valid.length === 0) {
    return {
      status: "error",
      code: errored[0]?.code ?? "inference_failed",
      modelVersion,
      analyzedAt,
      photoCount: photoAnalyses.length,
      photoAnalyses,
      consistency: hasHazardousVisual ? "hazardous_photo" : "partial_error",
      ...(visualSafetySummary ? { visualSafetySummary } : {}),
    };
  }

  const expectedCategories = materialModelCategories[modelVersion];
  const sums = new Map<MaterialCategory, number>();
  for (const cat of expectedCategories) sums.set(cat, 0);
  for (const item of valid) {
    for (const score of item.scores) {
      sums.set(score.category, (sums.get(score.category) ?? 0) + score.confidence);
    }
  }
  const rawTotal = Array.from(sums.values()).reduce((acc, v) => acc + v, 0);
  const averagedScores = expectedCategories
    .map((category) => ({
      category,
      confidence: rawTotal > 0 ? (sums.get(category) ?? 0) / rawTotal : 1 / expectedCategories.length,
    }))
    .sort((a, b) => b.confidence - a.confidence);

  const top = averagedScores[0];
  const uniqueCategories = Array.from(new Set(valid.map((v) => v.predictedCategory)));
  const uncertainPhotoIndices = Array.from(
    new Set([
      ...valid.filter((v) => v.status === "needs_review").map((v) => v.photoIndex),
      ...(visualSafetySummary?.unsupportedPhotoIndices ?? []),
    ]),
  ).sort((a, b) => a - b);

  const consistency: MultiPhotoConsistency = hasHazardousVisual
    ? "hazardous_photo"
    : uniqueCategories.length > 1
      ? "inconsistent"
      : errored.length > 0
        ? "partial_error"
        : uncertainPhotoIndices.length > 0 || hasUnsupportedVisual
          ? "uncertain_photo"
          : "consistent";
  const disagreedCategories = uniqueCategories.length > 1 ? uniqueCategories : undefined;

  const decision = assessClassification({
    modelVersion,
    predictedCategory: top.category,
    confidence: top.confidence,
    scores: averagedScores,
    photoCount: photoAnalyses.length,
    consistency,
    disagreedCategories,
    ...(uncertainPhotoIndices.length > 0 ? { uncertainPhotoIndices } : {}),
    ...(visualSafetySummary ? { visualSafetySummary } : {}),
  });

  const totalInferenceMs = valid.reduce((acc, item) => acc + item.inferenceMs, 0);
  const provider: "webgpu" | "wasm" | "gemini" = valid.every((item) => item.provider === "gemini")
    ? "gemini"
    : valid.every((item) => item.provider === "webgpu")
      ? "webgpu"
      : "wasm";

  return {
    status: decision.status,
    predictedCategory: top.category,
    confidence: top.confidence,
    scores: averagedScores,
    provider,
    inferenceMs: totalInferenceMs,
    modelVersion,
    analyzedAt,
    photoCount: photoAnalyses.length,
    photoAnalyses,
    consistency,
    ...(disagreedCategories ? { disagreedCategories } : {}),
    ...(uncertainPhotoIndices.length > 0 ? { uncertainPhotoIndices } : {}),
    ...(visualSafetySummary ? { visualSafetySummary } : {}),
  };
}
