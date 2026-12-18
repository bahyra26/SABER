import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import {
  blacklistChecklist,
  clientOnnxAnalysis,
  deliveryMethod,
  materialCleanliness,
  materialCondition,
  saberCategory,
  saberListingStatus,
} from "./lib/validators";
import {
  CATEGORY_RULES,
  SABER_POLICY_VERSION,
  buildRuleBasedUpcyclingIdeas,
  canTransitionListing,
  computeDeliveryOptions,
  evaluateListingSafety,
  isListingPubliclyActive,
  isWeightUnit,
  mapLegacyCategoryToSaber,
  resolveCategoryTtlHours,
  sanitizeDeliveryMethods,
} from "./lib/rules";
import {
  cleanOptionalText,
  cleanRequiredText,
  requireRole,
  requireVerifiedSeller,
  safeDeleteStoredPhoto,
  validateSafePhotoUrl,
  validateStoredPhotoIds,
} from "./lib/security";
import { resolveCityCoordinates, validateOptionalCoordinates } from "./lib/geo";

async function resolvePhotosWithMeta(
  ctx: QueryCtx | MutationCtx,
  listing: Pick<Doc<"listings">, "photoIds" | "photoUrls">,
): Promise<Array<{ url: string; storageId?: Id<"_storage"> }>> {
  const storageEntries = (
    await Promise.all(
      listing.photoIds.map(async (id) => {
        const url = await ctx.storage.getUrl(id);
        return url ? { url, storageId: id } : null;
      }),
    )
  ).filter((entry): entry is { url: string; storageId: Id<"_storage"> } => entry !== null);
  const fallbackEntries = (listing.photoUrls ?? []).map((url) => ({ url }));
  return [...storageEntries, ...fallbackEntries];
}

async function resolvePhotoUrls(
  ctx: QueryCtx | MutationCtx,
  listing: Pick<Doc<"listings">, "photoIds" | "photoUrls">,
): Promise<string[]> {
  const photos = await resolvePhotosWithMeta(ctx, listing);
  return photos.map((p) => p.url);
}

async function getSellerPublicMeta(
  ctx: QueryCtx,
  sellerId: Id<"users">,
) {
  const user = await ctx.db.get("users", sellerId);
  const profile = await ctx.db
    .query("sellerProfiles")
    .withIndex("by_user", (q) => q.eq("userId", sellerId))
    .unique();

  return {
    sellerId,
    active: user?.status === "active",
    businessName: profile?.businessName ?? user?.name ?? "UMKM SABER",
    businessType: profile?.businessType ?? "UMKM",
    province: profile?.province ?? user?.province ?? "",
    city: profile?.city ?? user?.city ?? "",
    operationalHours: profile?.operationalHours ?? "Sesuai konfirmasi penjual",
    verifiedBadge: profile?.verifiedBadge ?? false,
  };
}

async function getSellerPublicMetaMap(
  ctx: QueryCtx,
  sellerIds: readonly Id<"users">[],
) {
  const uniqueIds = Array.from(new Set(sellerIds));
  const metas = await Promise.all(uniqueIds.map((id) => getSellerPublicMeta(ctx, id)));
  const map = new Map<Id<"users">, Awaited<ReturnType<typeof getSellerPublicMeta>>>();
  for (let i = 0; i < uniqueIds.length; i += 1) {
    map.set(uniqueIds[i], metas[i]);
  }
  return map;
}

function toPublicListingCard(
  listing: Doc<"listings">,
  photoUrls: string[],
  seller: {
    sellerId: Id<"users">;
    businessName: string;
    businessType: string;
    province: string;
    city: string;
    verifiedBadge: boolean;
  },
  now: number,
) {
  const remainingMs = listing.expiresAt ? Math.max(0, listing.expiresAt - now) : null;
  return {
    _id: listing._id,
    title: listing.title,
    description: listing.description,
    category: listing.category,
    categoryLabel: CATEGORY_RULES[listing.category].label,
    characteristic: listing.characteristic,
    jenisBahan: listing.jenisBahan,
    condition: listing.condition,
    cleanliness: listing.cleanliness,
    conditionNote: listing.conditionNote ?? null,
    quantity: listing.quantity,
    stock: listing.stock,
    unit: listing.unit,
    minOrder: listing.minOrder,
    pricePerUnit: listing.pricePerUnit,
    province: listing.province,
    city: listing.city,
    availableHours: listing.availableHours ?? null,
    intendedUse: listing.intendedUse ?? null,
    photoUrls,
    generatedAt: listing.generatedAt ?? null,
    deliveryMethods: listing.deliveryMethods,
    localShippingFeeIdr: listing.localShippingFeeIdr,
    intercityShippingFeeIdr: listing.intercityShippingFeeIdr ?? null,
    ttlHours: listing.ttlHours,
    expiresAt: listing.expiresAt ?? null,
    remainingMs,
    status: listing.status,
    verifiedByAdmin: listing.status === "terbit",
    isSimulation: listing.isSimulation,
    publishedAt: listing.publishedAt ?? null,
    createdAt: listing.createdAt,
    seller,
  };
}

