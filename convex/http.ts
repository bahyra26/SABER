import { httpRouter } from "convex/server";
import { ConvexError } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { api, internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import { isDemoSeedEnabled } from "./lib/security";

const http = httpRouter();

export function getCorsHeaders(): Record<string, string> {
  const origin = process.env.APP_BASE_URL?.trim().replace(/\/+$/, "");
  return {
    ...(origin ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {}),
    "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  };
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
      ...getCorsHeaders(),
    },
  });
}

function ok(data: unknown, status = 200) {
  return jsonResponse({ ok: true, data }, status);
}

function fail(message: string, status = 400) {
  return jsonResponse({ ok: false, error: { message } }, status);
}

function getBearerToken(request: Request): string | undefined {
  const authHeader = request.headers.get("Authorization");
  if (!authHeader) return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  return match ? match[1].trim() : undefined;
}

export async function readJsonBody<T = Record<string, unknown>>(request: Request): Promise<T> {
  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    throw new ConvexError("Body JSON tidak valid.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ConvexError("Body JSON harus berupa objek.");
  }
  return parsed as T;
}

export function handleError(error: unknown) {
  if (error instanceof ConvexError) {
    const msg = typeof error.data === "string" ? error.data : error.message;
    const lower = msg.toLowerCase();
    const status = lower.includes("sesi tidak valid")
      ? 401
      : lower.includes("tidak memiliki izin") || lower.includes("tidak berhak")
        ? 403
        : lower.includes("tidak ditemukan")
          ? 404
          : lower.includes("terlalu banyak")
            ? 429
            : 400;
    return fail(msg, status);
  }
  if (
    error instanceof Error &&
    (error.name === "ArgumentValidationError" ||
      error.message.includes("ArgumentValidationError") ||
      error.message.includes("Value does not match validator"))
  ) {
    return fail("Data permintaan tidak sesuai format yang diharapkan.", 400);
  }
  console.error("[SABER HTTP] Internal error:", error);
  return fail("Terjadi kesalahan pada server.", 500);
}

// Preflight CORS handler for all /api/* routes
http.route({
  pathPrefix: "/api/",
  method: "OPTIONS",
  handler: httpAction(async () => new Response(null, { status: 204, headers: getCorsHeaders() })),
});

