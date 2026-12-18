import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { listingStatus, materialFields } from "./materialFields";
import { materialReport } from "./materialIntelligence";
import {
  adminDecision,
  aiClassifierResult,
  aiProcessingStatus,
  blacklistChecklist,
  clientOnnxAnalysis,
  deliveryMethod,
  materialCharacteristic,
  materialCleanliness,
  materialCondition,
  orderStatus,
  reportStatus,
  reportTargetType,
  saberCategory,
  saberListingStatus,
  safetyDecision,
  sellerVerificationStatus,
  upcyclingCache,
  userRole,
  userStatus,
} from "./lib/validators";

export default defineSchema({
  // =========================================================================
  // LEGACY TABLE (Phase 10 SABER compatibility, kept so existing tests stay green)
  // =========================================================================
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
    reviewerReport: v.optional(
      v.object({ report: materialReport, actor: v.string(), recordedAt: v.number() }),
    ),
    approvedSafetyPolicyVersion: v.optional(v.string()),
    submissionSafety: v.optional(
      v.object({
        status: v.union(
          v.literal("blocked"),
          v.literal("needs_review"),
          v.literal("no_known_policy_trigger"),
        ),
        policyVersion: v.string(),
      }),
    ),
  })
    .index("by_owner_request", ["owner", "requestId"])
    .index("by_owner", ["owner"])
    .index("by_status", ["status"])
    .index("by_status_policy", ["status", "approvedSafetyPolicyVersion"]),

  // =========================================================================
  // SABER BACKEND TABLES (Techcomfest 2027 · 5 Kategori · Seluruh Indonesia)
  // =========================================================================
  users: defineTable({
    name: v.string(),
    email: v.string(),
    passwordHash: v.string(),
    role: userRole,
    status: userStatus,
    province: v.string(),
    city: v.string(),
    district: v.optional(v.string()),
    lat: v.optional(v.number()),
    lng: v.optional(v.number()),
    whatsapp: v.string(),
    avatarUrl: v.optional(v.string()),
    onboarded: v.boolean(),
    emailVerified: v.optional(v.boolean()),
    emailVerifiedAt: v.optional(v.number()),
    buyerType: v.optional(
      v.union(
        v.literal("individu"),
        v.literal("umkm"),
        v.literal("perajin"),
        v.literal("industri"),
        v.literal("komunitas"),
      ),
    ),
    address: v.optional(v.string()),
    businessName: v.optional(v.string()),
    buyerInterests: v.optional(v.array(saberCategory)),
    isDemoAccount: v.optional(v.boolean()),
    demoKey: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_email", ["email"])
    .index("by_role", ["role"])
    .index("by_demoKey", ["demoKey"]),

  sessions: defineTable({
    userId: v.id("users"),
    tokenHash: v.string(),
    expiresAt: v.number(),
    revokedAt: v.optional(v.number()),
    sellerVerifiedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_tokenHash", ["tokenHash"])
    .index("by_user", ["userId"])
    .index("by_expiresAt", ["expiresAt"]),

  emailVerifications: defineTable({
    userId: v.id("users"),
    email: v.string(),
    codeHash: v.string(),
    tokenHash: v.string(),
    expiresAt: v.number(),
    attempts: v.number(),
    usedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_email", ["email"])
    .index("by_tokenHash", ["tokenHash"])
    .index("by_expiresAt", ["expiresAt"]),

  passwordResets: defineTable({
    userId: v.id("users"),
    email: v.string(),
    codeHash: v.string(),
    tokenHash: v.string(),
    expiresAt: v.number(),
    attempts: v.number(),
    usedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_email", ["email"])
    .index("by_tokenHash", ["tokenHash"])
    .index("by_expiresAt", ["expiresAt"]),

  sellerProfiles: defineTable({
    userId: v.id("users"),
    businessName: v.string(),
    businessType: v.string(),
    picName: v.string(),
    province: v.string(),
    city: v.string(),
    district: v.optional(v.string()),
    lat: v.optional(v.number()),
    lng: v.optional(v.number()),
    pickupAddress: v.string(),
    operationalHours: v.string(),
    description: v.optional(v.string()),
    verifiedBadge: v.boolean(),
    verificationStatus: v.optional(sellerVerificationStatus),
    verificationNote: v.optional(v.string()),
    reviewedBy: v.optional(v.id("users")),
    reviewedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_city", ["city"])
    .index("by_province", ["province"])
    .index("by_verificationStatus", ["verificationStatus"]),

  listings: defineTable({
    sellerId: v.id("users"),
    seedKey: v.optional(v.string()),
    title: v.string(),
    description: v.string(),
    category: saberCategory,
    characteristic: materialCharacteristic,
    jenisBahan: v.string(),
    condition: materialCondition,
    cleanliness: materialCleanliness,
    conditionNote: v.optional(v.string()),
    quantity: v.number(),
    stock: v.number(),
    unit: v.string(),
    minOrder: v.number(),
    pricePerUnit: v.number(),
    province: v.string(),
    city: v.string(),
    district: v.optional(v.string()),
    lat: v.optional(v.number()),
    lng: v.optional(v.number()),
    pickupAddress: v.string(),
    availableHours: v.optional(v.string()),
    intendedUse: v.optional(v.string()),
    photoIds: v.array(v.id("_storage")),
    photoUrls: v.optional(v.array(v.string())),
    requestId: v.optional(v.string()),
    generatedAt: v.optional(v.number()),
    deliveryMethods: v.array(deliveryMethod),
    localShippingFeeIdr: v.number(),
    intercityShippingFeeIdr: v.optional(v.number()),
    ttlHours: v.number(),
    expiresAt: v.optional(v.number()),
    status: saberListingStatus,
    safetyDecision: safetyDecision,
    flags: v.array(v.string()),
    blacklistChecklist: v.optional(blacklistChecklist),
    declaredFreeOfProhibited: v.boolean(),
    declarationPolicyVersion: v.string(),
    aiStatus: aiProcessingStatus,
    aiResult: v.optional(aiClassifierResult),
    clientOnnxAnalysis: v.optional(clientOnnxAnalysis),
    sellerCorrectedAi: v.optional(v.boolean()),
    rejectionReason: v.optional(v.string()),
    revisionNotes: v.optional(v.string()),
    reviewNotes: v.optional(v.string()),
    reviewerObservation: v.optional(materialReport),
    upcycling: v.optional(upcyclingCache),
    isSimulation: v.boolean(),
    publishedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_status", ["status"])
    .index("by_category_status", ["category", "status"])
    .index("by_seller", ["sellerId"])
    .index("by_province_status", ["province", "status"])
    .index("by_city_status", ["city", "status"])
    .index("by_status_expiresAt", ["status", "expiresAt"])
    .index("by_seller_request", ["sellerId", "requestId"])
    .index("by_seedKey", ["seedKey"]),

  orders: defineTable({
    orderCode: v.string(),
    requestId: v.string(),
    listingId: v.id("listings"),
    buyerId: v.id("users"),
    sellerId: v.id("users"),
    listingTitleSnapshot: v.string(),
    categorySnapshot: saberCategory,
    unitSnapshot: v.string(),
    sellerCitySnapshot: v.string(),
    sellerProvinceSnapshot: v.string(),
    qty: v.number(),
    unitPrice: v.number(),
    subtotal: v.number(),
    shippingFee: v.number(),
    total: v.number(),
    deliveryMethod: deliveryMethod,
    buyerCity: v.string(),
    buyerProvince: v.string(),
    shippingAddress: v.optional(v.string()),
    notes: v.optional(v.string()),
    paymentMethodLabel: v.optional(v.string()),
    estimatedDistanceKm: v.optional(v.number()),
    distanceSource: v.optional(
      v.union(
        v.literal("coordinates"),
        v.literal("city_lookup"),
        v.literal("manual"),
        v.literal("fallback"),
      ),
    ),
    paymentMode: v.literal("demo"),
    status: orderStatus,
    paymentExpiresAt: v.number(),
    createdAt: v.number(),
    paidAt: v.optional(v.number()),
    preparingAt: v.optional(v.number()),
    readyAt: v.optional(v.number()),
    completedAt: v.optional(v.number()),
    cancelledAt: v.optional(v.number()),
    cancelledBy: v.optional(v.union(v.literal("buyer"), v.literal("seller"), v.literal("system"))),
    cancelReason: v.optional(v.string()),
    isSimulation: v.boolean(),
  })
    .index("by_buyer", ["buyerId"])
    .index("by_seller", ["sellerId"])
    .index("by_status", ["status"])
    .index("by_listing", ["listingId"])
    .index("by_buyer_request", ["buyerId", "requestId"])
    .index("by_orderCode", ["orderCode"]),

  adminLogs: defineTable({
    adminId: v.id("users"),
    targetType: v.union(v.literal("listing"), v.literal("user"), v.literal("report")),
    targetId: v.string(),
    decision: adminDecision,
    reason: v.string(),
    matchedAiSuggestion: v.optional(v.boolean()),
    isSimulation: v.optional(v.boolean()),
    createdAt: v.number(),
  })
    .index("by_target", ["targetType", "targetId"])
    .index("by_admin", ["adminId"])
    .index("by_createdAt", ["createdAt"]),

  aiUsage: defineTable({
    userId: v.id("users"),
    windowStart: v.number(),
    count: v.number(),
  })
    .index("by_user_window", ["userId", "windowStart"])
    .index("by_windowStart", ["windowStart"]),

  favorites: defineTable({
    userId: v.id("users"),
    listingId: v.id("listings"),
    createdAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_user_listing", ["userId", "listingId"]),

  reports: defineTable({
    reporterId: v.id("users"),
    targetType: reportTargetType,
    targetId: v.string(),
    targetLabel: v.string(),
    reason: v.string(),
    status: reportStatus,
    resolutionNote: v.optional(v.string()),
    resolvedBy: v.optional(v.id("users")),
    resolvedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_status", ["status"])
    .index("by_reporter", ["reporterId"])
    .index("by_reporter_target", ["reporterId", "targetType", "targetId"]),

  rateLimits: defineTable({
    key: v.string(),
    windowStart: v.number(),
    count: v.number(),
  })
    .index("by_key", ["key"])
    .index("by_windowStart", ["windowStart"]),

  uploadedFiles: defineTable({
    storageId: v.id("_storage"),
    ownerId: v.id("users"),
    createdAt: v.number(),
  })
    .index("by_storageId", ["storageId"])
    .index("by_owner", ["ownerId"]),

  cartItems: defineTable({
    userId: v.id("users"),
    listingId: v.id("listings"),
    quantity: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_user_listing", ["userId", "listingId"]),

  notificationReads: defineTable({
    userId: v.id("users"),
    notifKey: v.string(),
    readAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_user_key", ["userId", "notifKey"]),

  reviews: defineTable({
    orderId: v.id("orders"),
    listingId: v.id("listings"),
    sellerId: v.id("users"),
    buyerId: v.id("users"),
    buyerNameSnapshot: v.string(),
    rating: v.number(),
    comment: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_listing", ["listingId"])
    .index("by_seller", ["sellerId"])
    .index("by_order", ["orderId"])
    .index("by_buyer", ["buyerId"]),
});
