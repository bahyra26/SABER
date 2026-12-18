import { ConvexHttpClient } from "convex/browser";
import type { MetadataRoute } from "next";
import { api } from "../../convex/_generated/api";

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://saber.web.id").replace(/\/+$/, "");
const SITEMAP_FETCH_TIMEOUT_MS = 8_000;

type SitemapListingEntry = {
  _id: string;
  updatedAt: number;
  publishedAt: number;
};

async function fetchPublishedListingsForSitemap(): Promise<SitemapListingEntry[]> {
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL?.trim();
  if (!convexUrl) return [];

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const client = new ConvexHttpClient(convexUrl);
    const queryPromise = client.query(api.listings.listPublicForSitemap, { limit: 1000 });
    const timeoutPromise = new Promise<SitemapListingEntry[]>((resolve) => {
      timer = setTimeout(() => resolve([]), SITEMAP_FETCH_TIMEOUT_MS);
    });
    const rows = await Promise.race([queryPromise, timeoutPromise]);
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: `${APP_URL}/`,
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${APP_URL}/buyer/marketplace`,
      changeFrequency: "hourly",
      priority: 0.9,
    },
    {
      url: `${APP_URL}/upcycling`,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${APP_URL}/dampak`,
      changeFrequency: "daily",
      priority: 0.8,
    },
    {
      url: `${APP_URL}/login`,
      changeFrequency: "monthly",
      priority: 0.4,
    },
    {
      url: `${APP_URL}/register/buyer`,
      changeFrequency: "monthly",
      priority: 0.5,
    },
  ];

  const listings = await fetchPublishedListingsForSitemap();
  const productEntries: MetadataRoute.Sitemap = listings.map((item) => ({
    url: `${APP_URL}/buyer/marketplace/${encodeURIComponent(item._id)}`,
    lastModified: new Date(item.updatedAt || item.publishedAt),
    changeFrequency: "daily",
    priority: 0.8,
  }));

  return [...staticEntries, ...productEntries];
}
