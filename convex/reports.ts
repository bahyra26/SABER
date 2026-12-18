import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { reportStatus, reportTargetType } from "./lib/validators";
import { cleanRequiredText, enforceRateLimit, requireAuth, requireRole } from "./lib/security";

export const create = mutation({
  args: {
    sessionToken: v.string(),
    targetType: reportTargetType,
    targetId: v.string(),
    targetLabel: v.optional(v.string()),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx, args.sessionToken);
    if (user.role !== "admin") {
      await enforceRateLimit(ctx, {
        key: `reports:create:user:${user._id}`,
        windowMs: 60 * 60 * 1000,
        maxAttempts: 10,
        message: "Terlalu banyak laporan dalam satu jam. Coba lagi nanti.",
      });
    }
    const targetId = cleanRequiredText(args.targetId, "Target ID", 120);
    const reason = cleanRequiredText(args.reason, "Alasan laporan", 500);

    const existing = await ctx.db
      .query("reports")
      .withIndex("by_reporter_target", (q) =>
        q
          .eq("reporterId", user._id)
          .eq("targetType", args.targetType)
          .eq("targetId", targetId),
      )
      .take(10);
    if (existing.some((r) => r.status === "terbuka")) {
      throw new ConvexError("Anda sudah mengirim laporan aktif untuk target ini.");
    }

    let derivedLabel = "";
    if (args.targetType === "listing") {
      const normalizedId = ctx.db.normalizeId("listings", targetId);
      const listing = normalizedId ? await ctx.db.get("listings", normalizedId) : null;
      if (!listing) {
        throw new ConvexError("Listing yang dilaporkan tidak ditemukan.");
      }
      derivedLabel = listing.title;
    } else if (args.targetType === "user") {
      const normalizedId = ctx.db.normalizeId("users", targetId);
      const targetUser = normalizedId ? await ctx.db.get("users", normalizedId) : null;
      if (!targetUser) {
        throw new ConvexError("Pengguna yang dilaporkan tidak ditemukan.");
      }
      derivedLabel = targetUser.name;
    } else if (args.targetType === "order") {
      const normalizedId = ctx.db.normalizeId("orders", targetId);
      const order = normalizedId ? await ctx.db.get("orders", normalizedId) : null;
      if (
        !order ||
        (order.buyerId !== user._id && order.sellerId !== user._id && user.role !== "admin")
      ) {
        throw new ConvexError("Pesanan yang dilaporkan tidak ditemukan.");
      }
      derivedLabel = `${order.orderCode} - ${order.listingTitleSnapshot}`;
    }

    const reportId = await ctx.db.insert("reports", {
      reporterId: user._id,
      targetType: args.targetType,
      targetId,
      targetLabel: derivedLabel.slice(0, 160),
      reason,
      status: "terbuka",
      createdAt: Date.now(),
    });
    return { reportId, status: "terbuka" as const };
  },
});

export const listAll = query({
  args: {
    sessionToken: v.string(),
    status: v.optional(reportStatus),
  },
  handler: async (ctx, args) => {
    await requireRole(ctx, args.sessionToken, ["admin"]);
    const rows = args.status
      ? await ctx.db
          .query("reports")
          .withIndex("by_status", (q) => q.eq("status", args.status!))
          .order("desc")
          .take(100)
      : await ctx.db.query("reports").order("desc").take(100);

    const reporterIds = Array.from(new Set(rows.map((r) => r.reporterId)));
    const reporters = await Promise.all(
      reporterIds.map((id) => ctx.db.get("users", id)),
    );
    const reporterMap = new Map<Id<"users">, string>();
    for (let i = 0; i < reporterIds.length; i += 1) {
      reporterMap.set(reporterIds[i], reporters[i]?.name ?? "Pengguna SABER");
    }

    return rows.map((row) => ({
      ...row,
      reporterName: reporterMap.get(row.reporterId) ?? "Pengguna SABER",
    }));
  },
});

export const resolve = mutation({
  args: {
    sessionToken: v.string(),
    reportId: v.id("reports"),
    status: v.union(v.literal("selesai"), v.literal("ditolak")),
    resolutionNote: v.string(),
  },
  handler: async (ctx, args) => {
    const { user: admin } = await requireRole(ctx, args.sessionToken, ["admin"]);
    const report = await ctx.db.get("reports", args.reportId);
    if (!report) {
      throw new ConvexError("Laporan tidak ditemukan.");
    }
    if (report.status !== "terbuka") {
      throw new ConvexError("Laporan ini sudah diselesaikan sebelumnya.");
    }
    const note = cleanRequiredText(args.resolutionNote, "Catatan penyelesaian", 400);
    const now = Date.now();

    await ctx.db.patch("reports", report._id, {
      status: args.status,
      resolutionNote: note,
      resolvedBy: admin._id,
      resolvedAt: now,
    });

    await ctx.db.insert("adminLogs", {
      adminId: admin._id,
      targetType: "report",
      targetId: report._id,
      decision: args.status === "selesai" ? "setujui" : "tolak",
      reason: note,
      createdAt: now,
    });

    return { reportId: report._id, status: args.status, resolvedAt: now };
  },
});
