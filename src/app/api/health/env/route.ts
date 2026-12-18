import { createHash, timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";

function timingSafeSecretEqual(a: string, b: string): boolean {
  const hashA = createHash("sha256").update(a).digest();
  const hashB = createHash("sha256").update(b).digest();
  return timingSafeEqual(hashA, hashB);
}

export async function GET(request: Request) {
  // Access request headers so Next.js evaluates live runtime state per request.
  await headers();

  const secret = process.env.HEALTH_CHECK_SECRET?.trim();
  const provided = request.headers.get("x-health-secret")?.trim();
  const authorizedDetails = Boolean(
    secret && provided && timingSafeSecretEqual(provided, secret),
  );

  if (!authorizedDetails) {
    return Response.json(
      { ok: true },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL?.trim() ?? "";
  let convexUrlHttps = false;
  try {
    const parsed = new URL(convexUrl);
    convexUrlHttps = parsed.protocol === "https:" && parsed.hostname.endsWith(".convex.cloud");
  } catch {
    convexUrlHttps = false;
  }
  const convexConfigured =
    Boolean(convexUrl) &&
    !convexUrl.includes("127.0.0.1") &&
    !convexUrl.includes("localhost");
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim() ?? "";
  const appUrlHttps = appUrl.startsWith("https://");
  const upstashConfigured = Boolean(
    process.env.UPSTASH_REDIS_REST_URL?.trim() &&
      process.env.UPSTASH_REDIS_REST_TOKEN?.trim(),
  );
  const demoModeEnabled =
    process.env.NODE_ENV === "development" ||
    (!convexConfigured && process.env.NEXT_PUBLIC_ALLOW_DEMO_MODE === "true");

  const warnings: string[] = [];
  if (!geminiConfigured) warnings.push("GEMINI_API_KEY belum terpasang di server Next.js.");
  if (!convexConfigured || !convexUrlHttps) {
    warnings.push("NEXT_PUBLIC_CONVEX_URL belum mengarah ke deployment Convex Cloud https.");
  }
  if (!appUrlHttps) warnings.push("NEXT_PUBLIC_APP_URL belum memakai URL produksi https.");
  if (!upstashConfigured) {
    warnings.push("UPSTASH_REDIS_REST_URL/TOKEN belum terpasang (rate limit memakai fallback memori per instance).");
  }
  if (process.env.NODE_ENV === "production" && demoModeEnabled) {
    warnings.push("Mode demo masih aktif pada lingkungan produksi.");
  }

  return Response.json(
    {
      ok: true,
      readyForDeploy:
        geminiConfigured &&
        (demoModeEnabled || (convexConfigured && convexUrlHttps)),
      features: {
        geminiApi: geminiConfigured,
        geminiModelOverride: Boolean(process.env.GEMINI_MODEL?.trim()),
        convexCloud: convexConfigured && convexUrlHttps,
        appUrlHttps,
        upstashRateLimit: upstashConfigured,
        demoMode: demoModeEnabled,
      },
      warnings,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
