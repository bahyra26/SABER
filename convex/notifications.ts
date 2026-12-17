import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { cleanRequiredText, requireAuth } from "./lib/security";

export const listReadKeys = query({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx, args.sessionToken);
    const rows = await ctx.db
      .query("notificationReads")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .order("desc")
      .take(200);
    return rows.map((row) => row.notifKey);
  },
});

export const markRead = mutation({
  args: {
    sessionToken: v.string(),
    notifKey: v.string(),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx, args.sessionToken);
    const key = cleanRequiredText(args.notifKey, "ID notifikasi", 140);
    const existing = await ctx.db
      .query("notificationReads")
      .withIndex("by_user_key", (q) => q.eq("userId", user._id).eq("notifKey", key))
      .unique();
    if (!existing) {
      await ctx.db.insert("notificationReads", {
        userId: user._id,
        notifKey: key,
        readAt: Date.now(),
      });
    }
    return { ok: true };
  },
});

export const markAllRead = mutation({
  args: {
    sessionToken: v.string(),
    notifKeys: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx, args.sessionToken);
    const now = Date.now();
    const uniqueKeys = Array.from(new Set(args.notifKeys.map((k) => k.trim()).filter(Boolean))).slice(
      0,
      50,
    );
    for (const rawKey of uniqueKeys) {
      const key = rawKey.slice(0, 140);
      const existing = await ctx.db
        .query("notificationReads")
        .withIndex("by_user_key", (q) => q.eq("userId", user._id).eq("notifKey", key))
        .unique();
      if (!existing) {
        await ctx.db.insert("notificationReads", {
          userId: user._id,
          notifKey: key,
          readAt: now,
        });
      }
    }
    return { ok: true, count: uniqueKeys.length };
  },
});
