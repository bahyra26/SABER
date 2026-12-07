import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  blacklistChecklist,
  orderStatus,
  saberCategory,
  saberListingStatus,
  userRole,
  userStatus,
} from "./lib/validators";
import {
  CATEGORY_RULES,
  HOUR_MS,
  canTransitionListing,
  evaluateListingSafety,
  toKilograms,
} from "./lib/rules";
import {
  cleanOptionalText,
  cleanRequiredText,
  requireRole,
  sanitizeUserPublic,
} from "./lib/security";

export const getDashboard = query({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    await requireRole(ctx, args.sessionToken, ["admin"]);
    const now = Date.now();
    const [listings, orders, users, openReports] = await Promise.all([
      ctx.db.query("listings").collect(),
      ctx.db.query("orders").collect(),
      ctx.db.query("users").collect(),
      ctx.db
        .query("reports")
        .withIndex("by_status", (q) => q.eq("status", "terbuka"))
        .collect(),
    ]);

    const pendingQueue = listings.filter((l) => l.status === "menunggu_verifikasi");
    const priorityQueue = pendingQueue.filter((l) => l.safetyDecision !== "lolos_awal");
    const activeListings = listings.filter(
      (l) => l.status === "terbit" && l.stock > 0 && (!l.expiresAt || l.expiresAt > now),
    );
    const completedOrders = orders.filter((o) => o.status === "selesai");

    let totalKgDiverted = 0;
    let estimatedSellerRevenueIdr = 0;
    for (const order of completedOrders) {
      const kg = toKilograms(order.qty, order.unitSnapshot);
      if (kg !== null) totalKgDiverted += kg;
      estimatedSellerRevenueIdr += order.subtotal;
    }

    return {
      counts: {
        pendingVerification: pendingQueue.length,
        priorityReview: priorityQueue.length,
        activeListings: activeListings.length,
        totalListings: listings.length,
        totalOrders: orders.length,
        completedOrders: completedOrders.length,
        totalUsers: users.length,
        activeSellers: users.filter((u) => u.role === "seller" && u.status === "active").length,
        openReports: openReports.length,
      },
      impactPreview: {
        totalKgDiverted: Number(totalKgDiverted.toFixed(2)),
        completedOrdersCount: completedOrders.length,
        estimatedSellerRevenueIdr,
        isSimulation: completedOrders.some((o) => o.isSimulation),
      },
    };
  },
});

export const listPendingQueue = query({
  args: {
    sessionToken: v.string(),
    category: v.optional(saberCategory),
    priorityOnly: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireRole(ctx, args.sessionToken, ["admin"]);
    const rows = await ctx.db
      .query("listings")
      .withIndex("by_status", (q) => q.eq("status", "menunggu_verifikasi"))
      .order("asc")
      .collect();

    const filtered = rows.filter((row) => {
      if (args.category && row.category !== args.category) return false;
      if (args.priorityOnly && row.safetyDecision === "lolos_awal") return false;
      return true;
    });

    // Sort priority review / blocked items first so admin spots risky items immediately
    const weight = { diblokir: 0, tinjau_prioritas: 1, lolos_awal: 2 };
    filtered.sort((a, b) => weight[a.safetyDecision] - weight[b.safetyDecision]);

    return await Promise.all(
      filtered.map(async (row) => {
        const [seller, profile, photoUrl] = await Promise.all([
          ctx.db.get("users", row.sellerId),
          ctx.db
            .query("sellerProfiles")
            .withIndex("by_user", (q) => q.eq("userId", row.sellerId))
            .unique(),
          row.photoIds[0]
            ? ctx.storage.getUrl(row.photoIds[0])
            : Promise.resolve(row.photoUrls?.[0] ?? null),
        ]);

        return {
          _id: row._id,
          title: row.title,
          category: row.category,
          categoryLabel: CATEGORY_RULES[row.category].label,
          jenisBahan: row.jenisBahan,
          condition: row.condition,
          cleanliness: row.cleanliness,
          city: row.city,
          province: row.province,
          pricePerUnit: row.pricePerUnit,
          quantity: row.quantity,
          unit: row.unit,
          safetyDecision: row.safetyDecision,
          flags: row.flags,
          aiStatus: row.aiStatus,
          aiResult: row.aiResult ?? null,
          declaredFreeOfProhibited: row.declaredFreeOfProhibited,
          photoUrl,
          createdAt: row.createdAt,
          seller: {
            sellerId: row.sellerId,
            businessName: profile?.businessName ?? seller?.name ?? "UMKM",
            city: profile?.city ?? seller?.city ?? row.city,
            province: profile?.province ?? seller?.province ?? row.province,
          },
        };
      }),
    );
  },
});

