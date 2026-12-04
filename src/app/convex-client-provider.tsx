"use client";

import { ConvexProvider, ConvexReactClient } from "convex/react";
import { type ReactNode } from "react";

const url = process.env.NEXT_PUBLIC_CONVEX_URL;
const client = url ? new ConvexReactClient(url) : null;

export function ConvexClientProvider({ children }: { children: ReactNode }) {
  if (!client) {
    throw new Error("NEXT_PUBLIC_CONVEX_URL belum diatur. Jalankan pnpm dev:backend terlebih dahulu.");
  }

  return <ConvexProvider client={client}>{children}</ConvexProvider>;
}
