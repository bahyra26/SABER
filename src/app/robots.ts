import type { MetadataRoute } from "next";

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://saber.web.id").replace(/\/+$/, "");

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/buyer/marketplace", "/buyer/marketplace/", "/dampak", "/upcycling", "/og-image"],
        disallow: [
          "/admin",
          "/admin/",
          "/api/",
          "/seller/",
          "/buyer/cart",
          "/buyer/checkout",
          "/buyer/orders",
          "/buyer/profile",
          "/buyer/settings",
          "/buyer/notifications",
          "/buyer/onboarding",
          "/buyer/favorites",
          "/verifikasi-email",
          "/reset-password",
          "/forgot-password",
          "/ai-test",
        ],
      },
    ],
    sitemap: `${APP_URL}/sitemap.xml`,
    host: APP_URL,
  };
}
