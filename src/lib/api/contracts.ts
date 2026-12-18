import type {
  ConsultationRequest,
  ConsultationResult,
  EconomicEstimate,
  EstimateInput,
  MaterialAnalysis,
  MaterialReport,
  Process,
  RecommendationResult,
  RecipeEconomics,
  Skill,
} from "../ai";
import type { MaterialCategory } from "../materials";
import type {
  AdminDashboardVM,
  AuditLogVM,
  AuthDeliveryNotice,
  BuyerType,
  CartVM,
  Category,
  CheckoutDraftVM,
  DeliveryMethod,
  DeliveryOptionVM,
  EmailVerificationDeliveryVM,
  EmailVerificationStatusVM,
  ImpactPeriod,
  ImpactSummary,
  ListingReviewsSummaryVM,
  ListingStatus,
  MaterialVM,
  NotificationVM,
  OrderStatus,
  OrderVM,
  Page,
  PaymentMethodVM,
  PolicyOverlayResult,
  PolicyStatusVM,
  PublicExpiredMaterialVM,
  PublicSellerVM,
  ReportVM,
  ReviewVM,
  RevisedBlacklistChecklist,
  Role,
  SellerApplicationVM,
  SellerDashboardVM,
  TransactionVM,
  UserVM,
} from "../../types/domain";

export type DataMode = "mock" | "real";

export type MaterialFilters = {
  search?: string;
  category?: Category | "all";
  city?: string;
  conditionKeyword?: string;
  status?: ListingStatus | "all";
  safetyStatus?: "all" | "no_known_policy_trigger" | "needs_review" | "blocked";
  deliveryMethod?: DeliveryMethod | "all";
  maxPrice?: number;
  minStock?: number;
  sort?: "featured" | "newest" | "price_asc" | "price_desc" | "expiry_asc";
  shuffleSeed?: number;
  submittedWithinDays?: number;
  cursor?: string | null;
  limit?: number;
};

export type MaterialDraftInput = {
  id?: string;
  name: string;
  description: string;
  category: Category;
  subtype?: string;
  imageUrls: string[];
  quantity: number;
  unit: string;
  pricePerUnit: number;
  minimumOrder: number;
  province?: string;
  city: string;
  district?: string;
  lat?: number;
  lng?: number;
  pickupAddress: string;
  availableHours: string;
  generatedAt: number | null;
  conditionNote: string;
  intendedUse?: string;
  analysis?: MaterialAnalysis;
  sellerReport?: MaterialReport;
  sellerBlacklistChecklist?: RevisedBlacklistChecklist;
  declaredFreeOfProhibitedMaterials: boolean;
  declarationPolicyVersion?: string;
  expectedVersion?: number;
};

export type RegisterSellerInput = {
  name: string;
  email: string;
  phone: string;
  password: string;
};

export type SellerOnboardingInput = {
  businessName: string;
  picName: string;
  businessType: string;
  phone: string;
  province?: string;
  city: string;
  district?: string;
  lat?: number;
  lng?: number;
  address: string;
  pickupLocation: string;
  operationalHours?: string;
  description?: string;
  avatarUrl?: string;
};

export type ActivateSellerInput = SellerOnboardingInput & {
  email: string;
  password: string;
};

export type RegisterBuyerInput = {
  name: string;
  email: string;
  phone: string;
  password: string;
};

export type BuyerOnboardingInput = {
  name: string;
  phone: string;
  avatarUrl?: string;
  buyerType: BuyerType;
  businessName?: string;
  province?: string;
  city: string;
  district?: string;
  lat?: number;
  lng?: number;
  address: string;
  materialInterests: MaterialCategory[];
};

export type SellerProfilePatch = {
  name?: string;
  phone?: string;
  avatarUrl?: string;
  businessName: string;
  businessType?: string;
  picName: string;
  province?: string;
  city: string;
  district?: string;
  lat?: number;
  lng?: number;
  address: string;
  pickupLocation?: string;
  operationalHours: string;
  description: string;
};

export type ReviewDecisionInput = {
  materialId: string;
  notes?: string;
  reason?: string;
  expectedVersion?: number;
};

export type UpcyclingPreferencesInput = {
  intendedUse?: string;
  goalRecipeId?: string;
  skill?: Skill;
  tools?: string[];
  availableMinutes?: number;
  budgetIdr?: number;
  excludedProcesses?: Process[];
  confirmedRecipeIds?: string[];
};

export type EconomicSimulationInput = RecipeEconomics & {
  materialPriceIdr?: EstimateInput;
  yieldUnit: "pcs" | "kg";
};