// ---------------------------------------------------------------------------
// HEALTH & PLATFORM RULES
// ---------------------------------------------------------------------------
http.route({
  path: "/api/health",
  method: "GET",
  handler: httpAction(async (ctx) => {
    try {
      return ok(await ctx.runQuery(api.health.check, {}));
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/rules",
  method: "GET",
  handler: httpAction(async (ctx) => {
    try {
      return ok(await ctx.runQuery(api.health.getPlatformRules, {}));
    } catch (e) {
      return handleError(e);
    }
  }),
});

// ---------------------------------------------------------------------------
// AUTH
// ---------------------------------------------------------------------------
http.route({
  path: "/api/auth/register",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    try {
      const body = await readJsonBody<{
        name: string;
        email: string;
        password: string;
        province?: string;
        city?: string;
        whatsapp?: string;
      }>(req);
      return ok(
        await ctx.runMutation(api.auth.register, {
          name: body.name,
          email: body.email,
          password: body.password,
          role: "buyer",
          province: body.province,
          city: body.city,
          whatsapp: body.whatsapp,
        }),
        201,
      );
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/auth/login",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    try {
      const body = await readJsonBody<{ email: string; password: string }>(req);
      return ok(await ctx.runMutation(api.auth.login, body));
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/auth/login-demo",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    try {
      const body = await readJsonBody<{ demoKey: string }>(req);
      return ok(await ctx.runMutation(api.auth.loginDemo, body));
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/auth/demo-accounts",
  method: "GET",
  handler: httpAction(async (ctx) => {
    try {
      return ok(await ctx.runQuery(api.auth.listDemoAccounts, {}));
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/auth/me",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    try {
      const sessionToken = getBearerToken(req);
      const data = await ctx.runQuery(api.auth.me, { sessionToken });
      if (!data) return fail("Belum masuk.", 401);
      return ok(data);
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/auth/logout",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    try {
      const sessionToken = getBearerToken(req);
      if (!sessionToken) return fail("Token sesi diperlukan.", 401);
      return ok(await ctx.runMutation(api.auth.logout, { sessionToken }));
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/auth/onboarding",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    try {
      const sessionToken = getBearerToken(req);
      if (!sessionToken) return fail("Token sesi diperlukan.", 401);
      const body = await readJsonBody<Record<string, unknown>>(req);
      return ok(
        await ctx.runMutation(api.auth.completeOnboarding, {
          ...body,
          sessionToken,
        } as never),
      );
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/auth/verification-status",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    try {
      const sessionToken = getBearerToken(req);
      if (!sessionToken) return fail("Token sesi diperlukan.", 401);
      return ok(
        await ctx.runQuery(api.auth.getVerificationStatus, { sessionToken }),
      );
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/auth/resend-verification",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    try {
      const sessionToken = getBearerToken(req);
      const body = await readJsonBody<{ email?: string }>(req).catch(() => ({
        email: undefined,
      }));
      return ok(
        await ctx.runMutation(api.auth.resendVerification, {
          sessionToken,
          email: body.email,
        }),
      );
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/auth/verify-email",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    try {
      const sessionToken = getBearerToken(req);
      const body = await readJsonBody<{
        code?: string;
        email?: string;
        token?: string;
      }>(req);

      if (body.token) {
        return ok(
          await ctx.runMutation(api.auth.verifyEmailByToken, {
            token: body.token,
          }),
        );
      }
      if (body.code) {
        return ok(
          await ctx.runMutation(api.auth.verifyEmailByCode, {
            sessionToken,
            email: body.email,
            code: body.code,
          }),
        );
      }
      return fail("Sertakan 'code' (6 digit OTP) atau 'token' verifikasi.", 400);
    } catch (e) {
      return handleError(e);
    }
  }),
});

// ---------------------------------------------------------------------------
// PUBLIC CATALOG & LISTINGS
// ---------------------------------------------------------------------------
http.route({
  path: "/api/listings",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    try {
      const url = new URL(req.url);
      const sp = url.searchParams;
      const category = sp.get("category") ?? undefined;
      const province = sp.get("province") ?? undefined;
      const city = sp.get("city") ?? undefined;
      const condition = sp.get("condition") ?? undefined;
      const deliveryMethod = sp.get("deliveryMethod") ?? undefined;
      const search = sp.get("search") ?? undefined;
      const sort = sp.get("sort") ?? undefined;
      const minPrice = sp.get("minPrice") ? Number(sp.get("minPrice")) : undefined;
      const maxPrice = sp.get("maxPrice") ? Number(sp.get("maxPrice")) : undefined;
      const page = sp.get("page") ? Number(sp.get("page")) : undefined;
      const limit = sp.get("limit") ? Number(sp.get("limit")) : undefined;

      return ok(
        await ctx.runQuery(api.listings.listPublic, {
          search,
          category: category as never,
          province,
          city,
          condition: condition as never,
          deliveryMethod: deliveryMethod as never,
          minPrice: Number.isFinite(minPrice) ? minPrice : undefined,
          maxPrice: Number.isFinite(maxPrice) ? maxPrice : undefined,
          sort: sort as never,
          page: Number.isFinite(page) ? page : undefined,
          limit: Number.isFinite(limit) ? limit : undefined,
        }),
      );
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/listings/expired",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    try {
      const url = new URL(req.url);
      const category = url.searchParams.get("category") ?? undefined;
      const limit = url.searchParams.get("limit")
        ? Number(url.searchParams.get("limit"))
        : undefined;
      return ok(
        await ctx.runQuery(api.listings.listExpiredPublic, {
          category: category as never,
          limit: Number.isFinite(limit) ? limit : undefined,
        }),
      );
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/listings/sitemap",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    try {
      const url = new URL(req.url);
      const limit = url.searchParams.get("limit")
        ? Number(url.searchParams.get("limit"))
        : undefined;
      return ok(
        await ctx.runQuery(api.listings.listPublicForSitemap, {
          limit: Number.isFinite(limit) ? limit : undefined,
        }),
      );
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/listings/detail",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    try {
      const url = new URL(req.url);
      const id = url.searchParams.get("id");
      if (!id) return fail("Query parameter 'id' wajib diisi.", 400);
      const latParam = url.searchParams.get("buyerLat");
      const lngParam = url.searchParams.get("buyerLng");
      const buyerLat = latParam !== null ? Number(latParam) : undefined;
      const buyerLng = lngParam !== null ? Number(lngParam) : undefined;
      const data = await ctx.runQuery(api.listings.getPublicDetail, {
        listingId: id as Id<"listings">,
        buyerCity: url.searchParams.get("buyerCity") ?? undefined,
        buyerProvince: url.searchParams.get("buyerProvince") ?? undefined,
        buyerDistrict: url.searchParams.get("buyerDistrict") ?? undefined,
        buyerLat: Number.isFinite(buyerLat) ? buyerLat : undefined,
        buyerLng: Number.isFinite(buyerLng) ? buyerLng : undefined,
      });
      if (!data) return fail("Bahan tidak ditemukan atau belum terbit.", 404);
      return ok(data);
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/listings/preview-rules",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    try {
      const body = await readJsonBody<Record<string, unknown>>(req);
      return ok(await ctx.runQuery(api.listings.previewRules, body as never));
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/seller/listings",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    try {
      const sessionToken = getBearerToken(req);
      if (!sessionToken) return fail("Token sesi diperlukan.", 401);
      const url = new URL(req.url);
      return ok(
        await ctx.runQuery(api.listings.listMine, {
          sessionToken,
          status: (url.searchParams.get("status") ?? undefined) as never,
          search: url.searchParams.get("search") ?? undefined,
        }),
      );
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/seller/listings",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    try {
      const sessionToken = getBearerToken(req);
      if (!sessionToken) return fail("Token sesi diperlukan.", 401);
      const body = await readJsonBody<Record<string, unknown>>(req);
      const isDraft = body.asDraft === true;
      const { asDraft, ...rest } = body;
      void asDraft;
      const result = isDraft
        ? await ctx.runMutation(api.listings.saveDraft, { ...rest, sessionToken } as never)
        : await ctx.runMutation(api.listings.createAndSubmit, { ...rest, sessionToken } as never);
      return ok(result, 201);
    } catch (e) {
      return handleError(e);
    }
  }),
});

// ---------------------------------------------------------------------------
// FILES
// ---------------------------------------------------------------------------
http.route({
  path: "/api/files/upload-url",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    try {
      const sessionToken = getBearerToken(req);
      if (!sessionToken) return fail("Token sesi diperlukan.", 401);
      return ok(await ctx.runMutation(api.files.generateUploadUrl, { sessionToken }));
    } catch (e) {
      return handleError(e);
    }
  }),
});

