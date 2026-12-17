import type { MetadataRoute } from "next";

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://saber.web.id").replace(/\/+$/, "");

export default function sitemap(): MetadataRoute.Sitemap {
  return [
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
}
