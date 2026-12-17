import { ConvexError, v } from "convex/values";
import { mutation } from "./_generated/server";
import { HOUR_MS } from "./lib/rules";
import {
  requireAuth,
  requireVerifiedEmail,
  validateStoredPhotoIds,
} from "./lib/security";

const MAX_UPLOADS_PER_HOUR = 30;

export const generateUploadUrl = mutation({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx, args.sessionToken);
    requireVerifiedEmail(user);
    if (user.role !== "admin") {
      const windowStart = Math.floor(Date.now() / HOUR_MS) * HOUR_MS + 1; // offset +1ms to separate upload quota from AI quota
      const existing = await ctx.db
        .query("aiUsage")
        .withIndex("by_user_window", (q) =>
          q.eq("userId", user._id).eq("windowStart", windowStart),
        )
        .unique();
      const count = existing?.count ?? 0;
      if (count >= MAX_UPLOADS_PER_HOUR) {
        throw new ConvexError(
          `Batas unggah foto (${MAX_UPLOADS_PER_HOUR}x/jam) tercapai. Coba lagi sebentar.`,
        );
      }
      if (existing) {
        await ctx.db.patch("aiUsage", existing._id, { count: count + 1 });
      } else {
        await ctx.db.insert("aiUsage", {
          userId: user._id,
          windowStart,
          count: 1,
        });
      }
    }
    const uploadUrl = await ctx.storage.generateUploadUrl();
    return { uploadUrl };
  },
});

export const confirmUpload = mutation({
  args: {
    sessionToken: v.string(),
    storageId: v.id("_storage"),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx, args.sessionToken);
    requireVerifiedEmail(user);
    await validateStoredPhotoIds(ctx, [args.storageId], user._id, user.role);
    const url = await ctx.storage.getUrl(args.storageId);
    return { storageId: args.storageId, url };
  },
});
