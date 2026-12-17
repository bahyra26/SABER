import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { CATEGORY_RULES, isListingPubliclyActive } from "./lib/rules";
import { requireAuth } from "./lib/security";

const MAX_CART_DISTINCT_ITEMS = 50;

export const listMine = query({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx, args.sessionToken);
    const rows = await ctx.db
      .query("cartItems")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .order("desc")
      .take(MAX_CART_DISTINCT_ITEMS);

    if (rows.length === 0) return [];

    const now = Date.now();
    const listings = await Promise.all(
      rows.map((row) => ctx.db.get("listings", row.listingId)),
    );

    const sellerIds = Array.from(
      new Set(
        listings
          .filter((l): l is Doc<"listings"> => l !== null)
          .map((l) => l.sellerId),
      ),
    );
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
    sellerIds.forEach((id, i) => sellerMap.set(id, sellers[i]));
    const profileMap = new Map<Id<"users">, Doc<"sellerProfiles"> | null>();
    sellerIds.forEach((id, i) => profileMap.set(id, profiles[i]));

    const hydrated = await Promise.all(
      rows.map(async (row, idx) => {
        const listing = listings[idx];
        if (!listing) return null;
        if (!["terbit", "habis", "kedaluwarsa"].includes(listing.status)) return null;

        const photoUrl = listing.photoIds[0]
          ? await ctx.storage.getUrl(listing.photoIds[0])
          : listing.photoUrls?.[0] ?? null;
        const seller = sellerMap.get(listing.sellerId);
        const profile = profileMap.get(listing.sellerId);

        return {
          _id: row._id,
          listingId: listing._id,
          quantity: row.quantity,
          sellerId: listing.sellerId,
          sellerName: profile?.businessName ?? seller?.name ?? "UMKM SABER",
          title: listing.title,
          category: listing.category,
          categoryLabel: CATEGORY_RULES[listing.category].label,
          photoUrl,
          unit: listing.unit,
          pricePerUnit: listing.pricePerUnit,
          minOrder: listing.minOrder,
          stock: listing.stock,
          city: listing.city,
          province: listing.province,
          status: listing.status,
          expiresAt: listing.expiresAt ?? null,
          purchasable: isListingPubliclyActive(listing, now),
        };
      }),
    );

    return hydrated.filter((item): item is NonNullable<typeof item> => item !== null);
  },
});

export const addItem = mutation({
  args: {
    sessionToken: v.string(),
    listingId: v.id("listings"),
    quantity: v.number(),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx, args.sessionToken);
    if (!Number.isFinite(args.quantity) || args.quantity <= 0) {
      throw new ConvexError("Jumlah pembelian tidak valid.");
    }

    const listing = await ctx.db.get("listings", args.listingId);
    if (!listing) {
      throw new ConvexError("Material tidak ditemukan.");
    }
    if (listing.sellerId === user._id) {
      throw new ConvexError("Anda tidak dapat membeli bahan milik sendiri.");
    }
    if (!isListingPubliclyActive(listing, Date.now())) {
      throw new ConvexError("Material sudah habis atau masa tayangnya berakhir.");
    }

    const existing = await ctx.db
      .query("cartItems")
      .withIndex("by_user_listing", (q) =>
        q.eq("userId", user._id).eq("listingId", args.listingId),
      )
      .unique();

    const nextQty = (existing?.quantity ?? 0) + args.quantity;
    if (nextQty < listing.minOrder) {
      throw new ConvexError(
        `Minimum pembelian untuk bahan ini adalah ${listing.minOrder} ${listing.unit}.`,
      );
    }
    if (nextQty > listing.stock) {
      throw new ConvexError(`Stok tersedia hanya ${listing.stock} ${listing.unit}.`);
    }

    const now = Date.now();
    if (existing) {
      await ctx.db.patch("cartItems", existing._id, {
        quantity: nextQty,
        updatedAt: now,
      });
      return { cartItemId: existing._id, quantity: nextQty };
    }

    const currentItems = await ctx.db
      .query("cartItems")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .take(MAX_CART_DISTINCT_ITEMS);
    if (currentItems.length >= MAX_CART_DISTINCT_ITEMS) {
      throw new ConvexError("Keranjang sudah penuh (maksimal 50 jenis bahan).");
    }

    const cartItemId = await ctx.db.insert("cartItems", {
      userId: user._id,
      listingId: args.listingId,
      quantity: nextQty,
      createdAt: now,
      updatedAt: now,
    });
    return { cartItemId, quantity: nextQty };
  },
});

export const updateQuantity = mutation({
  args: {
    sessionToken: v.string(),
    cartItemId: v.id("cartItems"),
    quantity: v.number(),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx, args.sessionToken);
    const row = await ctx.db.get("cartItems", args.cartItemId);
    if (!row || row.userId !== user._id) {
      throw new ConvexError("Item keranjang tidak ditemukan.");
    }

    if (!Number.isFinite(args.quantity) || args.quantity <= 0) {
      await ctx.db.delete("cartItems", row._id);
      return { removed: true };
    }

    const listing = await ctx.db.get("listings", row.listingId);
    if (listing && args.quantity > listing.stock) {
      throw new ConvexError(`Stok tersedia hanya ${listing.stock} ${listing.unit}.`);
    }

    await ctx.db.patch("cartItems", row._id, {
      quantity: args.quantity,
      updatedAt: Date.now(),
    });
    return { removed: false, quantity: args.quantity };
  },
});

export const removeItem = mutation({
  args: {
    sessionToken: v.string(),
    cartItemId: v.id("cartItems"),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx, args.sessionToken);
    const row = await ctx.db.get("cartItems", args.cartItemId);
    if (!row || row.userId !== user._id) {
      return { removed: false };
    }
    await ctx.db.delete("cartItems", row._id);
    return { removed: true };
  },
});

export const removeByListing = mutation({
  args: {
    sessionToken: v.string(),
    listingId: v.id("listings"),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx, args.sessionToken);
    const existing = await ctx.db
      .query("cartItems")
      .withIndex("by_user_listing", (q) =>
        q.eq("userId", user._id).eq("listingId", args.listingId),
      )
      .unique();
    if (existing) {
      await ctx.db.delete("cartItems", existing._id);
      return { removed: true };
    }
    return { removed: false };
  },
});
