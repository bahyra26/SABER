import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { saberCategory } from "./lib/validators";
import {
  cleanOptionalText,
  cleanRequiredText,
  requireAuth,
  requireRole,
  sanitizeUserPublic,
} from "./lib/security";

export const getMyProfile = query({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx, args.sessionToken);
    const sellerProfile =
      user.role === "seller"
        ? await ctx.db
            .query("sellerProfiles")
            .withIndex("by_user", (q) => q.eq("userId", user._id))
            .unique()
        : null;

    return {
      user: sanitizeUserPublic(user),
      sellerProfile,
    };
  },
});

export const updateBuyerProfile = mutation({
  args: {
    sessionToken: v.string(),
    name: v.optional(v.string()),
    province: v.optional(v.string()),
    city: v.optional(v.string()),
    whatsapp: v.optional(v.string()),
    avatarUrl: v.optional(v.string()),
    buyerType: v.optional(
      v.union(
        v.literal("individu"),
        v.literal("umkm"),
        v.literal("perajin"),
        v.literal("industri"),
        v.literal("komunitas"),
      ),
    ),
    address: v.optional(v.string()),
    businessName: v.optional(v.string()),
    buyerInterests: v.optional(v.array(saberCategory)),
  },
  handler: async (ctx, args) => {
    const { user } = await requireRole(ctx, args.sessionToken, ["buyer", "seller", "admin"]);
    const now = Date.now();
    await ctx.db.patch("users", user._id, {
      name: args.name ? cleanRequiredText(args.name, "Nama", 100) : user.name,
      province:
        args.province !== undefined
          ? cleanRequiredText(args.province, "Provinsi", 80)
          : user.province,
      city:
        args.city !== undefined
          ? cleanRequiredText(args.city, "Kota/Kabupaten", 80)
          : user.city,
      whatsapp:
        args.whatsapp !== undefined
          ? cleanRequiredText(args.whatsapp, "WhatsApp", 30)
          : user.whatsapp,
      avatarUrl:
        args.avatarUrl !== undefined
          ? cleanOptionalText(args.avatarUrl, 500_000)
          : user.avatarUrl,
      buyerType: args.buyerType ?? user.buyerType,
      address:
        args.address !== undefined
          ? cleanOptionalText(args.address, 300)
          : user.address,
      businessName:
        args.businessName !== undefined
          ? cleanOptionalText(args.businessName, 120)
          : user.businessName,
      buyerInterests: args.buyerInterests ?? user.buyerInterests ?? [],
      onboarded: true,
      updatedAt: now,
    });

    const updated = (await ctx.db.get("users", user._id))!;
    return sanitizeUserPublic(updated);
  },
});

