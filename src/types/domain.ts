import type { MaterialAnalysis, MaterialIntelligenceResult, MaterialReport } from "../lib/ai";
import type { MaterialCategory, SellerCategory } from "../lib/materials";

export type Role = "seller" | "buyer" | "admin";
export type Category = SellerCategory;
export type DeliveryMethod =
  | "pickup"
  | "local_courier"
  | "instant_local"
  | "same_day_local"
  | "intercity_expedition";
export type MaterialCharacteristics = "perishable" | "dry_durable" | "prohibited" | "unknown";
export type ImpactPeriod = "all" | "7d" | "30d";
export type BlacklistKey =
  | "hazardous_chemical_b3"
  | "medical_waste"
  | "severe_decay_or_mold"
  | "unseparated_sharps_or_hazardous_metal"
  | "hazardous_packaging"
  | "illegal_goods";
export type BlacklistSignalState = "absent" | "present" | "suspected_or_unknown";
export type RevisedBlacklistChecklist = Partial<Record<BlacklistKey, BlacklistSignalState>>;
export type BuyerType = "individu" | "umkm" | "perajin" | "industri" | "komunitas";

export type PolicyOverlayResult = {
  version: string;
  isSimulatedOverlay: true;
  status: "eligible" | "needs_review" | "blocked";
  characteristics: MaterialCharacteristics;
  autoExpiryMs: number | null;
  autoExpiryLabel: string;
  allowedDeliveryMethods: DeliveryMethod[];
  deliveryPolicyReason: string;
  blockedReasons: string[];
  reviewReasons: string[];
  rulesetDiffNotes: string[];
};

export type ImpactCategoryBreakdown = {
  category: MaterialCategory;
  label: string;
  kgDiverted: number;
  estimatedCo2SavedKg: number;
  completedOrders: number;
  estimatedRevenueIdr: number;
  activeListings: number;
};

export type ImpactSummary = {
  completedOrderCount: number;
  transferredKnownWeightKg: number | null;
  estimatedCo2SavedKg?: number | null;
  ordersWithKnownWeight: number;
  itemsWithUnknownWeight: number;
  estimatedSellerRevenueIdr: number | null;
  activeSellersCount?: number;
  activeListingsCount?: number;
  activeCitiesCount?: number;
  totalAvailableStockKg?: number;
  byCategory?: ImpactCategoryBreakdown[];
  topCities?: { city: string; province: string; orders: number }[];
  methodologyNote?: string;
  mode: "simulated" | "real";
  period: ImpactPeriod;
  periodStart: number | null;
  periodEnd: number;
};

export type ListingStatus =
  | "draft"
  | "pending_review"
  | "revision_required"
  | "published"
  | "rejected"
  | "inactive"
  | "sold_out"
  | "expired";

export type OrderStatus =
  | "pending_payment"
  | "paid"
  | "accepted"
  | "preparing"
  | "ready"
  | "handed_over"
  | "completed"
  | "cancelled"
  | "rejected";

export type PaymentStatus =
  | "pending"
  | "paid"
  | "failed"
  | "expired"
  | "refund_pending"
  | "refunded";

export type SellerApprovalStatus = "none" | "pending" | "approved" | "rejected";

export type UserVM = {
  id: string;
  role: Role;
  name: string;
  email: string;
  emailVerified?: boolean;
  emailVerifiedAt?: number | null;
  phone?: string;
  avatarUrl?: string;
  profileCompleted: boolean;
  buyerProfileCompleted?: boolean;
  sellerProfileCompleted?: boolean;
  sellerApprovalStatus?: SellerApprovalStatus;
  sellerVerificationNote?: string;
  status: "active" | "suspended";
  buyerType?: BuyerType;
  businessName?: string;
  businessType?: string;
  picName?: string;
  province?: string;
  city?: string;
  district?: string;
  lat?: number;
  lng?: number;
  address?: string;
  pickupLocation?: string;
  operationalHours?: string;
  description?: string;
  materialInterests?: MaterialCategory[];
  suspensionReason?: string;
};

export type EmailVerificationStatusVM = {
  email: string;
  emailVerified: boolean;
  emailVerifiedAt: number | null;
  hasPendingCode: boolean;
  pendingExpiresAt: number | null;
  canResendAt: number;
};

export type EmailVerificationDeliveryVM = {
  sent: boolean;
  expiresAt: number;
  cooldownSeconds: number;
  deliveryMode: "resend" | "demo";
  demoCode?: string;
  demoToken?: string;
  notice?: string;
};

export type AuthDeliveryNotice = {
  email?: string;
  deliveryMode?: "resend" | "demo";
  demoCode?: string;
  demoToken?: string;
  notice?: string;
};

export type PublicSellerVM = {
  id: string;
  businessName: string;
  businessType?: string;
  province?: string;
  city: string;
  operationalHours?: string;
  description?: string;
  verifiedBadge?: boolean;
  activeListingsCount: number;
  completedOrdersCount?: number;
  successRatePercent?: number | null;
  averageRating?: number | null;
  reviewCount?: number;
  joinedAt?: number | null;
};

