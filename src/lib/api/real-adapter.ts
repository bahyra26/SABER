import { ConvexHttpClient } from "convex/browser";
import type { Id } from "../../../convex/_generated/dataModel";
import {
  assessMaterialIntelligence,
  consultUpcycling,
  estimateEconomics,
  knowledgeBaseVersion,
  materialFromReports,
  materialSafetyPolicy,
  recommendationRulesVersion,
  suitabilityRules,
} from "../ai";
import { evaluateRevisedPolicyOverlay } from "../policy/mock-revised-policy";
import type { MaterialFilters, UpcyclingPreferencesInput } from "./contracts";
import { AppServiceError, type MaterialVM, type Page } from "../../types/domain";
import type { AppApi } from "./contracts";
import type { SellerCategory } from "../materials";

function unavailable(operation: string): never {
  throw new AppServiceError(
    "UNAVAILABLE",
    `Operasi ${operation} belum terhubung ke backend produksi atau penyedia autentikasi Convex belum dikonfigurasi.`,
  );
}

function unauthenticated(): never {
  throw new AppServiceError(
    "UNAUTHENTICATED",
    "Autentikasi nyata (Convex Auth) belum terhubung. Masuk tidak tersedia di mode Real tanpa penyedia identitas.",
  );
}

function getClient(): ConvexHttpClient | null {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!url) return null;
  return new ConvexHttpClient(url);
}

function mapPublicConvexRow(row: {
  _id: string;
  title: string;
  description: string;
  category: SellerCategory;
  materialName: string;
  condition: string;
  quantity: number;
  unit: string;
  price: number;
  location: string;
  pickup: boolean;
  localDelivery: boolean;
  photoUrl: string | null;
}): MaterialVM {
  const now = Date.now();
  const provenance = {
    source: "seller" as const,
    reportId: row._id,
    reportedAt: new Date(now).toISOString(),
  };
  const intelligence = assessMaterialIntelligence({
    material: materialFromReports(
      {
        materialCategory: row.category,
        materialName: row.materialName,
        materialProvenance: provenance,
      },
      [],
    ),
    quantity: { value: Math.max(0.01, row.quantity || 1), unit: row.unit || "kg" },
  });
  const deliveryMethods: MaterialVM["deliveryMethods"] = [
    ...(row.pickup ? (["pickup"] as const) : []),
    ...(row.localDelivery ? (["local_courier"] as const) : []),
  ];
  const policyOverlay = evaluateRevisedPolicyOverlay({
    category: row.category,
    city: row.location,
    pickupAddress: row.location,
    declaredFreeOfProhibitedMaterials: false,
    generatedAt: null,
    intelligence,
  });
  return {
    id: row._id,
    sellerId: "convex-seller",
    sellerName: "Penjual Terverifikasi",
    name: row.title,
    description: row.description,
    category: row.category,
    subtype: row.materialName,
    imageUrls: row.photoUrl ? [row.photoUrl] : [],
    quantity: row.quantity,
    unit: row.unit,
    pricePerUnit: row.price,
    minimumOrder: 1,
    city: row.location,
    pickupAddress: row.location,
    availableHours: "Sesuai konfirmasi penjual",
    deliveryMethods: deliveryMethods.length ? deliveryMethods : ["pickup"],
    status: "published",
    characteristics: policyOverlay.characteristics,
    generatedAt: null,
    uploadedAt: null,
    policyVersion: policyOverlay.version,
    canPurchase: false,
    declaredFreeOfProhibitedMaterials: false,
    declarationPolicyVersion: null,
    declaredAt: null,
    policyOverlay,
    expiresAt: null,
    createdAt: now,
    updatedAt: now,
    conditionNote: row.condition,
    sellerCorrected: null,
    intelligence,
    version: 1,
  };
}

function toConvexBuyerArgs(id: string, preferences?: UpcyclingPreferencesInput) {
  return {
    id: id as Id<"materials">,
    ...(preferences?.tools && preferences.tools.length ? { tools: preferences.tools } : {}),
    ...(preferences?.skill ? { skill: preferences.skill } : {}),
    ...(preferences?.intendedUse ? { intendedUse: preferences.intendedUse } : {}),
    ...(preferences?.goalRecipeId ? { goalRecipeId: preferences.goalRecipeId } : {}),
    ...(preferences?.availableMinutes !== undefined
      ? { availableMinutes: preferences.availableMinutes }
      : {}),
    ...(preferences?.budgetIdr !== undefined ? { budgetIdr: preferences.budgetIdr } : {}),
  };
}

