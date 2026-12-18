import type { FunctionReturnType } from "convex/server";
import type { api } from "../../../convex/_generated/api";
import {
  assessMaterialIntelligence,
  consultUpcycling,
  estimateEconomics,
  knowledgeBaseVersion,
  materialFromReports,
  materialSafetyPolicy,
  recommendationRulesVersion,
  recommendUpcycling,
  suitabilityRules,
} from "../ai";
import { categoryPlaceholderImages } from "../utils/placeholders";
import { evaluateRevisedPolicyOverlay } from "../policy/mock-revised-policy";
import type {
  AppApi,
  CreateOrderInput,
  MaterialDraftInput,
  MaterialFilters,
} from "./contracts";
import {
  AppServiceError,
  type AdminDashboardVM,
  type AuditLogVM,
  type CartVM,
  type CheckoutDraftVM,
  type DeliveryOptionVM,
  type ImpactPeriod,
  type ImpactSummary,
  type ListingReviewsSummaryVM,
  type MaterialVM,
  type NotificationVM,
  type OrderStatus,
  type OrderVM,
  type Page,
  type PaymentMethodVM,
  type PublicExpiredMaterialVM,
  type PublicSellerVM,
  type ReportVM,
  type ReviewVM,
  type Role,
  type SellerApplicationVM,
  type SellerDashboardVM,
  type TransactionVM,
  type UserVM,
} from "../../types/domain";
import {
  SELLER_VERIFIED_USER_KEY,
  clearRealSessionStorage,
  getAuthNotice,
  getStoredRealSellerVerifiedUserId,
  hasConvexBackend,
  invokeBackend,
  readCheckoutDrafts,
  requireBackendConfigured,
  scrubLegacySessionToken,
  setAuthNotice,
  unauthenticated,
  uploadAvatarDataUrlIfNeeded,
  uploadDataUrlImagesToConvex,
  writeCheckoutDrafts,
  writeSessionOnly,
} from "./real/client";
import {
  PAYMENT_METHODS,
  applyClientListingFilters,
  buildMaterialReportsForAi,
  convexToFrontendCategory,
  convexToFrontendDeliveryMethod,
  frontendToConvexCategory,
  frontendToConvexDeliveryMethod,
  frontendToConvexListingStatus,
  frontendToConvexOrderStatus,
  inferConvexCleanliness,
  inferConvexCondition,
  inferProvinceFromCity,
  mapConvexCartRowsToVM,
  mapConvexListingToMaterialVM,
  mapConvexOrderToVM,
  mapConvexSellerApprovalStatus,
  mapConvexUserToVM,
  mapFrontendBlacklistToConvex,
  toConvexClientOnnxAnalysis,
  toUpcyclingBuyer,
} from "./real/mappers";

export { clearRealSessionStorage, getStoredRealSellerVerifiedUserId };

export type RealAdapterOptions = {
  onMutate?: () => void;
  onUserChange?: (user: UserVM | null) => void;
};

