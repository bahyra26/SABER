import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { listingStatus, materialFields } from "./materialFields";
import { materialReport } from "./materialIntelligence";

export default defineSchema({
  materials: defineTable({
    ...materialFields,
    owner: v.string(),
    requestId: v.string(),
    photoId: v.id("_storage"),
    status: listingStatus,
    sellerCorrected: v.optional(v.boolean()),
    createdAt: v.number(),
    reviewedAt: v.optional(v.number()),
    reviewedBy: v.optional(v.string()),
    sellerReport: v.optional(materialReport),
    reviewerReport: v.optional(v.object({ report: materialReport, actor: v.string(), recordedAt: v.number() })),
    approvedSafetyPolicyVersion: v.optional(v.string()),
    submissionSafety: v.optional(v.object({
      status: v.union(v.literal("blocked"), v.literal("needs_review"), v.literal("no_known_policy_trigger")),
      policyVersion: v.string(),
    })),
  })
    .index("by_owner_request", ["owner", "requestId"])
    .index("by_owner", ["owner"])
    .index("by_status", ["status"])
    .index("by_status_policy", ["status", "approvedSafetyPolicyVersion"]),
});