export type ReviewVM = {
  id: string;
  orderId: string;
  listingId: string;
  sellerId: string;
  buyerName: string;
  rating: number;
  comment: string;
  verifiedPurchase: boolean;
  createdAt: number;
};

export type ListingReviewsSummaryVM = {
  listingId: string;
  averageRating: number | null;
  reviewCount: number;
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
  items: ReviewVM[];
};

export type ReviewerReportRecord = {
  report: MaterialReport;
  actorId: string;
  actorName: string;
  recordedAt: number;
  notes?: string;
};

export type MaterialVM = {
  id: string;
  sellerId: string;
  sellerName: string;
  name: string;
  description: string;
  category: Category;
  subtype?: string;
  imageUrls: string[];
  quantity: number;
  unit: string;
  pricePerUnit: number;
  minimumOrder: number;
  city: string;
  pickupAddress: string;
  availableHours: string;
  deliveryMethods: DeliveryMethod[];
  status: ListingStatus;
  characteristics: MaterialCharacteristics;
  generatedAt: number | null;
  uploadedAt: number | null;
  policyVersion: string | null;
  canPurchase: boolean;
  declaredFreeOfProhibitedMaterials: boolean;
  declarationPolicyVersion: string | null;
  declaredAt: number | null;
  sellerBlacklistChecklist?: RevisedBlacklistChecklist;
  reviewerBlacklistChecklist?: RevisedBlacklistChecklist;
  policyOverlay: PolicyOverlayResult;
  expiresAt: number | null;
  createdAt: number;
  updatedAt: number;
  conditionNote: string;
  analysis?: MaterialAnalysis;
  sellerCorrected: boolean | null;
  sellerReport?: MaterialReport;
  reviewerReport?: ReviewerReportRecord;
  adminNote?: string;
  rejectionReason?: string;
  approvedPolicyVersion?: string;
  intendedUse?: string;
  soldCount?: number;
  averageRating?: number | null;
  reviewCount?: number;
  intelligence: MaterialIntelligenceResult;
  version: number;
};

export type PublicExpiredMaterialVM = {
  id: string;
  sellerId: string;
  sellerName: string;
  name: string;
  category: Category;
  subtype?: string;
  imageUrls: string[];
  quantity: number;
  unit: string;
  pricePerUnit: number;
  city: string;
  characteristics: MaterialCharacteristics;
  expiresAt: number | null;
  status: "expired";
  canPurchase: false;
};

export type CartItemVM = {
  id: string;
  materialId: string;
  sellerId: string;
  sellerName: string;
  materialName: string;
  category: Category;
  imageUrl: string;
  quantity: number;
  unit: string;
  pricePerUnit: number;
  minimumOrder: number;
  availableStock: number;
  city: string;
  status: ListingStatus;
  expiresAt: number | null;
};

export type CartGroupVM = {
  sellerId: string;
  sellerName: string;
  city: string;
  items: CartItemVM[];
  subtotal: number;
};

export type CartVM = {
  groups: CartGroupVM[];
  totalItems: number;
  totalAmount: number;
};

export type CheckoutDraftVM = {
  id: string;
  sellerId: string;
  sellerName: string;
  city: string;
  items: CartItemVM[];
  subtotal: number;
  createdAt: number;
};

export type DeliveryOptionVM = {
  method: DeliveryMethod;
  label: string;
  allowed: boolean;
  fee: number;
  reason?: string;
  scheduleHint: string;
  distanceKm?: number | null;
  distanceSource?: "coordinates" | "city_lookup" | "manual" | "fallback";
};

export type PaymentMethodVM = {
  id: string;
  label: string;
  description: string;
  isDemoSimulation: boolean;
};

export type OrderTimelineEvent = {
  key: string;
  label: string;
  at: number;
  actorRole: Role | "system";
  note?: string;
};