export const getReviewDetail = query({
  args: {
    sessionToken: v.string(),
    listingId: v.id("listings"),
  },
  handler: async (ctx, args) => {
    await requireRole(ctx, args.sessionToken, ["admin"]);
    const listing = await ctx.db.get("listings", args.listingId);
    if (!listing) return null;

    const [seller, sellerProfile, logs] = await Promise.all([
      ctx.db.get("users", listing.sellerId),
      ctx.db
        .query("sellerProfiles")
        .withIndex("by_user", (q) => q.eq("userId", listing.sellerId))
        .unique(),
      ctx.db
        .query("adminLogs")
        .withIndex("by_target", (q) =>
          q.eq("targetType", "listing").eq("targetId", listing._id),
        )
        .order("desc")
        .take(20),
    ]);

    const storageUrls = (
      await Promise.all(listing.photoIds.map((id) => ctx.storage.getUrl(id)))
    ).filter((u): u is string => Boolean(u));
    const resolvedPhotoUrls = [...storageUrls, ...(listing.photoUrls ?? [])];

    const liveSafety = evaluateListingSafety({
      category: listing.category,
      condition: listing.condition,
      cleanliness: listing.cleanliness,
      generatedAt: listing.generatedAt,
      declaredFreeOfProhibited: listing.declaredFreeOfProhibited,
      blacklistChecklist: listing.blacklistChecklist,
      aiResult: listing.aiResult ?? null,
      clientOnnxAnalysis: listing.clientOnnxAnalysis,
    });

    return {
      listing,
      resolvedPhotoUrls,
      categoryRule: CATEGORY_RULES[listing.category],
      liveSafety,
      seller: seller ? sanitizeUserPublic(seller) : null,
      sellerProfile,
      auditLogs: logs,
    };
  },
});

export const approveMaterial = mutation({
  args: {
    sessionToken: v.string(),
    listingId: v.id("listings"),
    reason: v.optional(v.string()),
    overrideChecklist: v.optional(blacklistChecklist),
  },
  handler: async (ctx, args) => {
    const { user: admin } = await requireRole(ctx, args.sessionToken, ["admin"]);
    const listing = await ctx.db.get("listings", args.listingId);
    if (!listing) {
      throw new ConvexError("Bahan tidak ditemukan.");
    }
    if (!canTransitionListing(listing.status, "terbit")) {
      throw new ConvexError(`Bahan berstatus ${listing.status} tidak dapat disetujui.`);
    }
    if (!listing.declaredFreeOfProhibited) {
      throw new ConvexError(
        "Persetujuan ditahan: penjual belum menyetujui deklarasi bebas bahan terlarang.",
      );
    }

    const now = Date.now();
    const effectiveChecklist = args.overrideChecklist ?? listing.blacklistChecklist;
    const safety = evaluateListingSafety({
      category: listing.category,
      condition: listing.condition,
      cleanliness: listing.cleanliness,
      generatedAt: listing.generatedAt,
      now,
      declaredFreeOfProhibited: listing.declaredFreeOfProhibited,
      blacklistChecklist: effectiveChecklist,
      aiResult: listing.aiResult ?? null,
      clientOnnxAnalysis: listing.clientOnnxAnalysis,
    });

    if (safety.decision === "diblokir") {
      throw new ConvexError(
        `Persetujuan diblokir oleh guardrail keselamatan: ${safety.reasons.join(" ")}`,
      );
    }

    const aiFlaggedRisk = safety.flags.some((flag) => flag.startsWith("ai_") || flag === "onnx_perlu_pemeriksaan");

    const reason = cleanOptionalText(args.reason, 400);
    if ((aiFlaggedRisk || safety.decision === "tinjau_prioritas") && !reason) {
      throw new ConvexError(
        "Bahan memerlukan pemeriksaan manual. Wajib isi alasan persetujuan admin.",
      );
    }

    const expiresAt = now + listing.ttlHours * HOUR_MS;
    await ctx.db.patch("listings", listing._id, {
      status: "terbit",
      blacklistChecklist: effectiveChecklist,
      safetyDecision: safety.decision,
      flags: safety.flags,
      publishedAt: now,
      expiresAt,
      rejectionReason: undefined,
      revisionNotes: undefined,
      updatedAt: now,
    });

    await ctx.db.insert("adminLogs", {
      adminId: admin._id,
      targetType: "listing",
      targetId: listing._id,
      decision: "setujui",
      reason: reason ?? "Memenuhi daftar periksa verifikasi SABER.",
      matchedAiSuggestion: !aiFlaggedRisk,
      createdAt: now,
    });

    return {
      listingId: listing._id,
      status: "terbit" as const,
      publishedAt: now,
      expiresAt,
    };
  },
});

