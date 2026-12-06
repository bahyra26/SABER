import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { reportStatus, reportTargetType } from "./lib/validators";
import { cleanRequiredText, requireAuth, requireRole } from "./lib/security";

export const create = mutation({
  args: {
    sessionToken: v.string(),
    targetType: reportTargetType,
    targetId: v.string(),
    targetLabel: v.string(),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx, args.sessionToken);
    const reportId = await ctx.db.insert("reports", {
      reporterId: user._id,
      targetType: args.targetType,
      targetId: cleanRequiredText(args.targetId, "Target ID", 120),
      targetLabel: cleanRequiredText(args.targetLabel, "Label target", 160),
      reason: cleanRequiredText(args.reason, "Alasan laporan", 500),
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

    return await Promise.all(
      rows.map(async (row) => {
        const reporter = await ctx.db.get("users", row.reporterId);
        return {
          ...row,
          reporterName: reporter?.name ?? "Pengguna SABER",
        };
      }),
    );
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
    const note = cleanRequiredText(args.resolutionNote, "Catatan penyelesaian", 400);
    const now = Date.now();

    await ctx.db.patch("reports", report._id, {
      status: args.status,
      resolutionNote: note,
      resolvedBy: admin._id,
      resolvedAt: now,
    });

    return { reportId: report._id, status: args.status, resolvedAt: now };
  },
});
