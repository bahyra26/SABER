import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { CATEGORY_RULES } from "./lib/rules";
import { requireAuth } from "./lib/security";

export const toggle = mutation({
  args: {
    sessionToken: v.string(),
    listingId: v.id("listings"),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx, args.sessionToken);
    const listing = await ctx.db.get("listings", args.listingId);
    if (!listing) {
      throw new ConvexError("Bahan tidak ditemukan.");
    }

    const existing = await ctx.db
      .query("favorites")
      .withIndex("by_user_listing", (q) =>
        q.eq("userId", user._id).eq("listingId", args.listingId),
      )
      .unique();

    if (existing) {
      await ctx.db.delete("favorites", existing._id);
      return { favorited: false };
    }

    await ctx.db.insert("favorites", {
      userId: user._id,
      listingId: args.listingId,
      createdAt: Date.now(),
    });
    return { favorited: true };
  },
});

export const isFavorited = query({
  args: {
    sessionToken: v.optional(v.string()),
    listingId: v.id("listings"),
  },
  handler: async (ctx, args) => {
    if (!args.sessionToken) return { favorited: false };
    const { user } = await requireAuth(ctx, args.sessionToken).catch(() => ({
      user: null,
    }));
    if (!user) return { favorited: false };

    const existing = await ctx.db
      .query("favorites")
      .withIndex("by_user_listing", (q) =>
        q.eq("userId", user._id).eq("listingId", args.listingId),
      )
      .unique();
    return { favorited: Boolean(existing) };
  },
});

export const listMine = query({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx, args.sessionToken);
    const rows = await ctx.db
      .query("favorites")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .order("desc")
      .collect();

    const now = Date.now();
    return await Promise.all(
      rows.map(async (fav) => {
        const listing = await ctx.db.get("listings", fav.listingId);
        if (!listing) {
          return {
            favoriteId: fav._id,
            listingId: fav.listingId,
            available: false,
            listing: null,
          };
        }
        const available =
          listing.status === "terbit" &&
          listing.stock > 0 &&
          (!listing.expiresAt || listing.expiresAt > now);
        const photoUrl = listing.photoIds[0]
          ? await ctx.storage.getUrl(listing.photoIds[0])
          : listing.photoUrls?.[0] ?? null;

        return {
          favoriteId: fav._id,
          listingId: fav.listingId,
          available,
          listing: {
            _id: listing._id,
            title: listing.title,
            category: listing.category,
            categoryLabel: CATEGORY_RULES[listing.category].label,
            pricePerUnit: listing.pricePerUnit,
            unit: listing.unit,
            stock: listing.stock,
            city: listing.city,
            province: listing.province,
            expiresAt: listing.expiresAt ?? null,
            status: listing.status,
            photoUrl,
          },
        };
      }),
    );
  },
});