export const previewRules = query({
  args: {
    category: saberCategory,
    condition: materialCondition,
    cleanliness: materialCleanliness,
    generatedAt: v.optional(v.number()),
    declaredFreeOfProhibited: v.boolean(),
    blacklistChecklist: v.optional(blacklistChecklist),
    requestedTtlHours: v.optional(v.number()),
    requestedDeliveryMethods: v.optional(v.array(deliveryMethod)),
  },
  handler: async (_ctx, args) => {
    const rule = CATEGORY_RULES[args.category];
    const ttlHours = resolveCategoryTtlHours(args.category, args.requestedTtlHours);
    const deliveryMethods = sanitizeDeliveryMethods(
      args.category,
      args.requestedDeliveryMethods,
    );
    const safety = evaluateListingSafety({
      category: args.category,
      condition: args.condition,
      cleanliness: args.cleanliness,
      generatedAt: args.generatedAt,
      declaredFreeOfProhibited: args.declaredFreeOfProhibited,
      blacklistChecklist: args.blacklistChecklist,
    });

    return {
      policyVersion: SABER_POLICY_VERSION,
      categoryRule: rule,
      resolvedTtlHours: ttlHours,
      resolvedDeliveryMethods: deliveryMethods,
      safety,
    };
  },
});

const listingInputArgs = {
  title: v.string(),
  description: v.string(),
  category: saberCategory,
  jenisBahan: v.string(),
  condition: materialCondition,
  cleanliness: materialCleanliness,
  conditionNote: v.optional(v.string()),
  quantity: v.number(),
  unit: v.string(),
  minOrder: v.optional(v.number()),
  pricePerUnit: v.number(),
  province: v.string(),
  city: v.string(),
  district: v.optional(v.string()),
  lat: v.optional(v.number()),
  lng: v.optional(v.number()),
  pickupAddress: v.string(),
  availableHours: v.optional(v.string()),
  intendedUse: v.optional(v.string()),
  photoIds: v.optional(v.array(v.id("_storage"))),
  photoUrls: v.optional(v.array(v.string())),
  generatedAt: v.optional(v.number()),
  deliveryMethods: v.optional(v.array(deliveryMethod)),
  localShippingFeeIdr: v.optional(v.number()),
  intercityShippingFeeIdr: v.optional(v.number()),
  ttlHours: v.optional(v.number()),
  blacklistChecklist: v.optional(blacklistChecklist),
  declaredFreeOfProhibited: v.boolean(),
  clientOnnxAnalysis: v.optional(clientOnnxAnalysis),
};

function validateGeneratedAt(generatedAt: number | undefined, now: number): number | undefined {
  if (generatedAt === undefined) return undefined;
  if (!Number.isFinite(generatedAt) || generatedAt <= 0 || generatedAt > now + 5 * 60_000) {
    throw new ConvexError("Waktu bahan dihasilkan tidak valid atau berada di masa depan.");
  }
  return generatedAt;
}

function validateListingNumbers(args: {
  quantity: number;
  unit?: string;
  minOrder?: number;
  pricePerUnit: number;
  localShippingFeeIdr?: number;
  intercityShippingFeeIdr?: number;
}) {
  if (!Number.isFinite(args.quantity) || args.quantity <= 0 || args.quantity > 1e7) {
    throw new ConvexError("Jumlah stok tidak valid.");
  }
  const minOrder = args.minOrder ?? 1;
  if (!Number.isFinite(minOrder) || minOrder <= 0 || minOrder > args.quantity) {
    throw new ConvexError("Minimum pemesanan tidak valid atau melebihi jumlah stok.");
  }
  if (args.unit && !isWeightUnit(args.unit)) {
    if (!Number.isInteger(args.quantity) || !Number.isInteger(minOrder)) {
      throw new ConvexError(
        `Satuan ${args.unit} harus berupa bilangan bulat tanpa desimal.`,
      );
    }
  }
  if (
    !Number.isSafeInteger(args.pricePerUnit) ||
    args.pricePerUnit < 0 ||
    args.pricePerUnit > 1e10
  ) {
    throw new ConvexError("Harga per satuan tidak valid.");
  }
  const localFee = args.localShippingFeeIdr ?? 12_000;
  if (!Number.isSafeInteger(localFee) || localFee < 0 || localFee > 5_000_000) {
    throw new ConvexError("Ongkir lokal tidak valid.");
  }
  const intercityFee = args.intercityShippingFeeIdr;
  if (
    intercityFee !== undefined &&
    (!Number.isSafeInteger(intercityFee) || intercityFee < 0 || intercityFee > 10_000_000)
  ) {
    throw new ConvexError("Ongkir antarkota tidak valid.");
  }
  return { minOrder, localFee, intercityFee };
}

function detectSellerCorrectedAi(
  category: Doc<"listings">["category"],
  aiResult?: Doc<"listings">["aiResult"],
  clientOnnx?: Doc<"listings">["clientOnnxAnalysis"],
): boolean | undefined {
  if (aiResult && aiResult.kategori_material !== "tidak_dikenali") {
    return aiResult.kategori_material !== category;
  }
  if (clientOnnx?.predictedCategory) {
    const mapped = mapLegacyCategoryToSaber(clientOnnx.predictedCategory);
    if (mapped !== "tidak_dikenali") return mapped !== category;
  }
  return undefined;
}

