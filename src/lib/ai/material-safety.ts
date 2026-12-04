import type { ConditionObservationProvenance } from "./material-condition";

export type EvidenceProvenance = Exclude<ConditionObservationProvenance, { source: "model" }>;
export type Evidence<T> = { provenance: EvidenceProvenance } & (
  | { state: "known"; value: T }
  | { state: "unknown" | "not_assessed" }
);

export const riskIndicators = [
  "medical_waste", "sharps", "hazardous_chemical_residue", "unknown_chemical_container",
  "potential_contamination", "prohibited_material", "other_safety_concern",
] as const;
export type RiskIndicator = (typeof riskIndicators)[number];
export type Moderation = {
  status: "pending_review" | "approved" | "rejected";
  recordId: string;
};
export type SafetyStatus = "no_known_policy_trigger" | "needs_review" | "blocked";
type Severity = Exclude<SafetyStatus, "no_known_policy_trigger">;

export type PolicyTrigger = {
  rule: string;
  status: Severity;
  message: string;
  evidence: readonly EvidenceProvenance[];
  moderationRecordId?: string;
};

export type MaterialSafetyInput = {
  risks: Partial<Record<RiskIndicator, readonly Evidence<boolean>[]>>;
  moderation?: Moderation;
};

export type SafetyAssessment = {
  status: SafetyStatus;
  triggers: PolicyTrigger[];
  missingInformation: RiskIndicator[];
  requiresManualReview: boolean;
};

const review: Severity = "needs_review";
export type MaterialSafetyPolicy = {
  version: string;
  indicators: Record<RiskIndicator, { status: Severity; label: string }>;
};

export const materialSafetyPolicy = {
  version: "sisa-safety-v1",
  indicators: {
    medical_waste: { status: "blocked", label: "limbah medis" },
    sharps: { status: "blocked", label: "benda tajam berbahaya" },
    hazardous_chemical_residue: { status: "blocked", label: "residu bahan kimia berbahaya" },
    unknown_chemical_container: { status: review, label: "wadah dengan riwayat bahan kimia yang tidak jelas" },
    potential_contamination: { status: review, label: "potensi kontaminasi" },
    prohibited_material: { status: "blocked", label: "material yang ditandai terlarang" },
    other_safety_concern: { status: review, label: "kekhawatiran keselamatan lainnya" },
  },
} as const satisfies MaterialSafetyPolicy;

export function invalid(field: string): never {
  throw new TypeError(`Data asesmen tidak valid (${field}).`);
}

export function textValue(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 500;
}

export function validateProvenance(value: ConditionObservationProvenance, field: string) {
  if (!value || typeof value !== "object") invalid(field);
  const validDate = (date: unknown) => typeof date === "string" &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(date) &&
    Number.isFinite(Date.parse(date));
  if (value.source === "seller" && textValue(value.reportId) && validDate(value.reportedAt)) return;
  if (value.source === "human_review" && textValue(value.reviewId) && textValue(value.reviewerId) &&
      validDate(value.reviewedAt)) return;
  if (value.source === "model" && textValue(value.modelVersion) && textValue(value.photoId) &&
      validDate(value.assessedAt) && ["webgpu", "wasm"].includes(value.provider)) return;
  invalid(field);
}

export function validateEvidence<T>(
  items: readonly Evidence<T>[] | undefined, accepts: (value: T) => boolean, field: string,
) {
  if (items === undefined) return;
  if (!Array.isArray(items)) invalid(field);
  for (const item of items) {
    if (!item || !["known", "unknown", "not_assessed"].includes(item.state) ||
        !["seller", "human_review"].includes(item.provenance?.source)) invalid(field);
    validateProvenance(item.provenance, field);
    if (item.state === "known" ? !accepts(item.value) : "value" in item) invalid(field);
  }
}

export function resolveEvidence<T>(items: readonly Evidence<T>[] = []) {
  const meaningful = items.flatMap((item) => item.state === "known" ? [item.value] : []);
  const values = [...new Set(meaningful)];
  const evidence = items.map((item) => item.provenance);
  if (values.length > 1) return { state: "conflicting", evidence } as const;
  if (values.length === 1) return { state: "known", value: values[0], evidence } as const;
  const state = items.length && items.every((item) => item.state === "not_assessed") ? "not_assessed" : "unknown";
  return { state, evidence } as const;
}

export function assessMaterialSafety(
  input: MaterialSafetyInput, policy: MaterialSafetyPolicy = materialSafetyPolicy,
): SafetyAssessment {
  if (!input || !input.risks || typeof input.risks !== "object" || Array.isArray(input.risks)) invalid("indikator risiko");
  if (Object.keys(input.risks).some((key) => !riskIndicators.some((risk) => risk === key))) invalid("indikator risiko");
  if (input.moderation !== undefined && (!input.moderation || !textValue(input.moderation.recordId) ||
      !["pending_review", "approved", "rejected"].includes(input.moderation.status))) invalid("moderasi");

  const triggers: PolicyTrigger[] = [];
  const missingInformation: RiskIndicator[] = [];
  for (const risk of riskIndicators) {
    const items = input.risks[risk] ?? [];
    validateEvidence(input.risks[risk], (value) => typeof value === "boolean", risk);
    const result = resolveEvidence(items);
    const { status, label } = policy.indicators[risk];
    const positive = items.filter((item) => item.state === "known" && item.value);
    if (positive.length) triggers.push({
      rule: risk, status, message: `Ada laporan atau observasi tentang ${label}.`,
      evidence: positive.map((item) => item.provenance),
    });
    if (result.state === "conflicting") triggers.push({
      rule: `conflict:${risk}`, status: review, message: `Informasi tentang ${label} bertentangan.`, evidence: result.evidence,
    });
    if (result.state === "unknown" || result.state === "not_assessed") {
      missingInformation.push(risk);
      triggers.push({
        rule: `missing:${risk}`, status: review, message: `Informasi tentang ${label} belum cukup.`, evidence: result.evidence,
      });
    }
  }
  if (input.moderation?.status === "rejected") triggers.push({
    rule: "moderator_rejected", status: "blocked", message: "Moderator telah menolak listing ini.",
    evidence: [], moderationRecordId: input.moderation.recordId,
  });
  return { ...summarizePolicy(triggers), missingInformation };
}

export function summarizePolicy(triggers: PolicyTrigger[]) {
  const status: SafetyStatus = triggers.some((item) => item.status === "blocked") ? "blocked" :
    triggers.length ? "needs_review" : "no_known_policy_trigger";
  return { status, triggers, requiresManualReview: status === "needs_review" ||
    triggers.some((item) => item.status === "needs_review" && !item.rule.startsWith("missing:")) };
}
