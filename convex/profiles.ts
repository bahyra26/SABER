import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { saberCategory } from "./lib/validators";
import { resolveCityCoordinates, validateOptionalCoordinates } from "./lib/geo";
import { isListingPubliclyActive } from "./lib/rules";
import {
  cleanOptionalText,
  cleanRequiredText,
  requireAuth,
  requireVerifiedSeller,
  sanitizeAvatarUrl,
  sanitizeUserPublic,
} from "./lib/security";

export const updateBuyerProfile = mutation({
  args: {
    sessionToken: v.string(),
    name: v.optional(v.string()),
    province: v.optional(v.string()),
    city: v.optional(v.string()),
    district: v.optional(v.string()),
    lat: v.optional(v.number()),
    lng: v.optional(v.number()),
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
    const { user } = await requireAuth(ctx, args.sessionToken);
    const now = Date.now();
    const nextProvince =
      args.province !== undefined
        ? cleanRequiredText(args.province, "Provinsi", 80)
        : user.province;
    const nextCity =
      args.city !== undefined
        ? cleanRequiredText(args.city, "Kota/Kabupaten", 80)
        : user.city;
    const nextDistrict =
      args.district !== undefined
        ? cleanOptionalText(args.district, 80)
        : user.district;
    const explicitCoords = validateOptionalCoordinates(args.lat, args.lng);
    const locationChanged =
      args.city !== undefined ||
      args.province !== undefined ||
      args.district !== undefined;
    const resolvedCoords =
      explicitCoords ??
      (locationChanged || user.lat === undefined || user.lng === undefined
        ? resolveCityCoordinates(nextCity, nextProvince, nextDistrict) ?? undefined
        : { lat: user.lat, lng: user.lng });

    await ctx.db.patch("users", user._id, {
      name:
        args.name !== undefined
          ? cleanRequiredText(args.name, "Nama", 100)
          : user.name,
      province: nextProvince,
      city: nextCity,
      district: nextDistrict,
      lat: resolvedCoords?.lat,
      lng: resolvedCoords?.lng,
      whatsapp:
        args.whatsapp !== undefined
          ? cleanRequiredText(args.whatsapp, "WhatsApp", 30)
          : user.whatsapp,
      avatarUrl:
        args.avatarUrl !== undefined
          ? sanitizeAvatarUrl(args.avatarUrl)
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
    const sellerProfile =
      updated.role === "seller"
        ? await ctx.db
            .query("sellerProfiles")
            .withIndex("by_user", (q) => q.eq("userId", updated._id))
            .unique()
        : null;
    return { ...sanitizeUserPublic(updated), sellerProfile };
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
    district: v.optional(v.string()),
    lat: v.optional(v.number()),
    lng: v.optional(v.number()),
    address: v.optional(v.string()),
    pickupAddress: v.string(),
    operationalHours: v.string(),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user } = await requireVerifiedSeller(ctx, args.sessionToken);
    const now = Date.now();
    const province = cleanRequiredText(args.province, "Provinsi", 80);
    const city = cleanRequiredText(args.city, "Kota/Kabupaten", 80);
    const district = cleanOptionalText(args.district, 80);
    const explicitCoords = validateOptionalCoordinates(args.lat, args.lng);
    const resolvedCoords =
      explicitCoords ?? resolveCityCoordinates(city, province, district) ?? undefined;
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
          ? sanitizeAvatarUrl(args.avatarUrl)
          : user.avatarUrl,
      province,
      city,
      district: args.district !== undefined ? district : user.district,
      lat: resolvedCoords?.lat ?? user.lat,
      lng: resolvedCoords?.lng ?? user.lng,
      address:
        args.address !== undefined
          ? cleanOptionalText(args.address, 300)
          : user.address,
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
        district: args.district !== undefined ? district : existing.district,
        lat: resolvedCoords?.lat ?? existing.lat,
        lng: resolvedCoords?.lng ?? existing.lng,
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
        district,
        lat: resolvedCoords?.lat,
        lng: resolvedCoords?.lng,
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
    const [sellerListings, sellerOrders, sellerReviews] = await Promise.all([
      ctx.db
        .query("listings")
        .withIndex("by_seller", (q) => q.eq("sellerId", user._id))
        .take(500),
      ctx.db
        .query("orders")
        .withIndex("by_seller", (q) => q.eq("sellerId", user._id))
        .take(500),
      ctx.db
        .query("reviews")
        .withIndex("by_seller", (q) => q.eq("sellerId", user._id))
        .take(500),
    ]);

    const activeListingsCount = sellerListings.filter((l) =>
      isListingPubliclyActive(l, now),
    ).length;

    const completedOrdersCount = sellerOrders.filter(
      (o) => o.status === "selesai",
    ).length;
    const finalizedOrdersCount = sellerOrders.filter(
      (o) => o.status === "selesai" || o.status === "dibatalkan",
    ).length;
    const successRatePercent =
      finalizedOrdersCount > 0
        ? Math.round((completedOrdersCount / finalizedOrdersCount) * 100)
        : null;

    const reviewCount = sellerReviews.length;
    const averageRating =
      reviewCount > 0
        ? Number(
            (
              sellerReviews.reduce((acc, item) => acc + item.rating, 0) /
              reviewCount
            ).toFixed(1),
          )
        : null;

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
      completedOrdersCount,
      successRatePercent,
      averageRating,
      reviewCount,
      joinedAt: user.createdAt,
    };
  },
});