export const saveDraft = mutation({
  args: {
    sessionToken: v.string(),
    listingId: v.optional(v.id("listings")),
    ...listingInputArgs,
  },
  handler: async (ctx, args) => {
    const { user } = await requireVerifiedSeller(ctx, args.sessionToken);
    const unit = cleanRequiredText(args.unit, "Satuan", 24);
    const { minOrder, localFee, intercityFee } = validateListingNumbers({ ...args, unit });
    const now = Date.now();
    const generatedAt = validateGeneratedAt(args.generatedAt, now);

    const title = cleanRequiredText(args.title, "Nama bahan", 120);
    const description = cleanRequiredText(args.description, "Deskripsi", 2000);
    const jenisBahan = cleanRequiredText(args.jenisBahan, "Jenis bahan", 80);
    const province = cleanRequiredText(args.province, "Provinsi", 80);
    const city = cleanRequiredText(args.city, "Kota/Kabupaten", 80);
    const district = cleanOptionalText(args.district, 80);
    const explicitCoords = validateOptionalCoordinates(args.lat, args.lng);
    const resolvedCoords =
      explicitCoords ?? resolveCityCoordinates(city, province, district) ?? undefined;
    const pickupAddress = cleanRequiredText(args.pickupAddress, "Alamat pickup", 240);
    const availableHours = cleanOptionalText(args.availableHours, 160);
    const intendedUse = cleanOptionalText(args.intendedUse, 300);
    const conditionNote = cleanOptionalText(args.conditionNote, 300);

    const photoIds = await validateStoredPhotoIds(ctx, args.photoIds ?? [], user._id, user.role);
    const photoUrls = (args.photoUrls ?? []).slice(0, 4).map(validateSafePhotoUrl);
    const rule = CATEGORY_RULES[args.category];
    const ttlHours = resolveCategoryTtlHours(args.category, args.ttlHours);
    const deliveryMethods = sanitizeDeliveryMethods(args.category, args.deliveryMethods);

    const safety = evaluateListingSafety({
      category: args.category,
      condition: args.condition,
      cleanliness: args.cleanliness,
      generatedAt,
      now,
      declaredFreeOfProhibited: args.declaredFreeOfProhibited,
      blacklistChecklist: args.blacklistChecklist,
      aiResult: null,
      clientOnnxAnalysis: args.clientOnnxAnalysis,
    });

    const payload = {
      title,
      description,
      category: args.category,
      characteristic: rule.characteristic,
      jenisBahan,
      condition: args.condition,
      cleanliness: args.cleanliness,
      conditionNote,
      quantity: args.quantity,
      stock: args.quantity,
      unit,
      minOrder,
      pricePerUnit: args.pricePerUnit,
      province,
      city,
      district,
      lat: resolvedCoords?.lat,
      lng: resolvedCoords?.lng,
      pickupAddress,
      availableHours,
      intendedUse,
      photoIds,
      photoUrls,
      generatedAt,
      deliveryMethods,
      localShippingFeeIdr: localFee,
      intercityShippingFeeIdr: rule.sameCityOnlyDelivery ? undefined : intercityFee,
      ttlHours,
      safetyDecision: safety.decision,
      flags: safety.flags,
      blacklistChecklist: args.blacklistChecklist,
      declaredFreeOfProhibited: args.declaredFreeOfProhibited,
      declarationPolicyVersion: SABER_POLICY_VERSION,
      aiStatus: "belum" as const,
      clientOnnxAnalysis: args.clientOnnxAnalysis,
      sellerCorrectedAi: detectSellerCorrectedAi(
        args.category,
        undefined,
        args.clientOnnxAnalysis,
      ),
      updatedAt: now,
    };

    if (args.listingId) {
      const existing = await ctx.db.get("listings", args.listingId);
      if (!existing || (existing.sellerId !== user._id && user.role !== "admin")) {
        throw new ConvexError("Bahan tidak ditemukan.");
      }
      if (!["draf", "perlu_revisi", "ditolak", "ditarik"].includes(existing.status)) {
        throw new ConvexError(
          "Hanya draf, bahan revisi, ditolak, atau ditarik yang bisa disimpan sebagai draf.",
        );
      }
      const nextPhotoIdSet = new Set(photoIds);
      for (const oldId of existing.photoIds) {
        if (!nextPhotoIdSet.has(oldId)) {
          await safeDeleteStoredPhoto(ctx, oldId, user._id, user.role, args.listingId);
        }
      }
      await ctx.db.patch("listings", args.listingId, {
        ...payload,
        status: "draf",
      });
      return { listingId: args.listingId, status: "draf", safety };
    }

    const listingId = await ctx.db.insert("listings", {
      ...payload,
      sellerId: user._id,
      status: "draf",
      isSimulation: Boolean(user.isDemoAccount),
      createdAt: now,
    });

    return { listingId, status: "draf", safety };
  },
});