// ---------------------------------------------------------------------------
// ORDERS & CHECKOUT (MODE DEMO)
// ---------------------------------------------------------------------------
http.route({
  path: "/api/orders/preview",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    try {
      const body = await readJsonBody<Record<string, unknown>>(req);
      return ok(await ctx.runQuery(api.orders.previewCheckout, body as never));
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/orders",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    try {
      const sessionToken = getBearerToken(req);
      if (!sessionToken) return fail("Token sesi diperlukan.", 401);
      const body = await readJsonBody<Record<string, unknown>>(req);
      const res = await ctx.runMutation(api.orders.createOrder, { ...body, sessionToken } as never);
      if ("ok" in res && res.ok === false) {
        return fail(res.message, 400);
      }
      return ok(res, 201);
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/orders/pay",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    try {
      const sessionToken = getBearerToken(req);
      if (!sessionToken) return fail("Token sesi diperlukan.", 401);
      const body = await readJsonBody<{ orderId: Id<"orders"> }>(req);
      const res = await ctx.runMutation(api.orders.simulatePay, {
        sessionToken,
        orderId: body.orderId,
      });
      if ("ok" in res && res.ok === false) {
        return fail(res.message, 400);
      }
      return ok(res);
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/orders/buyer",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    try {
      const sessionToken = getBearerToken(req);
      if (!sessionToken) return fail("Token sesi diperlukan.", 401);
      const url = new URL(req.url);
      return ok(
        await ctx.runQuery(api.orders.listBuyerOrders, {
          sessionToken,
          status: (url.searchParams.get("status") ?? undefined) as never,
        }),
      );
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/orders/seller",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    try {
      const sessionToken = getBearerToken(req);
      if (!sessionToken) return fail("Token sesi diperlukan.", 401);
      const url = new URL(req.url);
      return ok(
        await ctx.runQuery(api.orders.listSellerOrders, {
          sessionToken,
          status: (url.searchParams.get("status") ?? undefined) as never,
        }),
      );
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/orders/status",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    try {
      const sessionToken = getBearerToken(req);
      if (!sessionToken) return fail("Token sesi diperlukan.", 401);
      const body = await readJsonBody<{
        orderId: Id<"orders">;
        action: "preparing" | "ready" | "complete" | "cancel";
        reason?: string;
      }>(req);

      if (body.action === "preparing") {
        return ok(await ctx.runMutation(api.orders.markPreparing, { sessionToken, orderId: body.orderId }));
      }
      if (body.action === "ready") {
        return ok(await ctx.runMutation(api.orders.markReady, { sessionToken, orderId: body.orderId }));
      }
      if (body.action === "complete") {
        return ok(await ctx.runMutation(api.orders.confirmComplete, { sessionToken, orderId: body.orderId }));
      }
      if (body.action === "cancel") {
        return ok(
          await ctx.runMutation(api.orders.cancelOrder, {
            sessionToken,
            orderId: body.orderId,
            reason: body.reason ?? "Dibatalkan pengguna.",
          }),
        );
      }
      return fail("Aksi status pesanan tidak dikenal.", 400);
    } catch (e) {
      return handleError(e);
    }
  }),
});