export function createRealApi(options?: RealAdapterOptions): AppApi {
  const publishedCatalogCache = new Map<string, { fetchedAt: number; items: MaterialVM[] }>();
  const PUBLISHED_CACHE_TTL_MS = 15_000;
  const notifyChange = () => {
    publishedCatalogCache.clear();
    options?.onMutate?.();
  };
  const notifyUser = (user: UserVM | null) => {
    publishedCatalogCache.clear();
    options?.onUserChange?.(user);
    options?.onMutate?.();
  };

  async function requireCurrentUser(): Promise<{
    user: UserVM;
    rawProvince: string;
  }> {
    const res = await invokeBackend<FunctionReturnType<typeof api.auth.me>>("auth.me");
    if (!res) {
      clearRealSessionStorage();
      notifyChange();
      unauthenticated("Sesi Anda telah berakhir. Silakan masuk kembali.");
    }
    return {
      user: mapConvexUserToVM(res.user, res.sellerProfile),
      rawProvince: res.user.province || inferProvinceFromCity(res.user.city),
    };
  }

  async function fetchMyMaterialOrThrow(
    listingId: string,
    notFoundMessage = "Material tidak ditemukan.",
  ): Promise<MaterialVM> {
    const detail = await invokeBackend<FunctionReturnType<typeof api.listings.getMine>>(
      "listings.getMine",
      { listingId },
    );
    if (!detail) throw new AppServiceError("NOT_FOUND", notFoundMessage);
    return mapConvexListingToMaterialVM(detail);
  }

  async function fetchOrderOrThrow(
    orderId: string,
    notFoundMessage = "Pesanan tidak ditemukan.",
  ): Promise<OrderVM> {
    const detail = await invokeBackend<FunctionReturnType<typeof api.orders.getOrderDetail>>(
      "orders.getOrderDetail",
      { orderId },
    );
    if (!detail) throw new AppServiceError("NOT_FOUND", notFoundMessage);
    return mapConvexOrderToVM(detail);
  }

  async function fetchReviewOrThrow(materialId: string): Promise<MaterialVM> {
    const res = await invokeBackend<FunctionReturnType<typeof api.admin.getReviewDetail>>(
      "admin.getReviewDetail",
      { listingId: materialId },
    );
    if (!res) throw new AppServiceError("NOT_FOUND", "Material tidak ditemukan.");
    return mapConvexListingToMaterialVM({
      ...res.listing,
      resolvedPhotoUrls: res.resolvedPhotoUrls,
      liveSafety: res.liveSafety,
      seller: {
        sellerId: res.listing.sellerId,
        businessName: res.sellerProfile?.businessName ?? res.seller?.name ?? "UMKM SABER",
        operationalHours: res.sellerProfile?.operationalHours,
        city: res.sellerProfile?.city ?? res.listing.city,
      },
    });
  }

  async function fetchServerCart(): Promise<CartVM> {
    const rows = await invokeBackend<FunctionReturnType<typeof api.cart.listMine>>("cart.listMine");
    return mapConvexCartRowsToVM(rows);
  }

  return {
    auth: {
      async me() {
        scrubLegacySessionToken();
        if (!hasConvexBackend() || typeof window === "undefined") return null;
        try {
          const res = await invokeBackend<FunctionReturnType<typeof api.auth.me>>("auth.me");
          if (!res) {
            clearRealSessionStorage();
            return null;
          }
          writeSessionOnly(
            SELLER_VERIFIED_USER_KEY,
            res.sellerSessionVerified ? res.user._id : null,
          );
          return mapConvexUserToVM(res.user, res.sellerProfile);
        } catch {
          return null;
        }
      },
      async signIn(email, password) {
        const res = await invokeBackend<FunctionReturnType<typeof api.auth.login>>(
          "auth.login",
          { email, password },
        );
        scrubLegacySessionToken();
        writeSessionOnly(SELLER_VERIFIED_USER_KEY, null);
        setAuthNotice(null);
        const mapped = mapConvexUserToVM(res.user, res.sellerProfile);
        notifyUser(mapped);
        return mapped;
      },
      async signInDemo() {
        throw new AppServiceError(
          "FORBIDDEN",
          "Login instan demo hanya tersedia pada mode Mock Demo. Pada mode Real, masuk dengan email dan kata sandi akun terdaftar.",
        );
      },
      async signUpSeller() {
        requireBackendConfigured("auth.signUpSeller");
        throw new AppServiceError(
          "FORBIDDEN",
          "Pendaftaran penjual langsung tidak diizinkan. Daftar sebagai pembeli terlebih dahulu lalu aktifkan akun penjual.",
        );
      },
      async signUpBuyer(input) {
        const res = await invokeBackend<FunctionReturnType<typeof api.auth.register>>(
          "auth.register",
          {
            name: input.name,
            email: input.email,
            password: input.password,
            role: "buyer",
            whatsapp: input.phone,
            city: "",
            province: "",
          },
        );
        scrubLegacySessionToken();
        writeSessionOnly(SELLER_VERIFIED_USER_KEY, null);
        setAuthNotice({
          email: res.user.email,
          deliveryMode: res.emailVerification.deliveryMode,
          demoCode: res.emailVerification.demoVerificationPreview?.code,
          demoToken: res.emailVerification.demoVerificationPreview?.token,
          notice: res.emailVerification.demoVerificationPreview?.notice,
        });
        const mapped = mapConvexUserToVM(res.user, null);
        notifyUser(mapped);
        return mapped;
      },
      async activateSeller(input) {
        const uploadedAvatarUrl = await uploadAvatarDataUrlIfNeeded(input.avatarUrl);
        const res = await invokeBackend<FunctionReturnType<typeof api.auth.activateSeller>>(
          "auth.activateSeller",
          {
            email: input.email,
            password: input.password,
            businessName: input.businessName,
            businessType: input.businessType,
            picName: input.picName,
            whatsapp: input.phone,
            province: input.province || inferProvinceFromCity(input.city),
            city: input.city,
            district: input.district,
            lat: input.lat,
            lng: input.lng,
            address: input.address,
            pickupAddress: input.pickupLocation,
            operationalHours: input.operationalHours,
            description: input.description,
            avatarUrl: uploadedAvatarUrl,
          },
        );
        writeSessionOnly(
          SELLER_VERIFIED_USER_KEY,
          res.user.role === "seller" ? res.user._id : null,
        );
        const mapped = mapConvexUserToVM(res.user, res.sellerProfile);
        notifyUser(mapped);
        return mapped;
      },
      async verifySellerSession(email, password) {
        const res = await invokeBackend<FunctionReturnType<typeof api.auth.verifySellerCredentials>>(
          "auth.verifySellerCredentials",
          { email, password },
        );
        writeSessionOnly(
          SELLER_VERIFIED_USER_KEY,
          res.user.role === "seller" ? res.user._id : null,
        );
        const mapped = mapConvexUserToVM(res.user, res.sellerProfile);
        notifyUser(mapped);
        return mapped;
      },
      async signInAdmin(email, password) {
        const res = await invokeBackend<FunctionReturnType<typeof api.auth.login>>(
          "auth.login",
          { email, password },
          { requireAdmin: true },
        );
        scrubLegacySessionToken();
        writeSessionOnly(SELLER_VERIFIED_USER_KEY, null);
        const mapped = mapConvexUserToVM(res.user, res.sellerProfile);
        notifyUser(mapped);
        return mapped;
      },
      async signOut() {
        if (hasConvexBackend() && typeof window !== "undefined") {
          await invokeBackend("auth.logout").catch(() => {});
        }
        clearRealSessionStorage();
        notifyUser(null);
      },
      async requestPasswordReset(email) {
        const res = await invokeBackend<FunctionReturnType<typeof api.auth.requestPasswordReset>>(
          "auth.requestPasswordReset",
          { email },
        );
        return {
          message: res.message,
          deliveryMode: res.deliveryMode,
          demoCode: res.demoResetPreview?.code,
        };
      },
      async confirmPasswordReset(input) {
        const res = await invokeBackend<FunctionReturnType<typeof api.auth.confirmPasswordReset>>(
          "auth.confirmPasswordReset",
          {
            token: input.token,
            email: input.email,
            code: input.code,
            newPassword: input.newPassword,
          },
        );
        clearRealSessionStorage();
        notifyUser(null);
        return res;
      },
      async changePassword(currentPassword, newPassword) {
        return await invokeBackend<FunctionReturnType<typeof api.auth.changePassword>>(
          "auth.changePassword",
          { currentPassword, newPassword },
        );
      },
      async getEmailVerificationStatus() {
        if (!hasConvexBackend() || typeof window === "undefined") return null;
        try {
          return await invokeBackend<FunctionReturnType<typeof api.auth.getVerificationStatus>>(
            "auth.getVerificationStatus",
          );
        } catch {
          return null;
        }
      },
      async verifyEmailByCode(code, email) {
        const res = await invokeBackend<FunctionReturnType<typeof api.auth.verifyEmailByCode>>(
          "auth.verifyEmailByCode",
          { ...(email ? { email } : {}), code },
        );
        setAuthNotice(null);
        const mapped = res.user ? mapConvexUserToVM(res.user, res.sellerProfile ?? null) : null;
        if (mapped) notifyUser(mapped);
        else notifyChange();
        return { verified: res.verified, user: mapped };
      },
      async verifyEmailByToken(verifyToken) {
        const res = await invokeBackend<FunctionReturnType<typeof api.auth.verifyEmailByToken>>(
          "auth.verifyEmailByToken",
          { token: verifyToken },
        );
        setAuthNotice(null);
        const refreshed = await this.me();
        if (refreshed) notifyUser(refreshed);
        else notifyChange();
        return { verified: res.verified, user: refreshed };
      },
      async resendVerificationEmail(email) {
        const res = await invokeBackend<FunctionReturnType<typeof api.auth.resendVerification>>(
          "auth.resendVerification",
          { ...(email ? { email } : {}) },
        );
        setAuthNotice({
          email,
          deliveryMode: res.deliveryMode,
          demoCode: res.demoVerificationPreview?.code,
          demoToken: res.demoVerificationPreview?.token,
          notice: res.demoVerificationPreview?.notice,
        });
        return {
          sent: res.sent,
          expiresAt: res.expiresAt,
          cooldownSeconds: res.cooldownSeconds,
          deliveryMode: res.deliveryMode,
          demoCode: res.demoVerificationPreview?.code,
          demoToken: res.demoVerificationPreview?.token,
          notice: res.demoVerificationPreview?.notice,
        };
      },
      getLastAuthNotice() {
        return getAuthNotice();
      },
    },
    profiles: {
      async completeSellerProfile(input) {
        const uploadedAvatarUrl = await uploadAvatarDataUrlIfNeeded(input.avatarUrl);
        const res = await invokeBackend<FunctionReturnType<typeof api.profiles.updateSellerProfile>>(
          "profiles.updateSellerProfile",
          {
            name: input.picName,
            whatsapp: input.phone,
            avatarUrl: uploadedAvatarUrl,
            businessName: input.businessName,
            businessType: input.businessType,
            picName: input.picName,
            province: input.province || inferProvinceFromCity(input.city),
            city: input.city,
            district: input.district,
            lat: input.lat,
            lng: input.lng,
            address: input.address,
            pickupAddress: input.pickupLocation,
            operationalHours: input.operationalHours || "Senin-Sabtu, 08.00-17.00 WIB",
            description: input.description,
          },
        );
        const mapped = mapConvexUserToVM(res.user, res.sellerProfile);
        notifyUser(mapped);
        return mapped;
      },
      async completeBuyerProfile(input) {
        const uploadedAvatarUrl = await uploadAvatarDataUrlIfNeeded(input.avatarUrl);
        const res = await invokeBackend<FunctionReturnType<typeof api.auth.completeOnboarding>>(
          "auth.completeOnboarding",
          {
            name: input.name,
            province: input.province || inferProvinceFromCity(input.city),
            city: input.city,
            district: input.district,
            lat: input.lat,
            lng: input.lng,
            whatsapp: input.phone,
            avatarUrl: uploadedAvatarUrl,
            address: input.address,
            buyerType: input.buyerType,
            businessName: input.businessName,
            buyerInterests: input.materialInterests.map(frontendToConvexCategory),
          },
        );
        const mapped = mapConvexUserToVM(res.user, res.sellerProfile);
        notifyUser(mapped);
        return mapped;
      },
      async updateBuyer(patch) {
        const uploadedAvatarUrl =
          patch.avatarUrl !== undefined
            ? await uploadAvatarDataUrlIfNeeded(patch.avatarUrl)
            : undefined;
        const updated = await invokeBackend<FunctionReturnType<typeof api.profiles.updateBuyerProfile>>(
          "profiles.updateBuyerProfile",
          {
            name: patch.name,
            province: patch.province || (patch.city ? inferProvinceFromCity(patch.city) : undefined),
            city: patch.city,
            district: patch.district,
            lat: patch.lat,
            lng: patch.lng,
            whatsapp: patch.phone,
            avatarUrl: uploadedAvatarUrl,
            buyerType: patch.buyerType,
            address: patch.address,
            businessName: patch.businessName,
            buyerInterests: patch.materialInterests?.map(frontendToConvexCategory),
          },
        );
        const mapped = mapConvexUserToVM(updated, updated.sellerProfile ?? null);
        notifyUser(mapped);
        return mapped;
      },
      async updateSeller(patch) {
        const uploadedAvatarUrl =
          patch.avatarUrl !== undefined
            ? await uploadAvatarDataUrlIfNeeded(patch.avatarUrl)
            : undefined;
        const res = await invokeBackend<FunctionReturnType<typeof api.profiles.updateSellerProfile>>(
          "profiles.updateSellerProfile",
          {
            name: patch.name ?? patch.picName,
            whatsapp: patch.phone,
            avatarUrl: uploadedAvatarUrl,
            businessName: patch.businessName,
            businessType: patch.businessType || "UMKM",
            picName: patch.picName,
            province: patch.province || inferProvinceFromCity(patch.city),
            city: patch.city,
            district: patch.district,
            lat: patch.lat,
            lng: patch.lng,
            address: patch.address,
            pickupAddress: patch.pickupLocation || patch.address,
            operationalHours: patch.operationalHours,
            description: patch.description,
          },
        );
        const mapped = mapConvexUserToVM(res.user, res.sellerProfile);
        notifyUser(mapped);
        return mapped;
      },
      async getPublicSeller(sellerId): Promise<PublicSellerVM | null> {
        if (!hasConvexBackend() || typeof window === "undefined") return null;
        try {
          const res = await invokeBackend<FunctionReturnType<typeof api.profiles.getPublicSeller>>(
            "profiles.getPublicSeller",
            { sellerId },
          );
          if (!res) return null;
          return {
            id: res.sellerId,
            businessName: res.businessName,
            businessType: res.businessType,
            province: res.province,
            city: res.city,
            operationalHours: res.operationalHours,
            description: res.description ?? undefined,
            verifiedBadge: res.verifiedBadge,
            activeListingsCount: res.activeListingsCount,
            completedOrdersCount: res.completedOrdersCount,
            successRatePercent: res.successRatePercent ?? null,
            averageRating: res.averageRating ?? null,
            reviewCount: res.reviewCount ?? 0,
            joinedAt: res.joinedAt ?? null,
          };
        } catch {
          return null;
        }
      },
    },
    seller: {
      async getDashboard(period: ImpactPeriod = "all"): Promise<SellerDashboardVM> {
        const [impactRes, listingsRes, ordersRes] = await Promise.all([
          invokeBackend<FunctionReturnType<typeof api.impact.getSellerImpact>>(
            "impact.getSellerImpact",
            { period },
          ),
          invokeBackend<FunctionReturnType<typeof api.listings.listMine>>("listings.listMine"),
          invokeBackend<FunctionReturnType<typeof api.orders.listSellerOrders>>(
            "orders.listSellerOrders",
          ),
        ]);

        const materials = listingsRes.map((row) => mapConvexListingToMaterialVM(row));
        const orders = ordersRes.map((row) => mapConvexOrderToVM(row));
        const now = Date.now();
        const expiringSoonCount = materials.filter(
          (m) => m.status === "published" && m.expiresAt && m.expiresAt > now && m.expiresAt - now <= 24 * 3600 * 1000,
        ).length;

        const impact: ImpactSummary = {
          completedOrderCount: impactRes.summary.completedOrdersCount,
          transferredKnownWeightKg: impactRes.summary.totalKgDiverted,
          estimatedCo2SavedKg: impactRes.summary.estimatedCo2SavedKg,
          ordersWithKnownWeight: Math.max(
            0,
            impactRes.summary.completedOrdersCount - impactRes.summary.nonKgOrdersCount,
          ),
          itemsWithUnknownWeight: impactRes.summary.nonKgOrdersCount,
          estimatedSellerRevenueIdr: impactRes.summary.estimatedRevenueIdr,
          activeListingsCount: impactRes.operational.activeListings,
          mode: impactRes.isSimulation ? "simulated" : "real",
          period,
          periodStart: null,
          periodEnd: now,
        };

        return {
          activeCount: impactRes.operational.activeListings,
          pendingCount: impactRes.operational.pendingListings,
          revisionOrRejectedCount: materials.filter(
            (m) => m.status === "revision_required" || m.status === "rejected",
          ).length,
          newOrdersCount: impactRes.operational.incomingOrders,
          expiringSoonCount,
          settledRevenueIdr: impactRes.summary.estimatedRevenueIdr,
          impact,
          recentMaterials: materials.slice(0, 6),
          recentOrders: orders.slice(0, 6),
        };
      },
      async listTransactions(): Promise<Page<TransactionVM>> {
        const ordersRes = await invokeBackend<FunctionReturnType<typeof api.orders.listSellerOrders>>(
          "orders.listSellerOrders",
        );

        const items: TransactionVM[] = ordersRes.map((o) => ({
          id: `trx-${o._id}`,
          orderId: o._id,
          sellerId: o.sellerId,
          buyerName: o.buyerInfo.name,
          materialSummary: `${o.listingTitleSnapshot} (${o.qty} ${o.unitSnapshot})`,
          grossAmount: o.total,
          deliveryFee: o.shippingFee,
          netAmount: o.subtotal,
          status:
            o.status === "selesai"
              ? "settled"
              : o.status === "dibatalkan" || o.status === "kedaluwarsa_bayar"
                ? "cancelled"
                : "pending",
          createdAt: o.createdAt,
        }));
        return { items, nextCursor: null, total: items.length };
      },
    },
    impact: {
      async getSellerImpact(period: ImpactPeriod = "all"): Promise<ImpactSummary> {
        const res = await invokeBackend<FunctionReturnType<typeof api.impact.getSellerImpact>>(
          "impact.getSellerImpact",
          { period },
        );
        return {
          completedOrderCount: res.summary.completedOrdersCount,
          transferredKnownWeightKg: res.summary.totalKgDiverted,
          estimatedCo2SavedKg: res.summary.estimatedCo2SavedKg,
          ordersWithKnownWeight: Math.max(
            0,
            res.summary.completedOrdersCount - res.summary.nonKgOrdersCount,
          ),
          itemsWithUnknownWeight: res.summary.nonKgOrdersCount,
          estimatedSellerRevenueIdr: res.summary.estimatedRevenueIdr,
          activeListingsCount: res.operational.activeListings,
          mode: res.isSimulation ? "simulated" : "real",
          period,
          periodStart: null,
          periodEnd: Date.now(),
        };
      },
      async getPlatformImpact(period: ImpactPeriod = "all"): Promise<ImpactSummary> {
        const res = await invokeBackend<FunctionReturnType<typeof api.impact.getPlatformImpact>>(
          "impact.getPlatformImpact",
          { period },
        );
        return {
          completedOrderCount: res.summary.completedOrdersCount,
          transferredKnownWeightKg: res.summary.totalKgDiverted,
          estimatedCo2SavedKg: res.summary.estimatedCo2SavedKg,
          ordersWithKnownWeight: Math.max(
            0,
            res.summary.completedOrdersCount - res.summary.nonKgOrdersCount,
          ),
          itemsWithUnknownWeight: res.summary.nonKgOrdersCount,
          estimatedSellerRevenueIdr: res.summary.estimatedSellerRevenueIdr,
          activeSellersCount: res.summary.activeSellersCount,
          activeListingsCount: res.summary.activeListingsCount,
          activeCitiesCount: res.summary.activeCitiesCount,
          totalAvailableStockKg: res.summary.totalAvailableStockKg,
          byCategory: res.byCategory.map((item) => ({
            category: convexToFrontendCategory(item.category),
            label: item.label,
            kgDiverted: item.kgDiverted,
            estimatedCo2SavedKg: item.estimatedCo2SavedKg,
            completedOrders: item.completedOrders,
            estimatedRevenueIdr: item.estimatedRevenueIdr,
            activeListings: item.activeListings,
          })),
          topCities: res.topCities,
          methodologyNote: res.methodologyNote,
          mode: res.isSimulation ? "simulated" : "real",
          period,
          periodStart: null,
          periodEnd: Date.now(),
        };
      },
    },
    materials: {
      async previewPolicyConstraints(input) {
        const ts = Date.now();
        const intelligence = assessMaterialIntelligence({
          material: materialFromReports(
            {
              materialCategory: input.category,
              materialName: input.name?.trim() || "Pratinjau Material",
              materialProvenance: {
                source: "seller",
                reportId: "local-preview",
                reportedAt: new Date(ts).toISOString(),
              },
            },
            input.sellerReport
              ? [
                  {
                    report: input.sellerReport,
                    provenance: {
                      source: "seller",
                      reportId: "local-preview",
                      reportedAt: new Date(ts).toISOString(),
                    },
                  },
                ]
              : [],
          ),
          quantity: { value: Math.max(0.01, input.quantity ?? 1), unit: input.unit?.trim() || "kg" },
          ...(input.intendedUse ? { intendedUse: input.intendedUse } : {}),
        });
        return evaluateRevisedPolicyOverlay({
          category: input.category,
          city: input.city,
          pickupAddress: input.pickupAddress,
          declaredFreeOfProhibitedMaterials: input.declaredFreeOfProhibitedMaterials,
          generatedAt: input.generatedAt,
          sellerReport: input.sellerReport,
          sellerBlacklistChecklist: input.sellerBlacklistChecklist,
          intelligence,
        });
      },
      async listMine(filters?: MaterialFilters): Promise<Page<MaterialVM>> {
        const rows = await invokeBackend<FunctionReturnType<typeof api.listings.listMine>>(
          "listings.listMine",
          {
            status: frontendToConvexListingStatus(filters?.status),
            search: filters?.search,
          },
        );
        const mapped = rows.map((r) => mapConvexListingToMaterialVM(r));
        return applyClientListingFilters(mapped, filters);
      },
      async getMine(id: string): Promise<MaterialVM | null> {
        const row = await invokeBackend<FunctionReturnType<typeof api.listings.getMine>>(
          "listings.getMine",
          { listingId: id },
        ).catch(() => null);
        return row ? mapConvexListingToMaterialVM(row) : null;
      },
      async saveDraft(input: MaterialDraftInput): Promise<MaterialVM> {
        const { photoIds, photoUrls } = await uploadDataUrlImagesToConvex(input.imageUrls);
        const res = await invokeBackend<FunctionReturnType<typeof api.listings.saveDraft>>(
          "listings.saveDraft",
          {
            listingId: input.id || undefined,
            title: input.name,
            description: input.description,
            category: frontendToConvexCategory(input.category),
            jenisBahan: input.subtype?.trim() || input.name,
            condition: inferConvexCondition(input.conditionNote, input.category),
            cleanliness: inferConvexCleanliness(input.conditionNote),
            conditionNote: input.conditionNote,
            quantity: input.quantity,
            unit: input.unit,
            minOrder: input.minimumOrder,
            pricePerUnit: Math.round(input.pricePerUnit),
            province: input.province || inferProvinceFromCity(input.city),
            city: input.city,
            district: input.district,
            lat: input.lat,
            lng: input.lng,
            pickupAddress: input.pickupAddress,
            availableHours: input.availableHours || undefined,
            intendedUse: input.intendedUse || undefined,
            photoIds,
            photoUrls,
            generatedAt: input.generatedAt ?? undefined,
            blacklistChecklist: mapFrontendBlacklistToConvex(input.sellerBlacklistChecklist),
            declaredFreeOfProhibited: input.declaredFreeOfProhibitedMaterials,
            clientOnnxAnalysis: toConvexClientOnnxAnalysis(input.analysis),
          },
        );
        notifyChange();
        return fetchMyMaterialOrThrow(res.listingId, "Draf tidak ditemukan setelah disimpan.");
      },
      async submitForReview(id: string): Promise<MaterialVM> {
        await invokeBackend("listings.submitDraft", { listingId: id });
        notifyChange();
        return fetchMyMaterialOrThrow(id);
      },
      async createAndSubmit(input: MaterialDraftInput, requestId?: string): Promise<MaterialVM> {
        const { photoIds, photoUrls } = await uploadDataUrlImagesToConvex(input.imageUrls);
        const res = await invokeBackend<FunctionReturnType<typeof api.listings.createAndSubmit>>(
          "listings.createAndSubmit",
          {
            requestId: requestId || undefined,
            title: input.name,
            description: input.description,
            category: frontendToConvexCategory(input.category),
            jenisBahan: input.subtype?.trim() || input.name,
            condition: inferConvexCondition(input.conditionNote, input.category),
            cleanliness: inferConvexCleanliness(input.conditionNote),
            conditionNote: input.conditionNote,
            quantity: input.quantity,
            unit: input.unit,
            minOrder: input.minimumOrder,
            pricePerUnit: Math.round(input.pricePerUnit),
            province: input.province || inferProvinceFromCity(input.city),
            city: input.city,
            district: input.district,
            lat: input.lat,
            lng: input.lng,
            pickupAddress: input.pickupAddress,
            availableHours: input.availableHours || undefined,
            intendedUse: input.intendedUse || undefined,
            photoIds,
            photoUrls,
            generatedAt: input.generatedAt ?? undefined,
            blacklistChecklist: mapFrontendBlacklistToConvex(input.sellerBlacklistChecklist),
            declaredFreeOfProhibited: input.declaredFreeOfProhibitedMaterials,
            clientOnnxAnalysis: toConvexClientOnnxAnalysis(input.analysis),
          },
        );
        notifyChange();
        return fetchMyMaterialOrThrow(res.listingId, "Material tidak ditemukan setelah diajukan.");
      },
      async update(id: string, patch: MaterialDraftInput): Promise<MaterialVM> {
        const { photoIds, photoUrls } = await uploadDataUrlImagesToConvex(patch.imageUrls);
        await invokeBackend("listings.updateMine", {
          listingId: id,
          title: patch.name,
          description: patch.description,
          jenisBahan: patch.subtype?.trim() || patch.name,
          condition: inferConvexCondition(patch.conditionNote, patch.category),
          cleanliness: inferConvexCleanliness(patch.conditionNote),
          conditionNote: patch.conditionNote,
          quantity: patch.quantity,
          minOrder: patch.minimumOrder,
          pricePerUnit: Math.round(patch.pricePerUnit),
          pickupAddress: patch.pickupAddress,
          availableHours: patch.availableHours || undefined,
          intendedUse: patch.intendedUse || undefined,
          photoIds,
          photoUrls,
          blacklistChecklist: mapFrontendBlacklistToConvex(patch.sellerBlacklistChecklist),
          declaredFreeOfProhibited: patch.declaredFreeOfProhibitedMaterials,
        });
        notifyChange();
        return fetchMyMaterialOrThrow(id);
      },
      async removeDraft(id: string): Promise<void> {
        await invokeBackend("listings.removeDraft", { listingId: id });
        notifyChange();
      },
      async deactivate(id: string): Promise<MaterialVM> {
        await invokeBackend("listings.withdraw", { listingId: id });
        notifyChange();
        return fetchMyMaterialOrThrow(id);
      },
      async listPublished(filters?: MaterialFilters): Promise<Page<MaterialVM>> {
        const convexCategory =
          filters?.category && filters.category !== "all" && filters.category !== "unknown"
            ? frontendToConvexCategory(filters.category)
            : undefined;
        const convexSort =
          filters?.sort && filters.sort !== "featured" ? filters.sort : undefined;
        const baseArgs = {
          search: filters?.search?.trim() || undefined,
          category: convexCategory,
          city: filters?.city?.trim() || undefined,
          maxPrice: filters?.maxPrice,
          sort: convexSort,
          limit: 48,
        };
        const cacheKey = JSON.stringify(baseArgs);
        const cached = publishedCatalogCache.get(cacheKey);
        let mapped: MaterialVM[];

        if (cached && Date.now() - cached.fetchedAt < PUBLISHED_CACHE_TTL_MS) {
          mapped = cached.items;
        } else {
          const firstPage = await invokeBackend<FunctionReturnType<typeof api.listings.listPublic>>(
            "listings.listPublic",
            { ...baseArgs, page: 1 },
          );
          const allRaw = [...firstPage.items];
          const totalPages = Math.min(firstPage.pagination?.totalPages ?? 1, 5);
          if (totalPages > 1) {
            const extraPages = await Promise.all(
              Array.from({ length: totalPages - 1 }, (_, index) =>
                invokeBackend<FunctionReturnType<typeof api.listings.listPublic>>(
                  "listings.listPublic",
                  { ...baseArgs, page: index + 2 },
                ),
              ),
            );
            for (const extra of extraPages) {
              allRaw.push(...extra.items);
            }
          }
          const seenIds = new Set<string>();
          mapped = [];
          for (const item of allRaw) {
            if (seenIds.has(item._id)) continue;
            seenIds.add(item._id);
            mapped.push(mapConvexListingToMaterialVM(item));
          }
          publishedCatalogCache.set(cacheKey, { fetchedAt: Date.now(), items: mapped });
        }

        const filtered = applyClientListingFilters(mapped, filters);
        const start = filters?.cursor ? Number(filters.cursor) : 0;
        const offset = Number.isFinite(start) && start >= 0 ? start : 0;
        const limit = filters?.limit && filters.limit > 0 ? filters.limit : 24;
        const slice = filtered.items.slice(offset, offset + limit);
        const nextCursor = offset + slice.length < filtered.items.length ? String(offset + slice.length) : null;
        return { items: slice, nextCursor, total: filtered.items.length };
      },
      async listExpiredPublic(filters?: MaterialFilters): Promise<Page<PublicExpiredMaterialVM>> {
        const rows = await invokeBackend<FunctionReturnType<typeof api.listings.listExpiredPublic>>(
          "listings.listExpiredPublic",
          {
            category:
              filters?.category && filters.category !== "all" && filters.category !== "unknown"
                ? frontendToConvexCategory(filters.category)
                : undefined,
            limit: filters?.limit ?? 24,
          },
        );
        const items: PublicExpiredMaterialVM[] = rows.map((row) => {
          const category = convexToFrontendCategory(row.category);
          return {
            id: row._id,
            sellerId: "convex-seller",
            sellerName: "UMKM SABER",
            name: row.title,
            category,
            subtype: row.jenisBahan,
            imageUrls: row.photoUrls.length ? row.photoUrls : [categoryPlaceholderImages[category]],
            quantity: 0,
            unit: row.unit,
            pricePerUnit: row.pricePerUnit,
            city: row.city,
            characteristics: category === "organic" ? "perishable" : "dry_durable",
            expiresAt: row.expiresAt,
            status: "expired",
            canPurchase: false,
          };
        });
        return { items, nextCursor: null, total: items.length };
      },
      async getPublished(id: string): Promise<MaterialVM | null> {
        if (!hasConvexBackend() || typeof window === "undefined") return null;
        try {
          const detail = await invokeBackend<FunctionReturnType<typeof api.listings.getPublicDetail>>(
            "listings.getPublicDetail",
            { listingId: id },
          );
          return detail ? mapConvexListingToMaterialVM(detail) : null;
        } catch {
          return null;
        }
      },
      async getMaterialForBuyerView(id: string): Promise<MaterialVM | null> {
        return this.getPublished(id);
      },
    },
    ai: {
      async getRecommendations(materialId, preferences) {
        await requireCurrentUser();
        const detail = await invokeBackend<FunctionReturnType<typeof api.listings.getPublicDetail>>(
          "listings.getPublicDetail",
          { listingId: materialId },
        );
        if (!detail) {
          throw new AppServiceError("NOT_FOUND", "Material tidak ditemukan di katalog publik.");
        }
        const material = mapConvexListingToMaterialVM(detail);
        return recommendUpcycling({
          material: buildMaterialReportsForAi(material),
          quantity: { value: Math.max(0.01, material.quantity || 1), unit: material.unit },
          buyer: toUpcyclingBuyer(preferences),
        });
      },
      async consult(materialId, request, preferences) {
        await requireCurrentUser();
        const detail = await invokeBackend<FunctionReturnType<typeof api.listings.getPublicDetail>>(
          "listings.getPublicDetail",
          { listingId: materialId },
        );
        if (!detail) {
          throw new AppServiceError("NOT_FOUND", "Material tidak ditemukan di katalog publik.");
        }
        const material = mapConvexListingToMaterialVM(detail);
        return consultUpcycling(
          {
            material: buildMaterialReportsForAi(material),
            quantity: { value: Math.max(0.01, material.quantity || 1), unit: material.unit },
            buyer: toUpcyclingBuyer(preferences),
          },
          request,
        );
      },
      async estimateBatchEconomics(input) {
        await requireCurrentUser();
        const { yieldUnit, ...rest } = input;
        return estimateEconomics(rest, yieldUnit);
      },
    },
    cart: {
      async getMine(): Promise<CartVM> {
        return fetchServerCart();
      },
      async addItem(materialId: string, quantity: number): Promise<CartVM> {
        await invokeBackend("cart.addItem", { listingId: materialId, quantity });
        notifyChange();
        return fetchServerCart();
      },
      async updateQuantity(itemId: string, quantity: number): Promise<CartVM> {
        await invokeBackend("cart.updateQuantity", { cartItemId: itemId, quantity });
        notifyChange();
        return fetchServerCart();
      },
      async removeItem(itemId: string): Promise<CartVM> {
        await invokeBackend("cart.removeItem", { cartItemId: itemId });
        notifyChange();
        return fetchServerCart();
      },
    },
    checkout: {
      async createDraft(sellerId: string, materialId?: string): Promise<CheckoutDraftVM> {
        const [{ user }, cart] = await Promise.all([requireCurrentUser(), fetchServerCart()]);
        const group = cart.groups.find((g) => g.sellerId === sellerId);
        if (!group || group.items.length === 0) {
          throw new AppServiceError("NOT_FOUND", "Tidak ada item keranjang untuk penjual ini.");
        }
        const selectedItems = materialId
          ? group.items.filter((item) => item.materialId === materialId)
          : group.items;
        if (selectedItems.length === 0) {
          throw new AppServiceError("NOT_FOUND", "Item bahan tidak ditemukan di keranjang penjual ini.");
        }
        const subtotal = selectedItems.reduce(
          (sum, item) => sum + item.quantity * item.pricePerUnit,
          0,
        );
        const draft: CheckoutDraftVM = {
          id: `chk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          sellerId: group.sellerId,
          sellerName: group.sellerName,
          city: group.city,
          items: selectedItems,
          subtotal,
          createdAt: Date.now(),
        };
        const drafts = readCheckoutDrafts(user.id);
        drafts[draft.id] = draft;
        writeCheckoutDrafts(user.id, drafts);
        return draft;
      },
      async getDraft(checkoutId: string): Promise<CheckoutDraftVM | null> {
        const { user } = await requireCurrentUser();
        const drafts = readCheckoutDrafts(user.id);
        return drafts[checkoutId] ?? null;
      },
      async getDeliveryOptions(
        checkoutId: string,
        buyerCity?: string,
        estimatedDistanceKm?: number | null,
        buyerProvince?: string,
        buyerCoords?: { district?: string; lat?: number; lng?: number },
      ): Promise<DeliveryOptionVM[]> {
        const { user, rawProvince } = await requireCurrentUser();
        const drafts = readCheckoutDrafts(user.id);
        const draft = drafts[checkoutId];
        if (!draft || draft.items.length === 0) return [];
        const first = draft.items[0];
        const resolvedCity = (buyerCity?.trim() || user.city?.trim() || "").trim();
        const resolvedProvince = (
          buyerProvince?.trim() ||
          (resolvedCity ? inferProvinceFromCity(resolvedCity) : "") ||
          rawProvince
        ).trim();
        const matchesUserCity =
          Boolean(user.city) &&
          resolvedCity.toLowerCase() === (user.city ?? "").trim().toLowerCase();
        const resolvedDistrict =
          buyerCoords?.district?.trim() || (matchesUserCity ? user.district : undefined);
        const resolvedLat =
          buyerCoords?.lat ?? (matchesUserCity ? user.lat : undefined);
        const resolvedLng =
          buyerCoords?.lng ?? (matchesUserCity ? user.lng : undefined);
        const validDistanceKm =
          typeof estimatedDistanceKm === "number" && Number.isFinite(estimatedDistanceKm)
            ? estimatedDistanceKm
            : undefined;
        const preview = await invokeBackend<FunctionReturnType<typeof api.orders.previewCheckout>>(
          "orders.previewCheckout",
          {
            listingId: first.materialId,
            qty: first.quantity,
            buyerCity: resolvedCity,
            buyerProvince: resolvedProvince,
            ...(resolvedDistrict ? { buyerDistrict: resolvedDistrict } : {}),
            ...(typeof resolvedLat === "number" && typeof resolvedLng === "number"
              ? { buyerLat: resolvedLat, buyerLng: resolvedLng }
              : {}),
            ...(validDistanceKm !== undefined ? { estimatedDistanceKm: validDistanceKm } : {}),
          },
        );
        return preview.deliveryOptions.map((opt) => ({
          method: convexToFrontendDeliveryMethod(opt.method),
          label: opt.label,
          allowed: opt.available,
          fee: opt.feeIdr,
          reason: opt.reason ?? undefined,
          scheduleHint: opt.estimatedEta,
          distanceKm: opt.distanceKm,
          distanceSource: opt.distanceSource,
        }));
      },
      async listPaymentMethods(): Promise<PaymentMethodVM[]> {
        return PAYMENT_METHODS;
      },
    },
    orders: {
      async create(input: CreateOrderInput): Promise<OrderVM> {
        const { user, rawProvince } = await requireCurrentUser();
        const drafts = readCheckoutDrafts(user.id);
        const draft = drafts[input.checkoutId];
        if (!draft || draft.items.length === 0) {
          throw new AppServiceError("NOT_FOUND", "Draf checkout tidak ditemukan atau sudah diproses.");
        }

        const buyerCity = (input.buyerCity?.trim() || user.city?.trim() || "").trim();
        if (!buyerCity) {
          throw new AppServiceError(
            "VALIDATION",
            "Kota pengiriman wajib diisi sebelum membuat pesanan.",
          );
        }
        const buyerProvince = (
          input.buyerProvince?.trim() ||
          inferProvinceFromCity(buyerCity) ||
          rawProvince
        ).trim();
        const selectedPayment = PAYMENT_METHODS.find((m) => m.id === input.paymentMethodId);
        const validDistanceKm =
          typeof input.estimatedDistanceKm === "number" &&
          Number.isFinite(input.estimatedDistanceKm)
            ? input.estimatedDistanceKm
            : undefined;

        const createdOrderIds: string[] = [];
        const remainingItems = [...draft.items];

        for (let idx = 0; idx < draft.items.length; idx += 1) {
          const item = draft.items[idx];
          const created = await invokeBackend<FunctionReturnType<typeof api.orders.createOrder>>(
            "orders.createOrder",
            {
              requestId: `${input.requestId}-${idx}`,
              listingId: item.materialId,
              qty: item.quantity,
              deliveryMethod: frontendToConvexDeliveryMethod(input.deliveryMethod),
              buyerProvince,
              buyerCity,
              ...(input.buyerDistrict ? { buyerDistrict: input.buyerDistrict } : {}),
              ...(typeof input.buyerLat === "number" && typeof input.buyerLng === "number"
                ? { buyerLat: input.buyerLat, buyerLng: input.buyerLng }
                : {}),
              shippingAddress: input.deliveryAddress,
              notes: input.pickupSchedule,
              ...(selectedPayment?.label ? { paymentMethodLabel: selectedPayment.label } : {}),
              ...(validDistanceKm !== undefined ? { estimatedDistanceKm: validDistanceKm } : {}),
            },
          );

          if ("ok" in created && created.ok === false) {
            if (createdOrderIds.length > 0) {
              drafts[input.checkoutId] = {
                ...draft,
                items: remainingItems,
                subtotal: remainingItems.reduce((sum, i) => sum + i.quantity * i.pricePerUnit, 0),
              };
              writeCheckoutDrafts(user.id, drafts);
              notifyChange();
            }
            throw new AppServiceError("CONFLICT", created.message);
          }

          createdOrderIds.push(created.orderId);
          const removeIndex = remainingItems.findIndex((entry) => entry.materialId === item.materialId);
          if (removeIndex >= 0) remainingItems.splice(removeIndex, 1);

          await invokeBackend("cart.removeByListing", {
            listingId: item.materialId,
          }).catch(() => {});
        }

        delete drafts[input.checkoutId];
        writeCheckoutDrafts(user.id, drafts);
        notifyChange();

        return fetchOrderOrThrow(createdOrderIds[0], "Pesanan tidak ditemukan setelah dibuat.");
      },
      async simulatePayment(orderId: string): Promise<OrderVM> {
        const payRes = await invokeBackend<FunctionReturnType<typeof api.orders.simulatePay>>(
          "orders.simulatePay",
          { orderId },
        );
        notifyChange();
        if ("ok" in payRes && payRes.ok === false) {
          throw new AppServiceError("CONFLICT", payRes.message);
        }
        return fetchOrderOrThrow(orderId);
      },
      async getPaymentStatus(orderId: string): Promise<OrderVM> {
        return fetchOrderOrThrow(orderId);
      },
      async listBuyer(statusFilter?: OrderStatus | "all"): Promise<Page<OrderVM>> {
        const rows = await invokeBackend<FunctionReturnType<typeof api.orders.listBuyerOrders>>(
          "orders.listBuyerOrders",
          { status: frontendToConvexOrderStatus(statusFilter) },
        );
        const items = rows.map((r) => mapConvexOrderToVM(r));
        return { items, nextCursor: null, total: items.length };
      },
      async getBuyerOrder(orderId: string): Promise<OrderVM | null> {
        const detail = await invokeBackend<FunctionReturnType<typeof api.orders.getOrderDetail>>(
          "orders.getOrderDetail",
          { orderId },
        ).catch(() => null);
        return detail ? mapConvexOrderToVM(detail) : null;
      },
      async listSeller(statusFilter?: OrderStatus | "all"): Promise<Page<OrderVM>> {
        const rows = await invokeBackend<FunctionReturnType<typeof api.orders.listSellerOrders>>(
          "orders.listSellerOrders",
          { status: frontendToConvexOrderStatus(statusFilter) },
        );
        const items = rows.map((r) => mapConvexOrderToVM(r));
        return { items, nextCursor: null, total: items.length };
      },
      async getSellerOrder(orderId: string): Promise<OrderVM | null> {
        const { user } = await requireCurrentUser();
        const detail = await invokeBackend<FunctionReturnType<typeof api.orders.getOrderDetail>>(
          "orders.getOrderDetail",
          { orderId },
        ).catch(() => null);
        if (!detail) return null;
        if (detail.sellerId !== user.id && user.role !== "admin") return null;
        return mapConvexOrderToVM(detail);
      },
      async accept(orderId: string): Promise<OrderVM> {
        return this.markPreparing(orderId);
      },
      async reject(orderId: string, reason: string): Promise<OrderVM> {
        return this.cancel(orderId, reason);
      },
      async markPreparing(orderId: string): Promise<OrderVM> {
        await invokeBackend("orders.markPreparing", { orderId });
        notifyChange();
        return fetchOrderOrThrow(orderId);
      },
      async markReady(orderId: string): Promise<OrderVM> {
        await invokeBackend("orders.markReady", { orderId });
        notifyChange();
        return fetchOrderOrThrow(orderId);
      },
      async markHandedOver(orderId: string): Promise<OrderVM> {
        return this.markReady(orderId);
      },
      async confirmReceived(orderId: string): Promise<OrderVM> {
        await invokeBackend("orders.confirmComplete", { orderId });
        notifyChange();
        return fetchOrderOrThrow(orderId);
      },
      async cancel(orderId: string, reason: string): Promise<OrderVM> {
        await invokeBackend("orders.cancelOrder", { orderId, reason });
        notifyChange();
        return fetchOrderOrThrow(orderId);
      },
    },
    favorites: {
      async listMine() {
        const rows = await invokeBackend<FunctionReturnType<typeof api.favorites.listMine>>(
          "favorites.listMine",
        );
        return rows.map((row) => ({
          materialId: row.listingId,
          available: row.available,
          material: row.listing
            ? mapConvexListingToMaterialVM({
                _id: row.listing._id,
                title: row.listing.title,
                category: row.listing.category,
                pricePerUnit: row.listing.pricePerUnit,
                unit: row.listing.unit,
                quantity: row.listing.stock,
                stock: row.listing.stock,
                city: row.listing.city,
                expiresAt: row.listing.expiresAt,
                status: row.listing.status,
                photoUrl: row.listing.photoUrl,
                purchasable: row.available,
              })
            : null,
        }));
      },
      async toggle(materialId: string) {
        const res = await invokeBackend<FunctionReturnType<typeof api.favorites.toggle>>(
          "favorites.toggle",
          { listingId: materialId },
        );
        notifyChange();
        return res;
      },
      async isFavorited(materialId: string) {
        if (!hasConvexBackend() || typeof window === "undefined") return false;
        try {
          const res = await invokeBackend<FunctionReturnType<typeof api.favorites.isFavorited>>(
            "favorites.isFavorited",
            { listingId: materialId },
          );
          return res.favorited;
        } catch {
          return false;
        }
      },
    },
    notifications: {
      async listMine(): Promise<NotificationVM[]> {
        if (!hasConvexBackend() || typeof window === "undefined") return [];
        try {
          const me = await invokeBackend<FunctionReturnType<typeof api.auth.me>>("auth.me");
          if (!me) return [];
          const readKeys = await invokeBackend<
            FunctionReturnType<typeof api.notifications.listReadKeys>
          >("notifications.listReadKeys").catch(() => [] as string[]);
          const readIds = new Set(readKeys);
          const list: NotificationVM[] = [];

          if (!me.user.emailVerified) {
            list.push({
              id: `verify-email-${me.user._id}`,
              userId: me.user._id,
              title: "Verifikasi Alamat Email Anda",
              body: `Masukkan kode OTP 6 digit yang dikirim ke ${me.user.email} untuk mengaktifkan keamanan penuh akun.`,
              href: "/verifikasi-email",
              read: readIds.has(`verify-email-${me.user._id}`),
              createdAt: me.user.createdAt,
            });
          }

          if (me.sellerProfile) {
            const approval = mapConvexSellerApprovalStatus(
              me.sellerProfile.verificationStatus,
              me.sellerProfile.verifiedBadge,
              true,
            );
            if (approval === "pending") {
              const id = `seller-app-pending-${me.sellerProfile._id}-${me.sellerProfile.updatedAt}`;
              list.push({
                id,
                userId: me.user._id,
                title: "Pengajuan Penjual Sedang Ditinjau Admin",
                body: `Toko ${me.sellerProfile.businessName} sedang diperiksa kelengkapannya oleh admin SABER.`,
                href: "/register/seller",
                read: readIds.has(id),
                createdAt: me.sellerProfile.updatedAt,
              });
            } else if (approval === "rejected") {
              const id = `seller-app-rejected-${me.sellerProfile._id}-${me.sellerProfile.reviewedAt ?? me.sellerProfile.updatedAt}`;
              list.push({
                id,
                userId: me.user._id,
                title: "Pengajuan Penjual Perlu Diperbaiki",
                body:
                  me.sellerProfile.verificationNote ||
                  "Pengajuan toko UMKM ditolak admin. Silakan perbaiki data toko lalu ajukan ulang.",
                href: "/register/seller",
                read: readIds.has(id),
                createdAt: me.sellerProfile.reviewedAt ?? me.sellerProfile.updatedAt,
              });
            } else if (approval === "approved" && me.sellerProfile.reviewedAt) {
              const id = `seller-app-approved-${me.sellerProfile._id}-${me.sellerProfile.reviewedAt}`;
              list.push({
                id,
                userId: me.user._id,
                title: "Akun Penjual Anda Telah Disetujui",
                body: `Toko ${me.sellerProfile.businessName} telah disetujui admin. Verifikasi ulang password untuk masuk ke Dashboard Penjual.`,
                href: "/register/seller",
                read: readIds.has(id),
                createdAt: me.sellerProfile.reviewedAt,
              });
            }
          }

          if (me.user.role === "buyer" || me.user.role === "seller") {
            const buyerOrders = await invokeBackend<
              FunctionReturnType<typeof api.orders.listBuyerOrders>
            >("orders.listBuyerOrders").catch(() => []);
            for (const order of buyerOrders.slice(0, 6)) {
              const id = `buyer-order-${order._id}-${order.status}`;
              list.push({
                id,
                userId: me.user._id,
                title: `Pesanan ${order.orderCode}: ${order.status.replace(/_/g, " ")}`,
                body: `${order.listingTitleSnapshot} (${order.qty} ${order.unitSnapshot})`,
                href: `/buyer/orders/${order._id}`,
                read: readIds.has(id),
                createdAt: order.completedAt ?? order.readyAt ?? order.paidAt ?? order.createdAt,
              });
            }
          }

          if (me.user.role === "seller") {
            const sellerOrders = await invokeBackend<
              FunctionReturnType<typeof api.orders.listSellerOrders>
            >("orders.listSellerOrders").catch(() => []);
            for (const order of sellerOrders.slice(0, 6)) {
              const id = `seller-order-${order._id}-${order.status}`;
              list.push({
                id,
                userId: me.user._id,
                title: `Pesanan Masuk ${order.orderCode}`,
                body: `${order.buyerInfo.name} memesan ${order.listingTitleSnapshot} (${order.qty} ${order.unitSnapshot})`,
                href: `/seller/orders/${order._id}`,
                read: readIds.has(id),
                createdAt: order.paidAt ?? order.createdAt,
              });
            }
          }

          return list.sort((a, b) => b.createdAt - a.createdAt);
        } catch {
          return [];
        }
      },
      async markRead(id: string) {
        if (!hasConvexBackend() || typeof window === "undefined") return;
        await invokeBackend("notifications.markRead", { notifKey: id }).catch(() => {});
        notifyChange();
      },
      async markAllRead() {
        const items = await this.listMine();
        if (items.length === 0) return;
        await invokeBackend("notifications.markAllRead", {
          notifKeys: items.map((item) => item.id),
        }).catch(() => {});
        notifyChange();
      },
    },
    reports: {
      async create(input): Promise<ReportVM> {
        const { user } = await requireCurrentUser();
        const targetType = input.targetType === "material" ? "listing" : input.targetType;
        const res = await invokeBackend<FunctionReturnType<typeof api.reports.create>>(
          "reports.create",
          {
            targetType,
            targetId: input.targetId,
            targetLabel: input.targetLabel,
            reason: input.reason,
          },
        );
        return {
          id: res.reportId,
          reporterId: user.id,
          reporterName: user.name,
          targetType: input.targetType,
          targetId: input.targetId,
          targetLabel: input.targetLabel,
          reason: input.reason,
          status: "open",
          createdAt: Date.now(),
        };
      },
    },
    reviews: {
      async listByListing(listingId: string, limit = 20): Promise<ListingReviewsSummaryVM> {
        const empty: ListingReviewsSummaryVM = {
          listingId,
          averageRating: null,
          reviewCount: 0,
          distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
          items: [],
        };
        if (!hasConvexBackend() || typeof window === "undefined") return empty;
        try {
          const res = await invokeBackend<FunctionReturnType<typeof api.reviews.listByListing>>(
            "reviews.listByListing",
            { listingId, limit },
          );
          return {
            listingId: res.listingId,
            averageRating: res.averageRating,
            reviewCount: res.reviewCount,
            distribution: res.distribution,
            items: res.items.map((item) => ({
              id: item._id,
              orderId: item.orderId,
              listingId: item.listingId,
              sellerId: item.sellerId,
              buyerName: item.buyerName,
              rating: item.rating,
              comment: item.comment,
              verifiedPurchase: item.verifiedPurchase,
              createdAt: item.createdAt,
            })),
          };
        } catch {
          return empty;
        }
      },
      async getOrderReview(orderId: string): Promise<ReviewVM | null> {
        if (!hasConvexBackend() || typeof window === "undefined") return null;
        try {
          const res = await invokeBackend<FunctionReturnType<typeof api.reviews.getOrderReview>>(
            "reviews.getOrderReview",
            { orderId },
          );
          if (!res) return null;
          return {
            id: res._id,
            orderId: res.orderId,
            listingId: res.listingId,
            sellerId: res.sellerId,
            buyerName: res.buyerName,
            rating: res.rating,
            comment: res.comment,
            verifiedPurchase: res.verifiedPurchase,
            createdAt: res.createdAt,
          };
        } catch {
          return null;
        }
      },
      async create(input): Promise<ReviewVM> {
        const res = await invokeBackend<FunctionReturnType<typeof api.reviews.createReview>>(
          "reviews.createReview",
          {
            orderId: input.orderId,
            rating: input.rating,
            comment: input.comment,
          },
        );
        notifyChange();
        return {
          id: res._id,
          orderId: res.orderId,
          listingId: res.listingId,
          sellerId: res.sellerId,
          buyerName: res.buyerName,
          rating: res.rating,
          comment: res.comment,
          verifiedPurchase: res.verifiedPurchase,
          createdAt: res.createdAt,
        };
      },
    },
    admin: {
      async getDashboard(period: ImpactPeriod = "all"): Promise<AdminDashboardVM> {
        const [dash, pending, users, impactRes] = await Promise.all([
          invokeBackend<FunctionReturnType<typeof api.admin.getDashboard>>("admin.getDashboard"),
          invokeBackend<FunctionReturnType<typeof api.admin.listPendingQueue>>(
            "admin.listPendingQueue",
          ),
          invokeBackend<FunctionReturnType<typeof api.admin.listUsers>>("admin.listUsers"),
          invokeBackend<FunctionReturnType<typeof api.impact.getPlatformImpact>>(
            "impact.getPlatformImpact",
            { period },
          ),
        ]);

        const latestQueue = pending.slice(0, 6).map((item) =>
          mapConvexListingToMaterialVM({
            ...item,
            status: "menunggu_verifikasi",
            description: `${item.title} (${item.jenisBahan})`,
          }),
        );

        return {
          sellerCount: dash.counts.sellerCount ?? users.filter((u) => u.role === "seller").length,
          buyerCount: dash.counts.buyerCount ?? users.filter((u) => u.role === "buyer").length,
          pendingCount: dash.counts.pendingVerification,
          pendingSellerApplicationsCount: dash.counts.pendingSellerApplications ?? 0,
          publishedCount: dash.counts.activeListings,
          rejectedCount: dash.counts.rejectedListings ?? 0,
          openReportsCount: dash.counts.openReports,
          impact: {
            completedOrderCount: impactRes.summary.completedOrdersCount,
            transferredKnownWeightKg: impactRes.summary.totalKgDiverted,
            estimatedCo2SavedKg: impactRes.summary.estimatedCo2SavedKg,
            ordersWithKnownWeight: Math.max(
              0,
              impactRes.summary.completedOrdersCount - impactRes.summary.nonKgOrdersCount,
            ),
            itemsWithUnknownWeight: impactRes.summary.nonKgOrdersCount,
            estimatedSellerRevenueIdr: impactRes.summary.estimatedSellerRevenueIdr,
            activeSellersCount: impactRes.summary.activeSellersCount,
            activeListingsCount: impactRes.summary.activeListingsCount,
            activeCitiesCount: impactRes.summary.activeCitiesCount,
            totalAvailableStockKg: impactRes.summary.totalAvailableStockKg,
            methodologyNote: impactRes.methodologyNote,
            mode: impactRes.isSimulation ? "simulated" : "real",
            period,
            periodStart: null,
            periodEnd: Date.now(),
          },
          latestQueue,
        };
      },
      async listPendingMaterials(filters?: MaterialFilters): Promise<Page<MaterialVM>> {
        const rows = await invokeBackend<FunctionReturnType<typeof api.admin.listPendingQueue>>(
          "admin.listPendingQueue",
          {
            category:
              filters?.category && filters.category !== "all" && filters.category !== "unknown"
                ? frontendToConvexCategory(filters.category)
                : undefined,
          },
        );
        const mapped = rows.map((row) =>
          mapConvexListingToMaterialVM({
            ...row,
            status: "menunggu_verifikasi",
            description: `${row.title} (${row.jenisBahan})`,
          }),
        );
        return applyClientListingFilters(mapped, filters);
      },
      async getMaterialReview(id: string): Promise<MaterialVM | null> {
        return fetchReviewOrThrow(id).catch(() => null);
      },
      async saveReviewEvidence(input): Promise<MaterialVM> {
        await invokeBackend("admin.saveReviewNotes", {
          listingId: input.materialId,
          blacklistChecklist: mapFrontendBlacklistToConvex(input.blacklistChecklist),
          reviewNotes: input.notes,
          reviewerObservation: input.report,
        });
        notifyChange();
        const updated = await fetchReviewOrThrow(input.materialId);
        return {
          ...updated,
          reviewerBlacklistChecklist: input.blacklistChecklist,
          adminNote: input.notes ?? updated.adminNote,
        };
      },
      async approveMaterial(input): Promise<MaterialVM> {
        await invokeBackend("admin.approveMaterial", {
          listingId: input.materialId,
          reason: input.notes?.trim() || input.reason?.trim() || undefined,
        });
        notifyChange();
        return fetchReviewOrThrow(input.materialId);
      },
      async requestRevision(input): Promise<MaterialVM> {
        await invokeBackend("admin.requestRevision", {
          listingId: input.materialId,
          reason: input.reason?.trim() || input.notes?.trim() || "",
        });
        notifyChange();
        return fetchReviewOrThrow(input.materialId);
      },
      async rejectMaterial(input): Promise<MaterialVM> {
        await invokeBackend("admin.rejectMaterial", {
          listingId: input.materialId,
          reason: input.reason?.trim() || input.notes?.trim() || "",
        });
        notifyChange();
        return fetchReviewOrThrow(input.materialId);
      },
      async listAllMaterials(filters?: MaterialFilters): Promise<Page<MaterialVM>> {
        const rows = await invokeBackend<FunctionReturnType<typeof api.admin.listAllMaterials>>(
          "admin.listAllMaterials",
          {
            status: frontendToConvexListingStatus(filters?.status),
            category:
              filters?.category && filters.category !== "all" && filters.category !== "unknown"
                ? frontendToConvexCategory(filters.category)
                : undefined,
            search: filters?.search,
          },
        );
        const mapped = rows.map((r) => mapConvexListingToMaterialVM(r));
        return applyClientListingFilters(mapped, filters);
      },
      async deactivateMaterial(materialId: string, reason: string): Promise<MaterialVM> {
        await invokeBackend("admin.deactivateMaterial", {
          listingId: materialId,
          reason,
        });
        notifyChange();
        return fetchReviewOrThrow(materialId);
      },
      async listUsers(roleFilter?: Role | "all"): Promise<Page<UserVM>> {
        const rows = await invokeBackend<FunctionReturnType<typeof api.admin.listUsers>>(
          "admin.listUsers",
          { role: roleFilter && roleFilter !== "all" ? roleFilter : undefined },
        );
        const items = rows.map((u) => mapConvexUserToVM(u, null));
        return { items, nextCursor: null, total: items.length };
      },
      async getUserDetail(userId: string): Promise<UserVM | null> {
        const res = await invokeBackend<FunctionReturnType<typeof api.admin.getUserDetail>>(
          "admin.getUserDetail",
          { userId },
        ).catch(() => null);
        return res ? mapConvexUserToVM(res.user, res.sellerProfile) : null;
      },
      async updateUserStatus(
        userId: string,
        status: "active" | "suspended",
        reason: string,
      ): Promise<UserVM> {
        await invokeBackend("admin.updateUserStatus", { userId, status, reason });
        notifyChange();
        const updated = await this.getUserDetail(userId);
        if (!updated) throw new AppServiceError("NOT_FOUND", "Pengguna tidak ditemukan.");
        return updated;
      },
      async listOrders(statusFilter?: OrderStatus | "all"): Promise<Page<OrderVM>> {
        const rows = await invokeBackend<FunctionReturnType<typeof api.admin.listAllOrders>>(
          "admin.listAllOrders",
          { status: frontendToConvexOrderStatus(statusFilter) },
        );
        const items = rows.map((r) => mapConvexOrderToVM(r));
        return { items, nextCursor: null, total: items.length };
      },
      async listReports(
        statusFilter?: "all" | "open" | "resolved" | "dismissed",
      ): Promise<Page<ReportVM>> {
        const convexStatus =
          statusFilter === "open"
            ? "terbuka"
            : statusFilter === "resolved"
              ? "selesai"
              : statusFilter === "dismissed"
                ? "ditolak"
                : undefined;
        const rows = await invokeBackend<FunctionReturnType<typeof api.reports.listAll>>(
          "reports.listAll",
          { status: convexStatus },
        );
        const items: ReportVM[] = rows.map((r) => ({
          id: r._id,
          reporterId: r.reporterId,
          reporterName: r.reporterName,
          targetType: r.targetType === "listing" ? "material" : r.targetType,
          targetId: r.targetId,
          targetLabel: r.targetLabel,
          reason: r.reason,
          status:
            r.status === "terbuka"
              ? "open"
              : r.status === "selesai"
                ? "resolved"
                : "dismissed",
          resolutionNote: r.resolutionNote,
          createdAt: r.createdAt,
          resolvedAt: r.resolvedAt,
        }));
        return { items, nextCursor: null, total: items.length };
      },
      async resolveReport(reportId, status, resolutionNote): Promise<ReportVM> {
        const convexStatus = status === "resolved" ? "selesai" : "ditolak";
        await invokeBackend("reports.resolve", {
          reportId,
          status: convexStatus,
          resolutionNote,
        });
        notifyChange();
        const list = await this.listReports("all");
        const found = list.items.find((r) => r.id === reportId);
        if (!found) throw new AppServiceError("NOT_FOUND", "Laporan tidak ditemukan.");
        return found;
      },
      async getPolicies() {
        return {
          safetyPolicyVersion: materialSafetyPolicy.version,
          suitabilityRulesetVersion: suitabilityRules.version,
          upcyclingRulesetVersion: recommendationRulesVersion,
          knowledgeBaseVersion,
          activeServerPolicyVersion: "saber-policy-2026-v1",
          activationEnabled: true,
          notes:
            "Kebijakan keselamatan material SABER aktif pada Convex Cloud backend dan diterapkan pada setiap verifikasi admin.",
        };
      },
      async listAuditLogs(entityId?: string): Promise<Page<AuditLogVM>> {
        const rows = await invokeBackend<FunctionReturnType<typeof api.admin.listAuditLogs>>(
          "admin.listAuditLogs",
          { targetId: entityId, limit: 50 },
        );
        const items: AuditLogVM[] = rows.map((log) => ({
          id: log._id,
          actorId: log.adminId,
          actorName: log.adminName,
          actorRole: "admin",
          action: log.decision,
          entityType: log.targetType === "listing" ? "material" : log.targetType,
          entityId: log.targetId,
          reason: log.reason,
          createdAt: log.createdAt,
        }));
        return { items, nextCursor: null, total: items.length };
      },
      async listSellerApplications(
        statusFilter?: "all" | "pending" | "approved" | "rejected",
      ): Promise<Page<SellerApplicationVM>> {
        const convexStatus =
          statusFilter === "pending"
            ? "menunggu_verifikasi"
            : statusFilter === "approved"
              ? "disetujui"
              : statusFilter === "rejected"
                ? "ditolak"
                : undefined;
        const rows = await invokeBackend<
          FunctionReturnType<typeof api.admin.listSellerApplications>
        >("admin.listSellerApplications", { status: convexStatus });
        const items: SellerApplicationVM[] = rows.map((row) => ({
          userId: row.userId,
          userName: row.user.name,
          userEmail: row.user.email,
          emailVerified: row.user.emailVerified,
          userStatus: row.user.status,
          userRole: row.user.role,
          phone: row.user.whatsapp,
          address: row.user.address,
          businessName: row.businessName,
          businessType: row.businessType,
          picName: row.picName,
          province: row.province,
          city: row.city,
          pickupAddress: row.pickupAddress,
          operationalHours: row.operationalHours,
          description: row.description || undefined,
          status:
            row.verificationStatus === "disetujui"
              ? "approved"
              : row.verificationStatus === "ditolak"
                ? "rejected"
                : "pending",
          verificationNote: row.verificationNote ?? undefined,
          submittedAt: row.submittedAt,
          reviewedAt: row.reviewedAt,
        }));
        return { items, nextCursor: null, total: items.length };
      },
      async approveSellerApplication(
        userId: string,
        reason?: string,
      ): Promise<SellerApplicationVM> {
        await invokeBackend("admin.approveSellerApplication", {
          userId,
          reason: reason?.trim() || undefined,
        });
        notifyChange();
        const page = await this.listSellerApplications("all");
        const found = page.items.find((item) => item.userId === userId);
        if (!found) throw new AppServiceError("NOT_FOUND", "Pengajuan penjual tidak ditemukan.");
        return found;
      },
      async rejectSellerApplication(
        userId: string,
        reason: string,
      ): Promise<SellerApplicationVM> {
        await invokeBackend("admin.rejectSellerApplication", {
          userId,
          reason: reason.trim(),
        });
        notifyChange();
        const page = await this.listSellerApplications("all");
        const found = page.items.find((item) => item.userId === userId);
        if (!found) throw new AppServiceError("NOT_FOUND", "Pengajuan penjual tidak ditemukan.");
        return found;
      },
    },
  };
}
