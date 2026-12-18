"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { SaberBrand } from "@/components/shared/saber-brand";

export function AuthCardShell({
  children,
  maxWidth = "md",
  topBadge,
}: {
  children: ReactNode;
  maxWidth?: "md" | "lg";
  topBadge?: ReactNode;
}) {
  const widthClass = maxWidth === "lg" ? "max-w-xl" : "max-w-md";

  return (
    <div
      lang="id"
      className="relative flex min-h-full flex-1 flex-col bg-[#fbf7e8] text-[#24231d]"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-gradient-to-b from-[#ebd67b]/35 via-[#f2e5ae]/20 to-transparent"
      />

      <header className="relative z-10 mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-4 pt-6 sm:px-6">
        <Link href="/" className="inline-flex min-h-11 items-center">
          <SaberBrand variant="color" size="sm" subtitle="Sisa Bermanfaat" />
        </Link>

        <nav aria-label="Navigasi Autentikasi" className="flex items-center gap-2 text-sm">
          <Link
            href="/"
            className="inline-flex min-h-10 items-center rounded-full px-3.5 py-1.5 font-medium text-[#45433b] transition-colors hover:bg-[#e9e8d9] hover:text-[#24231d]"
          >
            Beranda
          </Link>
          <Link
            href="/buyer/marketplace"
            className="inline-flex min-h-10 items-center rounded-full border border-[#d4d0c3] bg-white px-4 py-1.5 font-semibold text-[#24231d] transition-colors hover:border-[#807d4a] hover:bg-[#f1f0ea]"
          >
            Katalog
          </Link>
        </nav>
      </header>

      <main className={`relative z-10 mx-auto my-8 w-full ${widthClass} flex-1 px-4 sm:my-10`}>
        <section className="space-y-5 rounded-[28px] border border-[#e5e2d7] bg-white p-6 shadow-[0_18px_45px_-20px_rgba(36,35,29,0.14)] sm:p-8">
          {topBadge && <div className="flex flex-wrap items-center justify-between gap-2">{topBadge}</div>}
          {children}
        </section>
      </main>
    </div>
  );
}
