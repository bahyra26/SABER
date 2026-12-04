import {
  consultUpcycling,
  estimateEconomics,
  materialSafetyPolicy,
  recommendUpcycling,
  suitabilityRules,
  recommendationRulesVersion,
  knowledgeBaseVersion,
  type RecordedMaterialReport,
  materialFromReports,
} from "../ai";
import {
  isMaterialEligibleForPublic,
  isMaterialExpired,
  listingStatusLabels,
} from "../utils/format";
import {
  categoryPlaceholderImages,
  computeMaterialIntelligence,
} from "../../mocks/fixtures";
import type { MockStoreState } from "../../mocks/store";
import {
  AppServiceError,
  type CartItemVM,
  type CartVM,
  type MaterialVM,
  type OrderVM,
  type Page,
  type Role,
  type UserVM,
} from "../../types/domain";
import type {
  AppApi,
  CreateOrderInput,
  EconomicSimulationInput,
  MaterialDraftInput,
  MaterialFilters,
  UpcyclingPreferencesInput,
} from "./contracts";

export type MockAdapterOptions = {
  store: MockStoreState;
  onMutate?: () => void;
  now?: () => number;
};

const DAY_MS = 86_400_000;

function makeId(prefix: string, nowMs: number): string {
  const suffix =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${nowMs}-${suffix}`;
}

function paginate<T>(items: T[], limit = 24, cursor?: string | null): Page<T> {
  const start = cursor ? Number(cursor) : 0;
  const offset = Number.isFinite(start) && start >= 0 ? start : 0;
  const slice = items.slice(offset, offset + limit);
  const next = offset + slice.length < items.length ? String(offset + slice.length) : null;
  return { items: slice, nextCursor: next, total: items.length };
}

function buildCartVM(items: CartItemVM[], materials: MaterialVM[]): CartVM {
  const bySeller = new Map<string, CartItemVM[]>();
  const synced = items.map((item) => {
    const latest = materials.find((mat) => mat.id === item.materialId);
    if (!latest) return item;
    return {
      ...item,
      materialName: latest.name,
      pricePerUnit: latest.pricePerUnit,
      minimumOrder: latest.minimumOrder,
      availableStock: latest.quantity,
      status: latest.status,
      expiresAt: latest.expiresAt,
    };
  });
  for (const item of synced) {
    const group = bySeller.get(item.sellerId) ?? [];
    group.push(item);
    bySeller.set(item.sellerId, group);
  }
  const groups = [...bySeller.entries()].map(([sellerId, groupItems]) => ({
    sellerId,
    sellerName: groupItems[0].sellerName,
    city: groupItems[0].city,
    items: groupItems,
    subtotal: groupItems.reduce((sum, entry) => sum + entry.quantity * entry.pricePerUnit, 0),
  }));
  return {
    groups,
    totalItems: synced.reduce((sum, entry) => sum + entry.quantity, 0),
    totalAmount: groups.reduce((sum, group) => sum + group.subtotal, 0),
  };
}

function filterMaterials(
  source: MaterialVM[],
  filters: MaterialFilters = {},
  nowMs: number,
): MaterialVM[] {
  const q = filters.search?.trim().toLowerCase() ?? "";
  const city = filters.city?.trim().toLowerCase() ?? "";
  const cond = filters.conditionKeyword?.trim().toLowerCase() ?? "";
  const list = source.filter((item) => {
    if (filters.category && filters.category !== "all" && item.category !== filters.category) {
      return false;
    }
    if (filters.status && filters.status !== "all" && item.status !== filters.status) {
      return false;
    }
    if (
      filters.safetyStatus &&
      filters.safetyStatus !== "all" &&
      item.intelligence.safety.status !== filters.safetyStatus
    ) {
      return false;
    }
    if (
      filters.deliveryMethod &&
      filters.deliveryMethod !== "all" &&
      !item.deliveryMethods.includes(filters.deliveryMethod)
    ) {
      return false;
    }
    if (city && !item.city.toLowerCase().includes(city)) return false;
    if (cond && !item.conditionNote.toLowerCase().includes(cond)) return false;
    if (filters.maxPrice !== undefined && Number.isFinite(filters.maxPrice) && item.pricePerUnit > filters.maxPrice) {
      return false;
    }
    if (filters.minStock !== undefined && Number.isFinite(filters.minStock) && item.quantity < filters.minStock) {
      return false;
    }
    if (q) {
      const hay = `${item.name} ${item.subtype ?? ""} ${item.description} ${item.sellerName} ${item.city}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sorted = [...list];
  switch (filters.sort) {
    case "price_asc":
      sorted.sort((a, b) => a.pricePerUnit - b.pricePerUnit);
      break;
    case "price_desc":
      sorted.sort((a, b) => b.pricePerUnit - a.pricePerUnit);
      break;
    case "expiry_asc":
      sorted.sort((a, b) => (a.expiresAt ?? Number.MAX_SAFE_INTEGER) - (b.expiresAt ?? Number.MAX_SAFE_INTEGER));
      break;
    default:
      sorted.sort((a, b) => b.createdAt - a.createdAt);
      break;
  }
  void nowMs;
  return sorted;
}

function buildMaterialReports(material: MaterialVM) {
  const sellerProvenance = {
    source: "seller" as const,
    reportId: material.id,
    reportedAt: new Date(material.createdAt).toISOString(),
  };
  const reports: RecordedMaterialReport[] = [];
  if (material.sellerReport) {
    reports.push({ report: material.sellerReport, provenance: sellerProvenance });
  }
  if (material.reviewerReport) {
    reports.push({
      report: material.reviewerReport.report,
      provenance: {
        source: "human_review",
        reviewId: `${material.id}-rev`,
        reviewerId: material.reviewerReport.actorId,
        reviewedAt: new Date(material.reviewerReport.recordedAt).toISOString(),
      },
    });
  }
  return materialFromReports(
    {
      materialCategory: material.category,
      materialName: material.name,
      materialProvenance: sellerProvenance,
    },
    reports,
  );
}

function toUpcyclingBuyer(preferences?: UpcyclingPreferencesInput) {
  if (!preferences) return undefined;
  return {
    ...(preferences.intendedUse ? { intendedUse: preferences.intendedUse } : {}),
    ...(preferences.goalRecipeId ? { goalRecipeId: preferences.goalRecipeId } : {}),
    ...(preferences.skill ? { skill: preferences.skill } : {}),
    ...(preferences.tools && preferences.tools.length > 0 ? { tools: preferences.tools } : {}),
    ...(preferences.availableMinutes !== undefined ? { availableMinutes: preferences.availableMinutes } : {}),
    ...(preferences.budgetIdr !== undefined ? { budgetIdr: preferences.budgetIdr } : {}),
    ...(preferences.excludedProcesses && preferences.excludedProcesses.length > 0
      ? { excludedProcesses: preferences.excludedProcesses }
      : {}),
  };
}

function toRecipeEvidence(material: MaterialVM, preferences?: UpcyclingPreferencesInput) {
  const ids = preferences?.confirmedRecipeIds ?? [];
  if (!ids.length) return undefined;
  const provenance = {
    source: "seller" as const,
    reportId: `${material.id}-stock-sim`,
    reportedAt: new Date(material.createdAt).toISOString(),
  };
  return Object.fromEntries(ids.map((id) => [id, [{ state: "known" as const, value: true, provenance }]]));
}