// ---------------------------------------------------------------------------
// ADMIN MODERATION
// ---------------------------------------------------------------------------
http.route({
  path: "/api/admin/dashboard",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    try {
      const sessionToken = getBearerToken(req);
      if (!sessionToken) return fail("Token sesi diperlukan.", 401);
      return ok(await ctx.runQuery(api.admin.getDashboard, { sessionToken }));
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/admin/queue",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    try {
      const sessionToken = getBearerToken(req);
      if (!sessionToken) return fail("Token sesi diperlukan.", 401);
      const url = new URL(req.url);
      return ok(
        await ctx.runQuery(api.admin.listPendingQueue, {
          sessionToken,
          category: (url.searchParams.get("category") ?? undefined) as never,
          priorityOnly: url.searchParams.get("priorityOnly") === "true",
        }),
      );
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/admin/moderate",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    try {
      const sessionToken = getBearerToken(req);
      if (!sessionToken) return fail("Token sesi diperlukan.", 401);
      const body = await readJsonBody<{
        listingId: Id<"listings">;
        decision: "approve" | "revision" | "reject" | "deactivate";
        reason?: string;
      }>(req);

      if (body.decision === "approve") {
        return ok(
          await ctx.runMutation(api.admin.approveMaterial, {
            sessionToken,
            listingId: body.listingId,
            reason: body.reason,
          }),
        );
      }
      if (body.decision === "revision") {
        return ok(
          await ctx.runMutation(api.admin.requestRevision, {
            sessionToken,
            listingId: body.listingId,
            reason: body.reason ?? "Perlu perbaikan data/foto bahan.",
          }),
        );
      }
      if (body.decision === "reject") {
        return ok(
          await ctx.runMutation(api.admin.rejectMaterial, {
            sessionToken,
            listingId: body.listingId,
            reason: body.reason ?? "Tidak memenuhi syarat keselamatan bahan SABER.",
          }),
        );
      }
      if (body.decision === "deactivate") {
        return ok(
          await ctx.runMutation(api.admin.deactivateMaterial, {
            sessionToken,
            listingId: body.listingId,
            reason: body.reason ?? "Ditarik oleh admin.",
          }),
        );
      }
      return fail("Keputusan moderasi tidak dikenal.", 400);
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/admin/logs",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    try {
      const sessionToken = getBearerToken(req);
      if (!sessionToken) return fail("Token sesi diperlukan.", 401);
      const url = new URL(req.url);
      return ok(
        await ctx.runQuery(api.admin.listAuditLogs, {
          sessionToken,
          targetId: url.searchParams.get("targetId") ?? undefined,
        }),
      );
    } catch (e) {
      return handleError(e);
    }
  }),
});