export const createAndSubmit = mutation({
  args: {
    sessionToken: v.string(),
    requestId: v.optional(v.string()),
    ...listingInputArgs,
  },
  handler: async (ctx, args) => {
    const { user } = await requireVerifiedSeller(ctx, args.sessionToken);
    const requestId = cleanOptionalText(args.requestId, 80);
    if (requestId) {
      const existing = await ctx.db
        .query("listings")
        .withIndex("by_seller_request", (q) =>
          q.eq("sellerId", user._id).eq("requestId", requestId),
        )
        .unique();
      if (existing) {
        const existingSafety = evaluateListingSafety({
          category: existing.category,
          condition: existing.condition,
          cleanliness: existing.cleanliness,
          generatedAt: existing.generatedAt,
          declaredFreeOfProhibited: existing.declaredFreeOfProhibited,
          blacklistChecklist: existing.blacklistChecklist,
          aiResult: existing.aiResult ?? null,
          clientOnnxAnalysis: existing.clientOnnxAnalysis,
        });
        return {
          listingId: existing._id,
          status: existing.status,
          safety: existingSafety,
        };
      }
    }
    if (!args.declaredFreeOfProhibited) {
      throw new ConvexError(
        "Pernyataan bahan bebas dari bahan terlarang wajib dicentang sebelum mengirim.",
      );
    }
    const photoIds = await validateStoredPhotoIds(ctx, args.photoIds ?? [], user._id, user.role);
    const photoUrls = (args.photoUrls ?? []).slice(0, 4).map(validateSafePhotoUrl);
    if (photoIds.length === 0 && photoUrls.length === 0) {
      throw new ConvexError("Unggah minimal 1 foto bahan sisa sebelum mengirim.");
    }
    const now = Date.now();
    const generatedAt = validateGeneratedAt(args.generatedAt, now);
    if (args.category === "organik" && !generatedAt) {
      throw new ConvexError("Waktu bahan dihasilkan wajib diisi untuk kategori organik.");
    }

    const unit = cleanRequiredText(args.unit, "Satuan", 24);
    const { minOrder, localFee, intercityFee } = validateListingNumbers({ ...args, unit });
    const rule = CATEGORY_RULES[args.category];
    const ttlHours = resolveCategoryTtlHours(args.category, args.ttlHours);
    const deliveryMethods = sanitizeDeliveryMethods(args.category, args.deliveryMethods);

    const safety = evaluateListingSafety({
      category: args.category,
      condition: args.condition,
      cleanliness: args.cleanliness,
      generatedAt,
      now,
      declaredFreeOfProhibited: true,
      blacklistChecklist: args.blacklistChecklist,
      aiResult: null,
      clientOnnxAnalysis: args.clientOnnxAnalysis,
    });

    const province = cleanRequiredText(args.province, "Provinsi", 80);
    const city = cleanRequiredText(args.city, "Kota/Kabupaten", 80);
    const district = cleanOptionalText(args.district, 80);
    const explicitCoords = validateOptionalCoordinates(args.lat, args.lng);
    const resolvedCoords =
      explicitCoords ?? resolveCityCoordinates(city, province, district) ?? undefined;

    const listingId = await ctx.db.insert("listings", {
      sellerId: user._id,
      requestId,
      title: cleanRequiredText(args.title, "Nama bahan", 120),
      description: cleanRequiredText(args.description, "Deskripsi", 2000),
      category: args.category,
      characteristic: rule.characteristic,
      jenisBahan: cleanRequiredText(args.jenisBahan, "Jenis bahan", 80),
      condition: args.condition,
      cleanliness: args.cleanliness,
      conditionNote: cleanOptionalText(args.conditionNote, 300),
      quantity: args.quantity,
      stock: args.quantity,
      unit,
      minOrder,
      pricePerUnit: args.pricePerUnit,
      province,
      city,
      district,
      lat: resolvedCoords?.lat,
      lng: resolvedCoords?.lng,
      pickupAddress: cleanRequiredText(args.pickupAddress, "Alamat pickup", 240),
      availableHours: cleanOptionalText(args.availableHours, 160),
      intendedUse: cleanOptionalText(args.intendedUse, 300),
      photoIds,
      photoUrls,
      generatedAt,
      deliveryMethods,
      localShippingFeeIdr: localFee,
      intercityShippingFeeIdr: rule.sameCityOnlyDelivery ? undefined : intercityFee,
      ttlHours,
      status: "menunggu_verifikasi",
      safetyDecision: safety.decision,
      flags: safety.flags,
      blacklistChecklist: args.blacklistChecklist,
      declaredFreeOfProhibited: true,
      declarationPolicyVersion: SABER_POLICY_VERSION,
      aiStatus: "tertunda",
      clientOnnxAnalysis: args.clientOnnxAnalysis,
      sellerCorrectedAi: detectSellerCorrectedAi(
        args.category,
        undefined,
        args.clientOnnxAnalysis,
      ),
      isSimulation: Boolean(user.isDemoAccount),
      createdAt: now,
      updatedAt: now,
    });

    return {
      listingId,
      status: "menunggu_verifikasi" as const,
      safety,
    };
  },
});

export const submitDraft = mutation({
  args: {
    sessionToken: v.string(),
    listingId: v.id("listings"),
    declaredFreeOfProhibited: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { user } = await requireVerifiedSeller(ctx, args.sessionToken);
    const listing = await ctx.db.get("listings", args.listingId);
    if (!listing || (listing.sellerId !== user._id && user.role !== "admin")) {
      throw new ConvexError("Bahan tidak ditemukan.");
    }
    if (!canTransitionListing(listing.status, "menunggu_verifikasi")) {
      throw new ConvexError(`Bahan berstatus ${listing.status} tidak bisa dikirim ke verifikasi.`);
    }
    const declared = args.declaredFreeOfProhibited ?? listing.declaredFreeOfProhibited;
    if (!declared) {
      throw new ConvexError("Pernyataan bebas bahan terlarang wajib dicentang.");
    }
    if (listing.photoIds.length === 0 && (listing.photoUrls?.length ?? 0) === 0) {
      throw new ConvexError("Unggah minimal 1 foto bahan sisa terlebih dahulu.");
    }
    if (listing.category === "organik" && !listing.generatedAt) {
      throw new ConvexError("Waktu bahan dihasilkan wajib diisi untuk bahan organik.");
    }

    const now = Date.now();
    const safety = evaluateListingSafety({
      category: listing.category,
      condition: listing.condition,
      cleanliness: listing.cleanliness,
      generatedAt: listing.generatedAt,
      now,
      declaredFreeOfProhibited: declared,
      blacklistChecklist: listing.blacklistChecklist,
      aiResult: listing.aiResult ?? null,
      clientOnnxAnalysis: listing.clientOnnxAnalysis,
    });

    await ctx.db.patch("listings", listing._id, {
      status: "menunggu_verifikasi",
      declaredFreeOfProhibited: declared,
      declarationPolicyVersion: SABER_POLICY_VERSION,
      safetyDecision: safety.decision,
      flags: safety.flags,
      rejectionReason: undefined,
      revisionNotes: undefined,
      updatedAt: now,
    });

    return { listingId: listing._id, status: "menunggu_verifikasi", safety };
  },
});

