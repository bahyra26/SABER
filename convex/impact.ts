import { v } from "convex/values";
import { query } from "./_generated/server";
import {
  CATEGORY_RULES,
  CO2_EMISSION_FACTORS_KG_PER_KG,
  DAY_MS,
  estimateCo2SavedKg,
  isListingPubliclyActive,
  normalizeLocationText,
  toKilograms,
  type SaberCategory,
} from "./lib/rules";
import { requireRole } from "./lib/security";

const periodArg = v.optional(
  v.union(v.literal("all"), v.literal("7d"), v.literal("30d")),
);

function periodCutoff(period?: "all" | "7d" | "30d"): number | null {
  if (period === "7d") return Date.now() - 7 * DAY_MS;
  if (period === "30d") return Date.now() - 30 * DAY_MS;
  return null;
}

export const getPlatformImpact = query({
  args: {
    period: periodArg,
  },
  handler: async (ctx, args) => {
    const cutoff = periodCutoff(args.period);
    // shortcut: bounded 1000-row indexed snapshots; upgrade to @convex-dev/aggregate once completed orders or active listings exceed 1000
    const [orders, listings, users] = await Promise.all([
      ctx.db
        .query("orders")
        .withIndex("by_status", (q) => q.eq("status", "selesai"))
        .order("desc")
        .take(1000),
      ctx.db
        .query("listings")
        .withIndex("by_status", (q) => q.eq("status", "terbit"))
        .order("desc")
        .take(1000),
      ctx.db
        .query("users")
        .withIndex("by_role", (q) => q.eq("role", "seller"))
        .take(1000),
    ]);

    const filteredOrders = orders.filter((o) =>
      cutoff ? (o.completedAt ?? o.createdAt) >= cutoff : true,
    );

    const byCategory: Record<
      SaberCategory,
      {
        category: SaberCategory;
        label: string;
        kgDiverted: number;
        estimatedCo2SavedKg: number;
        completedOrders: number;
        estimatedRevenueIdr: number;
        activeListings: number;
      }
    > = {
      organik: { category: "organik", label: CATEGORY_RULES.organik.label, kgDiverted: 0, estimatedCo2SavedKg: 0, completedOrders: 0, estimatedRevenueIdr: 0, activeListings: 0 },
      kain: { category: "kain", label: CATEGORY_RULES.kain.label, kgDiverted: 0, estimatedCo2SavedKg: 0, completedOrders: 0, estimatedRevenueIdr: 0, activeListings: 0 },
      kayu: { category: "kayu", label: CATEGORY_RULES.kayu.label, kgDiverted: 0, estimatedCo2SavedKg: 0, completedOrders: 0, estimatedRevenueIdr: 0, activeListings: 0 },
      kardus: { category: "kardus", label: CATEGORY_RULES.kardus.label, kgDiverted: 0, estimatedCo2SavedKg: 0, completedOrders: 0, estimatedRevenueIdr: 0, activeListings: 0 },
      plastik: { category: "plastik", label: CATEGORY_RULES.plastik.label, kgDiverted: 0, estimatedCo2SavedKg: 0, completedOrders: 0, estimatedRevenueIdr: 0, activeListings: 0 },
    };

    const now = Date.now();
    const activeListings = listings.filter((listing) =>
      isListingPubliclyActive(listing, now),
    );
    const activeCitySet = new Set<string>();
    let totalAvailableStockKg = 0;

    for (const listing of activeListings) {
      byCategory[listing.category].activeListings += 1;
      const normCity = normalizeLocationText(listing.city);
      if (normCity) activeCitySet.add(normCity);
      const stockKg = toKilograms(listing.stock, listing.unit);
      if (stockKg !== null) {
        totalAvailableStockKg += stockKg;
      }
    }

    let totalKgDiverted = 0;
    let totalCo2SavedKg = 0;
    let nonKgOrdersCount = 0;
    let estimatedSellerRevenueIdr = 0;
    const cityCounts = new Map<string, { city: string; province: string; orders: number }>();

    for (const order of filteredOrders) {
      const kg = toKilograms(order.qty, order.unitSnapshot);
      const bucket = byCategory[order.categorySnapshot];
      if (kg !== null) {
        const co2 = estimateCo2SavedKg(order.categorySnapshot, kg);
        totalKgDiverted += kg;
        totalCo2SavedKg += co2;
        bucket.kgDiverted += kg;
        bucket.estimatedCo2SavedKg += co2;
      } else {
        nonKgOrdersCount += 1;
      }
      bucket.completedOrders += 1;
      bucket.estimatedRevenueIdr += order.subtotal;
      estimatedSellerRevenueIdr += order.subtotal;

      const cityKey = `${order.sellerCitySnapshot}|${order.sellerProvinceSnapshot}`;
      const existing = cityCounts.get(cityKey);
      if (existing) {
        existing.orders += 1;
      } else {
        cityCounts.set(cityKey, {
          city: order.sellerCitySnapshot,
          province: order.sellerProvinceSnapshot,
          orders: 1,
        });
      }
    }

    const activeSellers = users.filter((u) => u.status === "active");
    for (const seller of activeSellers) {
      const normCity = normalizeLocationText(seller.city);
      if (normCity) activeCitySet.add(normCity);
    }
    const activeSellersCount = activeSellers.length;
    const isSimulation =
      filteredOrders.some((o) => o.isSimulation) ||
      activeListings.some((l) => l.isSimulation);

    return {
      period: args.period ?? "all",
      isSimulation,
      label: isSimulation
        ? "Data Simulasi / Estimasi Prototype SABER"
        : "Data Operasional SABER",
      summary: {
        totalKgDiverted: Number(totalKgDiverted.toFixed(2)),
        estimatedCo2SavedKg: Number(totalCo2SavedKg.toFixed(2)),
        completedOrdersCount: filteredOrders.length,
        nonKgOrdersCount,
        activeSellersCount,
        activeListingsCount: activeListings.length,
        activeCitiesCount: activeCitySet.size,
        totalAvailableStockKg: Number(totalAvailableStockKg.toFixed(2)),
        estimatedSellerRevenueIdr,
      },
      co2FactorsKgPerKg: CO2_EMISSION_FACTORS_KG_PER_KG,
      methodologyNote:
        "Total kg hanya menghitung pesanan selesai dengan satuan berat (kg/gram/ton/kwintal) tanpa imputasi untuk satuan non-berat (pcs/lembar/ikat). Estimasi penghematan CO2e dihitung dari berat terselamatkan menggunakan faktor emisi konservatif per kategori (Organik 0,9; Kardus 1,2; Kayu 1,6; Plastik 2,0; Kain 3,6 kg CO2e/kg). Estimasi pendapatan hanya menghitung nilai material di luar ongkir.",
      byCategory: Object.values(byCategory).map((c) => ({
        ...c,
        kgDiverted: Number(c.kgDiverted.toFixed(2)),
        estimatedCo2SavedKg: Number(c.estimatedCo2SavedKg.toFixed(2)),
      })),
      topCities: Array.from(cityCounts.values())
        .sort((a, b) => b.orders - a.orders)
        .slice(0, 8),
    };
  },
});

