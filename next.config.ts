import type { NextConfig } from "next";
import { existsSync } from "node:fs";

if (process.env.NODE_ENV === "production" && ["material-classifier-phase210-v1", "material-classifier-five-v1", "material-classifier-five-v2"]
  .some((version) => existsSync(`public/models/${version}`))) {
  throw new Error("Move experimental model assets out of public/. See the Phase 6 setup guide.");
}

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    qualities: [75, 95],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
