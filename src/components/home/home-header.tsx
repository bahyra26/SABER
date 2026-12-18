"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { SaberBrand } from "@/components/shared/saber-brand";
import { useApp } from "@/providers/app-provider";

const sectionLinks = [
  { href: "#beranda", label: "Beranda" },
  { href: "#kategori", label: "Kategori" },
  { href: "#keunggulan", label: "Keunggulan" },
];

export function HomeHeader() {
  const { hydrated, sessionUser } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [menuOpen]);

  const primaryHref =
    hydrated && sessionUser
      ? sessionUser.role === "admin"
        ? "/admin/dashboard"
        : "/buyer/marketplace"
      : "/login";
  const primaryLabel =
    hydrated && sessionUser
      ? sessionUser.role === "admin"
        ? "Admin"
        : "Marketplace"
      : "Masuk";

  return (
    <header className="absolute inset-x-0 top-0 z-40 mx-auto w-full max-w-[1440px] px-4 pt-6 sm:px-8 sm:pt-10 lg:px-20 lg:pt-[45px]">
      <div className="flex min-h-[68px] w-full items-center justify-between gap-4 rounded-full border border-[#e9e8d9] bg-[rgba(241,238,248,0.2)] px-6 py-3 backdrop-blur-[4px] sm:min-h-[82px] sm:px-10 lg:min-h-[94px] lg:px-14">
        <Link
          href="#beranda"
          aria-label="SABER Beranda"
          className="inline-flex min-h-11 items-center rounded-full px-1 py-1 text-white transition-opacity duration-200 hover:opacity-90 focus-visible:outline-white"
        >
          <SaberBrand variant="white" size="md" />
        </Link>

        <nav
          aria-label="Navigasi Utama"
          className="hidden items-center gap-4 md:flex lg:gap-7"
        >
          {sectionLinks.map((item, idx) => (
            <a
              key={item.href}
              href={item.href}
              className={`inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-2 text-base text-white transition-opacity duration-200 hover:opacity-80 focus-visible:outline-white lg:text-[19px] ${
                idx === 0 ? "font-semibold" : "font-medium"
              }`}
            >
              {item.label}
            </a>
          ))}
          <Link
            href="/upcycling"
            className="inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-2 text-base font-medium text-white transition-opacity duration-200 hover:opacity-80 focus-visible:outline-white lg:text-[19px]"
          >
            AI Upcycling
          </Link>
          <Link
            href="/dampak"
            className="inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-2 text-base font-medium text-white transition-opacity duration-200 hover:opacity-80 focus-visible:outline-white lg:text-[19px]"
          >
            Dampak
          </Link>
          {(!hydrated || !sessionUser) && (
            <Link
              href="/buyer/marketplace"
              className="inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-2 text-base font-medium text-white transition-opacity duration-200 hover:opacity-80 focus-visible:outline-white lg:text-[19px]"
            >
              Katalog
            </Link>
          )}
          <Link
            href={primaryHref}
            className="inline-flex min-h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-full bg-[#f1f0ea] px-5 py-2 text-sm font-semibold text-[#24231d] transition-[background-color,transform] duration-200 hover:bg-white active:scale-[0.98] motion-reduce:active:scale-100"
          >
            {primaryLabel}
          </Link>
        </nav>

        <button
          ref={triggerRef}
          type="button"
          aria-expanded={menuOpen}
          aria-controls="home-mobile-nav"
          onClick={() => setMenuOpen((prev) => !prev)}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-[#e9e8d9] bg-white/15 px-4 py-2 text-sm font-semibold text-white transition-colors duration-200 hover:bg-white/25 focus-visible:outline-white md:hidden"
        >
          {menuOpen ? "Tutup" : "Menu"}
        </button>
      </div>

      {menuOpen && (
        <nav
          id="home-mobile-nav"
          aria-label="Navigasi Utama Mobile"
          className="home-drawer-enter mt-3 rounded-3xl border border-[#e9e8d9]/60 bg-[#24231d]/95 p-4 text-white backdrop-blur-md md:hidden"
        >
          <div className="flex flex-col gap-1.5">
            {sectionLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                className="inline-flex min-h-11 items-center rounded-2xl px-4 py-2 text-base font-medium text-white hover:bg-white/10"
              >
                {item.label}
              </a>
            ))}
            <Link
              href="/upcycling"
              onClick={() => setMenuOpen(false)}
              className="inline-flex min-h-11 items-center rounded-2xl px-4 py-2 text-base font-medium text-white hover:bg-white/10"
            >
              AI Upcycling
            </Link>
            <Link
              href="/dampak"
              onClick={() => setMenuOpen(false)}
              className="inline-flex min-h-11 items-center rounded-2xl px-4 py-2 text-base font-medium text-white hover:bg-white/10"
            >
              Dampak Lingkungan
            </Link>
            {(!hydrated || !sessionUser) && (
              <Link
                href="/buyer/marketplace"
                onClick={() => setMenuOpen(false)}
                className="inline-flex min-h-11 items-center rounded-2xl px-4 py-2 text-base font-medium text-white hover:bg-white/10"
              >
                Katalog
              </Link>
            )}
            <div className="mt-2 flex flex-col gap-2 border-t border-white/15 pt-3">
              <Link
                href={primaryHref}
                onClick={() => setMenuOpen(false)}
                className="inline-flex min-h-11 items-center justify-center rounded-2xl bg-[#f1f0ea] px-4 py-2 text-sm font-semibold text-[#24231d]"
              >
                {primaryLabel}
              </Link>
              {!sessionUser && (
                <Link
                  href="/register/buyer"
                  onClick={() => setMenuOpen(false)}
                  className="inline-flex min-h-11 items-center justify-center rounded-2xl border border-[#e9e8d9]/60 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10"
                >
                  Daftar Pembeli
                </Link>
              )}
            </div>
          </div>
        </nav>
      )}
    </header>
  );
}