export function createMockApi({ store, onMutate, now = () => Date.now() }: MockAdapterOptions): AppApi {
  const commit = () => onMutate?.();

  function currentUser(): UserVM | null {
    if (!store.currentUserId) return null;
    return store.users.find((u) => u.id === store.currentUserId) ?? null;
  }

  function requireUser(roles?: Role[]): UserVM {
    const user = currentUser();
    if (!user) throw new AppServiceError("UNAUTHENTICATED", "Silakan masuk terlebih dahulu.");
    if (user.status === "suspended") {
      throw new AppServiceError("FORBIDDEN", "Akun Anda sedang ditangguhkan oleh admin.");
    }
    if (roles && !roles.includes(user.role)) {
      throw new AppServiceError("FORBIDDEN", "Anda tidak memiliki izin untuk mengakses tindakan ini.");
    }
    return user;
  }

  function addNotification(userId: string, title: string, body: string, href?: string) {
    store.notifications.unshift({
      id: makeId("notif", now()),
      userId,
      title,
      body,
      href,
      read: false,
      createdAt: now(),
    });
  }

  function addAudit(
    actor: UserVM,
    action: string,
    entityType: "material" | "user" | "order" | "report" | "policy",
    entityId: string,
    reason?: string,
  ) {
    store.auditLogs.unshift({
      id: makeId("AUD", now()),
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role,
      action,
      entityType,
      entityId,
      reason,
      createdAt: now(),
    });
  }

  function validateDraftInput(input: MaterialDraftInput, requireCompleteForSubmit: boolean) {
    const fieldErrors: Record<string, string> = {};
    if (!input.name.trim()) fieldErrors.name = "Nama material wajib diisi.";
    if (!input.city.trim()) fieldErrors.city = "Kota wajib diisi.";
    if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
      fieldErrors.quantity = "Jumlah stok harus lebih dari 0.";
    }
    if (!input.unit.trim()) fieldErrors.unit = "Satuan wajib diisi.";
    if (!Number.isSafeInteger(input.pricePerUnit) || input.pricePerUnit < 0) {
      fieldErrors.pricePerUnit = "Harga satuan harus berupa bilangan bulat rupiah minimal 0.";
    }
    if (!Number.isFinite(input.minimumOrder) || input.minimumOrder <= 0 || input.minimumOrder > input.quantity) {
      fieldErrors.minimumOrder = "Minimum pembelian harus positif dan tidak melebihi stok.";
    }
    if (requireCompleteForSubmit) {
      if (!input.description.trim()) fieldErrors.description = "Deskripsi wajib diisi.";
      if (!input.pickupAddress.trim()) fieldErrors.pickupAddress = "Lokasi pickup wajib diisi.";
      if (!input.deliveryMethods.length) fieldErrors.deliveryMethods = "Pilih minimal satu metode pengiriman.";
      if (!input.imageUrls.length) fieldErrors.imageUrls = "Unggah minimal satu foto material.";
    }
    if (Object.keys(fieldErrors).length) {
      throw new AppServiceError("VALIDATION", "Periksa kembali isian material.", fieldErrors);
    }
  }

  function upsertMaterial(
    seller: UserVM,
    input: MaterialDraftInput,
    targetStatus: "draft" | "pending_review",
  ): MaterialVM {
    const ts = now();
    const existingIndex = input.id ? store.materials.findIndex((m) => m.id === input.id) : -1;
    const existing = existingIndex >= 0 ? store.materials[existingIndex] : null;
    if (existing && existing.sellerId !== seller.id) {
      throw new AppServiceError("FORBIDDEN", "Anda bukan pemilik material ini.");
    }
    if (existing && input.expectedVersion !== undefined && existing.version !== input.expectedVersion) {
      throw new AppServiceError("CONFLICT", "Data material telah berubah. Muat ulang halaman sebelum menyimpan.");
    }
    if (existing && existing.status === "pending_review" && existing.reviewerReport && input.category !== existing.category) {
      throw new AppServiceError("VALIDATION", "Kategori terkunci karena moderator sudah mencatat observasi.");
    }

    const id = existing?.id ?? makeId("mat", ts);
    const images = input.imageUrls.length ? input.imageUrls : [categoryPlaceholderImages[input.category]];
    const createdAt = existing?.createdAt ?? ts;
    const intelligence = computeMaterialIntelligence({
      id,
      category: input.category,
      name: input.name.trim() || "Draf Material",
      quantity: input.quantity,
      unit: input.unit.trim() || "kg",
      intendedUse: input.intendedUse,
      createdAt,
      sellerReport: input.sellerReport,
      reviewerReport: existing?.reviewerReport,
      analysis: input.analysis,
    });

    const nextStatus =
      existing?.status === "published" && targetStatus === "pending_review"
        ? "pending_review"
        : targetStatus;

    const record: MaterialVM = {
      id,
      sellerId: seller.id,
      sellerName: seller.businessName || seller.name,
      name: input.name.trim(),
      description: input.description.trim(),
      category: input.category,
      subtype: input.subtype?.trim() || undefined,
      imageUrls: images,
      quantity: input.quantity,
      unit: input.unit.trim(),
      pricePerUnit: input.pricePerUnit,
      minimumOrder: input.minimumOrder,
      city: input.city.trim(),
      pickupAddress: input.pickupAddress.trim(),
      availableHours: input.availableHours.trim() || seller.operationalHours || "Sesuai kesepakatan",
      deliveryMethods: input.deliveryMethods.length ? input.deliveryMethods : ["pickup"],
      status: nextStatus,
      expiresAt: input.expiresAt,
      createdAt,
      updatedAt: ts,
      conditionNote: input.conditionNote.trim() || "Sesuai laporan kondisi penjual",
      analysis: input.analysis,
      sellerCorrected: intelligence.sellerCorrected,
      sellerReport: input.sellerReport,
      reviewerReport: existing?.status === "published" ? undefined : existing?.reviewerReport,
      adminNote: existing?.status === "published" ? undefined : existing?.adminNote,
      rejectionReason: undefined,
      approvedPolicyVersion: undefined,
      intendedUse: input.intendedUse,
      intelligence,
      version: (existing?.version ?? 0) + 1,
    };

    if (existingIndex >= 0) {
      store.materials[existingIndex] = record;
    } else {
      store.materials.unshift(record);
    }
    return record;
  }

  return {
    auth: {
      async me() {
        return currentUser();
      },
      async signIn(email, password, uiRoleHint) {
        void uiRoleHint;
        const normalized = email.trim().toLowerCase();
        if (!normalized || !password.trim()) {
          throw new AppServiceError("VALIDATION", "Email dan kata sandi wajib diisi.");
        }
        const expected = store.credentials[normalized];
        const user = store.users.find((u) => u.email.toLowerCase() === normalized);
        if (!user || expected !== password) {
          throw new AppServiceError("UNAUTHENTICATED", "Email atau kata sandi tidak cocok.");
        }
        if (user.status === "suspended") {
          throw new AppServiceError(
            "FORBIDDEN",
            user.suspensionReason || "Akun Anda sedang ditangguhkan. Hubungi admin SisaJadi.",
          );
        }
        store.currentUserId = user.id;
        commit();
        return user;
      },
      async signInDemo(userId) {
        const user = store.users.find((u) => u.id === userId);
        if (!user) throw new AppServiceError("NOT_FOUND", "Akun demo tidak ditemukan.");
        if (user.status === "suspended") {
          throw new AppServiceError("FORBIDDEN", user.suspensionReason || "Akun sedang ditangguhkan.");
        }
        store.currentUserId = user.id;
        commit();
        return user;
      },
      async signUpBuyer(input) {
        const email = input.email.trim().toLowerCase();
        const fieldErrors: Record<string, string> = {};
        if (!input.name.trim()) fieldErrors.name = "Nama wajib diisi.";
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fieldErrors.email = "Format email tidak valid.";
        if (!input.phone.trim()) fieldErrors.phone = "Nomor HP wajib diisi.";
        if (input.password.length < 6) fieldErrors.password = "Kata sandi minimal 6 karakter.";
        if (Object.keys(fieldErrors).length) {
          throw new AppServiceError("VALIDATION", "Periksa data pendaftaran Anda.", fieldErrors);
        }
        if (store.users.some((u) => u.email.toLowerCase() === email)) {
          throw new AppServiceError("CONFLICT", "Email sudah terdaftar. Silakan masuk.");
        }
        const user: UserVM = {
          id: makeId("buyer", now()),
          role: "buyer",
          name: input.name.trim(),
          email,
          phone: input.phone.trim(),
          profileCompleted: false,
          status: "active",
        };
        store.users.push(user);
        store.credentials[email] = input.password;
        store.currentUserId = user.id;
        commit();
        return user;
      },
      async signInAdmin(email, password) {
        const normalized = email.trim().toLowerCase();
        if (!normalized || !password.trim()) {
          throw new AppServiceError("VALIDATION", "Email dan kata sandi admin wajib diisi.");
        }
        const user = store.users.find((u) => u.email.toLowerCase() === normalized);
        if (!user || store.credentials[normalized] !== password) {
          throw new AppServiceError("UNAUTHENTICATED", "Kredensial admin tidak valid.");
        }
        if (user.role !== "admin") {
          throw new AppServiceError("FORBIDDEN", "Akun ini bukan akun admin yang terotorisasi.");
        }
        if (user.status === "suspended") {
          throw new AppServiceError("FORBIDDEN", "Akun admin sedang ditangguhkan.");
        }
        store.currentUserId = user.id;
        commit();
        return user;
      },
      async signOut() {
        store.currentUserId = null;
        commit();
      },
      async requestPasswordReset(email) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
          throw new AppServiceError("VALIDATION", "Masukkan format email yang valid.");
        }
        return {
          message:
            "Simulasi demo: tautan atur ulang kata sandi dicatat sebagai permintaan (tidak ada email nyata yang dikirim).",
        };
      },
    },
    profiles: {
      async completeBuyerProfile(input) {
        const user = requireUser(["buyer"]);
        const fieldErrors: Record<string, string> = {};
        if (!input.name.trim()) fieldErrors.name = "Nama wajib diisi.";
        if (!input.phone.trim()) fieldErrors.phone = "Nomor telepon wajib diisi.";
        if (!input.city.trim()) fieldErrors.city = "Kota wajib diisi.";
        if (!input.address.trim()) fieldErrors.address = "Alamat lengkap wajib diisi.";
        if (Object.keys(fieldErrors).length) {
          throw new AppServiceError("VALIDATION", "Lengkapi seluruh kolom wajib.", fieldErrors);
        }
        const updated: UserVM = {
          ...user,
          name: input.name.trim(),
          phone: input.phone.trim(),
          avatarUrl: input.avatarUrl,
          buyerType: input.buyerType,
          businessName: input.businessName?.trim() || undefined,
          city: input.city.trim(),
          address: input.address.trim(),
          materialInterests: input.materialInterests,
          profileCompleted: true,
        };
        store.users = store.users.map((u) => (u.id === user.id ? updated : u));
        commit();
        return updated;
      },
      async updateBuyer(patch) {
        const user = requireUser(["buyer"]);
        const updated: UserVM = {
          ...user,
          ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
          ...(patch.phone !== undefined ? { phone: patch.phone.trim() } : {}),
          ...(patch.avatarUrl !== undefined ? { avatarUrl: patch.avatarUrl || undefined } : {}),
          ...(patch.buyerType !== undefined ? { buyerType: patch.buyerType } : {}),
          ...(patch.businessName !== undefined ? { businessName: patch.businessName.trim() || undefined } : {}),
          ...(patch.city !== undefined ? { city: patch.city.trim() } : {}),
          ...(patch.address !== undefined ? { address: patch.address.trim() } : {}),
          ...(patch.materialInterests !== undefined ? { materialInterests: patch.materialInterests } : {}),
        };
        store.users = store.users.map((u) => (u.id === user.id ? updated : u));
        commit();
        return updated;
      },
      async updateSeller(patch) {
        const user = requireUser(["seller"]);
        if (!patch.businessName.trim() || !patch.picName.trim() || !patch.city.trim() || !patch.address.trim()) {
          throw new AppServiceError("VALIDATION", "Nama usaha, penanggung jawab, kota, dan alamat wajib diisi.");
        }
        const updated: UserVM = {
          ...user,
          name: patch.name?.trim() || patch.picName.trim(),
          phone: patch.phone?.trim() ?? user.phone,
          avatarUrl: patch.avatarUrl !== undefined ? patch.avatarUrl || undefined : user.avatarUrl,
          businessName: patch.businessName.trim(),
          picName: patch.picName.trim(),
          city: patch.city.trim(),
          address: patch.address.trim(),
          operationalHours: patch.operationalHours.trim(),
          description: patch.description.trim(),
        };
        store.users = store.users.map((u) => (u.id === user.id ? updated : u));
        store.materials = store.materials.map((m) =>
          m.sellerId === user.id ? { ...m, sellerName: updated.businessName || updated.name } : m,
        );
        commit();
        return updated;
      },
      async getPublicSeller(sellerId) {
        const seller = store.users.find((u) => u.id === sellerId && u.role === "seller");
        if (!seller) return null;
        const ts = now();
        const activeListingsCount = store.materials.filter(
          (m) => m.sellerId === seller.id && isMaterialEligibleForPublic(m, ts),
        ).length;
        return {
          id: seller.id,
          businessName: seller.businessName || seller.name,
          city: seller.city || "Semarang",
          operationalHours: seller.operationalHours,
          description: seller.description,
          activeListingsCount,
        };
      },
    },
    seller: {
      async getDashboard() {
        const seller = requireUser(["seller"]);
        const ts = now();
        const mine = store.materials.filter((m) => m.sellerId === seller.id);
        const sellerOrders = store.orders.filter((o) => o.sellerId === seller.id);
        const settledRevenueIdr = store.transactions
          .filter((t) => t.sellerId === seller.id && t.status === "settled")
          .reduce((sum, t) => sum + t.netAmount, 0);
        return {
          activeCount: mine.filter((m) => isMaterialEligibleForPublic(m, ts)).length,
          pendingCount: mine.filter((m) => m.status === "pending_review").length,
          revisionOrRejectedCount: mine.filter((m) =>
            ["revision_required", "rejected"].includes(m.status),
          ).length,
          newOrdersCount: sellerOrders.filter((o) => ["paid", "accepted"].includes(o.status)).length,
          expiringSoonCount: mine.filter(
            (m) =>
              m.status === "published" &&
              m.expiresAt !== null &&
              m.expiresAt > ts &&
              m.expiresAt - ts <= 3 * DAY_MS,
          ).length,
          settledRevenueIdr,
          recentMaterials: mine.slice(0, 5),
          recentOrders: sellerOrders.slice(0, 5),
        };
      },
      async listTransactions() {
        const seller = requireUser(["seller"]);
        const rows = store.transactions.filter((t) => t.sellerId === seller.id);
        return paginate(rows);
      },
    },
    materials: {
      async listMine(filters) {
        const seller = requireUser(["seller"]);
        const mine = store.materials.filter((m) => m.sellerId === seller.id);
        return paginate(filterMaterials(mine, filters, now()), filters?.limit, filters?.cursor);
      },
      async getMine(id) {
        const seller = requireUser(["seller"]);
        const item = store.materials.find((m) => m.id === id && m.sellerId === seller.id);
        return item ?? null;
      },
      async saveDraft(input) {
        const seller = requireUser(["seller"]);
        validateDraftInput(input, false);
        const saved = upsertMaterial(seller, input, "draft");
        commit();
        return saved;
      },
      async submitForReview(id, requestId) {
        const seller = requireUser(["seller"]);
        const key = `${seller.id}:submit:${requestId}`;
        if (store.idempotency[key]) {
          const prev = store.materials.find((m) => m.id === store.idempotency[key]);
          if (prev) return prev;
        }
        const index = store.materials.findIndex((m) => m.id === id && m.sellerId === seller.id);
        if (index < 0) throw new AppServiceError("NOT_FOUND", "Material tidak ditemukan.");
        const current = store.materials[index];
        if (!["draft", "revision_required", "rejected", "inactive"].includes(current.status)) {
          throw new AppServiceError("VALIDATION", `Status ${listingStatusLabels[current.status]} tidak dapat diajukan.`);
        }
        validateDraftInput(
          {
            id: current.id,
            name: current.name,
            description: current.description,
            category: current.category,
            subtype: current.subtype,
            imageUrls: current.imageUrls,
            quantity: current.quantity,
            unit: current.unit,
            pricePerUnit: current.pricePerUnit,
            minimumOrder: current.minimumOrder,
            city: current.city,
            pickupAddress: current.pickupAddress,
            availableHours: current.availableHours,
            deliveryMethods: current.deliveryMethods,
            expiresAt: current.expiresAt,
            conditionNote: current.conditionNote,
            intendedUse: current.intendedUse,
            analysis: current.analysis,
            sellerReport: current.sellerReport,
          },
          true,
        );
        const updated: MaterialVM = {
          ...current,
          status: "pending_review",
          updatedAt: now(),
          rejectionReason: undefined,
          approvedPolicyVersion: undefined,
          version: current.version + 1,
        };
        store.materials[index] = updated;
        store.idempotency[key] = updated.id;
        addNotification(
          "admin-1",
          "Pengajuan material baru",
          `${updated.name} dari ${updated.sellerName} menunggu peninjauan.`,
          `/admin/verification/${updated.id}`,
        );
        commit();
        return updated;
      },
      async createAndSubmit(input, requestId) {
        const seller = requireUser(["seller"]);
        const key = `${seller.id}:createSubmit:${requestId}`;
        if (store.idempotency[key]) {
          const prev = store.materials.find((m) => m.id === store.idempotency[key]);
          if (prev) return prev;
        }
        validateDraftInput(input, true);
        const created = upsertMaterial(seller, input, "pending_review");
        store.idempotency[key] = created.id;
        addNotification(
          "admin-1",
          "Pengajuan material baru",
          `${created.name} dari ${created.sellerName} menunggu peninjauan.`,
          `/admin/verification/${created.id}`,
        );
        commit();
        return created;
      },
      async update(id, patch) {
        const seller = requireUser(["seller"]);
        const existing = store.materials.find((m) => m.id === id && m.sellerId === seller.id);
        if (!existing) throw new AppServiceError("NOT_FOUND", "Material tidak ditemukan.");
        const isDraft = existing.status === "draft";
        validateDraftInput({ ...patch, id }, !isDraft);
        const nextStatus = existing.status === "draft" ? "draft" : "pending_review";
        const updated = upsertMaterial(seller, { ...patch, id }, nextStatus);
        commit();
        return updated;
      },
      async removeDraft(id) {
        const seller = requireUser(["seller"]);
        const existing = store.materials.find((m) => m.id === id && m.sellerId === seller.id);
        if (!existing) throw new AppServiceError("NOT_FOUND", "Material tidak ditemukan.");
        if (existing.status !== "draft") {
          throw new AppServiceError("VALIDATION", "Hanya draf yang dapat dihapus.");
        }
        store.materials = store.materials.filter((m) => m.id !== id);
        commit();
      },
      async deactivate(id) {
        const seller = requireUser(["seller"]);
        const index = store.materials.findIndex((m) => m.id === id && m.sellerId === seller.id);
        if (index < 0) throw new AppServiceError("NOT_FOUND", "Material tidak ditemukan.");
        const updated: MaterialVM = {
          ...store.materials[index],
          status: "inactive",
          updatedAt: now(),
          version: store.materials[index].version + 1,
        };
        store.materials[index] = updated;
        commit();
        return updated;
      },
      async listPublished(filters) {
        const ts = now();
        const eligible = store.materials.filter((m) => isMaterialEligibleForPublic(m, ts));
        return paginate(filterMaterials(eligible, filters, ts), filters?.limit ?? 12, filters?.cursor);
      },
      async getPublished(id) {
        const ts = now();
        const item = store.materials.find((m) => m.id === id);
        if (!item || !isMaterialEligibleForPublic(item, ts)) return null;
        return item;
      },
      async getMaterialForBuyerView(id) {
        const item = store.materials.find((m) => m.id === id);
        if (!item) return null;
        const ts = now();
        if (isMaterialExpired(item, ts) && item.status === "published") {
          return { ...item, status: "expired" };
        }
        return item;
      },
    },
    ai: {
      async getRecommendations(materialId, preferences) {
        const material = store.materials.find((m) => m.id === materialId);
        if (!material) throw new AppServiceError("NOT_FOUND", "Material tidak ditemukan.");
        try {
          return recommendUpcycling({
            material: buildMaterialReports(material),
            quantity: { value: Math.max(0.01, material.quantity || 1), unit: material.unit },
            buyer: toUpcyclingBuyer(preferences),
            recipeEvidence: toRecipeEvidence(material, preferences),
          });
        } catch (error) {
          throw new AppServiceError(
            "VALIDATION",
            error instanceof Error ? error.message : "Preferensi upcycling tidak valid.",
          );
        }
      },
      async consult(materialId, request, preferences) {
        const material = store.materials.find((m) => m.id === materialId);
        if (!material) throw new AppServiceError("NOT_FOUND", "Material tidak ditemukan.");
        try {
          return consultUpcycling(
            {
              material: buildMaterialReports(material),
              quantity: { value: Math.max(0.01, material.quantity || 1), unit: material.unit },
              buyer: toUpcyclingBuyer(preferences),
              recipeEvidence: toRecipeEvidence(material, preferences),
            },
            request,
          );
        } catch (error) {
          throw new AppServiceError(
            "VALIDATION",
            error instanceof Error ? error.message : "Pertanyaan konsultasi tidak valid.",
          );
        }
      },
      async estimateBatchEconomics(input: EconomicSimulationInput) {
        try {
          const { yieldUnit, ...rest } = input;
          return estimateEconomics(rest, yieldUnit);
        } catch (error) {
          throw new AppServiceError(
            "VALIDATION",
            error instanceof Error ? error.message : "Asumsi ekonomi tidak valid.",
          );
        }
      },
    },
    cart: {
      async getMine() {
        const buyer = requireUser(["buyer"]);
        return buildCartVM(store.cartByUser[buyer.id] ?? [], store.materials);
      },
      async addItem(materialId, quantity) {
        const buyer = requireUser(["buyer"]);
        const ts = now();
        const material = store.materials.find((m) => m.id === materialId);
        if (!material) throw new AppServiceError("NOT_FOUND", "Material tidak ditemukan.");
        if (!isMaterialEligibleForPublic(material, ts)) {
          throw new AppServiceError("EXPIRED", "Material tidak tersedia untuk dibeli saat ini.");
        }
        if (!Number.isFinite(quantity) || quantity < material.minimumOrder) {
          throw new AppServiceError(
            "VALIDATION",
            `Jumlah minimal pembelian adalah ${material.minimumOrder} ${material.unit}.`,
          );
        }
        const currentItems = [...(store.cartByUser[buyer.id] ?? [])];
        const idx = currentItems.findIndex((entry) => entry.materialId === materialId);
        const nextQty = (idx >= 0 ? currentItems[idx].quantity : 0) + quantity;
        if (nextQty > material.quantity) {
          throw new AppServiceError(
            "OUT_OF_STOCK",
            `Stok tersedia hanya ${material.quantity} ${material.unit}.`,
          );
        }
        if (idx >= 0) {
          currentItems[idx] = { ...currentItems[idx], quantity: nextQty };
        } else {
          currentItems.push({
            id: makeId("ci", ts),
            materialId: material.id,
            sellerId: material.sellerId,
            sellerName: material.sellerName,
            materialName: material.name,
            category: material.category,
            imageUrl: material.imageUrls[0],
            quantity: nextQty,
            unit: material.unit,
            pricePerUnit: material.pricePerUnit,
            minimumOrder: material.minimumOrder,
            availableStock: material.quantity,
            city: material.city,
            status: material.status,
            expiresAt: material.expiresAt,
          });
        }
        store.cartByUser[buyer.id] = currentItems;
        commit();
        return buildCartVM(currentItems, store.materials);
      },
      async updateQuantity(itemId, quantity) {
        const buyer = requireUser(["buyer"]);
        const currentItems = [...(store.cartByUser[buyer.id] ?? [])];
        const idx = currentItems.findIndex((entry) => entry.id === itemId);
        if (idx < 0) throw new AppServiceError("NOT_FOUND", "Item keranjang tidak ditemukan.");
        const material = store.materials.find((m) => m.id === currentItems[idx].materialId);
        if (!material) throw new AppServiceError("NOT_FOUND", "Material tidak lagi tersedia.");
        if (!Number.isFinite(quantity) || quantity < material.minimumOrder) {
          throw new AppServiceError(
            "VALIDATION",
            `Jumlah minimal adalah ${material.minimumOrder} ${material.unit}.`,
          );
        }
        if (quantity > material.quantity) {
          throw new AppServiceError("OUT_OF_STOCK", `Stok maksimal ${material.quantity} ${material.unit}.`);
        }
        currentItems[idx] = { ...currentItems[idx], quantity };
        store.cartByUser[buyer.id] = currentItems;
        commit();
        return buildCartVM(currentItems, store.materials);
      },
      async removeItem(itemId) {
        const buyer = requireUser(["buyer"]);
        const nextItems = (store.cartByUser[buyer.id] ?? []).filter((entry) => entry.id !== itemId);
        store.cartByUser[buyer.id] = nextItems;
        commit();
        return buildCartVM(nextItems, store.materials);
      },
    },
    checkout: {
      async createDraft(sellerId) {
        const buyer = requireUser(["buyer"]);
        const ts = now();
        const cart = buildCartVM(store.cartByUser[buyer.id] ?? [], store.materials);
        const group = cart.groups.find((g) => g.sellerId === sellerId);
        if (!group || !group.items.length) {
          throw new AppServiceError("VALIDATION", "Keranjang untuk penjual ini kosong.");
        }
        for (const item of group.items) {
          const mat = store.materials.find((m) => m.id === item.materialId);
          if (!mat || !isMaterialEligibleForPublic(mat, ts)) {
            throw new AppServiceError("EXPIRED", `${item.materialName} tidak tersedia atau sudah kedaluwarsa.`);
          }
          if (item.quantity > mat.quantity) {
            throw new AppServiceError("OUT_OF_STOCK", `Stok ${item.materialName} tidak mencukupi.`);
          }
        }
        const draft = {
          id: makeId("chk", ts),
          sellerId: group.sellerId,
          sellerName: group.sellerName,
          city: group.city,
          items: group.items,
          subtotal: group.subtotal,
          createdAt: ts,
        };
        store.checkoutDrafts[draft.id] = draft;
        commit();
        return draft;
      },
      async getDraft(checkoutId) {
        requireUser(["buyer"]);
        return store.checkoutDrafts[checkoutId] ?? null;
      },
      async getDeliveryOptions(checkoutId, buyerCity) {
        const buyer = requireUser(["buyer"]);
        const draft = store.checkoutDrafts[checkoutId];
        if (!draft) throw new AppServiceError("NOT_FOUND", "Draf checkout tidak ditemukan.");
        const materials = draft.items
          .map((item) => store.materials.find((m) => m.id === item.materialId))
          .filter((m): m is MaterialVM => Boolean(m));
        const supportsPickup = materials.every((m) => m.deliveryMethods.includes("pickup"));
        const supportsCourier = materials.every((m) => m.deliveryMethods.includes("local_courier"));
        const effectiveBuyerCity = (buyerCity ?? buyer.city ?? "").trim().toLowerCase();
        const sameCity = effectiveBuyerCity !== "" && effectiveBuyerCity === draft.city.trim().toLowerCase();
        return [
          {
            method: "pickup",
            label: "Ambil di lokasi penjual (Pickup)",
            allowed: supportsPickup,
            fee: 0,
            reason: supportsPickup ? undefined : "Sebagian material tidak mendukung pickup.",
            scheduleHint: materials[0]?.availableHours || "Sesuai jam operasional penjual",
          },
          {
            method: "local_courier",
            label: "Kurir lokal satu kota (Simulasi ongkir demo)",
            allowed: supportsCourier && sameCity,
            fee: 15000,
            reason: !supportsCourier
              ? "Sebagian material hanya mendukung pickup."
              : !sameCity
                ? `Kurir lokal hanya tersedia di kota yang sama (${draft.city}).`
                : undefined,
            scheduleHint: "Estimasi kirim lokal 1–2 hari kerja (simulasi)",
          },
        ];
      },
      async listPaymentMethods() {
        return [
          {
            id: "demo_va",
            label: "Simulasi Pembayaran Virtual Account (Demo)",
            description: "Hanya simulasi status terbayar lokal. Tidak ada transaksi nyata atau QRIS.",
            isDemoSimulation: true,
          },
          {
            id: "demo_cod_pickup",
            label: "Simulasi Bayar di Tempat saat Pickup (Demo)",
            description: "Simulasi konfirmasi pembayaran pesanan demo saat pengambilan.",
            isDemoSimulation: true,
          },
        ];
      },
    },
    orders: {
      async create(input: CreateOrderInput) {
        const buyer = requireUser(["buyer"]);
        const ts = now();
        const key = `${buyer.id}:order:${input.requestId}`;
        if (store.idempotency[key]) {
          const existingOrder = store.orders.find((o) => o.id === store.idempotency[key]);
          if (existingOrder) return existingOrder;
        }
        const draft = store.checkoutDrafts[input.checkoutId];
        if (!draft) throw new AppServiceError("NOT_FOUND", "Draf checkout tidak ditemukan.");
        if (input.deliveryMethod === "local_courier") {
          if (!input.deliveryAddress?.trim()) {
            throw new AppServiceError("VALIDATION", "Alamat pengiriman wajib diisi untuk kurir lokal.");
          }
          if ((buyer.city ?? "").trim().toLowerCase() !== draft.city.trim().toLowerCase()) {
            throw new AppServiceError(
              "VALIDATION",
              `Kurir lokal hanya tersedia untuk kota yang sama dengan penjual (${draft.city}).`,
            );
          }
        }
        if (input.deliveryMethod === "pickup" && !input.pickupSchedule?.trim()) {
          throw new AppServiceError("VALIDATION", "Jadwal perkiraan pengambilan wajib diisi.");
        }

        // Authoritative re-check of price, stock, expiry, and policy
        let subtotal = 0;
        for (const item of draft.items) {
          const mat = store.materials.find((m) => m.id === item.materialId);
          if (!mat || !isMaterialEligibleForPublic(mat, ts)) {
            throw new AppServiceError("EXPIRED", `${item.materialName} tidak tersedia atau sudah kedaluwarsa.`);
          }
          if (item.quantity < mat.minimumOrder) {
            throw new AppServiceError("VALIDATION", `Jumlah ${mat.name} di bawah minimum order.`);
          }
          if (item.quantity > mat.quantity) {
            throw new AppServiceError("OUT_OF_STOCK", `Stok ${mat.name} tersisa ${mat.quantity} ${mat.unit}.`);
          }
          subtotal += item.quantity * mat.pricePerUnit;
        }

        // Deduct stock atomically
        for (const item of draft.items) {
          const idx = store.materials.findIndex((m) => m.id === item.materialId);
          const mat = store.materials[idx];
          const remaining = mat.quantity - item.quantity;
          store.materials[idx] = {
            ...mat,
            quantity: remaining,
            status: remaining === 0 ? "sold_out" : mat.status,
            updatedAt: ts,
            version: mat.version + 1,
          };
        }

        const deliveryFee = input.deliveryMethod === "local_courier" ? 15000 : 0;
        const orderId = `ORD-${ts.toString().slice(-6)}`;
        const order: OrderVM = {
          id: orderId,
          sellerId: draft.sellerId,
          sellerName: draft.sellerName,
          buyerId: buyer.id,
          buyerName: buyer.name,
          buyerPhone: buyer.phone || "-",
          city: draft.city,
          items: draft.items,
          subtotal,
          deliveryFee,
          total: subtotal + deliveryFee,
          deliveryMethod: input.deliveryMethod,
          deliveryAddress: input.deliveryAddress?.trim(),
          pickupSchedule: input.pickupSchedule?.trim(),
          paymentMethodId: input.paymentMethodId,
          paymentMethodLabel:
            input.paymentMethodId === "demo_cod_pickup"
              ? "Simulasi Bayar saat Pickup (Demo)"
              : "Simulasi Pembayaran Demo (Non-Transaksi Nyata)",
          status: "pending_payment",
          paymentStatus: "pending",
          timeline: [{ key: "created", label: "Pesanan dibuat", at: ts, actorRole: "buyer" }],
          createdAt: ts,
          updatedAt: ts,
        };
        store.orders.unshift(order);
        store.cartByUser[buyer.id] = (store.cartByUser[buyer.id] ?? []).filter(
          (ci) => ci.sellerId !== draft.sellerId,
        );
        delete store.checkoutDrafts[input.checkoutId];
        store.idempotency[key] = order.id;
        addNotification(
          draft.sellerId,
          "Pesanan baru masuk",
          `${buyer.name} membuat pesanan ${order.id}.`,
          `/seller/orders/${order.id}`,
        );
        commit();
        return order;
      },
      async simulatePayment(orderId) {
        const buyer = requireUser(["buyer"]);
        const idx = store.orders.findIndex((o) => o.id === orderId && o.buyerId === buyer.id);
        if (idx < 0) throw new AppServiceError("NOT_FOUND", "Pesanan tidak ditemukan.");
        const order = store.orders[idx];
        if (order.paymentStatus === "paid") return order;
        if (order.status !== "pending_payment") {
          throw new AppServiceError("VALIDATION", "Pesanan ini tidak lagi menunggu pembayaran.");
        }
        const ts = now();
        const updated: OrderVM = {
          ...order,
          status: "paid",
          paymentStatus: "paid",
          updatedAt: ts,
          timeline: [
            ...order.timeline,
            {
              key: "paid",
              label: "Pembayaran disimulasikan berhasil (Demo)",
              at: ts,
              actorRole: "system",
            },
          ],
        };
        store.orders[idx] = updated;
        store.transactions.unshift({
          id: `TRX-${ts.toString().slice(-6)}`,
          orderId: updated.id,
          sellerId: updated.sellerId,
          buyerName: updated.buyerName,
          materialSummary: updated.items.map((i) => `${i.materialName} (${i.quantity} ${i.unit})`).join(", "),
          grossAmount: updated.subtotal,
          deliveryFee: updated.deliveryFee,
          netAmount: updated.subtotal,
          status: "pending",
          createdAt: ts,
        });
        addNotification(
          updated.sellerId,
          "Pembayaran demo diterima",
          `Pesanan ${updated.id} siap untuk dikonfirmasi.`,
          `/seller/orders/${updated.id}`,
        );
        commit();
        return updated;
      },
      async getPaymentStatus(orderId) {
        const user = requireUser();
        const order = store.orders.find(
          (o) => o.id === orderId && (user.role === "admin" || o.buyerId === user.id || o.sellerId === user.id),
        );
        if (!order) throw new AppServiceError("NOT_FOUND", "Pesanan tidak ditemukan.");
        return order;
      },
      async listBuyer(statusFilter) {
        const buyer = requireUser(["buyer"]);
        const rows = store.orders.filter(
          (o) => o.buyerId === buyer.id && (!statusFilter || statusFilter === "all" || o.status === statusFilter),
        );
        return paginate(rows);
      },
      async getBuyerOrder(orderId) {
        const buyer = requireUser(["buyer"]);
        return store.orders.find((o) => o.id === orderId && o.buyerId === buyer.id) ?? null;
      },
      async listSeller(statusFilter) {
        const seller = requireUser(["seller"]);
        const rows = store.orders.filter(
          (o) => o.sellerId === seller.id && (!statusFilter || statusFilter === "all" || o.status === statusFilter),
        );
        return paginate(rows);
      },
      async getSellerOrder(orderId) {
        const seller = requireUser(["seller"]);
        return store.orders.find((o) => o.id === orderId && o.sellerId === seller.id) ?? null;
      },
      async accept(orderId) {
        const seller = requireUser(["seller"]);
        const idx = store.orders.findIndex((o) => o.id === orderId && o.sellerId === seller.id);
        if (idx < 0) throw new AppServiceError("NOT_FOUND", "Pesanan tidak ditemukan.");
        const order = store.orders[idx];
        if (order.status !== "paid") {
          throw new AppServiceError("VALIDATION", "Pesanan hanya bisa diterima setelah status dibayar.");
        }
        const ts = now();
        const updated: OrderVM = {
          ...order,
          status: "accepted",
          updatedAt: ts,
          timeline: [...order.timeline, { key: "accepted", label: "Diterima penjual", at: ts, actorRole: "seller" }],
        };
        store.orders[idx] = updated;
        addNotification(order.buyerId, "Pesanan diterima", `Penjual menerima pesanan ${order.id}.`, `/buyer/orders/${order.id}`);
        commit();
        return updated;
      },
      async reject(orderId, reason) {
        const seller = requireUser(["seller"]);
        if (!reason.trim()) throw new AppServiceError("VALIDATION", "Alasan penolakan wajib diisi.");
        const idx = store.orders.findIndex((o) => o.id === orderId && o.sellerId === seller.id);
        if (idx < 0) throw new AppServiceError("NOT_FOUND", "Pesanan tidak ditemukan.");
        const order = store.orders[idx];
        if (!["pending_payment", "paid"].includes(order.status)) {
          throw new AppServiceError("VALIDATION", "Pesanan pada tahap ini tidak dapat ditolak.");
        }
        const ts = now();
        for (const item of order.items) {
          const mIdx = store.materials.findIndex((m) => m.id === item.materialId);
          if (mIdx >= 0) {
            const mat = store.materials[mIdx];
            store.materials[mIdx] = {
              ...mat,
              quantity: mat.quantity + item.quantity,
              status: mat.status === "sold_out" ? "published" : mat.status,
            };
          }
        }
        const updated: OrderVM = {
          ...order,
          status: "rejected",
          paymentStatus: order.paymentStatus === "paid" ? "refund_pending" : order.paymentStatus,
          rejectionReason: reason.trim(),
          updatedAt: ts,
          timeline: [
            ...order.timeline,
            { key: "rejected", label: "Ditolak penjual", at: ts, actorRole: "seller", note: reason.trim() },
          ],
        };
        store.orders[idx] = updated;
        addNotification(order.buyerId, "Pesanan ditolak", `Pesanan ${order.id} ditolak: ${reason.trim()}`, `/buyer/orders/${order.id}`);
        commit();
        return updated;
      },
      async markPreparing(orderId) {
        const seller = requireUser(["seller"]);
        const idx = store.orders.findIndex((o) => o.id === orderId && o.sellerId === seller.id);
        if (idx < 0) throw new AppServiceError("NOT_FOUND", "Pesanan tidak ditemukan.");
        const order = store.orders[idx];
        if (order.status !== "accepted") {
          throw new AppServiceError("VALIDATION", "Pesanan harus berstatus diterima terlebih dahulu.");
        }
        const ts = now();
        const updated: OrderVM = {
          ...order,
          status: "preparing",
          updatedAt: ts,
          timeline: [...order.timeline, { key: "preparing", label: "Sedang disiapkan penjual", at: ts, actorRole: "seller" }],
        };
        store.orders[idx] = updated;
        commit();
        return updated;
      },
      async markReady(orderId) {
        const seller = requireUser(["seller"]);
        const idx = store.orders.findIndex((o) => o.id === orderId && o.sellerId === seller.id);
        if (idx < 0) throw new AppServiceError("NOT_FOUND", "Pesanan tidak ditemukan.");
        const order = store.orders[idx];
        if (!["accepted", "preparing"].includes(order.status)) {
          throw new AppServiceError("VALIDATION", "Pesanan belum siap ditandai siap diambil.");
        }
        const ts = now();
        const updated: OrderVM = {
          ...order,
          status: "ready",
          updatedAt: ts,
          timeline: [...order.timeline, { key: "ready", label: "Siap diambil / dikirim", at: ts, actorRole: "seller" }],
        };
        store.orders[idx] = updated;
        addNotification(order.buyerId, "Pesanan siap", `Pesanan ${order.id} siap untuk pickup / kurir.`, `/buyer/orders/${order.id}`);
        commit();
        return updated;
      },
      async markHandedOver(orderId) {
        const seller = requireUser(["seller"]);
        const idx = store.orders.findIndex((o) => o.id === orderId && o.sellerId === seller.id);
        if (idx < 0) throw new AppServiceError("NOT_FOUND", "Pesanan tidak ditemukan.");
        const order = store.orders[idx];
        if (!["ready", "preparing", "accepted"].includes(order.status)) {
          throw new AppServiceError("VALIDATION", "Pesanan belum bisa diserahkan.");
        }
        const ts = now();
        const updated: OrderVM = {
          ...order,
          status: "handed_over",
          updatedAt: ts,
          timeline: [...order.timeline, { key: "handed_over", label: "Diserahkan ke pembeli / kurir", at: ts, actorRole: "seller" }],
        };
        store.orders[idx] = updated;
        addNotification(order.buyerId, "Pesanan diserahkan", `Konfirmasi penerimaan pesanan ${order.id}.`, `/buyer/orders/${order.id}`);
        commit();
        return updated;
      },
      async confirmReceived(orderId) {
        const buyer = requireUser(["buyer"]);
        const idx = store.orders.findIndex((o) => o.id === orderId && o.buyerId === buyer.id);
        if (idx < 0) throw new AppServiceError("NOT_FOUND", "Pesanan tidak ditemukan.");
        const order = store.orders[idx];
        if (order.status !== "handed_over") {
          throw new AppServiceError("VALIDATION", "Pesanan baru dapat dikonfirmasi setelah diserahkan penjual.");
        }
        const ts = now();
        const updated: OrderVM = {
          ...order,
          status: "completed",
          updatedAt: ts,
          timeline: [...order.timeline, { key: "completed", label: "Dikonfirmasi diterima pembeli", at: ts, actorRole: "buyer" }],
        };
        store.orders[idx] = updated;
        store.transactions = store.transactions.map((trx) =>
          trx.orderId === order.id ? { ...trx, status: "settled" } : trx,
        );
        addNotification(order.sellerId, "Pesanan selesai", `Pembeli mengonfirmasi penerimaan ${order.id}.`, `/seller/orders/${order.id}`);
        commit();
        return updated;
      },
      async cancel(orderId, reason) {
        const buyer = requireUser(["buyer"]);
        if (!reason.trim()) throw new AppServiceError("VALIDATION", "Alasan pembatalan wajib diisi.");
        const idx = store.orders.findIndex((o) => o.id === orderId && o.buyerId === buyer.id);
        if (idx < 0) throw new AppServiceError("NOT_FOUND", "Pesanan tidak ditemukan.");
        const order = store.orders[idx];
        if (!["pending_payment", "paid"].includes(order.status)) {
          throw new AppServiceError("VALIDATION", "Pesanan yang sudah diproses penjual tidak dapat dibatalkan mandiri.");
        }
        const ts = now();
        for (const item of order.items) {
          const mIdx = store.materials.findIndex((m) => m.id === item.materialId);
          if (mIdx >= 0) {
            const mat = store.materials[mIdx];
            store.materials[mIdx] = {
              ...mat,
              quantity: mat.quantity + item.quantity,
              status: mat.status === "sold_out" ? "published" : mat.status,
            };
          }
        }
        const updated: OrderVM = {
          ...order,
          status: "cancelled",
          paymentStatus: order.paymentStatus === "paid" ? "refund_pending" : order.paymentStatus,
          cancelReason: reason.trim(),
          updatedAt: ts,
          timeline: [
            ...order.timeline,
            { key: "cancelled", label: "Dibatalkan pembeli", at: ts, actorRole: "buyer", note: reason.trim() },
          ],
        };
        store.orders[idx] = updated;
        store.transactions = store.transactions.map((trx) =>
          trx.orderId === order.id ? { ...trx, status: "cancelled" } : trx,
        );
        commit();
        return updated;
      },
    },
    favorites: {
      async listMine() {
        const buyer = requireUser(["buyer"]);
        const ts = now();
        const ids = store.favoritesByUser[buyer.id] ?? [];
        return ids.map((materialId) => {
          const material = store.materials.find((m) => m.id === materialId) ?? null;
          return {
            materialId,
            material,
            available: material ? isMaterialEligibleForPublic(material, ts) : false,
          };
        });
      },
      async toggle(materialId) {
        const buyer = requireUser(["buyer"]);
        const current = store.favoritesByUser[buyer.id] ?? [];
        const exists = current.includes(materialId);
        store.favoritesByUser[buyer.id] = exists
          ? current.filter((id) => id !== materialId)
          : [materialId, ...current];
        commit();
        return { favorited: !exists };
      },
      async isFavorited(materialId) {
        const buyer = currentUser();
        if (!buyer || buyer.role !== "buyer") return false;
        return (store.favoritesByUser[buyer.id] ?? []).includes(materialId);
      },
    },
    notifications: {
      async listMine() {
        const user = requireUser();
        return store.notifications.filter((n) => n.userId === user.id);
      },
      async markRead(id) {
        const user = requireUser();
        store.notifications = store.notifications.map((n) =>
          n.id === id && n.userId === user.id ? { ...n, read: true } : n,
        );
        commit();
      },
      async markAllRead() {
        const user = requireUser();
        store.notifications = store.notifications.map((n) =>
          n.userId === user.id ? { ...n, read: true } : n,
        );
        commit();
      },
    },
    reports: {
      async create(input) {
        const user = requireUser();
        if (!input.reason.trim()) {
          throw new AppServiceError("VALIDATION", "Alasan laporan wajib diisi.");
        }
        const report = {
          id: makeId("REP", now()),
          reporterId: user.id,
          reporterName: user.name,
          targetType: input.targetType,
          targetId: input.targetId,
          targetLabel: input.targetLabel,
          reason: input.reason.trim(),
          status: "open" as const,
          createdAt: now(),
        };
        store.reports.unshift(report);
        addNotification("admin-1", "Laporan pengguna baru", `${user.name} melaporkan ${input.targetLabel}.`, "/admin/reports");
        commit();
        return report;
      },
    },
    admin: {
      async getDashboard() {
        requireUser(["admin"]);
        const ts = now();
        const pending = store.materials.filter((m) => m.status === "pending_review");
        return {
          sellerCount: store.users.filter((u) => u.role === "seller").length,
          buyerCount: store.users.filter((u) => u.role === "buyer").length,
          pendingCount: pending.length,
          publishedCount: store.materials.filter((m) => isMaterialEligibleForPublic(m, ts)).length,
          rejectedCount: store.materials.filter((m) => m.status === "rejected").length,
          openReportsCount: store.reports.filter((r) => r.status === "open").length,
          latestQueue: pending.slice(0, 6),
        };
      },
      async listPendingMaterials(filters) {
        requireUser(["admin"]);
        const pending = store.materials.filter((m) =>
          filters?.status && filters.status !== "all" ? true : m.status === "pending_review",
        );
        return paginate(filterMaterials(pending, filters, now()), filters?.limit, filters?.cursor);
      },
      async getMaterialReview(id) {
        requireUser(["admin"]);
        return store.materials.find((m) => m.id === id) ?? null;
      },
      async saveReviewEvidence(input) {
        const admin = requireUser(["admin"]);
        const idx = store.materials.findIndex((m) => m.id === input.materialId);
        if (idx < 0) throw new AppServiceError("NOT_FOUND", "Material tidak ditemukan.");
        const current = store.materials[idx];
        if (input.expectedVersion !== undefined && current.version !== input.expectedVersion) {
          throw new AppServiceError("CONFLICT", "Data material berubah. Muat ulang sebelum menyimpan observasi.");
        }
        const ts = now();
        const reviewerReport = {
          report: input.report,
          actorId: admin.id,
          actorName: admin.name,
          recordedAt: ts,
          notes: input.notes?.trim() || undefined,
        };
        const intelligence = computeMaterialIntelligence({
          id: current.id,
          category: current.category,
          name: current.name,
          quantity: current.quantity,
          unit: current.unit,
          intendedUse: current.intendedUse,
          createdAt: current.createdAt,
          sellerReport: current.sellerReport,
          reviewerReport,
          analysis: current.analysis,
        });
        const updated: MaterialVM = {
          ...current,
          reviewerReport,
          adminNote: input.notes?.trim() || current.adminNote,
          intelligence,
          updatedAt: ts,
          version: current.version + 1,
        };
        store.materials[idx] = updated;
        addAudit(admin, "RECORD_REVIEW_EVIDENCE", "material", updated.id, input.notes?.trim());
        commit();
        return updated;
      },
      async approveMaterial(input) {
        const admin = requireUser(["admin"]);
        const idx = store.materials.findIndex((m) => m.id === input.materialId);
        if (idx < 0) throw new AppServiceError("NOT_FOUND", "Material tidak ditemukan.");
        const current = store.materials[idx];
        if (input.expectedVersion !== undefined && current.version !== input.expectedVersion) {
          throw new AppServiceError("CONFLICT", "Versi data berubah. Muat ulang sebelum menyetujui.");
        }
        if (current.status !== "pending_review") {
          throw new AppServiceError("VALIDATION", "Hanya material menunggu peninjauan yang dapat disetujui.");
        }
        if (current.intelligence.safety.status === "blocked") {
          throw new AppServiceError(
            "POLICY_BLOCKED",
            "Material diblokir oleh guardrail keselamatan dan tidak boleh dipublikasikan.",
          );
        }
        if (current.intelligence.manualReviewRequired || current.intelligence.safety.status === "needs_review") {
          throw new AppServiceError(
            "VALIDATION",
            "Bukti keselamatan, asal bahan, kategori, atau konflik observasi belum terselesaikan.",
          );
        }
        const ts = now();
        const updated: MaterialVM = {
          ...current,
          status: "published",
          approvedPolicyVersion: materialSafetyPolicy.version,
          adminNote: input.notes?.trim() || "Disetujui dalam mode demo lokal.",
          updatedAt: ts,
          version: current.version + 1,
        };
        store.materials[idx] = updated;
        addAudit(admin, "APPROVE_DEMO_LISTING", "material", updated.id, updated.adminNote);
        addNotification(
          updated.sellerId,
          "Material disetujui (Demo)",
          `${updated.name} telah disetujui dan tayang di marketplace demo.`,
          `/seller/materials/${updated.id}`,
        );
        commit();
        return updated;
      },
      async requestRevision(input) {
        const admin = requireUser(["admin"]);
        if (!input.reason?.trim() && !input.notes?.trim()) {
          throw new AppServiceError("VALIDATION", "Catatan perbaikan wajib diisi.");
        }
        const idx = store.materials.findIndex((m) => m.id === input.materialId);
        if (idx < 0) throw new AppServiceError("NOT_FOUND", "Material tidak ditemukan.");
        const note = (input.reason || input.notes || "").trim();
        const ts = now();
        const updated: MaterialVM = {
          ...store.materials[idx],
          status: "revision_required",
          adminNote: note,
          updatedAt: ts,
          version: store.materials[idx].version + 1,
        };
        store.materials[idx] = updated;
        addAudit(admin, "REQUEST_REVISION", "material", updated.id, note);
        addNotification(
          updated.sellerId,
          "Perlu perbaikan material",
          `${updated.name}: ${note}`,
          `/seller/materials/${updated.id}`,
        );
        commit();
        return updated;
      },
      async rejectMaterial(input) {
        const admin = requireUser(["admin"]);
        if (!input.reason?.trim()) {
          throw new AppServiceError("VALIDATION", "Alasan penolakan wajib diisi.");
        }
        const idx = store.materials.findIndex((m) => m.id === input.materialId);
        if (idx < 0) throw new AppServiceError("NOT_FOUND", "Material tidak ditemukan.");
        const reason = input.reason.trim();
        const ts = now();
        const updated: MaterialVM = {
          ...store.materials[idx],
          status: "rejected",
          rejectionReason: reason,
          adminNote: reason,
          approvedPolicyVersion: undefined,
          updatedAt: ts,
          version: store.materials[idx].version + 1,
        };
        store.materials[idx] = updated;
        addAudit(admin, "REJECT_LISTING", "material", updated.id, reason);
        addNotification(
          updated.sellerId,
          "Material ditolak",
          `${updated.name} ditolak: ${reason}`,
          `/seller/materials/${updated.id}`,
        );
        commit();
        return updated;
      },
      async listAllMaterials(filters) {
        requireUser(["admin"]);
        return paginate(filterMaterials(store.materials, filters, now()), filters?.limit, filters?.cursor);
      },
      async deactivateMaterial(materialId, reason) {
        const admin = requireUser(["admin"]);
        if (!reason.trim()) throw new AppServiceError("VALIDATION", "Alasan penonaktifan wajib diisi.");
        const idx = store.materials.findIndex((m) => m.id === materialId);
        if (idx < 0) throw new AppServiceError("NOT_FOUND", "Material tidak ditemukan.");
        const ts = now();
        const updated: MaterialVM = {
          ...store.materials[idx],
          status: "inactive",
          adminNote: reason.trim(),
          updatedAt: ts,
          version: store.materials[idx].version + 1,
        };
        store.materials[idx] = updated;
        addAudit(admin, "DEACTIVATE_LISTING", "material", updated.id, reason.trim());
        commit();
        return updated;
      },
      async listUsers(roleFilter) {
        requireUser(["admin"]);
        const rows = store.users.filter((u) => !roleFilter || roleFilter === "all" || u.role === roleFilter);
        return paginate(rows);
      },
      async getUserDetail(userId) {
        requireUser(["admin"]);
        return store.users.find((u) => u.id === userId) ?? null;
      },
      async updateUserStatus(userId, status, reason) {
        const admin = requireUser(["admin"]);
        if (!reason.trim()) throw new AppServiceError("VALIDATION", "Alasan perubahan status akun wajib diisi.");
        const idx = store.users.findIndex((u) => u.id === userId);
        if (idx < 0) throw new AppServiceError("NOT_FOUND", "Pengguna tidak ditemukan.");
        if (store.users[idx].id === admin.id && status === "suspended") {
          throw new AppServiceError("VALIDATION", "Admin tidak dapat menangguhkan akunnya sendiri.");
        }
        const updated: UserVM = {
          ...store.users[idx],
          status,
          suspensionReason: status === "suspended" ? reason.trim() : undefined,
        };
        store.users[idx] = updated;
        addAudit(
          admin,
          status === "suspended" ? "SUSPEND_USER" : "REACTIVATE_USER",
          "user",
          updated.id,
          reason.trim(),
        );
        commit();
        return updated;
      },
      async listOrders(statusFilter) {
        requireUser(["admin"]);
        const rows = store.orders.filter((o) => !statusFilter || statusFilter === "all" || o.status === statusFilter);
        return paginate(rows);
      },
      async listReports(statusFilter) {
        requireUser(["admin"]);
        const rows = store.reports.filter((r) => !statusFilter || statusFilter === "all" || r.status === statusFilter);
        return paginate(rows);
      },
      async resolveReport(reportId, status, resolutionNote) {
        const admin = requireUser(["admin"]);
        if (!resolutionNote.trim()) throw new AppServiceError("VALIDATION", "Catatan resolusi wajib diisi.");
        const idx = store.reports.findIndex((r) => r.id === reportId);
        if (idx < 0) throw new AppServiceError("NOT_FOUND", "Laporan tidak ditemukan.");
        const updated = {
          ...store.reports[idx],
          status,
          resolutionNote: resolutionNote.trim(),
          resolvedAt: now(),
        };
        store.reports[idx] = updated;
        addAudit(admin, `REPORT_${status.toUpperCase()}`, "report", updated.id, resolutionNote.trim());
        commit();
        return updated;
      },
      async getPolicies() {
        requireUser(["admin"]);
        return {
          safetyPolicyVersion: materialSafetyPolicy.version,
          suitabilityRulesetVersion: suitabilityRules.version,
          upcyclingRulesetVersion: recommendationRulesVersion,
          knowledgeBaseVersion,
          activeServerPolicyVersion: null,
          activationEnabled: false,
          notes:
            "Kebijakan keselamatan produksi (SISAJADI_ACTIVE_SAFETY_POLICY) tetap nonaktif di server hingga persetujuan domain & hak aset selesai. Mode demo lokal hanya mempublikasikan data mock terisolasi.",
        };
      },
      async listAuditLogs(entityId) {
        requireUser(["admin"]);
        const rows = entityId
          ? store.auditLogs.filter((log) => log.entityId === entityId)
          : store.auditLogs;
        return paginate(rows);
      },
    },
  };
}
