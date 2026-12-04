import type { MaterialAnalysis, MaterialIntelligenceResult, MaterialReport } from "../lib/ai";
import type { MaterialCategory, SellerCategory } from "../lib/materials";

export type Role = "seller" | "buyer" | "admin";
export type Category = SellerCategory;
export type DeliveryMethod = "pickup" | "local_courier";
export type BuyerType = "individu" | "umkm" | "perajin" | "industri" | "komunitas";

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

export type UserVM = {
  id: string;
  role: Role;
  name: string;
  email: string;
  phone?: string;
  avatarUrl?: string;
  profileCompleted: boolean;
  status: "active" | "suspended";
  buyerType?: BuyerType;
  businessName?: string;
  picName?: string;
  city?: string;
  address?: string;
  operationalHours?: string;
  description?: string;
  materialInterests?: MaterialCategory[];
  suspensionReason?: string;
};

export type PublicSellerVM = {
  id: string;
  businessName: string;
  city: string;
  operationalHours?: string;
  description?: string;
  activeListingsCount: number;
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
  intelligence: MaterialIntelligenceResult;
  version: number;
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
  paymentMethodId: string;
  paymentMethodLabel: string;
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
  recentMaterials: MaterialVM[];
  recentOrders: OrderVM[];
};

export type AdminDashboardVM = {
  sellerCount: number;
  buyerCount: number;
  pendingCount: number;
  publishedCount: number;
  rejectedCount: number;
  openReportsCount: number;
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

export function toServiceError(error: unknown): ServiceError {
  if (error instanceof AppServiceError) {
    return { code: error.code, message: error.message, fieldErrors: error.fieldErrors };
  }
  if (error instanceof Error) {
    return { code: "UNKNOWN", message: error.message };
  }
  return { code: "UNKNOWN", message: "Terjadi kesalahan yang tidak diketahui." };
}