export const getSellerImpact = query({
  args: {
    sessionToken: v.string(),
    period: periodArg,
  },
  handler: async (ctx, args) => {
    const { user } = await requireRole(ctx, args.sessionToken, ["seller", "admin"]);
    const cutoff = periodCutoff(args.period);

    const [orders, listings] = await Promise.all([
      ctx.db
        .query("orders")
        .withIndex("by_seller", (q) => q.eq("sellerId", user._id))
        .order("desc")
        .take(500),
      ctx.db
        .query("listings")
        .withIndex("by_seller", (q) => q.eq("sellerId", user._id))
        .order("desc")
        .take(500),
    ]);

    const completedOrders = orders.filter(
      (o) =>
        o.status === "selesai" &&
        (cutoff ? (o.completedAt ?? o.createdAt) >= cutoff : true),
    );

    let totalKgDiverted = 0;
    let totalCo2SavedKg = 0;
    let nonKgOrdersCount = 0;
    let estimatedRevenueIdr = 0;

    for (const order of completedOrders) {
      const kg = toKilograms(order.qty, order.unitSnapshot);
      if (kg !== null) {
        totalKgDiverted += kg;
        totalCo2SavedKg += estimateCo2SavedKg(order.categorySnapshot, kg);
      } else {
        nonKgOrdersCount += 1;
      }
      estimatedRevenueIdr += order.subtotal;
    }

    const now = Date.now();
    return {
      period: args.period ?? "all",
      isSimulation: Boolean(user.isDemoAccount) || completedOrders.some((o) => o.isSimulation),
      summary: {
        totalKgDiverted: Number(totalKgDiverted.toFixed(2)),
        estimatedCo2SavedKg: Number(totalCo2SavedKg.toFixed(2)),
        completedOrdersCount: completedOrders.length,
        nonKgOrdersCount,
        estimatedRevenueIdr,
      },
      operational: {
        activeListings: listings.filter((l) => isListingPubliclyActive(l, now)).length,
        pendingListings: listings.filter((l) => l.status === "menunggu_verifikasi").length,
        incomingOrders: orders.filter((o) =>
          ["dibayar", "disiapkan", "siap"].includes(o.status),
        ).length,
      },
    };
  },
});
