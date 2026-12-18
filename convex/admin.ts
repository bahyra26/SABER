import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { materialReport } from "./materialIntelligence";
import { mutation, query } from "./_generated/server";
import {
  blacklistChecklist,
  orderStatus,
  saberCategory,
  saberListingStatus,
  sellerVerificationStatus,
  userRole,
  userStatus,
} from "./lib/validators";
import {
  CATEGORY_RULES,
  HOUR_MS,
  canTransitionListing,
  evaluateListingSafety,
  isListingPubliclyActive,
  toKilograms,
} from "./lib/rules";
import {
  cleanOptionalText,
  cleanRequiredText,
  requireRole,
  resolveSellerVerificationStatus,
  sanitizeUserPublic,
} from "./lib/security";

export const getDashboard = query({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    await requireRole(ctx, args.sessionToken, ["admin"]);
    const now = Date.now();
    // shortcut: bounded 500-row indexed snapshots per table; upgrade to @convex-dev/aggregate counters once deployment exceeds ~500 rows per bucket
    const [
      pendingQueue,
      publishedListings,
      rejectedListings,
      allListingsSample,
      completedOrders,
      allOrdersSample,
      sellerUsers,
      buyerUsers,
      openReports,
      pendingSellerProfiles,
    ] = await Promise.all([
      ctx.db
        .query("listings")
        .withIndex("by_status", (q) => q.eq("status", "menunggu_verifikasi"))
        .take(500),
      ctx.db
        .query("listings")
        .withIndex("by_status", (q) => q.eq("status", "terbit"))
        .take(500),
      ctx.db
        .query("listings")
        .withIndex("by_status", (q) => q.eq("status", "ditolak"))
        .take(500),
      ctx.db.query("listings").take(500),
      ctx.db
        .query("orders")
        .withIndex("by_status", (q) => q.eq("status", "selesai"))
        .take(500),
      ctx.db.query("orders").take(500),
      ctx.db
        .query("users")
        .withIndex("by_role", (q) => q.eq("role", "seller"))
        .take(500),
      ctx.db
        .query("users")
        .withIndex("by_role", (q) => q.eq("role", "buyer"))
        .take(500),
      ctx.db
        .query("reports")
        .withIndex("by_status", (q) => q.eq("status", "terbuka"))
        .take(200),
      ctx.db
        .query("sellerProfiles")
        .withIndex("by_verificationStatus", (q) =>
          q.eq("verificationStatus", "menunggu_verifikasi"),
        )
        .take(200),
    ]);

    const priorityQueue = pendingQueue.filter((l) => l.safetyDecision !== "lolos_awal");
    const activeListings = publishedListings.filter((l) => isListingPubliclyActive(l, now));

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
        rejectedListings: rejectedListings.length,
        totalListings: allListingsSample.length,
        totalOrders: allOrdersSample.length,
        completedOrders: completedOrders.length,
        totalUsers: sellerUsers.length + buyerUsers.length,
        sellerCount: sellerUsers.length,
        buyerCount: buyerUsers.length,
        activeSellers: sellerUsers.filter((u) => u.status === "active").length,
        openReports: openReports.length,
        pendingSellerApplications: pendingSellerProfiles.length,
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
    const rows = args.category
      ? await ctx.db
          .query("listings")
          .withIndex("by_category_status", (q) =>
            q.eq("category", args.category!).eq("status", "menunggu_verifikasi"),
          )
          .order("asc")
          .take(200)
      : await ctx.db
          .query("listings")
          .withIndex("by_status", (q) => q.eq("status", "menunggu_verifikasi"))
          .order("asc")
          .take(200);

    const filtered = rows.filter((row) => {
      if (args.priorityOnly && row.safetyDecision === "lolos_awal") return false;
      return true;
    });

    // Sort priority review / blocked items first so admin spots risky items immediately
    const weight = { diblokir: 0, tinjau_prioritas: 1, lolos_awal: 2 };
    filtered.sort((a, b) => weight[a.safetyDecision] - weight[b.safetyDecision]);

    const sellerIds = Array.from(new Set(filtered.map((r) => r.sellerId)));
    const [sellers, profiles] = await Promise.all([
      Promise.all(sellerIds.map((id) => ctx.db.get("users", id))),
      Promise.all(
        sellerIds.map((id) =>
          ctx.db
            .query("sellerProfiles")
            .withIndex("by_user", (q) => q.eq("userId", id))
            .unique(),
        ),
      ),
    ]);
    const sellerMap = new Map<Id<"users">, Doc<"users"> | null>();
    const profileMap = new Map<Id<"users">, Doc<"sellerProfiles"> | null>();
    sellerIds.forEach((id, idx) => {
      sellerMap.set(id, sellers[idx]);
      profileMap.set(id, profiles[idx]);
    });

    return await Promise.all(
      filtered.map(async (row) => {
        const seller = sellerMap.get(row.sellerId) ?? null;
        const profile = profileMap.get(row.sellerId) ?? null;
        const photoUrl = row.photoIds[0]
          ? await ctx.storage.getUrl(row.photoIds[0])
          : (row.photoUrls?.[0] ?? null);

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

export const saveReviewNotes = mutation({
  args: {
    sessionToken: v.string(),
    listingId: v.id("listings"),
    blacklistChecklist: v.optional(blacklistChecklist),
    reviewNotes: v.optional(v.string()),
    reviewerObservation: v.optional(materialReport),
  },
  handler: async (ctx, args) => {
    const { user: admin } = await requireRole(ctx, args.sessionToken, ["admin"]);
    const listing = await ctx.db.get("listings", args.listingId);
    if (!listing) {
      throw new ConvexError("Bahan tidak ditemukan.");
    }
    const now = Date.now();
    const effectiveChecklist = args.blacklistChecklist ?? listing.blacklistChecklist;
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

    const autoWithdraw = safety.decision === "diblokir" && listing.status === "terbit";
    const cleanedReviewNotes =
      args.reviewNotes !== undefined
        ? cleanOptionalText(args.reviewNotes, 500)
        : listing.reviewNotes;
    const withdrawReason =
      cleanedReviewNotes ||
      `Ditarik otomatis karena evaluasi keselamatan berstatus diblokir: ${safety.reasons.join(" ")}`.slice(
        0,
        400,
      );

    await ctx.db.patch("listings", listing._id, {
      blacklistChecklist: effectiveChecklist,
      reviewNotes: cleanedReviewNotes,
      reviewerObservation:
        args.reviewerObservation !== undefined
          ? args.reviewerObservation
          : listing.reviewerObservation,
      safetyDecision: safety.decision,
      flags: safety.flags,
      ...(autoWithdraw
        ? {
            status: "ditarik" as const,
            rejectionReason: withdrawReason,
          }
        : {}),
      updatedAt: now,
    });

    if (autoWithdraw) {
      await ctx.db.insert("adminLogs", {
        adminId: admin._id,
        targetType: "listing",
        targetId: listing._id,
        decision: "tarik",
        reason: withdrawReason,
        createdAt: now,
      });
    }

    return {
      listingId: listing._id,
      safety,
      autoWithdrawn: autoWithdraw,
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
    if (listing.status !== "menunggu_verifikasi") {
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

    if (ctx.scheduler) {
      await ctx.scheduler.runAt(
        expiresAt,
        internal.maintenance.expireSingleListing,
        { listingId: listing._id },
      );
    }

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
    if (!canTransitionListing(listing.status, "ditarik")) {
      throw new ConvexError(`Bahan berstatus ${listing.status} tidak dapat ditarik.`);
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
    const rows =
      args.category && args.status
        ? await ctx.db
            .query("listings")
            .withIndex("by_category_status", (q) =>
              q.eq("category", args.category!).eq("status", args.status!),
            )
            .order("desc")
            .take(100)
        : args.status
          ? await ctx.db
              .query("listings")
              .withIndex("by_status", (q) => q.eq("status", args.status!))
              .order("desc")
              .take(100)
          : await ctx.db.query("listings").order("desc").take(100);

    const search = args.search?.trim().toLowerCase();
    const filtered = rows.filter((row) => {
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

    const sellerIds = Array.from(new Set(filtered.map((r) => r.sellerId)));
    const [sellers, profiles] = await Promise.all([
      Promise.all(sellerIds.map((id) => ctx.db.get("users", id))),
      Promise.all(
        sellerIds.map((id) =>
          ctx.db
            .query("sellerProfiles")
            .withIndex("by_user", (q) => q.eq("userId", id))
            .unique(),
        ),
      ),
    ]);
    const sellerNameMap = new Map<Id<"users">, { businessName: string; operationalHours?: string; city: string }>();
    sellerIds.forEach((id, idx) => {
      sellerNameMap.set(id, {
        businessName: profiles[idx]?.businessName ?? sellers[idx]?.name ?? "UMKM SABER",
        operationalHours: profiles[idx]?.operationalHours,
        city: profiles[idx]?.city ?? sellers[idx]?.city ?? "",
      });
    });

    return await Promise.all(
      filtered.map(async (row) => {
        const storageUrls = (
          await Promise.all(row.photoIds.slice(0, 1).map((id) => ctx.storage.getUrl(id)))
        ).filter((u): u is string => Boolean(u));
        const resolvedPhotoUrls = [...storageUrls, ...(row.photoUrls ?? [])];
        const sellerInfo = sellerNameMap.get(row.sellerId);
        return {
          ...row,
          resolvedPhotoUrls,
          seller: {
            sellerId: row.sellerId,
            businessName: sellerInfo?.businessName ?? "UMKM SABER",
            operationalHours: sellerInfo?.operationalHours,
            city: sellerInfo?.city || row.city,
          },
        };
      }),
    );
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

    const userIds = Array.from(new Set(rows.flatMap((o) => [o.buyerId, o.sellerId])));
    const sellerIds = Array.from(new Set(rows.map((o) => o.sellerId)));
    const [users, profiles] = await Promise.all([
      Promise.all(userIds.map((id) => ctx.db.get("users", id))),
      Promise.all(
        sellerIds.map((id) =>
          ctx.db
            .query("sellerProfiles")
            .withIndex("by_user", (q) => q.eq("userId", id))
            .unique(),
        ),
      ),
    ]);
    const userMap = new Map<Id<"users">, Doc<"users"> | null>();
    userIds.forEach((id, idx) => userMap.set(id, users[idx]));
    const profileMap = new Map<Id<"users">, Doc<"sellerProfiles"> | null>();
    sellerIds.forEach((id, idx) => profileMap.set(id, profiles[idx]));

    return rows.map((order) => {
      const buyer = userMap.get(order.buyerId);
      const seller = userMap.get(order.sellerId);
      const profile = profileMap.get(order.sellerId);
      return {
        ...order,
        buyerInfo: {
          name: buyer?.name ?? "Pembeli SABER",
          city: order.buyerCity,
          province: order.buyerProvince,
          whatsapp: buyer?.whatsapp ?? null,
        },
        sellerInfo: {
          businessName: profile?.businessName ?? seller?.name ?? "UMKM SABER",
          city: order.sellerCitySnapshot,
          province: order.sellerProvinceSnapshot,
          operationalHours: profile?.operationalHours ?? "Sesuai konfirmasi penjual",
          pickupAddress: profile?.pickupAddress ?? null,
          whatsapp: seller?.whatsapp ?? null,
        },
      };
    });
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

    if (args.status === "suspended") {
      // Immediately revoke active sessions of the suspended user
      const userSessions = await ctx.db
        .query("sessions")
        .withIndex("by_user", (q) => q.eq("userId", target._id))
        .order("desc")
        .take(100);
      for (const s of userSessions) {
        if (!s.revokedAt) {
          await ctx.db.patch("sessions", s._id, { revokedAt: now });
        }
      }

      // Immediately withdraw active/pending listings of a suspended seller
      const sellerListings = await ctx.db
        .query("listings")
        .withIndex("by_seller", (q) => q.eq("sellerId", target._id))
        .take(200);
      for (const item of sellerListings) {
        if (item.status === "terbit" || item.status === "menunggu_verifikasi") {
          await ctx.db.patch("listings", item._id, {
            status: "ditarik",
            rejectionReason: `Ditarik otomatis karena akun penjual ditangguhkan: ${reason}`,
            updatedAt: now,
          });
        }
      }
    }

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

    let logs: Doc<"adminLogs">[];
    if (args.targetId) {
      const targetId = args.targetId;
      const [listingLogs, userLogs, reportLogs] = await Promise.all([
        ctx.db
          .query("adminLogs")
          .withIndex("by_target", (q) => q.eq("targetType", "listing").eq("targetId", targetId))
          .order("desc")
          .take(limit),
        ctx.db
          .query("adminLogs")
          .withIndex("by_target", (q) => q.eq("targetType", "user").eq("targetId", targetId))
          .order("desc")
          .take(limit),
        ctx.db
          .query("adminLogs")
          .withIndex("by_target", (q) => q.eq("targetType", "report").eq("targetId", targetId))
          .order("desc")
          .take(limit),
      ]);
      logs = [...listingLogs, ...userLogs, ...reportLogs]
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, limit);
    } else {
      logs = await ctx.db
        .query("adminLogs")
        .withIndex("by_createdAt")
        .order("desc")
        .take(limit);
    }

    const adminIds = Array.from(new Set(logs.map((l) => l.adminId)));
    const admins = await Promise.all(adminIds.map((id) => ctx.db.get("users", id)));
    const adminMap = new Map<Id<"users">, string>();
    adminIds.forEach((id, idx) => adminMap.set(id, admins[idx]?.name ?? "Admin SABER"));

    return logs.map((log) => ({
      ...log,
      adminName: adminMap.get(log.adminId) ?? "Admin SABER",
    }));
  },
});

export const listSellerApplications = query({
  args: {
    sessionToken: v.string(),
    status: v.optional(sellerVerificationStatus),
  },
  handler: async (ctx, args) => {
    await requireRole(ctx, args.sessionToken, ["admin"]);
    const profiles = args.status
      ? await ctx.db
          .query("sellerProfiles")
          .withIndex("by_verificationStatus", (q) =>
            q.eq("verificationStatus", args.status!),
          )
          .order("desc")
          .take(150)
      : await ctx.db.query("sellerProfiles").order("desc").take(150);

    const users = await Promise.all(
      profiles.map((p) => ctx.db.get("users", p.userId)),
    );

    const rows = profiles
      .map((profile, idx) => {
        const user = users[idx];
        if (!user) return null;
        const effectiveStatus = resolveSellerVerificationStatus(profile);
        if (args.status && effectiveStatus !== args.status) return null;
        return {
          profileId: profile._id,
          userId: user._id,
          user: sanitizeUserPublic(user),
          businessName: profile.businessName,
          businessType: profile.businessType,
          picName: profile.picName,
          province: profile.province,
          city: profile.city,
          pickupAddress: profile.pickupAddress,
          operationalHours: profile.operationalHours,
          description: profile.description ?? "",
          verifiedBadge: profile.verifiedBadge,
          verificationStatus:
            effectiveStatus === "none" ? ("menunggu_verifikasi" as const) : effectiveStatus,
          verificationNote: profile.verificationNote ?? null,
          reviewedAt: profile.reviewedAt ?? null,
          submittedAt: profile.updatedAt,
          createdAt: profile.createdAt,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    return rows.sort((a, b) => {
      const aPending = a.verificationStatus === "menunggu_verifikasi" ? 0 : 1;
      const bPending = b.verificationStatus === "menunggu_verifikasi" ? 0 : 1;
      if (aPending !== bPending) return aPending - bPending;
      return b.submittedAt - a.submittedAt;
    });
  },
});

export const approveSellerApplication = mutation({
  args: {
    sessionToken: v.string(),
    userId: v.id("users"),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user: admin } = await requireRole(ctx, args.sessionToken, ["admin"]);
    const target = await ctx.db.get("users", args.userId);
    if (!target) {
      throw new ConvexError("Pengguna pendaftar penjual tidak ditemukan.");
    }
    if (target.role === "admin") {
      throw new ConvexError("Akun admin tidak dapat diubah menjadi penjual.");
    }
    if (target.status !== "active") {
      throw new ConvexError("Akun yang ditangguhkan tidak dapat disetujui sebagai penjual.");
    }

    const profile = await ctx.db
      .query("sellerProfiles")
      .withIndex("by_user", (q) => q.eq("userId", target._id))
      .unique();
    if (!profile) {
      throw new ConvexError("Pengguna ini belum mengajukan profil toko UMKM.");
    }

    const now = Date.now();
    const note =
      cleanOptionalText(args.reason, 400) ??
      "Profil UMKM dan kelengkapan data penjual telah ditinjau dan disetujui admin.";

    await ctx.db.patch("sellerProfiles", profile._id, {
      verifiedBadge: true,
      verificationStatus: "disetujui",
      verificationNote: note,
      reviewedBy: admin._id,
      reviewedAt: now,
      updatedAt: now,
    });
    await ctx.db.patch("users", target._id, {
      role: "seller",
      updatedAt: now,
    });
    await ctx.db.insert("adminLogs", {
      adminId: admin._id,
      targetType: "user",
      targetId: target._id,
      decision: "setujui_seller",
      reason: note,
      createdAt: now,
    });

    return {
      userId: target._id,
      verificationStatus: "disetujui" as const,
      role: "seller" as const,
    };
  },
});

export const rejectSellerApplication = mutation({
  args: {
    sessionToken: v.string(),
    userId: v.id("users"),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const { user: admin } = await requireRole(ctx, args.sessionToken, ["admin"]);
    const reason = cleanRequiredText(args.reason, "Alasan penolakan pengajuan penjual", 400);
    if (reason.length < 5) {
      throw new ConvexError("Tuliskan alasan penolakan minimal 5 karakter.");
    }

    const target = await ctx.db.get("users", args.userId);
    if (!target) {
      throw new ConvexError("Pengguna pendaftar penjual tidak ditemukan.");
    }
    if (target.role === "admin") {
      throw new ConvexError("Akun admin tidak dapat diproses di antrean penjual.");
    }

    const profile = await ctx.db
      .query("sellerProfiles")
      .withIndex("by_user", (q) => q.eq("userId", target._id))
      .unique();
    if (!profile) {
      throw new ConvexError("Pengguna ini belum memiliki pengajuan profil penjual.");
    }

    const now = Date.now();
    await ctx.db.patch("sellerProfiles", profile._id, {
      verifiedBadge: false,
      verificationStatus: "ditolak",
      verificationNote: reason,
      reviewedBy: admin._id,
      reviewedAt: now,
      updatedAt: now,
    });
    if (target.role === "seller") {
      await ctx.db.patch("users", target._id, {
        role: "buyer",
        updatedAt: now,
      });
    }
    await ctx.db.insert("adminLogs", {
      adminId: admin._id,
      targetType: "user",
      targetId: target._id,
      decision: "tolak_seller",
      reason,
      createdAt: now,
    });

    return {
      userId: target._id,
      verificationStatus: "ditolak" as const,
      role: "buyer" as const,
    };
  },
});

export const refreshOrganicListingsTtl = mutation({
  args: {
    sessionToken: v.string(),
    ttlHours: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { user: admin } = await requireRole(ctx, args.sessionToken, ["admin"]);
    const now = Date.now();
    const ttlHours =
      args.ttlHours !== undefined &&
      CATEGORY_RULES.organik.ttlHourOptions.includes(args.ttlHours)
        ? args.ttlHours
        : CATEGORY_RULES.organik.defaultTtlHours;
    const ttlMs = ttlHours * HOUR_MS;

    const [activeOrganic, expiredOrganic] = await Promise.all([
      ctx.db
        .query("listings")
        .withIndex("by_category_status", (q) =>
          q.eq("category", "organik").eq("status", "terbit"),
        )
        .take(500),
      ctx.db
        .query("listings")
        .withIndex("by_category_status", (q) =>
          q.eq("category", "organik").eq("status", "kedaluwarsa"),
        )
        .take(500),
    ]);

    let refreshedCount = 0;
    let revivedCount = 0;
    for (const listing of [...activeOrganic, ...expiredOrganic]) {
      if (listing.safetyDecision === "diblokir" || listing.stock <= 0) {
        continue;
      }
      const wasExpired = listing.status === "kedaluwarsa";
      await ctx.db.patch("listings", listing._id, {
        status: "terbit",
        ttlHours,
        generatedAt: now,
        expiresAt: now + ttlMs,
        publishedAt: listing.publishedAt ?? now,
        updatedAt: now,
      });
      await ctx.scheduler.runAfter(ttlMs, internal.maintenance.expireSingleListing, {
        listingId: listing._id,
      });
      refreshedCount += 1;
      if (wasExpired) revivedCount += 1;
    }

    await ctx.db.insert("adminLogs", {
      adminId: admin._id,
      targetType: "listing",
      targetId: "organik:batch-refresh",
      decision: "setujui",
      reason: `Refresh TTL ${ttlHours} jam untuk ${refreshedCount} listing organik (${revivedCount} diaktifkan kembali).`,
      createdAt: now,
    });

    return {
      refreshedCount,
      revivedCount,
      ttlHours,
      refreshedAt: now,
      nextExpiresAt: now + ttlMs,
    };
  },
});