export type OrderVM = {
  id: string;
  sellerId: string;
  sellerName: string;
  sellerWhatsapp?: string | null;
  buyerId: string;
  buyerName: string;
  buyerPhone: string;
  city: string;
  items: CartItemVM[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  deliveryMethod: DeliveryMethod;
  deliveryAddress?: string;
  pickupSchedule?: string;
  estimatedDistanceKm?: number | null;
  paymentMethodId: string;
  paymentMethodLabel: string;
  paymentMode: "simulated";
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  cancelReason?: string;
  rejectionReason?: string;
  timeline: OrderTimelineEvent[];
  createdAt: number;
  updatedAt: number;
};

export type TransactionVM = {
  id: string;
  orderId: string;
  sellerId: string;
  buyerName: string;
  materialSummary: string;
  grossAmount: number;
  deliveryFee: number;
  netAmount: number;
  status: "pending" | "settled" | "cancelled";
  createdAt: number;
};

export type NotificationVM = {
  id: string;
  userId: string;
  title: string;
  body: string;
  href?: string;
  read: boolean;
  createdAt: number;
};

export type ReportVM = {
  id: string;
  reporterId: string;
  reporterName: string;
  targetType: "material" | "order" | "user";
  targetId: string;
  targetLabel: string;
  reason: string;
  status: "open" | "resolved" | "dismissed";
  resolutionNote?: string;
  createdAt: number;
  resolvedAt?: number;
};

export type AuditLogVM = {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: Role;
  action: string;
  entityType: "material" | "user" | "order" | "report" | "policy";
  entityId: string;
  reason?: string;
  createdAt: number;
};

export type PolicyStatusVM = {
  safetyPolicyVersion: string;
  suitabilityRulesetVersion: string;
  upcyclingRulesetVersion: string;
  knowledgeBaseVersion: string;
  activeServerPolicyVersion: string | null;
  activationEnabled: boolean;
  notes: string;
};

export type SellerDashboardVM = {
  activeCount: number;
  pendingCount: number;
  revisionOrRejectedCount: number;
  newOrdersCount: number;
  expiringSoonCount: number;
  settledRevenueIdr: number;
  impact: ImpactSummary;
  recentMaterials: MaterialVM[];
  recentOrders: OrderVM[];
};

export type SellerApplicationVM = {
  userId: string;
  userName: string;
  userEmail: string;
  emailVerified: boolean;
  userStatus: "active" | "suspended";
  userRole: Role;
  phone: string;
  address?: string;
  businessName: string;
  businessType: string;
  picName: string;
  province: string;
  city: string;
  pickupAddress: string;
  operationalHours: string;
  description?: string;
  status: "pending" | "approved" | "rejected";
  verificationNote?: string;
  submittedAt: number;
  reviewedAt?: number | null;
};

export type AdminDashboardVM = {
  sellerCount: number;
  buyerCount: number;
  pendingCount: number;
  pendingSellerApplicationsCount?: number;
  publishedCount: number;
  rejectedCount: number;
  openReportsCount: number;
  impact: ImpactSummary;
  latestQueue: MaterialVM[];
};

export type Page<T> = {
  items: T[];
  nextCursor: string | null;
  total: number;
};

export type ServiceErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION"
  | "CONFLICT"
  | "OUT_OF_STOCK"
  | "EXPIRED"
  | "POLICY_BLOCKED"
  | "UNAVAILABLE"
  | "NETWORK"
  | "UNKNOWN";

export type ServiceError = {
  code: ServiceErrorCode;
  message: string;
  fieldErrors?: Record<string, string>;
};

export class AppServiceError extends Error implements ServiceError {
  readonly code: ServiceErrorCode;
  readonly fieldErrors?: Record<string, string>;

  constructor(code: ServiceErrorCode, message: string, fieldErrors?: Record<string, string>) {
    super(message);
    this.name = "AppServiceError";
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

export function extractConvexErrorMessage(error: unknown): string {
  if (error && typeof error === "object" && "data" in error) {
    const data = (error as { data?: unknown }).data;
    if (typeof data === "string" && data.trim().length > 0) {
      return cleanBackendErrorMessage(data.trim());
    }
    if (
      data &&
      typeof data === "object" &&
      "message" in data &&
      typeof (data as { message?: unknown }).message === "string"
    ) {
      const msg = (data as { message: string }).message.trim();
      if (msg.length > 0) return cleanBackendErrorMessage(msg);
    }
  }
  const raw = error instanceof Error ? error.message : String(error);
  const cleaned = cleanBackendErrorMessage(raw);
  if (/^\[Request ID:[^\]]+\]\s*Server Error$/i.test(cleaned)) {
    return "Terjadi kesalahan saat memproses permintaan di server. Silakan muat ulang halaman dan coba lagi.";
  }
  return cleaned;
}

export function cleanBackendErrorMessage(raw: string): string {
  const convexIdx = raw.lastIndexOf("Uncaught ConvexError:");
  if (convexIdx !== -1) {
    const after = raw.slice(convexIdx + "Uncaught ConvexError:".length).trim();
    const firstLine = after.split(/\r?\n/)[0]?.trim() ?? after;
    return firstLine.replace(/^["']|["']$/g, "") || raw;
  }
  const errIdx = raw.lastIndexOf("Uncaught Error:");
  if (errIdx !== -1) {
    const after = raw.slice(errIdx + "Uncaught Error:".length).trim();
    const firstLine = after.split(/\r?\n/)[0]?.trim() ?? after;
    return firstLine || raw;
  }
  return raw;
}

export function toServiceError(error: unknown): ServiceError {
  if (error instanceof AppServiceError) {
    return { code: error.code, message: error.message, fieldErrors: error.fieldErrors };
  }
  if (error instanceof Error) {
    return { code: "UNKNOWN", message: cleanBackendErrorMessage(error.message) };
  }
  return { code: "UNKNOWN", message: "Terjadi kesalahan yang tidak diketahui." };
}
