import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { cleanRequiredText, enforceRateLimit, requireAuth } from "./lib/security";

export const listByListing = query({
  args: {
    listingId: v.id("listings"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const limit = Math.min(50, Math.max(1, args.limit ?? 20));
    const rows = await ctx.db
      .query("reviews")
      .withIndex("by_listing", (q) => q.eq("listingId", args.listingId))
      .order("desc")
      .take(200);

    const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let sum = 0;
    for (const row of rows) {
      const clamped = Math.min(5, Math.max(1, Math.round(row.rating))) as 1 | 2 | 3 | 4 | 5;
      distribution[clamped] += 1;
      sum += clamped;
    }

    const reviewCount = rows.length;
    const averageRating =
      reviewCount > 0 ? Number((sum / reviewCount).toFixed(1)) : null;

    return {
      listingId: args.listingId,
      averageRating,
      reviewCount,
      distribution,
      items: rows.slice(0, limit).map((row) => ({
        _id: row._id,
        orderId: row.orderId,
        listingId: row.listingId,
        sellerId: row.sellerId,
        buyerName: row.buyerNameSnapshot,
        rating: row.rating,
        comment: row.comment,
        verifiedPurchase: true,
        createdAt: row.createdAt,
      })),
    };
  },
});

export const getOrderReview = query({
  args: {
    sessionToken: v.string(),
    orderId: v.id("orders"),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx, args.sessionToken);
    const order = await ctx.db.get("orders", args.orderId);
    if (!order) return null;
    if (
      order.buyerId !== user._id &&
      order.sellerId !== user._id &&
      user.role !== "admin"
    ) {
      throw new ConvexError("Anda tidak memiliki akses ke ulasan pesanan ini.");
    }

    const existing = await ctx.db
      .query("reviews")
      .withIndex("by_order", (q) => q.eq("orderId", args.orderId))
      .unique();

    if (!existing) return null;
    return {
      _id: existing._id,
      orderId: existing.orderId,
      listingId: existing.listingId,
      sellerId: existing.sellerId,
      buyerName: existing.buyerNameSnapshot,
      rating: existing.rating,
      comment: existing.comment,
      verifiedPurchase: true,
      createdAt: existing.createdAt,
    };
  },
});

export const createReview = mutation({
  args: {
    sessionToken: v.string(),
    orderId: v.id("orders"),
    rating: v.number(),
    comment: v.string(),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx, args.sessionToken);
    if (user.role !== "admin") {
      await enforceRateLimit(ctx, {
        key: `reviews:create:user:${user._id}`,
        windowMs: 60 * 60 * 1000,
        maxAttempts: 10,
        message: "Terlalu banyak ulasan dalam satu jam. Coba lagi nanti.",
      });
    }
    const order = await ctx.db.get("orders", args.orderId);
    if (!order || order.buyerId !== user._id) {
      throw new ConvexError("Pesanan tidak ditemukan atau bukan milik Anda.");
    }
    if (order.status !== "selesai") {
      throw new ConvexError(
        "Ulasan hanya dapat dikirim setelah pesanan berstatus selesai.",
      );
    }
    if (!Number.isInteger(args.rating) || args.rating < 1 || args.rating > 5) {
      throw new ConvexError("Rating harus berupa angka bulat antara 1 sampai 5.");
    }
    const comment = cleanRequiredText(args.comment, "Ulasan", 1000);
    if (comment.length < 3) {
      throw new ConvexError("Tulis ulasan minimal 3 karakter.");
    }

    const existing = await ctx.db
      .query("reviews")
      .withIndex("by_order", (q) => q.eq("orderId", args.orderId))
      .unique();
    if (existing) {
      throw new ConvexError("Pesanan ini sudah pernah Anda ulas.");
    }

    const now = Date.now();
    const reviewId = await ctx.db.insert("reviews", {
      orderId: order._id,
      listingId: order.listingId,
      sellerId: order.sellerId,
      buyerId: user._id,
      buyerNameSnapshot: user.name,
      rating: args.rating,
      comment,
      createdAt: now,
      updatedAt: now,
    });

    return {
      _id: reviewId,
      orderId: order._id,
      listingId: order.listingId,
      sellerId: order.sellerId,
      buyerName: user.name,
      rating: args.rating,
      comment,
      verifiedPurchase: true,
      createdAt: now,
    };
  },
});