export const requestRevision = mutation({
  args: {
    sessionToken: v.string(),
    listingId: v.id("listings"),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const { user: admin } = await requireRole(ctx, args.sessionToken, ["admin"]);
    const listing = await ctx.db.get("listings", args.listingId);
    if (!listing) {
      throw new ConvexError("Bahan tidak ditemukan.");
    }
    if (!canTransitionListing(listing.status, "perlu_revisi")) {
      throw new ConvexError(`Bahan berstatus ${listing.status} tidak bisa diminta revisi.`);
    }
    const reason = cleanRequiredText(args.reason, "Catatan revisi", 400);
    const now = Date.now();

    await ctx.db.patch("listings", listing._id, {
      status: "perlu_revisi",
      revisionNotes: reason,
      updatedAt: now,
    });

    await ctx.db.insert("adminLogs", {
      adminId: admin._id,
      targetType: "listing",
      targetId: listing._id,
      decision: "minta_revisi",
      reason,
      createdAt: now,
    });

    return { listingId: listing._id, status: "perlu_revisi" as const };
  },
});

export const rejectMaterial = mutation({
  args: {
    sessionToken: v.string(),
    listingId: v.id("listings"),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const { user: admin } = await requireRole(ctx, args.sessionToken, ["admin"]);
    const listing = await ctx.db.get("listings", args.listingId);
    if (!listing) {
      throw new ConvexError("Bahan tidak ditemukan.");
    }
    if (!canTransitionListing(listing.status, "ditolak")) {
      throw new ConvexError(`Bahan berstatus ${listing.status} tidak bisa ditolak.`);
    }
    const reason = cleanRequiredText(args.reason, "Alasan penolakan", 400);
    const now = Date.now();

    const aiFlaggedRisk =
      listing.aiResult !== undefined &&
      (listing.aiResult.bukan_bahan_sisa ||
        listing.aiResult.tanda_bahaya.some((h) => h !== "tidak_ada"));

    await ctx.db.patch("listings", listing._id, {
      status: "ditolak",
      rejectionReason: reason,
      updatedAt: now,
    });

    await ctx.db.insert("adminLogs", {
      adminId: admin._id,
      targetType: "listing",
      targetId: listing._id,
      decision: "tolak",
      reason,
      matchedAiSuggestion: aiFlaggedRisk,
      createdAt: now,
    });

    return { listingId: listing._id, status: "ditolak" as const };
  },
});

export const deactivateMaterial = mutation({
  args: {
    sessionToken: v.string(),
    listingId: v.id("listings"),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const { user: admin } = await requireRole(ctx, args.sessionToken, ["admin"]);
    const listing = await ctx.db.get("listings", args.listingId);
    if (!listing) {
      throw new ConvexError("Bahan tidak ditemukan.");
    }
    const reason = cleanRequiredText(args.reason, "Alasan penarikan", 400);
    const now = Date.now();

    await ctx.db.patch("listings", listing._id, {
      status: "ditarik",
      rejectionReason: reason,
      updatedAt: now,
    });

    await ctx.db.insert("adminLogs", {
      adminId: admin._id,
      targetType: "listing",
      targetId: listing._id,
      decision: "tarik",
      reason,
      createdAt: now,
    });

    return { listingId: listing._id, status: "ditarik" as const };
  },
});

