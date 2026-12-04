import type { MaterialCategory } from "../materials";

export const conditionLabels = [
  "visible_stains", "visible_dirt", "wet_appearance", "suspected_mold", "discoloration",
  "visible_decay", "physical_damage",
] as const;
export type ConditionLabel = (typeof conditionLabels)[number];

type ConditionResultBase = {
  modelVersion: string;
  materialCategory: MaterialCategory | "unknown";
  unassessedConditions: { label: ConditionLabel; reason: "unsupported" | "uncertain" | "not_observable" | "unknown" }[];
};

export type ConditionInferenceResult = ConditionResultBase & (
  | {
      analysisStatus: "completed" | "needs_review";
      conditions: { label: ConditionLabel; confidence: number; status: "suspected" | "not_detected" }[];
      inferenceMs: number;
      provider: "webgpu" | "wasm";
      requiresManualReview: boolean;
    }
  | {
      analysisStatus: "error" | "unavailable";
      conditions: [];
      requiresManualReview: true;
      error: { code: "model_unavailable" | "invalid_image" | "inference_failed" };
    }
);

export type ConditionObservationProvenance =
  | { source: "seller"; reportId: string; reportedAt: string; photoId?: string }
  | { source: "human_review"; reviewId: string; reviewerId: string; reviewedAt: string; photoId?: string }
  | {
      source: "model";
      modelVersion: string;
      photoId: string;
      assessedAt: string;
      provider: "webgpu" | "wasm";
    };

export type ConditionObservation = {
  label: ConditionLabel;
  provenance: ConditionObservationProvenance;
  notes?: string;
} & (
  | { status: "observed" | "not_observed" | "unknown" | "not_observable" }
  | { status: "not_assessed"; reason: "unsupported" | "insufficient_evidence" }
);

export type ConditionAssessmentInput = {
  materialCategory: MaterialCategory | "unknown";
  observations: readonly ConditionObservation[];
  modelAvailability: "available" | "unavailable" | "not_run";
};

export type ConditionAssessment = ConditionAssessmentInput & {
  missingConditions: readonly ConditionLabel[];
  manualReview:
    | { required: false }
    | {
        required: true;
        reasons: readonly ("missing_information" | "conflicting_observations" | "uncertain_condition" | "required_by_use")[];
      };
};
