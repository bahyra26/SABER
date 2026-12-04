import { ConvexError, v } from "convex/values";
import { assessMaterialIntelligence, conditionLabels, materialFromReports, materialSafetyPolicy, riskIndicators,
  type RecordedMaterialReport } from "../src/lib/ai";
import { resolveEvidence } from "../src/lib/ai/material-safety";
import { reportConditionStatuses } from "../src/lib/ai/material-intelligence";
import type { Doc } from "./_generated/dataModel";

const riskValue = v.union(v.boolean(), v.null());
const conditionStatus = v.union(...reportConditionStatuses.map((status) => v.literal(status)));
const reportRisk = v.optional(riskValue);
const reportCondition = v.optional(conditionStatus);
export const materialReport = v.object({
  risks: v.optional(v.object(Object.fromEntries(riskIndicators.map((risk) => [risk, reportRisk])) as
    Record<(typeof riskIndicators)[number], typeof reportRisk>)),
  observations: v.optional(v.object(Object.fromEntries(conditionLabels.map((label) => [label, reportCondition])) as
    Record<(typeof conditionLabels)[number], typeof reportCondition>)),
  origin: v.optional(v.union(v.string(), v.null())),
  materialSubtype: v.optional(v.union(v.string(), v.null())),
  moisture: v.optional(v.union(v.literal("dry"), v.literal("damp"), v.literal("wet"), v.null())),
  storageDays: v.optional(v.union(v.number(), v.null())),
  storageConditions: v.optional(v.union(v.literal("protected"), v.literal("exposed"), v.null())),
  chemicalTreatment: v.optional(riskValue),
  previousPlasticUse: v.optional(v.union(v.literal("ordinary"), v.literal("chemical"), v.literal("medical"), v.null())),
});

type ListingEvidence = Pick<Doc<"materials">,
  "requestId" | "materialName" | "category" | "quantity" | "unit" | "createdAt" | "sellerReport" | "reviewerReport">;

export function listingMaterial(row: ListingEvidence) {
  const provenance = { source: "seller", reportId: row.requestId, reportedAt: new Date(row.createdAt).toISOString() } as const;
  const reports: RecordedMaterialReport[] = [];
  if (row.sellerReport) reports.push({ report: row.sellerReport, provenance });
  if (row.reviewerReport) {
    const { report, actor, recordedAt } = row.reviewerReport;
    reports.push({ report, provenance: { source: "human_review", reviewerId: actor,
      reviewId: row.requestId, reviewedAt: new Date(recordedAt).toISOString() } });
  }
  return materialFromReports({
    materialCategory: row.category, materialName: row.materialName, materialProvenance: provenance,
  }, reports);
}

export function listingGuard(row: ListingEvidence) {
  const material = listingMaterial(row);
  const result = assessMaterialIntelligence({ material, quantity: { value: row.quantity, unit: row.unit } });
  const subtype = resolveEvidence(material.materialSubtype?.map((entry) => entry.state === "known" ?
    { ...entry, value: entry.value.toLowerCase() } : entry));
  const conflicts = [...result.conflicts, ...(subtype.state === "conflicting" ? ["materialSubtype"] : [])];
  const status = result.safety.status === "blocked" ? "blocked" :
    result.manualReviewRequired || conflicts.length ? "needs_review" : "no_known_policy_trigger";
  return {
    status, policyVersion: result.safetyPolicyVersion, ruleIds: result.safety.triggers.map(({ rule }) => rule),
    missingFields: result.missingInformation.map(({ field }) => field), conflicts,
  } as const;
}

export function policyActive(version: string | undefined) {
  return version === materialSafetyPolicy.version;
}

export function canPublish(row: Doc<"materials">, version: string | undefined) {
  return policyActive(version) && row.status === "approved" && row.approvedSafetyPolicyVersion === version &&
    listingGuard(row).status === "no_known_policy_trigger";
}

export function validateListingEvidence(row: ListingEvidence) {
  try {
    return listingGuard(row);
  } catch (failure) {
    if (failure instanceof TypeError) throw new ConvexError(failure.message);
    throw failure;
  }
}