export const listAllMaterials = query({
  args: {
    sessionToken: v.string(),
    status: v.optional(saberListingStatus),
    category: v.optional(saberCategory),
    search: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireRole(ctx, args.sessionToken, ["admin"]);
    const rows = args.status
      ? await ctx.db
          .query("listings")
          .withIndex("by_status", (q) => q.eq("status", args.status!))
          .order("desc")
          .take(100)
      : await ctx.db.query("listings").order("desc").take(100);

    const search = args.search?.trim().toLowerCase();
    return rows.filter((row) => {
      if (args.category && row.category !== args.category) return false;
      if (
        search &&
        !row.title.toLowerCase().includes(search) &&
        !row.city.toLowerCase().includes(search)
      ) {
        return false;
      }
      return true;
    });
  },
});

export const listAllOrders = query({
  args: {
    sessionToken: v.string(),
    status: v.optional(orderStatus),
  },
  handler: async (ctx, args) => {
    await requireRole(ctx, args.sessionToken, ["admin"]);
    const rows = args.status
      ? await ctx.db
          .query("orders")
          .withIndex("by_status", (q) => q.eq("status", args.status!))
          .order("desc")
          .take(100)
      : await ctx.db.query("orders").order("desc").take(100);
    return rows;
  },
});

export const listUsers = query({
  args: {
    sessionToken: v.string(),
    role: v.optional(userRole),
  },
  handler: async (ctx, args) => {
    await requireRole(ctx, args.sessionToken, ["admin"]);
    const rows = args.role
      ? await ctx.db
          .query("users")
          .withIndex("by_role", (q) => q.eq("role", args.role!))
          .order("desc")
          .take(100)
      : await ctx.db.query("users").order("desc").take(100);
    return rows.map(sanitizeUserPublic);
  },
});

export const getUserDetail = query({
  args: {
    sessionToken: v.string(),
    userId: v.id("users"),
  },
  handler: async (ctx, args) => {
    await requireRole(ctx, args.sessionToken, ["admin"]);
    const target = await ctx.db.get("users", args.userId);
    if (!target) return null;
    const sellerProfile =
      target.role === "seller"
        ? await ctx.db
            .query("sellerProfiles")
            .withIndex("by_user", (q) => q.eq("userId", target._id))
            .unique()
        : null;
    return {
      user: sanitizeUserPublic(target),
      sellerProfile,
    };
  },
});

export const updateUserStatus = mutation({
  args: {
    sessionToken: v.string(),
    userId: v.id("users"),
    status: userStatus,
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const { user: admin } = await requireRole(ctx, args.sessionToken, ["admin"]);
    if (admin._id === args.userId) {
      throw new ConvexError("Admin tidak dapat mengubah status akunnya sendiri.");
    }
    const target = await ctx.db.get("users", args.userId);
    if (!target) {
      throw new ConvexError("Pengguna tidak ditemukan.");
    }
    const reason = cleanRequiredText(args.reason, "Alasan", 300);
    const now = Date.now();

    await ctx.db.patch("users", target._id, {
      status: args.status,
      updatedAt: now,
    });

    await ctx.db.insert("adminLogs", {
      adminId: admin._id,
      targetType: "user",
      targetId: target._id,
      decision: args.status === "suspended" ? "tangguhkan_user" : "aktifkan_user",
      reason,
      createdAt: now,
    });

    return { userId: target._id, status: args.status };
  },
});

export const listAuditLogs = query({
  args: {
    sessionToken: v.string(),
    targetId: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireRole(ctx, args.sessionToken, ["admin"]);
    const limit = Math.min(100, Math.max(1, args.limit ?? 50));
    const logs = await ctx.db
      .query("adminLogs")
      .withIndex("by_createdAt")
      .order("desc")
      .take(limit);

    const filtered = args.targetId
      ? logs.filter((l) => l.targetId === args.targetId)
      : logs;

    return await Promise.all(
      filtered.map(async (log) => {
        const admin = await ctx.db.get("users", log.adminId);
        return {
          ...log,
          adminName: admin?.name ?? "Admin SABER",
        };
      }),
    );
  },
});