// ---------------------------------------------------------------------------
// HYBRID AI & IMPACT
// ---------------------------------------------------------------------------
http.route({
  path: "/api/ai/analyze",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    try {
      const sessionToken = getBearerToken(req);
      if (!sessionToken) return fail("Token sesi diperlukan.", 401);
      const body = await readJsonBody<Record<string, unknown>>(req);
      return ok(
        await ctx.runAction(api.ai.analyzeMaterial, { ...body, sessionToken } as never),
      );
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/ai/upcycling",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    try {
      const sessionToken = getBearerToken(req);
      if (!sessionToken) return fail("Token sesi diperlukan untuk menggunakan layanan AI.", 401);
      const body = await readJsonBody<{ listingId: Id<"listings">; forceRefresh?: boolean }>(req);
      return ok(
        await ctx.runAction(api.ai.generateUpcycling, {
          listingId: body.listingId,
          forceRefresh: body.forceRefresh,
          sessionToken,
        }),
      );
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/impact",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    try {
      const url = new URL(req.url);
      const period = (url.searchParams.get("period") ?? "all") as "all" | "7d" | "30d";
      return ok(await ctx.runQuery(api.impact.getPlatformImpact, { period }));
    } catch (e) {
      return handleError(e);
    }
  }),
});

// ---------------------------------------------------------------------------
// FAVORITES, REPORTS & SEED
// ---------------------------------------------------------------------------
http.route({
  path: "/api/favorites/toggle",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    try {
      const sessionToken = getBearerToken(req);
      if (!sessionToken) return fail("Token sesi diperlukan.", 401);
      const body = await readJsonBody<{ listingId: Id<"listings"> }>(req);
      return ok(
        await ctx.runMutation(api.favorites.toggle, {
          sessionToken,
          listingId: body.listingId,
        }),
      );
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/favorites",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    try {
      const sessionToken = getBearerToken(req);
      if (!sessionToken) return fail("Token sesi diperlukan.", 401);
      return ok(await ctx.runQuery(api.favorites.listMine, { sessionToken }));
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/reports",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    try {
      const sessionToken = getBearerToken(req);
      if (!sessionToken) return fail("Token sesi diperlukan.", 401);
      const body = await readJsonBody<Record<string, unknown>>(req);
      return ok(
        await ctx.runMutation(api.reports.create, { ...body, sessionToken } as never),
        201,
      );
    } catch (e) {
      return handleError(e);
    }
  }),
});

http.route({
  path: "/api/seed",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    try {
      if (!isDemoSeedEnabled()) {
        return fail("Seeding demo dinonaktifkan di lingkungan ini.", 403);
      }
      const sessionToken = getBearerToken(req);
      if (!sessionToken) return fail("Token sesi admin diperlukan.", 401);
      const me = await ctx.runQuery(api.auth.me, { sessionToken });
      if (!me || me.user.role !== "admin") {
        return fail("Anda tidak memiliki izin untuk aksi ini.", 403);
      }
      return ok(await ctx.runMutation(internal.seed.seedDemoData, {}));
    } catch (e) {
      return handleError(e);
    }
  }),
});

export default http;
