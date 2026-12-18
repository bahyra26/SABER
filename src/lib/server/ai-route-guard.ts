import { ConvexHttpClient } from "convex/browser";
import { api as convexApi } from "../../../convex/_generated/api";
import { readSessionCookieFromRequest } from "./session-cookie";

const rateBuckets = new Map<string, number[]>();

export function resolveGeminiModels(defaults: readonly string[]): string[] {
  const configured = process.env.GEMINI_MODEL?.trim();
  if (!configured || !/^[a-zA-Z0-9._-]{3,64}$/.test(configured)) {
    return [...defaults];
  }
  return Array.from(new Set([configured, ...defaults]));
}

export function isSameOriginAllowed(request: Request): boolean {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site") return false;
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host) return false;
    } catch {
      return false;
    }
  } else if (!origin && host) {
    const referer = request.headers.get("referer");
    if (referer) {
      try {
        if (new URL(referer).host !== host) return false;
      } catch {
        return false;
      }
    }
  }
  return true;
}

export function getBearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

export async function authenticateAiRouteRequest(
  request: Request,
): Promise<
  | { ok: true; rateKey: string; userId: string | null }
  | { ok: false; status: number; message: string }
> {
  const token = readSessionCookieFromRequest(request) ?? getBearerToken(request);
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL?.trim();
  const isDev = process.env.NODE_ENV === "development";

  if (token && convexUrl) {
    try {
      const client = new ConvexHttpClient(convexUrl);
      const me = await client.query(convexApi.auth.me, { sessionToken: token });
      if (me?.user?._id) {
        if (me.user.role !== "admin" && me.user.emailVerified !== true) {
          return {
            ok: false,
            status: 403,
            message:
              "Verifikasi email akun Anda terlebih dahulu di halaman Verifikasi Email sebelum menggunakan layanan AI SABER.",
          };
        }
        return {
          ok: true,
          rateKey: `user:${me.user._id}`,
          userId: String(me.user._id),
        };
      }
      return {
        ok: false,
        status: 401,
        message: "Sesi tidak valid atau telah berakhir. Silakan masuk kembali.",
      };
    } catch {
      return {
        ok: false,
        status: 503,
        message: "Gagal memverifikasi sesi dengan server backend.",
      };
    }
  }

  // Allow local development without Convex session only when NODE_ENV === "development"
  if (isDev) {
    return { ok: true, rateKey: "dev:local", userId: null };
  }

  return {
    ok: false,
    status: 401,
    message: "Autentikasi diperlukan untuk menggunakan layanan AI SABER.",
  };
}

function checkInMemoryRateLimit(
  bucketKey: string,
  nowMs: number,
  windowMs: number,
  maxPerWindow: number,
): { allowed: boolean; retryAfterSec: number; backend: "memory" } {
  const cutoff = nowMs - windowMs;
  const recent = (rateBuckets.get(bucketKey) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= maxPerWindow) {
    const oldest = recent[0] ?? nowMs;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
    rateBuckets.set(bucketKey, recent);
    return { allowed: false, retryAfterSec, backend: "memory" };
  }
  recent.push(nowMs);
  rateBuckets.set(bucketKey, recent);
  if (rateBuckets.size > 500) {
    for (const [k, list] of rateBuckets.entries()) {
      if (list.every((ts) => ts <= cutoff)) rateBuckets.delete(k);
    }
  }
  return { allowed: true, retryAfterSec: 0, backend: "memory" };
}

export async function checkRouteRateLimit(input: {
  namespace: string;
  rateKey: string;
  nowMs: number;
  windowMs: number;
  maxPerWindow: number;
}): Promise<{ allowed: boolean; retryAfterSec: number; backend: "upstash" | "memory" }> {
  const { namespace, rateKey, nowMs, windowMs, maxPerWindow } = input;
  const restUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const restToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  const memKey = `${namespace}:${rateKey}`;

  if (!restUrl || !restToken) {
    return checkInMemoryRateLimit(memKey, nowMs, windowMs, maxPerWindow);
  }

  const windowBucket = Math.floor(nowMs / windowMs);
  const redisKey = `saber:rl:${namespace}:${rateKey}:${windowBucket}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3_000);
  try {
    const res = await fetch(`${restUrl.replace(/\/$/, "")}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${restToken}`,
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify([
        ["INCR", redisKey],
        ["EXPIRE", redisKey, Math.ceil(windowMs / 1000) + 5],
      ]),
    });
    if (!res.ok) {
      return checkInMemoryRateLimit(memKey, nowMs, windowMs, maxPerWindow);
    }
    const pipeline = (await res.json()) as Array<{ result?: number }>;
    const count = Number(pipeline?.[0]?.result ?? 0);
    if (count > maxPerWindow) {
      const remainingMs = (windowBucket + 1) * windowMs - nowMs;
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil(remainingMs / 1000)),
        backend: "upstash",
      };
    }
    return { allowed: true, retryAfterSec: 0, backend: "upstash" };
  } catch {
    return checkInMemoryRateLimit(memKey, nowMs, windowMs, maxPerWindow);
  } finally {
    clearTimeout(timer);
  }
}

export function detectImageMagicMime(bytes: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  if (bytes.byteLength < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}
