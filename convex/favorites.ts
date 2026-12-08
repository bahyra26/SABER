import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { CATEGORY_RULES, isListingPubliclyActive } from "./lib/rules";
import { requireAuth, resolveSession } from "./lib/security";

const PUBLIC_LISTING_STATUSES = new Set(["terbit", "habis", "kedaluwarsa"]);

export const toggle = mutation({
  args: {
    sessionToken: v.string(),
    listingId: v.id("listings"),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx, args.sessionToken);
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

    const listing = await ctx.db.get("listings", args.listingId);
    if (!listing || listing.status !== "terbit") {
      throw new ConvexError("Bahan tidak ditemukan atau belum tersedia.");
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
    const resolved = await resolveSession(ctx, args.sessionToken);
    if (!resolved) return { favorited: false };

    const existing = await ctx.db
      .query("favorites")
      .withIndex("by_user_listing", (q) =>
        q.eq("userId", resolved.user._id).eq("listingId", args.listingId),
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
      .take(100);

    const now = Date.now();
    return await Promise.all(
      rows.map(async (fav) => {
        const listing = await ctx.db.get("listings", fav.listingId);
        if (!listing || !PUBLIC_LISTING_STATUSES.has(listing.status)) {
          return {
            favoriteId: fav._id,
            listingId: fav.listingId,
            available: false,
            listing: null,
          };
        }
        const available = isListingPubliclyActive(listing, now);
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
