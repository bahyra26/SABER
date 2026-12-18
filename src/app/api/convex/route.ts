import { ConvexHttpClient } from "convex/browser";
import { NextResponse } from "next/server";
import { api } from "../../../../convex/_generated/api";
import { checkRouteRateLimit, isSameOriginAllowed } from "@/lib/server/ai-route-guard";
import {
  SESSION_COOKIE_NAME,
  getClientIp,
  getSessionCookieOptions,
  readSessionCookieFromRequest,
} from "@/lib/server/session-cookie";
import { extractConvexErrorMessage } from "@/types/domain";

type SessionMode = "none" | "optional" | "required";

type RouteEntry = {
  kind: "query" | "mutation";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ref: any;
  session: SessionMode;
  authRateLimit?: { windowMs: number; maxPerWindow: number };
};

const ALLOWED_FUNCTIONS: Record<string, RouteEntry> = {
  // Auth
  "auth.me": { kind: "query", ref: api.auth.me, session: "optional" },
  "auth.login": {
    kind: "mutation",
    ref: api.auth.login,
    session: "none",
    authRateLimit: { windowMs: 15 * 60_000, maxPerWindow: 20 },
  },
  "auth.register": {
    kind: "mutation",
    ref: api.auth.register,
    session: "none",
    authRateLimit: { windowMs: 15 * 60_000, maxPerWindow: 10 },
  },
  "auth.logout": { kind: "mutation", ref: api.auth.logout, session: "optional" },
  "auth.completeOnboarding": { kind: "mutation", ref: api.auth.completeOnboarding, session: "required" },
  "auth.activateSeller": {
    kind: "mutation",
    ref: api.auth.activateSeller,
    session: "required",
    authRateLimit: { windowMs: 15 * 60_000, maxPerWindow: 12 },
  },
  "auth.verifySellerCredentials": {
    kind: "mutation",
    ref: api.auth.verifySellerCredentials,
    session: "required",
    authRateLimit: { windowMs: 15 * 60_000, maxPerWindow: 12 },
  },
  "auth.requestPasswordReset": {
    kind: "mutation",
    ref: api.auth.requestPasswordReset,
    session: "none",
    authRateLimit: { windowMs: 60 * 60_000, maxPerWindow: 10 },
  },
  "auth.confirmPasswordReset": {
    kind: "mutation",
    ref: api.auth.confirmPasswordReset,
    session: "none",
    authRateLimit: { windowMs: 15 * 60_000, maxPerWindow: 15 },
  },
  "auth.changePassword": {
    kind: "mutation",
    ref: api.auth.changePassword,
    session: "required",
    authRateLimit: { windowMs: 15 * 60_000, maxPerWindow: 10 },
  },
  "auth.getVerificationStatus": { kind: "query", ref: api.auth.getVerificationStatus, session: "required" },
  "auth.verifyEmailByCode": {
    kind: "mutation",
    ref: api.auth.verifyEmailByCode,
    session: "optional",
    authRateLimit: { windowMs: 15 * 60_000, maxPerWindow: 15 },
  },
  "auth.verifyEmailByToken": {
    kind: "mutation",
    ref: api.auth.verifyEmailByToken,
    session: "none",
    authRateLimit: { windowMs: 15 * 60_000, maxPerWindow: 20 },
  },
  "auth.resendVerification": {
    kind: "mutation",
    ref: api.auth.resendVerification,
    session: "optional",
    authRateLimit: { windowMs: 15 * 60_000, maxPerWindow: 10 },
  },

  // Profiles
  "profiles.updateBuyerProfile": { kind: "mutation", ref: api.profiles.updateBuyerProfile, session: "required" },
  "profiles.updateSellerProfile": { kind: "mutation", ref: api.profiles.updateSellerProfile, session: "required" },
  "profiles.getPublicSeller": { kind: "query", ref: api.profiles.getPublicSeller, session: "none" },

  // Files
  "files.generateUploadUrl": {
    kind: "mutation",
    ref: api.files.generateUploadUrl,
    session: "required",
    authRateLimit: { windowMs: 15 * 60_000, maxPerWindow: 40 },
  },
  "files.confirmUpload": { kind: "mutation", ref: api.files.confirmUpload, session: "required" },

  // Listings
  "listings.listPublic": { kind: "query", ref: api.listings.listPublic, session: "none" },
  "listings.listPublicForSitemap": { kind: "query", ref: api.listings.listPublicForSitemap, session: "none" },
  "listings.listExpiredPublic": { kind: "query", ref: api.listings.listExpiredPublic, session: "none" },
  "listings.getPublicDetail": { kind: "query", ref: api.listings.getPublicDetail, session: "none" },
  "listings.listMine": { kind: "query", ref: api.listings.listMine, session: "required" },
  "listings.getMine": { kind: "query", ref: api.listings.getMine, session: "required" },
  "listings.saveDraft": { kind: "mutation", ref: api.listings.saveDraft, session: "required" },
  "listings.createAndSubmit": {
    kind: "mutation",
    ref: api.listings.createAndSubmit,
    session: "required",
    authRateLimit: { windowMs: 15 * 60_000, maxPerWindow: 20 },
  },
  "listings.submitDraft": { kind: "mutation", ref: api.listings.submitDraft, session: "required" },
  "listings.updateMine": { kind: "mutation", ref: api.listings.updateMine, session: "required" },
  "listings.withdraw": { kind: "mutation", ref: api.listings.withdraw, session: "required" },
  "listings.removeDraft": { kind: "mutation", ref: api.listings.removeDraft, session: "required" },

  // Orders
  "orders.previewCheckout": { kind: "query", ref: api.orders.previewCheckout, session: "none" },
  "orders.createOrder": {
    kind: "mutation",
    ref: api.orders.createOrder,
    session: "required",
    authRateLimit: { windowMs: 15 * 60_000, maxPerWindow: 30 },
  },
  "orders.simulatePay": { kind: "mutation", ref: api.orders.simulatePay, session: "required" },
  "orders.listBuyerOrders": { kind: "query", ref: api.orders.listBuyerOrders, session: "required" },
  "orders.listSellerOrders": { kind: "query", ref: api.orders.listSellerOrders, session: "required" },
  "orders.getOrderDetail": { kind: "query", ref: api.orders.getOrderDetail, session: "required" },
  "orders.markPreparing": { kind: "mutation", ref: api.orders.markPreparing, session: "required" },
  "orders.markReady": { kind: "mutation", ref: api.orders.markReady, session: "required" },
  "orders.confirmComplete": { kind: "mutation", ref: api.orders.confirmComplete, session: "required" },
  "orders.cancelOrder": { kind: "mutation", ref: api.orders.cancelOrder, session: "required" },

  // Favorites, Cart, Notifications, Reports, Impact
  "favorites.listMine": { kind: "query", ref: api.favorites.listMine, session: "required" },
  "favorites.toggle": { kind: "mutation", ref: api.favorites.toggle, session: "required" },
  "favorites.isFavorited": { kind: "query", ref: api.favorites.isFavorited, session: "optional" },
  "cart.listMine": { kind: "query", ref: api.cart.listMine, session: "required" },
  "cart.addItem": { kind: "mutation", ref: api.cart.addItem, session: "required" },
  "cart.updateQuantity": { kind: "mutation", ref: api.cart.updateQuantity, session: "required" },
  "cart.removeItem": { kind: "mutation", ref: api.cart.removeItem, session: "required" },
  "cart.removeByListing": { kind: "mutation", ref: api.cart.removeByListing, session: "required" },
  "notifications.listReadKeys": { kind: "query", ref: api.notifications.listReadKeys, session: "required" },
  "notifications.markRead": { kind: "mutation", ref: api.notifications.markRead, session: "required" },
  "notifications.markAllRead": { kind: "mutation", ref: api.notifications.markAllRead, session: "required" },
  "reports.create": {
    kind: "mutation",
    ref: api.reports.create,
    session: "required",
    authRateLimit: { windowMs: 15 * 60_000, maxPerWindow: 15 },
  },
  "reports.listAll": { kind: "query", ref: api.reports.listAll, session: "required" },
  "reports.resolve": { kind: "mutation", ref: api.reports.resolve, session: "required" },
  "impact.getPlatformImpact": { kind: "query", ref: api.impact.getPlatformImpact, session: "none" },
  "impact.getSellerImpact": { kind: "query", ref: api.impact.getSellerImpact, session: "required" },
  "health.checkEnvReadiness": { kind: "query", ref: api.health.checkEnvReadiness, session: "required" },

  // Reviews
  "reviews.listByListing": { kind: "query", ref: api.reviews.listByListing, session: "none" },
  "reviews.getOrderReview": { kind: "query", ref: api.reviews.getOrderReview, session: "required" },
  "reviews.createReview": {
    kind: "mutation",
    ref: api.reviews.createReview,
    session: "required",
    authRateLimit: { windowMs: 15 * 60_000, maxPerWindow: 20 },
  },

  // Admin
  "admin.getDashboard": { kind: "query", ref: api.admin.getDashboard, session: "required" },
  "admin.listPendingQueue": { kind: "query", ref: api.admin.listPendingQueue, session: "required" },
  "admin.getReviewDetail": { kind: "query", ref: api.admin.getReviewDetail, session: "required" },
  "admin.saveReviewNotes": { kind: "mutation", ref: api.admin.saveReviewNotes, session: "required" },
  "admin.approveMaterial": { kind: "mutation", ref: api.admin.approveMaterial, session: "required" },
  "admin.requestRevision": { kind: "mutation", ref: api.admin.requestRevision, session: "required" },
  "admin.rejectMaterial": { kind: "mutation", ref: api.admin.rejectMaterial, session: "required" },
  "admin.deactivateMaterial": { kind: "mutation", ref: api.admin.deactivateMaterial, session: "required" },
  "admin.listAllMaterials": { kind: "query", ref: api.admin.listAllMaterials, session: "required" },
  "admin.listAllOrders": { kind: "query", ref: api.admin.listAllOrders, session: "required" },
  "admin.listUsers": { kind: "query", ref: api.admin.listUsers, session: "required" },
  "admin.getUserDetail": { kind: "query", ref: api.admin.getUserDetail, session: "required" },
  "admin.updateUserStatus": { kind: "mutation", ref: api.admin.updateUserStatus, session: "required" },
  "admin.listAuditLogs": { kind: "query", ref: api.admin.listAuditLogs, session: "required" },
  "admin.listSellerApplications": { kind: "query", ref: api.admin.listSellerApplications, session: "required" },
  "admin.approveSellerApplication": { kind: "mutation", ref: api.admin.approveSellerApplication, session: "required" },
  "admin.rejectSellerApplication": { kind: "mutation", ref: api.admin.rejectSellerApplication, session: "required" },
  "admin.refreshOrganicListingsTtl": { kind: "mutation", ref: api.admin.refreshOrganicListingsTtl, session: "required" },
};

