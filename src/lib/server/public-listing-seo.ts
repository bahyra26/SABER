import { ConvexHttpClient } from "convex/browser";
import { cache } from "react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";

const SEO_FETCH_TIMEOUT_MS = 4_000;

export const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://saber.web.id").replace(
  /\/+$/,
  "",
);

export function safeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export const getPublicListingForSeo = cache(async (rawId: string) => {
  const id = rawId.trim();
  if (!id || id.length < 16 || /[^a-zA-Z0-9_-]/.test(id)) {
    return null;
  }
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL?.trim();
  if (!convexUrl) return null;

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const client = new ConvexHttpClient(convexUrl);
    const queryPromise = client.query(api.listings.getPublicDetail, {
      listingId: id as Id<"listings">,
    });
    const timeoutPromise = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), SEO_FETCH_TIMEOUT_MS);
    });
    const result = await Promise.race([queryPromise, timeoutPromise]);
    return result ?? null;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
});