export const updateMine = mutation({
  args: {
    sessionToken: v.string(),
    listingId: v.id("listings"),
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    jenisBahan: v.optional(v.string()),
    condition: v.optional(materialCondition),
    cleanliness: v.optional(materialCleanliness),
    conditionNote: v.optional(v.string()),
    quantity: v.optional(v.number()),
    minOrder: v.optional(v.number()),
    pricePerUnit: v.optional(v.number()),
    pickupAddress: v.optional(v.string()),
    availableHours: v.optional(v.string()),
    intendedUse: v.optional(v.string()),
    photoIds: v.optional(v.array(v.id("_storage"))),
    photoUrls: v.optional(v.array(v.string())),
    deliveryMethods: v.optional(v.array(deliveryMethod)),
    localShippingFeeIdr: v.optional(v.number()),
    intercityShippingFeeIdr: v.optional(v.number()),
    blacklistChecklist: v.optional(blacklistChecklist),
    declaredFreeOfProhibited: v.optional(v.boolean()),
    resubmitForReview: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { user } = await requireVerifiedSeller(ctx, args.sessionToken);
    const listing = await ctx.db.get("listings", args.listingId);
    if (!listing || (listing.sellerId !== user._id && user.role !== "admin")) {
      throw new ConvexError("Bahan tidak ditemukan.");
    }
    if (["kedaluwarsa", "habis"].includes(listing.status)) {
      throw new ConvexError(
        "Bahan yang sudah habis atau kedaluwarsa tidak dapat diedit. Buat unggahan baru jika ada stok segar.",
      );
    }

    const quantity = args.quantity ?? listing.quantity;
    const minOrder = args.minOrder ?? listing.minOrder;
    const pricePerUnit = args.pricePerUnit ?? listing.pricePerUnit;
    const localShippingFeeIdr = args.localShippingFeeIdr ?? listing.localShippingFeeIdr;
    const intercityShippingFeeIdr =
      args.intercityShippingFeeIdr ?? listing.intercityShippingFeeIdr;
    validateListingNumbers({
      quantity,
      unit: listing.unit,
      minOrder,
      pricePerUnit,
      localShippingFeeIdr,
      intercityShippingFeeIdr,
    });

    const soldQty = Math.max(0, listing.quantity - listing.stock);
    if (quantity < soldQty) {
      throw new ConvexError(
        `Jumlah total tidak boleh lebih kecil dari jumlah yang sudah terjual (${soldQty} ${listing.unit}).`,
      );
    }
    const nextStock = isWeightUnit(listing.unit)
      ? Math.max(0, Number((quantity - soldQty).toFixed(3)))
      : Math.max(0, quantity - soldQty);
    if (nextStock > 0 && nextStock < minOrder) {
      throw new ConvexError(
        "Sisa stok aktif harus 0 atau minimal sama dengan batas minimum pemesanan.",
      );
    }

    const now = Date.now();
    const condition = args.condition ?? listing.condition;
    const cleanliness = args.cleanliness ?? listing.cleanliness;
    const declared = args.declaredFreeOfProhibited ?? listing.declaredFreeOfProhibited;
    const checklist = args.blacklistChecklist ?? listing.blacklistChecklist;
    const deliveryMethods = args.deliveryMethods
      ? sanitizeDeliveryMethods(listing.category, args.deliveryMethods)
      : listing.deliveryMethods;
    const nextPhotoIds = args.photoIds
      ? await validateStoredPhotoIds(ctx, args.photoIds, user._id, user.role)
      : listing.photoIds;
    const nextPhotoUrls = args.photoUrls
      ? args.photoUrls.slice(0, 4).map(validateSafePhotoUrl)
      : (listing.photoUrls ?? []);

    const safety = evaluateListingSafety({
      category: listing.category,
      condition,
      cleanliness,
      generatedAt: listing.generatedAt,
      now,
      declaredFreeOfProhibited: declared,
      blacklistChecklist: checklist,
      aiResult: listing.aiResult ?? null,
      clientOnnxAnalysis: listing.clientOnnxAnalysis,
    });

    const modifiesPublishedContent =
      args.title !== undefined ||
      args.description !== undefined ||
      args.jenisBahan !== undefined ||
      args.condition !== undefined ||
      args.cleanliness !== undefined ||
      args.conditionNote !== undefined ||
      args.pricePerUnit !== undefined ||
      args.pickupAddress !== undefined ||
      args.photoIds !== undefined ||
      args.photoUrls !== undefined ||
      args.blacklistChecklist !== undefined ||
      args.declaredFreeOfProhibited !== undefined;

    let nextStatus = listing.status;
    let nextPublishedAt = listing.publishedAt;

    if (listing.status === "terbit") {
      if (nextPhotoIds.length === 0 && nextPhotoUrls.length === 0) {
        throw new ConvexError("Listing terbit wajib memiliki minimal 1 foto bahan.");
      }
      if (modifiesPublishedContent || safety.decision === "diblokir" || !declared) {
        nextStatus = "menunggu_verifikasi";
        nextPublishedAt = undefined;
      } else if (nextStock === 0) {
        nextStatus = "habis";
      }
    }

    if (args.resubmitForReview) {
      if (!declared) {
        throw new ConvexError("Centang pernyataan bebas bahan terlarang sebelum mengajukan ulang.");
      }
      if (nextPhotoIds.length === 0 && nextPhotoUrls.length === 0) {
        throw new ConvexError("Unggah minimal 1 foto bahan sisa sebelum mengajukan ulang.");
      }
      if (
        !canTransitionListing(listing.status, "menunggu_verifikasi") &&
        listing.status !== "menunggu_verifikasi"
      ) {
        throw new ConvexError("Status saat ini tidak mendukung pengajuan ulang.");
      }
      nextStatus = "menunggu_verifikasi";
      nextPublishedAt = undefined;
    }

    if (args.photoIds) {
      const nextSet = new Set(nextPhotoIds);
      for (const oldId of listing.photoIds) {
        if (!nextSet.has(oldId)) {
          await safeDeleteStoredPhoto(ctx, oldId, user._id, user.role, listing._id);
        }
      }
    }

    // Note: expiresAt is intentionally NOT extended on edit to prevent freshness bypass
    await ctx.db.patch("listings", listing._id, {
      title: args.title ? cleanRequiredText(args.title, "Nama bahan", 120) : listing.title,
      description: args.description
        ? cleanRequiredText(args.description, "Deskripsi", 2000)
        : listing.description,
      jenisBahan: args.jenisBahan
        ? cleanRequiredText(args.jenisBahan, "Jenis bahan", 80)
        : listing.jenisBahan,
      condition,
      cleanliness,
      conditionNote:
        args.conditionNote !== undefined
          ? cleanOptionalText(args.conditionNote, 300)
          : listing.conditionNote,
      quantity,
      stock: nextStock,
      minOrder,
      pricePerUnit,
      pickupAddress: args.pickupAddress
        ? cleanRequiredText(args.pickupAddress, "Alamat pickup", 240)
        : listing.pickupAddress,
      availableHours:
        args.availableHours !== undefined
          ? cleanOptionalText(args.availableHours, 160)
          : listing.availableHours,
      intendedUse:
        args.intendedUse !== undefined
          ? cleanOptionalText(args.intendedUse, 300)
          : listing.intendedUse,
      photoIds: nextPhotoIds,
      photoUrls: nextPhotoUrls,
      deliveryMethods,
      localShippingFeeIdr,
      intercityShippingFeeIdr: CATEGORY_RULES[listing.category].sameCityOnlyDelivery
        ? undefined
        : intercityShippingFeeIdr,
      blacklistChecklist: checklist,
      declaredFreeOfProhibited: declared,
      safetyDecision: safety.decision,
      flags: safety.flags,
      status: nextStatus,
      publishedAt: nextPublishedAt,
      rejectionReason: nextStatus === "menunggu_verifikasi" ? undefined : listing.rejectionReason,
      revisionNotes: nextStatus === "menunggu_verifikasi" ? undefined : listing.revisionNotes,
      updatedAt: now,
    });

    return { listingId: listing._id, status: nextStatus, safety };
  },
});