export const updateSellerProfile = mutation({
  args: {
    sessionToken: v.string(),
    name: v.optional(v.string()),
    whatsapp: v.optional(v.string()),
    avatarUrl: v.optional(v.string()),
    businessName: v.string(),
    businessType: v.string(),
    picName: v.string(),
    province: v.string(),
    city: v.string(),
    pickupAddress: v.string(),
    operationalHours: v.string(),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user } = await requireRole(ctx, args.sessionToken, ["seller", "admin"]);
    const now = Date.now();
    const province = cleanRequiredText(args.province, "Provinsi", 80);
    const city = cleanRequiredText(args.city, "Kota/Kabupaten", 80);
    const businessName = cleanRequiredText(args.businessName, "Nama usaha", 120);
    const businessType = cleanRequiredText(args.businessType, "Jenis usaha", 80);
    const picName = cleanRequiredText(args.picName, "Nama penanggung jawab", 100);
    const pickupAddress = cleanRequiredText(args.pickupAddress, "Alamat pickup", 240);
    const operationalHours = cleanRequiredText(args.operationalHours, "Jam operasional", 120);
    const description = cleanOptionalText(args.description, 500);

    await ctx.db.patch("users", user._id, {
      name: args.name ? cleanRequiredText(args.name, "Nama", 100) : user.name,
      whatsapp: args.whatsapp
        ? cleanRequiredText(args.whatsapp, "WhatsApp", 30)
        : user.whatsapp,
      avatarUrl:
        args.avatarUrl !== undefined
          ? cleanOptionalText(args.avatarUrl, 500)
          : user.avatarUrl,
      province,
      city,
      onboarded: true,
      updatedAt: now,
    });

    const existing = await ctx.db
      .query("sellerProfiles")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();

    if (existing) {
      await ctx.db.patch("sellerProfiles", existing._id, {
        businessName,
        businessType,
        picName,
        province,
        city,
        pickupAddress,
        operationalHours,
        description,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("sellerProfiles", {
        userId: user._id,
        businessName,
        businessType,
        picName,
        province,
        city,
        pickupAddress,
        operationalHours,
        description,
        verifiedBadge: false,
        createdAt: now,
        updatedAt: now,
      });
    }

    const updatedUser = (await ctx.db.get("users", user._id))!;
    const updatedProfile = await ctx.db
      .query("sellerProfiles")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();

    return {
      user: sanitizeUserPublic(updatedUser),
      sellerProfile: updatedProfile,
    };
  },
});

export const getPublicSeller = query({
  args: {
    sellerId: v.id("users"),
  },
  handler: async (ctx, args) => {
    const user = await ctx.db.get("users", args.sellerId);
    if (!user || user.role !== "seller" || user.status !== "active") {
      return null;
    }

    const profile = await ctx.db
      .query("sellerProfiles")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();

    const now = Date.now();
    const sellerListings = await ctx.db
      .query("listings")
      .withIndex("by_seller", (q) => q.eq("sellerId", user._id))
      .collect();

    const activeListingsCount = sellerListings.filter(
      (l) =>
        l.status === "terbit" &&
        l.stock > 0 &&
        (!l.expiresAt || l.expiresAt > now),
    ).length;

    const completedOrders = (
      await ctx.db
        .query("orders")
        .withIndex("by_seller", (q) => q.eq("sellerId", user._id))
        .collect()
    ).filter((o) => o.status === "selesai").length;

    // Note: pickupAddress and whatsapp are intentionally withheld from public view
    return {
      sellerId: user._id,
      businessName: profile?.businessName ?? user.name,
      businessType: profile?.businessType ?? "UMKM",
      province: profile?.province ?? user.province,
      city: profile?.city ?? user.city,
      operationalHours: profile?.operationalHours ?? "Sesuai konfirmasi penjual",
      description: profile?.description ?? null,
      verifiedBadge: profile?.verifiedBadge ?? false,
      activeListingsCount,
      completedOrdersCount: completedOrders,
      joinedAt: user.createdAt,
    };
  },
});

export const listPublicSellers = query({
  args: {
    province: v.optional(v.string()),
    city: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const profiles = await ctx.db.query("sellerProfiles").collect();
    const provFilter = args.province?.trim().toLowerCase();
    const cityFilter = args.city?.trim().toLowerCase();

    const filtered = profiles.filter((p) => {
      if (provFilter && p.province.toLowerCase() !== provFilter) return false;
      if (cityFilter && !p.city.toLowerCase().includes(cityFilter)) return false;
      return true;
    });

    const results = await Promise.all(
      filtered.map(async (p) => {
        const user = await ctx.db.get("users", p.userId);
        if (!user || user.status !== "active") return null;
        return {
          sellerId: p.userId,
          businessName: p.businessName,
          businessType: p.businessType,
          province: p.province,
          city: p.city,
          verifiedBadge: p.verifiedBadge,
          description: p.description ?? null,
        };
      }),
    );

    return results.filter((item): item is NonNullable<typeof item> => item !== null);
  },
});

export const verifySellerBadge = mutation({
  args: {
    sessionToken: v.string(),
    sellerId: v.id("users"),
    verified: v.boolean(),
  },
  handler: async (ctx, args) => {
    await requireRole(ctx, args.sessionToken, ["admin"]);
    const profile = await ctx.db
      .query("sellerProfiles")
      .withIndex("by_user", (q) => q.eq("userId", args.sellerId))
      .unique();
    if (!profile) {
      throw new ConvexError("Profil penjual tidak ditemukan.");
    }
    await ctx.db.patch("sellerProfiles", profile._id, {
      verifiedBadge: args.verified,
      updatedAt: Date.now(),
    });
    return { ok: true, verifiedBadge: args.verified };
  },
});