const MAX_JSON_BODY_BYTES = 256 * 1024;

function jsonError(message: string, status: number, headers?: HeadersInit) {
  return NextResponse.json(
    { ok: false, message },
    { status, headers: { "Cache-Control": "no-store", ...headers } },
  );
}

export async function POST(request: Request) {
  if (!isSameOriginAllowed(request)) {
    return jsonError("Permintaan lintas situs tidak diizinkan.", 403);
  }

  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL?.trim();
  if (!convexUrl) {
    return jsonError("NEXT_PUBLIC_CONVEX_URL belum dikonfigurasi di server.", 503);
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_JSON_BODY_BYTES) {
    return jsonError("Ukuran payload permintaan terlalu besar.", 413);
  }

  let body: unknown;
  try {
    const rawText = await request.text();
    if (Buffer.byteLength(rawText, "utf8") > MAX_JSON_BODY_BYTES) {
      return jsonError("Ukuran payload permintaan terlalu besar.", 413);
    }
    body = JSON.parse(rawText);
  } catch {
    return jsonError("Body JSON tidak valid.", 400);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonError("Body JSON harus berupa objek.", 400);
  }

  const { fn, args, requireAdmin } = body as {
    fn?: unknown;
    args?: unknown;
    requireAdmin?: unknown;
  };

  if (typeof fn !== "string" || !Object.hasOwn(ALLOWED_FUNCTIONS, fn)) {
    return jsonError("Operasi backend tidak diizinkan.", 400);
  }

  if (args !== undefined && (!args || typeof args !== "object" || Array.isArray(args))) {
    return jsonError("Argumen permintaan harus berupa objek.", 400);
  }

  const entry = ALLOWED_FUNCTIONS[fn];

  if (entry.authRateLimit) {
    const ip = getClientIp(request);
    const limit = await checkRouteRateLimit({
      namespace: `auth:${fn}`,
      rateKey: `ip:${ip}`,
      nowMs: Date.now(),
      windowMs: entry.authRateLimit.windowMs,
      maxPerWindow: entry.authRateLimit.maxPerWindow,
    });
    if (!limit.allowed) {
      return jsonError(
        "Terlalu banyak percobaan autentikasi dari jaringan ini. Coba lagi beberapa menit lagi.",
        429,
        { "Retry-After": String(limit.retryAfterSec) },
      );
    }
  }

  const cookieToken = readSessionCookieFromRequest(request);

  if (entry.session === "required" && !cookieToken) {
    return jsonError("Silakan masuk terlebih dahulu.", 401);
  }

  // Short-circuit unauthenticated optional checks without unnecessary Convex reads
  if (fn === "auth.me" && !cookieToken) {
    return NextResponse.json(
      { ok: true, data: null },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (fn === "favorites.isFavorited" && !cookieToken) {
    return NextResponse.json(
      { ok: true, data: { favorited: false } },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (fn === "auth.logout" && !cookieToken) {
    const res = NextResponse.json(
      { ok: true, data: { ok: true } },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
    res.cookies.delete(SESSION_COOKIE_NAME);
    return res;
  }

  // Strip any client-supplied sessionToken; always inject authoritative HttpOnly cookie token
  const rawArgs = { ...((args as Record<string, unknown> | undefined) ?? {}) };
  delete rawArgs.sessionToken;
  if (entry.session === "required") {
    rawArgs.sessionToken = cookieToken;
  } else if (entry.session === "optional" && cookieToken) {
    rawArgs.sessionToken = cookieToken;
  }

  const client = new ConvexHttpClient(convexUrl);

  try {
    const data =
      entry.kind === "query"
        ? await client.query(entry.ref, rawArgs)
        : await client.mutation(entry.ref, rawArgs);

    if (fn === "auth.login" || fn === "auth.register") {
      const authData = data as {
        sessionToken?: string;
        user?: { role?: string };
        [key: string]: unknown;
      };
      const mintedToken = authData?.sessionToken;

      if (fn === "auth.login" && requireAdmin === true && authData?.user?.role !== "admin") {
        if (mintedToken) {
          await client.mutation(api.auth.logout, { sessionToken: mintedToken }).catch(() => {});
        }
        return jsonError("Akun ini bukan akun admin yang terotorisasi.", 403);
      }

      const safePayload = { ...authData };
      delete safePayload.sessionToken;
      const res = NextResponse.json(
        { ok: true, data: safePayload },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
      if (mintedToken) {
        res.cookies.set(SESSION_COOKIE_NAME, mintedToken, getSessionCookieOptions());
      }
      return res;
    }

    if (fn === "auth.logout" || fn === "auth.confirmPasswordReset") {
      const res = NextResponse.json(
        { ok: true, data },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
      res.cookies.delete(SESSION_COOKIE_NAME);
      return res;
    }

    if (fn === "auth.me" && !data) {
      const res = NextResponse.json(
        { ok: true, data: null },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
      res.cookies.delete(SESSION_COOKIE_NAME);
      return res;
    }

    return NextResponse.json(
      { ok: true, data },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const cleaned = extractConvexErrorMessage(error);
    const lower = cleaned.toLowerCase();
    const status =
      lower.includes("sesi tidak valid") ||
      lower.includes("email atau kata sandi salah") ||
      lower.includes("silakan masuk")
        ? 401
        : lower.includes("tidak memiliki izin") ||
            lower.includes("tidak berhak") ||
            lower.includes("ditangguhkan") ||
            lower.includes("belum terverifikasi")
          ? 403
          : lower.includes("tidak ditemukan")
            ? 404
            : lower.includes("terlalu banyak")
              ? 429
              : lower.includes("sudah masuk dan sedang ditinjau") ||
                  lower.includes("sudah terdaftar")
                ? 409
                : 400;
    return jsonError(cleaned, status);
  }
}