export const withdraw = mutation({
  args: {
    sessionToken: v.string(),
    listingId: v.id("listings"),
  },
  handler: async (ctx, args) => {
    const { user } = await requireVerifiedSeller(ctx, args.sessionToken);
    const listing = await ctx.db.get("listings", args.listingId);
    if (!listing || (listing.sellerId !== user._id && user.role !== "admin")) {
      throw new ConvexError("Bahan tidak ditemukan.");
    }
    if (!canTransitionListing(listing.status, "ditarik")) {
      throw new ConvexError(`Bahan berstatus ${listing.status} tidak dapat ditarik.`);
    }
    await ctx.db.patch("listings", listing._id, {
      status: "ditarik",
      updatedAt: Date.now(),
    });
    return { listingId: listing._id, status: "ditarik" as const };
  },
});

export const removeDraft = mutation({
  args: {
    sessionToken: v.string(),
    listingId: v.id("listings"),
  },
  handler: async (ctx, args) => {
    const { user } = await requireVerifiedSeller(ctx, args.sessionToken);
    const listing = await ctx.db.get("listings", args.listingId);
    if (!listing || (listing.sellerId !== user._id && user.role !== "admin")) {
      throw new ConvexError("Bahan tidak ditemukan.");
    }
    if (listing.status !== "draf") {
      throw new ConvexError("Hanya draf yang dapat dihapus permanen. Gunakan tarik untuk bahan lain.");
    }
    for (const photoId of listing.photoIds) {
      await safeDeleteStoredPhoto(ctx, photoId, user._id, user.role, listing._id);
    }
    await ctx.db.delete("listings", listing._id);
    return { ok: true };
  },
});

export const listMine = query({
  args: {
    sessionToken: v.string(),
    status: v.optional(saberListingStatus),
    search: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user } = await requireRole(ctx, args.sessionToken, ["seller", "admin"]);
    const rows = await ctx.db
      .query("listings")
      .withIndex("by_seller", (q) => q.eq("sellerId", user._id))
      .order("desc")
      .take(200);

    const qText = args.search?.trim().toLowerCase();
    const filtered = rows.filter((row) => {
      if (args.status && row.status !== args.status) return false;
      if (
        qText &&
        !row.title.toLowerCase().includes(qText) &&
        !row.jenisBahan.toLowerCase().includes(qText)
      ) {
        return false;
      }
      return true;
    });

    const now = Date.now();
    return await Promise.all(
      filtered.map(async (row) => {
        const resolvedPhotos = await resolvePhotosWithMeta(ctx, row);
        return {
          ...row,
          resolvedPhotoUrls: resolvedPhotos.map((p) => p.url),
          resolvedPhotos,
          remainingMs: row.expiresAt ? Math.max(0, row.expiresAt - now) : null,
          categoryLabel: CATEGORY_RULES[row.category].label,
        };
      }),
    );
  },
});