export function createRealApi(): AppApi {
  return {
    auth: {
      async me() {
        return null;
      },
      async signIn() {
        unauthenticated();
      },
      async signInDemo() {
        throw new AppServiceError("FORBIDDEN", "Akun demo tidak tersedia pada mode produksi/real.");
      },
      async signUpSeller() {
        unavailable("auth.signUpSeller");
      },
      async signUpBuyer() {
        unavailable("auth.signUpBuyer");
      },
      async activateSeller() {
        unavailable("auth.activateSeller");
      },
      async verifySellerSession() {
        unauthenticated();
      },
      async signInAdmin() {
        unauthenticated();
      },
      async signOut() {
        return;
      },
      async requestPasswordReset() {
        unavailable("auth.requestPasswordReset");
      },
    },
    profiles: {
      async completeSellerProfile() {
        unavailable("profiles.completeSellerProfile");
      },
      async completeBuyerProfile() {
        unavailable("profiles.completeBuyerProfile");
      },
      async updateBuyer() {
        unavailable("profiles.updateBuyer");
      },
      async updateSeller() {
        unavailable("profiles.updateSeller");
      },
      async getPublicSeller() {
        return null;
      },
    },
    seller: {
      async getDashboard() {
        unavailable("seller.getDashboard");
      },
      async listTransactions() {
        unavailable("transactions.listSeller");
      },
    },
    impact: {
      async getSellerImpact() {
        unavailable("impact.getSellerImpact");
      },
      async getPlatformImpact() {
        unavailable("impact.getPlatformImpact");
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
      async listMine() {
        unauthenticated();
      },
      async getMine() {
        unauthenticated();
      },
      async saveDraft() {
        unavailable("materials.saveDraft");
      },
      async submitForReview() {
        unauthenticated();
      },
      async createAndSubmit() {
        unauthenticated();
      },
      async update() {
        unavailable("materials.update");
      },
      async removeDraft() {
        unavailable("materials.removeDraft");
      },
      async deactivate() {
        unavailable("materials.deactivate");
      },
      async listPublished(filters?: MaterialFilters): Promise<Page<MaterialVM>> {
        const client = getClient();
        if (!client) unavailable("materials.listPublic (NEXT_PUBLIC_CONVEX_URL belum diatur)");
        const { api } = await import("../../../convex/_generated/api");
        const rows = await client.query(api.materials.listPublic, {});
        const mapped = rows.map(mapPublicConvexRow);
        const search = filters?.search?.trim().toLowerCase() ?? "";
        const filtered = mapped.filter((item) => {
          if (filters?.category && filters.category !== "all" && item.category !== filters.category) {
            return false;
          }
          if (filters?.city && !item.city.toLowerCase().includes(filters.city.trim().toLowerCase())) {
            return false;
          }
          if (search && !`${item.name} ${item.description}`.toLowerCase().includes(search)) {
            return false;
          }
          return true;
        });
        return { items: filtered, nextCursor: null, total: filtered.length };
      },
      async listExpiredPublic() {
        unavailable("materials.listExpiredPublic");
      },
      async getPublished(id: string) {
        const page = await this.listPublished();
        return page.items.find((item) => item.id === id) ?? null;
      },
      async getMaterialForBuyerView(id: string) {
        return this.getPublished(id);
      },
    },
    ai: {
      async getRecommendations(materialId, preferences) {
        const client = getClient();
        if (!client) unavailable("materials.recommendForListing");
        const { api } = await import("../../../convex/_generated/api");
        const result = await client.query(
          api.materials.recommendForListing,
          toConvexBuyerArgs(materialId, preferences),
        );
        if (!result) {
          throw new AppServiceError(
            "NOT_FOUND",
            "Material tidak tersedia untuk rekomendasi publik atau kebijakan server belum diaktifkan.",
          );
        }
        return result;
      },
      async consult(materialId, request, preferences) {
        void materialId;
        void request;
        void preferences;
        void consultUpcycling;
        unavailable("ai.consult (kontrak query server belum tersedia untuk listing Convex publik)");
      },
      async estimateBatchEconomics(input) {
        const { yieldUnit, ...rest } = input;
        return estimateEconomics(rest, yieldUnit);
      },
    },
    cart: {
      async getMine() {
        unavailable("cart.getMine");
      },
      async addItem() {
        unavailable("cart.addItem");
      },
      async updateQuantity() {
        unavailable("cart.updateQuantity");
      },
      async removeItem() {
        unavailable("cart.removeItem");
      },
    },
    checkout: {
      async createDraft() {
        unavailable("checkout.createDraft");
      },
      async getDraft() {
        unavailable("checkout.getDraft");
      },
      async getDeliveryOptions() {
        unavailable("checkout.getDeliveryOptions");
      },
      async listPaymentMethods() {
        unavailable("payments.listMethods");
      },
    },
    orders: {
      async create() {
        unavailable("orders.create");
      },
      async simulatePayment() {
        unavailable("payments.simulate");
      },
      async getPaymentStatus() {
        unavailable("payments.getStatus");
      },
      async listBuyer() {
        unavailable("orders.listBuyer");
      },
      async getBuyerOrder() {
        unavailable("orders.getBuyerOrder");
      },
      async listSeller() {
        unavailable("orders.listSeller");
      },
      async getSellerOrder() {
        unavailable("orders.getSellerOrder");
      },
      async accept() {
        unavailable("orders.accept");
      },
      async reject() {
        unavailable("orders.reject");
      },
      async markPreparing() {
        unavailable("orders.markPreparing");
      },
      async markReady() {
        unavailable("orders.markReady");
      },
      async markHandedOver() {
        unavailable("orders.markHandedOver");
      },
      async confirmReceived() {
        unavailable("orders.confirmReceived");
      },
      async cancel() {
        unavailable("orders.cancel");
      },
    },
    favorites: {
      async listMine() {
        unavailable("favorites.listMine");
      },
      async toggle() {
        unavailable("favorites.toggle");
      },
      async isFavorited() {
        return false;
      },
    },
    notifications: {
      async listMine() {
        unavailable("notifications.listMine");
      },
      async markRead() {
        unavailable("notifications.markRead");
      },
      async markAllRead() {
        unavailable("notifications.markAllRead");
      },
    },
    reports: {
      async create() {
        unavailable("reports.create");
      },
    },
    admin: {
      async getDashboard() {
        unavailable("admin.getDashboard");
      },
      async listPendingMaterials() {
        unauthenticated();
      },
      async getMaterialReview() {
        unauthenticated();
      },
      async saveReviewEvidence() {
        unauthenticated();
      },
      async approveMaterial() {
        unauthenticated();
      },
      async requestRevision() {
        unavailable("admin.requestRevision");
      },
      async rejectMaterial() {
        unauthenticated();
      },
      async listAllMaterials() {
        unavailable("admin.listMaterials");
      },
      async deactivateMaterial() {
        unavailable("admin.deactivateMaterial");
      },
      async listUsers() {
        unavailable("admin.listUsers");
      },
      async getUserDetail() {
        unavailable("admin.getUserDetail");
      },
      async updateUserStatus() {
        unavailable("admin.updateUserStatus");
      },
      async listOrders() {
        unavailable("admin.listOrders");
      },
      async listReports() {
        unavailable("admin.listReports");
      },
      async resolveReport() {
        unavailable("admin.resolveReport");
      },
      async getPolicies() {
        return {
          safetyPolicyVersion: materialSafetyPolicy.version,
          suitabilityRulesetVersion: suitabilityRules.version,
          upcyclingRulesetVersion: recommendationRulesVersion,
          knowledgeBaseVersion,
          activeServerPolicyVersion: null,
          activationEnabled: false,
          notes:
            "Kebijakan aktif dikelola oleh environment variable server Convex (SABER_ACTIVE_SAFETY_POLICY).",
        };
      },
      async listAuditLogs() {
        unavailable("admin.listAuditLogs");
      },
    },
  };
}