export type CreateOrderInput = {
  checkoutId: string;
  deliveryMethod: DeliveryMethod;
  buyerCity?: string;
  buyerProvince?: string;
  buyerDistrict?: string;
  buyerLat?: number;
  buyerLng?: number;
  deliveryAddress?: string;
  pickupSchedule?: string;
  estimatedDistanceKm?: number | null;
  paymentMethodId: string;
  requestId: string;
};

export interface AppApi {
  auth: {
    me(): Promise<UserVM | null>;
    signIn(email: string, password: string, uiRoleHint?: Role): Promise<UserVM>;
    signInDemo(userId: string): Promise<UserVM>;
    signUpSeller(input: RegisterSellerInput): Promise<UserVM>;
    signUpBuyer(input: RegisterBuyerInput): Promise<UserVM>;
    activateSeller(input: ActivateSellerInput): Promise<UserVM>;
    verifySellerSession(email: string, password: string): Promise<UserVM>;
    signInAdmin(email: string, password: string): Promise<UserVM>;
    signOut(): Promise<void>;
    requestPasswordReset(email: string): Promise<{ message: string; deliveryMode?: "resend" | "demo"; demoCode?: string }>;
    confirmPasswordReset(input: {
      token?: string;
      email?: string;
      code?: string;
      newPassword: string;
    }): Promise<{ ok: boolean }>;
    changePassword(currentPassword: string, newPassword: string): Promise<{ ok: boolean }>;
    getEmailVerificationStatus(): Promise<EmailVerificationStatusVM | null>;
    verifyEmailByCode(code: string, email?: string): Promise<{ verified: boolean; user: UserVM | null }>;
    verifyEmailByToken(token: string): Promise<{ verified: boolean; user: UserVM | null }>;
    resendVerificationEmail(email?: string): Promise<EmailVerificationDeliveryVM>;
    getLastAuthNotice(): AuthDeliveryNotice | null;
  };
  profiles: {
    completeSellerProfile(input: SellerOnboardingInput): Promise<UserVM>;
    completeBuyerProfile(input: BuyerOnboardingInput): Promise<UserVM>;
    updateBuyer(patch: Partial<BuyerOnboardingInput>): Promise<UserVM>;
    updateSeller(patch: SellerProfilePatch): Promise<UserVM>;
    getPublicSeller(sellerId: string): Promise<PublicSellerVM | null>;
  };
  seller: {
    getDashboard(period?: ImpactPeriod): Promise<SellerDashboardVM>;
    listTransactions(): Promise<Page<TransactionVM>>;
  };
  impact: {
    getSellerImpact(period?: ImpactPeriod): Promise<ImpactSummary>;
    getPlatformImpact(period?: ImpactPeriod): Promise<ImpactSummary>;
  };
  materials: {
    previewPolicyConstraints(input: {
      category: Category;
      city: string;
      pickupAddress: string;
      generatedAt: number | null;
      declaredFreeOfProhibitedMaterials: boolean;
      sellerReport?: MaterialReport;
      sellerBlacklistChecklist?: RevisedBlacklistChecklist;
      intendedUse?: string;
      name?: string;
      quantity?: number;
      unit?: string;
    }): Promise<PolicyOverlayResult>;
    listMine(filters?: MaterialFilters): Promise<Page<MaterialVM>>;
    getMine(id: string): Promise<MaterialVM | null>;
    saveDraft(input: MaterialDraftInput): Promise<MaterialVM>;
    submitForReview(id: string, requestId: string): Promise<MaterialVM>;
    createAndSubmit(input: MaterialDraftInput, requestId: string): Promise<MaterialVM>;
    update(id: string, patch: MaterialDraftInput): Promise<MaterialVM>;
    removeDraft(id: string): Promise<void>;
    deactivate(id: string): Promise<MaterialVM>;
    listPublished(filters?: MaterialFilters): Promise<Page<MaterialVM>>;
    listExpiredPublic(filters?: MaterialFilters): Promise<Page<PublicExpiredMaterialVM>>;
    getPublished(id: string): Promise<MaterialVM | null>;
    getMaterialForBuyerView(id: string): Promise<MaterialVM | null>;
  };
  ai: {
    getRecommendations(materialId: string, preferences?: UpcyclingPreferencesInput): Promise<RecommendationResult>;
    consult(
      materialId: string,
      request: ConsultationRequest,
      preferences?: UpcyclingPreferencesInput,
    ): Promise<ConsultationResult>;
    estimateBatchEconomics(input: EconomicSimulationInput): Promise<EconomicEstimate>;
  };
  cart: {
    getMine(): Promise<CartVM>;
    addItem(materialId: string, quantity: number): Promise<CartVM>;
    updateQuantity(itemId: string, quantity: number): Promise<CartVM>;
    removeItem(itemId: string): Promise<CartVM>;
  };
  checkout: {
    createDraft(sellerId: string, materialId?: string): Promise<CheckoutDraftVM>;
    getDraft(checkoutId: string): Promise<CheckoutDraftVM | null>;
    getDeliveryOptions(
      checkoutId: string,
      buyerCity?: string,
      estimatedDistanceKm?: number | null,
      buyerProvince?: string,
      buyerCoords?: { district?: string; lat?: number; lng?: number },
    ): Promise<DeliveryOptionVM[]>;
    listPaymentMethods(): Promise<PaymentMethodVM[]>;
  };
  orders: {
    create(input: CreateOrderInput): Promise<OrderVM>;
    simulatePayment(orderId: string, requestId?: string): Promise<OrderVM>;
    getPaymentStatus(orderId: string): Promise<OrderVM>;
    listBuyer(statusFilter?: OrderStatus | "all"): Promise<Page<OrderVM>>;
    getBuyerOrder(orderId: string): Promise<OrderVM | null>;
    listSeller(statusFilter?: OrderStatus | "all"): Promise<Page<OrderVM>>;
    getSellerOrder(orderId: string): Promise<OrderVM | null>;
    accept(orderId: string): Promise<OrderVM>;
    reject(orderId: string, reason: string): Promise<OrderVM>;
    markPreparing(orderId: string): Promise<OrderVM>;
    markReady(orderId: string): Promise<OrderVM>;
    markHandedOver(orderId: string): Promise<OrderVM>;
    confirmReceived(orderId: string): Promise<OrderVM>;
    cancel(orderId: string, reason: string): Promise<OrderVM>;
  };
  favorites: {
    listMine(): Promise<{ materialId: string; material: MaterialVM | null; available: boolean }[]>;
    toggle(materialId: string): Promise<{ favorited: boolean }>;
    isFavorited(materialId: string): Promise<boolean>;
  };
  notifications: {
    listMine(): Promise<NotificationVM[]>;
    markRead(id: string): Promise<void>;
    markAllRead(): Promise<void>;
  };
  reports: {
    create(input: {
      targetType: "material" | "order" | "user";
      targetId: string;
      targetLabel: string;
      reason: string;
    }): Promise<ReportVM>;
  };
  reviews: {
    listByListing(listingId: string, limit?: number): Promise<ListingReviewsSummaryVM>;
    getOrderReview(orderId: string): Promise<ReviewVM | null>;
    create(input: { orderId: string; rating: number; comment: string }): Promise<ReviewVM>;
  };
  admin: {
    getDashboard(period?: ImpactPeriod): Promise<AdminDashboardVM>;
    listPendingMaterials(filters?: MaterialFilters): Promise<Page<MaterialVM>>;
    getMaterialReview(id: string): Promise<MaterialVM | null>;
    saveReviewEvidence(input: {
      materialId: string;
      report: MaterialReport;
      blacklistChecklist?: RevisedBlacklistChecklist;
      notes?: string;
      expectedVersion?: number;
    }): Promise<MaterialVM>;
    approveMaterial(input: ReviewDecisionInput): Promise<MaterialVM>;
    requestRevision(input: ReviewDecisionInput): Promise<MaterialVM>;
    rejectMaterial(input: ReviewDecisionInput): Promise<MaterialVM>;
    listAllMaterials(filters?: MaterialFilters): Promise<Page<MaterialVM>>;
    deactivateMaterial(materialId: string, reason: string): Promise<MaterialVM>;
    listUsers(roleFilter?: Role | "all"): Promise<Page<UserVM>>;
    getUserDetail(userId: string): Promise<UserVM | null>;
    updateUserStatus(userId: string, status: "active" | "suspended", reason: string): Promise<UserVM>;
    listOrders(statusFilter?: OrderStatus | "all"): Promise<Page<OrderVM>>;
    listReports(statusFilter?: "all" | "open" | "resolved" | "dismissed"): Promise<Page<ReportVM>>;
    resolveReport(reportId: string, status: "resolved" | "dismissed", resolutionNote: string): Promise<ReportVM>;
    getPolicies(): Promise<PolicyStatusVM>;
    listAuditLogs(entityId?: string): Promise<Page<AuditLogVM>>;
    listSellerApplications(
      statusFilter?: "all" | "pending" | "approved" | "rejected",
    ): Promise<Page<SellerApplicationVM>>;
    approveSellerApplication(userId: string, reason?: string): Promise<SellerApplicationVM>;
    rejectSellerApplication(userId: string, reason: string): Promise<SellerApplicationVM>;
  };
}