export const getMine = query({
  args: {
    sessionToken: v.string(),
    listingId: v.id("listings"),
  },
  handler: async (ctx, args) => {
    const { user } = await requireRole(ctx, args.sessionToken, ["seller", "admin"]);
    const listing = await ctx.db.get("listings", args.listingId);
    if (!listing || (listing.sellerId !== user._id && user.role !== "admin")) {
      return null;
    }

    const logs = await ctx.db
      .query("adminLogs")
      .withIndex("by_target", (q) =>
        q.eq("targetType", "listing").eq("targetId", listing._id),
      )
      .order("desc")
      .take(10);

    const resolvedPhotos = await resolvePhotosWithMeta(ctx, listing);
    return {
      ...listing,
      resolvedPhotoUrls: resolvedPhotos.map((p) => p.url),
      resolvedPhotos,
      remainingMs: listing.expiresAt ? Math.max(0, listing.expiresAt - Date.now()) : null,
      categoryLabel: CATEGORY_RULES[listing.category].label,
      moderationHistory: logs,
    };
  },
});

export const listPublic = query({
  args: {
    search: v.optional(v.string()),
    category: v.optional(saberCategory),
    province: v.optional(v.string()),
    city: v.optional(v.string()),
    condition: v.optional(materialCondition),
    deliveryMethod: v.optional(deliveryMethod),
    minPrice: v.optional(v.number()),
    maxPrice: v.optional(v.number()),
    sort: v.optional(
      v.union(
        v.literal("newest"),
        v.literal("price_asc"),
        v.literal("price_desc"),
        v.literal("expiry_asc"),
      ),
    ),
    page: v.optional(v.number()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    // shortcut: bounded 250-row indexed scan for multi-filter catalog; upgrade to Convex search index + native cursor pagination above ~250 active listings per bucket
    const baseRows = args.category
      ? await ctx.db
          .query("listings")
          .withIndex("by_category_status", (q) =>
            q.eq("category", args.category!).eq("status", "terbit"),
          )
          .order("desc")
          .take(250)
      : args.province?.trim()
        ? await ctx.db
            .query("listings")
            .withIndex("by_province_status", (q) =>
              q.eq("province", args.province!.trim()).eq("status", "terbit"),
            )
            .order("desc")
            .take(250)
        : await ctx.db
            .query("listings")
            .withIndex("by_status", (q) => q.eq("status", "terbit"))
            .order("desc")
            .take(250);

    const sellerMetaMap = await getSellerPublicMetaMap(
      ctx,
      baseRows.map((r) => r.sellerId),
    );

    const search = args.search?.trim().toLowerCase();
    const prov = args.province?.trim().toLowerCase();
    const city = args.city?.trim().toLowerCase();

    const liveRows = baseRows.filter(
      (row) => isListingPubliclyActive(row, now) && sellerMetaMap.get(row.sellerId)?.active,
    );

    const active = liveRows.filter((row) => {
      if (prov && row.province.toLowerCase() !== prov) return false;
      if (city && !row.city.toLowerCase().includes(city)) return false;
      if (args.condition && row.condition !== args.condition) return false;
      if (args.deliveryMethod && !row.deliveryMethods.includes(args.deliveryMethod)) {
        return false;
      }
      if (args.minPrice !== undefined && row.pricePerUnit < args.minPrice) return false;
      if (args.maxPrice !== undefined && row.pricePerUnit > args.maxPrice) return false;
      if (search) {
        const hay = `${row.title} ${row.jenisBahan} ${row.description} ${row.city} ${row.province}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    const sort = args.sort ?? "newest";
    active.sort((a, b) => {
      if (sort === "price_asc") return a.pricePerUnit - b.pricePerUnit;
      if (sort === "price_desc") return b.pricePerUnit - a.pricePerUnit;
      if (sort === "expiry_asc") {
        const ea = a.expiresAt ?? Number.MAX_SAFE_INTEGER;
        const eb = b.expiresAt ?? Number.MAX_SAFE_INTEGER;
        return ea - eb;
      }
      return (b.publishedAt ?? b.createdAt) - (a.publishedAt ?? a.createdAt);
    });

    const limit = Math.min(48, Math.max(1, args.limit ?? 12));
    const page = Math.max(1, args.page ?? 1);
    const total = active.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const slice = active.slice((page - 1) * limit, page * limit);

    const items = await Promise.all(
      slice.map(async (row) => {
        const photoUrls = await resolvePhotoUrls(ctx, row);
        const seller = sellerMetaMap.get(row.sellerId)!;
        return toPublicListingCard(row, photoUrls, seller, now);
      }),
    );

    const availableProvinces = Array.from(
      new Set(liveRows.map((r) => r.province)),
    ).sort();
    const availableCities = Array.from(
      new Set(liveRows.map((r) => r.city)),
    ).sort();

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNext: page < totalPages,
        hasPrev: page > 1,
      },
      facets: {
        provinces: availableProvinces,
        cities: availableCities,
      },
    };
  },
});

export const listExpiredPublic = query({
  args: {
    category: v.optional(saberCategory),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const limit = Math.min(30, Math.max(1, args.limit ?? 12));
    const [expiredRows, overdueByIndex] = await Promise.all([
      args.category
        ? ctx.db
            .query("listings")
            .withIndex("by_category_status", (q) =>
              q.eq("category", args.category!).eq("status", "kedaluwarsa"),
            )
            .order("desc")
            .take(limit)
        : ctx.db
            .query("listings")
            .withIndex("by_status", (q) => q.eq("status", "kedaluwarsa"))
            .order("desc")
            .take(limit),
      ctx.db
        .query("listings")
        .withIndex("by_status_expiresAt", (q) =>
          q.eq("status", "terbit").gt("expiresAt", 0).lte("expiresAt", now),
        )
        .order("desc")
        .take(50),
    ]);

    const seen = new Set(expiredRows.map((r) => r._id));
    const combined = [...expiredRows];
    for (const row of overdueByIndex) {
      if (
        !seen.has(row._id) &&
        row.status === "terbit" &&
        (!args.category || row.category === args.category)
      ) {
        seen.add(row._id);
        combined.push(row);
      }
    }

    const slice = combined.slice(0, limit);

    return await Promise.all(
      slice.map(async (row) => ({
        _id: row._id,
        title: row.title,
        category: row.category,
        categoryLabel: CATEGORY_RULES[row.category].label,
        jenisBahan: row.jenisBahan,
        city: row.city,
        province: row.province,
        pricePerUnit: row.pricePerUnit,
        unit: row.unit,
        photoUrls: await resolvePhotoUrls(ctx, row),
        expiresAt: row.expiresAt ?? null,
        status: "kedaluwarsa" as const,
        purchasable: false,
        isSimulation: row.isSimulation,
      })),
    );
  },
});

export const getPublicDetail = query({
  args: {
    listingId: v.id("listings"),
    buyerCity: v.optional(v.string()),
    buyerProvince: v.optional(v.string()),
    buyerDistrict: v.optional(v.string()),
    buyerLat: v.optional(v.number()),
    buyerLng: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const listing = await ctx.db.get("listings", args.listingId);
    if (!listing) return null;
    if (!["terbit", "habis", "kedaluwarsa"].includes(listing.status)) {
      return null;
    }

    const [photoUrls, seller, listingReviews, listingOrders] = await Promise.all([
      resolvePhotoUrls(ctx, listing),
      getSellerPublicMeta(ctx, listing.sellerId),
      ctx.db
        .query("reviews")
        .withIndex("by_listing", (q) => q.eq("listingId", listing._id))
        .take(200),
      ctx.db
        .query("orders")
        .withIndex("by_listing", (q) => q.eq("listingId", listing._id))
        .take(500),
    ]);
    if (!seller.active) return null;

    const soldRaw = listingOrders
      .filter((o) =>
        o.status === "dibayar" ||
        o.status === "disiapkan" ||
        o.status === "siap" ||
        o.status === "selesai",
      )
      .reduce((acc, o) => acc + o.qty, 0);
    const soldCount = Number(soldRaw.toFixed(2));
    const reviewCount = listingReviews.length;
    const averageRating =
      reviewCount > 0
        ? Number(
            (
              listingReviews.reduce((acc, item) => acc + item.rating, 0) /
              reviewCount
            ).toFixed(1),
          )
        : null;

    const now = Date.now();
    const isExpired = listing.expiresAt !== undefined && listing.expiresAt <= now;
    const effectiveStatus =
      listing.status === "terbit" && isExpired ? "kedaluwarsa" : listing.status;
    const purchasable =
      effectiveStatus === "terbit" &&
      listing.safetyDecision !== "diblokir" &&
      listing.stock > 0;

    const buyerCoords = validateOptionalCoordinates(args.buyerLat, args.buyerLng);
    const deliveryOptions = computeDeliveryOptions({
      category: listing.category,
      allowedMethods: listing.deliveryMethods,
      sellerCity: listing.city,
      sellerProvince: listing.province,
      sellerDistrict: listing.district,
      sellerLat: listing.lat,
      sellerLng: listing.lng,
      buyerCity: args.buyerCity,
      buyerProvince: args.buyerProvince,
      buyerDistrict: args.buyerDistrict,
      buyerLat: buyerCoords?.lat,
      buyerLng: buyerCoords?.lng,
      qty: listing.minOrder,
      unit: listing.unit,
      localShippingFeeIdr: listing.localShippingFeeIdr,
      intercityShippingFeeIdr: listing.intercityShippingFeeIdr,
    });

    const upcycling = listing.upcycling ?? {
      provider: "rule_engine" as const,
      disclaimer:
        "Saran AI/mesin aturan, bukan jaminan hasil atau kelayakan komersial. Selalu cek kondisi fisik bahan.",
      ide: buildRuleBasedUpcyclingIdeas({
        category: listing.category,
        jenisBahan: listing.jenisBahan,
        quantity: listing.quantity,
        unit: listing.unit,
      }),
      generatedAt: now,
    };

    return {
      ...toPublicListingCard(listing, photoUrls, seller, now),
      status: effectiveStatus,
      purchasable,
      safetyDecision: listing.safetyDecision,
      flags: listing.flags,
      safetyGuidance: CATEGORY_RULES[listing.category].safetyGuidance,
      nonConsumptionOnly: CATEGORY_RULES[listing.category].nonConsumptionOnly,
      declaredFreeOfProhibited: listing.declaredFreeOfProhibited,
      deliveryOptions,
      upcycling,
      soldCount,
      averageRating,
      reviewCount,
      contactNotice:
        "Alamat lengkap pengambilan dan nomor WhatsApp penjual akan terbuka otomatis setelah pembayaran (mode demo) dikonfirmasi.",
    };
  },
});

export const listPublicForSitemap = query({
  args: {
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const limit = Math.min(1000, Math.max(1, args.limit ?? 500));
    const rows = await ctx.db
      .query("listings")
      .withIndex("by_status", (q) => q.eq("status", "terbit"))
      .order("desc")
      .take(limit);

    const sellerMetaMap = await getSellerPublicMetaMap(
      ctx,
      rows.map((r) => r.sellerId),
    );

    return rows
      .filter(
        (row) => isListingPubliclyActive(row, now) && sellerMetaMap.get(row.sellerId)?.active,
      )
      .map((row) => ({
        _id: row._id,
        updatedAt: row.updatedAt,
        publishedAt: row.publishedAt ?? row.createdAt,
      }));
  },
});
